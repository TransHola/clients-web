"use client"

import * as React from "react"
import { Layers, LocateFixed, RotateCcw, History, Check, ChevronDown, ChevronUp } from "lucide-react"
import { MapContainer, TileLayer, Marker, Popup, Polyline, Tooltip, useMap, ZoomControl } from "react-leaflet"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import "leaflet-routing-machine"
import { GisClient, type CurbMeshResponse, type RecommendedPickupSpot } from "@/lib/gis-client"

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
    description: "Sleek, distraction-free grayscale basemap",
    getUrl: () => "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
    getClassName: () => "map-tiles-clean-gray",
    maxZoom: 22,
    getAttribution: () => "Map data © Google"
  },
  street: {
    name: "Google 3D Street",
    description: "Vibrant streets & landmarks",
    getUrl: () => "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "Map data © Google"
  },
  satellite: {
    name: "Google Satellite",
    description: "High-res satellite view",
    getUrl: () => "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
    getClassName: () => "",
    maxZoom: 22,
    getAttribution: () => "Map data © Google"
  },
  osm: {
    name: "OpenStreetMap",
    description: "Open community road map",
    getUrl: () => "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    getClassName: () => "",
    maxZoom: 19,
    getAttribution: () => "&copy; OpenStreetMap contributors"
  },
  dark: {
    name: "Dark Mode",
    description: "High-contrast dark canvas",
    getUrl: () => "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    getClassName: () => "",
    maxZoom: 20,
    getAttribution: () => "&copy; OpenStreetMap contributors &copy; CARTO"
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
interface RouteSnapshot {
  label: string
  waypoints: L.LatLng[]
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

// ─── Custom Uber-style SVG markers ────────────────────────────────────────────
function makePin(type: "start" | "stop" | "end" | "dual", label?: string | number) {
  if (type === "dual") {
    const dualHtml = `<div style="position:relative;display:inline-flex;align-items:center;background:#0f172a;border:2px solid #ffffff;border-radius:15px;box-shadow:0 4px 14px rgba(0,0,0,0.35);height:28px;padding:1px;cursor:grab;user-select:none;box-sizing:border-box;"><div style="display:flex;align-items:center;justify-content:center;width:21px;height:24px;padding-left:1px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="#ffffff"><circle cx="12" cy="12" r="7"/></svg></div><div style="width:1px;height:14px;background:rgba(255,255,255,0.25);"></div><div style="display:flex;align-items:center;justify-content:center;width:23px;height:24px;background:#2563eb;border-radius:12px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="#ffffff"><rect x="5" y="5" width="14" height="14" rx="2"/></svg></div><div style="position:absolute;bottom:-6px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid #0f172a;"></div></div>`
    return L.divIcon({
      className: "",
      html: dualHtml,
      iconSize: [48, 34],
      iconAnchor: [24, 34],
      popupAnchor: [0, -36],
    })
  }
  let svg = ""
  if (type === "start") {
    svg = `<svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M16 0C7.163 0 0 7.163 0 16c0 11 16 24 16 24S32 27 32 16C32 7.163 24.837 0 16 0z" fill="#0f172a"/>
      <circle cx="16" cy="16" r="7" fill="white"/>
    </svg>`
  } else if (type === "end") {
    svg = `<svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M16 0C7.163 0 0 7.163 0 16c0 11 16 24 16 24S32 27 32 16C32 7.163 24.837 0 16 0z" fill="#2563eb"/>
      <rect x="10" y="10" width="12" height="12" rx="2" fill="white"/>
    </svg>`
  } else {
    // Numbered shuttle / intermediate stop — purple
    svg = `<svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M15 0C6.716 0 0 6.716 0 15c0 10.313 15 23 15 23S30 25.313 30 15C30 6.716 23.284 0 15 0z" fill="#7c3aed"/>
      <circle cx="15" cy="15" r="9" fill="white" fill-opacity="0.2"/>
      <text x="15" y="20" font-family="Arial" font-size="11" font-weight="900" text-anchor="middle" fill="white">${label}</text>
    </svg>`
  }
  return L.divIcon({
    className: "",
    html: svg,
    iconSize: type === "stop" ? [30, 38] : [32, 40],
    iconAnchor: type === "stop" ? [15, 38] : [16, 40],
    popupAnchor: [0, -44],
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

function makeClientPositionIcon(displayText: string): L.DivIcon {
  const safeText = escapeAttrHtml(displayText || "You")
  const html = `
    <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
      <span style="position:absolute;width:30px;height:30px;border-radius:999px;background:rgba(14,165,233,0.26);animation:connectedAreaPulse 2.1s ease-out infinite;"></span>
      <span style="position:relative;width:16px;height:16px;border-radius:999px;background:linear-gradient(135deg,#0284c7,#2563eb);border:3px solid #ffffff;box-shadow:0 3px 10px rgba(2,132,199,0.55);display:block;"></span>
      <span style="position:absolute;top:-23px;left:50%;transform:translateX(-50%);background:#0f172a;color:#ffffff;font-size:9.5px;font-weight:800;letter-spacing:0.03em;padding:2px 8px;border-radius:999px;white-space:nowrap;max-width:190px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 8px rgba(15,23,42,0.32);border:1px solid rgba(255,255,255,0.24);">
        ● ${safeText}
      </span>
    </div>
  `
  return L.divIcon({
    className: "",
    html,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  })
}

function makeVehiclePickupBannerIcon(
  streetName: string,
  walkMeters: number,
  walkSec: number,
  isGliding: boolean
): L.DivIcon {
  const cleanStreet = escapeAttrHtml((streetName || "Verified Pickup Curb").split(",")[0].trim())
  const showWalk = walkMeters >= 8 && walkMeters <= 900
  const walkText = showWalk ? `🚶 ${formatWalkHuman(walkMeters, walkSec)}` : "✓ Direct Curb"
  const borderCol = isGliding ? "#10b981" : "#0f172a"
  const html = `
    <div style="pointer-events:none;transform:translate(-50%,-100%);display:inline-flex;flex-direction:column;align-items:center;">
      <div style="background:rgba(15,23,42,0.95);backdrop-filter:blur(8px);color:#ffffff;padding:5px 10px;border-radius:12px;border:1.5px solid ${borderCol};box-shadow:0 8px 20px rgba(15,23,42,0.26);display:flex;flex-direction:column;gap:1px;min-width:136px;max-width:225px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="display:inline-flex;align-items:center;gap:4px;font-size:9px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#34d399;">
            <span style="width:6px;height:6px;border-radius:999px;background:#10b981;display:inline-block;"></span>
            Vehicle Pickup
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

function makeStopOrDropoffBannerIcon(roleTag: string, placeName: string, accentColor: string): L.DivIcon {
  const cleanName = escapeAttrHtml((placeName || roleTag).split(",")[0].trim())
  const html = `
    <div style="pointer-events:none;transform:translate(-50%,-100%);display:inline-flex;flex-direction:column;align-items:center;">
      <div style="background:rgba(15,23,42,0.93);backdrop-filter:blur(8px);color:#ffffff;padding:4px 9px;border-radius:10px;border:1.5px solid ${accentColor};box-shadow:0 6px 16px rgba(15,23,42,0.24);display:flex;flex-direction:column;gap:1px;min-width:110px;max-width:210px;">
        <span style="display:inline-flex;align-items:center;gap:4px;font-size:8.5px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:${accentColor};">
          <span style="width:5px;height:5px;border-radius:999px;background:${accentColor};display:inline-block;"></span>
          ${escapeAttrHtml(roleTag)}
        </span>
        <span style="font-size:11px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${cleanName}
        </span>
      </div>
    </div>
  `
  return L.divIcon({
    className: "",
    html,
    iconSize: [0, 0],
    iconAnchor: [0, 43],
  })
}

function makeWalkingMidpointPillIcon(walkMeters: number, walkSec: number): L.DivIcon {
  const txt = formatWalkHuman(walkMeters, walkSec)
  const html = `
    <div style="pointer-events:none;transform:translate(-50%,-50%);background:#ffffff;color:#0f172a;padding:2px 8px;border-radius:999px;border:1.5px solid #0284c7;box-shadow:0 3px 10px rgba(2,132,199,0.22);font-size:10px;font-weight:800;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;">
      <span>🚶</span><span>${txt}</span>
    </div>
  `
  return L.divIcon({
    className: "",
    html,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function makeRecommendedCurbDotIcon(): L.DivIcon {
  const html = `
    <div style="width:20px;height:20px;display:flex;align-items:center;justify-content:center;cursor:pointer;" title="Recommended Vehicle Pickup Curb">
      <span style="width:13px;height:13px;border-radius:999px;background:#ffffff;border:3.5px solid #10b981;box-shadow:0 2px 8px rgba(16,185,129,0.45);display:block;transition:transform 0.15s ease;"></span>
    </div>
  `
  return L.divIcon({
    className: "",
    html,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  })
}

// ─── Draggable start/end/dual marker ──────────────────────────────────────────
function DraggableMarker({
  location,
  type,
  roleLabel,
  onMoved,
  onDragMove,
  onDragFinish,
  locked,
}: {
  location: PinLocation
  type: "start" | "end" | "dual"
  roleLabel?: string
  onMoved: (loc: PinLocation) => void
  onDragMove?: (lat: number, lon: number) => void
  onDragFinish?: (rawDropLat: number, rawDropLon: number, snappedLoc: PinLocation) => void
  locked?: boolean
}) {
  const markerRef = React.useRef<L.Marker>(null)
  const rafRef = React.useRef<number | null>(null)
  const [isDragging, setIsDragging] = React.useState(false)
  const icon = React.useMemo(() => makePin(type), [type])

  const eventHandlers = React.useMemo(() => ({
    dragstart() { if (!locked) setIsDragging(true) },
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
      ? "Start & Destination"
      : type === "end"
        ? "Destination Location"
        : "Start Location")

  return (
    <Marker
      draggable={!locked}
      ref={markerRef}
      position={[Number(location.coordinate.lat), Number(location.coordinate.lon)]}
      icon={icon}
      eventHandlers={eventHandlers}
      opacity={isDragging ? 0.7 : 1}
    >
      <Popup>
        <div style={{ minWidth: '180px' }}>
          <p style={{ fontSize: '10px', fontWeight: 800, color: type === "end" ? '#2563eb' : '#0f172a', margin: '0 0 3px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {badgeLabel}
          </p>
          <p style={{ fontSize: '13px', fontWeight: 700, margin: '0 0 3px', color: '#0f172a' }}>
            {location.name || location.address.split(",")[0]}
          </p>
          {location.name && (
            <p style={{ fontSize: '11px', color: '#94a3b8', margin: 0 }}>{location.address}</p>
          )}
          <p style={{ fontSize: '10px', color: locked ? '#ef4444' : '#cbd5e1', margin: '4px 0 0', fontStyle: 'italic' }}>
            {locked ? '🔒 Edit trip to adjust location' : 'Drag to update in form'}
          </p>
        </div>
      </Popup>
    </Marker>
  )
}

// ─── Draggable numbered stop marker ──────────────────────────────────────────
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
  const icon = makePin("stop", index + 1)
  const loc = stop.loc!

  const eventHandlers = React.useMemo(() => ({
    dragstart() { if (!locked) setIsDragging(true) },
    async dragend() {
      if (locked) return
      setIsDragging(false)
      const marker = markerRef.current
      if (!marker) return
      const { lat, lng } = marker.getLatLng()
      const newLoc = await reverseGeocode(lat, lng)
      marker.setLatLng([Number(newLoc.coordinate.lat), Number(newLoc.coordinate.lon)])
      onMoved(stop.id, newLoc)
      marker.openPopup()
    },
  }), [onMoved, stop.id, locked])

  return (
    <Marker
      draggable={!locked}
      ref={markerRef}
      position={[Number(loc.coordinate.lat), Number(loc.coordinate.lon)]}
      icon={icon}
      eventHandlers={eventHandlers}
      opacity={isDragging ? 0.7 : 1}
    >
      <Popup>
        <div style={{ minWidth: '180px' }}>
          <p style={{ fontSize: '11px', fontWeight: 700, color: '#7c3aed', margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Stop {index + 1}</p>
          <p style={{ fontSize: '13px', fontWeight: 700, margin: '0 0 3px', color: '#0f172a' }}>
            {loc.name || loc.address.split(",")[0]}
          </p>
          <p style={{ fontSize: '11px', color: '#94a3b8', margin: '0 0 4px' }}>Wait: {stop.stopDurationMin}m</p>
          <p style={{ fontSize: '10px', color: locked ? '#ef4444' : '#cbd5e1', margin: 0, fontStyle: 'italic' }}>
            {locked ? '🔒 Edit trip to adjust' : 'Drag to adjust'}
          </p>
        </div>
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
            addIfValid(day?.pickupLoc?.coordinate)
            day?.stops?.forEach((s: any) => addIfValid(s?.loc?.coordinate))
            addIfValid(day?.dropoffLoc?.coordinate)
          })
        } else {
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

// ─── Multi-waypoint routing machine with route history ─────────────────────────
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
  pickup: PinLocation
  dropoff: PinLocation
  stops?: StopLocation[]
  tripType?: string
  roundTripMode?: string
  multiDayStore?: any[]
  onHistoryChange?: (histLen: number, reinstatePrev: () => void, reinstateInitial: () => void) => void
  onRouteFound?: (durationSec: number, distanceM: number, oneWayDur?: number, oneWayDist?: number) => void
  onRouteBoundsFound?: (bounds: L.LatLngBounds | null) => void
  onAutoSaveTrigger?: () => void
}) {
  const map = useMap()
  const controlRef = React.useRef<any>(null)
  // Route snapshot history: index 0 = initial
  const historyRef = React.useRef<RouteSnapshot[]>([])
  const isFirstRoute = React.useRef(true)

  const tripTypeRef = React.useRef(tripType)
  React.useEffect(() => {
    tripTypeRef.current = tripType
  }, [tripType])

  const safeRemove = (ctrl: any) => {
    try {
      if (ctrl) {
        // Prevent 'Cannot read properties of null (reading removeLayer)' on unmount
        if (ctrl.getPlan) {
          ctrl.getPlan().setWaypoints([]);
        }
        if (ctrl._map) {
          ctrl._map.removeControl(ctrl);
        }
      }
    } catch (e) {
      console.warn("Leaflet cleanup warning:", e);
    }
  }

  const buildWaypoints = React.useCallback(() => {
    const wps: L.LatLng[] = []
    const isValidCoord = (c: any) => {
      if (!c) return false;
      const lat = typeof c.lat === 'string' ? parseFloat(c.lat) : Number(c.lat);
      const lon = typeof c.lon === 'string' ? parseFloat(c.lon) : Number(c.lon);
      return typeof lat === 'number' && typeof lon === 'number' && !isNaN(lat) && !isNaN(lon);
    };

    const addIfValid = (c: any) => {
      if (isValidCoord(c)) wps.push(L.latLng(Number(c.lat), Number(c.lon)));
    };

    if (tripType === 'multi-day' && multiDayStore && multiDayStore.length > 0) {
      multiDayStore.forEach(day => {
        if (isValidCoord(day.pickupLoc?.coordinate)) addIfValid(day.pickupLoc!.coordinate)
        day.stops?.forEach((s: any) => { if (isValidCoord(s.loc?.coordinate)) addIfValid(s.loc!.coordinate) })
        if (isValidCoord(day.dropoffLoc?.coordinate)) addIfValid(day.dropoffLoc!.coordinate)
      })
      return wps
    }

    if (isValidCoord(pickup?.coordinate)) addIfValid(pickup!.coordinate)
    
    // For all trip types, we now follow the sequential form layout:
    // Pickup -> Stops -> Dropoff (End Location)
    stops?.forEach(s => { if (isValidCoord(s.loc?.coordinate)) addIfValid(s.loc!.coordinate) })
    if (isValidCoord(dropoff?.coordinate)) addIfValid(dropoff!.coordinate)

    if (tripType === 'roundtrip' && roundTripMode === 'continuous') {
      if (isValidCoord(pickup?.coordinate)) addIfValid(pickup!.coordinate)
    }

    return wps
  }, [pickup, dropoff, stops, tripType, roundTripMode])

  // Apply a specific set of waypoints (for reinstate)
  const applyWaypoints = React.useCallback((wps: L.LatLng[], label: string) => {
    if (!controlRef.current) return
    // Push current state to history before applying
    const currentWps = controlRef.current.getWaypoints().map((wp: any) => wp.latLng).filter(Boolean)
    if (currentWps.length >= 2) {
      historyRef.current.push({ label: 'Before reinstate', waypoints: currentWps })
    }
    controlRef.current.setWaypoints(wps)
    onHistoryChange?.(historyRef.current.length, reinstateHandlers.prev, reinstateHandlers.initial)
  }, [])

  // Reinstate handlers (stable refs updated via effect)
  const reinstateHandlers = React.useMemo(() => ({
    prev: () => {
      const hist = historyRef.current
      if (hist.length === 0 || !controlRef.current) return
      const snap = hist.pop()!
      controlRef.current.setWaypoints(snap.waypoints)
      onHistoryChange?.(hist.length, reinstateHandlers.prev, reinstateHandlers.initial)
    },
    initial: () => {
      const hist = historyRef.current
      if (hist.length === 0 || !controlRef.current) return
      const snap = hist[0]
      // Keep all history, just apply initial
      controlRef.current.setWaypoints(snap.waypoints)
      onHistoryChange?.(hist.length, reinstateHandlers.prev, reinstateHandlers.initial)
    },
  }), [onHistoryChange])

  // 1. Initialize control once
  React.useEffect(() => {
    if (!map) return

    const control = L.Routing.control({
      waypoints: [], // Start empty, will be set in the next effect
      lineOptions: {
        styles: [{ color: "#0ea5e9", weight: 5, opacity: 0.8, className: "animated-polyline" }],
        extendToWaypoints: true,
        missingRouteTolerance: 10,
      },
      routeLine: function (route: any, options: any) {
        const type = tripTypeRef.current;
        if ((type === 'shuttle' || type === 'roundtrip' || type === 'multi-day') && route.waypointIndices && route.waypointIndices.length >= 2) {
          const splitIdx = route.waypointIndices[route.waypointIndices.length - 2];
          const forwardCoords = route.coordinates.slice(0, splitIdx + 1);
          const returnCoords = route.coordinates.slice(splitIdx);

          const forwardTrack = L.polyline(forwardCoords, { color: "#0ea5e9", weight: 5, opacity: 0.2 });
          const returnTrack = L.polyline(returnCoords, { color: type === 'shuttle' ? "#7c3aed" : "#f59e0b", weight: 5, opacity: 0.2 });

          const forwardLine = L.polyline(forwardCoords, { color: "#0ea5e9", weight: 5, opacity: 0.9, className: "snake-forward" });
          forwardLine.on('add', () => {
            const el = forwardLine.getElement() as SVGPathElement;
            if (el && el.getTotalLength) {
              el.style.setProperty('--path-length', el.getTotalLength().toString());
            }
          });

          const returnLine = L.polyline(returnCoords, { color: type === 'shuttle' ? "#7c3aed" : "#f59e0b", weight: 5, opacity: 0.9, className: "snake-return" });
          returnLine.on('add', () => {
            const el = returnLine.getElement() as SVGPathElement;
            if (el && el.getTotalLength) {
              el.style.setProperty('--path-length', el.getTotalLength().toString());
            }
          });

          return L.layerGroup([forwardTrack, returnTrack, forwardLine, returnLine]);
        }
        
        // One-way or standard multi-stop
        const track = L.polyline(route.coordinates, { color: "#0ea5e9", weight: 5, opacity: 0.2 });
        const line = L.polyline(route.coordinates, { color: "#0ea5e9", weight: 5, opacity: 0.9, className: "snake-oneway" });
        line.on('add', () => {
          const el = line.getElement() as SVGPathElement;
          if (el && el.getTotalLength) {
            el.style.setProperty('--path-length', el.getTotalLength().toString());
          }
        });
        
        return L.layerGroup([track, line]);
      },
      createMarker: (() => null) as any,
      router: (() => {
        const primaryUrl = (process.env.NEXT_PUBLIC_GIS_API_URL || "http://localhost:4000") + "/api/v1/gis/osrm/route/v1";
        const fallbackUrl = "https://router.project-osrm.org/route/v1";

        const primaryRouter = L.Routing.osrmv1({
          serviceUrl: primaryUrl,
          profile: "driving",
          timeout: 2000,
        });

        const fallbackRouter = L.Routing.osrmv1({
          serviceUrl: fallbackUrl,
          profile: "driving",
          timeout: 8000,
        });

        return {
          route: function (waypoints: any, callback: any, context: any, options: any) {
            (primaryRouter as any).route(waypoints, (...args: any[]) => {
              const err = args[0] instanceof Error ? args[0] : null;
              const routes = Array.isArray(args[0]) ? args[0] : args[1];
              if (!err && Array.isArray(routes) && routes.length > 0) {
                callback.call(context, null, routes);
              } else {
                (fallbackRouter as any).route(waypoints, callback, context, options);
              }
            }, context, options);
          }
        };
      })(),
      show: false,
      fitSelectedRoutes: false,
      addWaypoints: false,
      draggableWaypoints: false,
    } as any).addTo(map)

    control.on("routesfound", (e: any) => {
      const container = control.getContainer()
      if (container) container.style.display = "none"

      const route = e.routes?.[0]
      if (route?.coordinates && Array.isArray(route.coordinates) && route.coordinates.length >= 2) {
        try {
          const polyBounds = L.latLngBounds(route.coordinates)
          if (polyBounds.isValid()) {
            onRouteBoundsFound?.(polyBounds)
          }
        } catch {}
      }
      if (route && onRouteFound) {
        let oneWayTime = 0;
        let oneWayDistance = 0;
        const type = tripTypeRef.current;
        if ((type === 'shuttle' || type === 'roundtrip' || type === 'multi-day') && route.waypointIndices && route.waypointIndices.length >= 2) {
          const splitIdx = route.waypointIndices[route.waypointIndices.length - 2];
          if (route.instructions) {
            for (const inst of route.instructions) {
              if (inst.index < splitIdx) {
                oneWayTime += (inst.time || 0);
                oneWayDistance += (inst.distance || 0);
              }
            }
          }
        }
        onRouteFound(
          route.summary?.totalTime ?? 0,
          route.summary?.totalDistance ?? 0,
          oneWayTime || undefined,
          oneWayDistance || undefined
        )
        // Trigger auto-save request to parent after route is resolved
        if (onAutoSaveTrigger) onAutoSaveTrigger()
      }
    })

    controlRef.current = control

    return () => {
      safeRemove(control)
      controlRef.current = null
    }
  }, [map]) // Run only on map init

  // 2. Update waypoints (and history) when pickup/dropoff/stops change
  React.useEffect(() => {
    if (!controlRef.current) return

    if (!pickup?.coordinate || !dropoff?.coordinate) {
      const currentWps = controlRef.current.getWaypoints().map((wp: any) => wp.latLng).filter(Boolean)
      if (currentWps.length > 0) {
        controlRef.current.setWaypoints([])
        if (onRouteFound) onRouteFound(0, 0, undefined, undefined)
        onRouteBoundsFound?.(null)
      }
      return
    }

    const waypoints = buildWaypoints()
    const currentWps = controlRef.current.getWaypoints().map((wp: any) => wp.latLng).filter(Boolean)

    // Check if waypoints actually changed
    const wpsChanged = JSON.stringify(waypoints) !== JSON.stringify(currentWps)

    if (wpsChanged) {
      if (isFirstRoute.current) {
        historyRef.current = []
        isFirstRoute.current = false
      } else if (currentWps.length >= 2) {
        // Push current prior state to history before changing
        historyRef.current.push({ label: `Adjustment ${historyRef.current.length + 1}`, waypoints: [...currentWps] })
        onHistoryChange?.(historyRef.current.length, reinstateHandlers.prev, reinstateHandlers.initial)
      }
      
      // Clear route metrics immediately while the new route is fetching
      if (onRouteFound) onRouteFound(0, 0, undefined, undefined)
      onRouteBoundsFound?.(null)
      
      controlRef.current.setWaypoints(waypoints)
    }

  }, [pickup, dropoff, stops, buildWaypoints, onHistoryChange, reinstateHandlers])

  return null
}

// ─── Main map component ───────────────────────────────────────────────────────
export function LiveMap({
  pickup,
  dropoff,
  stops,
  tripType,
  roundTripMode,
  shuttleVehicles = 1,
  multiDayStore,
  userLocation,
  clientPhysicalLocation,
  connectedArea,
  onUserLocationDetected,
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
  multiDayStore?: any[]
  userLocation?: { lat: number; lon: number } | null
  clientPhysicalLocation?: { lat: number; lon: number; displayLabel?: string; buildingName?: string } | null
  connectedArea?: { city?: string; country?: string; countryCode?: string; lat: number; lon: number } | null
  onUserLocationDetected?: (loc: { lat: number; lon: number }) => void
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

  // Collapse state for route card (when enabled)
  const [isRouteCardCollapsed, setIsRouteCardCollapsed] = React.useState(false)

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
    haversineSpanKm(
      [Number(pickup.coordinate.lat), Number(pickup.coordinate.lon ?? pickup.coordinate.lng)],
      [Number(dropoff.coordinate.lat), Number(dropoff.coordinate.lon ?? dropoff.coordinate.lng)]
    ) < 0.05
  const hasRoute =
    isValidCoord(pickup?.coordinate) &&
    isValidCoord(dropoff?.coordinate) &&
    (!isSameStartAndEnd || activeStops.length > 0)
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
      if (distMeters >= 8 && distMeters <= 450) {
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
      const showWalk = liveDragCurbState.walkMeters >= 8 && liveDragCurbState.walkMeters <= 450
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
        showWalkingTether: dM >= 8 && dM <= 450,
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
        showWalkingTether: dM >= 8 && dM <= 450,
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
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          setManualClientDropPos(null)
          const mesh = await GisClient.fetchCurbMesh(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy)
          if (mesh && mesh.primaryPickup && mesh.clientPosition) {
            setActiveCurbMesh(mesh)
            setLocalPhysicalLocation({
              lat: mesh.clientPosition.lat,
              lon: mesh.clientPosition.lon,
              displayLabel: mesh.clientPosition.displayLabel,
              buildingName: mesh.clientPosition.buildingName,
            })
            setIsLocating(false)
            const coords = { lat: mesh.primaryPickup.lat, lon: mesh.primaryPickup.lon }
            setLocalUserLocation(coords)
            onUserLocationDetected?.(coords)
            if (mapInstanceRef.current && !hasAnyPin) {
              mapInstanceRef.current.flyTo([coords.lat, coords.lon], 15.5, { duration: 0.95 })
            } else {
              setLocateTrigger((n) => n + 1)
            }
            return
          }
          const snapped = await GisClient.snapToDrivableRoad(
            pos.coords.latitude,
            pos.coords.longitude,
            effectiveConnectedArea
          )
          setLocalPhysicalLocation({
            lat: snapped.lat,
            lon: snapped.lon,
            displayLabel: snapped.name ? `You · ${snapped.name.split("·")[0].trim()}` : "You",
          })
          setIsLocating(false)
          const coords = { lat: snapped.lat, lon: snapped.lon }
          setLocalUserLocation(coords)
          onUserLocationDetected?.(coords)
          if (mapInstanceRef.current && !hasAnyPin) {
            mapInstanceRef.current.flyTo([coords.lat, coords.lon], 15, { duration: 0.95 })
          } else {
            setLocateTrigger((n) => n + 1)
          }
        },
        () => {
          setIsLocating(false)
          if (mapInstanceRef.current && !hasAnyPin) {
            if (isValidCoord(effectiveUserLocation)) {
              mapInstanceRef.current.flyTo([Number(effectiveUserLocation!.lat), Number(effectiveUserLocation!.lon)], 13.5, { duration: 0.9 })
            } else if (isValidCoord(effectiveConnectedArea)) {
              mapInstanceRef.current.flyTo([Number(effectiveConnectedArea.lat), Number(effectiveConnectedArea.lon)], 12, { duration: 0.9 })
            }
          } else {
            setLocateTrigger((n) => n + 1)
          }
        },
        { timeout: 5000, maximumAge: 30000 }
      )
    } else {
      setLocateTrigger((n) => n + 1)
    }
  }, [effectiveUserLocation, effectiveConnectedArea, hasAnyPin, onUserLocationDetected])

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
      `}</style>
      <MapContainer
        center={defaultCenter}
        zoom={initialZoom}
        minZoom={5}
        maxZoom={22}
        zoomSnap={0.5}
        zoomDelta={1}
        wheelPxPerZoomLevel={90}
        worldCopyJump={false}
        maxBounds={WORLD_MERCATOR_BOUNDS}
        maxBoundsViscosity={1.0}
        style={{ width: "100%", height: "100%", background: "#e2e8f0" }}
        zoomControl={false}
      >
        {!isStaticPreview && <ZoomControl position="bottomright" />}
        <TileLayer
          key={mapLayer}
          attribution={MAP_LAYERS[mapLayer]?.getAttribution() || "Map data © Google"}
          url={MAP_LAYERS[mapLayer]?.getUrl() || MAP_LAYERS.gray.getUrl()}
          maxZoom={MAP_LAYERS[mapLayer]?.maxZoom || 22}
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

        {/* ── LAND-VERIFIED CLIENT POSITION ("You · Building") & VEHICLE PICKUP CURB INDICATORS (0% Water Guaranteed) ── */}
        {clientCurbIndicator?.clientCoord && (clientCurbIndicator.walkMeters >= 8 || clientCurbIndicator.isDragging) && (
          <Marker
            position={clientCurbIndicator.clientCoord}
            icon={makeClientPositionIcon(clientCurbIndicator.clientLabel)}
            interactive={false}
            zIndexOffset={650}
          />
        )}

        {/* Animated Pedestrian Walking Tether (Client Position  • • • ▸  Vehicle Pickup Curb) */}
        {clientCurbIndicator?.showWalkingTether && clientCurbIndicator.clientCoord && (
          <>
            <Polyline
              positions={[clientCurbIndicator.clientCoord, clientCurbIndicator.curbCoord]}
              pathOptions={{
                color: "#ffffff",
                weight: 5,
                opacity: 0.85,
                lineCap: "round",
              }}
            />
            <Polyline
              positions={[clientCurbIndicator.clientCoord, clientCurbIndicator.curbCoord]}
              pathOptions={{
                color: "#0284c7",
                weight: 3,
                opacity: 0.95,
                dashArray: "4, 8",
                lineCap: "round",
                className: "animated-polyline",
              }}
            />
            {clientCurbIndicator.walkMeters >= 24 && (
              <Marker
                position={[
                  (clientCurbIndicator.clientCoord[0] + clientCurbIndicator.curbCoord[0]) / 2,
                  (clientCurbIndicator.clientCoord[1] + clientCurbIndicator.curbCoord[1]) / 2,
                ]}
                icon={makeWalkingMidpointPillIcon(clientCurbIndicator.walkMeters, clientCurbIndicator.walkSec)}
                interactive={false}
                zIndexOffset={700}
              />
            )}
          </>
        )}

        {/* 60 FPS Live Gliding Vehicle Pickup Curb Preview while user drags pin across buildings/water */}
        {clientCurbIndicator?.isDragging && (
          <Marker
            position={clientCurbIndicator.curbCoord}
            icon={makePin("start")}
            interactive={false}
            zIndexOffset={850}
          />
        )}

        {/* Floating Vehicle Pickup Curb Callout Banner (Yango / Yandex Go / Uber Lollipop Header) */}
        {clientCurbIndicator && (
          <Marker
            position={clientCurbIndicator.curbCoord}
            icon={makeVehiclePickupBannerIcon(
              clientCurbIndicator.streetName,
              clientCurbIndicator.walkMeters,
              clientCurbIndicator.walkSec,
              clientCurbIndicator.isDragging
            )}
            interactive={false}
            zIndexOffset={900}
          />
        )}

        {/* Smart Recommended Boarding Curb Dots (Yandex Go / Yango Clickable Nearby Curbs) */}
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
              <Tooltip direction="top" offset={[0, -10]} opacity={0.96}>
                <div style={{ fontSize: "11px", lineHeight: 1.35, padding: "2px 4px" }}>
                  <div style={{ fontWeight: 800, color: "#059669" }}>🚐 {spot.badge}</div>
                  <div style={{ fontWeight: 700, color: "#0f172a" }}>{spot.streetName}</div>
                  <div style={{ fontSize: "10px", color: "#64748b" }}>
                    {spot.walkDistanceMeters >= 8
                      ? `🚶 ${formatWalkHuman(spot.walkDistanceMeters, spot.walkDurationSec)}`
                      : "✓ Direct Curb"}
                    {pinsLocked ? " · Unlock itinerary to select" : " · Click to board here"}
                  </div>
                </div>
              </Tooltip>
            </Marker>
          ))}

        {/* Initial Stage Draggable Start Pin (moving it directly sets Start Location in the form — never adds a 2nd stop!) */}
        {!isValidCoord(pickup?.coordinate) && initialStageStartPin && (
          <DraggableMarker
            location={initialStageStartPin}
            type="start"
            roleLabel="Start Location"
            locked={pinsLocked}
            onDragMove={handleStartPinDragMove}
            onDragFinish={handleStartPinDragFinish}
            onMoved={(loc) => onPickupMoved?.(loc)}
          />
        )}

        {/* Combined Start & Destination Dual Pin (when Round Trip / Shuttle starts & ends at exact same place) */}
        {isSameStartAndEnd && isValidCoord(pickup?.coordinate) && (
          <DraggableMarker
            location={pickup}
            type="dual"
            roleLabel="Start & Destination"
            locked={pinsLocked}
            onDragMove={handleStartPinDragMove}
            onDragFinish={handleStartPinDragFinish}
            onMoved={(loc) => {
              onPickupMoved?.(loc)
              onDropoffMoved?.(loc)
            }}
          />
        )}

        {/* Start pin (moves ONLY Start Location) */}
        {!isSameStartAndEnd && isValidCoord(pickup?.coordinate) && (
          <DraggableMarker
            location={pickup}
            type="start"
            roleLabel="Start Location"
            locked={pinsLocked}
            onDragMove={handleStartPinDragMove}
            onDragFinish={handleStartPinDragFinish}
            onMoved={(loc) => onPickupMoved?.(loc)}
          />
        )}

        {/* Numbered intermediate stop markers + Building/Curb Callouts (moving Stop #k updates ONLY Stop #k) */}
        {activeStops.map((stop, idx) => (
          <React.Fragment key={stop.id}>
            <DraggableStopMarker
              stop={stop}
              index={idx}
              locked={pinsLocked}
              onMoved={(id, loc) => onStopMoved?.(id, loc)}
            />
            {stop.loc?.coordinate && (
              <Marker
                position={[Number(stop.loc.coordinate.lat), Number(stop.loc.coordinate.lon)]}
                icon={makeStopOrDropoffBannerIcon(
                  `Stop ${idx + 1} Curb`,
                  stop.loc.name || stop.address,
                  "#a855f7"
                )}
                interactive={false}
                zIndexOffset={860}
              />
            )}
          </React.Fragment>
        ))}

        {/* Final Destination pin + Building/Curb Callout (moves ONLY Destination Location) */}
        {!isSameStartAndEnd && isValidCoord(dropoff?.coordinate) && (
          <>
            <DraggableMarker
              location={dropoff}
              type="end"
              roleLabel="Destination Location"
              locked={pinsLocked}
              onMoved={(loc) => onDropoffMoved?.(loc)}
            />
            <Marker
              position={[Number(dropoff.coordinate.lat), Number(dropoff.coordinate.lon ?? dropoff.coordinate.lng)]}
              icon={makeStopOrDropoffBannerIcon(
                "Dropoff Curb",
                dropoff.name || dropoff.address,
                "#60a5fa"
              )}
              interactive={false}
              zIndexOffset={880}
            />
          </>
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

      {/* ── Smart Route Card (top-left, appears when route is calculated and enabled) ── */}
      {!isStaticPreview && shouldRenderRouteCard && hasRoute && liveRouteDuration && liveRouteDistance && (
        <div style={{
          position: "absolute", top: 16, left: 16, zIndex: 400,
          display: "flex", flexDirection: "column", gap: "6px",
          minWidth: isRouteCardCollapsed ? "auto" : "220px",
        }}>
          {/* Live route card */}
          <div style={{
            background: "white", borderRadius: "14px", padding: isRouteCardCollapsed ? "8px 12px" : "12px 16px",
            boxShadow: "0 4px 16px rgba(0,0,0,0.14)", border: "1px solid #e2e8f0",
            transition: "all 0.2s ease-in-out",
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: isRouteCardCollapsed ? "0" : "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "10px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>Best Route</span>
                {smartScore !== null && (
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
                {isRouteCardCollapsed && (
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
                      <span style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{formatDur(liveRouteDuration)}</span>
                      <span style={{ fontSize: "13px", fontWeight: 600, color: "#64748b" }}>{formatDistance(liveRouteDistance || 0)}</span>
                      <span style={{ fontSize: "10px", fontWeight: 800, color: "#7c3aed", background: "#ede9fe", padding: "2px 6px", borderRadius: "4px" }}>Round Trip Loop</span>
                    </div>
                    {liveOneWayDuration !== null && liveOneWayDistance !== null && (
                      <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
                        <span style={{ fontSize: "16px", fontWeight: 800, color: "#475569" }}>{formatDur(liveOneWayDuration)}</span>
                        <span style={{ fontSize: "12px", fontWeight: 600, color: "#94a3b8" }}>{formatDistance(liveOneWayDistance || 0)}</span>
                        <span style={{ fontSize: "10px", fontWeight: 700, color: "#ea580c", background: "#ffedd5", padding: "2px 6px", borderRadius: "4px" }}>One Way Trip</span>
                      </div>
                    )}

                    {shuttleVehicles > 1 && (
                      <details style={{ background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", padding: "8px" }}>
                        <summary style={{ fontSize: "11px", fontWeight: 700, color: "#475569", listStyle: "none", outline: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>🚌 View {shuttleVehicles} Vehicles</span>
                          <span style={{ fontSize: "9px" }}>▼</span>
                        </summary>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "8px", paddingTop: "8px", borderTop: "1px solid #e2e8f0" }}>
                          {Array.from({ length: shuttleVehicles }).map((_, i) => (
                            <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                              <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b" }}>Vehicle {i + 1}</span>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <span style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a" }}>{formatDur(liveRouteDuration)}</span>
                                <span style={{ fontSize: "10px", fontWeight: 600, color: "#94a3b8" }}>{formatDistance(liveRouteDistance || 0)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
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
                    <span style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{formatDur(liveRouteDuration)}</span>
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
          {hasRoute ? "Drag Start, Stop, or Destination pins to adjust" : "Drag pin to set exact Start Location"}
        </div>
      )}
    </div>
  )
}
