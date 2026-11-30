"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { Search, MapPin, Check, LocateFixed, Loader2, X } from "lucide-react"
import { GisClient } from "@/lib/gis-client"
import { createClient } from "@/lib/supabase/client"

export interface GeoContext {
  city: string
  country: string
  countryCode?: string
  lat: number
  lon: number
  distanceUnit?: "km" | "mi"
}

export function countryCodeToFlag(code?: string): string {
  const clean = String(code || "")
    .trim()
    .toUpperCase()
  const iso = clean === "UK" ? "GB" : clean
  if (!/^[A-Z]{2}$/.test(iso)) return "🌍"
  return String.fromCodePoint(
    0x1f1e6 + iso.charCodeAt(0) - 65,
    0x1f1e6 + iso.charCodeAt(1) - 65
  )
}

export function formatShortCountryLabel(country?: string, countryCode?: string): string {
  const code = String(countryCode || "").trim().toUpperCase()
  if (code === "AE") return "UAE"
  if (code === "GB" || code === "UK") return "UK"
  if (code === "US") return "USA"
  if (country && country.trim()) return country.trim()
  return code || "UAE"
}

interface PresetCity {
  city: string
  subLabel?: string
  lat: number
  lon: number
}

interface PresetCountry {
  countryCode: string
  country: string
  shortName: string
  distanceUnit: "km" | "mi"
  cities: PresetCity[]
}

const DEFAULT_MARKETS: PresetCountry[] = [
  {
    countryCode: "AE",
    country: "United Arab Emirates",
    shortName: "UAE",
    distanceUnit: "km",
    cities: [
      { city: "Abu Dhabi", subLabel: "Capital Emirate", lat: 24.4539, lon: 54.3773 },
      { city: "Dubai", subLabel: "Emirate", lat: 25.2048, lon: 55.2708 },
      { city: "Sharjah", subLabel: "Emirate", lat: 25.3463, lon: 55.4209 },
      { city: "Al Ain", subLabel: "Abu Dhabi Region", lat: 24.2075, lon: 55.7447 },
      { city: "Ras Al Khaimah", subLabel: "Emirate", lat: 25.7895, lon: 55.9432 },
      { city: "Ajman", subLabel: "Emirate", lat: 25.4052, lon: 55.5136 },
      { city: "Fujairah", subLabel: "Emirate", lat: 25.1288, lon: 56.3265 },
    ],
  },
  {
    countryCode: "SA",
    country: "Saudi Arabia",
    shortName: "Saudi Arabia",
    distanceUnit: "km",
    cities: [
      { city: "Riyadh", subLabel: "Capital", lat: 24.7136, lon: 46.6753 },
      { city: "Jeddah", subLabel: "Makkah Region", lat: 21.4858, lon: 39.1925 },
      { city: "Dammam", subLabel: "Eastern Province", lat: 26.4207, lon: 50.0888 },
      { city: "Makkah", subLabel: "Holy Capital", lat: 21.3891, lon: 39.8579 },
      { city: "Madinah", subLabel: "Al Madinah", lat: 24.5247, lon: 39.5692 },
    ],
  },
  {
    countryCode: "QA",
    country: "Qatar",
    shortName: "Qatar",
    distanceUnit: "km",
    cities: [
      { city: "Doha", subLabel: "Capital", lat: 25.2854, lon: 51.531 },
      { city: "Al Rayyan", subLabel: "Municipality", lat: 25.2919, lon: 51.4244 },
      { city: "Lusail", subLabel: "Al Daayen", lat: 25.4209, lon: 51.4904 },
    ],
  },
  {
    countryCode: "MA",
    country: "Morocco",
    shortName: "Morocco",
    distanceUnit: "km",
    cities: [
      { city: "Casablanca", subLabel: "Casablanca-Settat", lat: 33.5731, lon: -7.5898 },
      { city: "Rabat", subLabel: "Capital", lat: 34.0209, lon: -6.8416 },
      { city: "Marrakech", subLabel: "Marrakech-Safi", lat: 31.6295, lon: -7.9811 },
      { city: "Tangier", subLabel: "Tanger-Tétouan", lat: 35.7595, lon: -5.834 },
      { city: "Fes", subLabel: "Fès-Meknès", lat: 34.0181, lon: -5.0078 },
      { city: "Agadir", subLabel: "Souss-Massa", lat: 30.4278, lon: -9.5981 },
    ],
  },
  {
    countryCode: "ES",
    country: "Spain",
    shortName: "Spain",
    distanceUnit: "km",
    cities: [
      { city: "Madrid", subLabel: "Capital", lat: 40.4168, lon: -3.7038 },
      { city: "Barcelona", subLabel: "Catalonia", lat: 41.3874, lon: 2.1686 },
      { city: "Valencia", subLabel: "Valencian Comm.", lat: 39.4699, lon: -0.3763 },
      { city: "Seville", subLabel: "Andalusia", lat: 37.3891, lon: -5.9845 },
      { city: "Malaga", subLabel: "Costa del Sol", lat: 36.7213, lon: -4.4214 },
    ],
  },
  {
    countryCode: "GB",
    country: "United Kingdom",
    shortName: "UK",
    distanceUnit: "mi",
    cities: [
      { city: "London", subLabel: "Greater London", lat: 51.5074, lon: -0.1278 },
      { city: "Manchester", subLabel: "North West", lat: 53.4808, lon: -2.2426 },
      { city: "Birmingham", subLabel: "West Midlands", lat: 52.4862, lon: -1.8904 },
      { city: "Edinburgh", subLabel: "Scotland", lat: 55.9533, lon: -3.1883 },
    ],
  },
  {
    countryCode: "FR",
    country: "France",
    shortName: "France",
    distanceUnit: "km",
    cities: [
      { city: "Paris", subLabel: "Île-de-France", lat: 48.8566, lon: 2.3522 },
      { city: "Lyon", subLabel: "Auvergne-Rhône", lat: 45.764, lon: 4.8357 },
      { city: "Marseille", subLabel: "Provence", lat: 43.2965, lon: 5.3698 },
      { city: "Nice", subLabel: "Côte d'Azur", lat: 43.7102, lon: 7.262 },
    ],
  },
  {
    countryCode: "DE",
    country: "Germany",
    shortName: "Germany",
    distanceUnit: "km",
    cities: [
      { city: "Frankfurt", subLabel: "Hesse", lat: 50.1109, lon: 8.6821 },
      { city: "Berlin", subLabel: "Capital", lat: 52.52, lon: 13.405 },
      { city: "Munich", subLabel: "Bavaria", lat: 48.1351, lon: 11.582 },
    ],
  },
  {
    countryCode: "US",
    country: "United States",
    shortName: "USA",
    distanceUnit: "mi",
    cities: [
      { city: "Washington, D.C.", subLabel: "Capital Region", lat: 38.9072, lon: -77.0369 },
      { city: "New York", subLabel: "New York", lat: 40.7128, lon: -74.006 },
      { city: "Arlington", subLabel: "Virginia", lat: 38.8816, lon: -77.091 },
      { city: "Baltimore", subLabel: "Maryland", lat: 39.2904, lon: -76.6122 },
    ],
  },
]

interface SearchMatchItem {
  key: string
  city: string
  country: string
  countryCode: string
  subLabel: string
  lat: number
  lon: number
  distanceUnit: "km" | "mi"
}

interface CitySelectorModalProps {
  isOpen: boolean
  onClose: () => void
  currentContext: GeoContext | null
  onCitySelected: (context: GeoContext) => void
  anchorRef?: React.RefObject<HTMLElement | null>
}

export function CitySelectorModal({
  isOpen,
  onClose,
  currentContext,
  onCitySelected,
  anchorRef,
}: CitySelectorModalProps) {
  const [mounted, setMounted] = React.useState(false)
  const [markets, setMarkets] = React.useState<PresetCountry[]>(DEFAULT_MARKETS)
  const [selectedCountryCode, setSelectedCountryCode] = React.useState<string>("AE")
  const [query, setQuery] = React.useState("")
  const [remoteMatches, setRemoteMatches] = React.useState<SearchMatchItem[]>([])
  const [isSearchingRemote, setIsSearchingRemote] = React.useState(false)
  const [isDetectingGps, setIsDetectingGps] = React.useState(false)
  const [highlightedIdx, setHighlightedIdx] = React.useState(0)
  const [popoverPos, setPopoverPos] = React.useState<{ top: number; left: number; width: number } | null>(null)

  const cardRef = React.useRef<HTMLDivElement | null>(null)
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)
  const searchSeqRef = React.useRef(0)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  // Merge active regions configured in SuperAdmin country_configurations (<= 2.5s timeout fallback)
  React.useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 2500)

    ;(async () => {
      try {
        const supabase = createClient()
        const { data } = await supabase
          .from("country_configurations")
          .select("country_code, country_name, distance_unit, is_active, config")
          .abortSignal(ctrl.signal)

        if (cancelled || !Array.isArray(data) || data.length === 0) return

        setMarkets((prev) => {
          const map = new Map<string, PresetCountry>()
          for (const m of prev) map.set(m.countryCode, { ...m, cities: [...m.cities] })

          for (const row of data) {
            const rawCode = String(row.country_code || "").trim().toUpperCase()
            if (!rawCode || rawCode === "GLOBAL" || row.is_active === false) continue
            const code = rawCode === "UK" ? "GB" : rawCode
            const cName = row.country_name || row.config?.name || code
            const unit: "km" | "mi" =
              row.distance_unit === "mi" || code === "US" || code === "GB" ? "mi" : "km"
            const existing = map.get(code)
            const dynRegions = Array.isArray(row.config?.regions)
              ? row.config.regions.filter(
                  (r: any) =>
                    r &&
                    r.name &&
                    r.isActive !== false &&
                    r.is_active !== false &&
                    r.status !== "inactive"
                )
              : []

            const mergedCities: PresetCity[] = existing ? [...existing.cities] : []
            for (const reg of dynRegions) {
              const regName = String(reg.name).trim()
              if (
                regName &&
                !mergedCities.some((c) => c.city.toLowerCase() === regName.toLowerCase())
              ) {
                mergedCities.push({
                  city: regName,
                  subLabel: reg.type || "Operating Area",
                  lat: Number(reg.lat) || existing?.cities[0]?.lat || 24.4539,
                  lon: Number(reg.lon ?? reg.lng) || existing?.cities[0]?.lon || 54.3773,
                })
              }
            }

            if (mergedCities.length > 0) {
              map.set(code, {
                countryCode: code,
                country: cName,
                shortName: formatShortCountryLabel(cName, code),
                distanceUnit: unit,
                cities: mergedCities,
              })
            }
          }
          return Array.from(map.values())
        })
      } catch {
        // Keep instant static catalog on network timeout
      } finally {
        clearTimeout(timer)
      }
    })()

    return () => {
      cancelled = true
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [isOpen])

  const updatePosition = React.useCallback(() => {
    if (typeof window === "undefined") return
    const vw = window.innerWidth
    const desiredWidth = Math.min(392, vw - 24)
    if (anchorRef?.current) {
      const r = anchorRef.current.getBoundingClientRect()
      const left = Math.max(12, Math.min(r.left, vw - desiredWidth - 12))
      const top = Math.min(r.bottom + 8, window.innerHeight - 440)
      setPopoverPos({ top: Math.max(12, top), left, width: desiredWidth })
    } else {
      setPopoverPos({
        top: Math.max(24, Math.round(window.innerHeight * 0.14)),
        left: Math.max(12, Math.round((vw - desiredWidth) / 2)),
        width: desiredWidth,
      })
    }
  }, [anchorRef])

  React.useEffect(() => {
    if (!isOpen) return
    const curCode = String(currentContext?.countryCode || "AE")
      .trim()
      .toUpperCase()
    setSelectedCountryCode(curCode === "UK" ? "GB" : curCode)
    setQuery("")
    setRemoteMatches([])
    setHighlightedIdx(0)
    updatePosition()

    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus()
    })

    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (
        target &&
        !cardRef.current?.contains(target) &&
        !anchorRef?.current?.contains(target)
      ) {
        onClose()
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }

    document.addEventListener("mousedown", onOutside)
    window.addEventListener("keydown", onKey)
    window.addEventListener("resize", updatePosition)
    window.addEventListener("scroll", updatePosition, true)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener("mousedown", onOutside)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("resize", updatePosition)
      window.removeEventListener("scroll", updatePosition, true)
    }
  }, [anchorRef, currentContext?.countryCode, isOpen, onClose, updatePosition])

  // Instant local catalog search
  const localMatches = React.useMemo<SearchMatchItem[]>(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const items: Array<SearchMatchItem & { score: number }> = []
    for (const m of markets) {
      const cMatch =
        m.country.toLowerCase().includes(q) ||
        m.shortName.toLowerCase().includes(q) ||
        m.countryCode.toLowerCase() === q
      for (const c of m.cities) {
        const cityLower = c.city.toLowerCase()
        if (cityLower.includes(q) || cMatch) {
          let score = 50
          if (cityLower === q) score = 100
          else if (cityLower.startsWith(q)) score = 90
          else if (cityLower.includes(q)) score = 75
          else if (m.shortName.toLowerCase().startsWith(q) || m.country.toLowerCase().startsWith(q))
            score = 65
          items.push({
            key: `local-${m.countryCode}-${c.city}`,
            city: c.city,
            country: m.country,
            countryCode: m.countryCode,
            subLabel: `${c.subLabel ? `${c.subLabel} · ` : ""}${m.country}`,
            lat: c.lat,
            lon: c.lon,
            distanceUnit: m.distanceUnit,
            score,
          })
        }
      }
    }
    return items.sort((a, b) => b.score - a.score).slice(0, 8)
  }, [markets, query])

  // Live worldwide GIS auto-fill search when typing any city/country
  React.useEffect(() => {
    const trimmed = query.trim()
    if (!isOpen || trimmed.length < 2) {
      setRemoteMatches([])
      setIsSearchingRemote(false)
      return
    }

    const seq = ++searchSeqRef.current
    const timer = setTimeout(async () => {
      setIsSearchingRemote(true)
      try {
        const resp = await GisClient.smartSearch(trimmed)
        if (seq !== searchSeqRef.current) return
        const seen = new Set(
          localMatches.map((x) => `${x.city.toLowerCase()}|${x.countryCode.toUpperCase()}`)
        )
        const mapped: SearchMatchItem[] = []
        for (const r of resp.results || []) {
          if (!r?.coordinate) continue
          const parts = String(r.address || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
          const rawName = (r.name || parts[0] || "").trim()
          if (!rawName) continue
          const countryName = parts.length > 1 ? parts[parts.length - 1] : ""
          const cCode = String(r.countryCode || "").trim().toUpperCase() || "AE"
          const normCode = cCode === "UK" ? "GB" : cCode
          const dedupeKey = `${rawName.toLowerCase()}|${normCode}`
          if (seen.has(dedupeKey)) continue
          seen.add(dedupeKey)
          mapped.push({
            key: `gis-${normCode}-${rawName}-${r.coordinate.lat.toFixed(3)}`,
            city: rawName,
            country: countryName || normCode,
            countryCode: normCode,
            subLabel: parts.slice(1).join(", ") || countryName || normCode,
            lat: r.coordinate.lat,
            lon: r.coordinate.lon,
            distanceUnit: normCode === "US" || normCode === "GB" ? "mi" : "km",
          })
          if (mapped.length >= 6) break
        }
        setRemoteMatches(mapped)
      } catch {
        if (seq === searchSeqRef.current) setRemoteMatches([])
      } finally {
        if (seq === searchSeqRef.current) setIsSearchingRemote(false)
      }
    }, 160)

    return () => clearTimeout(timer)
  }, [isOpen, localMatches, query])

  const combinedSearchMatches = React.useMemo(() => {
    return [...localMatches, ...remoteMatches].slice(0, 9)
  }, [localMatches, remoteMatches])

  React.useEffect(() => {
    setHighlightedIdx(0)
  }, [combinedSearchMatches.length, query])

  if (!isOpen || !mounted || !popoverPos) return null

  const applySelection = (item: {
    city: string
    country: string
    countryCode: string
    lat: number
    lon: number
    distanceUnit?: "km" | "mi"
  }) => {
    const normCode = item.countryCode.toUpperCase() === "UK" ? "GB" : item.countryCode.toUpperCase()
    onCitySelected({
      city: item.city,
      country: item.country,
      countryCode: normCode,
      lat: item.lat,
      lon: item.lon,
      distanceUnit: item.distanceUnit || (normCode === "US" || normCode === "GB" ? "mi" : "km"),
    })
    onClose()
  }

  const handleUseMyLocation = async () => {
    if (isDetectingGps) return
    setIsDetectingGps(true)
    try {
      const res = await GisClient.locateClientAndPickupCurb(true)
      if (res) {
        const parts = String(res.pickupCurb.address || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
        const cCode = String(res.countryCode || currentContext?.countryCode || "AE").toUpperCase()
        const market = markets.find((m) => m.countryCode === cCode)
        const detectedCity =
          res.city ||
          market?.cities[0]?.city ||
          (parts.length >= 2 ? parts[parts.length - 2] : parts[0]) ||
          "Abu Dhabi"
        const detectedCountry =
          res.country || market?.country || parts[parts.length - 1] || cCode
        applySelection({
          city: detectedCity,
          country: detectedCountry,
          countryCode: cCode,
          lat: res.pickupCurb.lat || res.clientPosition.lat,
          lon: res.pickupCurb.lon || res.clientPosition.lon,
        })
      }
    } catch {
      // Ignore denied geolocation
    } finally {
      setIsDetectingGps(false)
    }
  }

  const activeMarket =
    markets.find((m) => m.countryCode === selectedCountryCode) || markets[0]
  const isSearching = query.trim().length > 0

  return createPortal(
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Select city or country"
      style={{
        position: "fixed",
        top: `${popoverPos.top}px`,
        left: `${popoverPos.left}px`,
        width: `${popoverPos.width}px`,
        background: "#ffffff",
        borderRadius: "18px",
        border: "1px solid #e2e8f0",
        boxShadow:
          "0 20px 48px -12px rgba(15, 23, 42, 0.22), 0 4px 14px -4px rgba(15, 23, 42, 0.08)",
        zIndex: 9999,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        maxHeight: "min(460px, calc(100vh - 32px))",
      }}
    >
      {/* Top Search & GPS Header */}
      <div
        style={{
          padding: "12px 12px 10px",
          borderBottom: "1px solid #f1f5f9",
          background: "#ffffff",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "8px",
          }}
        >
          <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a" }}>
            City &amp; Country
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={isDetectingGps}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "3px 8px",
                borderRadius: "999px",
                border: "1px solid #bfdbfe",
                background: "#eff6ff",
                color: "#1d4ed8",
                fontSize: "10.5px",
                fontWeight: 800,
                cursor: isDetectingGps ? "wait" : "pointer",
              }}
            >
              {isDetectingGps ? (
                <Loader2 style={{ width: "11px", height: "11px", animation: "spin 0.8s linear infinite" }} />
              ) : (
                <LocateFixed style={{ width: "11px", height: "11px" }} />
              )}
              <span>Use GPS</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close location selector"
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "50%",
                border: "none",
                background: "#f1f5f9",
                color: "#475569",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <X style={{ width: "13px", height: "13px" }} />
            </button>
          </div>
        </div>

        {/* Auto-Fill Search Input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "0 10px",
            height: "36px",
            borderRadius: "10px",
            background: "#f8fafc",
            border: "1.5px solid #cbd5e1",
          }}
        >
          <Search style={{ width: "14px", height: "14px", color: "#64748b", flexShrink: 0 }} />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (!isSearching || combinedSearchMatches.length === 0) return
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setHighlightedIdx((i) => (i + 1) % combinedSearchMatches.length)
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setHighlightedIdx((i) =>
                  i <= 0 ? combinedSearchMatches.length - 1 : i - 1
                )
              } else if (e.key === "Enter") {
                e.preventDefault()
                const chosen = combinedSearchMatches[highlightedIdx] || combinedSearchMatches[0]
                if (chosen) applySelection(chosen)
              }
            }}
            placeholder="Search any city or country…"
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              outline: "none",
              background: "transparent",
              fontSize: "12.5px",
              fontWeight: 700,
              color: "#0f172a",
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("")
                searchInputRef.current?.focus()
              }}
              style={{
                border: "none",
                background: "transparent",
                color: "#94a3b8",
                cursor: "pointer",
                padding: "2px",
                display: "flex",
              }}
            >
              <X style={{ width: "13px", height: "13px" }} />
            </button>
          )}
        </div>
      </div>

      {/* Body: Either Auto-Fill Search Results OR Visual Country + City Selection */}
      <div
        style={{
          flex: "1 1 auto",
          minHeight: 0,
          overflowY: "auto",
          padding: "10px 12px 12px",
        }}
      >
        {isSearching ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {combinedSearchMatches.map((item, idx) => {
              const isHighlighted = idx === highlightedIdx
              const isCurrent =
                currentContext?.city?.toLowerCase() === item.city.toLowerCase() &&
                (currentContext?.countryCode || "").toUpperCase() === item.countryCode
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onClick={() => applySelection(item)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "8px 10px",
                    borderRadius: "10px",
                    border: isHighlighted ? "1px solid #bfdbfe" : "1px solid transparent",
                    background: isHighlighted ? "#eff6ff" : "transparent",
                    cursor: "pointer",
                    textAlign: "left",
                    width: "100%",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
                    <span style={{ fontSize: "16px", lineHeight: 1, flexShrink: 0 }}>
                      {countryCodeToFlag(item.countryCode)}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "12.5px",
                          fontWeight: 800,
                          color: "#0f172a",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item.city}
                      </div>
                      <div
                        style={{
                          fontSize: "10.5px",
                          fontWeight: 600,
                          color: "#64748b",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item.subLabel}
                      </div>
                    </div>
                  </div>
                  {isCurrent && (
                    <Check style={{ width: "14px", height: "14px", color: "#2563eb", flexShrink: 0 }} />
                  )}
                </button>
              )
            })}

            {isSearchingRemote && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 10px",
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#64748b",
                }}
              >
                <Loader2 style={{ width: "12px", height: "12px", animation: "spin 0.8s linear infinite" }} />
                <span>Searching global cities…</span>
              </div>
            )}

            {!isSearchingRemote && combinedSearchMatches.length === 0 && (
              <div
                style={{
                  padding: "18px 10px",
                  textAlign: "center",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#64748b",
                }}
              >
                No matching city or country found for &ldquo;{query}&rdquo;.
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Country Pills */}
            <div style={{ marginBottom: "10px" }}>
              <div
                style={{
                  fontSize: "10px",
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.4px",
                  marginBottom: "6px",
                }}
              >
                Country
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                {markets.map((m) => {
                  const isSel = m.countryCode === activeMarket?.countryCode
                  return (
                    <button
                      key={m.countryCode}
                      type="button"
                      onClick={() => setSelectedCountryCode(m.countryCode)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "5px 9px",
                        borderRadius: "999px",
                        border: isSel ? "1.5px solid #2563eb" : "1px solid #e2e8f0",
                        background: isSel ? "#eff6ff" : "#f8fafc",
                        color: isSel ? "#1d4ed8" : "#334155",
                        fontSize: "11px",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      <span>{countryCodeToFlag(m.countryCode)}</span>
                      <span>{m.shortName}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Cities / Operating Areas for Selected Country */}
            {activeMarket && (
              <div>
                <div
                  style={{
                    fontSize: "10px",
                    fontWeight: 800,
                    color: "#64748b",
                    textTransform: "uppercase",
                    letterSpacing: "0.4px",
                    marginBottom: "6px",
                  }}
                >
                  Select City in {activeMarket.country}
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gap: "6px",
                  }}
                >
                  {activeMarket.cities.map((c) => {
                    const isCurrent =
                      currentContext?.city?.toLowerCase() === c.city.toLowerCase() &&
                      (currentContext?.countryCode || "").toUpperCase() === activeMarket.countryCode
                    return (
                      <button
                        key={c.city}
                        type="button"
                        onClick={() =>
                          applySelection({
                            city: c.city,
                            country: activeMarket.country,
                            countryCode: activeMarket.countryCode,
                            lat: c.lat,
                            lon: c.lon,
                            distanceUnit: activeMarket.distanceUnit,
                          })
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "6px",
                          padding: "8px 10px",
                          borderRadius: "10px",
                          border: isCurrent ? "1.5px solid #2563eb" : "1px solid #e2e8f0",
                          background: isCurrent ? "#eff6ff" : "#ffffff",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                          <MapPin
                            style={{
                              width: "12px",
                              height: "12px",
                              color: isCurrent ? "#2563eb" : "#64748b",
                              flexShrink: 0,
                            }}
                          />
                          <span
                            style={{
                              fontSize: "12px",
                              fontWeight: 800,
                              color: isCurrent ? "#1d4ed8" : "#0f172a",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {c.city}
                          </span>
                        </div>
                        {isCurrent && (
                          <Check style={{ width: "13px", height: "13px", color: "#2563eb", flexShrink: 0 }} />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
