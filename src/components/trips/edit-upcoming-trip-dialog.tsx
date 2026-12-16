"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  FileText,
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

interface BaselineSnapshot {
  tripType: "one-way" | "roundtrip" | "shuttle"
  passengers: number
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  pickupAddress: string
  dropoffAddress: string
  stopsSig: string
  stopsDisplay: string
  notes: string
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

function toLocalDateInput(iso?: string, explicitDate?: string): string {
  if (explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate.trim())) {
    return explicitDate.trim()
  }
  if (!iso) return new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
  const directMatch = String(iso).match(/^(\d{4}-\d{2}-\d{2})/)
  if (directMatch && !String(iso).endsWith("Z") && !/[+-]\d{2}:?\d{2}$/.test(String(iso))) {
    return directMatch[1]
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

function normalizeExplicitTime24(raw?: string): string | null {
  if (!raw || !String(raw).trim()) return null
  const t = String(raw).trim()
  const ampm = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i)
  if (ampm) {
    let h = parseInt(ampm[1], 10)
    const m = ampm[2]
    const mer = ampm[3].toUpperCase()
    if (mer === "PM" && h < 12) h += 12
    if (mer === "AM" && h === 12) h = 0
    return `${String(h).padStart(2, "0")}:${m}`
  }
  const h24 = t.match(/^(\d{1,2}):(\d{2})/)
  if (h24) {
    return `${String(Math.min(23, Math.max(0, parseInt(h24[1], 10)))).padStart(2, "0")}:${h24[2]}`
  }
  return null
}

function toLocalTimeInput(iso?: string, explicitTime?: string, fallback = "09:00"): string {
  const normExplicit = normalizeExplicitTime24(explicitTime)
  if (normExplicit) return normExplicit
  if (!iso) return fallback
  const wallMatch = String(iso).match(/T(\d{2}:\d{2})/)
  if (wallMatch && !String(iso).endsWith("Z") && !/[+-]\d{2}:?\d{2}$/.test(String(iso))) {
    return wallMatch[1]
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return fallback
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

function formatTripTypeDisplay(slug: string): string {
  if (slug === "roundtrip") return "Round Trip"
  if (slug === "shuttle") return "Shuttle"
  return "One Way"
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
    }, 160)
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
  const router = useRouter()
  const currency = booking.currency || "AED"

  const [tripType, setTripType] = useState<"one-way" | "roundtrip" | "shuttle">("one-way")
  const [passengers, setPassengers] = useState<number>(1)
  const [startDate, setStartDate] = useState<string>("")
  const [startTime, setStartTime] = useState<string>("09:00")
  const [endDate, setEndDate] = useState<string>("")
  const [endTime, setEndTime] = useState<string>("10:30")
  const [endScheduleEdited, setEndScheduleEdited] = useState<boolean>(false)
  const [pickupAddress, setPickupAddress] = useState<string>("")
  const [pickupCoord, setPickupCoord] = useState<CoordPair | null>(null)
  const [dropoffAddress, setDropoffAddress] = useState<string>("")
  const [dropoffCoord, setDropoffCoord] = useState<CoordPair | null>(null)
  const [stops, setStops] = useState<EditableStop[]>([])
  const [notes, setNotes] = useState<string>("")

  const [baseline, setBaseline] = useState<BaselineSnapshot | null>(null)
  const hydratedSessionKeyRef = useRef<string | null>(null)

  const [preview, setPreview] = useState<any>(null)
  const [isPreviewLoading, setIsPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [committedResult, setCommittedResult] = useState<any>(null)
  const [copiedRef, setCopiedRef] = useState(false)

  // Hydrate strictly ONCE when dialog opens for a booking — NEVER wipe user edits on background realtime refreshes!
  useEffect(() => {
    if (!open) {
      hydratedSessionKeyRef.current = null
      return
    }
    if (!booking?.id) return
    const sessionKey = `${booking.id}`
    if (hydratedSessionKeyRef.current === sessionKey) {
      return
    }
    hydratedSessionKeyRef.current = sessionKey

    const rawDetails = booking.rawDetails || {}
    const initTripType = normalizeTripType(rawDetails.tripType || booking.activityType)
    const initPax = Math.max(1, Number(booking.totalPax || rawDetails.passengers || 1))
    const initStartDate = toLocalDateInput(
      booking.schedule?.start,
      rawDetails.startDate || rawDetails.date || rawDetails.pickupDate
    )
    const initStartTime = toLocalTimeInput(
      booking.schedule?.start,
      rawDetails.startTime || rawDetails.time || rawDetails.pickupTime,
      "09:00"
    )
    const explicitEndDate =
      rawDetails.endDate ||
      rawDetails.multiDayStore?.[0]?.dateStr ||
      rawDetails.estFinishDate ||
      initStartDate
    const explicitEndTime =
      rawDetails.endTime ||
      rawDetails.multiDayStore?.[0]?.endTime ||
      rawDetails.estFinishTime ||
      undefined
    const initEndDate = toLocalDateInput(
      booking.schedule?.end || booking.schedule?.start,
      explicitEndDate
    )
    const initEndTime = toLocalTimeInput(
      booking.schedule?.end,
      explicitEndTime,
      "11:00"
    )
    const initPickup = booking.route?.pickup === "Unknown" ? "" : (booking.route?.pickup || "").trim()
    const initDropoff =
      booking.route?.destination === "Unknown" ? "" : (booking.route?.destination || "").trim()

    const rawStops = Array.isArray(rawDetails.stops)
      ? rawDetails.stops
      : Array.isArray(booking.route?.stops)
        ? booking.route.stops
        : []
    const parsedStops: EditableStop[] = rawStops
      .map((s: any, idx: number) => {
        const addr = String(s?.address || s?.value || s?.loc?.address || s?.name || "").trim()
        const cLat = Number(s?.coord?.lat ?? s?.loc?.coordinate?.lat ?? s?.latitude)
        const cLon = Number(s?.coord?.lon ?? s?.loc?.coordinate?.lon ?? s?.longitude)
        return {
          id: `stop-init-${idx}-${Date.now()}`,
          address: addr,
          coord:
            Number.isFinite(cLat) && Number.isFinite(cLon) && (cLat !== 0 || cLon !== 0)
              ? { lat: cLat, lon: cLon }
              : null,
          waitMin: Math.max(0, Number(s?.waitMin ?? s?.stopDurationMin ?? 15)),
        }
      })
      .filter((s: EditableStop) => Boolean(s.address))

    const initNotes =
      booking.notes && booking.notes !== "No special instructions or notes provided."
        ? booking.notes.trim()
        : String(rawDetails.notes || rawDetails.specialInstructions || "").trim()

    setTripType(initTripType)
    setPassengers(initPax)
    setStartDate(initStartDate)
    setStartTime(initStartTime)
    setEndDate(initEndDate)
    setEndTime(initEndTime)
    setEndScheduleEdited(false)
    setPickupAddress(initPickup)
    setPickupCoord(
      booking.route?.pickupLoc?.lat && booking.route?.pickupLoc?.lng
        ? { lat: booking.route.pickupLoc.lat, lon: booking.route.pickupLoc.lng }
        : null
    )
    setDropoffAddress(initDropoff)
    setDropoffCoord(
      booking.route?.dropoffLoc?.lat && booking.route?.dropoffLoc?.lng
        ? { lat: booking.route.dropoffLoc.lat, lon: booking.route.dropoffLoc.lng }
        : null
    )
    setStops(parsedStops)
    setNotes(initNotes)

    setBaseline({
      tripType: initTripType,
      passengers: initPax,
      startDate: initStartDate,
      startTime: initStartTime,
      endDate: initEndDate,
      endTime: initEndTime,
      pickupAddress: initPickup,
      dropoffAddress: initDropoff,
      stopsSig: parsedStops.map((s) => `${s.address.toLowerCase()}@${s.waitMin}`).join("||"),
      stopsDisplay:
        parsedStops.length > 0
          ? parsedStops.map((s) => `${s.address.split(",")[0]} (${s.waitMin}m)`).join(" → ")
          : "Direct (0 stops)",
      notes: initNotes,
    })

    setPreview(null)
    setPreviewError(null)
    setIsSaving(false)
    setCommittedResult(null)
  }, [open, booking])

  const validFilledStops = useMemo(
    () => stops.filter((s) => s.address.trim().length > 0),
    [stops]
  )
  const hasBlankIncompleteStop = useMemo(
    () => stops.some((s) => s.address.trim().length === 0),
    [stops]
  )

  // Instant deterministic client-side diff so the Confirm button & Audit Log preview respond at 0ms
  const localChanges = useMemo(() => {
    if (!baseline) return []
    const list: Array<{ field: string; label: string; before: string; after: string }> = []
    if (pickupAddress.trim() && pickupAddress.trim() !== baseline.pickupAddress) {
      list.push({
        field: "pickup_location",
        label: "Pickup Location",
        before: baseline.pickupAddress || "Origin",
        after: pickupAddress.trim(),
      })
    }
    if (dropoffAddress.trim() && dropoffAddress.trim() !== baseline.dropoffAddress) {
      list.push({
        field: "dropoff_location",
        label: "Destination Location",
        before: baseline.dropoffAddress || "Destination",
        after: dropoffAddress.trim(),
      })
    }
    const currentStopsSig = validFilledStops
      .map((s) => `${s.address.trim().toLowerCase()}@${s.waitMin}`)
      .join("||")
    if (currentStopsSig !== baseline.stopsSig) {
      list.push({
        field: "stops",
        label: "Intermediate Stops",
        before: baseline.stopsDisplay,
        after:
          validFilledStops.length > 0
            ? validFilledStops
                .map((s) => `${s.address.trim().split(",")[0]} (${s.waitMin}m)`)
                .join(" → ")
            : "Direct (0 stops)",
      })
    }
    if (startDate !== baseline.startDate || startTime !== baseline.startTime) {
      list.push({
        field: "pickup_date",
        label: "Pickup Schedule",
        before: `${baseline.startDate} · ${baseline.startTime}`,
        after: `${startDate} · ${startTime}`,
      })
    }
    if (
      tripType !== "one-way" &&
      endScheduleEdited &&
      (endDate !== baseline.endDate || endTime !== baseline.endTime)
    ) {
      list.push({
        field: "end_time",
        label: "Return / Finish Time",
        before: `${baseline.endDate} · ${baseline.endTime}`,
        after: `${endDate} · ${endTime}`,
      })
    }
    if (passengers !== baseline.passengers) {
      list.push({
        field: "passengers",
        label: "Passengers",
        before: `${baseline.passengers} Pax`,
        after: `${passengers} Pax`,
      })
    }
    if (tripType !== baseline.tripType) {
      list.push({
        field: "trip_type",
        label: "Trip Type",
        before: formatTripTypeDisplay(baseline.tripType),
        after: formatTripTypeDisplay(tripType),
      })
    }
    if (notes.trim() !== baseline.notes) {
      list.push({
        field: "notes",
        label: "Special Instructions",
        before: baseline.notes || "None",
        after: notes.trim() || "None",
      })
    }
    return list
  }, [
    baseline,
    pickupAddress,
    dropoffAddress,
    validFilledStops,
    startDate,
    startTime,
    endDate,
    endTime,
    endScheduleEdited,
    passengers,
    tripType,
    notes,
  ])

  // Live debounced route & SuperAdmin Go Rate Engine recalculation preview
  useEffect(() => {
    if (!open || !booking?.id || committedResult) return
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
            endScheduleEdited,
            pickupAddress: pickupAddress.trim(),
            pickupCoord,
            dropoffAddress: dropoffAddress.trim(),
            dropoffCoord,
            stops: validFilledStops.map((s) => ({
              address: s.address.trim(),
              coord: s.coord,
              waitMin: s.waitMin,
            })),
            notes: notes.trim(),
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
          setPreviewError("Unable to reach rate calculator. You can still confirm to compute on save.")
        }
      } finally {
        setIsPreviewLoading(false)
      }
    }, 240)

    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [
    open,
    booking?.id,
    committedResult,
    tripType,
    passengers,
    startDate,
    startTime,
    endDate,
    endTime,
    endScheduleEdited,
    pickupAddress,
    pickupCoord,
    dropoffAddress,
    dropoffCoord,
    validFilledStops,
    notes,
  ])

  const handleCommitChanges = async () => {
    if (!booking?.id || isSaving) return

    if (hasBlankIncompleteStop) {
      setPreviewError(
        "Please enter an address for your added Intermediate Stop (or click the trash icon to remove the blank stop) before confirming."
      )
      return
    }

    setIsSaving(true)
    setPreviewError(null)
    try {
      const ctrl = new AbortController()
      const timeout = setTimeout(() => ctrl.abort(), 15000)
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
          endScheduleEdited,
          pickupAddress: pickupAddress.trim(),
          pickupCoord,
          dropoffAddress: dropoffAddress.trim(),
          dropoffCoord,
          stops: validFilledStops.map((s) => ({
            address: s.address.trim(),
            coord: s.coord,
            waitMin: s.waitMin,
          })),
          notes: notes.trim(),
        }),
      })
      clearTimeout(timeout)
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPreviewError(json?.error || "Failed to save trip updates.")
        setIsSaving(false)
        return
      }

      setCommittedResult(json)
      setIsSaving(false)
      onSaved()
    } catch (err: any) {
      const msg =
        err?.name === "AbortError"
          ? "Request timed out while saving modifications. Please click Confirm & Update Trip again."
          : err?.message || "Unable to commit trip modification."
      setPreviewError(msg)
      setIsSaving(false)
    }
  }

  if (!open) return null

  // ─── POST-COMMIT UPDATED BOOKING CONFIRMATION VIEW ──────────────────────────
  if (committedResult?.committed) {
    const sum = committedResult.updatedSummary || {}
    const finCommitted = committedResult.financial || {}
    const delta = Number(finCommitted.feeDelta ?? sum.feeDelta ?? 0)
    const amendmentRef = String(
      committedResult.amendmentRef || sum.amendmentRef || `${booking.ref}-R1`
    )

    const handleCopyAmendment = () => {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(amendmentRef).catch(() => {})
        setCopiedRef(true)
        setTimeout(() => setCopiedRef(false), 2000)
      }
    }

    return (
      <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200">
          {/* Dark Aviation Confirmation Header */}
          <div className="px-6 py-5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400 shrink-0">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-black tracking-tight">
                    Updated Booking Confirmed
                  </h2>
                  <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    OK to Board
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Your updated itinerary &amp; revised E-Ticket have been generated and saved to your account.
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

          <div className="p-6 space-y-5 bg-slate-50/60">
            {/* PNR & Updated Confirmation Reference Banner */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 block">
                  Booking Reference (PNR)
                </span>
                <span className="font-mono text-base font-black text-slate-900 mt-0.5 block">
                  #{sum.bookingRef || booking.ref}
                </span>
              </div>
              <div className="bg-blue-50/80 rounded-2xl border border-blue-200 p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-blue-700 block">
                    Updated Confirmation Ref
                  </span>
                  <span className="font-mono text-base font-black text-blue-950 mt-0.5 block">
                    {amendmentRef}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAmendment}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedRef ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            {/* Updated Route, Stops & Fleet Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2 text-xs font-black text-slate-900">
                  <Bus className="w-4 h-4 text-blue-600" />
                  <span>{sum.fleetLabel || "Reserved Fleet"}</span>
                  <span className="text-slate-400">&bull;</span>
                  <span>{sum.passengers || passengers} Pax</span>
                  <span className="text-slate-400">&bull;</span>
                  <span>{sum.tripTypeLabel || formatTripTypeDisplay(tripType)}</span>
                </div>
                <span className="text-[11px] font-bold text-slate-600">
                  {sum.scheduleDisplay}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 shrink-0" />
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                      Pickup
                    </span>
                    <span className="font-bold text-slate-900">{sum.pickupAddress || pickupAddress}</span>
                  </div>
                </div>

                {Array.isArray(sum.stops) &&
                  sum.stops.map((st: any, idx: number) => (
                    <div key={idx} className="flex items-start gap-2.5 pl-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 mt-1 shrink-0" />
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 block">
                          Intermediate Stop {idx + 1} ({st.waitMin ?? 15} min wait)
                        </span>
                        <span className="font-bold text-slate-900">{st.address}</span>
                      </div>
                    </div>
                  ))}

                <div className="flex items-start gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 mt-1 shrink-0" />
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                      Destination
                    </span>
                    <span className="font-bold text-slate-900">{sum.dropoffAddress || dropoffAddress}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Financial Settlement Summary */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Original Booking Amount</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMoney(
                    finCommitted.originalBookingAmount ?? finCommitted.previousTotal ?? booking.price,
                    currency
                  )}
                </span>
              </div>
              {Number(finCommitted.originalBookingAmount || 0) > 0 &&
                Math.abs(
                  Number(finCommitted.previousTotal || 0) - Number(finCommitted.originalBookingAmount || 0)
                ) > 0.01 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Previously Settled Total</span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatMoney(finCommitted.previousTotal ?? booking.price, currency)}
                    </span>
                  </div>
                )}
              <div className="flex items-center justify-between text-slate-600">
                <span>Base Vehicle Charter ({sum.fleetLabel || "Reserved Fleet"})</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMoney(
                    finCommitted.baseVehicleCharterGross ??
                      finCommitted.vehicleCostAfter ??
                      finCommitted.newBaseFare ??
                      booking.price,
                    currency
                  )}
                </span>
              </div>
              {Number(finCommitted.intermediateStopChargeGross || 0) > 0 && (
                <div className="flex items-center justify-between text-amber-800">
                  <span className="font-semibold">
                    Intermediate Stops &amp; Route Detour ({Array.isArray(sum.stops) ? sum.stops.length : 1} stop)
                  </span>
                  <span className="font-mono font-bold">
                    +{formatMoney(finCommitted.intermediateStopChargeGross, currency)}
                  </span>
                </div>
              )}
              {Number(finCommitted.passengerChargeGross || 0) > 0 && (
                <div className="flex items-center justify-between text-indigo-700">
                  <span className="font-semibold">
                    Additional Passenger / Capacity Adjustment ({sum.passengers || passengers} Pax)
                  </span>
                  <span className="font-mono font-bold">
                    {finCommitted.passengerChargeGross > 0 ? "+" : ""}
                    {formatMoney(finCommitted.passengerChargeGross, currency)}
                  </span>
                </div>
              )}
              {Array.isArray(finCommitted.additionalServices) &&
                finCommitted.additionalServices.map((svc: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between text-blue-700">
                    <span className="font-semibold">{svc.label}</span>
                    <span className="font-mono font-bold">
                      +{formatMoney(svc.grossAmount ?? 0, currency)}
                    </span>
                  </div>
                ))}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="text-sm font-black text-slate-900">Revised Booking Total</span>
                <span className="font-mono text-lg font-black text-emerald-700">
                  {formatMoney(finCommitted.newTotal ?? sum.newTotal ?? booking.price, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>Incremental Payment Settlement (No Duplicate Charge)</span>
                <span className="font-mono">
                  {delta > 0.01
                    ? `+${formatMoney(delta, currency)} Charged (Delta Only)`
                    : delta < -0.01
                      ? `-${formatMoney(Math.abs(delta), currency)} Credited to Account`
                      : `${formatMoney(0, currency)} (Already Settled in Full)`}
                </span>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false)
                router.push(`/booking-success/${encodeURIComponent(booking.id)}`)
              }}
              className="rounded-xl font-bold text-xs h-10 px-4 gap-1.5 w-full sm:w-auto cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              View Updated E-Ticket Pass
            </Button>
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-xl font-black text-xs h-10 px-5 bg-slate-950 hover:bg-slate-800 text-white gap-1.5 w-full sm:w-auto cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Done — View Updated Booking
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const fin = preview?.financial
  const feeDelta = Number(fin?.feeDelta ?? 0)
  const displayedChanges =
    Array.isArray(preview?.changes) && preview.changes.length > 0
      ? preview.changes
      : localChanges
  const hasChanges = displayedChanges.length > 0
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
                        onChange={(e) => {
                          setEndDate(e.target.value)
                          setEndScheduleEdited(true)
                        }}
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
                        onChange={(e) => {
                          setEndTime(e.target.value)
                          setEndScheduleEdited(true)
                        }}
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
                        onChange={(addr, coord) => {
                          if (previewError) setPreviewError(null)
                          setStops((prev) =>
                            prev.map((item) =>
                              item.id === stop.id ? { ...item, address: addr, coord } : item
                            )
                          )
                        }}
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
                      onClick={() => {
                        if (previewError) setPreviewError(null)
                        setStops((prev) => prev.filter((item) => item.id !== stop.id))
                      }}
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
                  <span className="font-medium">Original Booking Amount</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatMoney(
                      fin?.originalBookingAmount ??
                        booking.rawDetails?.originalBookingAmount ??
                        fin?.previousTotal ??
                        booking.price,
                      currency
                    )}
                  </span>
                </div>

                {fin?.originalBookingAmount &&
                  Math.abs(Number(fin.previousTotal || 0) - Number(fin.originalBookingAmount || 0)) >
                    0.01 && (
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="font-medium">Current Settled Booking Total</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatMoney(fin.previousTotal, currency)}
                      </span>
                    </div>
                  )}

                <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 p-3 space-y-2">
                  <div className="flex items-center justify-between text-slate-700">
                    <span className="font-semibold">
                      Base Vehicle Charter ({preview?.fleetSummary?.vehicleLabelAfter || "Reserved Fleet"})
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatMoney(
                        fin?.baseVehicleCharterGross ??
                          fin?.vehicleCostAfter ??
                          fin?.newBaseFare ??
                          booking.price,
                        currency
                      )}
                    </span>
                  </div>

                  {(Number(fin?.intermediateStopChargeGross || 0) > 0 || validFilledStops.length > 0) && (
                    <div className="flex items-center justify-between text-amber-800">
                      <span className="font-semibold">
                        Intermediate Stops ({validFilledStops.length}{" "}
                        {validFilledStops.length === 1 ? "stop" : "stops"} &middot;{" "}
                        {validFilledStops.reduce((s, x) => s + Number(x.waitMin || 15), 0)}m wait)
                      </span>
                      <span className="font-mono font-bold">
                        +{formatMoney(fin?.intermediateStopChargeGross ?? 0, currency)}
                      </span>
                    </div>
                  )}

                  {(baseline && passengers !== baseline.passengers) ||
                  Number(fin?.passengerChargeGross || 0) !== 0 ? (
                    <div className="flex items-center justify-between text-indigo-700">
                      <span className="font-semibold">
                        Passengers ({baseline?.passengers ?? passengers} &rarr; {passengers} Pax)
                      </span>
                      <span className="font-mono font-bold">
                        {Number(fin?.passengerChargeGross || 0) > 0.01
                          ? `+${formatMoney(fin.passengerChargeGross, currency)}`
                          : Number(fin?.passengerChargeGross || 0) < -0.01
                            ? `-${formatMoney(Math.abs(fin.passengerChargeGross), currency)}`
                            : `Included (${passengers}/${preview?.fleetSummary?.totalSeatsAfter || passengers} seats)`}
                      </span>
                    </div>
                  ) : null}

                  {Array.isArray(fin?.additionalServices) &&
                    fin.additionalServices.map((svc: any, idx: number) => (
                      <div key={idx} className="flex items-center justify-between text-blue-700">
                        <span className="font-semibold">{svc.label}</span>
                        <span className="font-mono font-bold">
                          +{formatMoney(svc.grossAmount ?? 0, currency)}
                        </span>
                      </div>
                    ))}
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
                  <span className="text-sm font-black text-slate-900">Revised Booking Total</span>
                  <span className="text-xl font-black text-slate-950 tracking-tight font-mono">
                    {formatMoney(fin?.newTotal ?? booking.price, currency)}
                  </span>
                </div>

                {/* Checkout & Payment Delta Settlement Box (Zero Duplicate Charge Guarantee) */}
                <div
                  className={`p-3 rounded-xl border space-y-1.5 ${
                    feeDelta > 0.01
                      ? "bg-amber-50/90 border-amber-200 text-amber-900"
                      : feeDelta < -0.01
                        ? "bg-emerald-50/90 border-emerald-200 text-emerald-900"
                        : "bg-slate-100/80 border-slate-200 text-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider">
                      {feeDelta > 0.01
                        ? "Checkout Balance Due (Delta Only)"
                        : feeDelta < -0.01
                          ? "Account Fare Credit"
                          : "Payment Difference"}
                    </span>
                    <span className="font-mono text-sm font-black">
                      {feeDelta > 0.01
                        ? `+${formatMoney(feeDelta, currency)}`
                        : feeDelta < -0.01
                          ? `-${formatMoney(Math.abs(feeDelta), currency)}`
                          : `${formatMoney(0, currency)} (No Extra Charge)`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] opacity-85">
                    <span>
                      Already Paid: <strong>{formatMoney(fin?.previousTotal ?? booking.price, currency)}</strong>
                    </span>
                    <span className="font-bold">No Duplicate Charge</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Audit Diff Preview */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex-1 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  Audit Log Changes ({displayedChanges.length})
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Logged on Client &amp; SuperAdmin
                </span>
              </div>

              {hasChanges ? (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {displayedChanges.map((ch: any, i: number) => (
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
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500 font-medium">
            All modifications immediately notify your assigned Fleet Operator, issue an updated confirmation reference, and record an immutable receipt in <strong>Log History</strong>.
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
              disabled={(!hasChanges && !hasBlankIncompleteStop) || isSaving}
              className="rounded-xl font-black text-xs h-10 px-5 bg-blue-600 hover:bg-blue-700 text-white gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Confirming Updated Booking...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirm &amp; Update Trip
                  {hasChanges && !isPreviewLoading && Math.abs(feeDelta) > 0.01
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
