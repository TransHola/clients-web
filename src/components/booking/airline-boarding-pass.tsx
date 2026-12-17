"use client"

import * as React from "react"
import {
  Check,
  Copy,
  FileText,
  ArrowRight,
  Plus,
  Users,
  Bus,
  MapPin,
  ShieldCheck,
  Calendar,
  Clock,
} from "lucide-react"

interface HubLookupEntry {
  keywords: string[]
  code: string
  city: string
}

const IATA_HUB_DIRECTORY: HubLookupEntry[] = [
  { keywords: ["al maktoum", "dwc", "jebel ali", "dubai world central"], code: "DWC", city: "Dubai World Central" },
  { keywords: ["zayed international", "abu dhabi", "al reem", "yas island", "yas mall", "saadiyat", "auh", "corniche", "khalifa city", "masdar", "mussafah", "al wathba"], code: "AUH", city: "Abu Dhabi" },
  { keywords: ["dubai", "dxb", "burj", "deira", "downtown", "marina", "business bay", "jumeirah", "palm"], code: "DXB", city: "Dubai" },
  { keywords: ["sharjah", "shj"], code: "SHJ", city: "Sharjah" },
  { keywords: ["ajman"], code: "AJM", city: "Ajman" },
  { keywords: ["ras al khaimah", "rak", "al marjan"], code: "RKT", city: "Ras Al Khaimah" },
  { keywords: ["fujairah", "fjr"], code: "FJR", city: "Fujairah" },
  { keywords: ["al ain", "aan"], code: "AAN", city: "Al Ain" },
  { keywords: ["riyadh", "ruh", "king khalid"], code: "RUH", city: "Riyadh" },
  { keywords: ["jeddah", "jed", "king abdulaziz"], code: "JED", city: "Jeddah" },
  { keywords: ["dammam", "dmm", "khobar"], code: "DMM", city: "Dammam" },
  { keywords: ["doha", "doh", "hamad"], code: "DOH", city: "Doha" },
  { keywords: ["manama", "bahrain", "bah"], code: "BAH", city: "Manama" },
  { keywords: ["kuwait", "kwi"], code: "KWI", city: "Kuwait City" },
  { keywords: ["muscat", "mct", "oman"], code: "MCT", city: "Muscat" },
  { keywords: ["casablanca", "cmn", "mohammed v"], code: "CMN", city: "Casablanca" },
  { keywords: ["marrakech", "marrakesh"], code: "RAK", city: "Marrakech" },
  { keywords: ["rabat", "rba"], code: "RBA", city: "Rabat" },
  { keywords: ["tangier", "tng"], code: "TNG", city: "Tangier" },
  { keywords: ["agadir", "aga"], code: "AGA", city: "Agadir" },
  { keywords: ["fes", "fez"], code: "FEZ", city: "Fes" },
  { keywords: ["madrid", "barajas", "mad"], code: "MAD", city: "Madrid" },
  { keywords: ["barcelona", "bcn", "el prat"], code: "BCN", city: "Barcelona" },
  { keywords: ["malaga", "málaga", "marbella", "agp", "costa del sol"], code: "AGP", city: "Málaga" },
  { keywords: ["seville", "sevilla", "svq"], code: "SVQ", city: "Seville" },
  { keywords: ["valencia", "vlc"], code: "VLC", city: "Valencia" },
  { keywords: ["london", "heathrow", "gatwick", "lhr", "lgw"], code: "LON", city: "London" },
  { keywords: ["paris", "cdg", "orly"], code: "PAR", city: "Paris" },
  { keywords: ["frankfurt", "fra"], code: "FRA", city: "Frankfurt" },
  { keywords: ["new york", "manhattan", "brooklyn", "queens", "jfk", "lga"], code: "NYC", city: "New York" },
  { keywords: ["newark", "ewr"], code: "EWR", city: "Newark" },
  { keywords: ["washington", "arlington", "dulles", "dca", "iad"], code: "WAS", city: "Washington, D.C." },
  { keywords: ["los angeles", "lax", "beverly hills", "santa monica"], code: "LAX", city: "Los Angeles" },
]

export interface ETicketStopItem {
  name?: string
  address?: string
  stopDurationMin?: number
}

export interface ETicketFleetUnit {
  count: number
  type: string
  seatsPerUnit: number
  totalSeats: number
}

export interface ETicketFleetManifest {
  units: ETicketFleetUnit[]
  totalVehicles: number
  totalSeats: number
  summaryWithCapacity: string
}

export function resolveHubFromAddress(
  rawAddress: string | undefined | null,
  fallbackCountryCode?: string | null,
  roleFallback = "HUB"
): { code: string; primaryName: string; secondaryArea: string; city: string; street: string } {
  const clean = String(rawAddress || "").trim()
  if (!clean || clean.toLowerCase() === "unknown") {
    const cc = String(fallbackCountryCode || "").toUpperCase()
    if (cc === "AE") {
      return {
        code: "AUH",
        primaryName: "Confirmed Curb",
        secondaryArea: "United Arab Emirates",
        city: "United Arab Emirates",
        street: "Confirmed Curb",
      }
    }
    if (cc === "ES") {
      return {
        code: "MAD",
        primaryName: "Confirmed Curb",
        secondaryArea: "Spain",
        city: "Spain",
        street: "Confirmed Curb",
      }
    }
    if (cc === "MA") {
      return {
        code: "CMN",
        primaryName: "Confirmed Curb",
        secondaryArea: "Morocco",
        city: "Morocco",
        street: "Confirmed Curb",
      }
    }
    if (cc === "US") {
      return {
        code: "NYC",
        primaryName: "Confirmed Curb",
        secondaryArea: "United States",
        city: "United States",
        street: "Confirmed Curb",
      }
    }
    return {
      code: roleFallback,
      primaryName: "Confirmed Location",
      secondaryArea: "Charter Curb",
      city: "Confirmed Location",
      street: "Charter Curb",
    }
  }

  const lower = clean.toLowerCase()
  const parts = clean
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)

  // parts[0] is the landmark / venue name (e.g. "Cambridge High School" or "Sheikh Zayed Festival")
  const primaryName = parts[0] || clean

  for (const entry of IATA_HUB_DIRECTORY) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      const subSegment =
        parts.length >= 2 && parts[1].toLowerCase() !== entry.city.toLowerCase()
          ? parts[1]
          : ""
      const secondaryArea = subSegment
        ? `${subSegment} · ${entry.city}`
        : entry.city
      return {
        code: entry.code,
        primaryName,
        secondaryArea,
        city: entry.city,
        street: subSegment || entry.city,
      }
    }
  }

  const localityCandidate = parts.length >= 2 ? parts[parts.length - 2] : parts[0]
  const alphaOnly = localityCandidate.replace(/[^A-Za-z]/g, "").toUpperCase()
  const code = (alphaOnly.slice(0, 3) || roleFallback).padEnd(3, "X")
  const subSegment = parts.length >= 2 ? parts[1] : "Confirmed Curb"
  return {
    code,
    primaryName,
    secondaryArea: subSegment,
    city: localityCandidate || "Charter Hub",
    street: subSegment,
  }
}

function inferCapacityFromVehicleClass(rawType: string, passengersFallback = 0): number {
  const low = rawType.toLowerCase()
  if (low.includes("double") && low.includes("deck")) return 78
  if (low.includes("school")) {
    if (low.includes("72") || low.includes("large")) return 72
    if (low.includes("24") || low.includes("compact")) return 24
    return 48
  }
  if (low.includes("motorcoach") || low.includes("luxury coach") || low.includes("full coach")) return 55
  if (low.includes("midi") || low.includes("mini coach") || low.includes("midicoach")) return 36
  if (low.includes("coach") || low.includes("charter bus")) return 50
  if (low.includes("shuttle") && low.includes("minibus")) return 33
  if (low.includes("minibus") || low.includes("mini bus")) return 24
  if (low.includes("sprinter") || low.includes("crafter") || low.includes("transit")) return 14
  if (low.includes("mini van") || low.includes("minivan") || low.includes("v-class") || low.includes("mpv")) return 7
  if (low.includes("van")) return passengersFallback > 7 ? 14 : 7
  if (low.includes("suv") || low.includes("escalade") || low.includes("suburban")) return 6
  if (low.includes("sedan") || low.includes("s-class") || low.includes("saloon")) return 3
  if (passengersFallback > 0) {
    if (passengersFallback <= 3) return 3
    if (passengersFallback <= 7) return 7
    if (passengersFallback <= 14) return 14
    if (passengersFallback <= 24) return 24
    if (passengersFallback <= 36) return 36
    return 50
  }
  return 14
}

function parseEmbeddedCapacityAndCleanType(rawLabel: string): {
  count: number
  cleanType: string
  embeddedSeats: number
} {
  let str = String(rawLabel || "Charter Vehicle").trim()
  let count = 1
  const countMatch = str.match(/^(\d+)\s*[x×]\s*(.+)$/i)
  if (countMatch) {
    count = Math.max(1, parseInt(countMatch[1], 10) || 1)
    str = countMatch[2].trim()
  }

  let embeddedSeats = 0
  // Match "(24 seats)", "(50 Pax)", "(14 Passengers)"
  const parenMatch = str.match(/\(\s*(\d+)\s*(?:seats?|pax|passengers?)\s*\)/i)
  if (parenMatch) {
    embeddedSeats = parseInt(parenMatch[1], 10) || 0
    str = str.replace(parenMatch[0], "").trim()
  }

  // Match leading "24-Passenger ", "56-Pax ", "33 Seat "
  const leadMatch = str.match(/^(\d+)\s*[-–]?\s*(?:passengers?|pax|seats?)\s+(.+)$/i)
  if (leadMatch) {
    if (!embeddedSeats) embeddedSeats = parseInt(leadMatch[1], 10) || 0
    str = leadMatch[2].trim()
  }

  // Match trailing " - 24 Seats" or " · 24 Pax"
  const trailMatch = str.match(/[-·•]\s*(\d+)\s*(?:seats?|pax|passengers?)$/i)
  if (trailMatch) {
    if (!embeddedSeats) embeddedSeats = parseInt(trailMatch[1], 10) || 0
    str = str.replace(trailMatch[0], "").trim()
  }

  return {
    count,
    cleanType: str || "Charter Vehicle",
    embeddedSeats,
  }
}

/**
 * Authoritative Multi-Vehicle & Seat Capacity Resolver for E-Tickets and PDFs.
 * Supports single vehicles, multiple identical vehicles (e.g. 2× Minibus · 24 Seats ea.),
 * and mixed multi-vehicle combinations (e.g. 1× Luxury Coach (50 Seats) + 1× Minibus (24 Seats)).
 */
export function resolveETicketFleetManifest(params: {
  vehicles?: any[] | null
  option?: any
  fallbackLabel?: string | null
  passengersCount?: number
}): ETicketFleetManifest {
  const opt = params.option || {}
  const pax = Math.max(1, Number(params.passengersCount || 1))
  const rawArr =
    Array.isArray(params.vehicles) && params.vehicles.length > 0
      ? params.vehicles
      : Array.isArray(opt?.vehicles) && opt.vehicles.length > 0
        ? opt.vehicles
        : null

  const optTotalSeats = Number(opt?.totalSeats || opt?.seats || 0)
  const units: ETicketFleetUnit[] = []

  if (rawArr && rawArr.length > 0) {
    for (const v of rawArr) {
      if (!v) continue
      const parsed = parseEmbeddedCapacityAndCleanType(
        String(v.type || v.name || v.label || "Charter Vehicle")
      )
      const count = Math.max(1, Number(v.count || v.quantity || parsed.count || 1))
      const directSeats = Number(
        v.seats || v.capacity || v.maxPassengers || v.pax || parsed.embeddedSeats || 0
      )
      const fallbackPerUnit =
        rawArr.length === 1 && optTotalSeats > 0
          ? Math.max(1, Math.round(optTotalSeats / count))
          : inferCapacityFromVehicleClass(parsed.cleanType, rawArr.length === 1 ? Math.ceil(pax / count) : 0)
      const seatsPerUnit = directSeats > 0 ? directSeats : fallbackPerUnit
      units.push({
        count,
        type: parsed.cleanType,
        seatsPerUnit,
        totalSeats: count * seatsPerUnit,
      })
    }
  }

  if (units.length === 0) {
    const rawStr = String(
      params.fallbackLabel || opt?.vehiclesSummary || opt?.label || opt?.title || "1x Charter Vehicle"
    ).trim()
    // Strip trailing "(74 Seats)" summary suffix before splitting multi-vehicle "+" segments
    const withoutTotalSuffix = rawStr.replace(/\(\s*\d+\s*seats?\s*(?:total)?\s*\)\s*$/i, "").trim()
    const segments = withoutTotalSuffix
      .split(/\s*\+\s*/)
      .map((s) => s.trim())
      .filter(Boolean)

    for (const seg of segments) {
      const parsed = parseEmbeddedCapacityAndCleanType(seg)
      const fallbackPerUnit =
        segments.length === 1 && optTotalSeats > 0
          ? Math.max(1, Math.round(optTotalSeats / parsed.count))
          : inferCapacityFromVehicleClass(
              parsed.cleanType,
              segments.length === 1 ? Math.ceil(pax / parsed.count) : 0
            )
      const seatsPerUnit = parsed.embeddedSeats > 0 ? parsed.embeddedSeats : fallbackPerUnit
      units.push({
        count: parsed.count,
        type: parsed.cleanType,
        seatsPerUnit,
        totalSeats: parsed.count * seatsPerUnit,
      })
    }
  }

  const totalVehicles = units.reduce((s, u) => s + u.count, 0)
  const totalSeats = units.reduce((s, u) => s + u.totalSeats, 0)
  const summaryWithCapacity =
    units.length === 1
      ? units[0].count > 1
        ? `${units[0].count}× ${units[0].type} (${units[0].seatsPerUnit} Seats ea. · ${units[0].totalSeats} Seats)`
        : `${units[0].count}× ${units[0].type} (${units[0].seatsPerUnit} Seats)`
      : `${units.map((u) => `${u.count}× ${u.type} (${u.seatsPerUnit} Seats)`).join(" + ")} · ${totalSeats} Seats Total`

  return {
    units,
    totalVehicles,
    totalSeats,
    summaryWithCapacity,
  }
}

/**
 * Authoritative Origin, Intermediate Stops & Final Destination Resolver for E-Tickets and PDFs.
 */
export function resolveETicketItinerary(details: any, booking?: any): {
  pickupAddress: string
  finalDestinationAddress: string
  stops: ETicketStopItem[]
} {
  const d = details || {}
  const b = booking || {}
  const multiDays = Array.isArray(d.multiDayStore) ? d.multiDayStore : []

  const pickupAddress = String(
    b.pickup_address ||
      b.pickup_location ||
      d.pickup?.address ||
      d.pickup?.name ||
      d.pickupValue ||
      multiDays[0]?.pickupLoc?.address ||
      multiDays[0]?.pickupLoc?.name ||
      multiDays[0]?.pickupValue ||
      "Confirmed Pickup Curb"
  ).trim()

  const primaryDropoff = String(
    b.dropoff_address ||
      b.dropoff_location ||
      d.dropoff?.address ||
      d.dropoff?.name ||
      d.dropoffValue ||
      multiDays[0]?.dropoffLoc?.address ||
      multiDays[0]?.dropoffLoc?.name ||
      multiDays[0]?.dropoffValue ||
      ""
  ).trim()

  const explicitReturn = String(
    d.returnLoc?.address || d.returnLoc?.name || d.returnValue || ""
  ).trim()

  const normalizeStopEntry = (raw: any): ETicketStopItem | null => {
    if (!raw) return null
    if (typeof raw === "string") {
      const clean = raw.trim()
      return clean ? { name: clean.split(",")[0].trim(), address: clean } : null
    }
    const addr = String(
      raw?.loc?.address || raw?.address || raw?.value || raw?.pickupValue || raw?.name || raw?.label || ""
    ).trim()
    const name = String(
      raw?.loc?.name || raw?.name || raw?.label || (addr ? addr.split(",")[0].trim() : "")
    ).trim()
    if (!name && !addr) return null
    const dur = Number(raw?.stopDurationMin ?? raw?.waitMin ?? raw?.waitMinutes ?? 0)
    return {
      name: name || addr.split(",")[0].trim(),
      address: addr || name,
      ...(dur > 0 ? { stopDurationMin: dur } : {}),
    }
  }

  const collectedStops: ETicketStopItem[] = []
  const seenKeys = new Set<string>()
  const pushStop = (item: ETicketStopItem | null) => {
    if (!item) return
    const key = String(item.address || item.name || "").toLowerCase().trim()
    if (!key || seenKeys.has(key)) return
    seenKeys.add(key)
    collectedStops.push(item)
  }

  // 1. Direct stops array on booking_details
  const directStops = Array.isArray(d.stops)
    ? d.stops
    : Array.isArray(d.intermediateStops)
      ? d.intermediateStops
      : []
  for (const s of directStops) {
    pushStop(normalizeStopEntry(s))
  }

  // 2. Multi-day / Multi-leg stops and final destination resolution
  let finalDestinationAddress = primaryDropoff || pickupAddress

  if (multiDays.length > 1) {
    for (let idx = 0; idx < multiDays.length; idx++) {
      const leg = multiDays[idx]
      if (Array.isArray(leg?.stops)) {
        for (const s of leg.stops) pushStop(normalizeStopEntry(s))
      }
      const legDrop = String(
        leg?.dropoffLoc?.address || leg?.dropoffLoc?.name || leg?.dropoffValue || ""
      ).trim()
      if (idx < multiDays.length - 1 && legDrop) {
        // Intermediate leg destination is a stop before the final leg destination
        pushStop(normalizeStopEntry(legDrop))
      }
      if (idx === multiDays.length - 1 && legDrop) {
        finalDestinationAddress = legDrop
      }
    }
  } else if (multiDays.length === 1 && Array.isArray(multiDays[0]?.stops) && collectedStops.length === 0) {
    for (const s of multiDays[0].stops) {
      pushStop(normalizeStopEntry(s))
    }
  }

  // 3. Continuous Round-Trip with explicit return destination:
  // outbound primaryDropoff becomes an activity/turnaround stop, and explicitReturn is Final Destination
  if (explicitReturn) {
    if (
      primaryDropoff &&
      primaryDropoff.toLowerCase() !== explicitReturn.toLowerCase() &&
      primaryDropoff.toLowerCase() !== pickupAddress.toLowerCase()
    ) {
      pushStop(normalizeStopEntry(primaryDropoff))
    }
    finalDestinationAddress = explicitReturn
  }

  // 4. Shuttle intermediate waypoints fallback (excluding first pickup & final destination)
  if (collectedStops.length === 0 && Array.isArray(d.waypoints) && d.waypoints.length > 2) {
    for (let i = 1; i < d.waypoints.length - 1; i++) {
      pushStop(normalizeStopEntry(d.waypoints[i]))
    }
  }

  // Filter out any stop identical to finalDestinationAddress if it slipped in at the end
  const finalLower = finalDestinationAddress.toLowerCase()
  const filteredStops = collectedStops.filter((st, idx) => {
    const stKey = String(st.address || st.name || "").toLowerCase()
    if (idx === collectedStops.length - 1 && stKey === finalLower && finalLower !== pickupAddress.toLowerCase()) {
      return false
    }
    return true
  })

  return {
    pickupAddress,
    finalDestinationAddress,
    stops: filteredStops,
  }
}

function hashString32(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function DeterministicTicketQrSvg({ value, size = 112 }: { value: string; size?: number }) {
  const modules = 21
  const grid = React.useMemo(() => {
    const cells: boolean[][] = Array.from({ length: modules }, () => Array(modules).fill(false))
    const isFinder = (r: number, c: number, top: number, left: number) => {
      const dr = r - top
      const dc = c - left
      if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null
      if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true
      if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true
      return false
    }

    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        const f1 = isFinder(r, c, 0, 0)
        const f2 = isFinder(r, c, 0, modules - 7)
        const f3 = isFinder(r, c, modules - 7, 0)
        if (f1 !== null) {
          cells[r][c] = f1
          continue
        }
        if (f2 !== null) {
          cells[r][c] = f2
          continue
        }
        if (f3 !== null) {
          cells[r][c] = f3
          continue
        }
        if ((r === 7 && (c <= 7 || c >= modules - 8)) || (c === 7 && (r <= 7 || r >= modules - 8)) || (r === modules - 8 && c <= 7)) {
          cells[r][c] = false
          continue
        }
        if (r === 6) {
          cells[r][c] = c % 2 === 0
          continue
        }
        if (c === 6) {
          cells[r][c] = r % 2 === 0
          continue
        }
        const bitHash = hashString32(`${value}:${r}:${c}`)
        cells[r][c] = (bitHash & 1) === 1
      }
    }
    return cells
  }, [value])

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${modules} ${modules}`}
      shapeRendering="crispEdges"
      aria-label={`E-Ticket QR ${value}`}
      className="block"
    >
      <rect width={modules} height={modules} fill="#ffffff" />
      {grid.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null
        )
      )}
    </svg>
  )
}

function AviationBarcodeSvg({ value }: { value: string }) {
  const bars = React.useMemo(() => {
    const out: Array<{ x: number; w: number }> = []
    let cursor = 0
    out.push({ x: cursor, w: 2 })
    cursor += 3
    out.push({ x: cursor, w: 1 })
    cursor += 3

    const seed = value || "TRN-TICKET"
    for (let i = 0; i < 24; i++) {
      const h = hashString32(`${seed}#${i}`)
      const w1 = (h % 3) + 1
      const gap1 = ((h >> 2) % 2) + 1
      const w2 = ((h >> 4) % 2) + 1
      const gap2 = ((h >> 6) % 2) + 1
      out.push({ x: cursor, w: w1 })
      cursor += w1 + gap1
      out.push({ x: cursor, w: w2 })
      cursor += w2 + gap2
    }
    out.push({ x: cursor, w: 2 })
    cursor += 3
    out.push({ x: cursor, w: 1.5 })
    cursor += 2
    return { items: out, totalWidth: cursor }
  }, [value])

  return (
    <svg
      viewBox={`0 0 ${bars.totalWidth} 32`}
      className="w-full h-8"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {bars.items.map((b, idx) => (
        <rect key={idx} x={b.x} y={0} width={b.w} height={32} fill="#0f172a" rx={0.3} />
      ))}
    </svg>
  )
}

export interface AirlineBoardingPassProps {
  bookingRef: string
  amendmentRef?: string
  passengerName: string
  passengersCount: number
  fleetLabel: string
  fleetVehicles?: any[]
  fleetOption?: any
  tripTypeLabel: string
  pickupAddress: string
  dropoffAddress: string
  stops?: ETicketStopItem[]
  countryCode?: string
  departureDate: string
  departureTime: string
  arrivalTime?: string
  distanceText?: string
  durationText?: string
  totalPrice?: number
  vehicleCost?: number
  additionalServices?: Array<{ label: string; grossAmount: number; quantity?: number }>
  currency?: string
  issuedDate?: string
  assignedVehicles?: Array<{
    id?: string
    make: string
    model: string
    serie: string
    plateNumber: string
    capacity: number
  }>
  assignedDrivers?: Array<{
    id?: string
    firstName: string
    lastName: string
    fullName?: string
  }>
  onViewTrip?: () => void
  onOpenReceipt?: () => void
  onNewBooking?: () => void
  compact?: boolean
}

export function AirlineBoardingPass({
  bookingRef,
  amendmentRef,
  passengerName,
  passengersCount,
  fleetLabel,
  fleetVehicles,
  fleetOption,
  tripTypeLabel,
  pickupAddress,
  dropoffAddress,
  stops = [],
  countryCode,
  departureDate,
  departureTime,
  arrivalTime,
  distanceText,
  durationText,
  totalPrice,
  vehicleCost,
  additionalServices = [],
  currency = "AED",
  issuedDate,
  assignedVehicles = [],
  assignedDrivers = [],
  onViewTrip,
  onOpenReceipt,
  onNewBooking,
  compact = false,
}: AirlineBoardingPassProps) {
  const [copied, setCopied] = React.useState(false)
  const [showAllStops, setShowAllStops] = React.useState(false)

  const originHub = React.useMemo(
    () => resolveHubFromAddress(pickupAddress, countryCode, "DEP"),
    [pickupAddress, countryCode]
  )
  const destHub = React.useMemo(
    () => resolveHubFromAddress(dropoffAddress, countryCode, "ARR"),
    [dropoffAddress, countryCode]
  )

  const fleetManifest = React.useMemo(
    () =>
      resolveETicketFleetManifest({
        vehicles: fleetVehicles,
        option: fleetOption,
        fallbackLabel: fleetLabel,
        passengersCount,
      }),
    [fleetVehicles, fleetOption, fleetLabel, passengersCount]
  )

  const eTicketNumber = React.useMemo(() => {
    const num = (hashString32(bookingRef) % 9000000000) + 1000000000
    return `884-${String(num)}`
  }, [bookingRef])

  const handleCopyRef = React.useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(bookingRef).catch(() => {})
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }, [bookingRef])

  const formattedFare =
    typeof totalPrice === "number" && totalPrice > 0
      ? `${currency} ${totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : "CONFIRMED"

  const validAdditionalServices = (additionalServices || []).filter(
    (s) => s && typeof s.grossAmount === "number" && s.grossAmount > 0
  )
  const resolvedVehicleCost =
    typeof vehicleCost === "number" && vehicleCost > 0
      ? vehicleCost
      : typeof totalPrice === "number" && totalPrice > 0 && validAdditionalServices.length > 0
        ? Math.max(
            0,
            +(
              totalPrice -
              validAdditionalServices.reduce((acc, item) => acc + Number(item.grossAmount || 0), 0)
            ).toFixed(2)
          )
        : undefined

  const validStops = (stops || []).filter((s) => Boolean(s?.name || s?.address))
  const maxInlineStops = compact ? 2 : 3
  const visibleStops = showAllStops ? validStops : validStops.slice(0, maxInlineStops)
  const hiddenStopsCount = Math.max(0, validStops.length - visibleStops.length)
  const isMultiVehicleClass = fleetManifest.units.length > 1
  const singleFleetUnit = fleetManifest.units[0]

  return (
    <div className={`w-full ${compact ? "max-w-xl" : "max-w-4xl"} mx-auto`}>
      {/* Top Issued Confirmation Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 px-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.28)] shrink-0">
            <Check className="w-5 h-5 text-emerald-400" strokeWidth={3} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {amendmentRef ? "Updated E-Ticket Issued & Confirmed" : "E-Ticket Issued & Confirmed"}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                OK to Board
              </span>
              {amendmentRef && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-400/30">
                  Updated Ref: {amendmentRef}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-400 font-medium mt-0.5">
              Your official charter boarding pass is ready. A copy has been sent to your email.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyRef}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
          title="Copy Booking Reference"
        >
          <span className="text-slate-400 uppercase tracking-wider text-[10px]">PNR</span>
          <span className="font-mono font-black text-white tracking-wider">{bookingRef}</span>
          {copied ? (
            <span className="text-emerald-400 text-[11px] font-extrabold flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Copied
            </span>
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>
      </div>

      {/* Authentic Two-Part Perforated Airline Boarding Pass Card */}
      <div className="bg-white text-slate-900 rounded-[28px] shadow-[0_32px_80px_-16px_rgba(0,0,0,0.65)] overflow-hidden border border-slate-200/90">
        {/* Top Aviation Carrier Strip */}
        <div className="bg-gradient-to-r from-[#060d1f] via-[#0f172a] to-[#13203d] text-white px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 64 64" className="w-5 h-5" fill="none" aria-hidden="true">
                <path d="M10 21C11.8 14.5 16.2 12 23 12H33L27.2 21H10Z" fill="#38bdf8" />
                <path d="M37.5 12H54C52.5 18.2 48.2 21 41.5 21H36.2L24.5 52H14.2L26.8 19.5C29.1 14.2 32.8 12 37.5 12Z" fill="#ffffff" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-black tracking-tight text-white">
                  TransHola
                </span>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-sky-300 bg-sky-500/15 border border-sky-400/25 px-2 py-0.5 rounded-md">
                  Charter Pass
                </span>
              </div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                Electronic Charter Ticket &bull; Guaranteed Reservation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <span className="block text-[9px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
                Service Class
              </span>
              <span className="text-xs font-black uppercase tracking-wider text-white">
                {tripTypeLabel}
              </span>
            </div>
            <div className="h-7 w-px bg-slate-700 hidden sm:block" />
            <div className="text-right hidden sm:block">
              <span className="block text-[9px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
                E-Ticket No.
              </span>
              <span className="text-xs font-mono font-bold text-slate-200">{eTicketNumber}</span>
            </div>
          </div>
        </div>

        {/* Main Ticket Deck + Perforation + Stub */}
        <div className={`grid grid-cols-1 ${compact ? "" : "lg:grid-cols-[1fr_256px]"} relative`}>
          {/* LEFT: Main Boarding Deck */}
          <div className="p-5 sm:p-7 flex flex-col justify-between">
            {/* Origin ──── Waypoints & Coach ────▶ Final Destination */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-5 pb-4 border-b border-slate-100">
              {/* Origin / Pickup */}
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400 mb-1">
                  Origin / Pickup
                </span>
                <div className="text-3xl sm:text-5xl font-black tracking-tighter text-slate-950 leading-none">
                  {originHub.code}
                </div>
                <div
                  className="text-xs sm:text-sm font-extrabold text-slate-900 mt-1.5 truncate"
                  title={pickupAddress}
                >
                  {originHub.primaryName}
                </div>
                <div
                  className="text-[11px] font-medium text-slate-500 truncate mt-0.5"
                  title={pickupAddress}
                >
                  {originHub.secondaryArea}
                </div>
                <div className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-900 text-xs font-black">
                  <Clock className="w-3.5 h-3.5 text-sky-600" />
                  {departureTime}
                </div>
              </div>

              {/* Center Flight-Style Route Vector with Stop Dots */}
              <div className="flex flex-col items-center justify-center px-1 sm:px-2.5 min-w-[92px] sm:min-w-[144px]">
                {(distanceText || durationText) && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5 whitespace-nowrap">
                    {[distanceText, durationText].filter(Boolean).join(" · ")}
                  </span>
                )}
                <div className="w-full flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 ring-3 ring-emerald-500/15 shrink-0" />
                  <div className="flex-1 border-t-2 border-dashed border-slate-300 relative flex items-center justify-evenly">
                    {validStops.slice(0, 2).map((st, i) => (
                      <span
                        key={i}
                        title={st.name || st.address}
                        className="w-1.5 h-1.5 rounded-full bg-amber-500 ring-2 ring-white -mt-[1px]"
                      />
                    ))}
                  </div>
                  <div className="w-8 h-8 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600 shrink-0 shadow-2xs">
                    <Bus className="w-4 h-4" />
                  </div>
                  <div className="flex-1 border-t-2 border-dashed border-slate-300 relative flex items-center justify-evenly">
                    {validStops.slice(2, 4).map((st, i) => (
                      <span
                        key={i}
                        title={st.name || st.address}
                        className="w-1.5 h-1.5 rounded-full bg-amber-500 ring-2 ring-white -mt-[1px]"
                      />
                    ))}
                  </div>
                  <span className="w-2 h-2 rounded-full bg-blue-600 ring-3 ring-blue-600/15 shrink-0" />
                </div>
                <span
                  className={`mt-1.5 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                    validStops.length > 0
                      ? "bg-amber-50 text-amber-800 border border-amber-200"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {validStops.length === 0
                    ? "Direct Charter"
                    : `${validStops.length} ${validStops.length === 1 ? "Stop" : "Stops"}`}
                </span>
              </div>

              {/* Final Destination */}
              <div className="min-w-0 text-right">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400 mb-1">
                  Final Destination
                </span>
                <div className="text-3xl sm:text-5xl font-black tracking-tighter text-slate-950 leading-none">
                  {destHub.code}
                </div>
                <div
                  className="text-xs sm:text-sm font-extrabold text-slate-900 mt-1.5 truncate"
                  title={dropoffAddress}
                >
                  {destHub.primaryName}
                </div>
                <div
                  className="text-[11px] font-medium text-slate-500 truncate mt-0.5"
                  title={dropoffAddress}
                >
                  {destHub.secondaryArea}
                </div>
                <div className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-900 text-xs font-black">
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  {arrivalTime || "Scheduled"}
                </div>
              </div>
            </div>

            {/* Space-Smart Compact Stops Strip */}
            {validStops.length > 0 && (
              <div className="mt-3 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-1.5 flex-wrap">
                <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 inline-flex items-center gap-1 mr-0.5 shrink-0">
                  <MapPin className="w-3 h-3 text-amber-600" />
                  Stops ({validStops.length}):
                </span>
                {visibleStops.map((s, idx) => {
                  const label = (s.name || s.address || `Stop ${idx + 1}`).split(",")[0].trim()
                  return (
                    <span
                      key={idx}
                      title={s.address || label}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10.5px] font-bold text-slate-800 shadow-2xs"
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-amber-500 text-white text-[8.5px] font-black flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="truncate max-w-[135px] sm:max-w-[165px]">{label}</span>
                      {s.stopDurationMin ? (
                        <span className="text-[9.5px] font-semibold text-slate-400">
                          · {s.stopDurationMin}m
                        </span>
                      ) : null}
                    </span>
                  )
                })}
                {hiddenStopsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllStops(true)}
                    title={validStops
                      .slice(maxInlineStops)
                      .map((s, i) => `${maxInlineStops + i + 1}. ${(s.name || s.address || "").split(",")[0]}`)
                      .join(" • ")}
                    className="px-2 py-0.5 rounded-md bg-amber-100/80 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-extrabold cursor-pointer"
                  >
                    +{hiddenStopsCount} more
                  </button>
                )}
                {showAllStops && validStops.length > maxInlineStops && (
                  <button
                    type="button"
                    onClick={() => setShowAllStops(false)}
                    className="px-2 py-0.5 rounded-md bg-slate-200/70 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                  >
                    Compact
                  </button>
                )}
              </div>
            )}

            {/* Aviation Manifest Fields (4-Column × 2-Row Boarding Pass Grid) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-4 pt-4">
              {/* 1. Client (formerly Passenger) */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Client
                </span>
                <span
                  className="block text-sm font-black text-slate-900 mt-0.5 truncate"
                  title={passengerName}
                >
                  {passengerName}
                </span>
              </div>

              {/* 2. Date */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Date
                </span>
                <span className="text-sm font-black text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{departureDate}</span>
                </span>
              </div>

              {/* 3. Passengers */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Passengers
                </span>
                <span className="text-sm font-black text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{passengersCount} Pax</span>
                </span>
              </div>

              {/* 4. Fleet Reserved (with explicit capacity & multi-vehicle awareness) */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Fleet Reserved
                </span>
                {!isMultiVehicleClass && singleFleetUnit ? (
                  <div className="mt-0.5 space-y-0.5" title={fleetManifest.summaryWithCapacity}>
                    <span className="block text-sm font-black text-slate-900 truncate">
                      {singleFleetUnit.count}&times; {singleFleetUnit.type}
                    </span>
                    <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-sky-50 border border-sky-200/80 text-[10px] font-extrabold text-sky-800 whitespace-nowrap">
                      {singleFleetUnit.count > 1
                        ? `${singleFleetUnit.seatsPerUnit} Seats/ea · ${singleFleetUnit.totalSeats} Seats`
                        : `${singleFleetUnit.seatsPerUnit} Seats`}
                    </span>
                  </div>
                ) : (
                  <div className="mt-0.5 space-y-0.5" title={fleetManifest.summaryWithCapacity}>
                    <span className="block text-sm font-black text-slate-900 whitespace-nowrap">
                      {fleetManifest.totalVehicles} Vehicles
                    </span>
                    <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-sky-50 border border-sky-200/80 text-[10px] font-extrabold text-sky-800 whitespace-nowrap">
                      {fleetManifest.totalSeats} Seats Total
                    </span>
                  </div>
                )}
              </div>

              {/* 5. Booking Ref (PNR) */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Booking Ref (PNR)
                </span>
                <button
                  type="button"
                  onClick={handleCopyRef}
                  className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-mono font-black text-sky-700 hover:text-sky-900 cursor-pointer"
                >
                  {bookingRef}
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              </div>

              {/* 6. Boarding Time */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Boarding Time
                </span>
                <span className="block text-sm font-black text-slate-900 mt-0.5">
                  {departureTime}
                </span>
              </div>

              {/* 7. Total Fare */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Total Fare
                </span>
                <span className="block text-sm font-black text-emerald-700 mt-0.5">
                  {formattedFare}
                </span>
              </div>

              {/* 8. Reservation Status */}
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  Reservation Status
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Confirmed
                </span>
              </div>
            </div>

            {/* Multi-Vehicle Capacity Allocation Strip (Displayed automatically when multiple vehicle classes are reserved) */}
            {isMultiVehicleClass && (
              <div className="mt-3.5 px-3 py-2 rounded-xl bg-sky-50/60 border border-sky-200/70 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[9.5px] font-black uppercase tracking-wider text-sky-800 inline-flex items-center gap-1 mr-0.5">
                    <Bus className="w-3 h-3 text-sky-600" />
                    Vehicles:
                  </span>
                  {fleetManifest.units.map((u, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-sky-200/90 text-[10.5px] font-extrabold text-slate-900 shadow-2xs"
                    >
                      <span>
                        {u.count}&times; {u.type}
                      </span>
                      <span className="text-[9.5px] font-bold text-sky-700">
                        ({u.count > 1 ? `${u.seatsPerUnit} Seats/ea` : `${u.seatsPerUnit} Seats`})
                      </span>
                    </span>
                  ))}
                </div>
                <span className="text-[10px] font-black text-sky-900 whitespace-nowrap">
                  Total Capacity: {fleetManifest.totalSeats} Seats
                </span>
              </div>
            )}

            {/* Assigned Vehicle (Make, Model, Serie, Plate, Capacity) & Driver (First, Last Name) Manifest Strip */}
            {(assignedVehicles.length > 0 || assignedDrivers.length > 0) && (
              <div className="mt-3.5 px-3.5 py-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1.5">
                {assignedVehicles.map((v, idx) => (
                  <div key={v.id || idx} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-black uppercase tracking-wider text-[9.5px] text-emerald-800 inline-flex items-center gap-1">
                      <Bus className="w-3 h-3 text-emerald-600" />
                      Assigned Vehicle{assignedVehicles.length > 1 ? ` #${idx + 1}` : ""}:
                    </span>
                    <span className="font-bold text-slate-900">
                      {v.make} {v.model} &bull; Serie: {v.serie || "Standard"} &bull; Plate:{" "}
                      <strong className="font-mono">{v.plateNumber}</strong> &bull; {v.capacity || passengersCount} Pax
                    </span>
                  </div>
                ))}
                {assignedDrivers.map((d, idx) => (
                  <div key={d.id || idx} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-black uppercase tracking-wider text-[9.5px] text-emerald-800 inline-flex items-center gap-1">
                      <Users className="w-3 h-3 text-emerald-600" />
                      Assigned Driver{assignedDrivers.length > 1 ? ` #${idx + 1}` : ""}:
                    </span>
                    <span className="font-bold text-slate-900">
                      {`${d.firstName || ""} ${d.lastName || ""}`.trim() || d.fullName}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Itemized Fare Summary Strip when Additional Services (e.g. Meet & Greet) are included */}
            {validAdditionalServices.length > 0 && typeof totalPrice === "number" && totalPrice > 0 && (
              <div className="mt-4 pt-3.5 border-t border-dashed border-slate-200">
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 space-y-1">
                  <div className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                    Itemized Fare Summary
                  </div>
                  {typeof resolvedVehicleCost === "number" && (
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 gap-2">
                      <span className="truncate">Vehicle Cost ({fleetManifest.summaryWithCapacity})</span>
                      <span className="font-extrabold text-slate-900 whitespace-nowrap">
                        {currency}{" "}
                        {resolvedVehicleCost.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  )}
                  {validAdditionalServices.map((svc, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs font-bold text-sky-700">
                      <span>{svc.label}</span>
                      <span className="font-extrabold whitespace-nowrap">
                        + {currency}{" "}
                        {Number(svc.grossAmount).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-xs font-black text-slate-950 pt-1 border-t border-slate-200">
                    <span>Total Booking Fare</span>
                    <span className="text-emerald-700">{formattedFare}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT / BOTTOM: Perforated Boarding Pass Stub with QR & Barcode */}
          {!compact && (
            <div className="relative bg-slate-50/90 border-t-2 lg:border-t-0 lg:border-l-2 border-dashed border-slate-200 p-6 sm:p-7 flex flex-col items-center justify-between text-center">
              <div className="hidden lg:block absolute -top-3.5 -left-3.5 w-7 h-7 rounded-full bg-[#020617]" />
              <div className="hidden lg:block absolute -bottom-3.5 -left-3.5 w-7 h-7 rounded-full bg-[#020617]" />
              <div className="lg:hidden absolute -top-3.5 -left-3.5 w-7 h-7 rounded-full bg-[#020617]" />
              <div className="lg:hidden absolute -top-3.5 -right-3.5 w-7 h-7 rounded-full bg-[#020617]" />

              <div className="w-full flex items-center justify-between text-left pb-3 border-b border-slate-200/80">
                <div>
                  <span className="block text-[9px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
                    Route
                  </span>
                  <span className="text-sm font-black text-slate-900">
                    {validStops.length > 0
                      ? `${originHub.code} → +${validStops.length} → ${destHub.code}`
                      : `${originHub.code} → ${destHub.code}`}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[9px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
                    Pax / Cap
                  </span>
                  <span className="text-sm font-black text-slate-900">
                    {passengersCount}/{fleetManifest.totalSeats}
                  </span>
                </div>
              </div>

              {/* Scannable E-Ticket QR */}
              <div className="my-4 p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
                <DeterministicTicketQrSvg
                  value={`https://client.transhola.com/trips/${bookingRef}`}
                  size={116}
                />
              </div>

              <div className="w-full space-y-2">
                <div>
                  <span className="block text-[9px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
                    Record Locator (PNR)
                  </span>
                  <span className="block text-base font-mono font-black tracking-wider text-slate-950">
                    {bookingRef}
                  </span>
                </div>

                <div className="pt-1">
                  <AviationBarcodeSvg value={`${bookingRef}-${eTicketNumber}`} />
                </div>

                {issuedDate && (
                  <p className="text-[9px] font-semibold uppercase tracking-widest text-slate-400 pt-0.5">
                    Issued {issuedDate}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Clean Action Bar Below the Ticket */}
      <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        {onViewTrip && (
          <button
            type="button"
            onClick={onViewTrip}
            className="flex-1 h-13 px-6 rounded-2xl bg-white hover:bg-slate-100 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-[0.99] cursor-pointer"
          >
            View Trip Itinerary
            <ArrowRight className="w-4 h-4" />
          </button>
        )}

        {onOpenReceipt && (
          <button
            type="button"
            onClick={onOpenReceipt}
            className="h-13 px-5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-sky-400" />
            Download E-Ticket PDF
          </button>
        )}

        {onNewBooking && (
          <button
            type="button"
            onClick={onNewBooking}
            className="h-13 px-5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            New Booking
          </button>
        )}
      </div>
    </div>
  )
}
