import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { resolveVerifiedUserFromCookiesOrHeader } from "@/lib/auth/clientSession"

export const dynamic = "force-dynamic"

const GIS_ENGINE_URL =
  process.env.GIS_ENGINE_URL ||
  (process.env.KUBERNETES_SERVICE_HOST
    ? "http://gis-engine:4000"
    : "http://localhost:4000")

const RATE_ENGINE_URL =
  process.env.RATE_ENGINE_URL ||
  (process.env.KUBERNETES_SERVICE_HOST
    ? "http://rate-engine:4010"
    : "http://localhost:4010")

interface CoordPair {
  lat: number
  lon: number
}

interface StopInput {
  address: string
  coord?: CoordPair | null
  waitMin?: number
}

export interface TripFieldChange {
  field: string
  label: string
  before: string
  after: string
}

function haversineKm(a: CoordPair, b: CoordPair): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLon = ((b.lon - a.lon) * Math.PI) / 180
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

function normalizeCoord(raw: any): CoordPair | null {
  if (!raw) return null
  const c = raw.coordinate || raw
  const lat = Number(c.lat ?? c.latitude)
  const lon = Number(c.lon ?? c.lng ?? c.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
    return null
  }
  return { lat, lon }
}

async function geocodeAddressIfNeeded(address: string, countryCode?: string): Promise<CoordPair | null> {
  if (!address || address.trim().length < 3) return null
  const ccParam = countryCode ? `&country=${encodeURIComponent(countryCode)}` : ""
  const endpoints = [
    `${GIS_ENGINE_URL}/api/v1/gis/smart-search?q=${encodeURIComponent(address.trim())}${ccParam}`,
    `${GIS_ENGINE_URL}/api/v1/gis/search?q=${encodeURIComponent(address.trim())}&limit=1${ccParam}`,
  ]
  for (const endpoint of endpoints) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1800)
    try {
      const res = await fetch(endpoint, { signal: ctrl.signal })
      clearTimeout(timer)
      if (res.ok) {
        const json = await res.json()
        const first = json?.results?.[0] || json?.features?.[0]
        const c = normalizeCoord(first?.coordinate || first)
        if (c) return c
      }
    } catch {
      clearTimeout(timer)
    }
  }
  return null
}

async function computeOsrmRoute(waypoints: CoordPair[]): Promise<{
  distanceMeters: number
  durationSeconds: number
  geometry: any
}> {
  if (waypoints.length < 2) {
    return { distanceMeters: 0, durationSeconds: 0, geometry: null }
  }
  const coordStr = waypoints.map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)}`).join(";")
  const urls = [
    `${GIS_ENGINE_URL}/api/v1/gis/osrm/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
    `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
  ]
  for (const url of urls) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 2400)
    try {
      const res = await fetch(url, { signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) continue
      const json = await res.json()
      const r = json?.routes?.[0]
      if (r && Number(r.distance) > 0) {
        return {
          distanceMeters: Math.round(Number(r.distance)),
          durationSeconds: Math.round(Number(r.duration || 0)),
          geometry: r.geometry || null,
        }
      }
    } catch {
      clearTimeout(timer)
    }
  }

  let totalKm = 0
  for (let i = 1; i < waypoints.length; i++) {
    totalKm += haversineKm(waypoints[i - 1], waypoints[i]) * 1.28
  }
  return {
    distanceMeters: Math.round(totalKm * 1000),
    durationSeconds: Math.round((totalKm / 65) * 3600),
    geometry: null,
  }
}

function parseIsoDateTime(dateStr?: string, timeStr?: string, fallbackIso?: string): string {
  if (dateStr) {
    const cleanDate = dateStr.trim()
    const cleanTime = (timeStr || "09:00").trim()
    const candidate = new Date(`${cleanDate}T${cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime}`)
    if (!Number.isNaN(candidate.getTime())) {
      return candidate.toISOString()
    }
  }
  return fallbackIso || new Date().toISOString()
}

function normalizeTripTypeSlug(raw?: string): "one-way" | "roundtrip" | "shuttle" {
  const s = String(raw || "one-way").toLowerCase().trim()
  if (s.includes("round") || s === "multi-day") return "roundtrip"
  if (s.includes("shuttle")) return "shuttle"
  return "one-way"
}

function formatTripTypeLabel(slug: string): string {
  if (slug === "roundtrip") return "Round Trip"
  if (slug === "shuttle") return "Shuttle"
  return "One Way"
}

function resolveFleetScalingForPassengers(params: {
  oldPassengers: number
  newPassengers: number
  oldVehicleCount: number
  oldVehicleType: string
  optionVehicles?: any[]
}): {
  newVehicleCount: number
  newVehicleType: string
  capacityMultiplier: number
  totalSeatsAfter: number
} {
  const { newPassengers, oldVehicleCount, oldVehicleType, optionVehicles } = params
  let unitSeatCapacity = 0
  if (Array.isArray(optionVehicles) && optionVehicles.length > 0) {
    const totalCurrentSeats = optionVehicles.reduce(
      (sum, v) => sum + Number(v.capacity || v.seats || 0) * Math.max(1, Number(v.count || 1)),
      0
    )
    const totalCurrentUnits = optionVehicles.reduce(
      (sum, v) => sum + Math.max(1, Number(v.count || 1)),
      0
    )
    if (totalCurrentSeats > 0 && totalCurrentUnits > 0) {
      unitSeatCapacity = Math.round(totalCurrentSeats / totalCurrentUnits)
    }
  }

  if (unitSeatCapacity <= 0) {
    const lowerType = String(oldVehicleType || "").toLowerCase()
    if (lowerType.includes("charter") || lowerType.includes("motorcoach") || lowerType.includes("56")) {
      unitSeatCapacity = 56
    } else if (lowerType.includes("mini coach") || lowerType.includes("33") || lowerType.includes("35")) {
      unitSeatCapacity = 33
    } else if (lowerType.includes("minibus") || lowerType.includes("24")) {
      unitSeatCapacity = 24
    } else if (lowerType.includes("sprinter") || lowerType.includes("van") || lowerType.includes("14")) {
      unitSeatCapacity = 14
    } else if (lowerType.includes("suv")) {
      unitSeatCapacity = 6
    } else if (lowerType.includes("sedan")) {
      unitSeatCapacity = 3
    } else {
      unitSeatCapacity = Math.max(14, Math.ceil(Math.max(1, params.oldPassengers) / Math.max(1, oldVehicleCount)))
    }
  }

  const baseCount = Math.max(1, oldVehicleCount)
  const requiredUnits = Math.max(1, Math.ceil(newPassengers / unitSeatCapacity))

  // Only scale down if client explicitly reduced passengers by a full vehicle tier; always scale up if capacity exceeded
  const newVehicleCount = requiredUnits
  const capacityMultiplier = newVehicleCount / baseCount
  const cleanBaseName = String(oldVehicleType || "Charter Vehicle").replace(/^\d+\s*[x×]\s*/i, "").trim()
  const newVehicleType =
    newVehicleCount > 1 ? `${newVehicleCount} × ${cleanBaseName}` : cleanBaseName

  return {
    newVehicleCount,
    newVehicleType,
    capacityMultiplier,
    totalSeatsAfter: newVehicleCount * unitSeatCapacity,
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get("authorization")
    )
    if (!resolved?.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }

    const admin = createAdminClient() as any
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)
    let bQuery = admin.from("bookings").select("id, booking_ref, user_id, customer_id, status, price, total_price, currency, created_at, booking_details")
    bQuery = isUuid ? bQuery.eq("id", rawId) : bQuery.eq("booking_ref", rawId.toUpperCase())
    const { data: booking } = await bQuery.maybeSingle()

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 })
    }

    const ownerId = booking.user_id || booking.customer_id
    if (ownerId && String(ownerId) !== String(resolved.user.id)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const refClause = booking.booking_ref ? `,metadata->>booking_ref.eq.${booking.booking_ref}` : ""
    const { data: auditRows } = await admin
      .from("audit_logs")
      .select("id, action, actor, actor_name, platform, status, detail, metadata, details, created_at")
      .or(`entity_id.eq.${booking.id},target_id.eq.${booking.id},metadata->>booking_id.eq.${booking.id},metadata->>id.eq.${booking.id}${refClause}`)
      .order("created_at", { ascending: false })
      .limit(80)

    const details = booking.booking_details || {}
    const modHistory = Array.isArray(details.modificationHistory) ? details.modificationHistory : []
    const operatorChangeRequests = Array.isArray(details.operatorChangeRequests)
      ? details.operatorChangeRequests
      : []

    // Sanitize audit metadata for client view (strip internal operatorPayout numbers, preserve exact actor & role!)
    const clientSafeLogs = (auditRows || []).map((row: any) => {
      const meta = row.metadata && typeof row.metadata === "object" ? { ...row.metadata } : {}
      const detObj = row.details && typeof row.details === "object" ? row.details : {}
      if (meta.financial_impact) {
        const { operatorPayoutBefore, operatorPayoutAfter, ...publicFin } = meta.financial_impact
        meta.financial_impact = publicFin
      }
      const actorName =
        row.actor_name ||
        meta.actor_name ||
        row.actor ||
        (row.platform === "superadmin" ? "TransHola SuperAdmin" : "System")
      const actorRole =
        meta.actor_role ||
        (row.platform === "clients-web"
          ? "Client"
          : row.platform === "fleet-operators"
            ? "Fleet Operator"
            : row.platform === "superadmin"
              ? "SuperAdmin"
              : "System")

      return {
        id: row.id,
        action: row.action,
        actor: actorName,
        actorRole,
        actorPortal: meta.actor_portal || row.platform || "system",
        requestedBy: meta.requested_by || null,
        decidedBy: meta.decided_by || null,
        status: row.status || "success",
        detail: row.detail || detObj.summary || "",
        metadata: meta,
        created_at: row.created_at,
      }
    })

    return NextResponse.json({
      success: true,
      auditLogs: clientSafeLogs,
      modificationHistory: modHistory.map((m: any) => {
        const { operatorPayoutBefore, operatorPayoutAfter, ...safeMod } = m || {}
        return safeMod
      }),
      operatorChangeRequests,
      createdAt: booking.created_at,
      currency: booking.currency || details.currency || "AED",
      currentPrice: Number(booking.total_price ?? booking.price ?? 0),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load history" }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get("authorization")
    )
    if (!resolved?.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }

    const body = await request.json()
    const mode: "preview" | "commit" = body?.mode === "commit" ? "commit" : "preview"

    const admin = createAdminClient() as any
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)
    let bQuery = admin
      .from("bookings")
      .select("*, booking_legs(*, booking_stops(*))")
    bQuery = isUuid ? bQuery.eq("id", rawId) : bQuery.eq("booking_ref", rawId.toUpperCase())
    const { data: booking, error: fetchErr } = await bQuery.maybeSingle()

    if (fetchErr || !booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 })
    }

    const ownerId = booking.user_id || booking.customer_id
    if (ownerId && String(ownerId) !== String(resolved.user.id)) {
      return NextResponse.json({ error: "You can only edit your own bookings." }, { status: 403 })
    }

    const currentStatus = String(booking.status || "confirmed").toLowerCase()
    if (["completed", "cancelled", "canceled", "no_show", "in_progress", "en_route", "arrived"].includes(currentStatus)) {
      return NextResponse.json(
        { error: `Self-service trip updates are locked because this reservation is '${currentStatus.replace(/_/g, " ")}'.` },
        { status: 400 }
      )
    }

    const details =
      booking.booking_details && typeof booking.booking_details === "object"
        ? { ...booking.booking_details }
        : {}

    const countryCode = String(booking.country_code || details.countryCode || "AE").toUpperCase()
    const currency = String(booking.currency || details.currency || "AED").toUpperCase()

    // Old baseline values
    const oldPickupAddr = String(booking.pickup_location || booking.pickup_address || details.pickup?.address || "").trim()
    const oldDropoffAddr = String(booking.dropoff_location || booking.dropoff_address || details.dropoff?.address || "").trim()
    const oldPickupCoord =
      normalizeCoord(details.pickup) ||
      normalizeCoord({ lat: booking.pickup_lat, lon: booking.pickup_lng })
    const oldDropoffCoord =
      normalizeCoord(details.dropoff) ||
      normalizeCoord({ lat: booking.dropoff_lat, lon: booking.dropoff_lng })
    const oldStops: StopInput[] = Array.isArray(details.stops)
      ? details.stops.map((s: any) => ({
          address: String(s?.value || s?.address || s?.name || "").trim(),
          coord: normalizeCoord(s?.loc || s?.coordinate || s),
          waitMin: Number(s?.waitMin || 15),
        })).filter((s: StopInput) => Boolean(s.address))
      : []

    const oldStartIso = booking.scheduled_at || booking.pickup_date || booking.start_time || new Date().toISOString()
    const oldStartMs = new Date(oldStartIso).getTime()
    if (Number.isFinite(oldStartMs) && oldStartMs < Date.now() - 15 * 60_000) {
      return NextResponse.json(
        {
          error:
            "Self-service trip editing is closed because the scheduled departure window has already elapsed. Please contact 24/7 Dispatch Support via Live Chat or VoIP.",
        },
        { status: 400 }
      )
    }
    const oldEndIso =
      booking.end_time ||
      new Date(new Date(oldStartIso).getTime() + 4 * 3600_000).toISOString()
    const oldPassengers = Math.max(1, Number(booking.passengers ?? details.passengers ?? 1))
    const oldTripType = normalizeTripTypeSlug(booking.trip_type || details.tripType)
    const oldNotes = String(details.notes || details.specialInstructions || "").trim()
    const oldVehicleCount = Math.max(1, Number(booking.vehicle_count || 1))
    const oldVehicleType = String(booking.vehicle_type || details.option?.title || "Charter Bus")
    const previousTotal = Math.round(Number(booking.total_price ?? booking.price ?? details.option?.price ?? 0) * 100) / 100

    // Resolve old distance in km
    const oldMeters = Number(booking.total_distance_meters || 0)
    const oldDistanceKm =
      oldMeters > 0
        ? Math.round((oldMeters / 1000) * 10) / 10
        : Number(details.distance || 0) > 0
        ? Math.round(Number(details.distance) * 10) / 10
        : 30

    // Proposed new values
    const newPickupAddr = String(body?.pickupAddress ?? oldPickupAddr).trim() || oldPickupAddr
    const newDropoffAddr = String(body?.dropoffAddress ?? oldDropoffAddr).trim() || oldDropoffAddr
    const newPassengers = Math.max(1, Math.min(2000, Number(body?.passengers ?? oldPassengers) || oldPassengers))
    const newTripType = normalizeTripTypeSlug(body?.tripType ?? oldTripType)
    const newNotes = String(body?.notes ?? oldNotes).trim()

    const newStopsInput: StopInput[] = Array.isArray(body?.stops)
      ? body.stops
          .map((s: any) => ({
            address: String(s?.address || s?.value || "").trim(),
            coord: normalizeCoord(s?.coord || s?.loc || s),
            waitMin: Math.max(0, Number(s?.waitMin ?? 15)),
          }))
          .filter((s: StopInput) => Boolean(s.address))
      : oldStops

    const newStartIso = parseIsoDateTime(body?.startDate, body?.startTime, oldStartIso)
    if (new Date(newStartIso).getTime() < Date.now() - 5 * 60_000) {
      return NextResponse.json(
        { error: "Updated pickup date & time must be in the future." },
        { status: 400 }
      )
    }

    // Resolve coordinates (geocode only if address text changed and client didn't supply new coord)
    let newPickupCoord = normalizeCoord(body?.pickupCoord)
    if (!newPickupCoord) {
      newPickupCoord =
        newPickupAddr.toLowerCase() === oldPickupAddr.toLowerCase() && oldPickupCoord
          ? oldPickupCoord
          : (await geocodeAddressIfNeeded(newPickupAddr, countryCode)) || oldPickupCoord
    }

    let newDropoffCoord = normalizeCoord(body?.dropoffCoord)
    if (!newDropoffCoord) {
      newDropoffCoord =
        newDropoffAddr.toLowerCase() === oldDropoffAddr.toLowerCase() && oldDropoffCoord
          ? oldDropoffCoord
          : (await geocodeAddressIfNeeded(newDropoffAddr, countryCode)) || oldDropoffCoord
    }

    const resolvedStops: StopInput[] = []
    for (const st of newStopsInput) {
      let c = st.coord
      if (!c) {
        const matchOld = oldStops.find((o) => o.address.toLowerCase() === st.address.toLowerCase())
        c = matchOld?.coord || (await geocodeAddressIfNeeded(st.address, countryCode))
      }
      resolvedStops.push({ ...st, coord: c })
    }

    // Check whether route or stops changed
    const stopsBeforeSig = oldStops.map((s) => s.address.toLowerCase()).join("||")
    const stopsAfterSig = resolvedStops.map((s) => s.address.toLowerCase()).join("||")
    const routeChanged =
      newPickupAddr.toLowerCase() !== oldPickupAddr.toLowerCase() ||
      newDropoffAddr.toLowerCase() !== oldDropoffAddr.toLowerCase() ||
      stopsBeforeSig !== stopsAfterSig ||
      (newPickupCoord &&
        oldPickupCoord &&
        haversineKm(newPickupCoord, oldPickupCoord) > 0.15) ||
      (newDropoffCoord &&
        oldDropoffCoord &&
        haversineKm(newDropoffCoord, oldDropoffCoord) > 0.15)

    // Compute real OSRM road route if route or tripType changed (or if polyline missing)
    const orderedCoords: CoordPair[] = []
    if (newPickupCoord) orderedCoords.push(newPickupCoord)
    for (const st of resolvedStops) {
      if (st.coord) orderedCoords.push(st.coord)
    }
    if (newDropoffCoord) orderedCoords.push(newDropoffCoord)

    let newDistanceKm = oldDistanceKm
    let newDurationSeconds = Number(booking.total_duration_seconds || details.duration || 3600)
    let newRouteGeometry = details.routePolyline || null

    if (orderedCoords.length >= 2 && (routeChanged || newTripType !== oldTripType || !newRouteGeometry)) {
      const osrm = await computeOsrmRoute(orderedCoords)
      const legMult = newTripType === "roundtrip" ? 2 : 1
      if (osrm.distanceMeters > 0) {
        newDistanceKm = Math.round(((osrm.distanceMeters * legMult) / 1000) * 10) / 10
        newDurationSeconds = Math.round(osrm.durationSeconds * legMult)
      }
      if (osrm.geometry) {
        newRouteGeometry = osrm.geometry
      }
    } else if (!routeChanged && newTripType !== oldTripType) {
      const oldMult = oldTripType === "roundtrip" ? 2 : 1
      const newMult = newTripType === "roundtrip" ? 2 : 1
      newDistanceKm = Math.round(((oldDistanceKm / oldMult) * newMult) * 10) / 10
      newDurationSeconds = Math.round((newDurationSeconds / oldMult) * newMult)
    }

    // End ISO (respect explicit endDate/endTime if provided, else start + duration + boarding buffers)
    const newEndIso =
      body?.endDate && body?.endTime
        ? parseIsoDateTime(body.endDate, body.endTime, oldEndIso)
        : new Date(
            new Date(newStartIso).getTime() +
              Math.max(3600_000, (newDurationSeconds + 45 * 60) * 1000)
          ).toISOString()

    // Fleet scaling for updated passenger count
    const fleetScale = resolveFleetScalingForPassengers({
      oldPassengers,
      newPassengers,
      oldVehicleCount,
      oldVehicleType,
      optionVehicles: details.option?.vehicles,
    })

    // Dynamic Fee Recalculation
    // 1. If route, tripType, and vehicle capacity tier are unchanged -> base fare stays identical to contracted fare
    let newBaseFare = previousTotal
    const pricingInputsChanged =
      routeChanged ||
      newTripType !== oldTripType ||
      fleetScale.newVehicleCount !== oldVehicleCount

    if (pricingInputsChanged) {
      let engineFareResolved = false
      // Query Sovereign Rate Engine first for exact market pricing
      try {
        const rateCtrl = new AbortController()
        const rateTimer = setTimeout(() => rateCtrl.abort(), 2200)
        const rateRes = await fetch(`${RATE_ENGINE_URL}/api/v1/rates/calculate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            countryCode,
            currency,
            passengers: newPassengers,
            distanceKm: Math.max(5, newDistanceKm),
            durationHours: Math.max(1, newDurationSeconds / 3600),
            tripType: newTripType,
            stopsCount: resolvedStops.length,
          }),
          signal: rateCtrl.signal,
        })
        clearTimeout(rateTimer)
        if (rateRes.ok) {
          const rJson = await rateRes.json()
          const bestOpt = rJson?.options?.[0] || rJson?.recommended?.[0]
          const candidatePrice = Number(bestOpt?.totalPrice ?? bestOpt?.price ?? 0)
          if (candidatePrice > 0) {
            newBaseFare = Math.round(candidatePrice * 100) / 100
            engineFareResolved = true
          }
        }
      } catch {}

      if (!engineFareResolved) {
        // Deterministic proportional contract-rate formula:
        // 35% fixed dispatch/positioning base + 65% distance/stop variable component, scaled by fleet units
        const distRatio =
          oldDistanceKm > 1 ? Math.max(0.45, newDistanceKm / oldDistanceKm) : 1
        const extraStopsDelta = Math.max(0, resolvedStops.length - oldStops.length) * 45
        const scaled =
          previousTotal * (0.35 + 0.65 * distRatio) * fleetScale.capacityMultiplier +
          extraStopsDelta
        newBaseFare = Math.round(Math.max(120, scaled) * 100) / 100
      }
    }

    // Short-notice dispatch amendment fee (< 24h before original pickup when an operator is already assigned & schedule/route changed)
    const scheduleChanged =
      Math.abs(new Date(newStartIso).getTime() - new Date(oldStartIso).getTime()) >= 60_000
    const hoursUntilOriginalPickup =
      (new Date(oldStartIso).getTime() - Date.now()) / 3600_000
    const isShortNotice =
      Boolean(booking.assigned_operator_id) &&
      hoursUntilOriginalPickup > 0 &&
      hoursUntilOriginalPickup < 24 &&
      (routeChanged || scheduleChanged || fleetScale.newVehicleCount !== oldVehicleCount)

    const shortNoticeAmendmentFee = isShortNotice
      ? Math.round(Math.min(250, Math.max(25, newBaseFare * 0.05)) * 100) / 100
      : 0

    const newTotal = Math.round((newBaseFare + shortNoticeAmendmentFee) * 100) / 100
    const feeDelta = Math.round((newTotal - previousTotal) * 100) / 100

    // Recalculate Operator Pre-Calculated Net Payout proportionally (respecting market commission)
    const oldOperatorPayout = Number(
      details.operatorPayout ??
        details.option?.operatorPayout ??
        Math.round(previousTotal * 0.9 * 100) / 100
    )
    const effectivePayoutRatio =
      previousTotal > 0 && oldOperatorPayout > 0 && oldOperatorPayout <= previousTotal
        ? oldOperatorPayout / previousTotal
        : 0.9
    const newOperatorPayout = Math.round(newTotal * effectivePayoutRatio * 100) / 100

    // Build structured field-by-field diff
    const changes: TripFieldChange[] = []
    if (newPickupAddr !== oldPickupAddr) {
      changes.push({
        field: "pickup_location",
        label: "Pickup Location",
        before: oldPickupAddr,
        after: newPickupAddr,
      })
    }
    if (newDropoffAddr !== oldDropoffAddr) {
      changes.push({
        field: "dropoff_location",
        label: "Destination Location",
        before: oldDropoffAddr,
        after: newDropoffAddr,
      })
    }
    if (stopsBeforeSig !== stopsAfterSig) {
      changes.push({
        field: "stops",
        label: "Intermediate Stops",
        before: oldStops.length > 0 ? oldStops.map((s) => s.address).join(" → ") : "Direct (0 stops)",
        after:
          resolvedStops.length > 0
            ? resolvedStops.map((s) => s.address).join(" → ")
            : "Direct (0 stops)",
      })
    }
    if (scheduleChanged) {
      changes.push({
        field: "pickup_date",
        label: "Pickup Schedule",
        before: new Date(oldStartIso).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        after: new Date(newStartIso).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
      })
    }
    if (newPassengers !== oldPassengers) {
      changes.push({
        field: "passengers",
        label: "Passengers",
        before: `${oldPassengers} Pax`,
        after: `${newPassengers} Pax`,
      })
    }
    if (newTripType !== oldTripType) {
      changes.push({
        field: "trip_type",
        label: "Trip Type",
        before: formatTripTypeLabel(oldTripType),
        after: formatTripTypeLabel(newTripType),
      })
    }
    if (fleetScale.newVehicleCount !== oldVehicleCount) {
      changes.push({
        field: "vehicle_allocation",
        label: "Fleet Requirement",
        before: `${oldVehicleCount} × ${oldVehicleType.replace(/^\d+\s*[x×]\s*/i, "")}`,
        after: fleetScale.newVehicleType,
      })
    }
    if (newNotes !== oldNotes) {
      changes.push({
        field: "notes",
        label: "Special Instructions",
        before: oldNotes || "None",
        after: newNotes || "None",
      })
    }

    const previewResponse = {
      success: true,
      mode,
      hasChanges: changes.length > 0,
      changes,
      routeMetrics: {
        distanceKmBefore: oldDistanceKm,
        distanceKmAfter: newDistanceKm,
        durationMinutesAfter: Math.round(newDurationSeconds / 60),
      },
      fleetSummary: {
        vehicleCountBefore: oldVehicleCount,
        vehicleCountAfter: fleetScale.newVehicleCount,
        vehicleLabelAfter: fleetScale.newVehicleType,
        totalSeatsAfter: fleetScale.totalSeatsAfter,
      },
      financial: {
        currency,
        previousTotal,
        newBaseFare,
        shortNoticeAmendmentFee,
        isShortNotice,
        newTotal,
        feeDelta,
        feeStatus:
          feeDelta > 0.01
            ? "additional_charge"
            : feeDelta < -0.01
            ? "credit_refund"
            : "no_change",
      },
    }

    if (mode === "preview") {
      return NextResponse.json(previewResponse)
    }

    if (changes.length === 0) {
      return NextResponse.json(
        { error: "No modifications detected on this trip." },
        { status: 400 }
      )
    }

    // Resolve Client Actor Name
    const { data: clientProf } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", resolved.user.id)
      .maybeSingle()
    const actorName =
      String(
        clientProf?.full_name ||
          resolved.user.user_metadata?.full_name ||
          resolved.user.email?.split("@")[0] ||
          "Registered Client"
      ).trim()

    const nowIso = new Date().toISOString()
    const bookingRef = String(booking.booking_ref || details.ref || `TRN-${String(booking.id).slice(0, 6).toUpperCase()}`)
    const modificationId = crypto.randomUUID()

    const modificationEntry = {
      id: modificationId,
      timestamp: nowIso,
      actorName,
      actorRole: "Client",
      actorId: resolved.user.id,
      changes,
      currency,
      previousTotal,
      newBaseFare,
      shortNoticeAmendmentFee,
      newTotal,
      feeDelta,
      operatorPayoutBefore: oldOperatorPayout,
      operatorPayoutAfter: newOperatorPayout,
      distanceKmBefore: oldDistanceKm,
      distanceKmAfter: newDistanceKm,
    }

    const existingModHistory = Array.isArray(details.modificationHistory)
      ? details.modificationHistory
      : []
    const existingFeeAdj = Array.isArray(details.feeAdjustments)
      ? details.feeAdjustments
      : []

    const updatedOption = details.option
      ? {
          ...details.option,
          title: fleetScale.newVehicleType,
          label: fleetScale.newVehicleType,
          price: newTotal,
          operatorPayout: newOperatorPayout,
        }
      : {
          title: fleetScale.newVehicleType,
          price: newTotal,
          operatorPayout: newOperatorPayout,
        }

    const updatedDetails = {
      ...details,
      pickup: {
        ...(typeof details.pickup === "object" ? details.pickup : {}),
        address: newPickupAddr,
        name: newPickupAddr,
        coordinate: newPickupCoord || details.pickup?.coordinate,
      },
      dropoff: {
        ...(typeof details.dropoff === "object" ? details.dropoff : {}),
        address: newDropoffAddr,
        name: newDropoffAddr,
        coordinate: newDropoffCoord || details.dropoff?.coordinate,
      },
      stops: resolvedStops.map((s) => ({
        value: s.address,
        address: s.address,
        waitMin: s.waitMin ?? 15,
        loc: s.coord ? { coordinate: s.coord, address: s.address } : undefined,
      })),
      startDate: body?.startDate || details.startDate,
      startTime: body?.startTime || details.startTime,
      endDate: body?.endDate || details.endDate,
      endTime: body?.endTime || details.endTime,
      passengers: newPassengers,
      tripType: newTripType,
      notes: newNotes,
      specialInstructions: newNotes,
      distance: newDistanceKm,
      duration: newDurationSeconds,
      routePolyline: newRouteGeometry,
      operatorPayout: newOperatorPayout,
      option: updatedOption,
      lastModifiedAt: nowIso,
      lastModifiedBy: actorName,
      modificationHistory: [modificationEntry, ...existingModHistory],
      feeAdjustments:
        Math.abs(feeDelta) > 0.01
          ? [
              {
                id: modificationId,
                timestamp: nowIso,
                previousTotal,
                newTotal,
                feeDelta,
                shortNoticeAmendmentFee,
                currency,
                status: feeDelta > 0 ? "charged" : "credited",
              },
              ...existingFeeAdj,
            ]
          : existingFeeAdj,
    }

    const updateRow: Record<string, any> = {
      pickup_location: newPickupAddr,
      pickup_address: newPickupAddr,
      pickup_lat: newPickupCoord?.lat ?? booking.pickup_lat,
      pickup_lng: newPickupCoord?.lon ?? booking.pickup_lng,
      dropoff_location: newDropoffAddr,
      dropoff_address: newDropoffAddr,
      dropoff_lat: newDropoffCoord?.lat ?? booking.dropoff_lat,
      dropoff_lng: newDropoffCoord?.lon ?? booking.dropoff_lng,
      scheduled_at: newStartIso,
      pickup_date: newStartIso,
      start_time: newStartIso,
      end_time: newEndIso,
      passengers: newPassengers,
      trip_type: newTripType,
      vehicle_count: fleetScale.newVehicleCount,
      vehicle_type: fleetScale.newVehicleType,
      total_distance_meters: Math.round(newDistanceKm * 1000),
      total_duration_seconds: newDurationSeconds,
      price: newTotal,
      total_price: newTotal,
      booking_details: updatedDetails,
      updated_at: nowIso,
    }

    const { error: updErr } = await admin
      .from("bookings")
      .update(updateRow)
      .eq("id", booking.id)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    // Keep first booking_leg & booking_stops synchronized if relational legs exist
    if (Array.isArray(booking.booking_legs) && booking.booking_legs.length > 0) {
      try {
        const firstLeg = booking.booking_legs[0]
        await admin
          .from("booking_legs")
          .update({
            start_time: newStartIso,
            end_time: newEndIso,
            distance_meters: Math.round(newDistanceKm * 1000),
            duration_seconds: newDurationSeconds,
          })
          .eq("id", firstLeg.id)

        await admin.from("booking_stops").delete().eq("leg_id", firstLeg.id)
        const newStopRows: any[] = [
          {
            leg_id: firstLeg.id,
            stop_order: 1,
            stop_role: "pickup",
            name: newPickupAddr,
            address: newPickupAddr,
            latitude: newPickupCoord?.lat ?? null,
            longitude: newPickupCoord?.lon ?? null,
          },
          ...resolvedStops.map((s, idx) => ({
            leg_id: firstLeg.id,
            stop_order: idx + 2,
            stop_role: "waypoint",
            name: s.address,
            address: s.address,
            latitude: s.coord?.lat ?? null,
            longitude: s.coord?.lon ?? null,
          })),
          {
            leg_id: firstLeg.id,
            stop_order: resolvedStops.length + 2,
            stop_role: "dropoff",
            name: newDropoffAddr,
            address: newDropoffAddr,
            latitude: newDropoffCoord?.lat ?? null,
            longitude: newDropoffCoord?.lon ?? null,
          },
        ]
        await admin.from("booking_stops").insert(newStopRows)
      } catch {}
    }

    // Record Immutable PostgreSQL Audit Log (visible on Client Log History, SuperAdmin Audit Trail, and Operator Operational Log)
    const feeSummaryText =
      feeDelta > 0.01
        ? `Fare updated ${currency} ${previousTotal.toFixed(2)} → ${currency} ${newTotal.toFixed(2)} (+${currency} ${feeDelta.toFixed(2)} adjustment)`
        : feeDelta < -0.01
        ? `Fare updated ${currency} ${previousTotal.toFixed(2)} → ${currency} ${newTotal.toFixed(2)} (-${currency} ${Math.abs(feeDelta).toFixed(2)} credit)`
        : `Fare unchanged (${currency} ${newTotal.toFixed(2)})`

    const humanDetail = `Client ${actorName} modified upcoming Trip #${bookingRef} (${changes
      .map((c) => c.label)
      .join(", ")}). ${feeSummaryText}.`

    await admin
      .from("audit_logs")
      .insert({
        action: "CLIENT_TRIP_MODIFIED",
        actor: actorName,
        actor_name: actorName,
        user_id: resolved.user.id,
        country: countryCode,
        platform: "clients-web",
        entity_type: "bookings",
        entity_id: booking.id,
        target_id: booking.id,
        status: "success",
        detail: humanDetail,
        metadata: {
          booking_id: booking.id,
          id: booking.id,
          booking_ref: bookingRef,
          actor_name: actorName,
          actor_role: "Client",
          actor_portal: "clients-web",
          platform: "clients-web",
          changes,
          financial_impact: {
            currency,
            previousTotal,
            newBaseFare,
            shortNoticeAmendmentFee,
            newTotal,
            feeDelta,
            operatorPayoutBefore: oldOperatorPayout,
            operatorPayoutAfter: newOperatorPayout,
          },
        },
      })
      .catch(() => {})

    // Notify Client Bell
    await admin
      .from("client_notifications")
      .insert({
        user_id: resolved.user.id,
        category: "booking",
        severity: "info",
        title: `Trip #${bookingRef} Updated`,
        message: `${changes.map((c) => c.label).join(", ")} updated. ${feeSummaryText}.`,
        action_url: `/trips/${booking.id}`,
        action_label: "View Itinerary",
        is_read: false,
      })
      .catch(() => {})

    // Notify Assigned Operator Bell (strictly showing Operator Net Payout — zero Gross Fare exposed!)
    if (booking.assigned_operator_id) {
      const opNetDelta = Math.round((newOperatorPayout - oldOperatorPayout) * 100) / 100
      const opPayoutMsg =
        Math.abs(opNetDelta) > 0.01
          ? `Updated Net Payout: ${currency} ${newOperatorPayout.toFixed(2)} (${opNetDelta > 0 ? "+" : ""}${currency} ${opNetDelta.toFixed(2)}).`
          : `Guaranteed Net Payout: ${currency} ${newOperatorPayout.toFixed(2)}.`
      await admin
        .from("operator_notifications")
        .insert({
          operator_id: booking.assigned_operator_id,
          operator_name: `Trip #${bookingRef}`,
          type: "trip_modified",
          status: "pending",
          read: false,
          payload: {
            title: `Trip #${bookingRef} Modified by Client`,
            message: `Updated: ${changes.map((c) => c.label).join(", ")}. ${opPayoutMsg}`,
            booking_id: booking.id,
            booking_ref: bookingRef,
            action_url: `/bookings/${booking.id}`,
          },
        })
        .catch(() => {})
    }

    return NextResponse.json({
      ...previewResponse,
      committed: true,
      modificationEntry: {
        ...modificationEntry,
        operatorPayoutBefore: undefined,
        operatorPayoutAfter: undefined,
      },
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to modify trip" },
      { status: 500 }
    )
  }
}
