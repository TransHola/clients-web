"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { GisClient, type GisLocation } from "@/lib/gis-client"

interface CoordPair {
  lat: number
  lon: number
}

interface EditableStop {
  id: string
  address: string
  coord: CoordPair | null
  waitMin: number
}

export interface EditUpcomingTripDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  booking: {
    id: string
    ref: string
    countryCode?: string
    regionName?: string
    currency?: string
    price: number
    totalPax: number
    activityType?: string
    notes?: string
    rawDetails?: any
    route: {
      pickup: string
      destination: string
      pickupLoc?: { lat: number; lng: number }
      dropoffLoc?: { lat: number; lng: number }
      stops?: any[]
    }
    schedule: {
      start: string
      end?: string
    }
  }
  onSaved: () => void
}

function toLocalDateInput(iso?: string): string {
  if (!iso) return new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

function toLocalTimeInput(iso?: string): string {
  if (!iso) return "09:00"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "09:00"
  const hh = String(d.getHours()).padStart(2, "0")
  const min = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${min}`
}

function normalizeTripType(raw?: string): "one-way" | "roundtrip" | "shuttle" {
  const s = String(raw || "one-way").toLowerCase().trim()
  if (s.includes("round") || s === "multi-day") return "roundtrip"
  if (s.includes("shuttle")) return "shuttle"
  return "one-way"
}

function formatMoney(amount: number, currency = "AED"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "AED",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount || 0))
  } catch {
    return `${currency} ${Number(amount || 0).toFixed(2)}`
  }
}

interface GisAddressFieldProps {
  label: string
  dotColorClass: string
  value: string
  placeholder: string
  countryCode?: string
  city?: string
  biasCoord?: CoordPair | null
  onChange: (nextAddress: string, nextCoord: CoordPair | null) => void
}

function GisAddressField({
  label,
  dotColorClass,
  value,
  placeholder,
  countryCode = "AE",
  city = "",
  biasCoord,
  onChange,
}: GisAddressFieldProps) {
  const [suggestions, setSuggestions] = useState<GisLocation[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener("mousedown", onDocClick)
    return () => document.removeEventListener("mousedown", onDocClick)
  }, [])

  const triggerSearch = (q: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const trimmed = q.trim()
    if (trimmed.length < 2) {
      setSuggestions([])
      setIsSearching(false)
      return
    }
    setIsSearching(true)
    debounceRef.current = setTimeout(async () => {
      try {
        const resp = await GisClient.smartSearch(trimmed, {
          lat: biasCoord?.lat ?? 24.4539,
          lon: biasCoord?.lon ?? 54.3773,
          countryCode,
          city,
        })
        setSuggestions((resp.results || []).slice(0, 6))
      } catch {
        setSuggestions([])
      } finally {
        setIsSearching(false)
      }
    }, 180)
  }

  return (
    <div ref={containerRef} className="relative">
      <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5 mb-1.5">
        <span className={`w-2 h-2 rounded-full ${dotColorClass}`} />
        {label}
      </label>
      <div className="relative">
        <Input
          value={value}
          onFocus={() => {
            setIsOpen(true)
            if (value.trim().length >= 2 && suggestions.length === 0) {
              triggerSearch(value)
            }
          }}
          onChange={(e) => {
            const v = e.target.value
            onChange(v, null)
            setIsOpen(true)
            triggerSearch(v)
          }}
          placeholder={placeholder}
          className="h-10 pr-8 text-xs font-semibold rounded-xl border-slate-200 bg-white focus-visible:ring-blue-500"
        />
        {isSearching ? (
          <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
        ) : (
          <MapPin className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        )}
      </div>

      {isOpen && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-[10050] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-56 overflow-y-auto">
          {suggestions.map((item, idx) => {
            const title = item.name || item.address.split(",")[0] || item.address
            const sub = item.displayName || item.address
            return (
              <button
                key={`${title}-${idx}`}
                type="button"
                onClick={() => {
                  const full = item.address || item.displayName || title
                  const lat = Number(item.coordinate?.lat ?? item.lat)
                  const lon = Number(item.coordinate?.lon ?? item.lon)
                  onChange(
                    full,
                    Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null
                  )
                  setIsOpen(false)
                }}
                className="w-full text-left px-3 py-2.5 hover:bg-blue-50/70 transition-colors border-b last:border-b-0 border-slate-100 flex items-start gap-2.5 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{title}</p>
                  <p className="text-[10.5px] text-slate-500 truncate">{sub}</p>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function EditUpcomingTripDialog({
  open,
  onOpenChange,
  booking,
  onSaved,
}: EditUpcomingTripDialogProps) {
  const currency = booking.currency || "AED"

  const initialStops = useMemo<EditableStop[]>(() => {
    const rawStops =
      booking.rawDetails?.stops ||
      booking.route?.stops ||
      []
    if (!Array.isArray(rawStops)) return []
    return rawStops
      .map((s: any, idx: number) => {
        const addr = String(s?.address || s?.value || s?.name || "").trim()
        const cLat = Number(s?.coord?.lat ?? s?.loc?.coordinate?.lat ?? s?.latitude)
        const cLon = Number(s?.coord?.lon ?? s?.loc?.coordinate?.lon ?? s?.longitude)
        return {
          id: `stop-${idx}-${Date.now()}`,
          address: addr,
          coord: Number.isFinite(cLat) && Number.isFinite(cLon) && cLat !== 0 ? { lat: cLat, lon: cLon } : null,
          waitMin: Math.max(0, Number(s?.waitMin ?? 15)),
        }
      })
      .filter((s) => Boolean(s.address))
  }, [booking])

  const [tripType, setTripType] = useState<"one-way" | "roundtrip" | "shuttle">("one-way")
  const [passengers, setPassengers] = useState<number>(1)
  const [startDate, setStartDate] = useState<string>("")
  const [startTime, setStartTime] = useState<string>("09:00")
  const [endDate, setEndDate] = useState<string>("")
  const [endTime, setEndTime] = useState<string>("13:00")
  const [pickupAddress, setPickupAddress] = useState<string>("")
  const [pickupCoord, setPickupCoord] = useState<CoordPair | null>(null)
  const [dropoffAddress, setDropoffAddress] = useState<string>("")
  const [dropoffCoord, setDropoffCoord] = useState<CoordPair | null>(null)
  const [stops, setStops] = useState<EditableStop[]>([])
  const [notes, setNotes] = useState<string>("")

  const [preview, setPreview] = useState<any>(null)
  const [isPreviewLoading, setIsPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)

  // Hydrate editor whenever dialog opens
  useEffect(() => {
    if (!open || !booking) return
    setTripType(normalizeTripType(booking.rawDetails?.tripType || booking.activityType))
    setPassengers(Math.max(1, Number(booking.totalPax || 1)))
    setStartDate(toLocalDateInput(booking.schedule?.start))
    setStartTime(toLocalTimeInput(booking.schedule?.start))
    setEndDate(toLocalDateInput(booking.schedule?.end || booking.schedule?.start))
    setEndTime(toLocalTimeInput(booking.schedule?.end))
    setPickupAddress(booking.route?.pickup === "Unknown" ? "" : booking.route?.pickup || "")
    setPickupCoord(
      booking.route?.pickupLoc?.lat && booking.route?.pickupLoc?.lng
        ? { lat: booking.route.pickupLoc.lat, lon: booking.route.pickupLoc.lng }
        : null
    )
    setDropoffAddress(booking.route?.destination === "Unknown" ? "" : booking.route?.destination || "")
    setDropoffCoord(
      booking.route?.dropoffLoc?.lat && booking.route?.dropoffLoc?.lng
        ? { lat: booking.route.dropoffLoc.lat, lon: booking.route.dropoffLoc.lng }
        : null
    )
    setStops(initialStops)
    const cleanNotes =
      booking.notes && booking.notes !== "No special instructions or notes provided."
        ? booking.notes
        : booking.rawDetails?.notes || ""
    setNotes(cleanNotes)
    setPreview(null)
    setPreviewError(null)
    setSaveSuccess(false)
  }, [open, booking, initialStops])

  // Live debounced route & fee recalculation preview
  useEffect(() => {
    if (!open || !booking?.id) return
    if (!pickupAddress.trim() || !dropoffAddress.trim() || !startDate) return

    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setIsPreviewLoading(true)
      setPreviewError(null)
      try {
        const res = await fetch(`/api/trips/${encodeURIComponent(booking.id)}/modify`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            mode: "preview",
            tripType,
            passengers,
            startDate,
            startTime,
            endDate: tripType !== "one-way" ? endDate || startDate : startDate,
            endTime: tripType !== "one-way" ? endTime : undefined,
            pickupAddress,
            pickupCoord,
            dropoffAddress,
            dropoffCoord,
            stops: stops
              .filter((s) => s.address.trim().length > 0)
              .map((s) => ({
                address: s.address.trim(),
                coord: s.coord,
                waitMin: s.waitMin,
              })),
            notes,
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          setPreviewError(json?.error || "Unable to calculate updated trip fee.")
        } else {
          setPreview(json)
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setPreviewError("Network timeout while previewing fare adjustment.")
        }
      } finally {
        setIsPreviewLoading(false)
      }
    }, 320)

    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [
    open,
    booking?.id,
    tripType,
    passengers,
    startDate,
    startTime,
    endDate,
    endTime,
    pickupAddress,
    pickupCoord,
    dropoffAddress,
    dropoffCoord,
    stops,
    notes,
  ])

  const handleCommitChanges = async () => {
    if (!booking?.id || isSaving) return
    setIsSaving(true)
    setPreviewError(null)
    try {
      const ctrl = new AbortController()
      const timeout = setTimeout(() => ctrl.abort(), 6000)
      const res = await fetch(`/api/trips/${encodeURIComponent(booking.id)}/modify`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          mode: "commit",
          tripType,
          passengers,
          startDate,
          startTime,
          endDate: tripType !== "one-way" ? endDate || startDate : startDate,
          endTime: tripType !== "one-way" ? endTime : undefined,
          pickupAddress,
          pickupCoord,
          dropoffAddress,
          dropoffCoord,
          stops: stops
            .filter((s) => s.address.trim().length > 0)
            .map((s) => ({
              address: s.address.trim(),
              coord: s.coord,
              waitMin: s.waitMin,
            })),
          notes,
        }),
      })
      clearTimeout(timeout)
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPreviewError(json?.error || "Failed to save trip updates.")
        setIsSaving(false)
        return
      }
      setSaveSuccess(true)
      onSaved()
      setTimeout(() => {
        setIsSaving(false)
        onOpenChange(false)
      }, 650)
    } catch (err: any) {
      setPreviewError(err?.message || "Unable to commit trip modification.")
      setIsSaving(false)
    }
  }

  if (!open) return null

  const fin = preview?.financial
  const feeDelta = Number(fin?.feeDelta ?? 0)
  const hasChanges = Boolean(preview?.hasChanges)
  const minDate = new Date().toISOString().slice(0, 10)

  return (
    <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Top Modal Header */}
        <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-blue-600/20 border border-blue-400/30 flex items-center justify-center text-blue-400">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  Edit Upcoming Trip
                </h2>
                <Badge className="bg-white/10 text-white border-white/20 font-mono text-[10px] font-bold">
                  #{booking.ref}
                </Badge>
              </div>
              <p className="text-xs text-slate-400">
                Update route, stops, date/time, or passenger count with instant OSRM route &amp; fare recalculation.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-slate-50/60">
          {/* LEFT COLUMN: Editable Itinerary & Parameters */}
          <div className="lg:col-span-7 space-y-5">
            {/* Trip Type & Passenger Count */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
                    Trip Type
                  </span>
                  <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1">
                    {(
                      [
                        { id: "one-way", label: "One Way" },
                        { id: "roundtrip", label: "Round Trip" },
                        { id: "shuttle", label: "Shuttle" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTripType(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          tripType === opt.id
                            ? "bg-slate-900 text-white shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
                    Passengers
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPassengers((p) => Math.max(1, p - 1))}
                      className="h-9 w-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <div className="relative w-24">
                      <Users className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <Input
                        type="number"
                        min={1}
                        max={2000}
                        value={passengers}
                        onChange={(e) =>
                          setPassengers(Math.max(1, Math.min(2000, Number(e.target.value) || 1)))
                        }
                        className="h-9 pl-8 text-center font-black text-xs rounded-xl border-slate-200"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPassengers((p) => Math.min(2000, p + 1))}
                      className="h-9 w-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Date & Time Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5 mb-1.5">
                    <Calendar className="w-3 h-3 text-blue-600" />
                    Pickup Date
                  </label>
                  <Input
                    type="date"
                    min={minDate}
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value)
                      if (endDate < e.target.value) setEndDate(e.target.value)
                    }}
                    className="h-10 text-xs font-bold rounded-xl border-slate-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5 mb-1.5">
                    <Clock className="w-3 h-3 text-blue-600" />
                    Pickup Start Time
                  </label>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="h-10 text-xs font-bold rounded-xl border-slate-200"
                  />
                </div>

                {tripType !== "one-way" && (
                  <>
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5 mb-1.5">
                        <Calendar className="w-3 h-3 text-indigo-600" />
                        Return / End Date
                      </label>
                      <Input
                        type="date"
                        min={startDate || minDate}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="h-10 text-xs font-bold rounded-xl border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5 mb-1.5">
                        <Clock className="w-3 h-3 text-indigo-600" />
                        Return / Finish Time
                      </label>
                      <Input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="h-10 text-xs font-bold rounded-xl border-slate-200"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Route & Stops Card */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-blue-600" />
                  Route &amp; Waypoints
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setStops((prev) => [
                      ...prev,
                      { id: `stop-${Date.now()}`, address: "", coord: null, waitMin: 15 },
                    ])
                  }
                  className="h-7 px-2.5 text-[11px] font-bold rounded-lg gap-1 border-blue-200 text-blue-700 hover:bg-blue-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Stop
                </Button>
              </div>

              <GisAddressField
                label="Pickup Location"
                dotColorClass="bg-emerald-500"
                value={pickupAddress}
                placeholder="Search pickup hotel, airport, or curb..."
                countryCode={booking.countryCode}
                city={booking.regionName}
                biasCoord={pickupCoord}
                onChange={(addr, coord) => {
                  setPickupAddress(addr)
                  setPickupCoord(coord)
                }}
              />

              {stops.map((stop, idx) => (
                <div
                  key={stop.id}
                  className="pl-3 border-l-2 border-amber-300 space-y-2 bg-amber-50/40 p-2.5 rounded-r-xl"
                >
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <GisAddressField
                        label={`Intermediate Stop ${idx + 1}`}
                        dotColorClass="bg-amber-500"
                        value={stop.address}
                        placeholder="Enter intermediate stop address..."
                        countryCode={booking.countryCode}
                        city={booking.regionName}
                        biasCoord={stop.coord || pickupCoord}
                        onChange={(addr, coord) =>
                          setStops((prev) =>
                            prev.map((item) =>
                              item.id === stop.id ? { ...item, address: addr, coord } : item
                            )
                          )
                        }
                      />
                    </div>
                    <div className="w-24 shrink-0">
                      <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                        Wait (min)
                      </label>
                      <Input
                        type="number"
                        min={0}
                        max={480}
                        value={stop.waitMin}
                        onChange={(e) =>
                          setStops((prev) =>
                            prev.map((item) =>
                              item.id === stop.id
                                ? { ...item, waitMin: Math.max(0, Number(e.target.value) || 0) }
                                : item
                            )
                          )
                        }
                        className="h-10 text-xs font-bold rounded-xl bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setStops((prev) => prev.filter((item) => item.id !== stop.id))}
                      title="Remove stop"
                      className="h-10 w-9 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              <GisAddressField
                label="Destination Location"
                dotColorClass="bg-blue-600"
                value={dropoffAddress}
                placeholder="Search final destination..."
                countryCode={booking.countryCode}
                city={booking.regionName}
                biasCoord={dropoffCoord || pickupCoord}
                onChange={(addr, coord) => {
                  setDropoffAddress(addr)
                  setDropoffCoord(coord)
                }}
              />
            </div>

            {/* Special Instructions */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
                Special Instructions / Flight &amp; Dispatch Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Flight number, VIP meet-and-greet signage, luggage details..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white resize-none"
              />
            </div>
          </div>

          {/* RIGHT COLUMN: Live Fee Recalculation & Change Log Preview */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Financial Impact Card */}
            <div className="bg-white rounded-2xl border-2 border-slate-900/10 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-black text-slate-900">
                    Updated Fare &amp; Fee Summary
                  </h3>
                </div>
                {isPreviewLoading && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Recalculating...
                  </span>
                )}
              </div>

              {/* Route & Fleet Metrics Bar */}
              {preview?.routeMetrics && (
                <div className="grid grid-cols-2 gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-200/80">
                  <div>
                    <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 block">
                      OSRM Road Distance
                    </span>
                    <span className="text-xs font-black text-slate-900">
                      {preview.routeMetrics.distanceKmAfter} km{" "}
                      <span className="text-[10.5px] font-semibold text-slate-500">
                        (~{preview.routeMetrics.durationMinutesAfter} min)
                      </span>
                    </span>
                  </div>
                  <div>
                    <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 block">
                      Fleet Requirement
                    </span>
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1 truncate">
                      <Bus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      {preview.fleetSummary?.vehicleLabelAfter} ({preview.fleetSummary?.totalSeatsAfter} seats)
                    </span>
                  </div>
                </div>
              )}

              {/* Line-by-line Fare Calculation */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Original Booking Total</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatMoney(fin?.previousTotal ?? booking.price, currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Recalculated Trip Fare</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatMoney(fin?.newBaseFare ?? booking.price, currency)}
                  </span>
                </div>

                {Boolean(fin?.isShortNotice && fin?.shortNoticeAmendmentFee > 0) && (
                  <div className="flex items-center justify-between text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                    <span className="font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Short-Notice Amendment (&lt;24h)
                    </span>
                    <span className="font-mono font-black">
                      +{formatMoney(fin.shortNoticeAmendmentFee, currency)}
                    </span>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-black text-slate-900">New Trip Total</span>
                  <span className="text-xl font-black text-slate-950 tracking-tight font-mono">
                    {formatMoney(fin?.newTotal ?? booking.price, currency)}
                  </span>
                </div>

                {/* Net Fee Delta Pill */}
                <div
                  className={`p-3 rounded-xl border flex items-center justify-between ${
                    feeDelta > 0.01
                      ? "bg-amber-50/90 border-amber-200 text-amber-900"
                      : feeDelta < -0.01
                      ? "bg-emerald-50/90 border-emerald-200 text-emerald-900"
                      : "bg-slate-100/80 border-slate-200 text-slate-700"
                  }`}
                >
                  <span className="text-[11px] font-black uppercase tracking-wider">
                    {feeDelta > 0.01
                      ? "Additional Fee Due"
                      : feeDelta < -0.01
                      ? "Account Fare Credit"
                      : "Fee Difference"}
                  </span>
                  <span className="font-mono text-sm font-black">
                    {feeDelta > 0.01
                      ? `+${formatMoney(feeDelta, currency)}`
                      : feeDelta < -0.01
                      ? `-${formatMoney(Math.abs(feeDelta), currency)}`
                      : `${formatMoney(0, currency)} (No Change)`}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Audit Diff Preview */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex-1 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  Audit Log Changes ({preview?.changes?.length || 0})
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Logged on Client &amp; SuperAdmin
                </span>
              </div>

              {hasChanges ? (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {preview.changes.map((ch: any, i: number) => (
                    <div
                      key={`${ch.field}-${i}`}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1"
                    >
                      <span className="text-[10px] font-black uppercase tracking-wider text-blue-700 block">
                        {ch.label}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="line-through text-slate-400 truncate max-w-[180px]">
                          {ch.before}
                        </span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-bold text-slate-900 truncate max-w-[200px]">
                          {ch.after}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Edit any route, stop, schedule, or passenger count on the left to preview the exact fare update before confirming.
                </p>
              )}
            </div>

            {previewError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{previewError}</span>
              </div>
            )}

            {saveSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>Trip updated &amp; recorded in Audit Log History!</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500 font-medium">
            All modifications immediately notify your assigned Fleet Operator and record an immutable receipt in <strong>Log History</strong>.
          </p>
          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
              className="rounded-xl font-bold text-xs h-10 px-4 cursor-pointer"
            >
              Discard
            </Button>
            <Button
              type="button"
              onClick={handleCommitChanges}
              disabled={!hasChanges || isSaving || isPreviewLoading || Boolean(previewError)}
              className="rounded-xl font-black text-xs h-10 px-5 bg-blue-600 hover:bg-blue-700 text-white gap-2 shadow-sm cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving &amp; Updating Fee...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirm &amp; Update Trip
                  {hasChanges && Math.abs(feeDelta) > 0.01
                    ? ` (${feeDelta > 0 ? "+" : "-"}${formatMoney(Math.abs(feeDelta), currency)})`
                    : ""}
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
