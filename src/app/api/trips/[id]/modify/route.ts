import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { resolveVerifiedUserFromCookiesOrHeader } from "@/lib/auth/clientSession"
import {
  applyAdditionalServicesToOption,
  computeOptionPricingBreakdown,
} from "@/lib/additional-services-pricing"

export const dynamic = "force-dynamic"

const GIS_ENGINE_URL =
  process.env.GIS_ENGINE_URL ||
  (process.env.KUBERNETES_SERVICE_HOST
    ? "http://gis-engine:4000"
    : "http://127.0.0.1:4000")

function getInternalRateEngineUrl(): string {
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.KUBERNETES_SERVICE_HOST)
  const configured = process.env.RATE_ENGINE_INTERNAL_URL || process.env.RATE_ENGINE_URL || ""
  if (
    configured &&
    !configured.includes(":4010") &&
    !(isProd && (configured.includes("localhost") || configured.includes("127.0.0.1")))
  ) {
    return configured.replace(/\/+$/, "")
  }
  return isProd ? "http://rate-engine:4035" : "http://127.0.0.1:4035"
}

function getSuperadminEmailBaseUrl(): string {
  if (process.env.SUPERADMIN_INTERNAL_URL) {
    return process.env.SUPERADMIN_INTERNAL_URL.replace(/\/+$/, "")
  }
  if (process.env.KUBERNETES_SERVICE_HOST) {
    return "http://superadmin-service:80"
  }
  return process.env.NEXT_PUBLIC_SUPERADMIN_URL || "https://admin.transhola.com"
}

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

const COUNTRY_DEFAULT_TZ: Record<string, string> = {
  AE: "Asia/Dubai",
  SA: "Asia/Riyadh",
  QA: "Asia/Qatar",
  KW: "Asia/Kuwait",
  BH: "Asia/Bahrain",
  OM: "Asia/Muscat",
  MA: "Africa/Casablanca",
  EG: "Africa/Cairo",
  ES: "Europe/Madrid",
  PT: "Europe/Lisbon",
  FR: "Europe/Paris",
  DE: "Europe/Berlin",
  IT: "Europe/Rome",
  NL: "Europe/Amsterdam",
  BE: "Europe/Brussels",
  CH: "Europe/Zurich",
  GB: "Europe/London",
  UK: "Europe/London",
  IE: "Europe/Dublin",
  TR: "Europe/Istanbul",
  US: "America/New_York",
  CA: "America/Toronto",
  MX: "America/Mexico_City",
  BR: "America/Sao_Paulo",
  IN: "Asia/Kolkata",
  SG: "Asia/Singapore",
  JP: "Asia/Tokyo",
  AU: "Australia/Sydney",
}

// Fast 10-minute in-memory caches so "commit" after "preview" incurs 0ms geocoding & 0ms OSRM network latency
const geocodeMemCache = new Map<string, { coord: CoordPair; ts: number }>()
const osrmMemCache = new Map<
  string,
  { distanceMeters: number; durationSeconds: number; geometry: any; ts: number }
>()
const dtfCache = new Map<string, Intl.DateTimeFormat>()

function getZoneDtf(tz: string): Intl.DateTimeFormat | null {
  const clean = String(tz || "").trim()
  if (!clean) return null
  const hit = dtfCache.get(clean)
  if (hit) return hit
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: clean,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
    dtfCache.set(clean, dtf)
    return dtf
  } catch {
    return null
  }
}

function getZoneOffsetMs(epochMs: number, dtf: Intl.DateTimeFormat): number {
  const parts = dtf.formatToParts(new Date(epochMs))
  let y = 1970,
    m = 1,
    d = 1,
    h = 0,
    min = 0,
    s = 0
  for (const p of parts) {
    if (p.type === "year") y = parseInt(p.value, 10)
    else if (p.type === "month") m = parseInt(p.value, 10)
    else if (p.type === "day") d = parseInt(p.value, 10)
    else if (p.type === "hour") h = parseInt(p.value, 10) % 24
    else if (p.type === "minute") min = parseInt(p.value, 10)
    else if (p.type === "second") s = parseInt(p.value, 10)
  }
  return Date.UTC(y, m - 1, d, h, min, s) - epochMs
}

function parseDateTimeInZoneISO(
  dateStr?: string,
  timeStr?: string,
  timeZone = "Asia/Dubai",
  fallbackIso?: string
): string {
  if (!dateStr || !String(dateStr).trim()) {
    return fallbackIso || new Date().toISOString()
  }
  const isoMatch = String(dateStr)
    .trim()
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!isoMatch) {
    return fallbackIso || new Date().toISOString()
  }
  const year = parseInt(isoMatch[1], 10)
  const monthIdx = parseInt(isoMatch[2], 10) - 1
  const day = parseInt(isoMatch[3], 10)

  let hours = 9
  let minutes = 0
  if (timeStr && String(timeStr).trim()) {
    const t = String(timeStr).trim()
    const ampm = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i)
    const h24 = t.match(/^(\d{1,2}):(\d{2})/)
    if (ampm) {
      let h = parseInt(ampm[1], 10)
      minutes = parseInt(ampm[2], 10)
      const mer = ampm[3].toUpperCase()
      if (mer === "PM" && h < 12) h += 12
      if (mer === "AM" && h === 12) h = 0
      hours = h
    } else if (h24) {
      hours = Math.min(23, Math.max(0, parseInt(h24[1], 10)))
      minutes = Math.min(59, Math.max(0, parseInt(h24[2], 10)))
    }
  }

  const naiveUtcMs = Date.UTC(year, monthIdx, day, hours, minutes, 0)
  const dtf = getZoneDtf(timeZone)
  if (!dtf) return new Date(naiveUtcMs).toISOString()
  const pass1 = naiveUtcMs - getZoneOffsetMs(naiveUtcMs, dtf)
  const exact = naiveUtcMs - getZoneOffsetMs(pass1, dtf)
  return new Date(exact).toISOString()
}

function extractZoneDateAndTime(isoStr: string | undefined, timeZone: string): { date: string; time: string } {
  const d = isoStr ? new Date(isoStr) : new Date(Date.now() + 86400_000)
  const valid = !Number.isNaN(d.getTime()) ? d : new Date(Date.now() + 86400_000)
  const dtf = getZoneDtf(timeZone)
  if (!dtf) {
    return {
      date: valid.toISOString().slice(0, 10),
      time: valid.toISOString().slice(11, 16),
    }
  }
  const parts = dtf.formatToParts(valid)
  let y = "2026",
    m = "01",
    day = "01",
    h = "09",
    min = "00"
  for (const p of parts) {
    if (p.type === "year") y = p.value
    else if (p.type === "month") m = p.value
    else if (p.type === "day") day = p.value
    else if (p.type === "hour") h = String(parseInt(p.value, 10) % 24).padStart(2, "0")
    else if (p.type === "minute") min = p.value
  }
  return { date: `${y}-${m}-${day}`, time: `${h}:${min}` }
}

function formatDateTimeHumanInZone(isoStr: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(isoStr))
  } catch {
    return new Date(isoStr).toLocaleString("en-US")
  }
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
  const trimmed = String(address || "").trim()
  if (trimmed.length < 2) return null
  const cacheKey = `${String(countryCode || "").toUpperCase()}|${trimmed.toLowerCase()}`
  const cached = geocodeMemCache.get(cacheKey)
  if (cached && Date.now() - cached.ts < 600_000) {
    return cached.coord
  }

  const ccParam = countryCode ? `&country=${encodeURIComponent(countryCode)}` : ""
  const endpoints = [
    `${GIS_ENGINE_URL}/api/v1/gis/smart-search?q=${encodeURIComponent(trimmed)}${ccParam}`,
    `${GIS_ENGINE_URL}/api/v1/gis/search?q=${encodeURIComponent(trimmed)}&limit=1${ccParam}`,
  ]
  for (const endpoint of endpoints) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1100)
    try {
      const res = await fetch(endpoint, { signal: ctrl.signal })
      clearTimeout(timer)
      if (res.ok) {
        const json = await res.json()
        const first = json?.results?.[0] || json?.features?.[0]
        const c = normalizeCoord(first?.coordinate || first)
        if (c) {
          geocodeMemCache.set(cacheKey, { coord: c, ts: Date.now() })
          return c
        }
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
  const coordStr = waypoints.map((w) => `${w.lon.toFixed(5)},${w.lat.toFixed(5)}`).join(";")
  const cached = osrmMemCache.get(coordStr)
  if (cached && Date.now() - cached.ts < 600_000) {
    return {
      distanceMeters: cached.distanceMeters,
      durationSeconds: cached.durationSeconds,
      geometry: cached.geometry,
    }
  }

  const urls = [
    `${GIS_ENGINE_URL}/api/v1/gis/osrm/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
    `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
  ]
  for (const url of urls) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1300)
    try {
      const res = await fetch(url, { signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) continue
      const json = await res.json()
      const r = json?.routes?.[0]
      if (r && Number(r.distance) > 0) {
        const out = {
          distanceMeters: Math.round(Number(r.distance)),
          durationSeconds: Math.round(Number(r.duration || 0)),
          geometry: r.geometry || null,
        }
        osrmMemCache.set(coordStr, { ...out, ts: Date.now() })
        return out
      }
    } catch {
      clearTimeout(timer)
    }
  }

  let totalKm = 0
  for (let i = 1; i < waypoints.length; i++) {
    totalKm += haversineKm(waypoints[i - 1], waypoints[i]) * 1.28
  }
  const fallback = {
    distanceMeters: Math.round(totalKm * 1000),
    durationSeconds: Math.round((totalKm / 65) * 3600),
    geometry: null,
  }
  osrmMemCache.set(coordStr, { ...fallback, ts: Date.now() })
  return fallback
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

function resolveSmartFleetFallbackForCountry(
  countryCode: string,
  passengers: number,
  oldVehicleType: string
): { vehicleCount: number; vehicleLabel: string; totalSeats: number; unitTierFactor: number } {
  const tiers =
    countryCode === "AE"
      ? [
          { name: "Executive SUV", seats: 6, factor: 0.72 },
          { name: "Mini Van", seats: 7, factor: 0.76 },
          { name: "Van", seats: 14, factor: 0.86 },
          { name: "Minibus", seats: 24, factor: 1.0 },
          { name: "Mini Coach", seats: 33, factor: 1.16 },
          { name: "Charter Bus", seats: 56, factor: 1.38 },
        ]
      : [
          { name: "First-Class VIP SUV", seats: 6, factor: 0.72 },
          { name: "14-Pax VIP Sprinter", seats: 14, factor: 0.86 },
          { name: "24-Pax Executive Minibus", seats: 24, factor: 1.0 },
          { name: "33-Pax Executive Shuttle", seats: 33, factor: 1.14 },
          { name: "36-Pax Executive Mini Coach", seats: 36, factor: 1.24 },
          { name: "56-Pax Luxury Motorcoach", seats: 56, factor: 1.36 },
          { name: "81-Pax Panoramic Double Decker", seats: 81, factor: 1.92 },
        ]

  const cleanOld = String(oldVehicleType || "")
    .replace(/^\d+\s*[x×]\s*/i, "")
    .trim()
    .toLowerCase()
  const oldMatch = tiers.find((t) => cleanOld.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(cleanOld))

  // Keep current vehicle tier if a single unit still comfortably fits newPassengers
  if (oldMatch && oldMatch.seats >= passengers) {
    return {
      vehicleCount: 1,
      vehicleLabel: `1 × ${oldMatch.name}`,
      totalSeats: oldMatch.seats,
      unitTierFactor: 1.0,
    }
  }

  // Upgrade to the smallest single vehicle tier that fits newPassengers
  const singleFit = tiers.find((t) => t.seats >= passengers)
  if (singleFit) {
    const oldFactor = oldMatch?.factor || 1.0
    return {
      vehicleCount: 1,
      vehicleLabel: `1 × ${singleFit.name}`,
      totalSeats: singleFit.seats,
      unitTierFactor: singleFit.factor / oldFactor,
    }
  }

  // Multi-coach group above largest single coach capacity
  const largest = tiers[tiers.length - 1]
  const count = Math.max(1, Math.ceil(passengers / largest.seats))
  const oldFactor = oldMatch?.factor || 1.0
  return {
    vehicleCount: count,
    vehicleLabel: `${count} × ${largest.name}`,
    totalSeats: count * largest.seats,
    unitTierFactor: (count * largest.factor) / oldFactor,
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
    let bQuery = admin
      .from("bookings")
      .select("id, booking_ref, user_id, customer_id, status, price, total_price, currency, created_at, booking_details")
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

    const currentPrice = Number(booking.total_price ?? booking.price ?? 0)
    const resolvedOriginalBookingAmount = (() => {
      const explicitOrig = Number(details.originalBookingAmount || 0)
      if (explicitOrig > 0) return Math.round(explicitOrig * 100) / 100
      if (modHistory.length > 0) {
        const earliest = modHistory[modHistory.length - 1]
        const earliestPrev = Number(earliest?.previousTotal || 0)
        if (earliestPrev > 0) return Math.round(earliestPrev * 100) / 100
      }
      const optOrig = Number(details.option?.originalPrice || 0)
      if (optOrig > 0 && modHistory.length > 0) return Math.round(optOrig * 100) / 100
      return Math.round(currentPrice * 100) / 100
    })()

    return NextResponse.json({
      success: true,
      auditLogs: clientSafeLogs,
      modificationHistory: modHistory.map((m: any) => {
        const { operatorPayoutBefore, operatorPayoutAfter, ...safeMod } = m || {}
        return safeMod
      }),
      operatorChangeRequests,
      feeAdjustments: Array.isArray(details.feeAdjustments) ? details.feeAdjustments : [],
      paymentLedger: Array.isArray(details.paymentLedger) ? details.paymentLedger : [],
      originalBookingAmount: resolvedOriginalBookingAmount,
      createdAt: booking.created_at,
      currency: booking.currency || details.currency || "AED",
      currentPrice,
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
    let bQuery = admin.from("bookings").select("*, booking_legs(*, booking_stops(*))")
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
    const tripTimeZone = String(
      details.timeZone || COUNTRY_DEFAULT_TZ[countryCode] || "Asia/Dubai"
    ).trim()

    // Old baseline values
    const oldPickupAddr = String(
      booking.pickup_location || booking.pickup_address || details.pickup?.address || ""
    ).trim()
    const oldDropoffAddr = String(
      booking.dropoff_location || booking.dropoff_address || details.dropoff?.address || ""
    ).trim()
    const oldPickupCoord =
      normalizeCoord(details.pickup) ||
      normalizeCoord({ lat: booking.pickup_lat, lon: booking.pickup_lng })
    const oldDropoffCoord =
      normalizeCoord(details.dropoff) ||
      normalizeCoord({ lat: booking.dropoff_lat, lon: booking.dropoff_lng })

    const oldStops: StopInput[] = Array.isArray(details.stops)
      ? details.stops
          .map((s: any) => ({
            address: String(s?.value || s?.address || s?.loc?.address || s?.name || "").trim(),
            coord: normalizeCoord(s?.loc || s?.coord || s?.coordinate || s),
            waitMin: Math.max(0, Number(s?.waitMin ?? s?.stopDurationMin ?? 15)),
          }))
          .filter((s: StopInput) => Boolean(s.address))
      : []

    // Authoritative baseline start/end ISO in booking's timezone
    const fallbackOldStartIso =
      booking.scheduled_at || booking.pickup_date || booking.start_time || new Date().toISOString()
    const oldWallStart =
      details.startDate && details.startTime
        ? { date: String(details.startDate), time: String(details.startTime) }
        : extractZoneDateAndTime(fallbackOldStartIso, tripTimeZone)
    const oldStartIso = parseDateTimeInZoneISO(
      oldWallStart.date,
      oldWallStart.time,
      tripTimeZone,
      fallbackOldStartIso
    )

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

    // Resolve baseline end schedule from explicit itinerary fields first (never inflating short trips to a bogus +4h / 06:00 PM charter)
    const explicitOldEndTime = String(
      details.endTime ||
        details.multiDayStore?.[0]?.endTime ||
        details.estFinishTime ||
        ""
    ).trim()
    const explicitOldEndDate = String(
      details.endDate ||
        details.multiDayStore?.[0]?.dateStr ||
        details.estFinishDate ||
        details.startDate ||
        oldWallStart.date
    ).trim()

    const fallbackOldEndIso =
      booking.end_time && new Date(booking.end_time).getTime() > oldStartMs
        ? booking.end_time
        : new Date(oldStartMs + 2 * 3600_000).toISOString()
    const oldWallEnd =
      explicitOldEndDate && explicitOldEndTime
        ? { date: explicitOldEndDate, time: explicitOldEndTime }
        : extractZoneDateAndTime(fallbackOldEndIso, tripTimeZone)
    const oldEndIso = parseDateTimeInZoneISO(
      oldWallEnd.date,
      oldWallEnd.time,
      tripTimeZone,
      fallbackOldEndIso
    )

    const oldPassengers = Math.max(1, Number(booking.passengers ?? details.passengers ?? 1))
    const oldTripType = normalizeTripTypeSlug(booking.trip_type || details.tripType)
    const oldNotes = String(details.notes || details.specialInstructions || "").trim()
    const oldVehicleCount = Math.max(1, Number(booking.vehicle_count || 1))
    const oldVehicleType = String(
      booking.vehicle_type || details.option?.label || details.option?.title || "Charter Bus"
    )

    const existingModHistory = Array.isArray(details.modificationHistory)
      ? details.modificationHistory
      : []

    // Preserve any existing chargeable additional services (e.g. Meet & Greet Service)
    const persistedAmenities: string[] = Array.isArray(details.selectedAmenities)
      ? details.selectedAmenities
      : Array.isArray(booking.amenities)
        ? booking.amenities
        : []
    const existingPricingBreakdown = computeOptionPricingBreakdown(
      details.option || {
        price: Number(booking.total_price ?? booking.price ?? 0),
        vehicleBasePrice: details.vehicleBasePrice ?? details.pricingBreakdown?.vehicleGrossCost,
      },
      persistedAmenities,
      {
        countryCode,
        currency,
        daysCount: Array.isArray(details.multiDayStore) ? details.multiDayStore.length : 1,
      }
    )
    const rawSavedTotal =
      Math.round(Number(booking.total_price ?? booking.price ?? details.option?.price ?? 0) * 100) /
      100
    const previousTotal =
      existingPricingBreakdown.additionalServices.length > 0 &&
      existingPricingBreakdown.finalGrossTotal > rawSavedTotal
        ? existingPricingBreakdown.finalGrossTotal
        : rawSavedTotal || existingPricingBreakdown.finalGrossTotal
    const previousVehicleOnlyCost = existingPricingBreakdown.vehicleGrossCost

    // Immutable Original Booking Amount at initial booking creation (preserved across multiple revisions for audit & summary)
    const originalBookingAmount = (() => {
      const explicitOrig = Number(details.originalBookingAmount || 0)
      if (explicitOrig > 0) return Math.round(explicitOrig * 100) / 100
      if (existingModHistory.length > 0) {
        const earliest = existingModHistory[existingModHistory.length - 1]
        const earliestPrev = Number(earliest?.previousTotal || 0)
        if (earliestPrev > 0) return Math.round(earliestPrev * 100) / 100
      }
      const optOrig = Number(details.option?.originalPrice || 0)
      if (optOrig > 0 && existingModHistory.length > 0) return Math.round(optOrig * 100) / 100
      return previousTotal
    })()

    // Baseline total road distance as stored
    const storedMeters = Number(booking.total_distance_meters || 0)
    const storedDistKm =
      storedMeters > 0
        ? Math.round((storedMeters / 1000) * 10) / 10
        : Number(details.routeDistanceKm || details.distance || 0) > 0
          ? Math.round(Number(details.routeDistanceKm || details.distance) * 10) / 10
          : 35

    // Proposed new values
    const newPickupAddr = String(body?.pickupAddress ?? oldPickupAddr).trim() || oldPickupAddr
    const newDropoffAddr = String(body?.dropoffAddress ?? oldDropoffAddr).trim() || oldDropoffAddr
    const newPassengers = Math.max(
      1,
      Math.min(2000, Number(body?.passengers ?? oldPassengers) || oldPassengers)
    )
    const newTripType = normalizeTripTypeSlug(body?.tripType ?? oldTripType)
    const newNotes = String(body?.notes ?? oldNotes).trim()

    const newStopsInput: StopInput[] = Array.isArray(body?.stops)
      ? body.stops
          .map((s: any) => ({
            address: String(s?.address || s?.value || "").trim(),
            coord: normalizeCoord(s?.coord || s?.loc || s),
            waitMin: Math.max(0, Number(s?.waitMin ?? s?.stopDurationMin ?? 15)),
          }))
          .filter((s: StopInput) => Boolean(s.address))
      : oldStops

    const newStartIso = parseDateTimeInZoneISO(
      body?.startDate || oldWallStart.date,
      body?.startTime || oldWallStart.time,
      tripTimeZone,
      oldStartIso
    )
    if (new Date(newStartIso).getTime() < Date.now() - 5 * 60_000) {
      return NextResponse.json(
        { error: "Updated pickup date & time must be in the future." },
        { status: 400 }
      )
    }

    // Resolve coordinates (instant memory hit on commit after preview!)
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

    const resolvedStops: StopInput[] = await Promise.all(
      newStopsInput.map(async (st) => {
        if (st.coord) return st
        const matchOld = oldStops.find(
          (o) => o.address.toLowerCase() === st.address.toLowerCase() && o.coord
        )
        const c = matchOld?.coord || (await geocodeAddressIfNeeded(st.address, countryCode))
        return { ...st, coord: c }
      })
    )

    // Detect route or stop (address OR wait duration) changes
    const stopsBeforeSig = oldStops
      .map((s) => `${s.address.toLowerCase()}@${Number(s.waitMin ?? 15)}`)
      .join("||")
    const stopsAfterSig = resolvedStops
      .map((s) => `${s.address.toLowerCase()}@${Number(s.waitMin ?? 15)}`)
      .join("||")
    const stopsAddressesChanged =
      oldStops.map((s) => s.address.toLowerCase()).join("||") !==
      resolvedStops.map((s) => s.address.toLowerCase()).join("||")

    const routeChanged =
      newPickupAddr.toLowerCase() !== oldPickupAddr.toLowerCase() ||
      newDropoffAddr.toLowerCase() !== oldDropoffAddr.toLowerCase() ||
      stopsBeforeSig !== stopsAfterSig ||
      Boolean(
        newPickupCoord &&
          oldPickupCoord &&
          haversineKm(newPickupCoord, oldPickupCoord) > 0.15
      ) ||
      Boolean(
        newDropoffCoord &&
          oldDropoffCoord &&
          haversineKm(newDropoffCoord, oldDropoffCoord) > 0.15
      )

    // Build exact OSRM waypoint chain:
    // For continuous Round Trip with separated endpoints, route [Pickup -> ...Stops -> Destination -> Pickup]
    // so intermediate stop detours are routed accurately without falsely doubling the waypoint detour!
    const orderedCoords: CoordPair[] = []
    if (newPickupCoord) orderedCoords.push(newPickupCoord)
    for (const st of resolvedStops) {
      if (st.coord) orderedCoords.push(st.coord)
    }
    if (newDropoffCoord) orderedCoords.push(newDropoffCoord)
    const isRoundTripClosedLoop =
      newTripType === "roundtrip" &&
      Boolean(
        newPickupCoord &&
          newDropoffCoord &&
          haversineKm(newPickupCoord, newDropoffCoord) > 0.25
      )
    if (isRoundTripClosedLoop && newPickupCoord) {
      orderedCoords.push(newPickupCoord)
    }

    const oldDisplayDistanceKm = storedDistKm
    let newDisplayDistanceKm = oldDisplayDistanceKm
    let newPureDrivingSec = Math.max(
      900,
      Number(booking.total_duration_seconds || details.duration || 3600) -
        oldStops.reduce((s, x) => s + Math.max(0, Number(x.waitMin ?? 15)), 0) * 60
    )
    let newRouteGeometry = details.routePolyline || null

    if (
      orderedCoords.length >= 2 &&
      (stopsAddressesChanged ||
        newTripType !== oldTripType ||
        newPickupAddr.toLowerCase() !== oldPickupAddr.toLowerCase() ||
        newDropoffAddr.toLowerCase() !== oldDropoffAddr.toLowerCase() ||
        !newRouteGeometry)
    ) {
      const osrm = await computeOsrmRoute(orderedCoords)
      if (osrm.distanceMeters > 0) {
        const rawKm = Math.round((osrm.distanceMeters / 1000) * 10) / 10
        newDisplayDistanceKm =
          newTripType === "roundtrip" && !isRoundTripClosedLoop
            ? Math.round(rawKm * 2 * 10) / 10
            : rawKm
        newPureDrivingSec =
          newTripType === "roundtrip" && !isRoundTripClosedLoop
            ? Math.max(600, Math.round(osrm.durationSeconds * 2))
            : Math.max(600, Math.round(osrm.durationSeconds))
      }
      if (osrm.geometry) {
        newRouteGeometry = osrm.geometry
      }
    }

    const totalStopWaitMins = resolvedStops.reduce(
      (sum, s) => sum + Math.max(0, Number(s.waitMin ?? 15)),
      0
    )
    const totalStopWaitSec = totalStopWaitMins * 60
    const newTotalDrivingAndWaitSec = Math.round(newPureDrivingSec + totalStopWaitSec)
    const pickupWaitMin = Math.max(5, Number(details.pickupWaitMin || 15))
    const dropoffWaitMin = Math.max(5, Number(details.dropoffWaitMin || 15))
    const naturalEndIso = new Date(
      new Date(newStartIso).getTime() +
        Math.max(1800_000, (newTotalDrivingAndWaitSec + (pickupWaitMin + dropoffWaitMin) * 60) * 1000)
    ).toISOString()

    // Check whether user explicitly changed Return / Finish Time vs keeping auto-calculated itinerary finish
    const requestedEndDate = String(body?.endDate || body?.startDate || oldWallEnd.date).trim()
    const requestedEndTime = String(body?.endTime || "").trim()
    const userExplicitlyEditedEnd =
      Boolean(body?.endScheduleEdited) ||
      (newTripType !== "one-way" &&
        Boolean(requestedEndTime) &&
        (requestedEndTime !== oldWallEnd.time || requestedEndDate !== oldWallEnd.date))

    // Preserve explicit multi-hour charter hold ONLY if user edited Return Time OR original booking genuinely paid for a long charter hold
    const origActualHrs = Number(details.option?.vehicles?.[0]?.rateCardSummary?.actualHours || 0)
    const oldStoredSpanHrs = Math.max(
      0,
      (new Date(oldEndIso).getTime() - new Date(oldStartIso).getTime()) / 3600_000
    )
    const hadExplicitCharterHold =
      origActualHrs > 0
        ? oldStoredSpanHrs <= origActualHrs + 0.75 && origActualHrs > 3.5
        : Boolean(details.endTime && !details.multiDayStore?.[0]?.endTime)

    const candidateExplicitEndIso =
      newTripType !== "one-way" && requestedEndTime
        ? parseDateTimeInZoneISO(requestedEndDate, requestedEndTime, tripTimeZone, oldEndIso)
        : naturalEndIso

    const newEndIso =
      newTripType === "one-way"
        ? naturalEndIso
        : userExplicitlyEditedEnd || hadExplicitCharterHold
          ? new Date(candidateExplicitEndIso).getTime() > new Date(naturalEndIso).getTime()
            ? candidateExplicitEndIso
            : naturalEndIso
          : naturalEndIso

    const startScheduleChanged =
      Math.abs(new Date(newStartIso).getTime() - new Date(oldStartIso).getTime()) >= 60_000
    const endScheduleChanged =
      userExplicitlyEditedEnd &&
      Math.abs(new Date(newEndIso).getTime() - new Date(oldEndIso).getTime()) >= 60_000
    const scheduleChanged = startScheduleChanged || endScheduleChanged

    // Compute effective charter hours accurately
    const windowHours =
      newTripType !== "one-way" && (userExplicitlyEditedEnd || hadExplicitCharterHold)
        ? Math.max(0, (new Date(newEndIso).getTime() - new Date(newStartIso).getTime()) / 3600_000)
        : 0
    const drivingPlusWaitHours =
      (newTotalDrivingAndWaitSec + (pickupWaitMin + dropoffWaitMin) * 60) / 3600
    const effectiveTotalHours = Math.max(1, windowHours, drivingPlusWaitHours)

    // Authoritative Fleet & Fare Resolution via Go 1.24 SuperAdmin Rate Engine (:4035/calculate)
    const fallbackFleet = resolveSmartFleetFallbackForCountry(countryCode, newPassengers, oldVehicleType)
    let resolvedVehicleCount = fallbackFleet.vehicleCount
    let resolvedVehicleLabel = fallbackFleet.vehicleLabel
    let resolvedTotalSeats = fallbackFleet.totalSeats
    let resolvedMatchedOption: any = null
    let intermediateStopChargeGross = 0
    let passengerChargeGross = 0

    const pricingInputsChanged =
      routeChanged ||
      scheduleChanged ||
      newTripType !== oldTripType ||
      newPassengers !== oldPassengers

    let newVehicleOnlyFare = previousVehicleOnlyCost

    // Support explicit per-passenger bookings (e.g. ToursHola / Per-Person Packages)
    const brandSlug = String(
      details.brandCode || details.domain || booking.brand_code || "bushola"
    ).toLowerCase()
    const explicitPerPaxRate = Number(
      details.pricePerPerson ?? details.perPassengerRate ?? details.option?.pricePerPerson ?? 0
    )
    const isPerPersonBooking =
      explicitPerPaxRate > 0 ||
      details.pricingModel === "per_person" ||
      (brandSlug === "tourshola" && oldPassengers > 0)

    if (pricingInputsChanged) {
      if (isPerPersonBooking) {
        const unitPaxGross =
          explicitPerPaxRate > 0
            ? explicitPerPaxRate
            : Math.round((previousVehicleOnlyCost / Math.max(1, oldPassengers)) * 100) / 100
        const paxScaledBase = Math.round(unitPaxGross * newPassengers * 100) / 100
        const stopUnitFee = resolvedStops.length > 0 ? Math.round(unitPaxGross * 0.15 * 100) / 100 : 0
        intermediateStopChargeGross = Math.round(resolvedStops.length * stopUnitFee * 100) / 100
        passengerChargeGross = Math.round((newPassengers - oldPassengers) * unitPaxGross * 100) / 100
        newVehicleOnlyFare = Math.round((paxScaledBase + intermediateStopChargeGross) * 100) / 100
      } else {
        let engineFareResolved = false
        try {
          const newWallEndForCalc = extractZoneDateAndTime(newEndIso, tripTimeZone)
          const rateCtrl = new AbortController()
          const rateTimer = setTimeout(() => rateCtrl.abort(), 1800)
          const rateRes = await fetch(`${getInternalRateEngineUrl()}/calculate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              countryCode,
              domain: brandSlug,
              brandCode: brandSlug,
              tripType: newTripType,
              roundTripMode: newTripType === "roundtrip" ? "continuous" : details.roundTripMode,
              serviceMode: details.serviceMode || "scheduled",
              passengers: newPassengers,
              routeDistanceKm: Math.max(5, newDisplayDistanceKm),
              distance: Math.max(5, newDisplayDistanceKm),
              duration: newPureDrivingSec,
              durationHours: newPureDrivingSec / 3600,
              effectiveTotalHours,
              waitingTimeMins: totalStopWaitMins,
              waitBlocksMins: resolvedStops.map((s) => Math.max(0, Number(s.waitMin ?? 15))),
              startDate: body?.startDate || oldWallStart.date,
              startTime: body?.startTime || oldWallStart.time,
              endDate: newWallEndForCalc.date,
              endTime:
                newTripType !== "one-way" && (userExplicitlyEditedEnd || hadExplicitCharterHold)
                  ? newWallEndForCalc.time
                  : undefined,
              pickupWaitMin,
              dropoffWaitMin,
              pickup: {
                address: newPickupAddr,
                countryCode,
                coordinate: newPickupCoord || undefined,
              },
              dropoff: {
                address: newDropoffAddr,
                countryCode,
                coordinate: newDropoffCoord || undefined,
              },
              stops: resolvedStops.map((s) => ({
                address: s.address,
                stopDurationMin: s.waitMin ?? 15,
                waitMin: s.waitMin ?? 15,
                loc: s.coord ? { address: s.address, coordinate: s.coord } : undefined,
              })),
            }),
            signal: rateCtrl.signal,
          })
          clearTimeout(rateTimer)
          if (rateRes.ok) {
            const rJson = await rateRes.json()
            const opts: any[] = Array.isArray(rJson?.data?.options)
              ? rJson.data.options
              : Array.isArray(rJson?.options)
                ? rJson.options
                : []
            if (opts.length > 0) {
              const cleanOldName = oldVehicleType
                .replace(/^\d+\s*[x×]\s*/i, "")
                .trim()
                .toLowerCase()
              // Strict exact-class & same-unit-count match: NEVER match "2 × Van" or "Mini Van" when booked on "1 × Van"!
              const sameClassFit = opts.find((o) => {
                const oCount = Array.isArray(o?.vehicles) && o.vehicles.length > 0
                  ? o.vehicles.reduce((s: number, v: any) => s + Math.max(1, Number(v?.count || 1)), 0)
                  : Math.max(1, Number(o?.vehicleCount || 1))
                if (oCount !== oldVehicleCount || Number(o?.totalSeats || 0) < newPassengers) {
                  return false
                }
                if (Array.isArray(o?.vehicles) && o.vehicles.length === 1) {
                  const vType = String(o.vehicles[0]?.type || "").trim().toLowerCase()
                  return Boolean(cleanOldName && vType === cleanOldName)
                }
                const cleanCandidate = String(o?.label || o?.title || "")
                  .replace(/^\d+\s*[x×]\s*/i, "")
                  .trim()
                  .toLowerCase()
                return Boolean(cleanOldName && cleanCandidate === cleanOldName)
              })

              const bestFit =
                sameClassFit ||
                opts.find((o) => o?.isRecommended && Number(o?.totalSeats || 0) >= newPassengers) ||
                opts.find((o) => Number(o?.totalSeats || 0) >= newPassengers) ||
                opts[0]

              const candidatePrice = Number(bestFit?.price ?? bestFit?.totalPrice ?? 0)
              if (candidatePrice > 0) {
                newVehicleOnlyFare = Math.round(candidatePrice * 100) / 100
                resolvedMatchedOption = bestFit
                resolvedVehicleLabel = String(
                  bestFit.label || bestFit.title || fallbackFleet.vehicleLabel
                )
                resolvedTotalSeats = Number(bestFit.totalSeats || fallbackFleet.totalSeats)
                resolvedVehicleCount =
                  Array.isArray(bestFit.vehicles) && bestFit.vehicles.length > 0
                    ? bestFit.vehicles.reduce(
                        (s: number, v: any) => s + Math.max(1, Number(v?.count || 1)),
                        0
                      )
                    : Math.max(1, Number(bestFit.vehicleCount || fallbackFleet.vehicleCount))

                // Extract itemized Intermediate Stop & Passenger charges from Go Rate Engine lineItems
                const taxMult = 1 + Number(bestFit.taxRatePct || 0) / 100
                let stopNet = 0
                let paxNet = 0
                if (Array.isArray(bestFit.vehicles)) {
                  for (const veh of bestFit.vehicles) {
                    const vTaxMult = veh.rateCardSummary?.taxInclusive
                      ? 1
                      : 1 + Number(veh.taxRatePct ?? bestFit.taxRatePct ?? 0) / 100
                    for (const li of Array.isArray(veh.lineItems) ? veh.lineItems : []) {
                      const amt = Number(li?.totalAmount ?? li?.unitAmount ?? 0)
                      const effMult = li?.taxable ? vTaxMult : 1
                      if (li?.category === "intermediate_stop" || (li?.category === "waiting" && resolvedStops.length > 0)) {
                        stopNet += amt * effMult
                      } else if (li?.category === "passenger") {
                        paxNet += amt * effMult
                      }
                    }
                  }
                }
                intermediateStopChargeGross = Math.round(stopNet * 100) / 100
                passengerChargeGross = Math.round(paxNet * 100) / 100

                // If passenger increase upgraded the vehicle class/count, attribute the base-vehicle capacity delta transparently
                if (passengerChargeGross === 0 && !sameClassFit && newPassengers !== oldPassengers) {
                  const oldSameClassOpt = opts.find((o) => {
                    const cleanCand = String(o?.label || o?.title || "")
                      .replace(/^\d+\s*[x×]\s*/i, "")
                      .trim()
                      .toLowerCase()
                    return cleanOldName && cleanCand === cleanOldName
                  })
                  if (oldSameClassOpt && Number(oldSameClassOpt.price) > 0) {
                    const upgradeDiff = Math.round((newVehicleOnlyFare - Number(oldSameClassOpt.price)) * 100) / 100
                    if (Math.abs(upgradeDiff) > 0.01) {
                      passengerChargeGross = upgradeDiff
                    }
                  } else if (taxMult > 0) {
                    const approxBase = Math.round((newVehicleOnlyFare - intermediateStopChargeGross - previousVehicleOnlyCost) * 100) / 100
                    if (Math.abs(approxBase) > 0.01 && !scheduleChanged && newTripType === oldTripType) {
                      passengerChargeGross = approxBase
                    }
                  }
                }

                engineFareResolved = true
              }
            }
          }
        } catch {}

        if (!engineFareResolved) {
          const distRatio =
            oldDisplayDistanceKm > 1 ? Math.max(0.75, newDisplayDistanceKm / oldDisplayDistanceKm) : 1
          const perStopFallback = resolvedStops.length * 38 + totalStopWaitMins * 1.15
          intermediateStopChargeGross = Math.round(perStopFallback * 100) / 100
          const scaledBase =
            previousVehicleOnlyCost *
            (0.6 * 1 + 0.4 * distRatio) *
            fallbackFleet.unitTierFactor
          if (fallbackFleet.unitTierFactor > 1.001) {
            passengerChargeGross = Math.round(
              previousVehicleOnlyCost * (fallbackFleet.unitTierFactor - 1) * 100
            ) / 100
          }
          newVehicleOnlyFare = Math.round(
            Math.max(120, scaledBase + intermediateStopChargeGross) * 100
          ) / 100
        }
      }
    }

    const baseVehicleCharterGross = Math.max(
      0,
      Math.round((newVehicleOnlyFare - intermediateStopChargeGross) * 100) / 100
    )

    // Layer any active chargeable additional services (e.g. Meet & Greet Service) cleanly on top of newVehicleOnlyFare
    const repricedWithExtras = applyAdditionalServicesToOption(
      {
        ...(resolvedMatchedOption || details.option || {}),
        label: resolvedVehicleLabel,
        title: resolvedVehicleLabel,
        totalSeats: resolvedTotalSeats,
        vehicleCount: resolvedVehicleCount,
        price: newVehicleOnlyFare,
        vehicleBasePrice: newVehicleOnlyFare,
      },
      persistedAmenities,
      {
        countryCode,
        currency,
        daysCount: Array.isArray(details.multiDayStore) ? details.multiDayStore.length : 1,
      }
    )

    const newBaseFare = Math.round(Number(repricedWithExtras.price || newVehicleOnlyFare) * 100) / 100

    // Short-notice dispatch amendment fee (< 24h before original pickup when an operator is already assigned)
    const hoursUntilOriginalPickup = (new Date(oldStartIso).getTime() - Date.now()) / 3600_000
    const isShortNotice =
      Boolean(booking.assigned_operator_id) &&
      hoursUntilOriginalPickup > 0 &&
      hoursUntilOriginalPickup < 24 &&
      (routeChanged || scheduleChanged || resolvedVehicleLabel !== oldVehicleType)

    const shortNoticeAmendmentFee = isShortNotice
      ? Math.round(Math.min(250, Math.max(25, newBaseFare * 0.05)) * 100) / 100
      : 0

    const newTotal = Math.round((newBaseFare + shortNoticeAmendmentFee) * 100) / 100
    const feeDelta = Math.round((newTotal - previousTotal) * 100) / 100

    // Recalculate Operator Pre-Calculated Net Payout proportionally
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
        before:
          oldStops.length > 0
            ? oldStops.map((s) => `${s.address.split(",")[0]} (${s.waitMin ?? 15}m)`).join(" → ")
            : "Direct (0 stops)",
        after:
          resolvedStops.length > 0
            ? resolvedStops.map((s) => `${s.address.split(",")[0]} (${s.waitMin ?? 15}m)`).join(" → ")
            : "Direct (0 stops)",
      })
    }
    if (startScheduleChanged) {
      changes.push({
        field: "pickup_date",
        label: "Pickup Schedule",
        before: formatDateTimeHumanInZone(oldStartIso, tripTimeZone),
        after: formatDateTimeHumanInZone(newStartIso, tripTimeZone),
      })
    }
    if (endScheduleChanged) {
      changes.push({
        field: "end_time",
        label: "Return / Finish Time",
        before: formatDateTimeHumanInZone(oldEndIso, tripTimeZone),
        after: formatDateTimeHumanInZone(newEndIso, tripTimeZone),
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
    const cleanOldLabel = oldVehicleType.replace(/^\d+\s*[x×]\s*/i, "").trim()
    const cleanNewLabel = resolvedVehicleLabel.replace(/^\d+\s*[x×]\s*/i, "").trim()
    if (
      resolvedVehicleCount !== oldVehicleCount ||
      cleanNewLabel.toLowerCase() !== cleanOldLabel.toLowerCase()
    ) {
      changes.push({
        field: "vehicle_allocation",
        label: "Fleet Requirement",
        before: `${oldVehicleCount} × ${cleanOldLabel}`,
        after: resolvedVehicleLabel,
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

    const nextRevisionNumber = existingModHistory.length + 1
    const bookingRef = String(
      booking.booking_ref || details.ref || `TRN-${String(booking.id).slice(0, 6).toUpperCase()}`
    )
    const amendmentRef = `${bookingRef}-R${nextRevisionNumber}`

    const previewResponse = {
      success: true,
      mode,
      bookingId: booking.id,
      bookingRef,
      amendmentRef,
      revisionNumber: nextRevisionNumber,
      hasChanges: changes.length > 0,
      changes,
      routeMetrics: {
        distanceKmBefore: oldDisplayDistanceKm,
        distanceKmAfter: newDisplayDistanceKm,
        durationMinutesAfter: Math.max(1, Math.round(newTotalDrivingAndWaitSec / 60)),
        stopsCountAfter: resolvedStops.length,
        stopWaitMinsAfter: totalStopWaitMins,
      },
      fleetSummary: {
        vehicleCountBefore: oldVehicleCount,
        vehicleLabelBefore: `${oldVehicleCount} × ${cleanOldLabel}`,
        vehicleCountAfter: resolvedVehicleCount,
        vehicleLabelAfter: resolvedVehicleLabel,
        totalSeatsAfter: resolvedTotalSeats,
        passengersBefore: oldPassengers,
        passengersAfter: newPassengers,
      },
      financial: {
        currency,
        originalBookingAmount,
        previousTotal,
        baseVehicleCharterGross,
        intermediateStopChargeGross,
        passengerChargeGross,
        isPerPersonBooking,
        vehicleCostAfter: newVehicleOnlyFare,
        additionalServices: repricedWithExtras.additionalServices || [],
        additionalServicesCost: repricedWithExtras.additionalServicesCost || 0,
        newBaseFare,
        shortNoticeAmendmentFee,
        isShortNotice,
        newTotal,
        feeDelta,
        netDeltaFromOriginal: Math.round((newTotal - originalBookingAmount) * 100) / 100,
        alreadyPaidAmount: previousTotal,
        incrementalPaymentAmount: feeDelta,
        cumulativeSettledAfter: newTotal,
        duplicateChargeProtected: true,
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
        { error: "No modifications detected on this trip. Update at least one field before confirming." },
        { status: 400 }
      )
    }

    // Resolve Client Actor Name
    const { data: clientProf } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", resolved.user.id)
      .maybeSingle()
    const actorName = String(
      clientProf?.full_name ||
        resolved.user.user_metadata?.full_name ||
        resolved.user.email?.split("@")[0] ||
        "Registered Client"
    ).trim()
    const clientEmail = String(
      clientProf?.email || resolved.user.email || details.userEmail || ""
    )
      .trim()
      .toLowerCase()

    const nowIso = new Date().toISOString()
    const modificationId = crypto.randomUUID()

    const modificationEntry = {
      id: modificationId,
      amendmentRef,
      revisionNumber: nextRevisionNumber,
      timestamp: nowIso,
      actorName,
      actorRole: "Client",
      actorId: resolved.user.id,
      changes,
      currency,
      originalBookingAmount,
      previousTotal,
      baseVehicleCharterGross,
      intermediateStopChargeGross,
      passengerChargeGross,
      additionalServicesCost: repricedWithExtras.additionalServicesCost || 0,
      newBaseFare,
      shortNoticeAmendmentFee,
      newTotal,
      feeDelta,
      operatorPayoutBefore: oldOperatorPayout,
      operatorPayoutAfter: newOperatorPayout,
      distanceKmBefore: oldDisplayDistanceKm,
      distanceKmAfter: newDisplayDistanceKm,
    }

    const existingFeeAdj = Array.isArray(details.feeAdjustments) ? details.feeAdjustments : []
    const existingLedger = Array.isArray(details.paymentLedger) && details.paymentLedger.length > 0
      ? [...details.paymentLedger]
      : [
          {
            id: `initial-${booking.id}`,
            type: "initial_booking",
            ref: bookingRef,
            label: `Original Booking Payment (#${bookingRef})`,
            amount: originalBookingAmount,
            currency,
            status: "paid",
            timestamp: booking.created_at || nowIso,
          },
        ]
    if (Math.abs(feeDelta) > 0.01) {
      existingLedger.push({
        id: modificationId,
        type: feeDelta > 0 ? "amendment_charge" : "amendment_credit",
        ref: amendmentRef,
        label:
          feeDelta > 0
            ? `Amendment Balance Settled (${amendmentRef})`
            : `Amendment Fare Credit (${amendmentRef})`,
        amount: feeDelta,
        currency,
        status: feeDelta > 0 ? "paid" : "credited",
        timestamp: nowIso,
      })
    }

    const updatedOption = {
      ...repricedWithExtras,
      originalPrice: originalBookingAmount,
      title: resolvedVehicleLabel,
      label: resolvedVehicleLabel,
      price: newTotal,
      vehicleBasePrice: newVehicleOnlyFare,
      baseVehicleCharterGross,
      intermediateStopChargeGross,
      passengerChargeGross,
      passengersCount: newPassengers,
      routeDistanceKm: newDisplayDistanceKm,
      operatorPayout: newOperatorPayout,
    }

    const newWallStart = extractZoneDateAndTime(newStartIso, tripTimeZone)
    const newWallEnd = extractZoneDateAndTime(newEndIso, tripTimeZone)
    const serializedStops = resolvedStops.map((s) => ({
      value: s.address,
      address: s.address,
      name: s.address.split(",")[0]?.trim() || s.address,
      waitMin: s.waitMin ?? 15,
      stopDurationMin: s.waitMin ?? 15,
      loc: s.coord ? { coordinate: s.coord, address: s.address } : undefined,
    }))

    // Keep single-day multiDayStore[0] 100% synchronized so Trip Profile map, polyline & waypoints reflect edits immediately
    const syncedMultiDayStore =
      Array.isArray(details.multiDayStore) && details.multiDayStore.length === 1
        ? [
            {
              ...details.multiDayStore[0],
              dateStr: body?.startDate || newWallStart.date,
              startTime: body?.startTime || newWallStart.time,
              endTime: newWallEnd.time,
              pickupValue: newPickupAddr,
              dropoffValue: newDropoffAddr,
              pickupLoc: {
                ...(details.multiDayStore[0]?.pickupLoc || {}),
                address: newPickupAddr,
                name: newPickupAddr.split(",")[0]?.trim() || newPickupAddr,
                coordinate: newPickupCoord || details.multiDayStore[0]?.pickupLoc?.coordinate,
              },
              dropoffLoc: {
                ...(details.multiDayStore[0]?.dropoffLoc || {}),
                address: newDropoffAddr,
                name: newDropoffAddr.split(",")[0]?.trim() || newDropoffAddr,
                coordinate: newDropoffCoord || details.multiDayStore[0]?.dropoffLoc?.coordinate,
              },
              stops: serializedStops,
              routeDistance: Math.round(newDisplayDistanceKm * 1000),
              routeDuration: newTotalDrivingAndWaitSec,
              routePolyline: newRouteGeometry,
            },
          ]
        : details.multiDayStore

    const updatedDetails = {
      ...details,
      timeZone: tripTimeZone,
      originalBookingAmount,
      latestAmendmentRef: amendmentRef,
      revisionNumber: nextRevisionNumber,
      pickup: {
        ...(typeof details.pickup === "object" ? details.pickup : {}),
        address: newPickupAddr,
        name: newPickupAddr.split(",")[0]?.trim() || newPickupAddr,
        coordinate: newPickupCoord || details.pickup?.coordinate,
      },
      dropoff: {
        ...(typeof details.dropoff === "object" ? details.dropoff : {}),
        address: newDropoffAddr,
        name: newDropoffAddr.split(",")[0]?.trim() || newDropoffAddr,
        coordinate: newDropoffCoord || details.dropoff?.coordinate,
      },
      stops: serializedStops,
      multiDayStore: syncedMultiDayStore,
      startDate: body?.startDate || newWallStart.date,
      startTime: body?.startTime || newWallStart.time,
      pickupDate: body?.startDate || newWallStart.date,
      pickupTime: body?.startTime || newWallStart.time,
      date: body?.startDate || newWallStart.date,
      time: body?.startTime || newWallStart.time,
      endDate: newWallEnd.date,
      endTime: newWallEnd.time,
      estFinishDate: newWallEnd.date,
      estFinishTime: newWallEnd.time,
      passengers: newPassengers,
      tripType: newTripType,
      notes: newNotes,
      specialInstructions: newNotes,
      distance: newDisplayDistanceKm,
      routeDistanceKm: newDisplayDistanceKm,
      duration: newTotalDrivingAndWaitSec,
      effectiveTotalHours,
      routePolyline: newRouteGeometry,
      operatorPayout: newOperatorPayout,
      vehicleBasePrice: newVehicleOnlyFare,
      baseVehicleCharterGross,
      intermediateStopChargeGross,
      passengerChargeGross,
      additionalServices: repricedWithExtras.additionalServices || [],
      additionalServicesCost: repricedWithExtras.additionalServicesCost || 0,
      pricingBreakdown: repricedWithExtras.pricingBreakdown,
      option: updatedOption,
      lastModifiedAt: nowIso,
      lastModifiedBy: actorName,
      modificationHistory: [modificationEntry, ...existingModHistory],
      paymentLedger: existingLedger,
      feeAdjustments:
        Math.abs(feeDelta) > 0.01
          ? [
              {
                id: modificationId,
                amendmentRef,
                timestamp: nowIso,
                originalBookingAmount,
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
      vehicle_count: resolvedVehicleCount,
      vehicle_type: resolvedVehicleLabel,
      total_distance_meters: Math.round(newDisplayDistanceKm * 1000),
      total_duration_seconds: newTotalDrivingAndWaitSec,
      price: newTotal,
      total_price: newTotal,
      booking_details: updatedDetails,
      updated_at: nowIso,
    }

    const { error: updErr } = await admin.from("bookings").update(updateRow).eq("id", booking.id)
    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    const feeSummaryText =
      feeDelta > 0.01
        ? `Fare updated ${currency} ${previousTotal.toFixed(2)} → ${currency} ${newTotal.toFixed(2)} (+${currency} ${feeDelta.toFixed(2)} adjustment)`
        : feeDelta < -0.01
          ? `Fare updated ${currency} ${previousTotal.toFixed(2)} → ${currency} ${newTotal.toFixed(2)} (-${currency} ${Math.abs(feeDelta).toFixed(2)} credit)`
          : `Fare unchanged (${currency} ${newTotal.toFixed(2)})`

    const humanDetail = `Client ${actorName} modified upcoming Trip #${bookingRef} [Confirmation ${amendmentRef}] (${changes
      .map((c) => c.label)
      .join(", ")}). ${feeSummaryText}.`

    // Execute relational leg sync, immutable audit logs, notifications & updated E-Ticket email in parallel
    await Promise.allSettled([
      (async () => {
        if (Array.isArray(booking.booking_legs) && booking.booking_legs.length > 0) {
          const firstLeg = booking.booking_legs[0]
          await admin
            .from("booking_legs")
            .update({
              start_time: newStartIso,
              end_time: newEndIso,
              distance_meters: Math.round(newDisplayDistanceKm * 1000),
              duration_seconds: newTotalDrivingAndWaitSec,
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
              wait_time_minutes: s.waitMin ?? 15,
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
        }
      })(),
      admin.from("audit_logs").insert({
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
          amendment_ref: amendmentRef,
          revision_number: nextRevisionNumber,
          actor_name: actorName,
          actor_role: "Client",
          actor_portal: "clients-web",
          platform: "clients-web",
          changes,
          financial_impact: {
            currency,
            originalBookingAmount,
            previousTotal,
            baseVehicleCharterGross,
            intermediateStopChargeGross,
            passengerChargeGross,
            newBaseFare,
            shortNoticeAmendmentFee,
            newTotal,
            feeDelta,
            operatorPayoutBefore: oldOperatorPayout,
            operatorPayoutAfter: newOperatorPayout,
          },
        },
      }),
      // Update any existing invoice rows in-place to the revised total (preventing duplicate full-amount invoices)
      (async () => {
        try {
          await admin
            .from("invoices")
            .update({ amount_paid: newTotal, amount_due: 0 })
            .eq("booking_id", booking.id)
          await admin
            .from("billing_invoices")
            .update({ total_amount: newTotal, updated_at: nowIso })
            .eq("booking_id", booking.id)
        } catch {}
      })(),
      admin.from("client_notifications").insert({
        user_id: resolved.user.id,
        category: "booking",
        severity: "info",
        title: `Booking #${bookingRef} Updated (${amendmentRef})`,
        message: `${changes.map((c) => c.label).join(", ")} updated. ${feeSummaryText}.`,
        action_url: `/trips/${booking.id}`,
        action_label: "View Updated Booking",
        is_read: false,
      }),
      booking.assigned_operator_id
        ? admin.from("operator_notifications").insert({
            operator_id: booking.assigned_operator_id,
            operator_name: `Trip #${bookingRef}`,
            type: "trip_modified",
            status: "pending",
            read: false,
            payload: {
              title: `Trip #${bookingRef} Modified by Client (${amendmentRef})`,
              message: `Updated: ${changes.map((c) => c.label).join(", ")}. Guaranteed Net Payout: ${currency} ${newOperatorPayout.toFixed(2)}.`,
              booking_id: booking.id,
              booking_ref: bookingRef,
              amendment_ref: amendmentRef,
              action_url: `/bookings/${booking.id}`,
            },
          })
        : Promise.resolve(),
    ])

    // Non-blocking dispatch of updated Official Airline E-Ticket Confirmation Email & PDF
    if (clientEmail && clientEmail.includes("@")) {
      const emailCtrl = new AbortController()
      const emailTimer = setTimeout(() => emailCtrl.abort(), 2600)
      fetch(`${getSuperadminEmailBaseUrl()}/api/booking-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: emailCtrl.signal,
        body: JSON.stringify({
          emails: [clientEmail],
          bookingId: booking.id,
          bookingRef,
          quoteRef: amendmentRef,
          clientAction: "booking",
          isAccountLoggedIn: true,
          accountUserId: resolved.user.id,
          manageBookingUrl: `https://client.transhola.com/reservations/trips/${encodeURIComponent(booking.id)}?ref=${encodeURIComponent(bookingRef)}`,
          clientPortalUrl: `https://client.transhola.com/reservations/trips/${encodeURIComponent(booking.id)}?ref=${encodeURIComponent(bookingRef)}`,
          countryCode,
          tripType: formatTripTypeLabel(newTripType),
          passengers: newPassengers,
          rawDate: body?.startDate || newWallStart.date,
          startTime: body?.startTime || newWallStart.time,
          endTime: newTripType !== "one-way" ? body?.endTime || newWallEnd.time : undefined,
          pickup: newPickupAddr,
          pickupCoord: newPickupCoord,
          dropoff: newDropoffAddr,
          dropoffCoord: newDropoffCoord,
          stops: resolvedStops.map((s) => ({
            address: s.address,
            waitMin: s.waitMin ?? 15,
            waitText: `${s.waitMin ?? 15} min`,
            lat: s.coord?.lat,
            lon: s.coord?.lon,
          })),
          distanceKm: newDisplayDistanceKm,
          distanceText: `${newDisplayDistanceKm.toFixed(1)} km`,
          durationSeconds: newTotalDrivingAndWaitSec,
          currency,
          fleetTitle: resolvedVehicleLabel,
          vehiclesSummary: resolvedVehicleLabel,
          totalSeats: resolvedTotalSeats,
          totalPrice: newTotal,
          vehicleBasePrice: newVehicleOnlyFare,
          additionalServices: repricedWithExtras.additionalServices || [],
          additionalServicesCost: repricedWithExtras.additionalServicesCost || 0,
          subtotal: repricedWithExtras.subtotal,
          taxAmount: repricedWithExtras.taxAmount,
          paymentStatus: "PAID",
          customerName: actorName,
          passengerName: actorName,
          passengerEmail: clientEmail,
        }),
      })
        .catch(() => {})
        .finally(() => clearTimeout(emailTimer))
    }

    return NextResponse.json({
      ...previewResponse,
      committed: true,
      amendmentRef,
      revisionNumber: nextRevisionNumber,
      updatedSummary: {
        bookingId: booking.id,
        bookingRef,
        amendmentRef,
        revisionNumber: nextRevisionNumber,
        tripTypeLabel: formatTripTypeLabel(newTripType),
        passengers: newPassengers,
        fleetLabel: resolvedVehicleLabel,
        totalSeats: resolvedTotalSeats,
        pickupAddress: newPickupAddr,
        dropoffAddress: newDropoffAddr,
        stops: resolvedStops.map((s) => ({
          address: s.address,
          waitMin: s.waitMin ?? 15,
        })),
        scheduleDisplay: formatDateTimeHumanInZone(newStartIso, tripTimeZone),
        returnScheduleDisplay:
          newTripType !== "one-way"
            ? formatDateTimeHumanInZone(newEndIso, tripTimeZone)
            : undefined,
        currency,
        previousTotal,
        newTotal,
        feeDelta,
      },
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
