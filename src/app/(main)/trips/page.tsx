"use client"

import * as React from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Car, MapPin, Clock, Phone, Star, CalendarDays, XCircle, CheckCircle2,
  Loader2, RotateCcw, FileDown, LayoutGrid, List, AlertTriangle,
  ChevronLeft, ChevronRight, MoreHorizontal, FileText, Edit, Trash2,
  Search, ExternalLink, ShieldCheck, User, Users, ArrowRight, ArrowLeftRight, Repeat
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { createClient } from "@/lib/supabase/client"
import { useClientRealtime } from "@/lib/realtime-client"
import { useRouter } from "next/navigation"
import { resolveTripSchedule, resolveBookingLifecycleState } from "@/lib/schedule-utils"
import { computeOptionPricingBreakdown } from "@/lib/additional-services-pricing"
import {
  convertCurrencyAmount,
  getCachedAccountPreferredCurrency,
  normalizePreferredCurrencyCode,
  setCachedAccountPreferredCurrency,
} from "@/lib/currency-preferences"
import {
  CLIENT_CANCELLATION_REASONS,
  resolveClientCancellationSubmission,
  extractBookingCancellationReason,
} from "@/lib/cancellation-reasons"
import {
  normalizeAssignedDriver,
  normalizeAssignedVehicle,
  type AssignedDriverInfo,
  type AssignedVehicleInfo,
} from "@/lib/assigned-fleet-info"

type BusHolaTripTypeCode = "one-way" | "round-trip" | "shuttle"

type Booking = {
  id: string
  ref: string
  brandCode: string
  vehicle: string
  tripTypeCode: BusHolaTripTypeCode
  tripTypeLabel: "One Way" | "Round Trip" | "Shuttle"
  passengers: number
  driver?: { name: string; firstName: string; lastName: string; phone: string; rating: number; plate: string }
  assignedVehicles?: AssignedVehicleInfo[]
  assignedDrivers?: AssignedDriverInfo[]
  operator?: { name: string; phone: string }
  from: string
  to: string
  date: string
  time: string
  finishBadge?: string
  price: string
  rawPrice: number
  status: "upcoming" | "in_progress" | "completed" | "cancelled"
  canCancel?: boolean
  scheduleState?: { label: string; color: string }
  cancellationReason?: string
  refundStatus?: string
  dbRow?: any
  rawDetails?: any
}

const statusConfig: Record<string, { label: string; color: string; icon: any }> = {
  upcoming: { label: "Upcoming", color: "bg-blue-100 text-blue-700 border-blue-200", icon: CalendarDays },
  in_progress: { label: "In Progress", color: "bg-emerald-100 text-emerald-700 border-emerald-200", icon: Loader2 },
  completed: { label: "Completed", color: "bg-slate-100 text-slate-600 border-slate-200", icon: CheckCircle2 },
  cancelled: { label: "Cancelled", color: "bg-rose-100 text-rose-600 border-rose-200", icon: XCircle },
}

function formatPrice(amount: number | string | undefined, currency?: string): string {
  const num = Number(amount) || 0
  const curr = (currency || 'EUR').toUpperCase()
  const sym = curr === 'EUR' ? '€' : curr === 'USD' ? '$' : curr === 'GBP' ? '£' : `${curr} `
  return `${sym}${num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

function resolveBusHolaTripType(rawTrip?: string | null, details?: any): {
  code: BusHolaTripTypeCode
  label: "One Way" | "Round Trip" | "Shuttle"
} {
  const norm = String(
    rawTrip || details?.tripType || details?.trip_type || details?.option?.tripType || "one-way"
  )
    .toLowerCase()
    .replace(/[_\s]+/g, "-")

  if (norm.includes("shuttle")) {
    return { code: "shuttle", label: "Shuttle" }
  }
  if (
    norm.includes("round") ||
    norm.includes("multi") ||
    (Array.isArray(details?.multiDayStore) && details.multiDayStore.length > 1)
  ) {
    return { code: "round-trip", label: "Round Trip" }
  }
  return { code: "one-way", label: "One Way" }
}

function resolveBookingPassengers(row: any, details?: any, tripTypeCode?: BusHolaTripTypeCode): number {
  const directPax = Number(
    row?.passengers ?? details?.passengers ?? details?.passengerCount ?? details?.pax ?? 0
  )
  const optionSeats = Number(details?.option?.totalSeats ?? details?.option?.seats ?? 0)
  const shuttleVehs = Number(details?.shuttleVehicles ?? 0)

  if (tripTypeCode === "shuttle" && shuttleVehs > 0 && directPax === shuttleVehs && optionSeats > directPax) {
    return optionSeats
  }
  if (directPax > 0) return directPax
  if (optionSeats > 0) return optionSeats
  return 1
}

function TripTypeAndPassengersPills({ b }: { b: Booking }) {
  const isBusHola = b.brandCode !== "tourshola"
  const tripPillStyle =
    b.tripTypeCode === "shuttle"
      ? "bg-purple-50 text-purple-700 border-purple-200"
      : b.tripTypeCode === "round-trip"
        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
        : "bg-slate-100 text-slate-700 border-slate-200"

  const TripIcon =
    b.tripTypeCode === "shuttle"
      ? Repeat
      : b.tripTypeCode === "round-trip"
        ? ArrowLeftRight
        : ArrowRight

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {isBusHola && (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border shrink-0 ${tripPillStyle}`}
        >
          <TripIcon className="w-3 h-3 shrink-0" />
          <span>{b.tripTypeLabel}</span>
        </span>
      )}
      {b.passengers > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-slate-50 text-slate-700 border border-slate-200 shrink-0">
          <Users className="w-3 h-3 text-slate-500 shrink-0" />
          <span>
            {b.passengers} {b.passengers === 1 ? "Passenger" : "Passengers"}
          </span>
        </span>
      )}
    </div>
  )
}

export default function TripsPage() {
  const router = useRouter()
  const [bookings, setBookings] = React.useState<Booking[]>([])
  const [loading, setLoading] = React.useState(true)
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("list")
  const [cancellingId, setCancellingId] = React.useState<string | null>(null)
  const [isCancelling, setIsCancelling] = React.useState(false)
  const [cancelReasonCode, setCancelReasonCode] = React.useState<string>("")
  const [cancelOtherReason, setCancelOtherReason] = React.useState<string>("")
  const [cancelModalError, setCancelModalError] = React.useState<string | null>(null)
  const [searchQuery, setSearchQuery] = React.useState("")
  const [brandFilter, setBrandFilter] = React.useState<"all" | "bushola" | "tourshola">("all")
  const [currentUser, setCurrentUser] = React.useState<any>(null)
  const [guestLookupRef, setGuestLookupRef] = React.useState("")
  const [isLookingUp, setIsLookingUp] = React.useState(false)

  const confirmCancellation = async () => {
    if (!cancellingId) return
    const validation = resolveClientCancellationSubmission(cancelReasonCode, cancelOtherReason)
    if (!validation.valid) {
      setCancelModalError(validation.error || "Please select a cancellation reason.")
      return
    }
    setIsCancelling(true)
    setCancelModalError(null)
    try {
      const targetBooking = bookings.find(b => b.id === cancellingId)
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`

      const res = await fetch('/api/client-records', {
        method: 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          bookingId: cancellingId,
          bookingRef: targetBooking?.ref,
          action: 'cancel',
          reasonCode: validation.reasonCode,
          reasonLabel: validation.reasonLabel,
          customReason: validation.customReason,
          reason: validation.finalReason,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        setCancelModalError(payload?.error || 'Failed to cancel booking.')
        return
      }
      setBookings(prev =>
        prev.map(b =>
          b.id === cancellingId
            ? { ...b, status: 'cancelled', canCancel: false, cancellationReason: validation.finalReason }
            : b
        )
      )
      setCancellingId(null)
      setCancelReasonCode("")
      setCancelOtherReason("")
    } catch (e: any) {
      setCancelModalError(e?.message || "Cancellation failed")
    } finally {
      setIsCancelling(false)
    }
  }

  const loadBookings = React.useCallback(async () => {
    try {
      setLoading(true)
      const supabase = createClient()

      // Fetch session or user (including HTTP-only .transhola.com session cookie via /api/auth/me)
      const { data: { session } } = await supabase.auth.getSession()
      let user: any = session?.user || (await supabase.auth.getUser()).data.user
      let activeAccountCurrency: string | null = getCachedAccountPreferredCurrency()
      try {
        const meRes = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
        if (meRes.ok) {
          const meJson = await meRes.json()
          if (meJson?.authenticated && meJson?.user) {
            user = meJson.user
            const prefCurr =
              meJson.preferredCurrency ||
              meJson.profile?.preferences?.preferredCurrency ||
              meJson.user?.user_metadata?.preferred_currency
            if (prefCurr) {
              activeAccountCurrency = normalizePreferredCurrencyCode(prefCurr, 'AED')
              setCachedAccountPreferredCurrency(activeAccountCurrency, { silent: true })
            }
          }
        }
      } catch { }
      setCurrentUser(user || null)

      const savedRefsStr = typeof window !== 'undefined' ? localStorage.getItem('transhola_recent_booking_refs') : null
      const savedRefs: string[] = savedRefsStr ? JSON.parse(savedRefsStr) : []
      if (!user && savedRefs.length === 0) {
        setBookings([])
        setLoading(false)
        return
      }

      const refsQuery = savedRefs.length > 0 ? `&refs=${encodeURIComponent(savedRefs.join(','))}` : ''
      const headers: Record<string, string> = {}
      if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`

      const res = await fetch(`/api/client-records?mode=bookings${refsQuery}`, {
        credentials: 'include',
        headers,
        cache: 'no-store',
      })
      const json = await res.json().catch(() => ({ records: [] }))
      const data = Array.isArray(json.records) ? json.records : []

      if (Array.isArray(data)) {
        const now = Date.now()
        const mapped: Booking[] = data.map((b: any) => {
          const rawStatusCode = String(b.status || 'pending').toLowerCase()
          const details = b.booking_details || {}

          // Canonical trip dates, AM/PM times, and Est. Finish resolution
          const dbScheduleMeta = {
            status: b.status,
            start_date: b.start_date,
            end_date: b.end_date,
            start_time: b.start_time,
            end_time: b.end_time,
            pickup_date: b.pickup_date,
            scheduled_at: b.scheduled_at,
            started_at: b.started_at,
            completed_at: b.completed_at,
            cancelled_at: b.cancelled_at,
            trip_type: b.trip_type,
            booking_details: details,
          }
          const resolvedSched = resolveTripSchedule(details, dbScheduleMeta, 0)
          const lifecycle = resolveBookingLifecycleState(dbScheduleMeta, details, now)
          const computedStatus = lifecycle.category
          const scheduleState = lifecycle.scheduleBadge

          const displayDate = resolvedSched.displayDateWithWeekday

          const nativeCurrency = normalizePreferredCurrencyCode(b.currency || details.currency || "AED", "AED")
          const rawSavedPrice = Number(b.price || b.total_amount || b.total_price || details.option?.price || 0)
          const breakdown = computeOptionPricingBreakdown(
            details.option || {
              currency: nativeCurrency,
              price: rawSavedPrice,
              vehicleBasePrice: details.vehicleBasePrice ?? details.pricingBreakdown?.vehicleGrossCost,
            },
            details.selectedAmenities || b.amenities || [],
            {
              countryCode: b.country_code || details.countryCode,
              currency: nativeCurrency,
              daysCount: Array.isArray(details.multiDayStore) ? details.multiDayStore.length : 1,
            }
          )
          const nativeGrossPrice =
            breakdown.additionalServices.length > 0 && breakdown.finalGrossTotal > rawSavedPrice
              ? breakdown.finalGrossTotal
              : rawSavedPrice || breakdown.finalGrossTotal
          const displayCurrency = activeAccountCurrency || nativeCurrency
          const rawPrice =
            displayCurrency !== nativeCurrency
              ? convertCurrencyAmount(nativeGrossPrice, nativeCurrency, displayCurrency)
              : nativeGrossPrice
          const priceFormatted = formatPrice(rawPrice, displayCurrency)

          const fromAddress = details.pickup?.address || details.pickupLoc?.address || details.pickupLoc?.name ||
            b.pickup_location || b.pickup_address || "Pickup Location"
          const toAddress = details.dropoff?.address || details.dropoffLoc?.address || details.dropoffLoc?.name ||
            b.dropoff_location || b.dropoff_address || "Dropoff Location"

          const resolvedTripType = resolveBusHolaTripType(b.trip_type, details)
          const passengersCount = resolveBookingPassengers(b, details, resolvedTripType.code)

          const assignedVehicles: AssignedVehicleInfo[] = Array.isArray(b.assigned_vehicles)
            ? b.assigned_vehicles
                .map((v: any) => normalizeAssignedVehicle(v, passengersCount, b.vehicle_type || ""))
                .filter((v: AssignedVehicleInfo | null): v is AssignedVehicleInfo => Boolean(v))
            : []
          const assignedDrivers: AssignedDriverInfo[] = Array.isArray(b.assigned_drivers)
            ? b.assigned_drivers
                .map((d: any) => normalizeAssignedDriver(d))
                .filter((d: AssignedDriverInfo | null): d is AssignedDriverInfo => Boolean(d))
            : b.driver
              ? [normalizeAssignedDriver(b.driver)].filter((d): d is AssignedDriverInfo => Boolean(d))
              : []
          const leadDriver = assignedDrivers[0]

          return {
            id: b.id,
            ref: b.booking_ref || b.booking_reference || `BK-${b.id.substring(0, 8).toUpperCase()}`,
            brandCode: String(b.brand_code || details.brandCode || 'bushola').toLowerCase(),
            vehicle: assignedVehicles[0]
              ? `${assignedVehicles[0].make} ${assignedVehicles[0].model}`
              : (b.requested_vehicle_class || details.option?.name || b.vehicle_type || "Executive Vehicle"),
            tripTypeCode: resolvedTripType.code,
            tripTypeLabel: resolvedTripType.label,
            passengers: passengersCount,
            from: fromAddress,
            to: toAddress,
            date: displayDate,
            time: resolvedSched.startTimeAmPm || "Scheduled",
            finishBadge: resolvedSched.finishBadgeText,
            price: priceFormatted,
            rawPrice,
            status: computedStatus,
            canCancel: lifecycle.canCancel,
            scheduleState,
            assignedVehicles,
            assignedDrivers,
            driver: leadDriver ? {
              name: leadDriver.fullName,
              firstName: leadDriver.firstName,
              lastName: leadDriver.lastName,
              phone: "Trip Chat",
              rating: leadDriver.rating || 4.9,
              plate: assignedVehicles[0]?.plateNumber || leadDriver.licenseClass || "Assigned",
            } : undefined,
            operator: b.operator ? {
              name: b.operator.company_name || "Licensed Transport Partner",
              phone: b.operator.phone_number || "Contact Support",
            } : undefined,
            cancellationReason:
              b.status === "cancelled" || b.status === "canceled" || b.cancelled_at
                ? extractBookingCancellationReason(b) || "Cancelled by client"
                : undefined,
            dbRow: dbScheduleMeta,
            rawDetails: b.booking_details
          }
        })
        setBookings(mapped)
      }
    } catch (err: any) {
      console.error("Failed to load client bookings:", err)
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    loadBookings()
    const onCurrencyUpdate = () => {
      loadBookings()
    }
    window.addEventListener("transhola:currency-changed", onCurrencyUpdate)
    window.addEventListener("th:profile-updated", onCurrencyUpdate)
    return () => {
      window.removeEventListener("transhola:currency-changed", onCurrencyUpdate)
      window.removeEventListener("th:profile-updated", onCurrencyUpdate)
    }
  }, [loadBookings])

  useClientRealtime(
    ["bookings", "booking_legs", "booking_stops", "dispatch_pings"],
    () => {
      loadBookings()
    }
  )

  const handleLookupBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!guestLookupRef.trim()) return
    setIsLookingUp(true)
    try {
      const ref = guestLookupRef.trim().toUpperCase()
      const res = await fetch(`/api/client-records?lookupRef=${encodeURIComponent(ref)}`, {
        credentials: 'include',
        cache: 'no-store',
      })
      const json = await res.json().catch(() => ({ found: false }))

      if (json?.found && json?.record) {
        // Save to recent refs in localStorage
        const savedRefsStr = localStorage.getItem('transhola_recent_booking_refs')
        const savedRefs: string[] = savedRefsStr ? JSON.parse(savedRefsStr) : []
        if (!savedRefs.includes(ref)) {
          savedRefs.unshift(ref)
          localStorage.setItem('transhola_recent_booking_refs', JSON.stringify(savedRefs.slice(0, 10)))
        }
        loadBookings()
      } else {
        alert(`No booking found with reference "${ref}". Please verify the code.`)
      }
    } catch (err) {
      console.error("Lookup error:", err)
    } finally {
      setIsLookingUp(false)
    }
  }

  const tabs = ["all", "upcoming", "in_progress", "completed", "cancelled"] as const

  const filteredBookings = React.useMemo(() => {
    const byBrand = brandFilter === "all" ? bookings : bookings.filter(b => b.brandCode === brandFilter)
    if (!searchQuery.trim()) return byBrand
    const q = searchQuery.toLowerCase()
    return byBrand.filter(b =>
      b.ref.toLowerCase().includes(q) ||
      b.from.toLowerCase().includes(q) ||
      b.to.toLowerCase().includes(q) ||
      b.vehicle.toLowerCase().includes(q) ||
      b.tripTypeLabel.toLowerCase().includes(q) ||
      (b.assignedVehicles || []).some(v => v.compactSummary.toLowerCase().includes(q)) ||
      (b.assignedDrivers || []).some(d => d.fullName.toLowerCase().includes(q))
    )
  }, [bookings, searchQuery, brandFilter])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-slate-900">My Bookings</h1>
          <p className="text-sm text-muted-foreground mt-1 font-medium">Track your reservations, routes, and travel chauffeurs.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reference or city..."
              className="pl-9 h-9 text-xs rounded-xl bg-muted/40 border-slate-200"
            />
          </div>
          <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-slate-200 shrink-0">
            <Button
              variant={viewMode === "grid" ? "default" : "ghost"}
              size="sm"
              className="h-8 w-8 px-0 rounded-lg shadow-none"
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid className="w-4 h-4" />
            </Button>
            <Button
              variant={viewMode === "list" ? "default" : "ghost"}
              size="sm"
              className="h-8 w-8 px-0 rounded-lg shadow-none"
              onClick={() => setViewMode("list")}
            >
              <List className="w-4 h-4" />
            </Button>
          </div>
          <Button
            onClick={() => router.push('/?intent=booking')}
            className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Book a Ride
          </Button>
        </div>
      </div>

      {/* Unauthenticated Alert Banner */}
      {!currentUser && !loading && (
        <div className="mb-6 p-4 rounded-2xl bg-blue-50/80 border border-blue-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-blue-950">You are browsing as Guest</p>
              <p className="text-xs text-blue-700">Sign in to view your complete booking history, or enter a reference code below.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <form onSubmit={handleLookupBooking} className="flex items-center gap-2 w-full sm:w-auto">
              <Input
                value={guestLookupRef}
                onChange={(e) => setGuestLookupRef(e.target.value)}
                placeholder="TRN-XXXXXX"
                className="h-8 text-xs font-mono uppercase w-36 rounded-lg bg-white border-blue-200"
              />
              <Button type="submit" size="sm" disabled={isLookingUp} className="h-8 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white">
                {isLookingUp ? <Loader2 className="w-3 h-3 animate-spin" /> : "Look Up"}
              </Button>
            </form>
            <Button size="sm" variant="outline" onClick={() => window.location.href = '/login'} className="h-8 text-xs font-bold rounded-lg bg-white">
              Sign In
            </Button>
          </div>
        </div>
      )}

      {/* Unified Ecosystem Brand Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-1.5">
          {[
            { code: "all", label: "All Ecosystem" },
            { code: "bushola", label: "Bus Rentals" },
            { code: "tourshola", label: "Tours" },
          ].map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => setBrandFilter(item.code as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                brandFilter === item.code
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs font-bold">
          <a
            href="/api/auth/sso-handoff?target=https%3A%2F%2Fbushola.com%2F"
            className="text-sky-600 hover:underline"
          >
            Book BusHola →
          </a>
          <a
            href="/api/auth/sso-handoff?target=https%3A%2F%2Ftourshola.com%2F"
            className="text-emerald-600 hover:underline"
          >
            Explore ToursHola →
          </a>
        </div>
      </div>

      {/* Tabs Filter */}
      <Tabs defaultValue="all" className="flex-col">
        <TabsList className="w-full bg-muted/50 rounded-xl h-11 p-1 mb-6 flex overflow-x-auto">
          {tabs.map((t) => {
            const count = t === "all" ? filteredBookings.length : filteredBookings.filter((b) => b.status === t).length
            return (
              <TabsTrigger
                key={t}
                value={t}
                className="flex-1 min-w-[100px] rounded-lg text-xs font-bold capitalize data-[state=active]:bg-background data-[state=active]:shadow-sm"
              >
                {t === "all" ? "All Bookings" : t.replace("_", " ")}
                {count > 0 && (
                  <span className="ml-1.5 bg-muted text-muted-foreground rounded-full px-1.5 py-0.2 text-[10px] font-mono">
                    {count}
                  </span>
                )}
              </TabsTrigger>
            )
          })}
        </TabsList>

        {tabs.map((t) => {
          const list = t === "all" ? filteredBookings : filteredBookings.filter((b) => b.status === t)
          return (
            <TabsContent key={t} value={t}>
              <BookingList
                bookings={list}
                viewMode={viewMode}
                loading={loading}
                onCancelClick={(id) => {
                  setCancelReasonCode("")
                  setCancelOtherReason("")
                  setCancelModalError(null)
                  setCancellingId(id)
                }}
              />
            </TabsContent>
          )
        })}
      </Tabs>

      {/* Cancellation Confirmation Modal with Predefined + Custom Reasons */}
      {cancellingId && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4 animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 animate-in zoom-in-95 duration-200 space-y-4 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-rose-100 border-4 border-rose-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Cancel Booking {bookings.find((b) => b.id === cancellingId)?.ref || ""}?
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Select a reason for cancelling so we can log your request and release the assigned fleet.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                Reason for Cancellation <span className="text-rose-600">*</span>
              </label>
              <div className="grid grid-cols-1 gap-1.5 max-h-56 overflow-y-auto pr-1">
                {CLIENT_CANCELLATION_REASONS.map((item) => {
                  const isSelected = cancelReasonCode === item.code
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setCancelReasonCode(item.code)
                        setCancelModalError(null)
                      }}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                        isSelected
                          ? "border-rose-500 bg-rose-50/70 ring-1 ring-rose-500/30"
                          : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected ? "border-rose-600 bg-rose-600" : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-bold leading-snug ${isSelected ? "text-rose-950" : "text-slate-800"}`}>
                          {item.label}
                        </p>
                        <p className="text-[10.5px] text-slate-500 leading-tight mt-0.5">{item.description}</p>
                      </div>
                    </button>
                  )
                })}
              </div>

              {cancelReasonCode === "other" && (
                <div className="pt-1.5 space-y-1">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                    Specify Your Reason <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={cancelOtherReason}
                    onChange={(e) => {
                      setCancelOtherReason(e.target.value)
                      if (cancelModalError) setCancelModalError(null)
                    }}
                    placeholder="Please enter your reason for cancelling this trip..."
                    className="w-full rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 px-3 py-2 text-xs text-slate-900 outline-none resize-none"
                    autoFocus
                  />
                </div>
              )}
            </div>

            {cancelModalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                {cancelModalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button
                variant="outline"
                className="px-4 font-bold rounded-xl text-xs cursor-pointer"
                onClick={() => {
                  setCancellingId(null)
                  setCancelModalError(null)
                }}
                disabled={isCancelling}
              >
                Keep Booking
              </Button>
              <Button
                className="px-5 font-bold rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                onClick={confirmCancellation}
                disabled={
                  isCancelling ||
                  !cancelReasonCode ||
                  (cancelReasonCode === "other" && cancelOtherReason.trim().length < 3)
                }
              >
                {isCancelling ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirm Cancellation"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function BookingList({
  bookings,
  viewMode,
  loading,
  onCancelClick
}: {
  bookings: Booking[]
  viewMode: "grid" | "list"
  loading: boolean
  onCancelClick: (id: string) => void
}) {
  const router = useRouter()

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-3" />
        <p className="text-sm font-semibold">Loading your bookings...</p>
      </div>
    )
  }

  if (bookings.length === 0) {
    return (
      <div className="text-center py-24 border-2 border-dashed border-slate-200 rounded-2xl bg-white w-full max-w-2xl mx-auto">
        <Car className="w-12 h-12 text-slate-200 mx-auto mb-4" />
        <p className="font-bold text-slate-900 text-lg">No bookings yet</p>
        <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto">
          Need transport for an upcoming activity or transfer? Reserve your verified fleet and chauffeur instantly.
        </p>
        <Button
          onClick={() => router.push('/?intent=booking')}
          className="mt-8 font-bold px-8 py-6 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
        >
          Book a Ride
        </Button>
      </div>
    )
  }

  if (viewMode === "list") {
    return (
      <div className="flex flex-col gap-3">
        {bookings.map((b) => (
          <BookingListItem key={b.id} b={b} onCancelClick={onCancelClick} />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {bookings.map((b) => {
        const cfg = statusConfig[b.status] || statusConfig.upcoming
        return (
          <div
            key={b.id}
            onClick={() => router.push(`/trips/${b.id}`)}
            className="rounded-2xl border bg-card p-5 flex flex-col gap-4 hover:shadow-md hover:border-blue-200 transition-all cursor-pointer"
          >
            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-black text-base">{b.vehicle}</span>
                  {b.rawDetails?.isThirdParty && (
                    <span className="shrink-0 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 rounded-md border border-amber-200">Agency</span>
                  )}
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cfg.color}`}>
                    {cfg.label}
                  </span>
                  {b.scheduleState && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${b.scheduleState.color}`}>
                      {b.scheduleState.label}
                    </span>
                  )}
                </div>
                {b.rawDetails?.isThirdParty && b.rawDetails?.thirdPartyInfo && (
                  <p className="text-[10px] font-medium text-slate-500 truncate mb-1">
                    For: {b.rawDetails.thirdPartyInfo.firstName} {b.rawDetails.thirdPartyInfo.lastName} {b.rawDetails.thirdPartyInfo.company ? `(${b.rawDetails.thirdPartyInfo.company})` : ''}
                  </p>
                )}
                <span className="text-[11px] text-muted-foreground font-mono font-bold tracking-wider">{b.ref}</span>
                <div className="mt-1.5">
                  <TripTypeAndPassengersPills b={b} />
                </div>
              </div>
              <p className="font-black text-lg text-slate-900">{b.price}</p>
            </div>

            {/* Route */}
            <div className="flex flex-col gap-1.5 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="font-medium truncate text-slate-700">{b.from}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground pl-1 flex-wrap">
                <div className="w-px h-4 bg-slate-300 ml-0.5" />
                <span className="flex items-center gap-1 font-medium text-slate-600"><Clock className="w-3 h-3 text-slate-400" /> {b.date} · {b.time}</span>
                {b.finishBadge && (
                  <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                    {b.finishBadge}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-sm bg-blue-600 shrink-0" />
                <span className="font-medium truncate text-slate-700">{b.to}</span>
              </div>
            </div>

            {/* Assigned Vehicle (Make, Model, Serie, Plate, Capacity) & Driver (First, Last Name) */}
            {((b.assignedVehicles && b.assignedVehicles.length > 0) || (b.assignedDrivers && b.assignedDrivers.length > 0)) && (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 space-y-1.5 text-[11px]">
                {b.assignedVehicles && b.assignedVehicles.map((v, vIdx) => (
                  <div key={v.id || vIdx} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                        Assigned Vehicle{b.assignedVehicles && b.assignedVehicles.length > 1 ? ` #${vIdx + 1}` : ""}
                      </span>
                      <span className="font-bold text-slate-900 block truncate">
                        {v.make} {v.model} · Serie: {v.serie}
                      </span>
                      <span className="text-[10px] text-slate-600 font-medium block">
                        Plate: <strong className="font-mono text-slate-800">{v.plateNumber}</strong> • Capacity: <strong className="text-slate-800">{v.capacity || b.passengers} Pax</strong>
                      </span>
                    </div>
                  </div>
                ))}
                {b.assignedDrivers && b.assignedDrivers.map((d, dIdx) => (
                  <div key={d.id || dIdx} className={b.assignedVehicles && b.assignedVehicles.length > 0 ? "pt-1.5 border-t border-slate-200/70" : ""}>
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                      Assigned Driver{b.assignedDrivers && b.assignedDrivers.length > 1 ? ` #${dIdx + 1}` : ""}
                    </span>
                    <span className="font-bold text-slate-900 block truncate">
                      {d.firstName} {d.lastName}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Operator Info */}
            {b.operator && (
              <div className="flex items-center justify-between bg-primary/5 rounded-xl px-4 py-3 border border-primary/10 mb-1">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-primary uppercase tracking-widest leading-none mb-0.5">Operating Partner</p>
                    <p className="text-xs font-black text-slate-900">{b.operator.name}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2 pt-2 border-t items-center justify-between mt-auto">
              <Button size="sm" variant="outline" className="rounded-lg text-xs font-bold h-8 flex-1 cursor-pointer" onClick={(e) => { e.stopPropagation(); router.push(`/trips/${b.id}`); }}>
                View Details
              </Button>
              {b.status === "upcoming" && b.canCancel && (
                <Button size="sm" variant="outline" className="rounded-lg text-xs font-bold h-8 border-blue-200 text-blue-700 hover:bg-blue-50 gap-1 cursor-pointer whitespace-nowrap" onClick={(e) => { e.stopPropagation(); router.push(`/trips/${b.id}?edit=1`); }}>
                  <Edit className="w-3.5 h-3.5" /> Edit Trip
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100" onClick={(e) => e.stopPropagation()}>
                  <MoreHorizontal className="w-4 h-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-xl font-medium" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); router.push(`/trips/${b.id}`); }}>
                    <FileText className="w-4 h-4 mr-2 text-slate-500" /> View Trip Details
                  </DropdownMenuItem>
                  {b.canCancel && (
                    <DropdownMenuItem className="text-rose-600 focus:text-rose-700" onClick={(e) => { e.stopPropagation(); onCancelClick(b.id); }}>
                      <Trash2 className="w-4 h-4 mr-2 text-rose-500" /> Cancel Trip
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function BookingListItem({ b, onCancelClick }: { b: Booking; onCancelClick: (id: string) => void }) {
  const router = useRouter()
  const [routeDayIdx, setRouteDayIdx] = React.useState(0)
  const cfg = statusConfig[b.status] || statusConfig.upcoming

  const details = b.rawDetails || {}
  const numDays = details.tripType === 'multi-day' && details.multiDayStore ? details.multiDayStore.length : 1
  const isMultiDay = numDays > 1
  const currentDay = isMultiDay ? details.multiDayStore[routeDayIdx] : details
  const currentStops = isMultiDay ? (currentDay?.stops || []) : (details.stops || [])
  const defaultFrom = isMultiDay ? (currentDay?.pickupLoc?.name || currentDay?.pickupLoc?.address || 'Pickup Location') : b.from
  const defaultTo = isMultiDay ? (currentDay?.dropoffLoc?.name || currentDay?.dropoffLoc?.address || 'Dropoff Location') : b.to

  return (
    <div
      onClick={() => router.push(`/trips/${b.id}`)}
      className="rounded-xl border bg-white p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-5 xl:gap-6 hover:shadow-md hover:border-blue-200 transition-all cursor-pointer"
    >
      {/* Left side: Basic Info */}
      <div className="flex items-center gap-3.5 w-full lg:w-[295px] xl:w-[345px] shrink-0">
        <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
          <Car className="w-6 h-6 text-blue-600" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="font-black text-base truncate max-w-[185px]">{b.vehicle}</span>
            <span className={`shrink-0 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md border ${
              b.brandCode === 'tourshola'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-sky-50 text-sky-700 border-sky-200'
            }`}>
              {b.brandCode === 'tourshola' ? 'ToursHola' : 'BusHola'}
            </span>
            {b.rawDetails?.isThirdParty && (
              <span className="shrink-0 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 rounded-md border border-amber-200">Agency</span>
            )}
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${cfg.color}`}>
              {cfg.label}
            </span>
            {b.scheduleState && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${b.scheduleState.color}`}>
                {b.scheduleState.label}
              </span>
            )}
          </div>
          <div className="mb-1.5">
            <TripTypeAndPassengersPills b={b} />
          </div>
          {b.rawDetails?.isThirdParty && b.rawDetails?.thirdPartyInfo && (
            <p className="text-[10px] font-medium text-slate-500 truncate mb-1">
              For: {b.rawDetails.thirdPartyInfo.firstName} {b.rawDetails.thirdPartyInfo.lastName} {b.rawDetails.thirdPartyInfo.company ? `(${b.rawDetails.thirdPartyInfo.company})` : ''}
            </p>
          )}
          {b.status === "cancelled" && b.cancellationReason && (
            <p className="text-[10.5px] font-bold text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-md w-fit mt-1 truncate max-w-[270px]" title={b.cancellationReason}>
              Reason: {b.cancellationReason}
            </p>
          )}
          <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 font-bold uppercase tracking-wider flex-wrap">
            <span className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">{b.ref}</span>
            <span className="text-slate-300">•</span>
            <span>{b.date}</span>
            {isMultiDay && (
              <>
                <span className="text-slate-300">•</span>
                <span className="text-blue-600 font-bold">{numDays} Days</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Middle side: Route Details */}
      <div className="flex-1 w-full min-w-0 flex flex-col justify-center lg:border-l lg:border-r border-slate-100 lg:px-5 xl:px-8 relative">
        {isMultiDay && (
          <div className="flex items-center justify-between mb-3 pb-1.5 border-b border-slate-50 w-full max-w-xs mx-auto">
            <button
              disabled={routeDayIdx === 0}
              onClick={(e) => { e.stopPropagation(); setRouteDayIdx(Math.max(0, routeDayIdx - 1)) }}
              className="p-1 hover:bg-slate-100 rounded-md text-slate-400 disabled:opacity-30 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">
              Day {routeDayIdx + 1} of {numDays}
            </span>
            <button
              disabled={routeDayIdx === numDays - 1}
              onClick={(e) => { e.stopPropagation(); setRouteDayIdx(Math.min(numDays - 1, routeDayIdx + 1)) }}
              className="p-1 hover:bg-slate-100 rounded-md text-slate-400 disabled:opacity-30 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-3 w-full">
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 line-clamp-1">Pickup</p>
            <p className="text-sm font-bold text-slate-800 line-clamp-2 leading-tight" title={defaultFrom}>{defaultFrom}</p>
          </div>

          <div className="flex flex-col items-center justify-center px-1 shrink-0">
            <ChevronRight className="w-5 h-5 text-slate-300" />
            {currentStops.length > 0 && (
              <span className="text-[9px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded mt-0.5 whitespace-nowrap">
                {currentStops.length} stop{currentStops.length > 1 ? 's' : ''}
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mb-1 line-clamp-1">Dropoff</p>
            <p className="text-sm font-bold text-slate-800 line-clamp-2 leading-tight" title={defaultTo}>{defaultTo}</p>
          </div>
        </div>

        {((b.assignedVehicles && b.assignedVehicles.length > 0) || (b.assignedDrivers && b.assignedDrivers.length > 0)) && (
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[10.5px]">
            {b.assignedVehicles && b.assignedVehicles.map((v, idx) => (
              <span
                key={v.id || idx}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 font-semibold"
              >
                <Car className="w-3 h-3 text-blue-600 shrink-0" />
                <span>
                  <strong className="text-slate-900">{v.make} {v.model}</strong> · Serie: {v.serie} · Plate: <strong className="font-mono text-slate-900">{v.plateNumber}</strong> · <strong className="text-slate-900">{v.capacity || b.passengers} Pax</strong>
                </span>
              </span>
            ))}
            {b.assignedDrivers && b.assignedDrivers.map((d, idx) => (
              <span
                key={d.id || idx}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50/70 border border-emerald-200 text-emerald-900 font-bold"
              >
                <User className="w-3 h-3 text-emerald-600 shrink-0" />
                <span>Driver: {d.firstName} {d.lastName}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Schedule Block */}
      <div className="w-full lg:w-[155px] xl:w-[175px] shrink-0 hidden md:block">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Schedule</p>
        <p className="text-sm font-bold text-slate-900 truncate">{b.date}</p>
        {b.time && <p className="text-xs font-bold text-slate-700 truncate mt-0.5">{b.time}</p>}
        {b.finishBadge && (
          <p className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md w-fit mt-1 truncate">
            {b.finishBadge}
          </p>
        )}
      </div>

      {/* Right side: Price & Actions */}
      <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between w-full lg:w-[215px] xl:w-[230px] shrink-0 gap-2.5 pt-2 lg:pt-0">
        <p className="font-black text-lg text-slate-900 whitespace-nowrap">{b.price}</p>

        <div className="flex items-center gap-2 w-full lg:w-auto mt-auto justify-end">
          {b.status === "upcoming" && b.canCancel && (
            <Button size="sm" variant="outline" className="rounded-lg text-xs font-bold h-8 border-blue-200 text-blue-700 hover:bg-blue-50 gap-1 cursor-pointer whitespace-nowrap" onClick={(e) => { e.stopPropagation(); router.push(`/trips/${b.id}?edit=1`); }}>
              <Edit className="w-3.5 h-3.5" /> Edit Trip
            </Button>
          )}
          <Button size="sm" variant="outline" className="rounded-lg text-xs font-bold h-8 flex-1 lg:flex-none w-full lg:w-auto cursor-pointer whitespace-nowrap" onClick={(e) => { e.stopPropagation(); router.push(`/trips/${b.id}`); }}>
            View Details
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100" onClick={(e) => e.stopPropagation()}>
              <MoreHorizontal className="w-4 h-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl font-medium" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); router.push(`/trips/${b.id}`); }}>
                <FileText className="w-4 h-4 mr-2 text-slate-500" /> View Detailed Profile
              </DropdownMenuItem>
              {b.canCancel && (
                <DropdownMenuItem className="text-rose-600 focus:text-rose-700" onClick={(e) => { e.stopPropagation(); onCancelClick(b.id); }}>
                  <Trash2 className="w-4 h-4 mr-2 text-rose-500" /> Cancel Trip
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  )
}
