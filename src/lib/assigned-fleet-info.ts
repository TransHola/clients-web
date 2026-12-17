export interface AssignedVehicleInfo {
  id: string
  make: string
  model: string
  serie: string
  plateNumber: string
  capacity: number
  year: number | null
  type: string | null
  color: string | null
  headline: string
  compactSummary: string
}

export interface AssignedDriverInfo {
  id: string
  firstName: string
  lastName: string
  fullName: string
  licenseClass: string | null
  rating: number | null
  phone?: string | null
}

function cleanField(val: unknown): string {
  if (val === null || val === undefined) return ""
  const s = String(val).trim()
  if (!s || s.toLowerCase() === "null" || s.toLowerCase() === "undefined" || s.toLowerCase() === "n/a") {
    return ""
  }
  return s
}

export function normalizeAssignedVehicle(
  raw: any,
  fallbackCapacity = 0,
  fallbackType = ""
): AssignedVehicleInfo | null {
  if (!raw || typeof raw !== "object") return null

  let make = cleanField(raw.make || raw.vehicle_makes?.name)
  let model = cleanField(raw.model || raw.vehicle_models?.name)
  const serie = cleanField(
    raw.series ?? raw.serie ?? raw.trim ?? raw.vehicle_series?.name ?? raw.submodel ?? ""
  )
  const plateNumber = cleanField(
    raw.license_plate ?? raw.licensePlate ?? raw.plate_number ?? raw.plateNumber ?? raw.plate ?? ""
  )
  const rawName = cleanField(raw.name || raw.vehicleLabel || raw.label)
  const type = cleanField(raw.type || raw.vehicle_types?.name || fallbackType) || null
  const yearNum = Number(raw.year)
  const year = Number.isFinite(yearNum) && yearNum >= 1900 ? yearNum : null

  // If make/model were combined inside `name` (e.g. "2024 Mercedes-Benz Sprinter 519 CDI")
  if (!make && !model && rawName) {
    const withoutYear = rawName.replace(/^(19|20)\d{2}\s+/, "").trim()
    const tokens = withoutYear.split(/\s+/).filter(Boolean)
    if (tokens.length >= 2) {
      make = tokens[0]
      model = tokens.slice(1).join(" ")
    } else if (tokens.length === 1) {
      make = tokens[0]
    }
  }

  const capNum = Number(
    raw.pax_capacity ??
      raw.paxCapacity ??
      raw.capacity ??
      raw.vehicle_specs?.[0]?.pax_capacity ??
      raw.seats ??
      fallbackCapacity ??
      0
  )
  const capacity = Number.isFinite(capNum) && capNum > 0 ? Math.round(capNum) : 0

  // Require at least one meaningful vehicle attribute to consider it a real assigned vehicle
  if (!make && !model && !plateNumber && !rawName) {
    return null
  }

  const resolvedMake = make || type || "Fleet"
  const resolvedModel = model || (make ? (type || "Standard") : rawName || "Vehicle")
  const resolvedSerie = serie || "Standard"
  const resolvedPlate = plateNumber || "Pending Plate"

  const makeModelBase = [resolvedMake, resolvedModel].filter(Boolean).join(" ").trim()
  const headline = serie ? `${makeModelBase} · ${serie}` : makeModelBase

  const summaryParts = [
    makeModelBase,
    serie ? `Serie: ${serie}` : null,
    `Plate: ${resolvedPlate}`,
    capacity > 0 ? `${capacity} Pax` : null,
  ].filter(Boolean)

  return {
    id: cleanField(raw.id) || `veh_${resolvedPlate || makeModelBase}`,
    make: resolvedMake,
    model: resolvedModel,
    serie: resolvedSerie,
    plateNumber: resolvedPlate,
    capacity,
    year,
    type,
    color: cleanField(raw.color || raw.amenities?.bodyColor) || null,
    headline,
    compactSummary: summaryParts.join(" • "),
  }
}

export function normalizeAssignedDriver(
  raw: any,
  options?: { includePhone?: boolean }
): AssignedDriverInfo | null {
  if (!raw || typeof raw !== "object") return null

  let firstName = cleanField(raw.first_name ?? raw.firstName)
  let lastName = cleanField(raw.last_name ?? raw.lastName)
  const rawFull = cleanField(raw.full_name ?? raw.fullName ?? raw.name ?? raw.driverName)

  if ((!firstName || !lastName) && rawFull) {
    const parts = rawFull.split(/\s+/).filter(Boolean)
    if (!firstName && parts.length >= 1) {
      firstName = parts[0]
    }
    if (!lastName && parts.length >= 2) {
      lastName = parts.slice(1).join(" ")
    }
  }

  if (!firstName && !lastName && !rawFull) {
    return null
  }

  const fullName = [firstName, lastName].filter(Boolean).join(" ").trim() || rawFull
  const licenseClass = cleanField(raw.license_class ?? raw.licenseClass ?? raw.license) || null
  const ratingNum = Number(raw.rating)
  const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum : null
  const phone = options?.includePhone ? cleanField(raw.phone ?? raw.phone_number) || null : undefined

  return {
    id: cleanField(raw.id) || `drv_${fullName.toLowerCase().replace(/\s+/g, "_")}`,
    firstName: firstName || fullName,
    lastName: lastName || "",
    fullName,
    licenseClass,
    rating,
    ...(options?.includePhone ? { phone } : {}),
  }
}
