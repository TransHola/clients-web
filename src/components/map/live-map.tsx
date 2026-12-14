"use client"

import * as React from "react"
import { Layers, LocateFixed, RotateCcw, History, Check, ChevronDown, ChevronUp } from "lucide-react"
import { MapContainer, TileLayer, Marker, Popup, Polyline, Tooltip, useMap, ZoomControl } from "react-leaflet"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import { GisClient, type CurbMeshResponse, type RecommendedPickupSpot } from "@/lib/gis-client"
import { formatSmartWaitDuration, formatOrdinal, type ShuttleHudData } from "@/lib/schedule-utils"
import { SmartWaitStepper } from "@/components/booking/smart-wait-stepper"
import { getTransholaPinSpec } from "@transhola/ui"

const WORLD_MERCATOR_BOUNDS: L.LatLngBoundsExpression = [
  [-85.0511, -180],
  [85.0511, 180],
]

const COUNTRY_FALLBACK_CENTERS: Record<string, { lat: number; lon: number; zoom: number }> = {
  AE: { lat: 25.2048, lon: 55.2708, zoom: 12 },
  SA: { lat: 24.7136, lon: 46.6753, zoom: 11.5 },
  QA: { lat: 25.2854, lon: 51.5310, zoom: 12 },
  KW: { lat: 29.3759, lon: 47.9774, zoom: 12 },
  BH: { lat: 26.2285, lon: 50.5860, zoom: 12 },
  OM: { lat: 23.5880, lon: 58.3829, zoom: 11.5 },
  MA: { lat: 33.5731, lon: -7.5898, zoom: 12 },
  ES: { lat: 40.4168, lon: -3.7038, zoom: 12 },
  GB: { lat: 51.5074, lon: -0.1278, zoom: 12 },
  FR: { lat: 48.8566, lon: 2.3522, zoom: 12 },
  DE: { lat: 50.1109, lon: 8.6821, zoom: 12 },
  IT: { lat: 45.4642, lon: 9.1900, zoom: 12 },
  CH: { lat: 46.2044, lon: 6.1432, zoom: 12 },
  NL: { lat: 52.3676, lon: 4.9041, zoom: 12 },
  PT: { lat: 38.7223, lon: -9.1393, zoom: 12 },
  TR: { lat: 41.0082, lon: 28.9784, zoom: 11.5 },
  EG: { lat: 30.0444, lon: 31.2357, zoom: 12 },
  US: { lat: 40.7128, lon: -74.0060, zoom: 11.5 },
  CA: { lat: 43.6532, lon: -79.3832, zoom: 12 },
  SG: { lat: 1.3521, lon: 103.8198, zoom: 12 },
}

function haversineSpanKm(a: [number, number], b: [number, number]): number {
  const R = 6371
  const dLat = ((b[0] - a[0]) * Math.PI) / 180
  const dLon = ((b[1] - a[1]) * Math.PI) / 180
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

const MAP_LAYERS = {
  gray: {
    name: "Clean Gray",
    description: "Sleek, distraction-free silver basemap",
    getUrl: () => "/api/gis/tiles/light/{z}/{x}/{y}.png",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "&copy; TransHola GIS &bull; OpenStreetMap"
  },
  street: {
    name: "TransHola Street",
    description: "Vibrant streets & landmarks",
    getUrl: () => "/api/gis/tiles/street/{z}/{x}/{y}.png",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "&copy; TransHola GIS &bull; OpenStreetMap"
  },
  satellite: {
    name: "Aerial Satellite",
    description: "High-res satellite & labels",
    getUrl: () => "/api/gis/tiles/satellite/{z}/{x}/{y}.png",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "&copy; TransHola GIS &bull; Aerial Imagery"
  },
  osm: {
    name: "Executive Light",
    description: "Clean silver road map",
    getUrl: () => "/api/gis/tiles/light/{z}/{x}/{y}.png",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "&copy; TransHola GIS &bull; OpenStreetMap"
  },
  dark: {
    name: "Dark Mode",
    description: "High-contrast dark canvas",
    getUrl: () => "/api/gis/tiles/dark/{z}/{x}/{y}.png",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "&copy; TransHola GIS &bull; OpenStreetMap"
  }
}

export interface PinLocation {
  address: string
  name?: string
  coordinate: { lat: number; lon: number }
  countryCode?: string
}

export interface StopLocation {
  id: string
  address: string
  loc: PinLocation | null
  stopDurationMin: number
}

// ─── Stored route snapshot for history ────────────────────────────────────────
interface RouteWayPoint {
  lat: number
  lon: number
}

interface RouteSnapshot {
  label: string
  waypoints: RouteWayPoint[]
}

interface ResolvedStreetRoute {
  coordinates: [number, number][]
  distanceM: number
  durationSec: number
  oneWayDistanceM?: number
  oneWayDurationSec?: number
  isFallback: boolean
}

const LIVE_MAP_ROUTE_CACHE = new Map<string, ResolvedStreetRoute>()

function extractValidLatLon(c: any): RouteWayPoint | null {
  if (!c) return null
  const lat = typeof c.lat === "string" ? parseFloat(c.lat) : Number(c.lat)
  const lonRaw = c.lon !== undefined ? c.lon : c.lng
  const lon = typeof lonRaw === "string" ? parseFloat(lonRaw) : Number(lonRaw)
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 85.0511 ||
    Math.abs(lon) > 180 ||
    (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001)
  ) {
    return null
  }
  return { lat, lon }
}

function collectSequentialWaypoints({
  pickup,
  dropoff,
  stops,
  tripType,
  roundTripMode,
  multiDayStore,
}: {
  pickup?: PinLocation | null
  dropoff?: PinLocation | null
  stops?: StopLocation[]
  tripType?: string
  roundTripMode?: string
  multiDayStore?: any[]
}): { waypoints: RouteWayPoint[]; hasReturnLoop: boolean } {
  const pushDistinct = (list: RouteWayPoint[], pt: RouteWayPoint | null) => {
    if (!pt) return
    if (list.length > 0) {
      const prev = list[list.length - 1]
      if (haversineSpanKm([prev.lat, prev.lon], [pt.lat, pt.lon]) < 0.02) {
        return
      }
    }
    list.push(pt)
  }

  const activePropsWps: RouteWayPoint[] = []
  pushDistinct(activePropsWps, extractValidLatLon(pickup?.coordinate))
  stops?.forEach((s) => pushDistinct(activePropsWps, extractValidLatLon(s?.loc?.coordinate)))
  pushDistinct(activePropsWps, extractValidLatLon(dropoff?.coordinate))

  let baseWps: RouteWayPoint[] = activePropsWps

  if (tripType === "multi-day" && Array.isArray(multiDayStore) && multiDayStore.length > 0) {
    const multiDayWps: RouteWayPoint[] = []
    multiDayStore.forEach((day) => {
      pushDistinct(multiDayWps, extractValidLatLon(day?.pickupLoc?.coordinate || day?.pickup?.coordinate))
      day?.stops?.forEach((s: any) => pushDistinct(multiDayWps, extractValidLatLon(s?.loc?.coordinate)))
      pushDistinct(multiDayWps, extractValidLatLon(day?.dropoffLoc?.coordinate || day?.dropoff?.coordinate))
    })

    // Prefer multiDayWps when spanning multiple days with complete data; otherwise prefer immediate activePropsWps so Day-1 partial input (e.g. Start + Stop 1) renders with 0-tick latency
    if (multiDayStore.length > 1 && multiDayWps.length >= activePropsWps.length && multiDayWps.length >= 2) {
      baseWps = multiDayWps
    } else if (activePropsWps.length >= 2) {
      baseWps = activePropsWps
    } else if (multiDayWps.length > activePropsWps.length) {
      baseWps = multiDayWps
    }
  }

  const wps = [...baseWps]
  let hasReturnLoop = false
  const isLoopMode = tripType === "shuttle" || (tripType === "roundtrip" && roundTripMode !== "transfer")
  if (isLoopMode && wps.length >= 2) {
    const first = wps[0]
    const last = wps[wps.length - 1]
    if (haversineSpanKm([first.lat, first.lon], [last.lat, last.lon]) >= 0.05) {
      wps.push({ lat: first.lat, lon: first.lon })
      hasReturnLoop = true
    } else if (wps.length >= 3) {
      hasReturnLoop = true
    }
  }

  return { waypoints: wps, hasReturnLoop }
}

function buildSmoothGeodesicFallback(waypoints: RouteWayPoint[], hasReturnLoop: boolean): ResolvedStreetRoute {
  const coords: [number, number][] = []
  let totalDistM = 0
  let oneWayDistM = 0

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    const segKm = haversineSpanKm([a.lat, a.lon], [b.lat, b.lon])
    const segRoadM = segKm * 1000 * 1.28
    totalDistM += segRoadM
    if (!hasReturnLoop || i < waypoints.length - 2) {
      oneWayDistM += segRoadM
    }

    const steps = 18
    const dLat = b.lat - a.lat
    const dLon = b.lon - a.lon
    // Subtle perpendicular curvature so optimistic/offline preview looks natural
    const arcScale = segKm > 0.25 ? 0.055 : 0
    const perpLat = -dLon * arcScale
    const perpLon = dLat * arcScale

    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue
      const t = s / steps
      const bulge = Math.sin(Math.PI * t)
      coords.push([
        a.lat + dLat * t + perpLat * bulge,
        a.lon + dLon * t + perpLon * bulge,
      ])
    }
  }

  if (coords.length < 2 && waypoints.length >= 2) {
    waypoints.forEach((w) => coords.push([w.lat, w.lon]))
  }

  const durationSec = Math.max(60, Math.round((totalDistM / 1000 / 55) * 3600))
  const oneWayDurationSec = hasReturnLoop
    ? Math.max(60, Math.round((oneWayDistM / 1000 / 55) * 3600))
    : undefined

  return {
    coordinates: coords,
    distanceM: Math.round(totalDistM),
    durationSec,
    oneWayDistanceM: hasReturnLoop ? Math.round(oneWayDistM) : undefined,
    oneWayDurationSec,
    isFallback: true,
  }
}

function decodeOsrmPolyline5(encoded: string): [number, number][] {
  const coords: [number, number][] = []
  let index = 0
  let lat = 0
  let lng = 0
  while (index < encoded.length) {
    let b = 0
    let shift = 0
    let result = 0
    do {
      b = encoded.charCodeAt(index++) - 63
      result |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20 && index <= encoded.length)
    lat += result & 1 ? ~(result >> 1) : result >> 1

    shift = 0
    result = 0
    do {
      b = encoded.charCodeAt(index++) - 63
      result |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20 && index <= encoded.length)
    lng += result & 1 ? ~(result >> 1) : result >> 1

    const dLat = lat / 1e5
    const dLon = lng / 1e5
    if (Number.isFinite(dLat) && Number.isFinite(dLon)) {
      coords.push([dLat, dLon])
    }
  }
  return coords
}

function extractRouteLatLngs(geometry: any): [number, number][] | null {
  if (!geometry) return null
  if (typeof geometry === "string" && geometry.length >= 2) {
    const decoded = decodeOsrmPolyline5(geometry)
    return decoded.length >= 2 ? decoded : null
  }
  if (Array.isArray(geometry?.coordinates) && geometry.coordinates.length >= 2) {
    return geometry.coordinates.map(([lon, lat]: [number, number]) => [Number(lat), Number(lon)])
  }
  if (Array.isArray(geometry) && geometry.length >= 2 && Array.isArray(geometry[0])) {
    return geometry.map(([a, b]: [number, number]) => [Number(a), Number(b)])
  }
  return null
}

async function resolveFailSafeStreetRoute(
  waypoints: RouteWayPoint[],
  hasReturnLoop: boolean,
  parentSignal: AbortSignal
): Promise<ResolvedStreetRoute> {
  const coordsParam = waypoints.map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)}`).join(";")
  const endpoints: Array<{ url: string; timeoutMs: number }> = [
    {
      url: `/api/gis/osrm/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`,
      timeoutMs: 1800,
    },
    {
      url: `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`,
      timeoutMs: 2400,
    },
    {
      url: `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`,
      timeoutMs: 2500,
    },
  ]

  for (const ep of endpoints) {
    if (parentSignal.aborted) break
    const ctrl = new AbortController()
    const onParentAbort = () => ctrl.abort()
    parentSignal.addEventListener("abort", onParentAbort, { once: true })
    const tid = setTimeout(() => ctrl.abort(), ep.timeoutMs)
    try {
      const res = await fetch(ep.url, { signal: ctrl.signal })
      if (res.ok) {
        const data = await res.json()
        const route = data?.routes?.[0]
        const latLngs = extractRouteLatLngs(route?.geometry)
        if (latLngs && latLngs.length >= 2) {
          const legs: Array<{ distance?: number; duration?: number }> = Array.isArray(route.legs)
            ? route.legs
            : []
          let oneWayDist: number | undefined
          let oneWayDur: number | undefined
          if (hasReturnLoop && legs.length >= 2) {
            const outboundLegs = legs.slice(0, legs.length - 1)
            oneWayDist = outboundLegs.reduce((acc, l) => acc + (Number(l.distance) || 0), 0)
            oneWayDur = outboundLegs.reduce((acc, l) => acc + (Number(l.duration) || 0), 0)
          }
          return {
            coordinates: latLngs,
            distanceM: Number(route.distance) || 0,
            durationSec: Number(route.duration) || 0,
            oneWayDistanceM: oneWayDist,
            oneWayDurationSec: oneWayDur,
            isFallback: false,
          }
        }
      }
    } catch {
      // Advance immediately to next OSRM tier
    } finally {
      clearTimeout(tid)
      parentSignal.removeEventListener("abort", onParentAbort)
    }
  }

  return buildSmoothGeodesicFallback(waypoints, hasReturnLoop)
}

// ─── Saved route record (for "Save Route" button) ─────────────────────────────
export interface SavedRoute {
  id: string
  label: string
  savedAt: string     // ISO timestamp
  durationSec: number
  distanceM: number
  smartScore: number  // 0–100 AI score (higher = smarter route)
  pickup: PinLocation
  dropoff: PinLocation
  stops: StopLocation[]
}

// ─── Unified Modern Luxury Badge Markers (Centralized in @transhola/ui) ───
function makePin(type: "start" | "stop" | "end" | "dual", label?: string | number) {
  const spec = getTransholaPinSpec(type, { label })
  return L.divIcon({
    className: "transhola-marker-root",
    html: spec.html,
    iconSize: spec.iconSize,
    iconAnchor: spec.iconAnchor,
    popupAnchor: spec.popupAnchor,
    tooltipAnchor: spec.tooltipAnchor,
  })
}

// ─── State-of-the-Art Drivable Road Curb Snapper & Reverse Geocoder (<= 1.2s) ─
async function reverseGeocode(lat: number, lon: number): Promise<PinLocation> {
  const snapped = await GisClient.snapToDrivableRoad(lat, lon)
  return {
    address: snapped.address,
    name: snapped.name,
    coordinate: { lat: snapped.lat, lon: snapped.lon },
    countryCode: snapped.countryCode,
  }
}

function escapeAttrHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function formatWalkHuman(walkMeters: number, walkSec: number): string {
  if (walkMeters < 8) return "Curbside"
  const mins = Math.max(1, Math.round((walkSec || walkMeters / 1.32) / 60))
  return `${mins} min · ${Math.round(walkMeters)}m`
}

function makeClientPositionIcon(): L.DivIcon {
  const html = `
    <div class="transhola-client-beacon" style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
      <span style="position:absolute;width:30px;height:30px;border-radius:999px;background:rgba(14,165,233,0.24);animation:connectedAreaPulse 2.2s ease-out infinite;pointer-events:none;"></span>
      <span class="transhola-client-dot" style="position:relative;width:15px;height:15px;border-radius:999px;background:linear-gradient(135deg,#0ea5e9,#2563eb);border:2.5px solid #ffffff;box-shadow:0 3px 12px rgba(2,132,199,0.55);display:block;transition:transform 0.18s cubic-bezier(0.16,1,0.3,1);"></span>
    </div>
  `
  return L.divIcon({
    className: "transhola-marker-root",
    html,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
    tooltipAnchor: [0, -14],
  })
}

function makeVehiclePickupBannerIcon(
  streetName: string,
  walkMeters: number,
  walkSec: number,
  isGliding: boolean
): L.DivIcon {
  const cleanStreet = escapeAttrHtml((streetName || "Verified Pickup Curb").split(",")[0].trim())
  const showWalk = walkMeters >= 8 && walkMeters <= 150
  const walkText = showWalk ? `🚶 ${formatWalkHuman(walkMeters, walkSec)}` : "✓ Direct Curb"
  const borderCol = isGliding ? "#10b981" : "rgba(255,255,255,0.18)"
  const html = `
    <div style="pointer-events:none;transform:translate(-50%,-100%);display:inline-flex;flex-direction:column;align-items:center;">
      <div style="background:rgba(15,23,42,0.96);backdrop-filter:blur(12px);color:#ffffff;padding:6px 11px;border-radius:13px;border:1.5px solid ${borderCol};box-shadow:0 12px 28px rgba(15,23,42,0.34);display:flex;flex-direction:column;gap:2px;min-width:148px;max-width:240px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="display:inline-flex;align-items:center;gap:4px;font-size:9px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#34d399;">
            <span style="width:6px;height:6px;border-radius:999px;background:#10b981;display:inline-block;"></span>
            Snapping Curb
          </span>
          <span style="font-size:9.5px;font-weight:800;color:#bae6fd;background:rgba(14,165,233,0.18);padding:1px 6px;border-radius:999px;white-space:nowrap;">
            ${walkText}
          </span>
        </div>
        <div style="font-size:11.5px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${cleanStreet}
        </div>
      </div>
    </div>
  `
  return L.divIcon({
    className: "",
    html,
    iconSize: [0, 0],
    iconAnchor: [0, 44],
  })
}

function makeRecommendedCurbDotIcon(): L.DivIcon {
  const html = `
    <div class="transhola-curb-dot-wrap" style="width:22px;height:22px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
      <span class="transhola-curb-dot" style="width:12px;height:12px;border-radius:999px;background:#ffffff;border:3px solid #10b981;box-shadow:0 3px 10px rgba(16,185,129,0.45);display:block;transition:transform 0.18s cubic-bezier(0.16,1,0.3,1);"></span>
    </div>
  `
  return L.divIcon({
    className: "transhola-marker-root",
    html,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    tooltipAnchor: [0, -10],
  })
}

function ModernPinCardContent({
  roleTag,
  accentColor,
  badgeText,
  headline,
  fullAddress,
  hintText,
  compact = false,
}: {
  roleTag: string
  accentColor: string
  badgeText?: string
  headline: string
  fullAddress?: string
  hintText?: string
  compact?: boolean
}) {
  const showFull = !compact && fullAddress && fullAddress.trim().toLowerCase() !== headline.trim().toLowerCase()
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? "2px" : "4px", minWidth: compact ? "150px" : "195px", maxWidth: "260px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "9.5px", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: accentColor }}>
          <span style={{ width: "6px", height: "6px", borderRadius: "999px", background: accentColor, display: "inline-block", flexShrink: 0 }} />
          {roleTag}
        </span>
        {badgeText && (
          <span style={{ fontSize: "9.5px", fontWeight: 800, color: "#bae6fd", background: "rgba(14,165,233,0.18)", padding: "1.5px 7px", borderRadius: "999px", whiteSpace: "nowrap" }}>
            {badgeText}
          </span>
        )}
      </div>
      <div style={{ fontSize: compact ? "12px" : "12.5px", fontWeight: 700, color: "#f8fafc", lineHeight: 1.3, whiteSpace: compact ? "nowrap" : "normal", overflow: "hidden", textOverflow: "ellipsis" }}>
        {headline}
      </div>
      {showFull && (
        <div style={{ fontSize: "10.5px", color: "#94a3b8", lineHeight: 1.35 }}>
          {fullAddress}
        </div>
      )}
      {hintText && (
        <div style={{ fontSize: "10px", color: "#cbd5e1", opacity: 0.82, paddingTop: compact ? "1px" : "2px", borderTop: compact ? "none" : "1px solid rgba(255,255,255,0.08)" }}>
          {hintText}
        </div>
      )}
    </div>
  )
}

// ─── Draggable start/end/dual marker (Hover & Click Only Address Card UX) ─────
function DraggableMarker({
  location,
  type,
  roleLabel,
  headlineOverride,
  walkMeters = 0,
  walkSec = 0,
  onMoved,
  onDragMove,
  onDragFinish,
  locked,
}: {
  location: PinLocation
  type: "start" | "end" | "dual"
  roleLabel?: string
  headlineOverride?: string
  walkMeters?: number
  walkSec?: number
  onMoved: (loc: PinLocation) => void
  onDragMove?: (lat: number, lon: number) => void
  onDragFinish?: (rawDropLat: number, rawDropLon: number, snappedLoc: PinLocation) => void
  locked?: boolean
}) {
  const markerRef = React.useRef<L.Marker>(null)
  const rafRef = React.useRef<number | null>(null)
  const [isDragging, setIsDragging] = React.useState(false)
  const [isPopupOpen, setIsPopupOpen] = React.useState(false)
  const icon = React.useMemo(() => makePin(type), [type])

  const eventHandlers = React.useMemo(() => ({
    popupopen() { setIsPopupOpen(true) },
    popupclose() { setIsPopupOpen(false) },
    dragstart() {
      if (!locked) {
        markerRef.current?.closePopup()
        setIsDragging(true)
      }
    },
    drag() {
      if (locked || !onDragMove) return
      const marker = markerRef.current
      if (!marker) return
      const { lat, lng } = marker.getLatLng()
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        onDragMove(lat, lng)
      })
    },
    async dragend() {
      if (locked) return
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      setIsDragging(false)
      const marker = markerRef.current
      if (!marker) return
      const { lat, lng } = marker.getLatLng()
      const newLoc = await reverseGeocode(lat, lng)
      marker.setLatLng([Number(newLoc.coordinate.lat), Number(newLoc.coordinate.lon)])
      onDragFinish?.(lat, lng, newLoc)
      onMoved(newLoc)
    },
  }), [onMoved, onDragMove, onDragFinish, locked])

  const badgeLabel =
    roleLabel ||
    (type === "dual"
      ? "Start & Finish"
      : type === "end"
        ? "Destination"
        : "Vehicle Pickup")

  const accentColor = type === "end" ? "#60a5fa" : type === "dual" ? "#38bdf8" : "#34d399"
  const headline = (headlineOverride || location.name || location.address.split(",")[0] || badgeLabel).trim()
  const walkBadge =
    type !== "end"
      ? (walkMeters >= 8 && walkMeters <= 150 ? `🚶 ${formatWalkHuman(walkMeters, walkSec)}` : "✓ Direct Curb")
      : "✓ Dropoff Curb"
  const hint = locked ? "🔒 Select Passengers & Date first to adjust" : "Drag marker to adjust exact curb"

  return (
    <Marker
      draggable={!locked}
      ref={markerRef}
      position={[Number(location.coordinate.lat), Number(location.coordinate.lon)]}
      icon={icon}
      eventHandlers={eventHandlers}
      opacity={isDragging ? 0.65 : 1}
      zIndexOffset={type === "dual" ? 950 : type === "start" ? 900 : 880}
    >
      {!isDragging && !isPopupOpen && (
        <Tooltip direction="top" opacity={1} className="transhola-card-tooltip">
          <ModernPinCardContent
            roleTag={badgeLabel}
            accentColor={accentColor}
            badgeText={walkBadge}
            headline={headline}
            compact={true}
          />
        </Tooltip>
      )}
      <Popup className="transhola-card-popup" closeButton={false}>
        <ModernPinCardContent
          roleTag={badgeLabel}
          accentColor={accentColor}
          badgeText={walkBadge}
          headline={headline}
          fullAddress={location.address}
          hintText={hint}
          compact={false}
        />
      </Popup>
    </Marker>
  )
}

// ─── Draggable numbered stop marker (Hover & Click Only Address Card UX) ─────
function DraggableStopMarker({
  stop,
  index,
  onMoved,
  locked,
}: {
  stop: StopLocation
  index: number
  onMoved: (id: string, loc: PinLocation) => void
  locked?: boolean
}) {
  const markerRef = React.useRef<L.Marker>(null)
  const [isDragging, setIsDragging] = React.useState(false)
  const [isPopupOpen, setIsPopupOpen] = React.useState(false)
  const icon = React.useMemo(() => makePin("stop", index + 1), [index])
  const loc = stop.loc!

  const eventHandlers = React.useMemo(() => ({
    popupopen() { setIsPopupOpen(true) },
    popupclose() { setIsPopupOpen(false) },
    dragstart() {
      if (!locked) {
        markerRef.current?.closePopup()
        setIsDragging(true)
      }
    },
    async dragend() {
      if (locked) return
      setIsDragging(false)
      const marker = markerRef.current
      if (!marker) return
      const { lat, lng } = marker.getLatLng()
      const newLoc = await reverseGeocode(lat, lng)
      marker.setLatLng([Number(newLoc.coordinate.lat), Number(newLoc.coordinate.lon)])
      onMoved(stop.id, newLoc)
    },
  }), [onMoved, stop.id, locked])

  const headline = (loc.name || loc.address.split(",")[0] || `Stop ${index + 1}`).trim()
  const hint = locked ? "🔒 Select Passengers & Date first to adjust" : "Drag marker to adjust stop curb"

  return (
    <Marker
      draggable={!locked}
      ref={markerRef}
      position={[Number(loc.coordinate.lat), Number(loc.coordinate.lon)]}
      icon={icon}
      eventHandlers={eventHandlers}
      opacity={isDragging ? 0.65 : 1}
      zIndexOffset={860}
    >
      {!isDragging && !isPopupOpen && (
        <Tooltip direction="top" opacity={1} className="transhola-card-tooltip">
          <ModernPinCardContent
            roleTag={`Stop ${index + 1}`}
            accentColor="#c084fc"
            badgeText={`⏱ ${formatSmartWaitDuration(stop.stopDurationMin)} wait`}
            headline={headline}
            compact={true}
          />
        </Tooltip>
      )}
      <Popup className="transhola-card-popup" closeButton={false}>
        <ModernPinCardContent
          roleTag={`Stop ${index + 1}`}
          accentColor="#c084fc"
          badgeText={`⏱ ${formatSmartWaitDuration(stop.stopDurationMin)} wait`}
          headline={headline}
          fullAddress={loc.address}
          hintText={hint}
          compact={false}
        />
      </Popup>
    </Marker>
  )
}

// ─── Smart Zoom & Viewport Bounds Controller ─────────────────────────────────
function MapController({
  pickup,
  dropoff,
  stops,
  multiDayStore,
  tripType,
  userLocation,
  connectedArea,
  countryCode,
  routeBounds,
  hasRouteCard,
  locateTrigger,
  isVehicleDetailsOpen,
  pinsLocked,
  onMapInstanceReady,
}: {
  pickup?: PinLocation | null
  dropoff?: PinLocation | null
  stops?: StopLocation[]
  multiDayStore?: any[]
  tripType?: string
  userLocation?: { lat: number; lon?: number; lng?: number } | null
  connectedArea?: { city?: string; country?: string; countryCode?: string; lat: number; lon: number } | null
  countryCode?: string
  routeBounds?: L.LatLngBounds | null
  hasRouteCard?: boolean
  locateTrigger?: number
  isVehicleDetailsOpen?: boolean
  pinsLocked?: boolean
  onMapInstanceReady?: (map: L.Map) => void
}) {
  const map = useMap()
  const lastSizeRef = React.useRef<{ w: number; h: number }>({ w: 0, h: 0 })
  const lastViewKeyRef = React.useRef<string>("")

  React.useEffect(() => {
    onMapInstanceReady?.(map)
  }, [map, onMapInstanceReady])

  const isValidCoord = React.useCallback((c: any) => {
    if (!c) return false
    const lat = typeof c.lat === "string" ? parseFloat(c.lat) : Number(c.lat)
    const lonRaw = c.lon !== undefined ? c.lon : c.lng
    const lon = typeof lonRaw === "string" ? parseFloat(lonRaw) : Number(lonRaw)
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 85.0511 &&
      Math.abs(lon) <= 180 &&
      !(lat === 0 && lon === 0)
    )
  }, [])

  const applySmartMinZoom = React.useCallback(
    (routeSpanKm = 0) => {
      try {
        const container = map.getContainer()
        const w = container?.clientWidth || 900
        const h = container?.clientHeight || 650
        // Guarantee world Mercator tile grid (256 * 2^z) always exceeds container dimensions (zero grey polar bars or world wrapping)
        const viewportFloor = Math.ceil(Math.log2(Math.max(w, h, 1024) / 256)) + 1
        // Regional smart floor: 5.5 for city/country browsing; 4.5 only when an actual cross-border route spans > 1,800 km
        const contextualFloor = routeSpanKm > 1800 ? 4.5 : 5.5
        const effectiveMinZoom = Math.max(contextualFloor, viewportFloor)
        map.setMinZoom(effectiveMinZoom)
        map.setMaxBounds(WORLD_MERCATOR_BOUNDS)
        if (map.getZoom() < effectiveMinZoom) {
          map.setZoom(effectiveMinZoom, { animate: false })
        }
      } catch {}
    },
    [map]
  )

  const computeSmartFraming = React.useCallback(
    (animate = true, force = false) => {
      try {
        map.invalidateSize({ pan: false })
        const container = map.getContainer()
        const w = container?.clientWidth || 900
        const h = container?.clientHeight || 650
        const isCompact = h < 340 || w < 420

        const all: [number, number][] = []
        const addIfValid = (c: any) => {
          if (isValidCoord(c)) {
            const lonVal = c.lon !== undefined ? c.lon : c.lng
            all.push([Number(c.lat), Number(lonVal)])
          }
        }

        if (tripType === "multi-day" && Array.isArray(multiDayStore) && multiDayStore.length > 0) {
          multiDayStore.forEach((day) => {
            addIfValid(day?.pickupLoc?.coordinate || day?.pickup?.coordinate)
            day?.stops?.forEach((s: any) => addIfValid(s?.loc?.coordinate))
            addIfValid(day?.dropoffLoc?.coordinate || day?.dropoff?.coordinate)
          })
        }
        // Always merge active day's immediate props if multiDayStore hasn't flushed >= 2 distinct pins yet
        if (all.length < 2) {
          addIfValid(pickup?.coordinate)
          stops?.forEach((s) => addIfValid(s?.loc?.coordinate))
          addIfValid(dropoff?.coordinate)
        }

        // 1. Multi-point / Active Route Smart Framing
        if (all.length >= 2) {
          const bounds = L.latLngBounds(all)
          if (routeBounds && routeBounds.isValid()) {
            bounds.extend(routeBounds)
          }
          if (bounds.isValid()) {
            const sw = bounds.getSouthWest()
            const ne = bounds.getNorthEast()
            const spanKm = haversineSpanKm([sw.lat, sw.lng], [ne.lat, ne.lng])
            applySmartMinZoom(spanKm)

            // Distance-aware maxZoom so nearby points keep readable street context
            const smartMaxZoom = spanKm < 1.2 ? 15.5 : spanKm <= 25 ? 14.5 : 13.5

            // Overlay-aware asymmetric padding so pins & route never hide under Best Route card or controls
            const padTopLeft: [number, number] = isCompact
              ? [32, 32]
              : hasRouteCard
                ? [Math.min(240, Math.round(w * 0.26)), 92]
                : [64, 64]
            const padBottomRight: [number, number] = isCompact
              ? [32, 42]
              : [72, 76]

            const viewKey = `route|${sw.lat.toFixed(4)},${sw.lng.toFixed(4)}|${ne.lat.toFixed(4)},${ne.lng.toFixed(4)}|${hasRouteCard ? 1 : 0}|${pinsLocked ? 1 : 0}|${isVehicleDetailsOpen ? 1 : 0}`
            if (!force && lastViewKeyRef.current === viewKey) return
            lastViewKeyRef.current = viewKey

            if (spanKm < 0.08) {
              if (animate) map.flyTo(all[0], 15.5, { duration: 0.9 })
              else map.setView(all[0], 15.5, { animate: false })
            } else {
              map.fitBounds(bounds, {
                paddingTopLeft: padTopLeft,
                paddingBottomRight: padBottomRight,
                maxZoom: smartMaxZoom,
                animate,
                duration: animate ? 0.95 : 0,
              })
            }
            return
          }
        }

        applySmartMinZoom(0)

        // 2. Single Pin Selected (e.g. Pickup entered, awaiting Dropoff)
        if (all.length === 1) {
          const viewKey = `single|${all[0][0].toFixed(4)},${all[0][1].toFixed(4)}`
          if (!force && lastViewKeyRef.current === viewKey) return
          lastViewKeyRef.current = viewKey

          if (animate) map.flyTo(all[0], 14, { duration: 0.9 })
          else map.setView(all[0], 14, { animate: false })
          return
        }

        // 3. Initial Stage — Automatically Display User's Connected Location Area!
        if (isValidCoord(userLocation)) {
          const uLat = Number(userLocation!.lat)
          const uLon = Number(userLocation!.lon !== undefined ? userLocation!.lon : userLocation!.lng)
          const viewKey = `gps|${uLat.toFixed(4)},${uLon.toFixed(4)}`
          if (!force && lastViewKeyRef.current === viewKey) return
          lastViewKeyRef.current = viewKey

          if (animate) map.flyTo([uLat, uLon], 13.5, { duration: 1.0 })
          else map.setView([uLat, uLon], 13.5, { animate: false })
          return
        }

        if (isValidCoord(connectedArea)) {
          const aLat = Number(connectedArea!.lat)
          const aLon = Number(connectedArea!.lon)
          const viewKey = `area|${aLat.toFixed(3)},${aLon.toFixed(3)}|${connectedArea?.city || ""}`
          if (!force && lastViewKeyRef.current === viewKey) return
          lastViewKeyRef.current = viewKey

          if (animate) map.flyTo([aLat, aLon], 12, { duration: 0.95 })
          else map.setView([aLat, aLon], 12, { animate: false })
          return
        }

        const ccHub =
          (countryCode && COUNTRY_FALLBACK_CENTERS[countryCode.toUpperCase()]) ||
          (() => {
            const tz = GisClient.getInitialTimezoneContext()
            return { lat: tz.lat, lon: tz.lon, zoom: 12 }
          })()
        const viewKey = `fallback|${ccHub.lat.toFixed(3)},${ccHub.lon.toFixed(3)}`
        if (!force && lastViewKeyRef.current === viewKey) return
        lastViewKeyRef.current = viewKey
        map.setView([ccHub.lat, ccHub.lon], ccHub.zoom, { animate: false })
      } catch {
        // Ignore transient Leaflet unmount states
      }
    },
    [
      map,
      pickup,
      dropoff,
      stops,
      multiDayStore,
      tripType,
      userLocation,
      connectedArea,
      countryCode,
      routeBounds,
      hasRouteCard,
      pinsLocked,
      isVehicleDetailsOpen,
      isValidCoord,
      applySmartMinZoom,
    ]
  )

  React.useEffect(() => {
    const tid = setTimeout(() => computeSmartFraming(true, false), 60)
    return () => clearTimeout(tid)
  }, [computeSmartFraming])

  React.useEffect(() => {
    if (!locateTrigger) return
    computeSmartFraming(true, true)
  }, [locateTrigger, computeSmartFraming])

  React.useEffect(() => {
    const container = map.getContainer()
    if (!container || typeof ResizeObserver === "undefined") return

    lastSizeRef.current = { w: container.clientWidth, h: container.clientHeight }

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        try {
          const nextW = container.clientWidth
          const nextH = container.clientHeight
          map.invalidateSize({ pan: false })
          applySmartMinZoom(0)
          const deltaW = Math.abs(nextW - lastSizeRef.current.w)
          const deltaH = Math.abs(nextH - lastSizeRef.current.h)
          if (deltaW >= 24 || deltaH >= 24) {
            lastSizeRef.current = { w: nextW, h: nextH }
            computeSmartFraming(false, true)
          }
        } catch {}
      })
    })

    resizeObserver.observe(container)
    return () => resizeObserver.disconnect()
  }, [map, applySmartMinZoom, computeSmartFraming])

  return null
}

// ─── Fail-Safe Multi-Waypoint Polyline & 4-Tier Street Routing Engine ─────────
function RoutingMachine({
  pickup,
  dropoff,
  stops,
  tripType,
  roundTripMode,
  multiDayStore,
  onHistoryChange,
  onRouteFound,
  onRouteBoundsFound,
  onAutoSaveTrigger,
}: {
  pickup?: PinLocation | null
  dropoff?: PinLocation | null
  stops?: StopLocation[]
  tripType?: string
  roundTripMode?: string
  multiDayStore?: any[]
  onHistoryChange?: (histLen: number, reinstatePrev: () => void, reinstateInitial: () => void) => void
  onRouteFound?: (durationSec: number, distanceM: number, oneWayDur?: number, oneWayDist?: number) => void
  onRouteBoundsFound?: (bounds: L.LatLngBounds | null) => void
  onAutoSaveTrigger?: () => void
}) {
  const historyRef = React.useRef<RouteSnapshot[]>([])
  const isFirstRouteRef = React.useRef(true)
  const prevWaypointsRef = React.useRef<RouteWayPoint[]>([])
  const prevKeyRef = React.useRef<string>("")

  const propPlan = React.useMemo(
    () =>
      collectSequentialWaypoints({
        pickup,
        dropoff,
        stops,
        tripType,
        roundTripMode,
        multiDayStore,
      }),
    [pickup, dropoff, stops, tripType, roundTripMode, multiDayStore]
  )

  const [overrideWaypoints, setOverrideWaypoints] = React.useState<RouteWayPoint[] | null>(null)

  const activeWaypoints = overrideWaypoints && overrideWaypoints.length >= 2 ? overrideWaypoints : propPlan.waypoints
  const hasReturnLoop = propPlan.hasReturnLoop

  const routeKey = React.useMemo(
    () =>
      `${hasReturnLoop ? "loop" : "seq"}:${activeWaypoints
        .map((w) => `${w.lat.toFixed(5)},${w.lon.toFixed(5)}`)
        .join("|")}`,
    [activeWaypoints, hasReturnLoop]
  )

  const reinstateHandlersRef = React.useRef<{ prev: () => void; initial: () => void }>({
    prev: () => {},
    initial: () => {},
  })

  reinstateHandlersRef.current = {
    prev: () => {
      const hist = historyRef.current
      if (hist.length === 0) return
      const snap = hist.pop()!
      setOverrideWaypoints(snap.waypoints)
      onHistoryChange?.(
        hist.length,
        () => reinstateHandlersRef.current.prev(),
        () => reinstateHandlersRef.current.initial()
      )
    },
    initial: () => {
      const hist = historyRef.current
      if (hist.length === 0) return
      const snap = hist[0]
      setOverrideWaypoints(snap.waypoints)
      onHistoryChange?.(
        hist.length,
        () => reinstateHandlersRef.current.prev(),
        () => reinstateHandlersRef.current.initial()
      )
    },
  }

  // Clear reinstate override and record snapshot history whenever parent itinerary pins change
  const propKey = React.useMemo(
    () => propPlan.waypoints.map((w) => `${w.lat.toFixed(5)},${w.lon.toFixed(5)}`).join("|"),
    [propPlan.waypoints]
  )

  React.useEffect(() => {
    if (propPlan.waypoints.length < 2) {
      prevKeyRef.current = ""
      prevWaypointsRef.current = []
      setOverrideWaypoints(null)
      onRouteFound?.(0, 0, undefined, undefined)
      onRouteBoundsFound?.(null)
      return
    }

    if (propKey !== prevKeyRef.current) {
      setOverrideWaypoints(null)
      if (isFirstRouteRef.current) {
        historyRef.current = []
        isFirstRouteRef.current = false
      } else if (prevWaypointsRef.current.length >= 2) {
        historyRef.current.push({
          label: `Adjustment ${historyRef.current.length + 1}`,
          waypoints: [...prevWaypointsRef.current],
        })
        onHistoryChange?.(
          historyRef.current.length,
          () => reinstateHandlersRef.current.prev(),
          () => reinstateHandlersRef.current.initial()
        )
      }
      prevKeyRef.current = propKey
      prevWaypointsRef.current = propPlan.waypoints
    }
  }, [propKey, propPlan.waypoints, onHistoryChange, onRouteFound, onRouteBoundsFound])

  const [resolvedRoute, setResolvedRoute] = React.useState<ResolvedStreetRoute | null>(() => {
    if (activeWaypoints.length < 2) return null
    return LIVE_MAP_ROUTE_CACHE.get(routeKey) || buildSmoothGeodesicFallback(activeWaypoints, hasReturnLoop)
  })

  // Resolve street-accurate polyline via 4-tier fail-safe pipeline (with 0ms optimistic preview)
  React.useEffect(() => {
    if (activeWaypoints.length < 2) {
      setResolvedRoute(null)
      onRouteFound?.(0, 0, undefined, undefined)
      onRouteBoundsFound?.(null)
      return
    }

    const publishMetrics = (route: ResolvedStreetRoute) => {
      onRouteFound?.(
        route.durationSec,
        route.distanceM,
        route.oneWayDurationSec,
        route.oneWayDistanceM
      )
      if (route.coordinates.length >= 2) {
        try {
          const bounds = L.latLngBounds(route.coordinates)
          if (bounds.isValid()) {
            onRouteBoundsFound?.(bounds)
          }
        } catch {}
      }
      if (!route.isFallback) {
        onAutoSaveTrigger?.()
      }
    }

    const cached = LIVE_MAP_ROUTE_CACHE.get(routeKey)
    if (cached && !cached.isFallback) {
      setResolvedRoute(cached)
      publishMetrics(cached)
      return
    }

    // Immediate 0ms optimistic polyline so the map is NEVER blank while network resolves
    const optimistic = buildSmoothGeodesicFallback(activeWaypoints, hasReturnLoop)
    setResolvedRoute(optimistic)
    publishMetrics(optimistic)

    const abortCtrl = new AbortController()
    let active = true

    resolveFailSafeStreetRoute(activeWaypoints, hasReturnLoop, abortCtrl.signal)
      .then((streetRoute) => {
        if (!active || abortCtrl.signal.aborted) return
        if (!streetRoute.isFallback) {
          if (LIVE_MAP_ROUTE_CACHE.size > 250) {
            const oldestKey = LIVE_MAP_ROUTE_CACHE.keys().next().value
            if (oldestKey) LIVE_MAP_ROUTE_CACHE.delete(oldestKey)
          }
          LIVE_MAP_ROUTE_CACHE.set(routeKey, streetRoute)
        }
        setResolvedRoute(streetRoute)
        publishMetrics(streetRoute)
      })
      .catch(() => {})

    return () => {
      active = false
      abortCtrl.abort()
    }
  }, [routeKey, activeWaypoints, hasReturnLoop, onRouteFound, onRouteBoundsFound, onAutoSaveTrigger])

  // Unmount cleanup
  React.useEffect(() => {
    return () => {
      onRouteBoundsFound?.(null)
    }
  }, [onRouteBoundsFound])

  if (!resolvedRoute || resolvedRoute.coordinates.length < 2) {
    return null
  }

  const coords = resolvedRoute.coordinates

  // Split outbound vs return legs for Shuttle & Continuous Round-Trip loops
  if (hasReturnLoop && activeWaypoints.length >= 3 && coords.length >= 4) {
    const turnaroundTarget = activeWaypoints[activeWaypoints.length - 2]
    let splitIdx = Math.floor(coords.length / 2)
    let bestDistSq = Number.POSITIVE_INFINITY
    for (let i = 1; i < coords.length - 1; i++) {
      const dLat = coords[i][0] - turnaroundTarget.lat
      const dLon = coords[i][1] - turnaroundTarget.lon
      const dSq = dLat * dLat + dLon * dLon
      if (dSq <= bestDistSq) {
        bestDistSq = dSq
        splitIdx = i
      }
    }

    const forwardCoords = coords.slice(0, splitIdx + 1)
    const returnCoords = coords.slice(splitIdx)
    const returnCoreColor = tripType === "shuttle" ? "#7c3aed" : "#f59e0b"
    const returnFlowColor = tripType === "shuttle" ? "#e9d5ff" : "#fef08a"

    return (
      <>
        {/* Outbound Casing + Solid High-Contrast Core + Animated Directional Flow */}
        <Polyline
          positions={forwardCoords}
          interactive={false}
          pathOptions={{ color: "#ffffff", weight: 9, opacity: 0.9, lineCap: "round", lineJoin: "round" }}
        />
        <Polyline
          positions={forwardCoords}
          interactive={false}
          pathOptions={{ color: "#2563eb", weight: 5.5, opacity: 0.94, lineCap: "round", lineJoin: "round" }}
        />
        <Polyline
          positions={forwardCoords}
          interactive={false}
          pathOptions={{
            color: "#38bdf8",
            weight: 3,
            opacity: 0.95,
            dashArray: "10, 18",
            lineCap: "round",
            lineJoin: "round",
            className: "transhola-route-flow",
          }}
        />

        {/* Return Leg Casing + Solid Core + Animated Directional Flow */}
        <Polyline
          positions={returnCoords}
          interactive={false}
          pathOptions={{ color: "#ffffff", weight: 8.5, opacity: 0.88, lineCap: "round", lineJoin: "round" }}
        />
        <Polyline
          positions={returnCoords}
          interactive={false}
          pathOptions={{ color: returnCoreColor, weight: 5, opacity: 0.92, lineCap: "round", lineJoin: "round" }}
        />
        <Polyline
          positions={returnCoords}
          interactive={false}
          pathOptions={{
            color: returnFlowColor,
            weight: 2.8,
            opacity: 0.95,
            dashArray: "10, 18",
            lineCap: "round",
            lineJoin: "round",
            className: "transhola-route-flow",
          }}
        />
      </>
    )
  }

  // Standard One-Way / Multi-Stop / Partial Itinerary (e.g. Start + Stop 1, Start + Stop 1 + Stop 2, Start + End)
  return (
    <>
      <Polyline
        positions={coords}
        interactive={false}
        pathOptions={{ color: "#ffffff", weight: 9, opacity: 0.9, lineCap: "round", lineJoin: "round" }}
      />
      <Polyline
        positions={coords}
        interactive={false}
        pathOptions={{ color: "#2563eb", weight: 5.5, opacity: 0.94, lineCap: "round", lineJoin: "round" }}
      />
      <Polyline
        positions={coords}
        interactive={false}
        pathOptions={{
          color: "#38bdf8",
          weight: 3,
          opacity: 0.95,
          dashArray: "10, 18",
          lineCap: "round",
          lineJoin: "round",
          className: "transhola-route-flow",
        }}
      />
    </>
  )
}

// ─── Main map component ───────────────────────────────────────────────────────
export function LiveMap({
  pickup,
  dropoff,
  stops,
  tripType,
  roundTripMode,
  shuttleVehicles = 1,
  shuttleHud,
  multiDayStore,
  userLocation,
  clientPhysicalLocation,
  connectedArea,
  onUserLocationDetected,
  onClientPhysicalLocationChange,
  onPickupMoved,
  onDropoffMoved,
  onStopMoved,
  onRestoreRoute,
  pinsLocked,
  isStaticPreview = false,
  countryCode,
  distanceUnit = 'km',
  isVehicleDetailsOpen,
  showRouteCard,
}: {
  pickup?: any
  dropoff?: any
  stops?: StopLocation[]
  tripType?: string
  roundTripMode?: string
  shuttleVehicles?: number
  shuttleHud?: ShuttleHudData | null
  multiDayStore?: any[]
  userLocation?: { lat: number; lon: number } | null
  clientPhysicalLocation?: { lat: number; lon: number; displayLabel?: string; buildingName?: string } | null
  connectedArea?: { city?: string; country?: string; countryCode?: string; lat: number; lon: number } | null
  onUserLocationDetected?: (loc: { lat: number; lon: number }) => void
  onClientPhysicalLocationChange?: (loc: { lat: number; lon: number; displayLabel?: string; buildingName?: string }) => void
  onPickupMoved?: (loc: PinLocation) => void
  onDropoffMoved?: (loc: PinLocation) => void
  isVehicleDetailsOpen?: boolean
  onStopMoved?: (id: string, loc: PinLocation) => void
  onRestoreRoute?: (pickup: PinLocation, dropoff: PinLocation, stops: StopLocation[]) => void
  pinsLocked?: boolean
  isStaticPreview?: boolean
  countryCode?: string
  distanceUnit?: string
  showRouteCard?: boolean
}) {
  const [fallbackArea, setFallbackArea] = React.useState<{ city?: string; country?: string; countryCode?: string; lat: number; lon: number }>(() => {
    const ccHub = countryCode ? COUNTRY_FALLBACK_CENTERS[countryCode.toUpperCase()] : undefined
    const tz = GisClient.getInitialTimezoneContext()
    return ccHub
      ? { city: tz.countryCode === countryCode?.toUpperCase() ? tz.city : undefined, countryCode: countryCode?.toUpperCase(), lat: ccHub.lat, lon: ccHub.lon }
      : { city: tz.city, country: tz.country, countryCode: tz.countryCode, lat: tz.lat, lon: tz.lon }
  })
  const [localUserLocation, setLocalUserLocation] = React.useState<{ lat: number; lon: number } | null>(null)
  const [isLocating, setIsLocating] = React.useState(false)
  const [locateTrigger, setLocateTrigger] = React.useState(0)
  const [routeBounds, setRouteBounds] = React.useState<L.LatLngBounds | null>(null)
  const mapInstanceRef = React.useRef<L.Map | null>(null)

  // Self-sufficient connected-area detection if parent didn't pass connectedArea
  React.useEffect(() => {
    if (connectedArea && Number.isFinite(Number(connectedArea.lat)) && Number.isFinite(Number(connectedArea.lon))) {
      return
    }
    let mounted = true
    GisClient.detectEdgeContext()
      .then((ctx) => {
        if (!mounted || !ctx) return
        setFallbackArea({
          city: ctx.city,
          country: ctx.country,
          countryCode: ctx.countryCode,
          lat: ctx.lat,
          lon: ctx.lon,
        })
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [connectedArea])

  const rawUserLocation = userLocation || localUserLocation
  const [snappedUserPoint, setSnappedUserPoint] = React.useState<{
    lat: number
    lon: number
    address?: string
    name?: string
    countryCode?: string
  } | null>(null)
  const effectiveConnectedArea =
    connectedArea && Number.isFinite(Number(connectedArea.lat)) && Number.isFinite(Number(connectedArea.lon))
      ? connectedArea
      : fallbackArea

  // Guarantee effectiveUserLocation is ALWAYS projected onto a drivable motor-vehicle street (0ms from cache if already snapped)
  React.useEffect(() => {
    if (!rawUserLocation || !Number.isFinite(Number(rawUserLocation.lat)) || !Number.isFinite(Number(rawUserLocation.lon))) {
      setSnappedUserPoint(null)
      return
    }
    let active = true
    GisClient.snapToDrivableRoad(Number(rawUserLocation.lat), Number(rawUserLocation.lon), effectiveConnectedArea)
      .then((snapped) => {
        if (!active) return
        setSnappedUserPoint({
          lat: snapped.lat,
          lon: snapped.lon,
          address: snapped.address,
          name: snapped.name,
          countryCode: snapped.countryCode,
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [rawUserLocation?.lat, rawUserLocation?.lon, effectiveConnectedArea?.city, effectiveConnectedArea?.countryCode])

  const effectiveUserLocation = snappedUserPoint ? { lat: snappedUserPoint.lat, lon: snappedUserPoint.lon } : null

  const isValidCoord = (c: any) => {
    if (!c) return false
    const lat = typeof c.lat === "string" ? parseFloat(c.lat) : Number(c.lat)
    const lonRaw = c.lon !== undefined ? c.lon : c.lng
    const lon = typeof lonRaw === "string" ? parseFloat(lonRaw) : Number(lonRaw)
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 85.0511 &&
      Math.abs(lon) <= 180 &&
      !(lat === 0 && lon === 0)
    )
  }

  const defaultCenter: [number, number] = isValidCoord(pickup?.coordinate)
    ? [Number(pickup.coordinate.lat), Number(pickup.coordinate.lon ?? pickup.coordinate.lng)]
    : isValidCoord(dropoff?.coordinate)
      ? [Number(dropoff.coordinate.lat), Number(dropoff.coordinate.lon ?? dropoff.coordinate.lng)]
      : isValidCoord(effectiveUserLocation)
        ? [Number(effectiveUserLocation!.lat), Number(effectiveUserLocation!.lon)]
        : [Number(effectiveConnectedArea.lat) || 25.2048, Number(effectiveConnectedArea.lon) || 55.2708]

  const initialZoom = isValidCoord(pickup?.coordinate) || isValidCoord(dropoff?.coordinate)
    ? 13.5
    : isValidCoord(effectiveUserLocation)
      ? 13.5
      : 12

  const formatDistance = (distanceMeters: number) => {
    if (distanceUnit === 'mi') {
      return `${(distanceMeters * 0.000621371).toFixed(1)} mi`;
    }
    return `${(distanceMeters / 1000).toFixed(1)} km`;
  }

  // Collapse state for route card & shuttle dispatch (expanded by default)
  const [isRouteCardCollapsed, setIsRouteCardCollapsed] = React.useState(false)
  const [isShuttleDispatchOpen, setIsShuttleDispatchOpen] = React.useState(true)

  React.useEffect(() => {
    if (tripType === "shuttle") {
      setIsRouteCardCollapsed(false)
      setIsShuttleDispatchOpen(true)
    }
  }, [tripType])

  // In read-only mode (pinsLocked) or when showRouteCard is explicitly false,
  // we do not render this floating card because trip stats are already displayed
  // in dedicated schedule cards and bottom map pills, preventing redundant clutter.
  const shouldRenderRouteCard = showRouteCard !== undefined ? showRouteCard : !pinsLocked

  // Route history UI state
  const [histLen, setHistLen] = React.useState(0)
  const reinstateRef = React.useRef<{ prev: () => void; initial: () => void }>({
    prev: () => { },
    initial: () => { },
  })

  // Live route metrics from RoutingMachine
  const [liveRouteDuration, setLiveRouteDuration] = React.useState<number | null>(null)
  const [liveRouteDistance, setLiveRouteDistance] = React.useState<number | null>(null)
  const [liveOneWayDuration, setLiveOneWayDuration] = React.useState<number | null>(null)
  const [liveOneWayDistance, setLiveOneWayDistance] = React.useState<number | null>(null)
  const [savedRoutes, setSavedRoutes] = React.useState<SavedRoute[]>([])
  const [showSaved, setShowSaved] = React.useState(false)
  const [mapLayer, setMapLayer] = React.useState<keyof typeof MAP_LAYERS>("gray")
  const [showLayerMenu, setShowLayerMenu] = React.useState(false)
  const [savedPreferenceNotice, setSavedPreferenceNotice] = React.useState(false)

  // Load preferred map layer from localStorage on mount
  React.useEffect(() => {
    try {
      const savedLayer = localStorage.getItem("transhola_preferred_map_layer") as keyof typeof MAP_LAYERS | null
      if (savedLayer && MAP_LAYERS[savedLayer]) {
        setMapLayer(savedLayer)
      }
    } catch {}
  }, [])

  const handleSelectLayer = (key: keyof typeof MAP_LAYERS) => {
    setMapLayer(key)
    try {
      localStorage.setItem("transhola_preferred_map_layer", key)
      setSavedPreferenceNotice(true)
      setTimeout(() => setSavedPreferenceNotice(false), 2200)
    } catch {}
  }

  // AI Smart Score: 0–100. Uses time/km efficiency relative to a naive average speed baseline.
  const computeSmartScore = (durationSec: number, distanceM: number): number => {
    if (!durationSec || !distanceM) return 0
    // Baseline: average urban speed 30 km/h = 8.33 m/s, add 20% overhead
    const baselineSec = (distanceM / 8.33) * 1.2
    // Efficiency ratio: how much better than baseline (capped at 1.5x for 100)
    const ratio = Math.min(baselineSec / durationSec, 1.5)
    // Map 0.5–1.5 ratio to 0–100 score
    const score = Math.round(((ratio - 0.5) / 1.0) * 100)
    return Math.max(0, Math.min(100, score))
  }

  const smartScore = liveRouteDuration && liveRouteDistance
    ? computeSmartScore(liveRouteDuration, liveRouteDistance)
    : null

  const handleRouteFound = React.useCallback((durationSec: number, distanceM: number, oneWayDur?: number, oneWayDist?: number) => {
    setLiveRouteDuration(durationSec)
    setLiveRouteDistance(distanceM)
    setLiveOneWayDuration(oneWayDur || null)
    setLiveOneWayDistance(oneWayDist || null)
  }, [])

  const autoSaveRoute = React.useCallback(() => {
    if (!liveRouteDuration || !liveRouteDistance || !pickup?.coordinate || !dropoff?.coordinate) return

    // Determine uniqueness by combined distance + duration hash
    const hash = `${Math.round(liveRouteDistance)}|${Math.round(liveRouteDuration)}`

    setSavedRoutes(prev => {
      // Don't save if we already have this exact route profile
      if (prev.some(r => `${Math.round(r.distanceM)}|${Math.round(r.durationSec)}` === hash)) {
        return prev
      }

      const score = computeSmartScore(liveRouteDuration, liveRouteDistance)
      const r: SavedRoute = {
        id: Date.now().toString(),
        label: `Route ${prev.length + 1}`,
        savedAt: new Date().toISOString(),
        durationSec: liveRouteDuration,
        distanceM: liveRouteDistance,
        smartScore: score,
        pickup,
        dropoff,
        stops: stops || [],
      }
      return [r, ...prev].sort((a, b) => b.smartScore - a.smartScore)
    })
  }, [liveRouteDuration, liveRouteDistance, pickup, dropoff, stops])

  const formatDur = (s: number) => {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  }

  const handleHistoryChange = React.useCallback((len: number, prev: () => void, initial: () => void) => {
    setHistLen(len)
    reinstateRef.current = { prev, initial }
  }, [])
  const activeStops = stops?.filter(s => s.loc?.coordinate && isValidCoord(s.loc.coordinate)) ?? []
  const hasAnyPin = isValidCoord(pickup?.coordinate) || isValidCoord(dropoff?.coordinate) || activeStops.length > 0
  const isSameStartAndEnd =
    isValidCoord(pickup?.coordinate) &&
    isValidCoord(dropoff?.coordinate) &&
    (haversineSpanKm(
      [Number(pickup.coordinate.lat), Number(pickup.coordinate.lon ?? pickup.coordinate.lng)],
      [Number(dropoff.coordinate.lat), Number(dropoff.coordinate.lon ?? dropoff.coordinate.lng)]
    ) < 0.12 ||
      (String(pickup?.address || "").trim().length > 3 &&
        String(pickup?.address || "").trim().toLowerCase() === String(dropoff?.address || "").trim().toLowerCase()))
  const routePlan = React.useMemo(
    () =>
      collectSequentialWaypoints({
        pickup,
        dropoff,
        stops,
        tripType,
        roundTripMode,
        multiDayStore,
      }),
    [pickup, dropoff, stops, tripType, roundTripMode, multiDayStore]
  )
  const isLoopReturnToStart =
    !isSameStartAndEnd &&
    isValidCoord(pickup?.coordinate) &&
    routePlan.hasReturnLoop
  const hasRoute = routePlan.waypoints.length >= 2
  const isRouteCardVisible = Boolean(!isStaticPreview && shouldRenderRouteCard && hasRoute && liveRouteDuration && liveRouteDistance)

  const [localPhysicalLocation, setLocalPhysicalLocation] = React.useState<{
    lat: number
    lon: number
    displayLabel?: string
    buildingName?: string
  } | null>(null)
  const [manualClientDropPos, setManualClientDropPos] = React.useState<{
    lat: number
    lon: number
    displayLabel?: string
  } | null>(null)
  const [activeCurbMesh, setActiveCurbMesh] = React.useState<CurbMeshResponse | null>(null)
  const [liveDragCurbState, setLiveDragCurbState] = React.useState<{
    cursorLat: number
    cursorLon: number
    clientLabel: string
    curbLat: number
    curbLon: number
    streetName: string
    walkMeters: number
    walkSec: number
  } | null>(null)
  const lastDragSavedCoordRef = React.useRef<string>("")

  // NEVER trust raw coordinates until verified on solid land by CurbMesh
  const effectivePhysicalClientPos = React.useMemo(() => {
    const raw = localPhysicalLocation || clientPhysicalLocation || null
    if (!raw) return null
    if (activeCurbMesh?.clientPosition?.isOnSolidLand && !manualClientDropPos) {
      // If activeCurbMesh was loaded around this region, prefer its land-verified building anchor
      if (haversineSpanKm([raw.lat, raw.lon], [activeCurbMesh.clientPosition.lat, activeCurbMesh.clientPosition.lon]) <= 0.35) {
        return {
          lat: activeCurbMesh.clientPosition.lat,
          lon: activeCurbMesh.clientPosition.lon,
          displayLabel: activeCurbMesh.clientPosition.displayLabel || raw.displayLabel || "You",
        }
      }
    }
    return raw
  }, [localPhysicalLocation, clientPhysicalLocation, activeCurbMesh, manualClientDropPos])

  // Clear manual off-road client drop pin if user selected a completely new pickup from the search input
  React.useEffect(() => {
    if (!pickup?.coordinate) {
      setManualClientDropPos(null)
      return
    }
    const key = `${Number(pickup.coordinate.lat).toFixed(5)},${Number(pickup.coordinate.lon ?? pickup.coordinate.lng).toFixed(5)}`
    if (lastDragSavedCoordRef.current && lastDragSavedCoordRef.current !== key) {
      setManualClientDropPos(null)
    }
  }, [pickup?.coordinate?.lat, pickup?.coordinate?.lon])

  // Initial-stage draggable Start Pin fallback (when pickup hasn't been set yet — guaranteed drivable street curb)
  const initialStageStartPin = React.useMemo<PinLocation | null>(() => {
    if (isValidCoord(pickup?.coordinate)) return null
    if (snappedUserPoint && isValidCoord(snappedUserPoint)) {
      return {
        address:
          snappedUserPoint.address ||
          (effectiveConnectedArea?.city ? `Current Location, ${effectiveConnectedArea.city}` : "Current Location"),
        name: snappedUserPoint.name || "Current Location",
        coordinate: { lat: Number(snappedUserPoint.lat), lon: Number(snappedUserPoint.lon) },
        countryCode: snappedUserPoint.countryCode || effectiveConnectedArea?.countryCode,
      }
    }
    if (isValidCoord(effectiveConnectedArea)) {
      const label = effectiveConnectedArea.city
        ? `${effectiveConnectedArea.city}${effectiveConnectedArea.countryCode ? `, ${effectiveConnectedArea.countryCode}` : ""}`
        : "Start Location"
      return {
        address: label,
        name: effectiveConnectedArea.city || "Start Location",
        coordinate: { lat: Number(effectiveConnectedArea.lat), lon: Number(effectiveConnectedArea.lon) },
        countryCode: effectiveConnectedArea.countryCode,
      }
    }
    return null
  }, [pickup, snappedUserPoint, effectiveConnectedArea])

  // Active Vehicle Pickup Coordinate (either explicit pickup or initial-stage drivable start pin)
  const activeVehiclePickupPin = isValidCoord(pickup?.coordinate) ? pickup : initialStageStartPin

  // Pre-warm CurbMesh vector tile around the active pickup or client position for 0ms 60 FPS curb indicators
  React.useEffect(() => {
    const refCoord = manualClientDropPos
      ? manualClientDropPos
      : effectivePhysicalClientPos && activeVehiclePickupPin?.coordinate &&
          haversineSpanKm(
            [effectivePhysicalClientPos.lat, effectivePhysicalClientPos.lon],
            [Number(activeVehiclePickupPin.coordinate.lat), Number(activeVehiclePickupPin.coordinate.lon ?? activeVehiclePickupPin.coordinate.lng)]
          ) <= 0.9
        ? effectivePhysicalClientPos
        : activeVehiclePickupPin?.coordinate
          ? { lat: Number(activeVehiclePickupPin.coordinate.lat), lon: Number(activeVehiclePickupPin.coordinate.lon ?? activeVehiclePickupPin.coordinate.lng) }
          : null

    if (!refCoord || !isValidCoord(refCoord)) return
    let active = true
    GisClient.fetchCurbMesh(refCoord.lat, refCoord.lon)
      .then((mesh) => {
        if (active && mesh) setActiveCurbMesh(mesh)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [
    activeVehiclePickupPin?.coordinate?.lat,
    activeVehiclePickupPin?.coordinate?.lon,
    manualClientDropPos?.lat,
    manualClientDropPos?.lon,
    effectivePhysicalClientPos?.lat,
    effectivePhysicalClientPos?.lon,
  ])

  // 60 FPS Zero-Latency Drag Handler (projects dragged cursor onto solid-land buildings & curbs in < 40 µs — NEVER in water!)
  const handleStartPinDragMove = React.useCallback((lat: number, lon: number) => {
    const syncProj = GisClient.projectOntoCurbMeshSync(lat, lon, 35)
    if (syncProj && syncProj.primaryPickup && syncProj.clientPosition) {
      const bldg = syncProj.clientPosition.buildingName
      setLiveDragCurbState({
        cursorLat: syncProj.clientPosition.lat,
        cursorLon: syncProj.clientPosition.lon,
        clientLabel: bldg ? `Client · ${bldg}` : "Client",
        curbLat: syncProj.primaryPickup.lat,
        curbLon: syncProj.primaryPickup.lon,
        streetName: syncProj.primaryPickup.streetName,
        walkMeters: syncProj.primaryPickup.walkDistanceMeters,
        walkSec: syncProj.primaryPickup.walkDurationSec,
      })
    }
    // Pre-fetch neighboring CurbMesh tile in background if user pans outside cached 550m cell
    GisClient.fetchCurbMesh(lat, lon, 35)
      .then((m) => {
        if (m) setActiveCurbMesh(m)
      })
      .catch(() => {})
  }, [])

  const handleStartPinDragFinish = React.useCallback((rawDropLat: number, rawDropLon: number, snappedLoc: PinLocation) => {
    setLiveDragCurbState(null)
    const sLat = Number(snappedLoc.coordinate.lat)
    const sLon = Number(snappedLoc.coordinate.lon)
    lastDragSavedCoordRef.current = `${sLat.toFixed(5)},${sLon.toFixed(5)}`

    // Verify drop position on solid land via CurbMesh (if dropped in water/canal, snap Client to building/curb — NEVER water!)
    const proj = GisClient.projectOntoCurbMeshSync(rawDropLat, rawDropLon, 35)
    if (proj && proj.clientPosition) {
      const cLat = proj.clientPosition.lat
      const cLon = proj.clientPosition.lon
      const distMeters = haversineSpanKm([cLat, cLon], [sLat, sLon]) * 1000
      if (distMeters >= 8 && distMeters <= 150) {
        setManualClientDropPos({
          lat: cLat,
          lon: cLon,
          displayLabel: proj.clientPosition.buildingName ? `Client · ${proj.clientPosition.buildingName}` : "Client",
        })
      } else {
        setManualClientDropPos(null)
      }
      return
    }
    setManualClientDropPos(null)
  }, [])

  // Compute Unified Land-Verified Client Pin <-> Vehicle Pickup Curb Relationship
  const clientCurbIndicator = React.useMemo(() => {
    if (liveDragCurbState) {
      const showWalk = liveDragCurbState.walkMeters >= 8 && liveDragCurbState.walkMeters <= 150
      return {
        isDragging: true,
        clientCoord: [liveDragCurbState.cursorLat, liveDragCurbState.cursorLon] as [number, number],
        clientLabel: liveDragCurbState.clientLabel,
        curbCoord: [liveDragCurbState.curbLat, liveDragCurbState.curbLon] as [number, number],
        streetName: liveDragCurbState.streetName,
        walkMeters: liveDragCurbState.walkMeters,
        walkSec: liveDragCurbState.walkSec,
        showWalkingTether: showWalk,
      }
    }

    if (!activeVehiclePickupPin?.coordinate || !isValidCoord(activeVehiclePickupPin.coordinate)) return null
    const curbLat = Number(activeVehiclePickupPin.coordinate.lat)
    const curbLon = Number(activeVehiclePickupPin.coordinate.lon ?? activeVehiclePickupPin.coordinate.lng)
    const streetHeadline =
      activeVehiclePickupPin.name ||
      activeCurbMesh?.primaryPickup?.streetName ||
      String(activeVehiclePickupPin.address || "").split(",")[0] ||
      "Vehicle Pickup Curb"

    if (manualClientDropPos && isValidCoord(manualClientDropPos)) {
      const dM = Math.round(haversineSpanKm([manualClientDropPos.lat, manualClientDropPos.lon], [curbLat, curbLon]) * 1000)
      return {
        isDragging: false,
        clientCoord: [manualClientDropPos.lat, manualClientDropPos.lon] as [number, number],
        clientLabel: manualClientDropPos.displayLabel || "Client",
        curbCoord: [curbLat, curbLon] as [number, number],
        streetName: streetHeadline,
        walkMeters: dM,
        walkSec: Math.max(15, Math.round(dM / 1.32)),
        showWalkingTether: dM >= 8 && dM <= 150,
      }
    }

    if (effectivePhysicalClientPos && isValidCoord(effectivePhysicalClientPos)) {
      const dM = Math.round(haversineSpanKm([effectivePhysicalClientPos.lat, effectivePhysicalClientPos.lon], [curbLat, curbLon]) * 1000)
      return {
        isDragging: false,
        clientCoord: [effectivePhysicalClientPos.lat, effectivePhysicalClientPos.lon] as [number, number],
        clientLabel: effectivePhysicalClientPos.displayLabel || "You",
        curbCoord: [curbLat, curbLon] as [number, number],
        streetName: streetHeadline,
        walkMeters: dM,
        walkSec: dM >= 8 ? Math.max(15, Math.round(dM / 1.32)) : 0,
        showWalkingTether: dM >= 8 && dM <= 150,
      }
    }

    return {
      isDragging: false,
      clientCoord: null,
      clientLabel: "You",
      curbCoord: [curbLat, curbLon] as [number, number],
      streetName: streetHeadline,
      walkMeters: 0,
      walkSec: 0,
      showWalkingTether: false,
    }
  }, [liveDragCurbState, activeVehiclePickupPin, activeCurbMesh, manualClientDropPos, effectivePhysicalClientPos])

  // Alternative Smart Recommended Boarding Curbs (Yandex Go / Yango Clickable Curb Beacons)
  const alternativeRecommendedCurbs = React.useMemo<RecommendedPickupSpot[]>(() => {
    if (!activeCurbMesh?.recommendedSpots || !activeVehiclePickupPin?.coordinate) return []
    const cLat = Number(activeVehiclePickupPin.coordinate.lat)
    const cLon = Number(activeVehiclePickupPin.coordinate.lon ?? activeVehiclePickupPin.coordinate.lng)
    return activeCurbMesh.recommendedSpots
      .filter((sp) => haversineSpanKm([sp.lat, sp.lon], [cLat, cLon]) * 1000 >= 28)
      .slice(0, 3)
  }, [activeCurbMesh, activeVehiclePickupPin])

  const handleLocateClick = React.useCallback(() => {
    if (typeof window === "undefined") return
    if (navigator.geolocation) {
      setIsLocating(true)
      GisClient.locateClientAndPickupCurb(true, effectiveConnectedArea)
        .then((res) => {
          setIsLocating(false)
          if (!res) {
            if (mapInstanceRef.current && !hasAnyPin) {
              if (isValidCoord(effectiveUserLocation)) {
                mapInstanceRef.current.flyTo([Number(effectiveUserLocation!.lat), Number(effectiveUserLocation!.lon)], 13.5, { duration: 0.9 })
              } else if (isValidCoord(effectiveConnectedArea)) {
                mapInstanceRef.current.flyTo([Number(effectiveConnectedArea.lat), Number(effectiveConnectedArea.lon)], 12, { duration: 0.9 })
              }
            } else {
              setLocateTrigger((n) => n + 1)
            }
            return
          }
          setManualClientDropPos(null)
          if (res.mesh) setActiveCurbMesh(res.mesh)
          const cPos = {
            lat: res.clientPosition.lat,
            lon: res.clientPosition.lon,
            displayLabel: res.clientPosition.displayLabel,
            buildingName: res.clientPosition.buildingName,
          }
          setLocalPhysicalLocation(cPos)
          onClientPhysicalLocationChange?.(cPos)
          const coords = { lat: res.pickupCurb.lat, lon: res.pickupCurb.lon }
          setLocalUserLocation(coords)
          onUserLocationDetected?.(coords)
          if (mapInstanceRef.current && !hasAnyPin) {
            mapInstanceRef.current.flyTo([coords.lat, coords.lon], 15.5, { duration: 0.95 })
          } else {
            setLocateTrigger((n) => n + 1)
          }
        })
        .catch(() => {
          setIsLocating(false)
          setLocateTrigger((n) => n + 1)
        })
    } else {
      setLocateTrigger((n) => n + 1)
    }
  }, [effectiveUserLocation, effectiveConnectedArea, hasAnyPin, onUserLocationDetected, onClientPhysicalLocationChange])

  // Proactive zero-latency viewport tile pre-warmer: warms 5x5 Go RAM tiles + browser HTTP cache immediately
  React.useEffect(() => {
    if (typeof window === "undefined") return
    const [lat, lon] = defaultCenter
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    const z = Math.max(5, Math.min(18, Math.round(initialZoom)))
    const styleKey = mapLayer === "dark" ? "dark" : mapLayer === "street" ? "street" : mapLayer === "satellite" ? "satellite" : "light"

    // 1. Trigger Go gis-engine async 5x5 + z+1 hot RAM pre-warm
    fetch(`/api/gis/tiles/warm-viewport?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&z=${z}&style=${styleKey}`, {
      method: "GET",
      keepalive: true,
    }).catch(() => {})

    // 2. Preload center + 4 cardinal tiles directly into browser image cache
    const n = 1 << z
    const cx = Math.floor(((lon + 180) / 360) * n)
    const latRad = (lat * Math.PI) / 180
    const cy = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n)
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tx = ((cx + dx) % n + n) % n
      const ty = cy + dy
      if (ty >= 0 && ty < n) {
        const img = new window.Image()
        img.decoding = "async"
        img.src = `/api/gis/tiles/${styleKey}/${z}/${tx}/${ty}.png`
      }
    }
  }, [defaultCenter[0], defaultCenter[1], initialZoom, mapLayer])

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <style jsx global>{`
        .animated-polyline {
            stroke-dasharray: 20, 20;
            animation: dashAnimation 1s linear infinite;
        }
        @keyframes dashAnimation {
            from { stroke-dashoffset: 40; }
            to { stroke-dashoffset: 0; }
        }
        .transhola-route-flow {
            stroke-dasharray: 10, 18;
            animation: transholaRouteFlowAnim 1.15s linear infinite;
        }
        @keyframes transholaRouteFlowAnim {
            from { stroke-dashoffset: 28; }
            to { stroke-dashoffset: 0; }
        }
        .snake-oneway {
            stroke-dasharray: var(--path-length);
            stroke-dashoffset: var(--path-length);
            animation: snakeOnewayAnim 3s cubic-bezier(0.4, 0, 0.2, 1) infinite;
            stroke-linecap: round;
        }
        @keyframes snakeOnewayAnim {
            0% { stroke-dashoffset: var(--path-length); opacity: 1; }
            80% { stroke-dashoffset: 0; opacity: 1; }
            90% { stroke-dashoffset: 0; opacity: 0; }
            100% { stroke-dashoffset: 0; opacity: 0; }
        }
        .snake-forward {
            stroke-dasharray: var(--path-length);
            stroke-dashoffset: var(--path-length);
            animation: snakeForwardAnim 4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
            stroke-linecap: round;
        }
        .snake-return {
            stroke-dasharray: var(--path-length);
            stroke-dashoffset: var(--path-length);
            animation: snakeReturnAnim 4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
            stroke-linecap: round;
        }
        @keyframes snakeForwardAnim {
            0% { stroke-dashoffset: var(--path-length); opacity: 1; }
            45% { stroke-dashoffset: 0; opacity: 1; }
            50% { stroke-dashoffset: 0; opacity: 0; }
            100% { stroke-dashoffset: 0; opacity: 0; }
        }
        @keyframes snakeReturnAnim {
            0% { stroke-dashoffset: var(--path-length); opacity: 0; }
            50% { stroke-dashoffset: var(--path-length); opacity: 1; }
            95% { stroke-dashoffset: 0; opacity: 1; }
            100% { stroke-dashoffset: 0; opacity: 0; }
        }
        .map-tiles-clean-gray {
            filter: grayscale(100%) contrast(92%) brightness(104%) !important;
            -webkit-filter: grayscale(100%) contrast(92%) brightness(104%) !important;
        }
        @keyframes connectedAreaPulse {
            0% { transform: scale(0.85); opacity: 0.65; }
            70% { transform: scale(2.35); opacity: 0; }
            100% { transform: scale(2.35); opacity: 0; }
        }
        .transhola-marker-root {
            background: transparent !important;
            border: none !important;
        }
        .transhola-pin-shell {
            transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.18s ease;
            cursor: pointer;
        }
        .leaflet-marker-draggable .transhola-pin-shell {
            cursor: grab;
        }
        .leaflet-marker-draggable:active .transhola-pin-shell {
            cursor: grabbing;
        }
        .transhola-pin-wrap:hover .transhola-pin-shell {
            transform: translateY(-2.5px) scale(1.06);
        }
        .transhola-client-beacon:hover .transhola-client-dot,
        .transhola-curb-dot-wrap:hover .transhola-curb-dot {
            transform: scale(1.22);
        }
        .leaflet-tooltip.transhola-card-tooltip {
            background: rgba(15, 23, 42, 0.96) !important;
            backdrop-filter: blur(12px) !important;
            -webkit-backdrop-filter: blur(12px) !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            border-radius: 13px !important;
            padding: 7px 11px !important;
            color: #f8fafc !important;
            box-shadow: 0 12px 28px rgba(15, 23, 42, 0.32), 0 2px 6px rgba(15, 23, 42, 0.18) !important;
            pointer-events: none !important;
        }
        .leaflet-tooltip.transhola-card-tooltip::before {
            border-top-color: rgba(15, 23, 42, 0.96) !important;
        }
        .leaflet-popup.transhola-card-popup .leaflet-popup-content-wrapper {
            background: rgba(15, 23, 42, 0.97) !important;
            backdrop-filter: blur(14px) !important;
            -webkit-backdrop-filter: blur(14px) !important;
            border: 1px solid rgba(255, 255, 255, 0.16) !important;
            border-radius: 15px !important;
            padding: 0 !important;
            color: #f8fafc !important;
            box-shadow: 0 16px 36px rgba(15, 23, 42, 0.38), 0 4px 10px rgba(15, 23, 42, 0.22) !important;
        }
        .leaflet-popup.transhola-card-popup .leaflet-popup-content {
            margin: 10px 13px !important;
            line-height: 1.35 !important;
        }
        .leaflet-popup.transhola-card-popup .leaflet-popup-tip {
            background: rgba(15, 23, 42, 0.97) !important;
        }
      `}</style>
      <MapContainer
        center={defaultCenter}
        zoom={initialZoom}
        minZoom={5}
        maxZoom={22}
        zoomSnap={0.5}
        zoomDelta={1}
        wheelPxPerZoomLevel={90}
        preferCanvas={true}
        fadeAnimation={false}
        worldCopyJump={false}
        maxBounds={WORLD_MERCATOR_BOUNDS}
        maxBoundsViscosity={1.0}
        style={{
          width: "100%",
          height: "100%",
          background: mapLayer === "dark" || mapLayer === "satellite" ? "#0e1628" : "#edf0f5",
        }}
        zoomControl={false}
      >
        {!isStaticPreview && <ZoomControl position="bottomright" />}
        <TileLayer
          key={mapLayer}
          attribution={MAP_LAYERS[mapLayer]?.getAttribution() || "&copy; TransHola GIS &bull; OpenStreetMap"}
          url={MAP_LAYERS[mapLayer]?.getUrl() || MAP_LAYERS.gray.getUrl()}
          maxZoom={MAP_LAYERS[mapLayer]?.maxZoom || 22}
          keepBuffer={8}
          updateWhenIdle={false}
          updateWhenZooming={false}
          updateInterval={64}
          noWrap={true}
          bounds={WORLD_MERCATOR_BOUNDS}
          className={MAP_LAYERS[mapLayer]?.getClassName() || undefined}
        />

        {/* Smart contextual zoom & bounds controller */}
        <MapController
          pickup={pickup}
          dropoff={dropoff}
          stops={stops}
          multiDayStore={multiDayStore}
          tripType={tripType}
          userLocation={effectiveUserLocation}
          connectedArea={effectiveConnectedArea}
          countryCode={countryCode}
          routeBounds={routeBounds}
          hasRouteCard={isRouteCardVisible && !isRouteCardCollapsed}
          locateTrigger={locateTrigger}
          isVehicleDetailsOpen={isVehicleDetailsOpen}
          pinsLocked={pinsLocked}
          onMapInstanceReady={(m) => {
            mapInstanceRef.current = m
          }}
        />

        {/* ── LAND-VERIFIED CLIENT BEACON ("● You") — Clean at Rest, Hover/Click Reveals Building & Walk Info ── */}
        {clientCurbIndicator?.clientCoord && ((clientCurbIndicator.walkMeters >= 8 && clientCurbIndicator.walkMeters <= 150) || clientCurbIndicator.isDragging) && (
          <Marker
            position={clientCurbIndicator.clientCoord}
            icon={makeClientPositionIcon()}
            zIndexOffset={650}
          >
            <Tooltip direction="top" opacity={1} className="transhola-card-tooltip">
              <ModernPinCardContent
                roleTag="Your Location"
                accentColor="#38bdf8"
                badgeText={clientCurbIndicator.walkMeters >= 8 ? `🚶 ${formatWalkHuman(clientCurbIndicator.walkMeters, clientCurbIndicator.walkSec)}` : undefined}
                headline={clientCurbIndicator.clientLabel.replace(/^You\s*·\s*/i, "") || "Connected Position"}
                compact={true}
              />
            </Tooltip>
            <Popup className="transhola-card-popup" closeButton={false}>
              <ModernPinCardContent
                roleTag="Your Location"
                accentColor="#38bdf8"
                badgeText={clientCurbIndicator.walkMeters >= 8 ? `🚶 ${formatWalkHuman(clientCurbIndicator.walkMeters, clientCurbIndicator.walkSec)} to Curb` : "✓ Curbside"}
                headline={clientCurbIndicator.clientLabel}
                hintText="Verified solid-land position · Vehicle boards at curb marker"
                compact={false}
              />
            </Popup>
          </Marker>
        )}

        {/* Sleek Minimal Dotted Pedestrian Tether (Client Position  • • •  Vehicle Pickup Curb) */}
        {clientCurbIndicator?.showWalkingTether && clientCurbIndicator.clientCoord && (
          <>
            <Polyline
              positions={[clientCurbIndicator.clientCoord, clientCurbIndicator.curbCoord]}
              pathOptions={{
                color: "#ffffff",
                weight: 4.5,
                opacity: 0.85,
                lineCap: "round",
              }}
            />
            <Polyline
              positions={[clientCurbIndicator.clientCoord, clientCurbIndicator.curbCoord]}
              pathOptions={{
                color: "#0284c7",
                weight: 2.5,
                opacity: 0.92,
                dashArray: "3, 7",
                lineCap: "round",
                className: "animated-polyline",
              }}
            />
          </>
        )}

        {/* 60 FPS Live Gliding Vehicle Pickup Curb Preview ONLY while user is actively dragging pin */}
        {clientCurbIndicator?.isDragging && (
          <>
            <Marker
              position={clientCurbIndicator.curbCoord}
              icon={makePin("start")}
              interactive={false}
              zIndexOffset={850}
            />
            <Marker
              position={clientCurbIndicator.curbCoord}
              icon={makeVehiclePickupBannerIcon(
                clientCurbIndicator.streetName,
                clientCurbIndicator.walkMeters,
                clientCurbIndicator.walkSec,
                true
              )}
              interactive={false}
              zIndexOffset={960}
            />
          </>
        )}

        {/* Smart Recommended Boarding Curb Dots (Hover/Click Only Card) */}
        {!isStaticPreview &&
          !clientCurbIndicator?.isDragging &&
          alternativeRecommendedCurbs.map((spot) => (
            <Marker
              key={spot.id}
              position={[spot.lat, spot.lon]}
              icon={makeRecommendedCurbDotIcon()}
              zIndexOffset={600}
              eventHandlers={{
                click: () => {
                  if (pinsLocked) return
                  const nextLoc: PinLocation = {
                    address: spot.address,
                    name: spot.streetName,
                    coordinate: { lat: spot.lat, lon: spot.lon },
                    countryCode: activeCurbMesh?.countryCode || effectiveConnectedArea?.countryCode,
                  }
                  onPickupMoved?.(nextLoc)
                  if (isSameStartAndEnd) {
                    onDropoffMoved?.(nextLoc)
                  }
                },
              }}
            >
              <Tooltip direction="top" opacity={1} className="transhola-card-tooltip">
                <ModernPinCardContent
                  roleTag={spot.badge || "Recommended Curb"}
                  accentColor="#34d399"
                  badgeText={spot.walkDistanceMeters >= 8 ? `🚶 ${formatWalkHuman(spot.walkDistanceMeters, spot.walkDurationSec)}` : "✓ Direct Curb"}
                  headline={spot.streetName}
                  hintText={pinsLocked ? "🔒 Select Passengers & Date first" : "Click to move pickup here"}
                  compact={false}
                />
              </Tooltip>
            </Marker>
          ))}

        {/* Initial Stage Draggable Start Pin (Clean at rest; Hover/Click reveals curb address card) */}
        {!isValidCoord(pickup?.coordinate) && initialStageStartPin && (
          <DraggableMarker
            location={initialStageStartPin}
            type="start"
            roleLabel="Vehicle Pickup"
            headlineOverride={clientCurbIndicator?.streetName}
            walkMeters={clientCurbIndicator?.walkMeters || 0}
            walkSec={clientCurbIndicator?.walkSec || 0}
            locked={pinsLocked}
            onDragMove={handleStartPinDragMove}
            onDragFinish={handleStartPinDragFinish}
            onMoved={(loc) => onPickupMoved?.(loc)}
          />
        )}

        {/* Combined Start & Finish Dual Pin ([▶|⚑] when Start & End share the same location) */}
        {isSameStartAndEnd && isValidCoord(pickup?.coordinate) && (
          <DraggableMarker
            location={pickup}
            type="dual"
            roleLabel="Start & Finish"
            headlineOverride={clientCurbIndicator?.streetName}
            walkMeters={clientCurbIndicator?.walkMeters || 0}
            walkSec={clientCurbIndicator?.walkSec || 0}
            locked={pinsLocked}
            onDragMove={handleStartPinDragMove}
            onDragFinish={handleStartPinDragFinish}
            onMoved={(loc) => {
              onPickupMoved?.(loc)
              onDropoffMoved?.(loc)
            }}
          />
        )}

        {/* Start pin ([▶] for One-Way, or [▶|⚑] Dual Hub when Round Trip / Shuttle loops back to Start!) */}
        {!isSameStartAndEnd && isValidCoord(pickup?.coordinate) && (
          <DraggableMarker
            location={pickup}
            type={isLoopReturnToStart ? "dual" : "start"}
            roleLabel={isLoopReturnToStart ? "Start & Return Hub" : "Vehicle Pickup"}
            headlineOverride={clientCurbIndicator?.streetName}
            walkMeters={clientCurbIndicator?.walkMeters || 0}
            walkSec={clientCurbIndicator?.walkSec || 0}
            locked={pinsLocked}
            onDragMove={handleStartPinDragMove}
            onDragFinish={handleStartPinDragFinish}
            onMoved={(loc) => onPickupMoved?.(loc)}
          />
        )}

        {/* Numbered intermediate stop markers (Clean at rest; Hover/Click reveals stop curb card) */}
        {activeStops.map((stop, idx) => (
          <DraggableStopMarker
            key={stop.id}
            stop={stop}
            index={idx}
            locked={pinsLocked}
            onMoved={(id, loc) => onStopMoved?.(id, loc)}
          />
        ))}

        {/* Final Destination pin ([⚑] Clean at rest; Hover/Click reveals destination curb card) */}
        {!isSameStartAndEnd && isValidCoord(dropoff?.coordinate) && (
          <DraggableMarker
            location={dropoff}
            type="end"
            roleLabel="Destination"
            locked={pinsLocked}
            onMoved={(loc) => onDropoffMoved?.(loc)}
          />
        )}

        {/* Route polyline (multi-waypoint) */}
        {hasRoute && (
          <RoutingMachine
            pickup={pickup}
            dropoff={dropoff}
            stops={stops}
            tripType={tripType}
            roundTripMode={roundTripMode}
            multiDayStore={multiDayStore}
            onHistoryChange={handleHistoryChange}
            onRouteFound={handleRouteFound}
            onRouteBoundsFound={setRouteBounds}
            onAutoSaveTrigger={autoSaveRoute}
          />
        )}

        {/* TileLayer overlay (Esri bounds were locked to 16, replaced entirely by Carto/Google complete tiles) */}
      </MapContainer>

      {/* Floating controls (top-right) */}
      {!isStaticPreview && (
        <div style={{
          position: "absolute", top: 16, right: 16, zIndex: 400,
          display: "flex", flexDirection: "column", gap: 8,
        }}>
          <div style={{ position: "relative" }}>
            <button
              onClick={() => setShowLayerMenu(!showLayerMenu)}
              style={{
                width: "40px", height: "40px", borderRadius: "12px",
                background: "white", border: "1px solid #e2e8f0",
                boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer",
              }}>
              <Layers style={{ width: "18px", height: "18px", color: showLayerMenu ? "#2563eb" : "#64748b" }} />
            </button>

            {showLayerMenu && (
              <div style={{
                position: "absolute", top: 0, right: "48px",
                background: "white", borderRadius: "14px", padding: "10px",
                boxShadow: "0 10px 30px rgba(0,0,0,0.15), 0 2px 8px rgba(0,0,0,0.06)",
                border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: "4px",
                minWidth: "210px", animation: "fadeIn 0.2s ease", zIndex: 1000
              }}>
                <div style={{
                  padding: "4px 8px 8px 8px", borderBottom: "1px solid #f1f5f9",
                  display: "flex", alignItems: "center", justifyContent: "space-between"
                }}>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Map View Preference
                  </span>
                  {savedPreferenceNotice && (
                    <span style={{ fontSize: "10px", color: "#10b981", fontWeight: 700 }}>
                      ✓ Saved!
                    </span>
                  )}
                </div>

                {(Object.keys(MAP_LAYERS) as Array<keyof typeof MAP_LAYERS>).map(key => {
                  const isSelected = mapLayer === key
                  return (
                    <button
                      key={key}
                      onClick={() => handleSelectLayer(key)}
                      style={{
                        padding: "8px 10px", borderRadius: "8px", border: "none",
                        background: isSelected ? "#eff6ff" : "transparent",
                        color: isSelected ? "#2563eb" : "#334155",
                        fontWeight: isSelected ? 700 : 500,
                        fontSize: "12px", textAlign: "left", cursor: "pointer",
                        display: "flex", alignItems: "center", justifyContent: "space-between",
                        transition: "all 0.15s ease"
                      }}>
                      <div>
                        <div>{MAP_LAYERS[key].name}</div>
                        <div style={{ fontSize: "10px", color: isSelected ? "#3b82f6" : "#94a3b8", fontWeight: 400 }}>
                          {MAP_LAYERS[key].description}
                        </div>
                      </div>
                      {isSelected && <Check style={{ width: "16px", height: "16px", color: "#2563eb", flexShrink: 0 }} />}
                    </button>
                  )
                })}

                <div style={{
                  marginTop: "6px", paddingTop: "6px", borderTop: "1px solid #f1f5f9",
                  fontSize: "10px", color: "#64748b", display: "flex", alignItems: "center", gap: "4px", paddingLeft: "4px"
                }}>
                  <Check style={{ width: "12px", height: "12px", color: "#10b981" }} />
                  <span>Preference saved automatically</span>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLocateClick}
            title={hasAnyPin ? "Fit route to view" : "Center on my connected location"}
            style={{
              width: "40px", height: "40px", borderRadius: "12px",
              background: isLocating ? "#eff6ff" : "white",
              border: isLocating ? "1px solid #bfdbfe" : "1px solid #e2e8f0",
              boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}>
            <LocateFixed style={{ width: "18px", height: "18px", color: isLocating || isValidCoord(effectiveUserLocation) ? "#2563eb" : "#64748b" }} />
          </button>
        </div>)}

      {/* ── Smart Route / Shuttle Operations HUD Card (top-left, replaces Best Route in Shuttle mode) ── */}
      {!isStaticPreview && shouldRenderRouteCard && (
        tripType === "shuttle"
          ? Boolean(shuttleHud?.ready || shuttleHud?.loading || (hasRoute && liveRouteDuration && liveRouteDistance))
          : Boolean(hasRoute && liveRouteDuration && liveRouteDistance)
      ) && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: 14,
            left: 14,
            zIndex: 400,
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            width: tripType === "shuttle" && !isRouteCardCollapsed ? "366px" : undefined,
            minWidth: isRouteCardCollapsed ? "auto" : "220px",
            maxWidth: "calc(100% - 74px)",
            maxHeight: "calc(100% - 28px)",
          }}
        >
          {tripType === "shuttle" && shuttleHud?.ready ? (() => {
            const loopsHeadline =
              shuttleHud.vehiclesCount > 1
                ? shuttleHud.allBusesEqualLoops
                  ? `${shuttleHud.totalLoopsAllBuses} Loops (${shuttleHud.loopsPerBus}/bus)`
                  : `${shuttleHud.totalLoopsAllBuses} Total Loops`
                : `${shuttleHud.loopsPerBus} Loop${shuttleHud.loopsPerBus === 1 ? "" : "s"}`

            return (
              <div
                style={{
                  background: "rgba(255, 255, 255, 0.98)",
                  backdropFilter: "blur(10px)",
                  borderRadius: "16px",
                  padding: isRouteCardCollapsed ? "8px 12px" : "12px 14px",
                  boxShadow: "0 8px 26px rgba(15, 23, 42, 0.14)",
                  border: "1px solid #ddd6fe",
                  overflowY: "auto",
                  boxSizing: "border-box",
                  transition: "all 0.2s ease-in-out",
                }}
              >
                {/* Header Bar */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: isRouteCardCollapsed ? 0 : "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", minWidth: 0 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "20px", height: "20px", borderRadius: "6px", background: "#ede9fe", color: "#6d28d9", fontSize: "12px", fontWeight: 900, flexShrink: 0 }}>
                      ↺
                    </span>
                    <span style={{ fontSize: "10.5px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em", color: "#4c1d95" }}>
                      Shuttle Summary
                    </span>
                    <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#ffffff", background: "#6d28d9", padding: "2px 8px", borderRadius: "999px", whiteSpace: "nowrap" }}>
                      {loopsHeadline}
                    </span>
                    {!isRouteCardCollapsed && (
                      <span style={{ fontSize: "10px", fontWeight: 700, color: "#475569", background: "#f1f5f9", padding: "2px 7px", borderRadius: "999px", whiteSpace: "nowrap" }}>
                        {shuttleHud.vehiclesCount} {shuttleHud.vehiclesCount === 1 ? "Vehicle" : `Vehicles · ~${formatSmartWaitDuration(shuttleHud.headwayMins)}`}
                      </span>
                    )}
                    {isRouteCardCollapsed && (
                      <span style={{ fontSize: "11px", fontWeight: 700, color: "#475569", whiteSpace: "nowrap" }}>
                        {formatSmartWaitDuration(shuttleHud.roundTripMins)}/loop · {formatDistance(shuttleHud.totalServiceDistM)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRouteCardCollapsed((v) => !v)}
                    title={isRouteCardCollapsed ? "Expand shuttle summary" : "Collapse shuttle summary"}
                    style={{
                      background: "#f5f3ff",
                      border: "1px solid #ede9fe",
                      borderRadius: "7px",
                      padding: "4px 6px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#6d28d9",
                      flexShrink: 0,
                    }}
                  >
                    {isRouteCardCollapsed ? <ChevronDown style={{ width: "13px", height: "13px" }} /> : <ChevronUp style={{ width: "13px", height: "13px" }} />}
                  </button>
                </div>

                {!isRouteCardCollapsed && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "9px" }}>
                    {/* 4-Row Telemetry Matrix: Outbound, Return, Round Trip, Total Trip */}
                    <div style={{ borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f8fafc", overflow: "hidden" }}>
                      {/* 1. Outbound Way */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "6px 10px", borderBottom: "1px solid #eef2f7", background: "#ffffff" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                          <span style={{ fontSize: "9.5px", fontWeight: 800, color: "#c2410c", background: "#ffedd5", padding: "1.5px 6px", borderRadius: "4px", flexShrink: 0 }}>
                            → Way 1
                          </span>
                          <span style={{ fontSize: "11px", fontWeight: 600, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {shuttleHud.outboundLabel}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexShrink: 0 }}>
                          <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a" }}>{formatSmartWaitDuration(shuttleHud.outboundMins)}</span>
                          <span style={{ fontSize: "10.5px", fontWeight: 600, color: "#64748b" }}>{formatDistance(shuttleHud.outboundDistM)}</span>
                        </div>
                      </div>

                      {/* 2. Return Way */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "6px 10px", borderBottom: "1px solid #eef2f7", background: "#ffffff" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                          <span style={{ fontSize: "9.5px", fontWeight: 800, color: "#0369a1", background: "#e0f2fe", padding: "1.5px 6px", borderRadius: "4px", flexShrink: 0 }}>
                            ← Way 2
                          </span>
                          <span style={{ fontSize: "11px", fontWeight: 600, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {shuttleHud.returnWayLabel}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexShrink: 0 }}>
                          <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a" }}>{formatSmartWaitDuration(shuttleHud.returnWayMins)}</span>
                          <span style={{ fontSize: "10.5px", fontWeight: 600, color: "#64748b" }}>{formatDistance(shuttleHud.returnWayDistM)}</span>
                        </div>
                      </div>

                      {/* 3. Round Trip (1 Full Loop) */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "6.5px 10px", borderBottom: "1px solid #ddd6fe", background: "#faf5ff" }}>
                        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ fontSize: "9.5px", fontWeight: 800, color: "#6d28d9", background: "#ede9fe", padding: "1.5px 6px", borderRadius: "4px", flexShrink: 0 }}>
                              ↺ 1 Loop
                            </span>
                            <span style={{ fontSize: "11px", fontWeight: 700, color: "#4c1d95" }}>
                              Round Trip Loop
                            </span>
                          </div>
                          <span style={{ fontSize: "9.5px", color: "#6d28d9", fontWeight: 600, marginTop: "1px" }}>
                            Incl. {formatSmartWaitDuration(shuttleHud.pickupWaitMin)} Start/End{shuttleHud.stopsCount > 0 ? ` · ${formatSmartWaitDuration(shuttleHud.stopWaitMin)} Stops` : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexShrink: 0 }}>
                          <span style={{ fontSize: "13px", fontWeight: 900, color: "#4c1d95" }}>{formatSmartWaitDuration(shuttleHud.roundTripMins)}</span>
                          <span style={{ fontSize: "11px", fontWeight: 700, color: "#6d28d9" }}>{formatDistance(shuttleHud.roundTripDistM)}</span>
                        </div>
                      </div>

                      {/* 4. Total Shuttle Trip (All Completed Loops) */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "7.5px 10px", background: "linear-gradient(90deg, #ede9fe 0%, #f3e8ff 100%)" }}>
                        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                            <span style={{ fontSize: "11px", fontWeight: 900, color: "#3b0764" }}>
                              🏁 Total Trip ({loopsHeadline})
                            </span>
                          </div>
                          <span style={{ fontSize: "9.5px", fontWeight: 700, color: "#5b21b6", marginTop: "1px" }}>
                            {shuttleHud.startTimeFormatted} → {shuttleHud.estFleetFinishFormatted}{shuttleHud.estFleetFinishDayDiff ? ` ${shuttleHud.estFleetFinishDayDiff}` : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexShrink: 0 }}>
                          <span style={{ fontSize: "13.5px", fontWeight: 900, color: "#3b0764" }}>{formatSmartWaitDuration(shuttleHud.totalServiceMins)}</span>
                          <span style={{ fontSize: "11.5px", fontWeight: 800, color: "#6d28d9" }}>{formatDistance(shuttleHud.totalServiceDistM)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Collapsible Vehicle Dispatch Drawer (Per-Vehicle Loops +/-, End-At Dropdown & Timing) */}
                    <div style={{ borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f8fafc", overflow: "hidden" }}>
                      <button
                        type="button"
                        onClick={() => setIsShuttleDispatchOpen((v) => !v)}
                        style={{
                          width: "100%",
                          padding: "7px 10px",
                          background: "transparent",
                          border: "none",
                          outline: "none",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "6px",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 800, color: "#0f172a" }}>
                          <span>🚌 {shuttleHud.vehiclesCount > 1 ? `Vehicles Dispatch (${shuttleHud.vehiclesCount})` : "Vehicle Dispatch"}</span>
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, color: "#6d28d9" }}>
                          <span>{isShuttleDispatchOpen ? "Hide" : "Configure"}</span>
                          {isShuttleDispatchOpen ? <ChevronUp style={{ width: "12px", height: "12px" }} /> : <ChevronDown style={{ width: "12px", height: "12px" }} />}
                        </span>
                      </button>

                      {isShuttleDispatchOpen && (
                        <div style={{ padding: "8px 10px 10px", borderTop: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: "7px" }}>
                          {shuttleHud.vehiclesCount > 1 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "6px 8px", background: "#ffffff", borderRadius: "7px", border: "1px solid #e2e8f0" }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                <span style={{ fontSize: "10px", fontWeight: 700, color: "#475569" }}>Dispatch Mode</span>
                                <div style={{ display: "inline-flex", background: "#f1f5f9", borderRadius: "5px", padding: "1.5px" }}>
                                  <button
                                    type="button"
                                    onClick={() => shuttleHud.onSetStaggered(true)}
                                    style={{ padding: "2px 6px", fontSize: "9.5px", fontWeight: 700, borderRadius: "4px", border: "none", outline: "none", cursor: "pointer", background: shuttleHud.staggered ? "#ffffff" : "transparent", color: shuttleHud.staggered ? "#6d28d9" : "#64748b" }}
                                  >
                                    Interval
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => shuttleHud.onSetStaggered(false)}
                                    style={{ padding: "2px 6px", fontSize: "9.5px", fontWeight: 700, borderRadius: "4px", border: "none", outline: "none", cursor: "pointer", background: !shuttleHud.staggered ? "#ffffff" : "transparent", color: !shuttleHud.staggered ? "#6d28d9" : "#64748b" }}
                                  >
                                    Together
                                  </button>
                                </div>
                              </div>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                <span style={{ fontSize: "10px", fontWeight: 600, color: "#64748b" }}>Pickup Interval</span>
                                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                  <SmartWaitStepper
                                    valueMin={shuttleHud.headwayMins}
                                    minFloor={5}
                                    maxCeil={720}
                                    ariaLabel="Shuttle pickup interval"
                                    onChange={(nextMin) => shuttleHud.onSetManualInterval(nextMin)}
                                  />
                                  {shuttleHud.manualIntervalMin && (
                                    <button
                                      type="button"
                                      onClick={() => shuttleHud.onSetManualInterval(null)}
                                      style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "4px", fontSize: "9px", color: "#2563eb", fontWeight: 700, outline: "none", cursor: "pointer", padding: "3px 5px" }}
                                    >
                                      Auto
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "220px", overflowY: "auto" }}>
                            {shuttleHud.vehicles.map((v) => {
                              const canRemoveLoop = v.baseLoops > 1
                              return (
                                <div
                                  key={v.index}
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "6px",
                                    padding: "7px 9px",
                                    borderRadius: "8px",
                                    background: "#ffffff",
                                    border: "1px solid #ede9fe",
                                  }}
                                >
                                  {/* Row 1: Vehicle # + Exact Start → Finish Timing + Add/Remove Loop Stepper */}
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", minWidth: 0 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0, flexWrap: "wrap" }}>
                                      <span style={{ width: "17px", height: "17px", borderRadius: "50%", background: "#ede9fe", color: "#6d28d9", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "9.5px", fontWeight: 800, flexShrink: 0 }}>
                                        {v.index + 1}
                                      </span>
                                      <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#4c1d95", whiteSpace: "nowrap" }}>
                                        {shuttleHud.vehiclesCount > 1 ? `Vehicle ${v.index + 1}` : "Vehicle"}
                                      </span>
                                      <span style={{ fontSize: "10px", fontWeight: 700, color: "#0f172a", background: "#f8fafc", border: "1px solid #e2e8f0", padding: "1px 6px", borderRadius: "999px", whiteSpace: "nowrap" }}>
                                        {v.startTimeFormatted} → {v.finishTimeFormatted}{v.finishDayDiff ? ` ${v.finishDayDiff}` : ""}
                                      </span>
                                    </div>

                                    {/* Per-Vehicle Add / Remove Loop Control */}
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", background: "#f5f3ff", border: "1px solid #ddd6fe", padding: "1.5px 4px", borderRadius: "999px", flexShrink: 0 }}>
                                      <button
                                        type="button"
                                        disabled={!canRemoveLoop}
                                        onClick={() => canRemoveLoop && shuttleHud.onStepVehicleLoops(v.index, -1)}
                                        title={canRemoveLoop ? "Remove 1 loop from this vehicle" : "Minimum 1 loop"}
                                        style={{
                                          width: "17px",
                                          height: "17px",
                                          borderRadius: "50%",
                                          border: "none",
                                          outline: "none",
                                          background: canRemoveLoop ? "#ffffff" : "transparent",
                                          color: canRemoveLoop ? "#5b21b6" : "#c4b5fd",
                                          fontSize: "12px",
                                          fontWeight: 900,
                                          lineHeight: 1,
                                          cursor: canRemoveLoop ? "pointer" : "not-allowed",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          boxShadow: canRemoveLoop ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                                        }}
                                      >
                                        −
                                      </button>
                                      <span style={{ fontSize: "10px", fontWeight: 900, color: "#5b21b6", minWidth: "44px", textAlign: "center", whiteSpace: "nowrap" }}>
                                        {v.completedLoops} {v.completedLoops === 1 ? "Loop" : "Loops"}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => shuttleHud.onStepVehicleLoops(v.index, 1)}
                                        title="Add 1 loop to this vehicle"
                                        style={{
                                          width: "17px",
                                          height: "17px",
                                          borderRadius: "50%",
                                          border: "none",
                                          outline: "none",
                                          background: "#ffffff",
                                          color: "#5b21b6",
                                          fontSize: "12px",
                                          fontWeight: 900,
                                          lineHeight: 1,
                                          cursor: "pointer",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                                        }}
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>

                                  {/* Row 2: End-At Dropdown + Vehicle Active Duration & Distance */}
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", paddingTop: "4px", borderTop: "1px dashed #f1f5f9" }}>
                                    <select
                                      value={v.endingId}
                                      aria-label={`Vehicle ${v.index + 1} ending location`}
                                      onChange={(e) => shuttleHud.onSetVehicleEnding(v.index, e.target.value)}
                                      style={{ flex: "1 1 135px", minWidth: 0, fontSize: "10px", fontWeight: 600, padding: "3.5px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#334155", outline: "none", cursor: "pointer", textOverflow: "ellipsis" }}
                                    >
                                      <option value="origin">End at Origin Start</option>
                                      {shuttleHud.waypoints.map((wp) => (
                                        <option key={wp.id} value={wp.id}>End at {wp.name}</option>
                                      ))}
                                      <option value="destination">End at Destination</option>
                                    </select>
                                    <span style={{ fontSize: "9.5px", fontWeight: 800, color: "#6d28d9", background: "#faf5ff", border: "1px solid #ede9fe", padding: "2px 7px", borderRadius: "6px", whiteSpace: "nowrap", flexShrink: 0 }}>
                                      {formatSmartWaitDuration(v.activeDurationMins)} · {formatDistance(v.distanceM)}
                                    </span>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })() : (
          /* Live route card (One-Way / Round-Trip / Multi-Day / Loading Shuttle fallback) */
          <div style={{
            background: "white", borderRadius: "14px", padding: isRouteCardCollapsed ? "8px 12px" : "12px 16px",
            boxShadow: "0 4px 16px rgba(0,0,0,0.14)", border: "1px solid #e2e8f0",
            transition: "all 0.2s ease-in-out",
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: isRouteCardCollapsed ? "0" : "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "10px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                  {tripType === "shuttle" ? "Shuttle Route" : "Best Route"}
                </span>
                {tripType !== "shuttle" && smartScore !== null && (
                  <div style={{
                    display: "flex", alignItems: "center", gap: "3px",
                    background: smartScore >= 70 ? "#f0fdf4" : smartScore >= 40 ? "#fefce8" : "#fff5f5",
                    border: `1px solid ${smartScore >= 70 ? "#bbf7d0" : smartScore >= 40 ? "#fef08a" : "#fecaca"}`,
                    borderRadius: "8px", padding: "2px 7px",
                  }}>
                    <span style={{ fontSize: "11px" }}>
                      {smartScore >= 70 ? "⚡" : smartScore >= 40 ? "🔶" : "⚠️"}
                    </span>
                    <span style={{ fontSize: "11px", fontWeight: 800, color: smartScore >= 70 ? "#15803d" : smartScore >= 40 ? "#92400e" : "#b91c1c" }}>
                      {smartScore}/100
                    </span>
                  </div>
                )}
                {isRouteCardCollapsed && liveRouteDuration && (
                  <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a", marginLeft: "4px", whiteSpace: "nowrap" }}>
                    {formatDur(liveRouteDuration)} <span style={{ color: "#64748b", fontWeight: 600, fontSize: "11px" }}>({formatDistance(liveRouteDistance || 0)})</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsRouteCardCollapsed(v => !v)}
                title={isRouteCardCollapsed ? "Expand route details" : "Collapse route card"}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "6px",
                  padding: "4px 6px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#64748b",
                  transition: "background 0.2s",
                }}
              >
                {isRouteCardCollapsed ? <ChevronDown style={{ width: "13px", height: "13px" }} /> : <ChevronUp style={{ width: "13px", height: "13px" }} />}
              </button>
            </div>

            {!isRouteCardCollapsed && (
              <>
                {tripType === 'shuttle' ? (
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#6d28d9', padding: '4px 0' }}>
                    Calculating non-stop shuttle loops…
                  </div>
                ) : tripType === 'multi-day' && multiDayStore && multiDayStore.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
                      <span style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{formatDur(multiDayStore.reduce((acc, day) => acc + (day.routeDuration || 0), 0))}</span>
                      <span style={{ fontSize: "13px", fontWeight: 600, color: "#64748b" }}>{formatDistance(multiDayStore.reduce((acc, day) => acc + (day.routeDistance || 0), 0))}</span>
                      <span style={{ fontSize: "10px", fontWeight: 800, color: "#2563eb", background: "#eff6ff", padding: "2px 6px", borderRadius: "4px" }}>Multi-Day Itinerary</span>
                    </div>
                    {multiDayStore.length > 1 && (
                      <details style={{ background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", padding: "8px" }}>
                        <summary style={{ fontSize: "11px", fontWeight: 700, color: "#475569", listStyle: "none", outline: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>📅 View {multiDayStore.length} Days Breakdown</span>
                          <span style={{ fontSize: "9px" }}>▼</span>
                        </summary>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "8px", paddingTop: "8px", borderTop: "1px solid #e2e8f0" }}>
                          {multiDayStore.map((day, i) => (
                            <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                              <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b" }}>Day {i + 1}</span>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <span style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a" }}>{formatDur(day.routeDuration || 0)}</span>
                                <span style={{ fontSize: "10px", fontWeight: 600, color: "#94a3b8" }}>{formatDistance(day.routeDistance || 0)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "baseline", gap: "10px", marginBottom: "10px" }}>
                    <span style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{formatDur(liveRouteDuration || 0)}</span>
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "#64748b" }}>{formatDistance(liveRouteDistance || 0)}</span>
                  </div>
                )}
                <div style={{ display: "flex", gap: "6px" }}>
                  {savedRoutes.length > 0 && (
                    <button
                      onClick={() => setShowSaved(v => !v)}
                      style={{
                        flex: 1, height: "32px", borderRadius: "8px",
                        background: showSaved ? "#f1f5f9" : "#0f172a",
                        color: showSaved ? "#0f172a" : "white", border: "none",
                        fontSize: "12px", fontWeight: 700, cursor: "pointer",
                        display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
                      }}
                    >
                      {showSaved ? 'Hide Automatic Saves' : `View ${savedRoutes.length} Auto-Saved ${savedRoutes.length === 1 ? 'Route' : 'Routes'}`}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          )}

          {/* Saved routes panel */}
          {showSaved && savedRoutes.length > 0 && (
            <div style={{
              background: "white", borderRadius: "14px", padding: "12px",
              boxShadow: "0 4px 16px rgba(0,0,0,0.14)", border: "1px solid #e2e8f0",
              maxHeight: "260px", overflowY: "auto",
            }}>
              <p style={{ fontSize: "10px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8", margin: "0 0 8px" }}>
                Saved Routes (best first)
              </p>
              {savedRoutes.map((r, idx) => {
                // Determine if this is the currently active route based on distance/duration
                const isActive = Math.round(liveRouteDistance || 0) === Math.round(r.distanceM) &&
                  Math.round(liveRouteDuration || 0) === Math.round(r.durationSec)

                return (
                  <button
                    key={r.id}
                    onClick={() => {
                      if (!isActive && onRestoreRoute) {
                        onRestoreRoute(r.pickup, r.dropoff, r.stops)
                        setShowSaved(false)
                      }
                    }}
                    style={{
                      width: "100%", textAlign: "left",
                      display: "flex", alignItems: "center", justifyContent: "space-between",
                      padding: "8px", borderRadius: "10px",
                      background: isActive ? "#eff6ff" : "transparent",
                      border: isActive ? "1px solid #bfdbfe" : "1px solid transparent",
                      borderBottom: !isActive && idx < savedRoutes.length - 1 ? "1px solid #f1f5f9" : isActive ? "1px solid #bfdbfe" : "1px solid transparent",
                      cursor: isActive ? "default" : "pointer",
                      marginBottom: "2px",
                      opacity: isActive ? 1 : 0.85,
                      transition: "all 0.1s"
                    }}
                  >
                    <div>
                      <p style={{ fontSize: "12px", fontWeight: 700, color: isActive ? "#2563eb" : "#0f172a", margin: 0, display: "flex", alignItems: "center", gap: "4px" }}>
                        {idx === 0 && <span>👑</span>}{r.label}
                        {isActive && <span style={{ fontSize: "10px", fontWeight: 700, color: "white", background: "#2563eb", padding: "1px 5px", borderRadius: "4px", marginLeft: "4px" }}>Active</span>}
                      </p>
                      <p style={{ fontSize: "11px", color: isActive ? "#3b82f6" : "#64748b", margin: "2px 0 0" }}>
                        {formatDur(r.durationSec)} · {formatDistance(r.distanceM)}
                      </p>
                    </div>
                    <div style={{
                      fontSize: "11px", fontWeight: 800,
                      color: r.smartScore >= 70 ? "#15803d" : r.smartScore >= 40 ? "#92400e" : "#b91c1c",
                      background: r.smartScore >= 70 ? "#f0fdf4" : r.smartScore >= 40 ? "#fefce8" : "#fff5f5",
                      padding: "2px 6px", borderRadius: "6px",
                    }}>
                      {r.smartScore}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Route History toolbar — appears only when an active multi-point route has history ── */}
      {!isStaticPreview && !pinsLocked && hasRoute && histLen > 0 && (
        <div style={{
          position: "absolute", bottom: 56, left: "50%", transform: "translateX(-50%)",
          zIndex: 400, display: "flex", alignItems: "center", gap: "6px",
          background: "white", borderRadius: "999px", padding: "6px 14px",
          boxShadow: "0 4px 16px rgba(0,0,0,0.18)", border: "1px solid #e2e8f0",
        }}>
          <History style={{ width: "13px", height: "13px", color: "#64748b" }} />
          <span style={{ fontSize: "11px", fontWeight: 600, color: "#64748b" }}>{histLen} change{histLen !== 1 ? 's' : ''}</span>
          <div style={{ width: "1px", height: "14px", background: "#e2e8f0", margin: "0 2px" }} />
          <button
            onClick={() => reinstateRef.current.prev()}
            style={{ fontSize: "11px", fontWeight: 700, color: "#2563eb", background: "none", border: "none", cursor: "pointer", padding: "2px 4px", borderRadius: "6px" }}
          >
            ↩ Previous
          </button>
          <button
            onClick={() => reinstateRef.current.initial()}
            style={{ fontSize: "11px", fontWeight: 700, color: "#0f172a", background: "#f1f5f9", border: "none", cursor: "pointer", padding: "2px 8px", borderRadius: "6px" }}
          >
            ⟳ Initial
          </button>
        </div>
      )}

      {/* Drag hint / lock tooltip */}
      {!isStaticPreview && !pinsLocked && (
        <div style={{
          position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)",
          background: "rgba(15,23,42,0.82)",
          color: "white",
          padding: "6px 14px", borderRadius: "999px",
          fontSize: "11px", fontWeight: 600, zIndex: 400,
          pointerEvents: "none", whiteSpace: "nowrap",
          backdropFilter: "blur(4px)",
        }}>
          {hasRoute
            ? "Drag Start, Stop, or Destination pins to adjust"
            : isValidCoord(pickup?.coordinate) || activeStops.length > 0
              ? "Drag pin to adjust curb, or add a Stop / Destination"
              : "Drag pin to set exact Start Location"}
        </div>
      )}
    </div>
  )
}
