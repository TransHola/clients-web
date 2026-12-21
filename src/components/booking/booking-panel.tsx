"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { MapPin, Users, Car, ChevronDown, Zap, CalendarDays, Navigation, Briefcase, LocateFixed, AlertTriangle, Clock, CheckCircle2, Settings2, Accessibility, ChevronLeft, ChevronRight, X, Info, AlertCircle, Timer, Repeat, RefreshCcw, Plus, Flag } from "lucide-react"
import { useRouter } from "next/navigation"

import { QuotationPanel } from "./quotation-panel"
import { getMarketExtraTariff, formatCurrencyAmount, isChargeableAmenity } from "@/lib/additional-services-pricing"
import {
  convertCurrencyAmount,
  getCachedAccountPreferredCurrency,
  normalizePreferredCurrencyCode,
  setCachedAccountPreferredCurrency,
} from "@/lib/currency-preferences"
import { StatusTimeline } from "./status-timeline"
import { LocationSearchInput, saveRecentLocation, getRecentLocations } from "./location-search"
import { GisClient } from "@/lib/gis-client"
import { CitySelectorModal, GeoContext, countryCodeToFlag, formatShortCountryLabel } from "./city-selector-modal"
import { createClient } from "@/lib/supabase/client"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { format, parseISO } from "date-fns"
import { SmartWaitStepper } from "./smart-wait-stepper"
import { computeSmartAiWaitDurations, formatSmartWaitDuration, formatOrdinal, classifyCharterHosHours, type ShuttleHudData, type ShuttleVehicleDispatchRow } from "@/lib/schedule-utils"

type ServiceMode = "scheduled" | "asap"

function getVehicleRecommendation(pax: number): { label: string; count: number; type: string } {
  if (pax <= 3) return { label: "Executive Sedan", count: 1, type: "sedan" }
  if (pax <= 6) return { label: "Premium SUV", count: 1, type: "suv" }
  if (pax <= 12) return { label: "Luxury Van", count: 1, type: "van" }
  const vans = Math.ceil(pax / 12)
  return { label: `${vans} × Luxury Vans`, count: vans, type: "van" }
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h} hr`
  return `${m} min`
}

function formatDistance(distanceMeters: number, distanceUnit?: string): string {
  if (distanceUnit === 'mi') {
    return `${(distanceMeters * 0.000621371).toFixed(1)} mi`;
  }
  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

function addSecondsToDatetime(dateStr: string, timeStr: string, seconds: number): { date: string; time: string } {
  if (!dateStr || !timeStr) return { date: dateStr, time: timeStr }
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hr, min] = timeStr.split(':').map(Number);
  const base = new Date(y, m - 1, d, hr, min);
  const result = new Date(base.getTime() + seconds * 1000)

  const yyyy = result.getFullYear()
  const mm = String(result.getMonth() + 1).padStart(2, '0')
  const dd = String(result.getDate()).padStart(2, '0')
  const hh = String(result.getHours()).padStart(2, '0')
  const mins = String(result.getMinutes()).padStart(2, '0')

  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${mins}` }
}

function isEndBeforeAta(endDate: string, endTime: string, ataDate: string, ataTime: string): boolean {
  if (!endDate || !endTime || !ataDate || !ataTime) return false
  return `${endDate}T${endTime}` < `${ataDate}T${ataTime}`;
}

function formatTimeStr(timeStr: string): string {
  if (!timeStr) return ''
  const [h, m] = timeStr.split(':')
  if (!h || !m) return timeStr
  const hour = parseInt(h, 10)
  const ampm = hour >= 12 ? 'PM' : 'AM'
  const displayHour = hour % 12 || 12
  return `${displayHour}:${m} ${ampm}`
}

function formatDateStr(dateStr: string, todayStr: string): string {
  if (!dateStr) return ''
  if (dateStr === todayStr) return 'Today'
  try {
    const [y, m, d] = dateStr.split('-').map(Number)
    const date = new Date(y, m - 1, d)
    // Use the client's locale for natural date formatting
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
  } catch {
    return dateStr
  }
}

function getDayDifferenceStr(startDateStr: string, endDateStr: string): string {
  if (!startDateStr || !endDateStr) return '';
  if (startDateStr === endDateStr) return '';
  try {
    const [y1, m1, d1] = startDateStr.split('-').map(Number);
    const [y2, m2, d2] = endDateStr.split('-').map(Number);
    const start = new Date(Date.UTC(y1, m1 - 1, d1));
    const end = new Date(Date.UTC(y2, m2 - 1, d2));
    const diffTime = end.getTime() - start.getTime();
    const diffDays = Math.round(diffTime / (1000 * 3600 * 24));
    if (diffDays === 1) return '(+1 day)';
    if (diffDays > 1) return `(+${diffDays} days)`;
    return '';
  } catch {
    return '';
  }
}

function computeReasonableStartTime(selectedDateStr?: string, todayStr?: string, leadHours = 3): string {
  if (selectedDateStr && todayStr && selectedDateStr === todayStr) {
    const now = new Date()
    const totalMins = now.getHours() * 60 + now.getMinutes() + leadHours * 60
    const rounded15 = Math.min(23 * 60 + 45, Math.ceil(totalMins / 15) * 15)
    const hh = String(Math.floor(rounded15 / 60)).padStart(2, '0')
    const mm = String(rounded15 % 60).padStart(2, '0')
    return `${hh}:${mm}`
  }
  return '09:00'
}

function TimePickerSelect({ value, onChange, style, disabled, minTime, prefix, placeholder = "Select time" }: { value: string, onChange: (val: string) => void, style?: React.CSSProperties, disabled?: boolean, minTime?: string, prefix?: string, placeholder?: string }) {
  const options = React.useMemo(() => {
    const times: { val: string; label: string }[] = []
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 15) {
        const val = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`

        let displayH = h % 12
        if (displayH === 0) displayH = 12
        const ampm = h < 12 ? 'AM' : 'PM'
        const label = `${displayH}:${m.toString().padStart(2, '0')} ${ampm}`

        times.push({ val, label })
      }
    }
    if (value && /^\d{2}:\d{2}$/.test(value) && !times.some(t => t.val === value)) {
      times.push({ val: value, label: formatTimeStr(value) })
      times.sort((a, b) => a.val.localeCompare(b.val))
    }
    return times
  }, [value])

  return (
    <Select value={value} onValueChange={(val) => onChange(val || "")} disabled={disabled}>
      <SelectTrigger style={{ ...style, width: '100%', minWidth: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, overflow: 'hidden', flex: 1 }}>
          <Clock style={{ width: '15px', height: '15px', marginRight: '6px', color: value ? '#2563eb' : '#94a3b8', flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0, fontSize: '13px' }}>
            {prefix && <span style={{ color: '#94a3b8', fontSize: '11px', flexShrink: 0 }}>{prefix}</span>}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {value ? formatTimeStr(value) : <SelectValue placeholder={placeholder} />}
            </span>
          </span>
        </div>
      </SelectTrigger>
      <SelectContent style={{ zIndex: 99999 }}>
        {options.filter(t => !(minTime && t.val < minTime)).map(t => (
          <SelectItem key={t.val} value={t.val}>
            {t.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function BookingPanel({
  onPickupChange,
  onDropoffChange,
  onUserLocationDetected,
  pickupPinMoved,
  dropoffPinMoved,
  onReinstatePickup,
  onReinstateDropoff,
  onStepChange,
  onStopsChange,
  onQuoteSelected,
  onTripTypeChange,
  onShuttleVehiclesChange,
  onReturnChange,
  onCountryCodeChange,
  onDistanceUnitChange,
  onMultiDayStoreChange,
  onAreaContextChange,
  onItineraryLockedChange,
  onClientPhysicalLocationChange,
  onShuttleHudChange,
}: {
  onPickupChange?: (loc: any) => void
  onDropoffChange?: (loc: any) => void
  onUserLocationDetected?: (loc: { lat: number; lon: number }) => void
  onClientPhysicalLocationChange?: (loc: { lat: number; lon: number; displayLabel?: string; buildingName?: string }) => void
  pickupPinMoved?: { address: string; name?: string; coordinate: any } | null
  dropoffPinMoved?: { address: string; name?: string; coordinate: any } | null
  onReinstatePickup?: () => void
  onReinstateDropoff?: () => void
  onStepChange?: (step: "search" | "quotation" | "timeline") => void
  onStopsChange?: (stops: any[]) => void
  onQuoteSelected?: (quote: any | null) => void
  onTripTypeChange?: (tripType: "oneway" | "roundtrip" | "multi-day" | "shuttle") => void
  onShuttleVehiclesChange?: (vehicles: number) => void
  onReturnChange?: (loc: any) => void
  onCountryCodeChange?: (cc: string) => void
  onDistanceUnitChange?: (unit: string) => void
  onMultiDayStoreChange?: (store: any[]) => void
  onAreaContextChange?: (ctx: GeoContext) => void
  onItineraryLockedChange?: (locked: boolean) => void
  onShuttleHudChange?: (hud: ShuttleHudData | null) => void
}) {
  const router = useRouter()
  const [activeStep, setActiveStep] = React.useState<"search" | "quotation" | "timeline">("search")

  // Global Context — initialized synchronously from browser timezone hub so first paint reflects connected region
  const [clientGeoContext, setClientGeoContext] = React.useState<GeoContext>(() => {
    const initial = GisClient.getInitialTimezoneContext()
    return {
      city: initial.city,
      country: initial.country,
      countryCode: initial.countryCode,
      lat: initial.lat,
      lon: initial.lon,
      distanceUnit: initial.distanceUnit,
    }
  })

  React.useEffect(() => {
    if (
      onAreaContextChange &&
      Number.isFinite(Number(clientGeoContext.lat)) &&
      Number.isFinite(Number(clientGeoContext.lon))
    ) {
      onAreaContextChange(clientGeoContext)
    }
  }, [clientGeoContext.city, clientGeoContext.country, clientGeoContext.countryCode, clientGeoContext.lat, clientGeoContext.lon, onAreaContextChange])

  const [liveHosThresholds, setLiveHosThresholds] = React.useState<{ onDutyMins: number; offDutyMins: number }>({
    onDutyMins: 3,
    offDutyMins: 45,
  })

  React.useEffect(() => {
    if (onCountryCodeChange && clientGeoContext.countryCode) {
      onCountryCodeChange(clientGeoContext.countryCode)
    }

    const fetchUnit = async () => {
      if (!clientGeoContext.countryCode) return
      const supabase = createClient()
      const { data } = await supabase.from('country_configurations').select('distance_unit, config').eq('country_code', clientGeoContext.countryCode).maybeSingle()
      
      const cfgAny = (data as any)?.config
      const cfgDist = String(cfgAny?.units?.distance || '').toLowerCase()
      const newUnit = ((data as any)?.distance_unit === 'mi' || cfgDist.startsWith('mi')) ? 'mi' : 'km'
      setClientGeoContext(prev => ({
        ...prev,
        distanceUnit: newUnit
      }))
      if (onDistanceUnitChange) {
        onDistanceUnitChange(newUnit)
      }

      // Extract dynamic country HOS thresholds from SuperAdmin solutions cascade
      const rawSols = cfgAny?.solutions
      const solArr = Array.isArray(rawSols)
        ? rawSols
        : (rawSols && typeof rawSols === 'object' ? (rawSols.default || Object.values(rawSols)[0]) : null)
      const firstVehRc = Array.isArray(solArr) ? solArr[0]?.vehicles?.[0]?.rateCards : null
      const sampleCard = firstVehRc?.roundTrip || firstVehRc?.shuttle || firstVehRc?.oneWay
      if (sampleCard) {
        const parsedOn = Number(sampleCard.onDutyWaitThresholdMins)
        const parsedOff = Number(sampleCard.offDutyWaitThresholdMins)
        setLiveHosThresholds({
          onDutyMins: Number.isFinite(parsedOn) && parsedOn >= 0 ? parsedOn : 3,
          offDutyMins: Number.isFinite(parsedOff) && parsedOff > 0 ? parsedOff : 45,
        })
      }
    }
    fetchUnit()
  }, [clientGeoContext.countryCode])
  
  const [isCityModalOpen, setIsCityModalOpen] = React.useState(false)
  const locationPillRef = React.useRef<HTMLButtonElement | null>(null)
  const [editingQuoteRef, setEditingQuoteRef] = React.useState<string | null>(null)
  const [quotationDbId, setQuotationDbId] = React.useState<string | null>(null)
  const [quotePrice, setQuotePrice] = React.useState<number | null>(null)
  const [quoteCurrency, setQuoteCurrency] = React.useState<string>("EUR")
  const [hydratedOption, setHydratedOption] = React.useState<any>(null)
  const [accountPreferredCurrency, setAccountPreferredCurrency] = React.useState<string | null>(() =>
    getCachedAccountPreferredCurrency()
  )

  React.useEffect(() => {
    let active = true
    const syncAccountCurrency = async () => {
      try {
        const res = await fetch("/api/auth/me", {
          credentials: "include",
          cache: "no-store",
        })
        if (!res.ok) return
        const data = await res.json()
        if (!active) return
        if (data?.authenticated && data?.user) {
          const pref = normalizePreferredCurrencyCode(
            data.preferredCurrency ||
              data.profile?.preferences?.preferredCurrency ||
              data.user?.user_metadata?.preferred_currency ||
              "AED",
            "AED"
          )
          setAccountPreferredCurrency(pref)
          setCachedAccountPreferredCurrency(pref, { silent: true })
        } else if (data?.authenticated === false) {
          setAccountPreferredCurrency(null)
        }
      } catch {}
    }
    syncAccountCurrency()

    const onCurrencyChanged = (ev: Event) => {
      const next = (ev as CustomEvent)?.detail?.currency
      if (next) {
        setAccountPreferredCurrency(normalizePreferredCurrencyCode(next, "AED"))
      }
    }
    const onProfileUpdated = () => {
      syncAccountCurrency()
    }
    window.addEventListener("transhola:currency-changed", onCurrencyChanged)
    window.addEventListener("th:profile-updated", onProfileUpdated)
    return () => {
      active = false
      window.removeEventListener("transhola:currency-changed", onCurrencyChanged)
      window.removeEventListener("th:profile-updated", onProfileUpdated)
    }
  }, [])

  // Advanced Amenities
  const [showAmenities, setShowAmenities] = React.useState(false)
  const [adaRequired, setAdaRequired] = React.useState(false)
  const [adaVehicleCount, setAdaVehicleCount] = React.useState(1)
  const [selectedAmenities, setSelectedAmenities] = React.useState<string[]>([])

  // Notify parent whenever step changes so it can lock/unlock map pins
  const goToStep = React.useCallback((step: "search" | "quotation" | "timeline") => {
    setActiveStep(step)
    onStepChange?.(step)
    if (step !== "quotation") {
      onQuoteSelected?.(null)
    }
  }, [onStepChange, onQuoteSelected])
  const [serviceMode, setServiceMode] = React.useState<ServiceMode>("scheduled")
  const [passengers, setPassengers] = React.useState(1)
  const [passengerInput, setPassengerInput] = React.useState("")
  const [shuttleVehicles, setShuttleVehicles] = React.useState(1)
  const [shuttleVehicleInput, setShuttleVehicleInput] = React.useState("")
  const [isShuttle, setIsShuttle] = React.useState(false)
  const paxInputRef = React.useRef<HTMLInputElement>(null)
  const [isDatePopoverOpen, setIsDatePopoverOpen] = React.useState(false)
  const [pulseField, setPulseField] = React.useState<"pax" | "date" | null>(null)
  const [roundTripMode, setRoundTripMode] = React.useState<"transfer" | "continuous">("continuous")
  const [pickupValue, setPickupValue] = React.useState("")
  const [dropoffValue, setDropoffValue] = React.useState("")
  const [pickupLoc, setPickupLoc] = React.useState<any>(null)
  const [dropoffLoc, setDropoffLoc] = React.useState<any>(null)
  const [returnValue, setReturnValue] = React.useState("")
  const [returnLoc, setReturnLoc] = React.useState<any>(null)

  const [showRestoreDialog, setShowRestoreDialog] = React.useState(false)
  const [showCancelDialog, setShowCancelDialog] = React.useState(false)
  const [savedItinerary, setSavedItinerary] = React.useState<any>(null)
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  // Track original typed addresses for reinstate
  const originalPickupRef = React.useRef<string>("")
  const originalDropoffRef = React.useRef<string>("")
  const tabsContainerRef = React.useRef<HTMLDivElement>(null)

  const scrollTabs = (dir: 'left' | 'right') => {
    if (tabsContainerRef.current) {
      const scrollAmount = 200;
      tabsContainerRef.current.scrollBy({
        left: dir === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  }

  // Sync input AND internal location when pin is dragged on map
  React.useEffect(() => {
    if (pickupPinMoved) {
      const display = pickupPinMoved.name || pickupPinMoved.address.split(",")[0]
      setPickupValue(display)
      setPickupLoc(pickupPinMoved)  // keep routing/ATA in sync
      if (onPickupChange) onPickupChange(pickupPinMoved)
    }
  }, [pickupPinMoved])

  React.useEffect(() => {
    if (dropoffPinMoved) {
      const display = dropoffPinMoved.name || dropoffPinMoved.address.split(",")[0]
      setDropoffValue(display)
      setDropoffLoc(dropoffPinMoved)  // keep routing/ATA in sync
      if (onDropoffChange) onDropoffChange(dropoffPinMoved)
    }
  }, [dropoffPinMoved])

  // Quote Hydration on Mount (via Deep Linking ?quote=<uuid>, ?quote_id=<uuid>, ?quote_ref=<ref>, or ?quoteRef=<ref>)
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const quoteId = (
      urlParams.get("quote") ||
      urlParams.get("quote_id") ||
      urlParams.get("quote_ref") ||
      urlParams.get("quoteRef") ||
      ""
    ).trim();
    if (!quoteId) return;

    const to24HourClock = (raw?: string): string => {
      if (!raw) return "";
      const s = String(raw).trim();
      const ampm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
      if (ampm) {
        let h = parseInt(ampm[1], 10);
        const m = ampm[2];
        const mer = ampm[3].toUpperCase();
        if (mer === "PM" && h < 12) h += 12;
        if (mer === "AM" && h === 12) h = 0;
        return `${String(h).padStart(2, "0")}:${m}`;
      }
      const h24 = s.match(/^(\d{1,2}):(\d{2})/);
      if (h24) {
        return `${String(parseInt(h24[1], 10)).padStart(2, "0")}:${h24[2]}`;
      }
      return s;
    };

    const normalizeIsoDate = (raw?: string, fallbackIso?: string): string => {
      if (raw && /^\d{4}-\d{2}-\d{2}$/.test(String(raw).trim())) {
        return String(raw).trim();
      }
      const candidate = raw || fallbackIso;
      if (!candidate) return "";
      if (/^\d{4}-\d{2}-\d{2}/.test(String(candidate))) {
        return String(candidate).slice(0, 10);
      }
      const parsed = new Date(candidate);
      if (!isNaN(parsed.getTime())) {
        return parsed.toISOString().slice(0, 10);
      }
      return "";
    };

    async function hydrateQuote() {
      try {
        const savedRefsStr = localStorage.getItem("transhola_recent_quote_refs");
        const savedRefs: string[] = savedRefsStr ? JSON.parse(savedRefsStr) : [];
        const refsParam = savedRefs.length > 0 ? `&refs=${encodeURIComponent(savedRefs.join(","))}` : "";

        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        const headers: Record<string, string> = {};
        if (session?.access_token) {
          headers["Authorization"] = `Bearer ${session.access_token}`;
        }

        let data: any = null;
        const apiRes = await fetch(`/api/client-records?id=${encodeURIComponent(quoteId!)}${refsParam}`, {
          credentials: "include",
          headers,
          cache: "no-store",
        });
        if (apiRes.ok) {
          const json = await apiRes.json().catch(() => null);
          if (json?.found && json?.record) {
            data = json.record;
          }
        }

        // Secondary fallback to direct browser Supabase query
        if (!data) {
          const direct = await supabase.from("bookings").select("*").eq("id", quoteId).maybeSingle();
          data = direct.data || null;
        }

        if (!data || !(data.booking_details || data.quotation_details)) return;

        // Guard multiDayStore auto-sync watcher while hydrating all form fields atomically
        isSwappingRef.current = true;

        const d = data.booking_details || data.quotation_details || {};
        const hasStore = Array.isArray(d.multiDayStore) && d.multiDayStore.length > 0;
        const day0 = hasStore ? d.multiDayStore[0] : null;

        setEditingQuoteRef(data.booking_ref || d.ref || data.ref || `QTE-${data.id.substring(0, 6).toUpperCase()}`);
        setQuotationDbId(data.id);
        const resolvedPrice = Number(data.price ?? data.total_price ?? d.option?.price ?? 0);
        if (resolvedPrice > 0) setQuotePrice(resolvedPrice);
        if (data.currency || d.currency) setQuoteCurrency(data.currency || d.currency);
        if (d.option) setHydratedOption(d.option);
        setHasSelectedTripType(true);

        // 1. Trip Type, Return Mode & Service Mode
        const rawTrip = String(d.tripType || data.trip_type || "one-way").toLowerCase();
        if (rawTrip === "roundtrip" || rawTrip === "round-trip" || rawTrip === "round_trip") {
          setShowReturn(true);
          setIsShuttle(false);
          const inferredMode =
            d.roundTripMode ||
            data.round_trip_mode ||
            (hasStore && d.multiDayStore.length === 2 && (!day0?.stops || day0.stops.length === 0) ? "transfer" : "continuous");
          setRoundTripMode(inferredMode === "transfer" ? "transfer" : "continuous");
        } else if (rawTrip === "multi-day" || rawTrip === "multiday" || rawTrip === "multi_day") {
          setShowReturn(true);
          setIsShuttle(false);
          setRoundTripMode("continuous");
        } else if (rawTrip === "shuttle") {
          setIsShuttle(true);
          setShowReturn(false);
        } else {
          setShowReturn(false);
          setIsShuttle(false);
        }
        if (d.serviceMode || data.service_mode) {
          setServiceMode((d.serviceMode || data.service_mode) === "asap" ? "asap" : "scheduled");
        }

        // 2. Passengers / Shuttle Vehicles
        const paxVal = Math.max(1, Number(d.passengers || data.passengers || 1));
        if (rawTrip === "shuttle") {
          setShuttleVehicles(paxVal);
          setShuttleVehicleInput(String(paxVal));
        } else {
          setPassengers(paxVal);
          setPassengerInput(String(paxVal));
        }

        // 3. Pickup, Dropoff & Country GeoContext
        const pLocRaw = d.pickup || day0?.pickupLoc || day0?.pickup;
        const pLoc =
          pLocRaw && typeof pLocRaw === "object"
            ? {
                ...pLocRaw,
                coordinate:
                  pLocRaw.coordinate ||
                  (typeof pLocRaw.lat === "number" && typeof (pLocRaw.lon ?? pLocRaw.lng) === "number"
                    ? { lat: pLocRaw.lat, lon: pLocRaw.lon ?? pLocRaw.lng }
                    : undefined),
                isAutoDetected: false,
              }
            : null;
        const resolvedPickupAddr =
          (typeof pLocRaw === "string" ? pLocRaw : pLoc?.address || pLoc?.name) ||
          day0?.pickupValue ||
          data.pickup_address ||
          data.pickup_location ||
          "";

        if (pLoc) {
          setPickupLoc(pLoc);
          onPickupChange?.(pLoc);
        }
        if (resolvedPickupAddr) {
          setPickupValue(resolvedPickupAddr);
          originalPickupRef.current = resolvedPickupAddr;
        }

        const dLocRaw = d.dropoff || day0?.dropoffLoc || day0?.dropoff;
        const dLoc =
          dLocRaw && typeof dLocRaw === "object"
            ? {
                ...dLocRaw,
                coordinate:
                  dLocRaw.coordinate ||
                  (typeof dLocRaw.lat === "number" && typeof (dLocRaw.lon ?? dLocRaw.lng) === "number"
                    ? { lat: dLocRaw.lat, lon: dLocRaw.lon ?? dLocRaw.lng }
                    : undefined),
                isAutoDetected: false,
              }
            : null;
        const resolvedDropoffAddr =
          (typeof dLocRaw === "string" ? dLocRaw : dLoc?.address || dLoc?.name) ||
          day0?.dropoffValue ||
          data.dropoff_address ||
          data.dropoff_location ||
          "";

        if (dLoc) {
          setDropoffLoc(dLoc);
          onDropoffChange?.(dLoc);
        }
        if (resolvedDropoffAddr) {
          setDropoffValue(resolvedDropoffAddr);
          originalDropoffRef.current = resolvedDropoffAddr;
        }

        if (d.returnLoc) {
          setReturnValue(d.returnLoc.address || "");
          setReturnLoc(d.returnLoc);
          onReturnChange?.(d.returnLoc);
        }

        // Sync Country & City Context from saved quotation
        const cCode = String(
          d.countryCode || data.country_code || pLoc?.countryCode || dLoc?.countryCode || ""
        )
          .trim()
          .toUpperCase();
        if (cCode) {
          const unit = cCode === "US" || cCode === "GB" ? "mi" : "km";
          const countryNames: Record<string, string> = {
            AE: "United Arab Emirates",
            US: "United States",
            ES: "Spain",
            MA: "Morocco",
            SA: "Saudi Arabia",
            GB: "United Kingdom",
          };
          setClientGeoContext((prev) => ({
            ...prev,
            countryCode: cCode,
            country: countryNames[cCode] || prev.country,
            city: pLoc?.raw?.properties?.city || pLoc?.city || prev.city,
            distanceUnit: unit,
            lat: pLoc?.coordinate?.lat ?? prev.lat,
            lon: pLoc?.coordinate?.lon ?? prev.lon,
          }));
          onCountryCodeChange?.(cCode);
          onDistanceUnitChange?.(unit);
        }

        // 4. Dates & Times (Unlocks location & schedule inputs immediately)
        const resolvedStartDate = normalizeIsoDate(d.startDate || day0?.dateStr || data.start_date, data.scheduled_at || data.pickup_date);
        const resolvedStartTime = to24HourClock(day0?.startTime || d.startTime) || "09:00";
        const lastStoreDay = hasStore ? d.multiDayStore[d.multiDayStore.length - 1] : null;
        const resolvedEndDate = normalizeIsoDate(d.endDate || lastStoreDay?.dateStr || data.end_date, resolvedStartDate);
        const resolvedEndTime = to24HourClock(day0?.endTime || d.endTime);

        if (resolvedStartDate) setStartDate(resolvedStartDate);
        if (resolvedStartTime) setStartTime(resolvedStartTime);
        if (resolvedEndDate) setEndDate(resolvedEndDate);
        if (resolvedEndTime) setEndTime(resolvedEndTime);

        // 5. Intermediate Stops & Per-Stop Hour/Minute Units
        const rawStops = (Array.isArray(day0?.stops) && day0.stops.length > 0 ? day0.stops : d.stops) || [];
        const unitMap: Record<string, "min" | "hr"> = {};
        const hydratedStops: StopEntry[] = rawStops.map((s: any, idx: number) => {
          const sid = String(s.id || `stop-${idx + 1}`);
          const sLoc =
            s.loc ||
            (typeof s.lat === "number" && typeof (s.lon ?? s.lng) === "number"
              ? { address: s.address, coordinate: { lat: s.lat, lon: s.lon ?? s.lng } }
              : null);
          if (sLoc && !sLoc.coordinate && typeof sLoc.lat === "number" && typeof (sLoc.lon ?? sLoc.lng) === "number") {
            sLoc.coordinate = { lat: sLoc.lat, lon: sLoc.lon ?? sLoc.lng };
          }
          const rawMins =
            typeof s.stopDurationMin === "number"
              ? s.stopDurationMin
              : typeof s.waitMin === "number"
                ? s.waitMin
                : rawTrip === "shuttle" ? 2 : 30;
          const isManual = Boolean(s.isManualWait);
          const mins = rawTrip === "shuttle" && !isManual ? 2 : rawMins;
          unitMap[sid] = mins >= 60 && mins % 60 === 0 ? "hr" : "min";
          return {
            id: sid,
            address: typeof s === "string" ? s : s.address || s.name || s.location || sLoc?.address || "",
            loc: sLoc,
            stopDurationMin: mins,
            isManualWait: isManual,
            waitConfirmed: true,
          };
        });

        setStopDurationUnit(unitMap);
        setStops(hydratedStops);
        onStopsChange?.(hydratedStops);

        // 6. Boarding & Offloading Wait Durations
        const resolvedPickupWait = day0?.pickupWaitMin ?? d.pickupWaitMin;
        if (resolvedPickupWait !== undefined && resolvedPickupWait !== null) {
          setIsPickupWaitCustom(true);
          setPickupWaitMin(Number(resolvedPickupWait));
          setPickupWaitUnit(Number(resolvedPickupWait) >= 60 && Number(resolvedPickupWait) % 60 === 0 ? "hr" : "min");
        }
        const resolvedDropoffWait = day0?.dropoffWaitMin ?? d.dropoffWaitMin;
        if (resolvedDropoffWait !== undefined && resolvedDropoffWait !== null) {
          setIsDropoffWaitCustom(true);
          setDropoffWaitMin(Number(resolvedDropoffWait));
          setDropoffWaitUnit(Number(resolvedDropoffWait) >= 60 && Number(resolvedDropoffWait) % 60 === 0 ? "hr" : "min");
        }

        // 7. Multi-Day / Day-1 Store Hydration (ensures !multiDayStore[activeDayIdx]?.startTime is NEVER true!)
        setActiveDayIdx(0);
        if (hasStore) {
          const normalizedStore = d.multiDayStore.map((dayItem: any, idx: number) => ({
            ...dayItem,
            dateStr: normalizeIsoDate(dayItem.dateStr, resolvedStartDate) || resolvedStartDate,
            startTime: to24HourClock(dayItem.startTime) || resolvedStartTime,
            endTime: to24HourClock(dayItem.endTime) || (idx === 0 ? resolvedEndTime : ""),
            pickupValue: dayItem.pickupValue || (idx === 0 ? resolvedPickupAddr : ""),
            pickupLoc: dayItem.pickupLoc || (idx === 0 ? pLoc : null),
            dropoffValue: dayItem.dropoffValue || (idx === 0 ? resolvedDropoffAddr : ""),
            dropoffLoc: dayItem.dropoffLoc || (idx === 0 ? dLoc : null),
            stops: idx === 0 && hydratedStops.length > 0 ? hydratedStops : dayItem.stops || [],
          }));
          setMultiDayStore(normalizedStore);
          onMultiDayStoreChange?.(normalizedStore);
        } else if (resolvedStartDate) {
          const synthesizedStore: DailyData[] = [
            {
              dateStr: resolvedStartDate,
              startTime: resolvedStartTime,
              endTime: resolvedEndTime,
              pickupValue: resolvedPickupAddr,
              pickupLoc: pLoc,
              dropoffValue: resolvedDropoffAddr,
              dropoffLoc: dLoc,
              stops: hydratedStops,
              routePolyline: d.routePolyline || null,
              pickupWaitMin: resolvedPickupWait !== undefined ? Number(resolvedPickupWait) : undefined,
              dropoffWaitMin: resolvedDropoffWait !== undefined ? Number(resolvedDropoffWait) : undefined,
            },
          ];
          setMultiDayStore(synthesizedStore);
          onMultiDayStoreChange?.(synthesizedStore);
        }

        // 8. Amenities, ADA & Route Metrics
        if (Array.isArray(d.selectedAmenities)) setSelectedAmenities(d.selectedAmenities);
        else if (Array.isArray(data.amenities)) setSelectedAmenities(data.amenities);
        if (d.adaRequired !== undefined) setAdaRequired(Boolean(d.adaRequired));
        if (d.adaVehicleCount !== undefined) setAdaVehicleCount(Math.max(1, Number(d.adaVehicleCount || 1)));

        if (day0?.routeDistance) {
          setRouteDistance(Number(day0.routeDistance));
        } else if (d.distance) {
          const isImperial = cCode === "US" || cCode === "GB";
          setRouteDistance(isImperial ? Number(d.distance) / 0.000621371 : Number(d.distance) * 1000);
        }
        if (day0?.routeDuration) {
          setRouteDuration(Number(day0.routeDuration));
        } else if (d.duration) {
          setRouteDuration(Number(d.duration));
        }
        if (Array.isArray(day0?.routeLegs)) {
          setRouteLegs(day0.routeLegs);
        } else if (Array.isArray(d.routeLegs)) {
          setRouteLegs(d.routeLegs);
        }
        if (d.routePolyline || day0?.routePolyline) {
          setRoutePolyline(d.routePolyline || day0?.routePolyline);
        }

        setTimeout(() => {
          isSwappingRef.current = false;
        }, 200);
      } catch (err) {
        console.error("Failed to hydrate saved quotation:", err);
        isSwappingRef.current = false;
      }
    }

    hydrateQuote();
  }, []);

  // Restore Itinerary from Local Storage (Only for genuine user-built routes, never initial auto-detected state or explicit CTA params)
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("saved_itinerary")
      const urlParams = new URLSearchParams(window.location.search);
      const hasExplicitEntryParams = Boolean(
        urlParams.get("quote") ||
        urlParams.get("pickup") ||
        urlParams.get("dropoff") ||
        urlParams.get("mode") ||
        urlParams.get("tripType") ||
        urlParams.get("city") ||
        urlParams.get("dest") ||
        urlParams.get("destination")
      );
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const hasRealDestination =
            (parsed?.dropoff && !parsed.dropoff.isAutoDetected) ||
            (typeof parsed?.dropoffValue === "string" && parsed.dropoffValue.trim().length >= 3 && (!parsed?.pickup?.isAutoDetected || parsed.dropoffValue !== parsed.pickup.address)) ||
            (Array.isArray(parsed?.stops) && parsed.stops.some((s: any) => String(s?.address || "").trim().length >= 3));
          const ageMs = parsed?.savedAt ? Date.now() - Date.parse(parsed.savedAt) : Infinity;
          const isValidDraft = parsed?.draftSchemaVersion === 2 && parsed?.isGenuineUserDraft === true && hasRealDestination && Number.isFinite(ageMs) && ageMs <= 12 * 3600 * 1000;

          if (!isValidDraft || hasExplicitEntryParams) {
            if (!urlParams.get("quote")) {
              localStorage.removeItem("saved_itinerary");
            }
            return;
          }
          setSavedItinerary(parsed);
          setShowRestoreDialog(true);
        } catch (e) {
          localStorage.removeItem("saved_itinerary");
        }
      }
    }
  }, []);

  const handleRestoreItinerary = () => {
    const d = savedItinerary;
    if (!d) return;

    if (d.passengers) {
      if (d.tripType === "shuttle") {
        setShuttleVehicles(d.passengers);
        setShuttleVehicleInput(String(d.passengers));
      } else {
        setPassengers(d.passengers);
        setPassengerInput(String(d.passengers));
      }
    }
    const activeDaySrc = (d.tripType === 'multi-day' && d.multiDayStore && d.multiDayStore.length > 0) ? d.multiDayStore[0] : d;

    const pLoc2 = activeDaySrc.pickup || activeDaySrc.pickupLoc;
    if (pLoc2) {
      setPickupValue(pLoc2.address || activeDaySrc.pickupValue || "");
      setPickupLoc(pLoc2);
      if (onPickupChange) onPickupChange(pLoc2);
      originalPickupRef.current = pLoc2.address || activeDaySrc.pickupValue || "";
    } else if (activeDaySrc.pickupValue) {
      setPickupValue(activeDaySrc.pickupValue);
    }

    const dLoc2 = activeDaySrc.dropoff || activeDaySrc.dropoffLoc;
    if (dLoc2) {
      setDropoffValue(dLoc2.address || activeDaySrc.dropoffValue || "");
      setDropoffLoc(dLoc2);
      if (onDropoffChange) onDropoffChange(dLoc2);
      originalDropoffRef.current = dLoc2.address || activeDaySrc.dropoffValue || "";
    } else if (activeDaySrc.dropoffValue) {
      setDropoffValue(activeDaySrc.dropoffValue);
    }

    if (d.returnLoc) {
      setReturnValue(d.returnLoc.address);
      setReturnLoc(d.returnLoc);
    } else if (d.returnValue) {
      setReturnValue(d.returnValue);
    }

    if (d.serviceMode) setServiceMode(d.serviceMode);
    if (d.startDate) setStartDate(d.startDate);
    if (activeDaySrc.startTime) setStartTime(activeDaySrc.startTime);
    if (d.endDate) setEndDate(d.endDate);
    if (activeDaySrc.endTime) setEndTime(activeDaySrc.endTime);
    if (d.tripType === "roundtrip" || d.tripType === "multi-day") {
      setShowReturn(true);
      setIsShuttle(false);
    } else if (d.tripType === "shuttle") {
      setIsShuttle(true);
      setShowReturn(false);
    } else {
      setShowReturn(false);
      setIsShuttle(false);
    }
    const isShuttleRestore = d.tripType === "shuttle";
    const rawStops = activeDaySrc.stops || d.stops || [];
    if (rawStops.length) {
      setStops(rawStops.map((s: any, idx: number) => {
        const rawWait = typeof s.stopDurationMin === 'number' ? s.stopDurationMin : (typeof s.waitMin === 'number' ? s.waitMin : (isShuttleRestore ? 2 : 15));
        const manualWait = Boolean(s.isManualWait);
        return {
          id: String(s.id || idx + 1),
          address: typeof s === 'string' ? s : (s.address || s.name || s.location || s.loc?.address || ''),
          loc: s.loc || (s.lat && s.lon ? { address: s.address, lat: s.lat, lon: s.lon } : null),
          stopDurationMin: isShuttleRestore && !manualWait ? 2 : rawWait,
          isManualWait: manualWait,
          waitConfirmed: true,
        };
      }));
    }
    if (isShuttleRestore) {
      setPickupWaitMin(5);
      setDropoffWaitMin(5);
      setIsPickupWaitCustom(false);
      setIsDropoffWaitCustom(false);
    } else {
      if (activeDaySrc.pickupWaitMin !== undefined) setPickupWaitMin(activeDaySrc.pickupWaitMin);
      if (activeDaySrc.dropoffWaitMin !== undefined) setDropoffWaitMin(activeDaySrc.dropoffWaitMin);
    }
    if (d.multiDayStore) setMultiDayStore(d.multiDayStore);
    if (d.selectedAmenities) setSelectedAmenities(d.selectedAmenities);
    if (d.adaRequired) setAdaRequired(d.adaRequired);
    if (d.adaVehicleCount) setAdaVehicleCount(d.adaVehicleCount);

    setShowRestoreDialog(false);
  }

  const handleClearRestore = () => {
    localStorage.removeItem("saved_itinerary")
    setShowRestoreDialog(false)
  }

  // Scheduled fields — startTime & endTime automatically start at reasonable hours
  const [startDate, setStartDate] = React.useState("")
  const [startTime, setStartTime] = React.useState("09:00")
  const [pickupArrivalTime, setPickupArrivalTime] = React.useState("09:00")
  const [endDate, setEndDate] = React.useState("")
  const [endTime, setEndTime] = React.useState("17:00")
  // Default = false (All Selected Hours honored, with waiting time automatically split across stops!)
  const [syncEndTime, setSyncEndTime] = React.useState(false)
  const [proactiveTimingNotice, setProactiveTimingNotice] = React.useState<string>("")

  // ATA engine state
  const [routeDuration, setRouteDuration] = React.useState<number | null>(null) // seconds
  const [routeDistance, setRouteDistance] = React.useState<number | null>(null) // meters
  const [routePolyline, setRoutePolyline] = React.useState<any>(null) // geometry/polyline
  const [routeLegs, setRouteLegs] = React.useState<any[] | null>(null) // Array of legs for route calculation
  const [ataDate, setAtaDate] = React.useState("")
  const [ataTime, setAtaTime] = React.useState("")
  const [ataAutoFixed, setAtaAutoFixed] = React.useState(false)
  const [routeLoading, setRouteLoading] = React.useState(false)

  // ── Trip Type & Active Trip ────────────────────────────────────────────────
  type TripType = 'one-way' | 'roundtrip' | 'shuttle' | 'multi-day'
  // Shuttle-specific & Smart Group-Size Dynamic Boarding/Offloading Waits
  const [pickupWaitMin, setPickupWaitMin] = React.useState(10)
  const [pickupWaitUnit, setPickupWaitUnit] = React.useState<'min' | 'hr'>('min')
  const [isPickupWaitCustom, setIsPickupWaitCustom] = React.useState(false)
  const [dropoffWaitMin, setDropoffWaitMin] = React.useState(10)
  const [dropoffWaitUnit, setDropoffWaitUnit] = React.useState<'min' | 'hr'>('min')
  const [isDropoffWaitCustom, setIsDropoffWaitCustom] = React.useState(false)
  const [userConfirmedExtendedStandby, setUserConfirmedExtendedStandby] = React.useState(false)
  type StopEntry = { id: string; address: string; loc: any; stopDurationMin: number; waitConfirmed?: boolean; isManualWait?: boolean }
  const [stops, setStops] = React.useState<StopEntry[]>([])
  const [stopDurationUnit, setStopDurationUnit] = React.useState<Record<string, 'min' | 'hr'>>({}) // per-stop unit toggle
  const [shuttleTotalSec, setShuttleTotalSec] = React.useState<number | null>(null)
  const [shuttleLoading, setShuttleLoading] = React.useState(false)
  const [manualShuttleInterval, setManualShuttleInterval] = React.useState<number | null>(null)

  const [showReturn, setShowReturn] = React.useState(false)
  const [hasSelectedTripType, setHasSelectedTripType] = React.useState(true)

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("saved_itinerary")
      const urlParams = new URLSearchParams(window.location.search);
      if (saved || urlParams.get("quote")) {
        setHasSelectedTripType(true);
      }

      // Deep link parameters from landing page (transhola.com)
      if (urlParams.get("pickup") || urlParams.get("dropoff") || urlParams.get("passengers")) {
        setHasSelectedTripType(true);
        const p = urlParams.get("pickup");
        if (p) {
          setPickupValue(p);
        }
        const d = urlParams.get("dropoff");
        if (d) {
          setDropoffValue(d);
        }
        const pax = parseInt(urlParams.get("passengers") || "", 10);
        if (!isNaN(pax) && pax > 0) {
          setPassengers(pax);
          setPassengerInput(String(pax));
        }
        const trip = urlParams.get("tripType");
        if (trip === "round_trip" || trip === "roundtrip") {
          setShowReturn(true);
          setIsShuttle(false);
        } else if (trip === "shuttle") {
          setIsShuttle(true);
          setShowReturn(false);
        } else if (trip === "one_way" || trip === "oneway") {
          setShowReturn(false);
          setIsShuttle(false);
        } else if (trip === "multiday" || trip === "multi-day") {
          setShowReturn(true);
          setIsShuttle(false);
          setRoundTripMode('continuous');
        }
        const dt = urlParams.get("date");
        if (dt) setStartDate(dt);
        const tm = urlParams.get("time");
        if (tm) setStartTime(tm);
        const rdt = urlParams.get("returnDate");
        if (rdt) setEndDate(rdt);
        const rtm = urlParams.get("returnTime");
        if (rtm) setEndTime(rtm);
        const daysParam = parseInt(urlParams.get("days") || "", 10);
        if (daysParam > 1 && dt) {
          const store: DailyData[] = [];
          for (let i = 0; i < daysParam; i++) {
            const nextD = new Date(dt);
            nextD.setDate(nextD.getDate() + i);
            const dateStr = nextD.toISOString().split('T')[0];
            store.push({
              dateStr,
              startTime: tm || '09:00',
              pickupValue: p || '',
              pickupLoc: null,
              dropoffValue: d || '',
              dropoffLoc: null,
              stops: [],
              routePolyline: null
            });
          }
          setMultiDayStore(store);
        }
        const stopsParam = urlParams.get("stops");
        if (stopsParam) {
          try {
            const parsedStops = JSON.parse(stopsParam);
            if (Array.isArray(parsedStops)) {
              setStops(parsedStops.map((s: any, idx: number) => ({
                id: `stop-${idx}-${Date.now()}`,
                address: s.address || '',
                loc: s.loc || null,
                stopDurationMin: s.waitMin || 15
              })));
            }
          } catch(e) {}
        }
      }
    }
  }, []);

  // ── Multi-Day Logic ────────────────────────────────────────────────────────
  type DailyData = { dateStr: string; startTime: string; endTime?: string; pickupValue: string; pickupLoc: any; dropoffValue: string; dropoffLoc: any; stops: StopEntry[]; routePolyline?: any; returnValue?: string; returnLoc?: any; pickupWaitMin?: number; dropoffWaitMin?: number; routeDistance?: number; routeDuration?: number; routeLegs?: any[] }
  const [shuttleAutoStops, setShuttleAutoStops] = React.useState<boolean>(false)

  const [multiDayStore, setMultiDayStore] = React.useState<DailyData[]>([])
  const [activeDayIdx, setActiveDayIdx] = React.useState(0)
  const isSwappingRef = React.useRef(false)

  const [shuttleStaggered, setShuttleStaggered] = React.useState(true)
  const [shuttleVehicleOvertimes, setShuttleVehicleOvertimes] = React.useState<Record<number, boolean>>({})
  const [shuttleVehicleEndings, setShuttleVehicleEndings] = React.useState<Record<number, string>>({})
  const [shuttleVehicleCustomLoops, setShuttleVehicleCustomLoops] = React.useState<Record<number, number>>({})
  const [shuttleWaypoints, setShuttleWaypoints] = React.useState<{ id: string, name: string, cumulativeSec: number, cumulativeDistM?: number }[]>([])
  const [shuttleReturnSec, setShuttleReturnSec] = React.useState<number | null>(null)
  const [shuttleRouteMetrics, setShuttleRouteMetrics] = React.useState<{
    isClosedCircuit: boolean
    outboundSec: number
    outboundDistM: number
    returnWaySec: number
    returnWayDistM: number
    roundTripDistM: number
  } | null>(null)

  const tripType = React.useMemo<TripType>(() => {
    if (isShuttle) return 'shuttle'
    if (multiDayStore.length > 1 && !(showReturn && roundTripMode === 'transfer')) return 'multi-day'
    if (showReturn) return 'roundtrip'
    return 'one-way'
  }, [showReturn, multiDayStore.length, isShuttle, roundTripMode])

  const hasDistinctActivityDropoffForAi = React.useMemo(() => {
    if (tripType !== 'roundtrip' || roundTripMode !== 'continuous' || !dropoffLoc) return false
    if (!pickupLoc?.coordinate || !dropoffLoc?.coordinate) {
      const pStr = String(pickupValue || '').trim().toLowerCase()
      const dStr = String(dropoffValue || '').trim().toLowerCase()
      return dStr.length > 2 && pStr !== dStr
    }
    const dLat = Math.abs(Number(pickupLoc.coordinate.lat) - Number(dropoffLoc.coordinate.lat))
    const dLon = Math.abs(Number(pickupLoc.coordinate.lon) - Number(dropoffLoc.coordinate.lon))
    return !(dLat < 0.0012 && dLon < 0.0012)
  }, [tripType, roundTripMode, pickupLoc, dropoffLoc, pickupValue, dropoffValue])

  const smartGroupWaitThresholds = React.useMemo(() => {
    const effectiveMode =
      tripType === 'roundtrip' && roundTripMode === 'transfer' ? 'one-way' : tripType
    const activeStart =
      (tripType === 'multi-day' || tripType === 'roundtrip')
        ? (multiDayStore[activeDayIdx]?.startTime || startTime)
        : startTime
    const activeEnd =
      (tripType === 'multi-day' || tripType === 'roundtrip')
        ? (multiDayStore[activeDayIdx]?.endTime || endTime)
        : endTime

    return computeSmartAiWaitDurations({
      passengers,
      mode: effectiveMode,
      startTime: activeStart,
      endTime: effectiveMode === 'one-way' ? null : activeEnd,
      routeDurationSec: routeDuration,
      stopsCount: stops.length,
      pickupAddress: pickupValue,
      dropoffAddress: dropoffValue,
      hasDistinctActivityDropoff: hasDistinctActivityDropoffForAi,
    })
  }, [
    passengers,
    tripType,
    roundTripMode,
    multiDayStore,
    activeDayIdx,
    startTime,
    endTime,
    routeDuration,
    stops.length,
    pickupValue,
    dropoffValue,
    hasDistinctActivityDropoffForAi,
  ])

  React.useEffect(() => {
    const { minPickup, minDropoff, minStop, defaultPickup, defaultDropoff, defaultStop } = smartGroupWaitThresholds
    if (!isPickupWaitCustom || pickupWaitMin < minPickup) {
      setPickupWaitMin(defaultPickup)
    }
    if (!isDropoffWaitCustom || dropoffWaitMin < minDropoff) {
      setDropoffWaitMin(defaultDropoff)
    }
    setStops((prev) => {
      let changed = false
      const next = prev.map((s) => {
        if (!s.isManualWait) {
          const target = Math.max(minStop, defaultStop)
          if (s.stopDurationMin !== target) {
            changed = true
            return { ...s, stopDurationMin: target }
          }
          return s
        }
        if ((s.stopDurationMin || 0) < minStop) {
          changed = true
          return { ...s, stopDurationMin: minStop }
        }
        return s
      })
      return changed ? next : prev
    })
  }, [smartGroupWaitThresholds, isPickupWaitCustom, isDropoffWaitCustom])

  React.useEffect(() => {
    if (onTripTypeChange) {
      onTripTypeChange(tripType === 'one-way' ? 'oneway' : tripType);
    }
  }, [tripType, onTripTypeChange]);

  React.useEffect(() => {
    if (onShuttleVehiclesChange) {
      onShuttleVehiclesChange(shuttleVehicles);
    }
  }, [shuttleVehicles, onShuttleVehiclesChange]);

  // Auto-save itinerary draft
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    let cCode = (pickupLoc?.countryCode || clientGeoContext.countryCode || "US").toUpperCase();
    if (!pickupLoc?.countryCode && clientGeoContext.country) {
      const c = clientGeoContext.country.toLowerCase();
      if (c.includes("united states") || c === "usa") cCode = "US";
      else if (c.includes("emirates") || c === "uae") cCode = "AE";
      else if (c.includes("saudi") || c === "ksa") cCode = "SA";
      else if (c.includes("kingdom") || c === "uk") cCode = "GB";
    }

    const payload = {
      draftSchemaVersion: 2,
      isGenuineUserDraft: true,
      savedAt: new Date().toISOString(),
      pickupValue,
      pickup: pickupLoc,
      dropoffValue,
      dropoff: dropoffLoc,
      returnValue,
      returnLoc,
      startDate,
      startTime,
      endDate,
      endTime,
      tripType,
      roundTripMode: showReturn && !isShuttle ? roundTripMode : undefined,
      serviceMode,
      countryCode: cCode,
      country: clientGeoContext.country,
      timeZone: (clientGeoContext as any).timeZone || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined),
      distanceUnit: clientGeoContext.distanceUnit,
      passengers: tripType === 'shuttle' ? shuttleVehicles : passengers,
      stops,
      pickupWaitMin,
      dropoffWaitMin,
      multiDayStore,
      selectedAmenities,
      adaRequired,
      adaVehicleCount,
      distance: routeDistance ? Math.round(clientGeoContext.distanceUnit === 'mi' ? routeDistance * 0.000621371 : routeDistance / 1000) : 40,
      duration: routeDuration || 3600,
      routePolyline,
      shuttleVehicles,
      manualShuttleInterval,
      shuttleVehicleOvertimes,
      shuttleVehicleEndings
    };

    // Only persist when the user has genuinely entered a destination or intermediate stop (never auto-detected initial state)
    const hasGenuineDropoff =
      (Boolean(dropoffLoc) && !(dropoffLoc as any).isAutoDetected) ||
      (Boolean(dropoffValue && dropoffValue.trim().length >= 3) && !(pickupLoc && (pickupLoc as any).isAutoDetected && dropoffValue === pickupLoc.address));
    const hasGenuineStops = stops.some((s) => (s.address || '').trim().length >= 3);

    if (hasGenuineDropoff || hasGenuineStops) {
      localStorage.setItem("saved_itinerary", JSON.stringify(payload));
    }
  }, [pickupValue, dropoffValue, pickupLoc, dropoffLoc, returnValue, returnLoc, startDate, startTime, endDate, endTime, tripType, serviceMode, clientGeoContext, passengers, shuttleVehicles, stops, pickupWaitMin, dropoffWaitMin, multiDayStore, selectedAmenities, adaRequired, adaVehicleCount]);



  // Auto-generate Return Transfer when A->B is set in Transfer Mode
  React.useEffect(() => {
    if (showReturn && !isShuttle && roundTripMode === 'transfer') {
      if (multiDayStore.length <= 1 && pickupLoc && dropoffLoc && activeDayIdx === 0) {
        setMultiDayStore(prev => {
          if (prev.length > 1) return prev; // Already generated

          const t1 = {
            dateStr: startDate,
            startTime: startTime || '09:00',
            endTime: endTime || '',
            pickupValue,
            pickupLoc,
            dropoffValue,
            dropoffLoc,
            stops,
            routePolyline,
            returnValue,
            returnLoc,
            pickupWaitMin,
            dropoffWaitMin
          };

          const t2 = {
            dateStr: startDate,
            startTime: startTime || '09:00',
            endTime: '',
            pickupValue: dropoffValue,
            pickupLoc: dropoffLoc,
            dropoffValue: pickupValue,
            dropoffLoc: pickupLoc,
            stops: [],
            routePolyline: null,
            returnValue,
            returnLoc,
            pickupWaitMin,
            dropoffWaitMin
          };

          return [t1, t2];
        });
      }
    }
  }, [showReturn, isShuttle, roundTripMode, pickupLoc, dropoffLoc, activeDayIdx, multiDayStore.length]);

  // Save changes to active day
  React.useEffect(() => {
    if (isSwappingRef.current) return
    if (multiDayStore.length === 0) return
    setMultiDayStore(prev => {
      const nextStore = [...prev]
      const oldDropoff = nextStore[activeDayIdx].dropoffValue

      nextStore[activeDayIdx] = {
        ...nextStore[activeDayIdx],
        pickupValue, pickupLoc, dropoffValue, dropoffLoc, stops, startTime, endTime, routePolyline, pickupWaitMin, dropoffWaitMin, returnValue, returnLoc, routeDistance: routeDistance || undefined, routeDuration: routeDuration || undefined, routeLegs: routeLegs || undefined
      }

      // Auto-propagate dropoff to the next day's pickup
      if (activeDayIdx + 1 < nextStore.length) {
        const nextDay = nextStore[activeDayIdx + 1]
        // If next day's pickup is empty, or it exactly matches what our dropoff *used* to be, update it
        if (!nextDay.pickupValue || nextDay.pickupValue === oldDropoff) {
          nextStore[activeDayIdx + 1] = {
            ...nextDay,
            pickupValue: dropoffValue,
            pickupLoc: dropoffLoc
          }
        }
      }
      return nextStore
    })
  }, [pickupValue, pickupLoc, dropoffValue, dropoffLoc, stops, startTime, endTime, routePolyline, pickupWaitMin, dropoffWaitMin, returnValue, returnLoc, activeDayIdx, routeDistance, routeDuration, routeLegs])

  React.useEffect(() => {
    if (onMultiDayStoreChange) {
      onMultiDayStoreChange(multiDayStore)
    }
  }, [multiDayStore, onMultiDayStoreChange])

  const handleTabSwitch = (idx: number) => {
    isSwappingRef.current = true
    setActiveDayIdx(idx)
    const target = multiDayStore[idx]
    if (target) {
      setStartTime(target.startTime || '')
      setEndTime(target.endTime || '')
      setPickupValue(target.pickupValue || '')
      setPickupLoc(target.pickupLoc || null)
      setDropoffValue(target.dropoffValue || '')
      setDropoffLoc(target.dropoffLoc || null)
      if (target.pickupWaitMin !== undefined) setPickupWaitMin(target.pickupWaitMin)
      if (target.dropoffWaitMin !== undefined) setDropoffWaitMin(target.dropoffWaitMin)
      if (target.returnLoc !== undefined) {
        setReturnLoc(target.returnLoc)
        setReturnValue(target.returnValue || '')
      }
      setStops(target.stops || [])
      setRoutePolyline(target.routePolyline || null)
      setRouteLegs(target.routeLegs || null)

      // Update map visually for this day
      if (onPickupChange) onPickupChange(target.pickupLoc || null)
      if (onDropoffChange) onDropoffChange(target.dropoffLoc || null)
      if (onReturnChange) onReturnChange(target.returnLoc || null)
      if (onStopsChange) onStopsChange(target.stops || [])
    }
    setTimeout(() => { isSwappingRef.current = false }, 50)
  }

  const getLegEtaInfo = React.useCallback((index: number) => {
    if (!routeLegs) return null;
    let cumDistance = 0;
    let cumDuration = pickupWaitMin * 60; // Include pickup wait time
    for (let i = 0; i <= index; i++) {
      if (!routeLegs[i]) return null;
      cumDistance += routeLegs[i].distance || 0;
      cumDuration += routeLegs[i].duration || 0;
      if (i < index) {
        if (i < stops.length) {
          cumDuration += (stops[i]?.stopDurationMin || 0) * 60;
        } else if (i === stops.length && tripType !== 'one-way') {
          cumDuration += dropoffWaitMin * 60;
        }
      }
    }
    const smartDuration = Math.ceil(cumDuration * 1.15); // Add 15% traffic buffer

    const activeDate = tripType === 'multi-day' ? (multiDayStore[activeDayIdx]?.dateStr || startDate) : startDate;
    let eta = null;
    let departEta = null;
    if (activeDate && startTime) {
      eta = addSecondsToDatetime(activeDate, startTime, smartDuration);

      let waitMin = 0;
      if (index < stops.length) waitMin = stops[index]?.stopDurationMin || 0;
      else if (index === stops.length) waitMin = dropoffWaitMin || 0;

      if (waitMin > 0) departEta = addSecondsToDatetime(eta.date, eta.time, waitMin * 60);
      else departEta = eta;
    }

    return {
      distance: cumDistance,
      duration: smartDuration,
      eta,
      departEta
    };
  }, [routeLegs, startDate, startTime, stops, tripType, activeDayIdx, multiDayStore, pickupWaitMin, dropoffWaitMin]);

  const formatEtaStr = React.useCallback((etaObj: { date: string, time: string } | null) => {
    if (!etaObj) return null;
    const activeDate = tripType === 'multi-day' ? (multiDayStore[activeDayIdx]?.dateStr || startDate) : startDate;
    let dayOffset = '';
    if (etaObj.date && activeDate && etaObj.date !== activeDate) {
      const diff = Math.round((new Date(etaObj.date).getTime() - new Date(activeDate).getTime()) / 86400000);
      if (diff > 0) dayOffset = `+${diff}d`;
    }
    return (
      <React.Fragment>
        {formatTimeStr(etaObj.time)}
        {dayOffset && <span style={{ color: '#64748b', fontSize: '10px', fontWeight: 700, marginLeft: '4px' }}>{dayOffset}</span>}
      </React.Fragment>
    );
  }, [startDate, tripType, activeDayIdx, multiDayStore]);

  const addStop = () => {
    setProactiveTimingNotice("")
    setStops(prev => {
      const preview = computeSmartAiWaitDurations({
        passengers,
        mode: tripType === 'roundtrip' && roundTripMode === 'transfer' ? 'one-way' : tripType,
        startTime,
        endTime: tripType === 'one-way' || (tripType === 'roundtrip' && roundTripMode === 'transfer') ? null : endTime,
        routeDurationSec: routeDuration,
        stopsCount: prev.length + 1,
        pickupAddress: pickupValue,
        dropoffAddress: dropoffValue,
        hasDistinctActivityDropoff: hasDistinctActivityDropoffForAi,
      })
      const nextStopWait = preview.defaultStop
      return [
        ...prev.map((s) => (s.isManualWait ? s : { ...s, stopDurationMin: nextStopWait })),
        {
          id: Date.now().toString(),
          address: '',
          loc: null,
          stopDurationMin: nextStopWait,
          waitConfirmed: true,
          isManualWait: false,
        },
      ]
    })
  }
  const removeStop = (id: string) => {
    setProactiveTimingNotice("")
    setStops(prev => prev.filter(s => s.id !== id))
  }
  const updateStop = (id: string, updates: any) => setStops(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s))

  React.useEffect(() => {
    if (tripType === "roundtrip" && returnLoc === null && dropoffLoc !== null) {
      setReturnLoc(pickupLoc)
      setReturnValue(pickupValue)
    }
  }, [tripType])

  // ── Validation ────────────────────────────────────────────────────────────
  const isFormValid = React.useMemo(() => {
    if (tripType === 'multi-day' || (tripType === 'roundtrip' && roundTripMode === 'transfer')) {
      if (multiDayStore.length === 0) return false;
      for (const day of multiDayStore) {
         if (!day.pickupLoc || !day.dropoffLoc) return false;
         if (day.pickupLoc.address === day.dropoffLoc.address) return false;
         if (serviceMode === 'scheduled' && (!day.dateStr || !day.startTime)) return false;
      }
    } else {
      const hasLocations = !!pickupLoc && !!dropoffLoc;
      if (!hasLocations) return false;
      if (tripType === 'one-way' && pickupLoc.address === dropoffLoc.address) return false;
      if (serviceMode === "scheduled") {
        if (!startDate || !startTime) return false;
        if (tripType === 'shuttle') {
          if (!endTime) return false;
        }
        if (tripType === 'roundtrip' && roundTripMode === 'continuous') {
          if (!endDate || !endTime) return false;
        }
      }
    }
    return true;
  }, [pickupLoc, dropoffLoc, serviceMode, startDate, startTime, tripType, endTime, roundTripMode, endDate, multiDayStore, passengerInput, shuttleVehicleInput])

  const missingFields = React.useMemo(() => {
    const missing: string[] = []
    const activePaxRaw = (tripType === 'shuttle' ? shuttleVehicleInput : passengerInput).trim()
    if (!activePaxRaw || isNaN(parseInt(activePaxRaw, 10)) || parseInt(activePaxRaw, 10) < 1) {
      missing.push("passengers")
    }

    if (tripType === 'multi-day' || (tripType === 'roundtrip' && roundTripMode === 'transfer')) {
       const activeDay = multiDayStore[activeDayIdx]
       if (activeDay) {
          if (!activeDay.pickupLoc) missing.push("pickup")
          if (!activeDay.dropoffLoc) missing.push("dropoff")
          if (activeDay.pickupLoc && activeDay.dropoffLoc && activeDay.pickupLoc.address === activeDay.dropoffLoc.address) {
             missing.push("same-location")
          }
          if (serviceMode === 'scheduled') {
             if (!activeDay.dateStr) missing.push("date")
             if (!activeDay.startTime) missing.push("start time")
          }
       }
    } else {
      if (!pickupLoc) missing.push("pickup")
      if (!dropoffLoc) missing.push("dropoff")
      if (tripType === 'one-way' && pickupLoc && dropoffLoc && pickupLoc.address === dropoffLoc.address) {
         missing.push("same-location")
      }
      if (serviceMode === "scheduled" && !startDate) missing.push("date")
      if (serviceMode === "scheduled" && !startTime) missing.push("start time")
      if (serviceMode === "scheduled" && tripType === 'shuttle' && !endTime) missing.push("finish time")
      if (serviceMode === "scheduled" && tripType === 'roundtrip' && roundTripMode === 'continuous') {
        if (!endDate) missing.push("return date")
        if (!endTime) missing.push("return time")
      }
    }
    return missing
  }, [pickupLoc, dropoffLoc, serviceMode, startDate, startTime, tripType, endTime, roundTripMode, endDate, multiDayStore, activeDayIdx, passengerInput, shuttleVehicleInput, passengers, shuttleVehicles])

  const hasEnteredValidPax = React.useMemo(() => {
    const raw = (tripType === 'shuttle' ? shuttleVehicleInput : passengerInput).trim()
    const num = parseInt(raw, 10)
    return raw !== '' && !isNaN(num) && num >= 1
  }, [tripType, shuttleVehicleInput, passengerInput])

  const hasSelectedValidDate = React.useMemo(() => {
    const d = multiDayStore.length > 0 ? multiDayStore[activeDayIdx]?.dateStr : startDate
    return Boolean(d)
  }, [multiDayStore, activeDayIdx, startDate])

  const hasSelectedValidStartTime = React.useMemo(() => {
    if (serviceMode !== 'scheduled') return true
    const t = tripType === 'one-way' ? startTime : (multiDayStore[activeDayIdx]?.startTime || startTime)
    return Boolean(t)
  }, [serviceMode, tripType, startTime, multiDayStore, activeDayIdx])

  const isItineraryLocked = !hasEnteredValidPax || !hasSelectedValidDate || !hasSelectedValidStartTime

  React.useEffect(() => {
    onItineraryLockedChange?.(isItineraryLocked)
  }, [isItineraryLocked, onItineraryLockedChange])

  // Sync stops to parent (and to the map) whenever the list changes
  React.useEffect(() => { onStopsChange?.(stops) }, [stops])

  // Reset schedule/stops when trip type changes
  React.useEffect(() => {
    if (tripType !== 'shuttle') {
      // Don't arbitrarily clear stops here if they just changed to roundtrip to remove it
    }
    setShuttleTotalSec(null)
    setAtaDate('')
    setAtaTime('')
    if (tripType === 'one-way') {
      setEndDate('')
      setEndTime('')
    }
  }, [tripType])

  const detectLocation = React.useCallback((isManual = false) => {
    GisClient.locateClientAndPickupCurb(isManual, clientGeoContext)
      .then((res) => {
        if (!res) return
        const snapped = res.pickupCurb
        onClientPhysicalLocationChange?.({
          lat: res.clientPosition.lat,
          lon: res.clientPosition.lon,
          displayLabel: res.clientPosition.displayLabel,
          buildingName: res.clientPosition.buildingName,
        })
        onUserLocationDetected?.({ lat: snapped.lat, lon: snapped.lon })
        const loc = {
          address: snapped.address,
          name: snapped.name,
          coordinate: { lat: snapped.lat, lon: snapped.lon },
          countryCode: snapped.countryCode,
          isAutoDetected: !isManual,
        }
        setPickupValue(snapped.address)
        setPickupLoc(loc)

        if (snapped.city || snapped.countryCode) {
          setClientGeoContext(prev => ({
            ...prev,
            city: snapped.city || prev.city,
            country: snapped.country || prev.country,
            countryCode: snapped.countryCode || prev.countryCode,
            lat: snapped.lat,
            lon: snapped.lon,
          }))
        }

        if (onPickupChange) onPickupChange(loc)
      })
      .catch(() => {})
  }, [onPickupChange, onUserLocationDetected, onClientPhysicalLocationChange, clientGeoContext])

  const [detectedPhysicalContext, setDetectedPhysicalContext] = React.useState<{ city: string; country: string; countryCode: string; lat: number; lon: number } | null>(null)

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const handleCountrySwitch = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail || !detail.countryCode) return;
      const nextCode = String(detail.countryCode).toUpperCase();
      setClientGeoContext(prev => ({
        ...prev,
        city: detail.city || prev.city,
        country: detail.countryName || detail.country || nextCode,
        countryCode: nextCode,
        distanceUnit: (nextCode === 'US' || nextCode === 'GB') ? 'mi' : 'km',
        lat: Number(detail.lat || prev.lat),
        lon: Number(detail.lon || prev.lon),
      }));
    };
    window.addEventListener("transhola:switch-country", handleCountrySwitch);
    return () => window.removeEventListener("transhola:switch-country", handleCountrySwitch);
  }, []);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const hasSavedDraft = Boolean(urlParams.get("quote") || localStorage.getItem("saved_itinerary"));
      // Zero-Cost Cloudflare / Go ML Edge Context Detection ($0 API cost)
      GisClient.detectEdgeContext()
        .then(ctx => {
          if (ctx && ctx.countryCode) {
            setDetectedPhysicalContext({
              city: ctx.city,
              country: ctx.country,
              countryCode: ctx.countryCode,
              lat: ctx.lat,
              lon: ctx.lon,
            });
            if (!hasSavedDraft) {
              setClientGeoContext({
                city: ctx.city,
                country: ctx.country,
                countryCode: ctx.countryCode,
                distanceUnit: ctx.distanceUnit || ((ctx.countryCode === 'US' || ctx.countryCode === 'GB') ? 'mi' : 'km'),
                lat: ctx.lat,
                lon: ctx.lon,
              });
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!hasSavedDraft && navigator.geolocation) {
            // Atomic Client + Curb Locator (shared with page.tsx — guarantees "● You" and Initial Start Pin NEVER diverge!)
            GisClient.locateClientAndPickupCurb(false)
              .then((res) => {
                if (!res) return;
                const snapped = res.pickupCurb;
                onClientPhysicalLocationChange?.({
                  lat: res.clientPosition.lat,
                  lon: res.clientPosition.lon,
                  displayLabel: res.clientPosition.displayLabel,
                  buildingName: res.clientPosition.buildingName,
                });
                onUserLocationDetected?.({ lat: snapped.lat, lon: snapped.lon });
                if (snapped.city || snapped.countryCode) {
                  setDetectedPhysicalContext(prev => ({
                    city: snapped.city || prev?.city || 'Dubai',
                    country: snapped.country || prev?.country || 'United Arab Emirates',
                    countryCode: snapped.countryCode || prev?.countryCode || 'AE',
                    lat: snapped.lat,
                    lon: snapped.lon,
                  }));
                  setClientGeoContext(prev => {
                    const nextCc = snapped.countryCode || prev.countryCode;
                    return {
                      ...prev,
                      city: snapped.city || prev.city,
                      country: snapped.country || prev.country,
                      countryCode: nextCc,
                      distanceUnit: (nextCc === 'US' || nextCc === 'GB') ? 'mi' : 'km',
                      lat: snapped.lat,
                      lon: snapped.lon,
                    };
                  });
                }
              })
              .catch(() => {});
          }
        });
    }
  }, [])

  // ── Smart ATA Engine (per trip type) ─────────────────────────────────────

  // 1. One Way & Roundtrip: route between pickup→dropoff
  // Fetch per-leg so we can show ETA/distance under each intermediate stop
  React.useEffect(() => {
    const waypoints = [
      pickupLoc?.coordinate,
      ...stops.map(s => s.loc?.coordinate).filter(Boolean),
      dropoffLoc?.coordinate
    ].filter(Boolean)

    const isLoopSameOriginDest = Boolean(
      pickupLoc?.coordinate &&
      dropoffLoc?.coordinate &&
      ((Math.abs(Number(pickupLoc.coordinate.lat) - Number(dropoffLoc.coordinate.lat)) < 0.0012 &&
        Math.abs(Number(pickupLoc.coordinate.lon) - Number(dropoffLoc.coordinate.lon)) < 0.0012) ||
        (String(pickupLoc.address || '').trim().length > 3 &&
          String(pickupLoc.address || '').trim().toLowerCase() === String(dropoffLoc.address || '').trim().toLowerCase()))
    )

    if (((tripType === 'roundtrip' && roundTripMode === 'continuous') || tripType === 'shuttle') && waypoints.length >= 2 && !isLoopSameOriginDest) {
      waypoints.push(pickupLoc?.coordinate)
    }

    if (waypoints.length < 2) {
      setRouteDuration(null)
      setRouteDistance(null)
      setRoutePolyline(null)
      setRouteLegs(null)
      return
    }

    const compute = async () => {
      setRouteLoading(true)
      try {
        if (waypoints.length === 2) {
          // Simple A→B: single fetch
          const result = await GisClient.getRoute(waypoints, 'driving')
          const route = result?.routes?.[0] ?? result?.route ?? result
          const duration = route?.duration ?? 0
          const distance = route?.distance ?? 0
          setRouteDuration(duration)
          setRouteDistance(distance)
          setRoutePolyline(route?.geometry ?? route?.polyline ?? null)
          // Synthesise a single-leg array so getLegEtaInfo always has data
          setRouteLegs([{ distance, duration }])
        } else {
          // Multi-waypoint: fetch each segment individually
          const legPromises: Promise<{ distance: number; duration: number }>[] = []
          for (let i = 0; i < waypoints.length - 1; i++) {
            legPromises.push(
              GisClient.getRoute([waypoints[i], waypoints[i + 1]], 'driving').then(res => {
                const r = res?.routes?.[0] ?? res?.route ?? res
                return { distance: r?.distance ?? 0, duration: r?.duration ?? 0 }
              }).catch(() => ({ distance: 0, duration: 0 }))
            )
          }
          const legs = await Promise.all(legPromises)
          const totalDuration = legs.reduce((s, l) => s + l.duration, 0)
          const totalDistance = legs.reduce((s, l) => s + l.distance, 0)
          setRouteDuration(totalDuration)
          setRouteDistance(totalDistance)
          setRouteLegs(legs)
          // Also fetch full route for the polyline
          try {
            const result = await GisClient.getRoute(waypoints, 'driving')
            const route = result?.routes?.[0] ?? result?.route ?? result
            setRoutePolyline(route?.geometry ?? route?.polyline ?? null)
          } catch { setRoutePolyline(null) }
        }
      } catch {
        setRouteDuration(null)
        setRouteDistance(null)
        setRoutePolyline(null)
        setRouteLegs(null)
      } finally {
        setRouteLoading(false)
      }
    }
    compute()
  }, [pickupLoc, dropoffLoc, stops, tripType, roundTripMode, returnLoc])

  // 2. Shuttle: chain all waypoints (pickup → stops → dropoff) + wait times + exact leg distances
  React.useEffect(() => {
    if (tripType !== 'shuttle') {
      setShuttleRouteMetrics(null)
      return
    }
    const validStops = stops.filter(s => Boolean(s.loc?.coordinate))
    const waypoints = [
      pickupLoc?.coordinate,
      ...validStops.map(s => s.loc?.coordinate),
      dropoffLoc?.coordinate,
    ].filter(Boolean)
    if (waypoints.length < 2) {
      setShuttleTotalSec(null)
      setShuttleReturnSec(null)
      setShuttleRouteMetrics(null)
      return
    }

    const compute = async () => {
      setShuttleLoading(true)
      try {
        const cumulativeWps: { id: string; name: string; cumulativeSec: number; cumulativeDistM: number }[] = []
        const legRecords: { bufferedSec: number; distM: number; stopWaitSec: number }[] = []

        // Non-stop Round-Trip Shuttle: default 5 min at Start/End and 2 min at Stops
        const startWaitSec = Math.max(1, pickupWaitMin || 5) * 60
        let totalSec = startWaitSec
        let totalDistM = 0
        for (let i = 0; i < waypoints.length - 1; i++) {
          const result = await GisClient.getRoute([waypoints[i], waypoints[i + 1]], 'driving')
          const route = result?.routes?.[0] ?? result?.route ?? result
          const legSec: number = route?.duration ?? route?.legs?.[0]?.duration ?? 0
          const legDist: number = route?.distance ?? route?.legs?.[0]?.distance ?? 0
          const bufferedSec = Math.ceil(legSec * 1.15)
          totalSec += bufferedSec
          totalDistM += legDist

          let stopWaitSec = 0
          if (i < validStops.length) {
            const stopWaitMin = Math.max(1, validStops[i]?.stopDurationMin ?? 2)
            stopWaitSec = stopWaitMin * 60
            totalSec += stopWaitSec
            const wpId = validStops[i].id
            const wpName = validStops[i].loc?.address?.split(',')[0] || `Stop ${i + 1}`
            cumulativeWps.push({ id: wpId, name: wpName, cumulativeSec: totalSec, cumulativeDistM: totalDistM })
          }
          legRecords.push({ bufferedSec, distM: legDist, stopWaitSec })
        }

        // Check if Origin and Destination are already the same location (closed shuttle circuit)
        const firstWp = waypoints[0]
        const lastWp = waypoints[waypoints.length - 1]
        const isClosedCircuit =
          Math.abs(Number(firstWp.lat) - Number(lastWp.lat)) < 0.0012 &&
          Math.abs(Number(firstWp.lon) - Number(lastWp.lon)) < 0.0012

        if (isClosedCircuit) {
          const extraHubSec = Math.max(0, ((dropoffWaitMin || 5) - (pickupWaitMin || 5)) * 60)
          const fullCircuitSec = totalSec + extraHubSec
          let outboundSec = 0
          let outboundDistM = 0
          if (legRecords.length >= 2) {
            // Outbound = Start -> Stops up to last stop; Return = Last Stop -> Start
            outboundSec = startWaitSec
            for (let k = 0; k < legRecords.length - 1; k++) {
              outboundSec += legRecords[k].bufferedSec
              outboundDistM += legRecords[k].distM
              if (k < legRecords.length - 2) {
                outboundSec += legRecords[k].stopWaitSec
              }
            }
          } else {
            outboundSec = Math.ceil(fullCircuitSec / 2)
            outboundDistM = Math.round(totalDistM / 2)
          }
          const returnWaySec = Math.max(60, fullCircuitSec - outboundSec)
          const returnWayDistM = Math.max(0, totalDistM - outboundDistM)

          setShuttleWaypoints(cumulativeWps)
          setShuttleTotalSec(fullCircuitSec)
          setShuttleReturnSec(0)
          setShuttleRouteMetrics({
            isClosedCircuit: true,
            outboundSec,
            outboundDistM,
            returnWaySec,
            returnWayDistM,
            roundTripDistM: totalDistM,
          })
        } else {
          setShuttleWaypoints(cumulativeWps)
          setShuttleTotalSec(totalSec)
          // Fetch Non-Stop Return Leg (Destination [5m default] -> Origin)
          const endWaitSec = Math.max(1, dropoffWaitMin || 5) * 60
          let returnSec = endWaitSec
          const retResult = await GisClient.getRoute([lastWp, firstWp], 'driving')
          const retRoute = retResult?.routes?.[0] ?? retResult?.route ?? retResult
          const retLegSec: number = retRoute?.duration ?? retRoute?.legs?.[0]?.duration ?? 0
          const retLegDist: number = retRoute?.distance ?? retRoute?.legs?.[0]?.distance ?? 0
          returnSec += Math.ceil(retLegSec * 1.15)
          setShuttleReturnSec(returnSec)
          setShuttleRouteMetrics({
            isClosedCircuit: false,
            outboundSec: totalSec,
            outboundDistM: totalDistM,
            returnWaySec: returnSec,
            returnWayDistM: retLegDist,
            roundTripDistM: totalDistM + retLegDist,
          })
        }

      } catch {
        setShuttleTotalSec(null)
        setShuttleReturnSec(null)
        setShuttleRouteMetrics(null)
      } finally {
        setShuttleLoading(false)
      }
    }
    compute()
  }, [tripType, pickupLoc, dropoffLoc, stops, pickupWaitMin, dropoffWaitMin])

  const formatHumanWaitLabel = React.useCallback((mins: number) => {
    return formatSmartWaitDuration(mins)
  }, [])

  const isSamePickupAndDropoff = React.useMemo(() => {
    if (!pickupLoc?.coordinate || !dropoffLoc?.coordinate) return false
    const dLat = Math.abs(Number(pickupLoc.coordinate.lat) - Number(dropoffLoc.coordinate.lat))
    const dLon = Math.abs(Number(pickupLoc.coordinate.lon) - Number(dropoffLoc.coordinate.lon))
    if (dLat < 0.0012 && dLon < 0.0012) return true
    const a = String(pickupLoc.address || '').trim().toLowerCase()
    const b = String(dropoffLoc.address || '').trim().toLowerCase()
    return a.length > 3 && a === b
  }, [pickupLoc, dropoffLoc])

  // Computes total buffered driving minutes + identifies activity wait targets
  const computeCharterTimingBreakdown = React.useCallback((
    customStops = stops,
    customDropoffWait = dropoffWaitMin,
    customDropoffManual = isDropoffWaitCustom
  ) => {
    const totalDriveSec = Math.ceil((routeDuration || 0) * 1.15)
    const totalDriveMins = Math.ceil(totalDriveSec / 60)
    const validStopList = customStops.filter(s => Boolean(s.loc || (s.address && s.address.trim().length >= 2)))
    // Dropoff is an activity dwell stop ONLY on continuous roundtrips where Destination != Origin
    const dropoffIsActivityTarget =
      tripType === 'roundtrip' &&
      roundTripMode === 'continuous' &&
      Boolean(dropoffLoc) &&
      !isSamePickupAndDropoff

    const minS = smartGroupWaitThresholds.minStop
    const minD = smartGroupWaitThresholds.minDropoff

    let currentActivityWaitMins = validStopList.reduce((acc, s) => acc + (s.stopDurationMin || minS), 0)
    let minPossibleActivityWaitMins = validStopList.reduce((acc, s) => acc + (s.isManualWait ? (s.stopDurationMin || minS) : minS), 0)
    let pureMinBaselineActivityMins = validStopList.length * minS

    if (dropoffIsActivityTarget) {
      currentActivityWaitMins += customDropoffWait
      minPossibleActivityWaitMins += customDropoffManual ? customDropoffWait : minD
      pureMinBaselineActivityMins += minD
    }

    const fixedBoardingOffloadMins = pickupWaitMin + (dropoffIsActivityTarget ? 0 : (tripType !== 'one-way' ? minD : 0))
    const expectedTotalMins = totalDriveMins + fixedBoardingOffloadMins + currentActivityWaitMins
    const minEnforcedTotalMins = totalDriveMins + fixedBoardingOffloadMins + minPossibleActivityWaitMins
    const pureBaselineTotalMins = totalDriveMins + pickupWaitMin + (tripType !== 'one-way' ? minD : 0) + pureMinBaselineActivityMins

    return {
      totalDriveMins,
      validStopList,
      dropoffIsActivityTarget,
      fixedBoardingOffloadMins,
      expectedTotalMins,
      minEnforcedTotalMins,
      pureBaselineTotalMins,
    }
  }, [stops, dropoffWaitMin, isDropoffWaitCustom, routeDuration, tripType, roundTripMode, dropoffLoc, isSamePickupAndDropoff, smartGroupWaitThresholds, pickupWaitMin])

  // Proactively distributes the selected Start–End window across unpinned stops (or all stops when resetAll=true)
  const distributeSelectedWindowAcrossStops = React.useCallback((
    targetWindowMins: number,
    options?: {
      nextStops?: StopEntry[]
      nextDropoffWait?: number
      nextDropoffManual?: boolean
      resetAllManual?: boolean
      announceSource?: string
    }
  ) => {
    if (!routeDuration || (tripType !== 'roundtrip' && tripType !== 'multi-day')) return
    if (tripType === 'roundtrip' && roundTripMode === 'transfer') return

    const workingStops = (options?.nextStops || stops).map(s =>
      options?.resetAllManual ? { ...s, isManualWait: false, waitConfirmed: true } : { ...s }
    )
    const workingDropManual = options?.resetAllManual ? false : (options?.nextDropoffManual ?? isDropoffWaitCustom)
    let workingDropWait = options?.nextDropoffWait ?? dropoffWaitMin

    const {
      totalDriveMins,
      dropoffIsActivityTarget,
      fixedBoardingOffloadMins,
    } = computeCharterTimingBreakdown(workingStops, workingDropWait, workingDropManual)

    const minS = smartGroupWaitThresholds.minStop
    const minD = smartGroupWaitThresholds.minDropoff

    type DwellSlot = { kind: 'stop'; idx: number; id: string; minFloor: number; isManual: boolean; mins: number } | { kind: 'dropoff'; minFloor: number; isManual: boolean; mins: number }
    const slots: DwellSlot[] = []

    workingStops.forEach((s, idx) => {
      if (s.loc || (s.address && s.address.trim().length >= 2)) {
        slots.push({
          kind: 'stop',
          idx,
          id: s.id,
          minFloor: minS,
          isManual: Boolean(s.isManualWait),
          mins: Math.max(minS, s.stopDurationMin || minS),
        })
      }
    })
    if (dropoffIsActivityTarget) {
      slots.push({
        kind: 'dropoff',
        minFloor: minD,
        isManual: Boolean(workingDropManual),
        mins: Math.max(minD, workingDropWait || minD),
      })
    }

    if (slots.length === 0) return

    const manualSlots = slots.filter(sl => sl.isManual)
    const autoSlots = slots.filter(sl => !sl.isManual)
    const manualSum = manualSlots.reduce((acc, sl) => acc + sl.mins, 0)
    const minAutoSum = autoSlots.reduce((acc, sl) => acc + sl.minFloor, 0)
    const availableForAuto = targetWindowMins - totalDriveMins - fixedBoardingOffloadMins - manualSum

    if (autoSlots.length > 0 && availableForAuto >= minAutoSum) {
      // Split availableForAuto evenly across autoSlots in clean 5-minute increments!
      const rawEach = availableForAuto / autoSlots.length
      const baseEach = Math.max(0, Math.floor(rawEach / 5) * 5)
      let allocated = 0
      const nextAutoMins = autoSlots.map((sl) => {
        const val = Math.max(sl.minFloor, baseEach)
        allocated += val
        return val
      })
      let remainder = Math.max(0, Math.round((availableForAuto - allocated) / 5) * 5)
      let cursor = 0
      while (remainder >= 5 && nextAutoMins.length > 0) {
        nextAutoMins[cursor % nextAutoMins.length] += 5
        remainder -= 5
        cursor++
      }

      let stopsChanged = Boolean(options?.nextStops || options?.resetAllManual)
      const updatedUnitMap: Record<string, 'min' | 'hr'> = { ...stopDurationUnit }
      const adjustedLabels: string[] = []

      autoSlots.forEach((sl, aIdx) => {
        const targetVal = Math.min(720, nextAutoMins[aIdx])
        if (sl.kind === 'stop') {
          if (Math.abs((workingStops[sl.idx].stopDurationMin || 0) - targetVal) >= 5 || !workingStops[sl.idx].waitConfirmed) {
            workingStops[sl.idx] = {
              ...workingStops[sl.idx],
              stopDurationMin: targetVal,
              waitConfirmed: true,
            }
            updatedUnitMap[sl.id] = targetVal >= 60 && targetVal % 60 === 0 ? 'hr' : 'min'
            stopsChanged = true
            adjustedLabels.push(`Stop #${sl.idx + 1} → ${formatHumanWaitLabel(targetVal)}`)
          }
        } else {
          if (Math.abs(workingDropWait - targetVal) >= 5) {
            workingDropWait = targetVal
            setIsDropoffWaitCustom(false)
            setDropoffWaitMin(targetVal)
            setDropoffWaitUnit(targetVal >= 60 && targetVal % 60 === 0 ? 'hr' : 'min')
            adjustedLabels.push(`Destination → ${formatHumanWaitLabel(targetVal)}`)
          } else if (options?.resetAllManual) {
            setIsDropoffWaitCustom(false)
          }
        }
      })

      if (stopsChanged) {
        setStopDurationUnit(updatedUnitMap)
        setStops(workingStops)
      }
      if (options?.announceSource && adjustedLabels.length > 0) {
        setProactiveTimingNotice(`${options.announceSource} — auto-balanced ${adjustedLabels.join(', ')} to match your selected schedule.`)
      } else if (options?.resetAllManual) {
        setProactiveTimingNotice(`Waiting time split equally across ${slots.length} ${slots.length === 1 ? 'location' : 'stops'} for your full schedule.`)
      }
      return
    }

    // If manual edits pushed required time ABOVE selected window -> shrink any autoSlots to minFloor and proactively advance End Time!
    let stopsChanged = Boolean(options?.nextStops)
    autoSlots.forEach((sl) => {
      if (sl.kind === 'stop') {
        if (workingStops[sl.idx].stopDurationMin !== sl.minFloor) {
          workingStops[sl.idx] = { ...workingStops[sl.idx], stopDurationMin: sl.minFloor, waitConfirmed: true }
          stopsChanged = true
        }
      } else if (workingDropWait !== sl.minFloor) {
        workingDropWait = sl.minFloor
        setDropoffWaitMin(sl.minFloor)
      }
    })
    if (stopsChanged) setStops(workingStops)

    const requiredTotalMins = totalDriveMins + fixedBoardingOffloadMins + manualSum + minAutoSum
    if (requiredTotalMins > targetWindowMins + 2 && startTime) {
      const [sH, sM] = startTime.split(':').map(Number)
      const startTotal = (sH || 0) * 60 + (sM || 0)
      const snappedEndMins = Math.min(1425, Math.ceil((startTotal + requiredTotalMins) / 15) * 15)
      const nextEndStr = `${String(Math.floor(snappedEndMins / 60)).padStart(2, '0')}:${String(snappedEndMins % 60).padStart(2, '0')}`
      setEndTime(nextEndStr)
      setAtaAutoFixed(true)
      setProactiveTimingNotice(`End Time updated to ${formatTimeStr(nextEndStr)} because your route & stop waits require ${formatHumanWaitLabel(requiredTotalMins)}.`)
    }
  }, [routeDuration, tripType, roundTripMode, stops, isDropoffWaitCustom, dropoffWaitMin, computeCharterTimingBreakdown, smartGroupWaitThresholds, stopDurationUnit, formatHumanWaitLabel, startTime])

  // 3. Proactive Schedule & Auto-Split Engine:
  // - Default (syncEndTime = false): Honors all selected hours, auto-splits waiting time across unpinned stops, and ONLY forces End Time when selected window < minimum required route + waits!
  // - Optional (syncEndTime = true): Dynamically matches End Time to route + current stop waits.
  React.useEffect(() => {
    if (tripType === 'shuttle') return
    const activeDate = multiDayStore[activeDayIdx]?.dateStr || startDate
    if (!activeDate || !startTime || !routeDuration) {
      setAtaDate('')
      setAtaTime('')
      return
    }

    const {
      expectedTotalMins,
      minEnforcedTotalMins,
    } = computeCharterTimingBreakdown()

    const ata = addSecondsToDatetime(activeDate, startTime, expectedTotalMins * 60)
    setAtaDate(ata.date)
    setAtaTime(ata.time)

    if (tripType === 'one-way') {
      setAtaAutoFixed(false)
      return
    }

    if (tripType === 'roundtrip' || tripType === 'multi-day') {
      if (tripType === 'roundtrip' && roundTripMode === 'transfer') {
        setAtaAutoFixed(false)
        return
      }

      const [sH, sM] = startTime.split(':').map(Number)
      const startMins = (sH || 0) * 60 + (sM || 0)

      // Earliest physically possible End Time (if auto-managed stops compress to their group safety floor)
      const rawForcedEnd = addSecondsToDatetime(activeDate, startTime, minEnforcedTotalMins * 60)
      const [feH, feM] = (rawForcedEnd.time || '09:00').split(':').map(Number)
      const roundedForcedMins = Math.min(1425, Math.ceil(((feH || 0) * 60 + (feM || 0)) / 15) * 15)
      const minForcedReturn = {
        date: rawForcedEnd.date,
        time: `${String(Math.floor(roundedForcedMins / 60)).padStart(2, '0')}:${String(roundedForcedMins % 60).padStart(2, '0')}`,
      }

      // Matched End Time (using current stop waits)
      const rawMatchedEnd = addSecondsToDatetime(activeDate, startTime, expectedTotalMins * 60)
      const [meH, meM] = (rawMatchedEnd.time || '09:00').split(':').map(Number)
      const roundedMatchedMins = Math.min(1425, Math.ceil(((meH || 0) * 60 + (meM || 0)) / 15) * 15)
      const matchedReturn = {
        date: rawMatchedEnd.date,
        time: `${String(Math.floor(roundedMatchedMins / 60)).padStart(2, '0')}:${String(roundedMatchedMins % 60).padStart(2, '0')}`,
      }

      const targetDate = tripType === 'multi-day' ? activeDate : (endDate || activeDate)
      if (!endDate && tripType !== 'multi-day') {
        setEndDate(activeDate)
      }

      // 1. ONLY FORCE when user's selected schedule is SHORTER than physical route + minimum/manual stop waits!
      if (!endTime || isEndBeforeAta(targetDate, endTime, minForcedReturn.date, minForcedReturn.time)) {
        const hadExplicitShortEnd = Boolean(endTime)
        if (tripType !== 'multi-day') setEndDate(minForcedReturn.date)
        setEndTime(minForcedReturn.time)
        setAtaAutoFixed(hadExplicitShortEnd)
        return
      }

      // 2. Optional Mode: Match Route + Waiting Time
      if (syncEndTime) {
        if (endTime !== matchedReturn.time || (tripType !== 'multi-day' && endDate !== matchedReturn.date)) {
          if (tripType !== 'multi-day') setEndDate(matchedReturn.date)
          setEndTime(matchedReturn.time)
        }
        setAtaAutoFixed(false)
        return
      }

      // 3. Default Mode: Honor All Selected Hours & Auto-Split Waiting Time Across Stops!
      setAtaAutoFixed(false)
      const [eH, eM] = endTime.split(':').map(Number)
      let endMins = (eH || 0) * 60 + (eM || 0)
      if (endMins < startMins) endMins += 1440
      const selectedWindowMins = Math.max(0, endMins - startMins)
      distributeSelectedWindowAcrossStops(selectedWindowMins)
    }
  }, [
    startDate,
    startTime,
    endDate,
    endTime,
    routeDuration,
    tripType,
    roundTripMode,
    syncEndTime,
    stops.length,
    stops.map(s => `${s.id}:${Boolean(s.loc || (s.address && s.address.trim().length >= 2))}:${s.isManualWait ? s.stopDurationMin : 'auto'}`).join('|'),
    pickupWaitMin,
    isDropoffWaitCustom ? dropoffWaitMin : 'auto-drop',
    isSamePickupAndDropoff,
    activeDayIdx,
  ])

  // 4. Initialize & enforce Shuttle minimum finish time boundary
  React.useEffect(() => {
    if (tripType !== 'shuttle' || !startDate || !startTime || !shuttleTotalSec) return
    const activeDate = multiDayStore[activeDayIdx]?.dateStr || startDate

    let targetDate = activeDate;
    if (endTime && endTime < startTime) {
      const nextDay = parseISO(activeDate);
      nextDay.setDate(nextDay.getDate() + 1);
      targetDate = `${nextDay.getFullYear()}-${String(nextDay.getMonth() + 1).padStart(2, '0')}-${String(nextDay.getDate()).padStart(2, '0')}`;
    }

    const oneWayMins = Math.ceil(shuttleTotalSec / 60);
    const returnMins = shuttleReturnSec !== null ? Math.ceil(shuttleReturnSec / 60) : oneWayMins;
    const roundTripMins = oneWayMins + returnMins;
    let fleetMinRequiredMins = roundTripMins;
    if (shuttleVehicles > 1) {
      let staggerMins = manualShuttleInterval || (shuttleStaggered ? Math.ceil(roundTripMins / shuttleVehicles) : 0);
      fleetMinRequiredMins = roundTripMins + ((shuttleVehicles - 1) * staggerMins);
    }
    const roundedMinLoopMins = Math.ceil(fleetMinRequiredMins / 15) * 15;
    const minEnd = addSecondsToDatetime(activeDate, startTime, roundedMinLoopMins * 60)

    // Ensure End Time is at least 1 complete non-stop round-trip shuttle loop
    if (!endDate || !endTime || isEndBeforeAta(targetDate, endTime, minEnd.date, minEnd.time)) {
      setEndDate(minEnd.date)
      setEndTime(minEnd.time)
    } else if (endDate !== targetDate) {
      setEndDate(targetDate)
    }
  }, [tripType, startDate, startTime, endTime, shuttleTotalSec, activeDayIdx, multiDayStore, shuttleVehicles, shuttleStaggered, manualShuttleInterval, shuttleReturnSec])

  const handleEndChange = (newDate: string, newTime: string) => {
    const activeDate = multiDayStore[activeDayIdx]?.dateStr || startDate
    let finalDate = newDate || endDate || activeDate
    let finalTime = newTime || endTime
    let forced = false

    if ((tripType === 'roundtrip' || tripType === 'multi-day') && routeDuration && startTime && activeDate) {
      const { minEnforcedTotalMins } = computeCharterTimingBreakdown()
      const rawForcedEnd = addSecondsToDatetime(activeDate, startTime, minEnforcedTotalMins * 60)
      const [feH, feM] = (rawForcedEnd.time || '09:00').split(':').map(Number)
      const roundedForcedMins = Math.min(1425, Math.ceil(((feH || 0) * 60 + (feM || 0)) / 15) * 15)
      const minForcedReturn = {
        date: rawForcedEnd.date,
        time: `${String(Math.floor(roundedForcedMins / 60)).padStart(2, '0')}:${String(roundedForcedMins % 60).padStart(2, '0')}`,
      }

      const targetDate = tripType === 'multi-day' ? activeDate : finalDate
      // ONLY force if user tries to select LESS time than minimum route + safety/manual waits!
      if (isEndBeforeAta(targetDate, finalTime, minForcedReturn.date, minForcedReturn.time)) {
        if (tripType !== 'multi-day') finalDate = minForcedReturn.date
        finalTime = minForcedReturn.time
        forced = true
        setProactiveTimingNotice(`Minimum schedule is ${formatTimeStr(minForcedReturn.time)} to complete your route & stop waits.`)
      } else {
        // User chose a valid End Time: keep All Selected Hours active & auto-split across stops!
        setSyncEndTime(false)
        setProactiveTimingNotice("")
        const [sH, sM] = startTime.split(':').map(Number)
        const [eH, eM] = finalTime.split(':').map(Number)
        let selWindow = ((eH || 0) * 60 + (eM || 0)) - ((sH || 0) * 60 + (sM || 0))
        if (selWindow < 0) selWindow += 1440
        distributeSelectedWindowAcrossStops(selWindow)
      }
    } else if (tripType === 'shuttle' && shuttleTotalSec && startDate && startTime) {
      if (finalTime < startTime) {
        const nextDay = parseISO(activeDate);
        nextDay.setDate(nextDay.getDate() + 1);
        finalDate = `${nextDay.getFullYear()}-${String(nextDay.getMonth() + 1).padStart(2, '0')}-${String(nextDay.getDate()).padStart(2, '0')}`;
      } else {
        finalDate = activeDate;
      }

      const oneWayMins = Math.ceil(shuttleTotalSec / 60);
      const returnMins = shuttleReturnSec !== null ? Math.ceil(shuttleReturnSec / 60) : oneWayMins;
      const fullLoopMins = oneWayMins + returnMins;
      const roundedMinLoopMins = Math.ceil(fullLoopMins / 15) * 15;
      const minEnd = addSecondsToDatetime(activeDate, startTime, roundedMinLoopMins * 60)
      if (isEndBeforeAta(finalDate, finalTime, minEnd.date, minEnd.time)) {
        finalDate = minEnd.date;
        finalTime = minEnd.time;
        forced = true;
      }
    }

    setEndDate(finalDate)
    setEndTime(finalTime)
    setAtaAutoFixed(forced)
    if (tripType === 'shuttle') {
      setShuttleVehicleCustomLoops({})
    }
  }

  const vehicle = getVehicleRecommendation(passengers)
  const _localD = new Date()
  const today = mounted ? `${_localD.getFullYear()}-${String(_localD.getMonth() + 1).padStart(2, '0')}-${String(_localD.getDate()).padStart(2, '0')}` : ''

  // Authoritative Shuttle Operations & Per-Vehicle Loop HUD State (shared with LiveMap top-left card)
  const shuttleHudMemo = React.useMemo<ShuttleHudData | null>(() => {
    if (tripType !== 'shuttle') return null
    const vCount = Math.max(1, shuttleVehicles || 1)
    if (!shuttleTotalSec || !pickupLoc || !dropoffLoc) {
      return {
        ready: false,
        loading: shuttleLoading,
        isClosedCircuit: false,
        vehiclesCount: vCount,
        stopsCount: stops.filter(s => Boolean(s.loc?.coordinate)).length,
        pickupWaitMin: pickupWaitMin || 5,
        stopWaitMin: stops[0]?.stopDurationMin ?? 2,
        dropoffWaitMin: dropoffWaitMin || 5,
        outboundMins: 0,
        outboundDistM: 0,
        outboundLabel: 'Outbound Way',
        returnWayMins: 0,
        returnWayDistM: 0,
        returnWayLabel: 'Return Way',
        roundTripMins: 0,
        roundTripDistM: 0,
        headwayMins: 0,
        loopsPerBus: 0,
        allBusesEqualLoops: true,
        totalLoopsAllBuses: 0,
        totalServiceMins: 0,
        totalFleetActiveMins: 0,
        totalServiceDistM: 0,
        startTimeFormatted: startTime ? formatTimeStr(startTime) : '9:00 AM',
        selectedEndTimeFormatted: endTime ? formatTimeStr(endTime) : '',
        estFleetFinishFormatted: '',
        estFleetFinishDayDiff: '',
        staggered: shuttleStaggered,
        manualIntervalMin: manualShuttleInterval,
        waypoints: shuttleWaypoints.map(w => ({ id: w.id, name: w.name })),
        vehicles: [],
        onSetStaggered: setShuttleStaggered,
        onSetManualInterval: setManualShuttleInterval,
        onSetVehicleEnding: (idx, id) => setShuttleVehicleEndings(prev => ({ ...prev, [idx]: id })),
        onStepVehicleLoops: () => {},
      }
    }

    const activeDate = multiDayStore[activeDayIdx]?.dateStr || startDate || today
    const isClosed = Boolean(shuttleRouteMetrics?.isClosedCircuit || shuttleReturnSec === 0)
    const oneWaySimMins = Math.ceil(shuttleTotalSec / 60)
    const returnSimMins = shuttleReturnSec !== null ? Math.ceil(shuttleReturnSec / 60) : oneWaySimMins
    const roundTripMins = Math.max(5, oneWaySimMins + returnSimMins)

    const outboundMins = shuttleRouteMetrics
      ? Math.max(1, Math.ceil(shuttleRouteMetrics.outboundSec / 60))
      : oneWaySimMins
    const returnWayMins = shuttleRouteMetrics
      ? Math.max(1, roundTripMins - outboundMins)
      : Math.max(1, returnSimMins)

    const outboundDistM = shuttleRouteMetrics?.outboundDistM ?? (routeDistance || 0)
    const returnWayDistM = shuttleRouteMetrics?.returnWayDistM ?? (isClosed ? 0 : (routeDistance || 0))
    const roundTripDistM = shuttleRouteMetrics?.roundTripDistM ?? (outboundDistM + returnWayDistM)

    const staggerMins = manualShuttleInterval || (shuttleStaggered && vCount > 1 ? Math.ceil(roundTripMins / vCount) : 0)
    const headwayMins = manualShuttleInterval || Math.max(2, Math.ceil(roundTripMins / vCount))

    let simDurMins = roundTripMins
    if (activeDate && startTime && endTime) {
      const [sH, sM] = startTime.split(':').map(Number)
      const [eH, eM] = endTime.split(':').map(Number)
      const sMin = (sH || 0) * 60 + (sM || 0)
      let eMin = (eH || 0) * 60 + (eM || 0)
      if (eMin <= sMin) eMin += 1440
      if (endDate && activeDate && endDate > activeDate) {
        const dDiff = Math.max(1, Math.round((Date.parse(endDate) - Date.parse(activeDate)) / 86400000))
        if (dDiff > 1) eMin += (dDiff - 1) * 1440
      }
      simDurMins = Math.max(roundTripMins, eMin - sMin)
    }

    const vehicleRows: ShuttleVehicleDispatchRow[] = []
    let maxFinishMins = 0
    let totalFleetActiveMins = 0
    let totalServiceDistM = 0
    let totalLoopsSum = 0

    for (let v = 0; v < vCount; v++) {
      const vStartOffsetMins = vCount > 1 && shuttleStaggered ? v * staggerMins : 0
      const availMins = Math.max(roundTripMins, simDurMins - vStartOffsetMins)
      const defaultBaseLoops = Math.max(1, Math.round(availMins / roundTripMins))
      const baseLoops = Math.max(1, Math.min(48, shuttleVehicleCustomLoops[v] ?? defaultBaseLoops))
      const endingId = shuttleVehicleEndings[v] || 'origin'

      let vActiveMins = baseLoops * roundTripMins
      let vDistM = baseLoops * roundTripDistM
      let completedLoops = baseLoops

      if (endingId === 'destination' && !isClosed) {
        vActiveMins = (baseLoops - 1) * roundTripMins + outboundMins
        vDistM = (baseLoops - 1) * roundTripDistM + outboundDistM
        completedLoops = Number((baseLoops - 0.5).toFixed(1))
      } else if (endingId !== 'origin' && endingId !== 'destination') {
        const wp = shuttleWaypoints.find(w => w.id === endingId)
        if (wp) {
          const stopMins = Math.max(1, Math.ceil(wp.cumulativeSec / 60))
          const stopDistM = wp.cumulativeDistM ?? Math.round(outboundDistM * 0.5)
          vActiveMins = (baseLoops - 1) * roundTripMins + stopMins
          vDistM = (baseLoops - 1) * roundTripDistM + stopDistM
          completedLoops = Number(((baseLoops - 1) + Math.min(0.9, stopMins / roundTripMins)).toFixed(1))
        }
      }

      const vFinishOffsetMins = vStartOffsetMins + vActiveMins
      maxFinishMins = Math.max(maxFinishMins, vFinishOffsetMins)
      totalFleetActiveMins += vActiveMins
      totalServiceDistM += vDistM
      totalLoopsSum += completedLoops

      const vStartObj = addSecondsToDatetime(activeDate || today, startTime || '09:00', vStartOffsetMins * 60)
      const vFinishObj = addSecondsToDatetime(activeDate || today, startTime || '09:00', vFinishOffsetMins * 60)

      vehicleRows.push({
        index: v,
        endingId,
        baseLoops,
        completedLoops,
        startTimeFormatted: formatTimeStr(vStartObj.time),
        finishTimeFormatted: formatTimeStr(vFinishObj.time),
        finishDayDiff: activeDate ? getDayDifferenceStr(activeDate, vFinishObj.date) : '',
        activeDurationMins: vActiveMins,
        distanceM: vDistM,
      })
    }

    const fleetFinishObj = addSecondsToDatetime(activeDate || today, startTime || '09:00', maxFinishMins * 60)
    const loopsPerBus = Number((totalLoopsSum / vCount).toFixed(1))
    const totalLoopsAllBuses = Number(totalLoopsSum.toFixed(1))
    const allBusesEqualLoops = vehicleRows.every(r => r.completedLoops === vehicleRows[0]?.completedLoops)

    const validStopObjs = stops.filter(s => Boolean(s.loc?.coordinate))
    const validStopCount = validStopObjs.length
    const maxBusLoops = Math.max(1, ...vehicleRows.map(r => r.completedLoops))
    const perLoopWaitBlocks = isClosed
      ? [Math.max(pickupWaitMin || 5, dropoffWaitMin || 5), ...validStopObjs.map(s => Math.max(1, s.stopDurationMin ?? 2))]
      : [Math.max(1, pickupWaitMin || 5), ...validStopObjs.map(s => Math.max(1, s.stopDurationMin ?? 2)), Math.max(1, dropoffWaitMin || 5)]
    const perLoopWaitSum = perLoopWaitBlocks.reduce((a, b) => a + b, 0)
    const pureDrivePerLoopMins = Math.max(1, roundTripMins - perLoopWaitSum)
    const maxLoopRepeats = Math.max(1, Math.ceil(maxBusLoops))
    const waitBlocksPerBusMins = Array.from({ length: maxLoopRepeats }).flatMap(() => perLoopWaitBlocks)
    const shuttleBusHos = classifyCharterHosHours({
      pureDrivingMins: maxBusLoops * pureDrivePerLoopMins,
      explicitWaitBlocksMins: waitBlocksPerBusMins,
      onDutyThresholdMins: liveHosThresholds.onDutyMins,
      offDutyThresholdMins: liveHosThresholds.offDutyMins,
    })

    return {
      ready: true,
      loading: shuttleLoading,
      isClosedCircuit: isClosed,
      vehiclesCount: vCount,
      stopsCount: validStopCount,
      pickupWaitMin: pickupWaitMin || 5,
      stopWaitMin: stops[0]?.stopDurationMin ?? 2,
      dropoffWaitMin: dropoffWaitMin || 5,
      outboundMins,
      outboundDistM,
      outboundLabel: isClosed && validStopCount > 0 ? 'Outbound (Start → Stops)' : 'Outbound (Start → End)',
      returnWayMins,
      returnWayDistM,
      returnWayLabel: isClosed && validStopCount > 0 ? 'Return (Last Stop → Start)' : 'Return (End → Start)',
      roundTripMins,
      roundTripDistM,
      headwayMins,
      loopsPerBus,
      maxBusLoops,
      roadDrivingMinsPerBus: Math.round(shuttleBusHos.roadDrivingHours * 60),
      pureDrivingMinsPerBus: Math.round(shuttleBusHos.pureDrivingHours * 60),
      onDutyWaitMinsPerBus: Math.round(shuttleBusHos.onDutyWaitHours * 60),
      offDutyWaitMinsPerBus: Math.round(shuttleBusHos.offDutyWaitHours * 60),
      waitBlocksPerBusMins: shuttleBusHos.waitBlocksMins,
      allBusesEqualLoops,
      totalLoopsAllBuses,
      totalServiceMins: maxFinishMins,
      totalFleetActiveMins,
      totalServiceDistM,
      startTimeFormatted: startTime ? formatTimeStr(startTime) : '9:00 AM',
      selectedEndTimeFormatted: endTime ? formatTimeStr(endTime) : '',
      estFleetFinishFormatted: formatTimeStr(fleetFinishObj.time),
      estFleetFinishDayDiff: activeDate ? getDayDifferenceStr(activeDate, fleetFinishObj.date) : '',
      staggered: shuttleStaggered,
      manualIntervalMin: manualShuttleInterval,
      waypoints: shuttleWaypoints.map(w => ({ id: w.id, name: w.name })),
      vehicles: vehicleRows,
      onSetStaggered: setShuttleStaggered,
      onSetManualInterval: setManualShuttleInterval,
      onSetVehicleEnding: (idx, id) => setShuttleVehicleEndings(prev => ({ ...prev, [idx]: id })),
      onStepVehicleLoops: (idx, delta) => {
        const curBase = vehicleRows[idx]?.baseLoops ?? 1
        const nextLoops = Math.max(1, Math.min(48, curBase + delta))
        setShuttleVehicleCustomLoops(prev => ({ ...prev, [idx]: nextLoops }))
      },
    }
  }, [
    tripType,
    shuttleVehicles,
    shuttleTotalSec,
    shuttleReturnSec,
    shuttleRouteMetrics,
    shuttleLoading,
    pickupLoc,
    dropoffLoc,
    stops,
    pickupWaitMin,
    dropoffWaitMin,
    startDate,
    startTime,
    endDate,
    endTime,
    activeDayIdx,
    multiDayStore,
    shuttleStaggered,
    manualShuttleInterval,
    shuttleWaypoints,
    shuttleVehicleEndings,
    shuttleVehicleCustomLoops,
    routeDistance,
    today,
    liveHosThresholds,
  ])

  React.useEffect(() => {
    onShuttleHudChange?.(shuttleHudMemo)
  }, [shuttleHudMemo, onShuttleHudChange])

  return (
    <div style={{ display: 'flex', gap: activeStep === 'quotation' ? '12px' : '0', width: '100%', height: '100%', boxSizing: 'border-box' }}>
      <div 
        className={activeStep === 'quotation' ? "bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm rounded-3xl" : ""}
        style={{
        width: activeStep === "search" ? '100%' : '355px',
        height: '100%',
        flexShrink: 0,
        position: 'relative',
        overflowY: 'auto',
        overflowX: 'hidden',
        transition: 'width 0.4s cubic-bezier(0.2, 0.8, 0.2, 1)'
      }}>

        {showRestoreDialog && mounted && createPortal(
          <div style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(255,255,255,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ background: 'white', borderRadius: '16px', border: '1.5px solid #e2e8f0', boxShadow: '0 20px 40px rgba(0,0,0,0.1)', padding: '24px', width: '320px', textAlign: 'center' }}>
              <CalendarDays style={{ width: '32px', height: '32px', color: '#2563eb', margin: '0 auto 12px' }} />
              <h3 style={{ fontSize: '18px', fontWeight: 900, margin: '0 0 8px' }}>Saved Itinerary Found</h3>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 20px', lineHeight: 1.5 }}>
                Would you like to restore the draft you were working on earlier?
              </p>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleClearRestore} style={{ flex: 1, padding: '10px 0', borderRadius: '10px', background: '#f1f5f9', color: '#475569', fontWeight: 700, fontSize: '13px', border: 'none', cursor: 'pointer' }}>Start Over</button>
                <button onClick={handleRestoreItinerary} style={{ flex: 1, padding: '10px 0', borderRadius: '10px', background: '#0f172a', color: 'white', fontWeight: 700, fontSize: '13px', border: 'none', cursor: 'pointer' }}>Restore Draft</button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {showCancelDialog && mounted && createPortal(
          <div style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(255,255,255,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ background: 'white', borderRadius: '16px', border: '1.5px solid #e2e8f0', boxShadow: '0 20px 40px rgba(0,0,0,0.1)', padding: '24px', width: '320px', textAlign: 'center', position: 'relative' }}>
              <button onClick={() => setShowCancelDialog(false)} style={{ position: 'absolute', top: '12px', right: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}><X style={{ width: '16px', height: '16px' }} /></button>
              <AlertCircle style={{ width: '32px', height: '32px', color: '#ef4444', margin: '0 auto 12px' }} />
              <h3 style={{ fontSize: '18px', fontWeight: 900, margin: '0 0 8px' }}>Reset Itinerary?</h3>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 20px', lineHeight: 1.5 }}>
                Do you want to clear this form and start fresh or restore your last saved draft?
              </p>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => {
                  localStorage.removeItem("saved_itinerary")
                  setPickupValue("")
                  setPickupLoc(null)
                  onPickupChange?.(null)
                  setDropoffValue("")
                  setDropoffLoc(null)
                  onDropoffChange?.(null)
                  setReturnValue("")
                  setReturnLoc(null)
                  onReturnChange?.(null)
                  setStops([])
                  onStopsChange?.([])
                  setMultiDayStore([])
                  onMultiDayStoreChange?.([])
                  setPassengerInput("")
                  setShuttleVehicleInput("")
                  setStartDate("")
                  setStartTime("09:00")
                  setEndDate("")
                  setEndTime("17:00")
                  setRouteDistance(null)
                  setRouteDuration(null)
                  setRoutePolyline(null)
                  setShowReturn(false)
                  setIsShuttle(false)
                  setHasSelectedTripType(true)
                  setShowCancelDialog(false)
                }} style={{ flex: 1, padding: '10px 0', borderRadius: '10px', background: '#fef2f2', color: '#ef4444', fontWeight: 700, fontSize: '13px', border: 'none', cursor: 'pointer' }}>Reset Form</button>
                {savedItinerary ? (
                  <button onClick={() => {
                    setShowCancelDialog(false)
                    handleRestoreItinerary()
                  }} style={{ flex: 1, padding: '10px 0', borderRadius: '10px', background: '#0f172a', color: 'white', fontWeight: 700, fontSize: '13px', border: 'none', cursor: 'pointer' }}>Restore Draft</button>
                ) : (
                  <button onClick={() => setShowCancelDialog(false)} style={{ flex: 1, padding: '10px 0', borderRadius: '10px', background: '#f1f5f9', color: '#475569', fontWeight: 700, fontSize: '13px', border: 'none', cursor: 'pointer' }}>Continue Editing</button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

        {activeStep === 'quotation' && (
          <div style={{ padding: '22px 20px 28px', display: 'flex', flexDirection: 'column', gap: '18px', background: '#f8fafc', minHeight: '100%', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
              <button onClick={() => goToStep('search')} style={{ background: 'white', border: '1.5px solid #e2e8f0', borderRadius: '12px', width: '38px', height: '38px', flexShrink: 0, marginTop: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }} onMouseEnter={e => { e.currentTarget.style.background = '#f1f5f9'; e.currentTarget.style.transform = 'translateX(-2px)' }} onMouseLeave={e => { e.currentTarget.style.background = 'white'; e.currentTarget.style.transform = 'translateX(0)' }} title="Edit Configuration">
                <ChevronLeft style={{ width: '18px', height: '18px', color: '#0f172a' }} />
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: '10.5px', fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981', boxShadow: '0 0 8px rgba(16,185,129,0.4)' }} />
                  PRICING READY
                </p>
                <h2 style={{ fontSize: '19px', fontWeight: 900, margin: 0, letterSpacing: '-0.4px', color: '#0f172a', lineHeight: 1.2 }}>
                  {tripType === 'one-way' && (multiDayStore.length > 1 ? 'Multiple Transfers' : 'One Way Transfer')}
                  {tripType === 'roundtrip' && `Round Trip ${roundTripMode === 'continuous' ? 'Continuous' : 'Transfer'}`}
                  {tripType === 'shuttle' && 'Shuttle Service'}
                  {tripType === 'multi-day' && 'Multi-Day Itinerary'}
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                  {tripType === 'shuttle' ? (
                    <>
                      <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                        <Car style={{ width: '14px', height: '14px', color: '#6d28d9' }} /> {shuttleVehicles} {shuttleVehicles === 1 ? 'Vehicle' : 'Vehicles'}
                      </span>
                      {shuttleHudMemo?.ready && (
                        <span style={{ fontSize: '12.5px', color: '#5b21b6', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                          ↺ {shuttleHudMemo.totalLoopsAllBuses} {shuttleHudMemo.totalLoopsAllBuses === 1 ? 'Loop' : 'Loops'}
                        </span>
                      )}
                      {(shuttleHudMemo?.ready || routeDuration !== null) && (
                        <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                          <Clock style={{ width: '14px', height: '14px', color: '#f59e0b' }} />
                          {shuttleHudMemo?.ready ? formatSmartWaitDuration(shuttleHudMemo.totalServiceMins) : formatDuration(routeDuration || 0)}
                        </span>
                      )}
                      {(shuttleHudMemo?.ready || routeDistance !== null) && (
                        <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                          <Navigation style={{ width: '14px', height: '14px', color: '#ec4899' }} />
                          {formatDistance(shuttleHudMemo?.ready ? shuttleHudMemo.totalServiceDistM : (routeDistance || 0), clientGeoContext.distanceUnit)}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                        <Users style={{ width: '14px', height: '14px', color: '#8b5cf6' }} /> {passengers} Pax
                      </span>
                      {routeDuration !== null && (
                        <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                          <Clock style={{ width: '14px', height: '14px', color: '#f59e0b' }} /> {formatDuration(routeDuration)}
                        </span>
                      )}
                      {routeDistance !== null && (
                        <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                          <Navigation style={{ width: '14px', height: '14px', color: '#ec4899' }} /> {formatDistance(routeDistance, clientGeoContext.distanceUnit)}
                        </span>
                      )}
                    </>
                  )}
                  {tripType !== 'multi-day' && startDate && (
                    <span style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, flexWrap: 'wrap' }}>
                      <CalendarDays style={{ width: '14px', height: '14px', color: '#3b82f6' }} />
                      {format(parseISO(startDate), 'MMM d, yyyy')}
                      {startTime ? ` • ${(() => {
                        const fmt = (t?: string) => {
                          if (!t || t === 'TBD') return 'TBD';
                          const ampmMatch = String(t).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
                          if (ampmMatch) return `${parseInt(ampmMatch[1], 10)}:${ampmMatch[2]} ${ampmMatch[3].toUpperCase()}`;
                          const [h, m] = t.split(':');
                          if (!h || !m) return t;
                          const hNum = parseInt(h, 10);
                          if (Number.isNaN(hNum)) return t;
                          const ampm = hNum >= 12 ? 'PM' : 'AM';
                          const h12 = hNum % 12 || 12;
                          return `${h12}:${m} ${ampm}`;
                        };
                        const startStr = fmt(startTime);
                        if (tripType === 'one-way') {
                          const estLeg = getLegEtaInfo(stops.length);
                          const estDate = estLeg?.eta?.date || ataDate;
                          const estTime = estLeg?.eta?.time || ataTime;
                          if (estTime) {
                            const estStr = fmt(estTime);
                            const datePart = estDate && estDate !== startDate ? `${format(parseISO(estDate), 'MMM d')} ` : '';
                            return `${startStr} · Est. Finish ${datePart}${estStr}`;
                          }
                          return startStr;
                        }
                        const endStr = endTime ? fmt(endTime) : '';
                        if (endTime && endDate && endDate !== startDate) {
                          return `${startStr} - ${format(parseISO(endDate), 'MMM d')} ${endStr}`;
                        }
                        if (endTime) {
                          return `${startStr} - ${endStr}`;
                        }
                        return startStr;
                      })()}` : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div style={{ background: 'white', borderRadius: '16px', padding: '24px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '20px', boxShadow: '0 4px 20px -4px rgba(0,0,0,0.04)' }}>
              {/* Route Timeline */}
              {tripType === 'multi-day' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {multiDayStore.map((day, idx) => (
                    <div key={idx} style={{ padding: '16px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0 0 12px' }}>
                        <p style={{ margin: '0', fontSize: '11px', fontWeight: 800, color: '#3b82f6', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Day {idx + 1} • {day.dateStr ? format(parseISO(day.dateStr), 'MMM d, yyyy') : 'TBD'}
                        </p>
                        <div style={{ display: 'flex', gap: '12px' }}>
                          {day.routeDistance && (
                            <span style={{ fontSize: '11px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                              <Navigation style={{ width: '12px', height: '12px', color: '#ec4899' }} />
                              {(() => {
                                const isMiles = clientGeoContext.distanceUnit === 'mi';
                                const dist = Math.round(isMiles ? day.routeDistance * 0.000621371 : day.routeDistance / 1000);
                                return `${dist} ${isMiles ? 'mi' : 'km'}`;
                              })()}
                            </span>
                          )}
                          {day.routeDuration && (
                            <span style={{ fontSize: '11px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                              <Clock style={{ width: '12px', height: '12px', color: '#f59e0b' }} />
                              {(() => {
                                const hrs = Math.floor(day.routeDuration / 3600);
                                const mins = Math.floor((day.routeDuration % 3600) / 60);
                                return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
                              })()}
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
                        <div style={{ display: 'flex', gap: '12px', position: 'relative', paddingBottom: '16px' }}>
                          <div style={{ width: '2px', position: 'absolute', left: '4px', top: '16px', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#3b82f6', flexShrink: 0, marginTop: '4px', zIndex: 1 }} />
                          <div>
                            <p style={{ margin: 0, fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Pick-up</p>
                            <p style={{ margin: '2px 0 0', fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>{day.pickupValue || 'Not specified'}</p>
                            {day.startTime && (
                              <div style={{ marginTop: '4px', fontSize: '11px', color: '#475569', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <Clock style={{ width: '10px', height: '10px', color: '#f59e0b' }} /> {formatTimeStr(day.startTime)}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Stops for this day */}
                        {day.stops && day.stops.map((stop, sIdx) => (
                          <React.Fragment key={sIdx}>
                            {/* Distance & Duration for Leg to this Stop */}
                            {day.routeLegs && day.routeLegs[sIdx] && (
                              <div style={{ display: 'flex', gap: '16px', position: 'relative', paddingBottom: '16px', marginLeft: '2px' }}>
                                <div style={{ width: '2px', position: 'absolute', left: '2px', top: '0', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                                <div style={{ width: '12px', flexShrink: 0 }} />
                                <div>
                                  <div style={{ background: '#f8fafc', padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', gap: '16px', border: '1px dashed #cbd5e1' }}>
                                    <span style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                                      <Navigation style={{ width: '13px', height: '13px', color: '#8b5cf6' }} />
                                      {(() => {
                                        const isMiles = clientGeoContext.distanceUnit === 'mi';
                                        const dist = Math.round(isMiles ? day.routeLegs[sIdx].distance * 0.000621371 : day.routeLegs[sIdx].distance / 1000);
                                        return `${dist} ${isMiles ? 'mi' : 'km'}`;
                                      })()}
                                    </span>
                                    <span style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                                      <Timer style={{ width: '13px', height: '13px', color: '#10b981' }} />
                                      {(() => {
                                        const dur = Math.ceil(day.routeLegs[sIdx].duration * 1.15);
                                        const hrs = Math.floor(dur / 3600);
                                        const mins = Math.floor((dur % 3600) / 60);
                                        return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
                                      })()}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: '12px', position: 'relative', paddingBottom: '16px', marginLeft: '2px' }}>
                              <div style={{ width: '2px', position: 'absolute', left: '2px', top: '0', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'white', border: '2px solid #8b5cf6', flexShrink: 0, marginTop: '6px', marginLeft: '-1px', zIndex: 1 }} />
                              <div>
                                <p style={{ margin: 0, fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Stop {sIdx + 1}</p>
                                <p style={{ margin: '2px 0 0', fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>{stop.address}</p>
                                {stop.stopDurationMin > 0 && (
                                  <div style={{ marginTop: '4px', fontSize: '11px', color: '#475569', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <Timer style={{ width: '10px', height: '10px', color: '#f59e0b' }} /> Wait {formatDuration((stop.stopDurationMin || 0) * 60)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </React.Fragment>
                        ))}

                        {/* Distance & Duration to Drop-off */}
                        {day.routeLegs && day.routeLegs[day.stops ? day.stops.length : 0] && (
                          <div style={{ display: 'flex', gap: '16px', position: 'relative', paddingBottom: '16px', marginLeft: '2px' }}>
                            <div style={{ width: '2px', position: 'absolute', left: '2px', top: '0', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                            <div style={{ width: '12px', flexShrink: 0 }} />
                            <div>
                              <div style={{ background: '#f8fafc', padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', gap: '16px', border: '1px dashed #cbd5e1' }}>
                                <span style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                                  <Navigation style={{ width: '13px', height: '13px', color: '#8b5cf6' }} />
                                  {(() => {
                                    const isMiles = clientGeoContext.distanceUnit === 'mi';
                                    const legIdx = day.stops ? day.stops.length : 0;
                                    const dist = Math.round(isMiles ? day.routeLegs[legIdx].distance * 0.000621371 : day.routeLegs[legIdx].distance / 1000);
                                    return `${dist} ${isMiles ? 'mi' : 'km'}`;
                                  })()}
                                </span>
                                <span style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                                  <Timer style={{ width: '13px', height: '13px', color: '#10b981' }} />
                                  {(() => {
                                    const legIdx = day.stops ? day.stops.length : 0;
                                    const dur = Math.ceil(day.routeLegs[legIdx].duration * 1.15);
                                    const hrs = Math.floor(dur / 3600);
                                    const mins = Math.floor((dur % 3600) / 60);
                                    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
                                  })()}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Drop-off */}
                        <div style={{ display: 'flex', gap: '12px', position: 'relative' }}>
                          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#10b981', flexShrink: 0, marginTop: '4px', zIndex: 1 }} />
                          <div>
                            <p style={{ margin: 0, fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Drop-off</p>
                            <p style={{ margin: '2px 0 0', fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>{day.dropoffValue || 'Not specified'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {/* Pick-up */}
                  <div style={{ display: 'flex', gap: '16px', position: 'relative', paddingBottom: '24px' }}>
                    <div style={{ width: '2px', position: 'absolute', left: '5px', top: '16px', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                    <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#3b82f6', flexShrink: 0, marginTop: '4px', zIndex: 1 }} />
                    <div>
                      <p style={{ margin: 0, fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Start Location</p>
                      <p style={{ margin: '4px 0 0', fontSize: '15px', fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>{pickupValue || 'Not specified'}</p>
                      {(() => {
                        const activeDate = startDate;
                        const t = startTime || '00:00';
                        const arr = formatTimeStr(t);
                        const depObj = activeDate ? addSecondsToDatetime(activeDate, t, pickupWaitMin * 60) : { time: t, date: activeDate };
                        const dep = formatTimeStr(depObj.time);
                        let dayOffset = null;
                        if (depObj.date && activeDate && depObj.date !== activeDate) {
                          const diff = Math.round((new Date(depObj.date).getTime() - new Date(activeDate).getTime()) / 86400000);
                          if (diff > 0) dayOffset = `+${diff}d`;
                        }
                        return (
                          <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                              <Clock style={{ width: '12px', height: '12px', color: '#3b82f6' }} /> Arrival {arr}
                            </span>
                            <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                              <Timer style={{ width: '12px', height: '12px', color: '#f59e0b' }} /> Wait {formatDuration((pickupWaitMin || 0) * 60)}
                            </span>
                            <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                              <Clock style={{ width: '12px', height: '12px', color: '#10b981' }} /> Depart {dep} {dayOffset && <span style={{ color: '#ef4444', fontSize: '10px' }}>{dayOffset}</span>}
                            </span>
                          </div>
                        );
                      })()}
                      {(() => {
                        if (!routeLegs || !routeLegs[0]) return null;
                        const isMiles = clientGeoContext.distanceUnit === 'mi';
                        const dist = routeLegs[0].distance ? Math.round(isMiles ? routeLegs[0].distance * 0.000621371 : routeLegs[0].distance / 1000) : 0;
                        const dur = Math.ceil((routeLegs[0].duration || 0) * 1.15);
                        const hrs = Math.floor(dur / 3600);
                        const mins = Math.floor((dur % 3600) / 60);
                        const durStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
                        return (
                          <div style={{ marginTop: '16px', background: '#f8fafc', padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', gap: '12px', border: '1px dashed #cbd5e1' }}>
                            <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                              <Navigation style={{ width: '12px', height: '12px', color: '#8b5cf6' }} /> {dist} {isMiles ? 'mi' : 'km'}
                            </span>
                            <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                              <Timer style={{ width: '12px', height: '12px', color: '#10b981' }} /> {durStr}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Stops */}
                  {stops.map((stop, i) => (
                    <div key={i} style={{ display: 'flex', gap: '16px', position: 'relative', paddingBottom: '24px' }}>
                      <div style={{ width: '2px', position: 'absolute', left: '5px', top: '0', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'white', border: '2px solid #8b5cf6', flexShrink: 0, marginTop: '6px', marginLeft: '2px', zIndex: 1 }} />
                      <div>
                        <p style={{ margin: 0, fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Stop {i + 1}</p>
                        <p style={{ margin: '4px 0 0', fontSize: '15px', fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>{stop.address}</p>
                        {(() => {
                          const legInfo = getLegEtaInfo(i);
                          if (!legInfo || !legInfo.eta) return null;
                          const activeDate = startDate;
                          let dayOffsetArr = null;
                          if (legInfo.eta.date && activeDate && legInfo.eta.date !== activeDate) {
                            const diff = Math.round((new Date(legInfo.eta.date).getTime() - new Date(activeDate).getTime()) / 86400000);
                            if (diff > 0) dayOffsetArr = `+${diff}d`;
                          }
                          let dayOffsetDep = null;
                          if (legInfo.departEta && legInfo.departEta.date && activeDate && legInfo.departEta.date !== activeDate) {
                            const diff = Math.round((new Date(legInfo.departEta.date).getTime() - new Date(activeDate).getTime()) / 86400000);
                            if (diff > 0) dayOffsetDep = `+${diff}d`;
                          }
                          return (
                            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                <Clock style={{ width: '12px', height: '12px', color: '#3b82f6' }} /> Arrival {formatTimeStr(legInfo.eta.time)} {dayOffsetArr && <span style={{ color: '#ef4444', fontSize: '10px' }}>{dayOffsetArr}</span>}
                              </span>
                              <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                <Timer style={{ width: '12px', height: '12px', color: '#f59e0b' }} /> Wait {formatDuration((stop.stopDurationMin || 0) * 60)}
                              </span>
                              <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                <Clock style={{ width: '12px', height: '12px', color: '#10b981' }} /> Depart {legInfo.departEta ? formatTimeStr(legInfo.departEta.time) : formatTimeStr(legInfo.eta.time)} {dayOffsetDep && <span style={{ color: '#ef4444', fontSize: '10px' }}>{dayOffsetDep}</span>}
                              </span>
                            </div>
                          );
                        })()}
                        {(() => {
                          if (!routeLegs || !routeLegs[i + 1]) return null;
                          const isMiles = clientGeoContext.distanceUnit === 'mi';
                          const dist = routeLegs[i + 1].distance ? Math.round(isMiles ? routeLegs[i + 1].distance * 0.000621371 : routeLegs[i + 1].distance / 1000) : 0;
                          const dur = Math.ceil((routeLegs[i + 1].duration || 0) * 1.15);
                          const hrs = Math.floor(dur / 3600);
                          const mins = Math.floor((dur % 3600) / 60);
                          const durStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
                          return (
                            <div style={{ marginTop: '16px', background: '#f8fafc', padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', gap: '12px', border: '1px dashed #cbd5e1' }}>
                              <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                                <Navigation style={{ width: '12px', height: '12px', color: '#8b5cf6' }} /> {dist} {isMiles ? 'mi' : 'km'}
                              </span>
                              <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                                <Timer style={{ width: '12px', height: '12px', color: '#10b981' }} /> {durStr}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ))}

                  {/* Drop-off */}
                  <div style={{ display: 'flex', gap: '16px', position: 'relative', paddingBottom: tripType === 'roundtrip' || tripType === 'shuttle' ? '24px' : '0' }}>
                    <div style={{ width: '2px', position: 'absolute', left: '5px', top: '0', height: tripType === 'roundtrip' || tripType === 'shuttle' ? '100%' : '4px', background: '#e2e8f0', zIndex: 0 }} />
                    <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#10b981', flexShrink: 0, marginTop: '4px', zIndex: 1 }} />
                    <div>
                      <p style={{ margin: 0, fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>End Destination</p>
                      <p style={{ margin: '4px 0 0', fontSize: '15px', fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>{dropoffValue || 'Not specified'}</p>
                      {(() => {
                        const legInfo = getLegEtaInfo(stops.length);
                        if (!legInfo || !legInfo.eta) return null;
                        const activeDate = startDate;
                        let dayOffsetArr = null;
                        if (legInfo.eta.date && activeDate && legInfo.eta.date !== activeDate) {
                          const diff = Math.round((new Date(legInfo.eta.date).getTime() - new Date(activeDate).getTime()) / 86400000);
                          if (diff > 0) dayOffsetArr = `+${diff}d`;
                        }
                        let dayOffsetDep = null;
                        if (legInfo.departEta && legInfo.departEta.date && activeDate && legInfo.departEta.date !== activeDate) {
                          const diff = Math.round((new Date(legInfo.departEta.date).getTime() - new Date(activeDate).getTime()) / 86400000);
                          if (diff > 0) dayOffsetDep = `+${diff}d`;
                        }
                        return (
                          <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                            {tripType === 'one-way' ? (
                              <span style={{ fontSize: '11px', color: '#065f46', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700, background: '#ecfdf5', padding: '4px 9px', borderRadius: '6px', border: '1px solid #a7f3d0' }}>
                                <Flag style={{ width: '12px', height: '12px', color: '#059669' }} /> Est. Finish {formatTimeStr(legInfo.eta.time)} {dayOffsetArr && <span style={{ color: '#ef4444', fontSize: '10px' }}>{dayOffsetArr}</span>}
                              </span>
                            ) : (
                              <>
                                <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                  <Clock style={{ width: '12px', height: '12px', color: '#3b82f6' }} /> Arrival {formatTimeStr(legInfo.eta.time)} {dayOffsetArr && <span style={{ color: '#ef4444', fontSize: '10px' }}>{dayOffsetArr}</span>}
                                </span>
                                <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                  <Timer style={{ width: '12px', height: '12px', color: '#f59e0b' }} /> Wait {formatDuration((dropoffWaitMin || 0) * 60)}
                                </span>
                                <span style={{ fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: '#f8fafc', padding: '4px 8px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>
                                  <Clock style={{ width: '12px', height: '12px', color: '#10b981' }} /> Finish {legInfo.departEta ? formatTimeStr(legInfo.departEta.time) : formatTimeStr(legInfo.eta.time)} {dayOffsetDep && <span style={{ color: '#ef4444', fontSize: '10px' }}>{dayOffsetDep}</span>}
                                </span>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>


                  {/* Shuttle Looping Info */}
                  {tripType === 'shuttle' && (
                    <>
                      <div style={{ display: 'flex', gap: '16px', position: 'relative', paddingBottom: '24px' }}>
                        <div style={{ width: '2px', position: 'absolute', left: '5px', top: '0', bottom: '0', background: '#e2e8f0', zIndex: 0 }} />
                        <div style={{ width: '12px', flexShrink: 0 }} />
                        <div>
                          <div style={{ background: '#f5f3ff', padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', gap: '8px', border: '1px dashed #c4b5fd' }}>
                            <span style={{ fontSize: '12px', color: '#6d28d9', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                              <RefreshCcw style={{ width: '13px', height: '13px' }} /> Continuous Shuttle Loop
                            </span>
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '16px', position: 'relative' }}>
                        <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#3b82f6', flexShrink: 0, marginTop: '4px', zIndex: 1 }} />
                        <div>
                          <p style={{ margin: 0, fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Return To Pick-up</p>
                          <p style={{ margin: '4px 0 0', fontSize: '15px', fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>{pickupValue || 'Not specified'}</p>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}


            </div>
          </div>
        )}

        <div style={{ padding: '24px 24px 32px', boxSizing: 'border-box', width: '100%' }}>

          {activeStep === 'search' && (
            <>
              {/* ── Heading ── */}
              {editingQuoteRef ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#d97706', background: '#fef3c7', padding: '2px 8px', borderRadius: '6px', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Editing Quote</span>
                    </div>
                    <h1 style={{ fontSize: '24px', fontWeight: 900, letterSpacing: '-0.6px', lineHeight: 1.1, margin: 0, color: '#0f172a' }}>{editingQuoteRef}</h1>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => router.push('/quotations')} style={{ padding: '8px 14px', borderRadius: '10px', background: 'white', border: '1px solid #e2e8f0', color: '#0f172a', fontSize: '12px', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
                      Cancel Edit
                    </button>
                    <button onClick={() => {
                      setEditingQuoteRef(null);
                      setQuotationDbId(null);
                      setQuotePrice(null);
                      setHydratedOption(null);
                      setPickupValue("");
                      setPickupLoc(null);
                      if (onPickupChange) onPickupChange(null);
                      setDropoffValue("");
                      setDropoffLoc(null);
                      if (onDropoffChange) onDropoffChange(null);
                      setReturnValue("");
                      setReturnLoc(null);
                      setStartDate("");
                      setStartTime("");
                      setEndDate("");
                      setEndTime("");
                      setStops([]);
                      onStopsChange?.([]);
                      setMultiDayStore([]);
                      setRouteDistance(0);
                      setRouteDuration(0);
                      setRoutePolyline(null);
                      setShowReturn(false);
                      setIsShuttle(false);
                      setHasSelectedTripType(true);
                      localStorage.removeItem("saved_itinerary");
                      window.history.replaceState(null, '', window.location.pathname);
                    }} style={{ padding: '8px 14px', borderRadius: '10px', background: '#eff6ff', border: '1.5px solid #2563eb', color: '#1d4ed8', fontSize: '12px', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
                      Create New
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Unified Single City & Country Selector Link */}
                  <div style={{ display: 'flex', alignItems: 'center', marginBottom: '14px' }}>
                    <button
                      ref={locationPillRef}
                      type="button"
                      data-tour-field="hub-selector"
                      onClick={() => setIsCityModalOpen((prev) => !prev)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '7px',
                        padding: '6px 12px',
                        borderRadius: '999px',
                        background: isCityModalOpen ? '#eff6ff' : '#f8fafc',
                        border: isCityModalOpen ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#0f172a',
                        cursor: 'pointer',
                        transition: 'all 0.16s ease',
                      }}
                    >
                      <span style={{ fontSize: '14px', lineHeight: 1 }}>
                        {countryCodeToFlag(clientGeoContext.countryCode || 'AE')}
                      </span>
                      <span style={{ fontWeight: 800 }}>
                        {clientGeoContext.city}, {formatShortCountryLabel(clientGeoContext.country, clientGeoContext.countryCode)}
                      </span>
                      <span style={{ color: '#cbd5e1', fontWeight: 400 }}>·</span>
                      <span style={{ color: '#2563eb', fontWeight: 800, fontSize: '11.5px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        Change
                        <ChevronDown
                          style={{
                            width: '12px',
                            height: '12px',
                            color: '#2563eb',
                            transform: isCityModalOpen ? 'rotate(180deg)' : 'none',
                            transition: 'transform 0.16s ease',
                          }}
                        />
                      </span>
                    </button>
                  </div>
                  {detectedPhysicalContext && detectedPhysicalContext.countryCode !== (clientGeoContext.countryCode || 'AE').toUpperCase() && (
                    <div style={{ marginBottom: '12px', padding: '9px 12px', borderRadius: '12px', background: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px' }}>
                      <span style={{ color: '#1e3a8a', fontWeight: 600 }}>
                        You appear to be in <strong>{detectedPhysicalContext.city}, {detectedPhysicalContext.country}</strong>. Switch area?
                      </span>
                      <button
                        type="button"
                        onClick={() => setClientGeoContext(prev => ({
                          ...prev,
                          city: detectedPhysicalContext.city,
                          country: detectedPhysicalContext.country,
                          countryCode: detectedPhysicalContext.countryCode,
                          distanceUnit: (detectedPhysicalContext.countryCode === 'US' || detectedPhysicalContext.countryCode === 'GB') ? 'mi' : 'km',
                          lat: detectedPhysicalContext.lat,
                          lon: detectedPhysicalContext.lon,
                        }))}
                        style={{ padding: '4px 10px', borderRadius: '8px', border: 'none', background: '#2563eb', color: 'white', fontWeight: 800, fontSize: '11px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        Switch to {detectedPhysicalContext.countryCode}
                      </button>
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                    <h1 style={{ fontSize: '30px', fontWeight: 900, letterSpacing: '-0.8px', lineHeight: 1.1, margin: 0, color: '#0f172a' }}>Where to?</h1>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 10px', borderRadius: '999px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#047857', fontSize: '11px', fontWeight: 800 }}>
                      <CheckCircle2 style={{ width: '12px', height: '12px' }} />
                      Guaranteed Rates
                    </span>
                  </div>
                  <p style={{ fontSize: '13px', color: '#64748b', fontWeight: 500, margin: '0 0 18px' }}>Select an activity to get instant pricing and route verification.</p>
                </>
              )}

              {/* ── Trip Type Toggle (One Way / Round Trip / Shuttle) ── */}
              {!hasSelectedTripType && !editingQuoteRef ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px', marginBottom: '24px' }}>
                  <button onClick={() => { setShowReturn(false); setIsShuttle(false); setHasSelectedTripType(true); }} style={{ padding: '24px', borderRadius: '20px', background: 'white', border: '2px solid #e2e8f0', textAlign: 'left', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 6px rgba(0,0,0,0.02)', display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb', fontSize: '24px', flexShrink: 0 }}>⇀</div>
                    <div>
                      <h3 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>One Way Transfer</h3>
                      <p style={{ margin: 0, fontSize: '14px', color: '#64748b', fontWeight: 500 }}>Point A to Point B direct transfer.</p>
                    </div>
                  </button>

                  <button onClick={() => { setShowReturn(true); setIsShuttle(false); setRoundTripMode('continuous'); setHasSelectedTripType(true); }} style={{ padding: '24px', borderRadius: '20px', background: 'white', border: '2px solid #e2e8f0', textAlign: 'left', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 6px rgba(0,0,0,0.02)', display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: '#f5f3ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7c3aed', fontSize: '24px', flexShrink: 0 }}>⇄</div>
                    <div>
                      <h3 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>Round Trip & Itinerary</h3>
                      <p style={{ margin: 0, fontSize: '14px', color: '#64748b', fontWeight: 500 }}>Return trips, hourly, or multi-day travel.</p>
                    </div>
                  </button>

                  <button onClick={() => {
                    setShowReturn(false);
                    setIsShuttle(true);
                    setHasSelectedTripType(true);
                    setIsPickupWaitCustom(false);
                    setIsDropoffWaitCustom(false);
                    setPickupWaitMin(5);
                    setDropoffWaitMin(5);
                    setStops(prev => prev.map(s => ({ ...s, stopDurationMin: 2, isManualWait: false })));
                  }} style={{ padding: '24px', borderRadius: '20px', background: 'white', border: '2px solid #e2e8f0', textAlign: 'left', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 6px rgba(0,0,0,0.02)', display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669', fontSize: '24px', flexShrink: 0 }}>↺</div>
                    <div>
                      <h3 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>Shuttle Service</h3>
                      <p style={{ margin: 0, fontSize: '14px', color: '#64748b', fontWeight: 500 }}>Continuous loop between multiple stops.</p>
                    </div>
                  </button>
                </div>
              ) : (
                <div style={{ animation: 'fadeIn 0.3s ease' }}>
                  {tripType !== 'multi-day' ? (
                <div data-tour="trip-mode-tabs" style={{ display: 'flex', justifyContent: 'flex-start', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                  {/* One Way */}
                  <button
                    data-tour-field="mode-oneway"
                    onClick={() => {
                      setShowReturn(false)
                      setIsShuttle(false)
                      setEndDate('')
                      setEndTime('')
                      setIsPickupWaitCustom(false)
                      setIsDropoffWaitCustom(false)
                      setStops(prev => prev.map(s => s.isManualWait ? s : { ...s, stopDurationMin: 15, isManualWait: false }))
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px',
                      borderRadius: '20px',
                      background: (!showReturn && !isShuttle) ? '#0f172a' : '#f8fafc',
                      border: `1.5px solid ${(!showReturn && !isShuttle) ? '#0f172a' : '#e2e8f0'}`,
                      color: (!showReturn && !isShuttle) ? 'white' : '#475569',
                      fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                      transition: 'all 0.2s', boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
                    }}
                  >
                    <span>⇀</span> One Way
                  </button>

                  {/* Round Trip */}
                  <button
                    data-tour-field="mode-roundtrip"
                    onClick={() => {
                      setShowReturn(true)
                      setIsShuttle(false)
                      setRoundTripMode('continuous')
                      setIsPickupWaitCustom(false)
                      setIsDropoffWaitCustom(false)
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px',
                      borderRadius: '20px',
                      background: (showReturn && !isShuttle) ? '#0f172a' : '#f8fafc',
                      border: `1.5px solid ${(showReturn && !isShuttle) ? '#0f172a' : '#e2e8f0'}`,
                      color: (showReturn && !isShuttle) ? 'white' : '#475569',
                      fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                      transition: 'all 0.2s', boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
                    }}
                  >
                    <span>⇄</span> Round Trip
                  </button>

                  {/* Shuttle */}
                  <button
                    data-tour-field="mode-shuttle"
                    onClick={() => {
                      setIsShuttle(true)
                      setShowReturn(false)
                      if (!shuttleVehicleInput.trim() && passengerInput.trim()) {
                        const paxCount = Math.max(1, parseInt(passengerInput, 10) || 1)
                        const recVehicles = Math.max(1, Math.ceil(paxCount / 56))
                        setShuttleVehicles(recVehicles)
                        setShuttleVehicleInput(String(recVehicles))
                      }
                      // Non-stop Round-Trip Shuttle defaults: 5 min at Start/End, 2 min at Stops
                      setIsPickupWaitCustom(false)
                      setIsDropoffWaitCustom(false)
                      setPickupWaitMin(5)
                      setDropoffWaitMin(5)
                      setStops(prev => prev.map(s => ({ ...s, stopDurationMin: 2, isManualWait: false })))
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px',
                      borderRadius: '20px',
                      background: isShuttle ? '#0f172a' : '#f5f3ff',
                      border: `1.5px solid ${isShuttle ? '#0f172a' : '#ddd6fe'}`,
                      color: isShuttle ? 'white' : '#6d28d9',
                      fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                      transition: 'all 0.2s', boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
                    }}
                  >
                    <span>↺</span> Shuttle
                  </button>

                  {/* Removed Sub-toggles for Round Trip */}
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', padding: '12px 16px', background: '#eff6ff', borderRadius: '14px', border: '1.5px dashed #bfdbfe', animation: 'fadeIn 0.2s ease' }}>
                  <div>
                    <p style={{ margin: 0, fontSize: '13px', fontWeight: 800, color: '#1e40af' }}>{!showReturn && !isShuttle ? 'Multi-Transfer Itinerary' : 'Multi-Day Itinerary'}</p>
                    <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#3b82f6', fontWeight: 600 }}>{!showReturn && !isShuttle ? 'Multiple transfers selected' : 'Multiple dates selected'}</p>
                  </div>
                  <button
                    onClick={() => {
                      setMultiDayStore([]);
                      setAtaAutoFixed(false);
                      setShowReturn(false);
                      setIsShuttle(false);
                      setEndDate('');
                      setEndTime('');
                      setHasSelectedTripType(true);
                    }}
                    style={{
                      background: 'white', border: '1.5px solid #bfdbfe', borderRadius: '8px', padding: '6px 12px',
                      color: '#2563eb', fontSize: '11px', fontWeight: 800, cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
                    }}
                  >
                    Reset Trip Type
                  </button>
                </div>
              )}


              {/* ── Multi-Day Trip Dates Engine ── */}
              {serviceMode === "scheduled" && (
                <div data-tour="pax-date-schedule" style={{ padding: '16px', background: '#f8fafc', borderRadius: '16px', border: '1.5px solid #e2e8f0', marginBottom: '16px' }}>

                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: tripType === 'one-way' ? 'minmax(0, 115px) minmax(0, 1.35fr) minmax(0, 1.15fr)' : 'minmax(0, 1fr) minmax(0, 1fr)', 
                    gap: '10px',
                    width: '100%',
                    boxSizing: 'border-box'
                  }}>
                    {/* ── Redesigned Passenger / Shuttle Vehicles Field ── */}
                    <div data-tour-field="passengers-field" style={{ minWidth: 0 }}>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: '5px' }}>
                        {tripType === 'shuttle' ? 'Vehicles' : 'Passengers'} <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <div style={{
                        width: '100%', minWidth: 0, height: '42px', padding: '0 4px 0 8px', borderRadius: '10px',
                        border: pulseField === 'pax'
                          ? '2px solid #2563eb'
                          : hasEnteredValidPax
                            ? '1.5px solid #2563eb'
                            : '1.5px solid #cbd5e1',
                        boxShadow: pulseField === 'pax' ? '0 0 0 3px rgba(37,99,235,0.2)' : 'none',
                        background: 'white', boxSizing: 'border-box',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        transition: 'all 0.2s ease'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0 }}>
                          {tripType === 'shuttle' ? (
                            <Car style={{ width: '14px', height: '14px', color: '#64748b', marginRight: '5px', flexShrink: 0 }} />
                          ) : (
                            <Users style={{ width: '14px', height: '14px', color: '#64748b', marginRight: '5px', flexShrink: 0 }} />
                          )}
                          <input
                            ref={paxInputRef}
                            className="no-spinner"
                            type="number"
                            min={1}
                            placeholder="e.g. 1"
                            value={tripType === 'shuttle' ? shuttleVehicleInput : passengerInput}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              let val = e.target.value.replace(/^0+/, '');
                              if (tripType === 'shuttle') {
                                setShuttleVehicleInput(val);
                                const v = parseInt(val, 10);
                                if (!isNaN(v) && v > 0) setShuttleVehicles(Math.min(999, v));
                              } else {
                                setPassengerInput(val);
                                const v = parseInt(val, 10);
                                if (!isNaN(v) && v > 0) setPassengers(Math.min(999, v));
                              }
                            }}
                            onBlur={(e) => {
                              const raw = e.target.value.trim();
                              if (!raw) return;
                              const v = Math.min(999, Math.max(1, parseInt(raw, 10) || 1));
                              if (tripType === 'shuttle') {
                                setShuttleVehicles(v); setShuttleVehicleInput(String(v));
                              } else {
                                setPassengers(v); setPassengerInput(String(v));
                              }
                            }}
                            style={{ width: '44px', border: 'none', outline: 'none', fontSize: '13px', fontWeight: 700, color: 'inherit', background: 'transparent', textAlign: 'center' }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => {
                              if (tripType === 'shuttle') {
                                const raw = shuttleVehicleInput.trim();
                                if (!raw) return;
                                const cur = parseInt(raw, 10) || 1;
                                if (cur <= 1) { setShuttleVehicleInput(''); setShuttleVehicles(1); }
                                else { const n = cur - 1; setShuttleVehicles(n); setShuttleVehicleInput(String(n)); }
                              } else {
                                const raw = passengerInput.trim();
                                if (!raw) return;
                                const cur = parseInt(raw, 10) || 1;
                                if (cur <= 1) { setPassengerInput(''); setPassengers(1); }
                                else { const n = cur - 1; setPassengers(n); setPassengerInput(String(n)); }
                              }
                            }}
                            style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#f1f5f9', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#475569', fontSize: '15px', lineHeight: 1, fontWeight: 400 }}
                          >−</button>
                          <button
                            type="button"
                            onClick={() => {
                              if (tripType === 'shuttle') {
                                const cur = shuttleVehicleInput.trim() ? (parseInt(shuttleVehicleInput, 10) || 0) : 0;
                                const n = Math.min(999, cur + 1);
                                setShuttleVehicles(n); setShuttleVehicleInput(String(n));
                              } else {
                                const cur = passengerInput.trim() ? (parseInt(passengerInput, 10) || 0) : 0;
                                const n = Math.min(999, cur + 1);
                                setPassengers(n); setPassengerInput(String(n));
                              }
                            }}
                            style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#f1f5f9', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#475569', fontSize: '15px', lineHeight: 1, fontWeight: 400 }}
                          >+</button>
                        </div>
                      </div>
                    </div>
                    <div data-tour-field="start-date-field" style={{ minWidth: 0 }}>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: '5px' }}>
                        {(!showReturn && !isShuttle) ? 'Start Date' : 'Dates'} <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <div style={{ position: 'relative', minWidth: 0 }}>
                        <Popover open={isDatePopoverOpen} onOpenChange={setIsDatePopoverOpen}>
                          <PopoverTrigger
                            style={{
                              width: '100%', minWidth: 0, height: '42px', padding: '0 26px 0 10px', borderRadius: '10px',
                              border: pulseField === 'date'
                                ? '2px solid #2563eb'
                                : missingFields.includes('date') && hasEnteredValidPax
                                  ? '1.5px solid #cbd5e1'
                                  : `1.5px solid ${startDate ? '#2563eb' : '#cbd5e1'}`,
                              boxShadow: pulseField === 'date' ? '0 0 0 3px rgba(37,99,235,0.2)' : 'none',
                              fontSize: '13px',
                              fontWeight: 700, background: 'white', boxSizing: 'border-box', color: startDate ? '#0f172a' : '#94a3b8',
                              display: 'flex', alignItems: 'center', justifyContent: 'flex-start', cursor: 'pointer', outline: 'none',
                              overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                              transition: 'all 0.2s ease'
                            }}
                          >
                            <CalendarDays style={{ width: '15px', height: '15px', marginRight: '6px', color: startDate ? '#2563eb' : '#94a3b8', flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                              {(!showReturn && !isShuttle)
                                ? ((multiDayStore.length > 0 ? multiDayStore[activeDayIdx]?.dateStr : startDate) ? format(parseISO(multiDayStore.length > 0 ? multiDayStore[activeDayIdx]?.dateStr : startDate), 'MMM d, yyyy') : <span>Pick date</span>)
                                : (multiDayStore.length === 1 ? format(parseISO(multiDayStore[0].dateStr), 'MMM d, yyyy') : multiDayStore.length > 1 ? `${multiDayStore.length} days` : <span>Pick dates</span>)}
                            </span>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start" style={{ zIndex: 99999 }}>
                          {(!showReturn && !isShuttle) ? (
                            <Calendar
                              mode="single"
                              selected={(multiDayStore.length > 0 ? multiDayStore[activeDayIdx]?.dateStr : startDate) ? parseISO(multiDayStore.length > 0 ? multiDayStore[activeDayIdx]?.dateStr : startDate) : undefined}
                              onSelect={(date) => {
                                if (!date) return;
                                const newDate = format(date, 'yyyy-MM-dd');

                                let finalTime = startTime || '09:00';
                                if (newDate === today) {
                                  const minReasonable = computeReasonableStartTime(newDate, today, 3);
                                  if (!finalTime || finalTime < minReasonable) {
                                    finalTime = minReasonable;
                                  }
                                  setStartTime(finalTime);
                                  setPickupArrivalTime(finalTime);
                                } else if (!startTime) {
                                  finalTime = '09:00';
                                  setStartTime('09:00');
                                  setPickupArrivalTime('09:00');
                                }

                                if (multiDayStore.length > 0) {
                                  setMultiDayStore(prev => prev.map((item, idx) => {
                                    if (idx === activeDayIdx) {
                                      return { ...item, dateStr: newDate, startTime: newDate === today ? finalTime : (item.startTime || '09:00') };
                                    }
                                    return item;
                                  }));
                                  if (activeDayIdx === 0) setStartDate(newDate);
                                  if (activeDayIdx === multiDayStore.length - 1) setEndDate(newDate);
                                } else {
                                  setStartDate(newDate);
                                  setEndDate(newDate);
                                }
                                setIsDatePopoverOpen(false);
                              }}
                              disabled={(date) => {
                                const todayDate = new Date();
                                todayDate.setHours(0, 0, 0, 0);
                                return date < todayDate;
                              }}
                            />
                          ) : (
                            <Calendar
                              mode="multiple"
                              numberOfMonths={2}
                              selected={multiDayStore.map(d => parseISO(d.dateStr))}
                              onSelect={(dates) => {
                                if (!dates || dates.length === 0) {
                                  setStartDate('');
                                  setEndDate('');
                                  setMultiDayStore([]);
                                  return;
                                }

                                let finalDates = [...dates];
                                // If user had exactly 1 day and picked a 2nd day, auto-fill the range
                                if (multiDayStore.length === 1 && dates.length === 2) {
                                  const d1 = dates[0];
                                  const d2 = dates[1];
                                  const min = d1 < d2 ? d1 : d2;
                                  const max = d1 > d2 ? d1 : d2;
                                  const diffDays = Math.round((max.getTime() - min.getTime()) / (1000 * 60 * 60 * 24));

                                  finalDates = [];
                                  for (let i = 0; i <= diffDays; i++) {
                                    finalDates.push(new Date(min.getTime() + i * 24 * 60 * 60 * 1000));
                                  }
                                }

                                const sortedDates = [...finalDates].sort((a, b) => a.getTime() - b.getTime());
                                const newStart = format(sortedDates[0], 'yyyy-MM-dd');
                                const newEnd = format(sortedDates[sortedDates.length - 1], 'yyyy-MM-dd');

                                setStartDate(newStart);
                                setEndDate(newEnd);

                                let resolvedDay0Start = startTime || '09:00';
                                if (newStart === today) {
                                  const minReasonable = computeReasonableStartTime(newStart, today, 3);
                                  if (resolvedDay0Start < minReasonable) {
                                    resolvedDay0Start = minReasonable;
                                    setStartTime(minReasonable);
                                    setPickupArrivalTime(minReasonable);
                                  }
                                }
                                let resolvedDay0End = endTime || '17:00';
                                if (resolvedDay0End <= resolvedDay0Start) {
                                  const [sh, sm] = resolvedDay0Start.split(':').map(Number);
                                  const endMins = Math.min(23 * 60 + 45, (sh * 60 + sm) + 240);
                                  resolvedDay0End = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
                                  setEndTime(resolvedDay0End);
                                }

                                setMultiDayStore(prev => {
                                  return sortedDates.map((d, i) => {
                                    const dateStr = format(d, 'yyyy-MM-dd');
                                    const existing = prev.find(p => p.dateStr === dateStr);
                                    if (existing) return existing;

                                    const prevDay = prev.length > 0 ? prev[prev.length - 1] : null;
                                    return {
                                      dateStr,
                                      startTime: i === 0 ? resolvedDay0Start : (prevDay?.startTime || '09:00'),
                                      endTime: i === 0 ? resolvedDay0End : '17:00',
                                      pickupValue: prevDay?.dropoffValue || '',
                                      pickupLoc: prevDay?.dropoffLoc || null,
                                      dropoffValue: '',
                                      dropoffLoc: null,
                                      stops: [],
                                      routePolyline: null
                                    };
                                  });
                                });
                              }}
                              disabled={(date) => {
                                const todayDate = new Date();
                                todayDate.setHours(0, 0, 0, 0);
                                return date < todayDate;
                              }}
                            />
                          )}
                        </PopoverContent>
                        </Popover>
                        {(startDate || multiDayStore.length > 0) && (
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setStartDate('');
                              setEndDate('');
                              setMultiDayStore([]);
                              if (activeDayIdx > 0) setActiveDayIdx(0);
                            }}
                            style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            title="Clear date"
                          >
                            <X style={{ width: '14px', height: '14px', color: '#94a3b8' }} />
                          </button>
                        )}
                      </div>
                    </div>
                    {tripType === 'one-way' && (
                      <div data-tour-field="start-time-field" style={{ minWidth: 0 }}>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                          <span>Start Time <span style={{ color: '#ef4444' }}>*</span></span>
                        </label>
                        {(() => {
                          const _now = new Date();
                          const currentLocalTime = mounted ? `${String(_now.getHours()).padStart(2, '0')}:${String(_now.getMinutes()).padStart(2, '0')}` : undefined;
                          const minTimeBound = (startDate === today && today !== '') ? currentLocalTime : undefined;
                          return (
                            <TimePickerSelect
                              value={startTime}
                              onChange={(val) => {
                                setStartTime(val);
                                setPickupArrivalTime(val);
                              }}
                              minTime={minTimeBound}
                              disabled={!startDate}
                              placeholder="Select time"
                              style={{ width: '100%', minWidth: 0, height: '42px', padding: '0 8px', borderRadius: '10px', border: missingFields.includes('start time') ? '1.5px solid #ef4444' : `1.5px solid ${startTime ? '#2563eb' : '#cbd5e1'}`, fontSize: '13px', fontWeight: 600, background: 'white', boxSizing: 'border-box', color: startDate ? '#0f172a' : '#64748b', cursor: startDate ? 'pointer' : 'not-allowed', opacity: 1 }}
                            />
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {/* Tightest loop moved to unified Map Shuttle HUD to keep sidebar compact without scrolling */}

                  {/* Daily Tabs Row */}
                  {(multiDayStore.length > 1 || (!isShuttle && startDate)) && (
                    <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8', margin: 0 }}>
                          {(!showReturn && !isShuttle) ? `Transfers (${Math.max(1, multiDayStore.length)})` : `Itinerary Days (${Math.max(1, multiDayStore.length)})`}
                        </p>
                        {!isShuttle && (
                          <button
                            disabled={!startDate}
                            onClick={() => {
                              setMultiDayStore(prev => {
                                const newStore = [...prev];
                                const currentLast = newStore.length > 0 ? newStore[newStore.length - 1] : { dateStr: startDate };
                                let nextDateStr = startDate;
                                if (currentLast?.dateStr) {
                                  const d = new Date(`${currentLast.dateStr}T12:00:00`);
                                  d.setDate(d.getDate() + (!showReturn && !isShuttle ? 0 : 1));
                                  nextDateStr = d.toISOString().split('T')[0];
                                }

                                setTimeout(() => {
                                  if (nextDateStr && showReturn) setEndDate(nextDateStr);
                                }, 0);

                                if (newStore.length === 0) {
                                  newStore.push({
                                    dateStr: startDate,
                                    startTime: startTime || '09:00',
                                    endTime: endTime || '',
                                    pickupValue,
                                    pickupLoc,
                                    dropoffValue,
                                    dropoffLoc,
                                    stops,
                                    routePolyline
                                  });
                                }
                                const last = newStore[newStore.length - 1];
                                newStore.push({
                                  dateStr: nextDateStr,
                                  startTime: (!showReturn && !isShuttle) ? '' : (last?.startTime || '09:00'),
                                  endTime: '',
                                  pickupValue: (!showReturn && !isShuttle) ? (last?.dropoffValue || '') : (returnValue || last?.dropoffValue || ''),
                                  pickupLoc: (!showReturn && !isShuttle) ? (last?.dropoffLoc || null) : (returnLoc || last?.dropoffLoc || null),
                                  dropoffValue: '',
                                  dropoffLoc: null,
                                  stops: [],
                                  routePolyline: null
                                });
                                return newStore;
                              });
                              setTimeout(() => handleTabSwitch(Math.max(1, multiDayStore.length)), 0);
                            }}
                            style={{ fontSize: '11px', fontWeight: 700, color: !startDate ? '#94a3b8' : '#3b82f6', background: !startDate ? '#f1f5f9' : '#eff6ff', borderRadius: '6px', padding: '4px 8px', border: `1px solid ${!startDate ? '#e2e8f0' : '#bfdbfe'}`, cursor: !startDate ? 'not-allowed' : 'pointer' }}
                          >
                            + Add {(!showReturn && !isShuttle) || roundTripMode === 'transfer' ? 'Transfer' : 'Day'}
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                        {multiDayStore.length > 3 && (
                          <button onClick={() => scrollTabs('left')} style={{ position: 'absolute', left: '-12px', zIndex: 2, width: '28px', height: '28px', borderRadius: '50%', background: 'white', border: '1px solid #e2e8f0', boxShadow: '0 2px 5px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#64748b' }}>
                            <ChevronLeft style={{ width: '16px', height: '16px', marginRight: '2px' }} />
                          </button>
                        )}
                        <div ref={tabsContainerRef} style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', paddingLeft: multiDayStore.length > 3 ? '16px' : '0', paddingRight: multiDayStore.length > 3 ? '16px' : '0', scrollbarWidth: 'none', flex: 1, width: '100%', WebkitOverflowScrolling: 'touch', scrollBehavior: 'smooth' }}>
                          {!isShuttle && multiDayStore.length === 0 ? (
                            <button onClick={() => handleTabSwitch(0)} style={{
                              padding: '8px 14px', borderRadius: '10px', cursor: 'pointer', whiteSpace: 'nowrap',
                              border: '1.5px solid #2563eb', background: '#eff6ff', color: '#1d4ed8',
                              fontWeight: 800, fontSize: '12px', transition: 'all 0.2s', flexShrink: 0
                            }}>
                              {(!showReturn && !isShuttle) || roundTripMode === 'transfer' ? 'Transfer 1' : 'Day 1'} <span style={{ fontWeight: 500, opacity: 0.8 }}>· {startDate ? format(parseISO(startDate), 'MMM d') : ''}</span>
                            </button>
                          ) : multiDayStore.map((day, idx) => {
                            const isActive = activeDayIdx === idx;
                            const d = day.dateStr ? new Date(day.dateStr) : null;
                            const formattedDate = d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
                            return (
                              <div key={idx} style={{ position: 'relative', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                                <button onClick={() => handleTabSwitch(idx)} style={{
                                  padding: '8px 14px', borderRadius: '10px', cursor: 'pointer', whiteSpace: 'nowrap',
                                  border: isActive ? '1.5px solid #2563eb' : '1.5px solid #cbd5e1',
                                  background: isActive ? '#eff6ff' : 'white',
                                  color: isActive ? '#1d4ed8' : '#64748b',
                                  fontWeight: 800, fontSize: '12px', transition: 'all 0.2s', flexShrink: 0,
                                  paddingRight: multiDayStore.length > 1 ? '32px' : '14px'
                                }}>
                                  {(!showReturn && !isShuttle) || (showReturn && !isShuttle && roundTripMode === 'transfer') ? `Transfer ${idx + 1}` : `Day ${idx + 1}`} <span style={{ fontWeight: 500, opacity: 0.8 }}>{formattedDate ? `· ${formattedDate}` : ''}</span>
                                </button>
                                {multiDayStore.length > 1 && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMultiDayStore(prev => {
                                        const newStore = [...prev];
                                        newStore.splice(idx, 1);

                                        setTimeout(() => {
                                          if (newStore.length > 0) {
                                            const sortedDates = [...newStore].map(d => d.dateStr ? parseISO(d.dateStr) : new Date(0)).sort((a, b) => a.getTime() - b.getTime());
                                            if (sortedDates[0].getTime() !== 0) {
                                              setStartDate(format(sortedDates[0], 'yyyy-MM-dd'));
                                              setEndDate(format(sortedDates[sortedDates.length - 1], 'yyyy-MM-dd'));
                                            }
                                          } else {
                                            setStartDate('');
                                            setEndDate('');
                                          }
                                        }, 0);

                                        return newStore;
                                      });
                                      if (activeDayIdx >= multiDayStore.length - 1) {
                                        handleTabSwitch(Math.max(0, multiDayStore.length - 2));
                                      } else if (activeDayIdx > idx) {
                                        handleTabSwitch(activeDayIdx - 1);
                                      }
                                    }}
                                    style={{
                                      position: 'absolute',
                                      right: '6px',
                                      width: '20px',
                                      height: '20px',
                                      borderRadius: '50%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      background: isActive ? '#dbeafe' : '#f1f5f9',
                                      color: isActive ? '#1e3a8a' : '#94a3b8',
                                      border: 'none',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <X style={{ width: '12px', height: '12px' }} />
                                  </button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                        {multiDayStore.length > 3 && (
                          <button onClick={() => scrollTabs('right')} style={{ position: 'absolute', right: '-12px', zIndex: 2, width: '28px', height: '28px', borderRadius: '50%', background: 'white', border: '1px solid #e2e8f0', boxShadow: '0 2px 5px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#64748b' }}>
                            <ChevronRight style={{ width: '16px', height: '16px', marginLeft: '2px' }} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Start Time Block (Moved to sit under Tabs) ── */}
              {serviceMode === "scheduled" && tripType && tripType !== 'one-way' && startDate && (
                <div style={{ padding: '16px', paddingBottom: '24px', background: '#f8fafc', borderRadius: '16px', border: '1.5px solid #e2e8f0', marginBottom: '16px', animation: 'fadeIn 0.2s ease' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
                    <div style={{ animation: 'fadeIn 0.2s ease' }}>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span>Date & Time</span>
                        <span style={{ color: '#0f172a', fontWeight: 800 }}>
                          {showReturn && !isShuttle && roundTripMode === 'transfer' ? `Transfer ${activeDayIdx + 1}` : `Day ${activeDayIdx + 1}`} &nbsp;&middot;&nbsp; {multiDayStore[activeDayIdx]?.dateStr ? format(parseISO(multiDayStore[activeDayIdx].dateStr), 'MMM d, yyyy') : 'Pick Date Above'}
                        </span>
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: ((showReturn && !isShuttle && roundTripMode === 'continuous') || tripType === 'shuttle' || tripType === 'multi-day') ? '1fr 1fr' : '1fr', gap: '8px' }}>

                        {(() => {
                          const activeDate = multiDayStore[activeDayIdx]?.dateStr || startDate;
                          const _now = new Date();
                          const currentLocalTime = mounted ? `${String(_now.getHours()).padStart(2, '0')}:${String(_now.getMinutes()).padStart(2, '0')}` : undefined;
                          const minTimeBound = (activeDate === today && today !== '') ? currentLocalTime : undefined;
                          return (
                            <div data-tour-field="start-time-field" style={{ minWidth: 0 }}>
                              <TimePickerSelect
                                prefix="Start"
                                value={startTime}
                                onChange={(val) => {
                                  setStartTime(val)
                                  if (tripType === 'shuttle') setShuttleVehicleCustomLoops({})
                                }}
                                minTime={minTimeBound}
                                style={{ width: '100%', height: '40px', padding: '0 10px', borderRadius: '10px', border: missingFields.includes('start time') ? '1.5px solid #ef4444' : `1.5px solid ${startTime ? '#2563eb' : '#e2e8f0'}`, fontSize: '13px', fontWeight: 600, background: 'white', boxSizing: 'border-box', color: '#0f172a', cursor: 'pointer' }}
                              />
                            </div>
                          );
                        })()}

                        {((showReturn && !isShuttle && roundTripMode === 'continuous') || tripType === 'shuttle' || tripType === 'multi-day') && (
                          <div data-tour-field="end-time-field" style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
                            <TimePickerSelect
                              prefix="End"
                              value={endTime}
                              onChange={(val) => handleEndChange(endDate || startDate, val)}
                              minTime={startTime}
                              style={{ width: '100%', height: '40px', padding: '0 10px', borderRadius: '10px', border: missingFields.includes('return time') && !missingFields.includes('finish time') ? '1.5px solid #ef4444' : missingFields.includes('finish time') ? '1.5px solid #ef4444' : `1.5px solid ${ataAutoFixed ? '#f97316' : '#e2e8f0'}`, fontSize: '13px', fontWeight: 600, background: 'white', boxSizing: 'border-box', color: '#0f172a', cursor: 'pointer' }}
                            />
                            {((tripType === 'roundtrip' && roundTripMode === 'continuous') || tripType === 'multi-day') && (
                              <label style={{ display: 'flex', alignItems: 'center', gap: '4px', position: 'absolute', bottom: '-22px', right: '4px', cursor: 'pointer', animation: 'fadeIn 0.2s ease' }}>
                                <input
                                  type="checkbox"
                                  checked={syncEndTime}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setSyncEndTime(checked);
                                    setProactiveTimingNotice("");
                                    if (!checked && startTime && endTime) {
                                      const [sH, sM] = startTime.split(':').map(Number);
                                      const [eH, eM] = endTime.split(':').map(Number);
                                      let selW = ((eH || 0) * 60 + (eM || 0)) - ((sH || 0) * 60 + (sM || 0));
                                      if (selW < 0) selW += 1440;
                                      distributeSelectedWindowAcrossStops(selW);
                                    }
                                  }}
                                  style={{ width: '11px', height: '11px', cursor: 'pointer', accentColor: '#2563eb' }}
                                />
                                <span style={{ fontSize: '10px', fontWeight: 600, color: '#64748b' }}>Match End Time to route &amp; stop waits</span>
                              </label>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Compact 1-line Shuttle Status Chip (Full Loops, Distances & Choice live on Map HUD) */}
                      {tripType === 'shuttle' && shuttleHudMemo?.ready && startTime && endTime && (
                        ataAutoFixed ? (
                          <div style={{ marginTop: '8px', padding: '7px 10px', borderRadius: '9px', background: '#eff6ff', border: '1px solid #93c5fd', fontSize: '10.5px', color: '#1e3a8a', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800 }}>⚡ Min 1 Loop ({formatSmartWaitDuration(shuttleHudMemo.roundTripMins)}) · End set to {formatTimeStr(endTime)}</span>
                            <span style={{ fontWeight: 700, color: '#2563eb' }}>{formatDistance(shuttleHudMemo.roundTripDistM, clientGeoContext.distanceUnit)}</span>
                          </div>
                        ) : (
                          <div style={{ marginTop: '8px', padding: '6px 10px', borderRadius: '9px', background: '#f5f3ff', border: '1px solid #ddd6fe', fontSize: '10.5px', color: '#4c1d95', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <span>↺ {shuttleHudMemo.vehiclesCount > 1 ? `${shuttleHudMemo.totalLoopsAllBuses} Total Loops` : `${shuttleHudMemo.loopsPerBus} Loop${shuttleHudMemo.loopsPerBus === 1 ? '' : 's'}`}</span>
                              <span style={{ color: '#a78bfa' }}>·</span>
                              <span>{formatSmartWaitDuration(shuttleHudMemo.roundTripMins)}/loop</span>
                              <span style={{ color: '#a78bfa' }}>·</span>
                              <span>{formatDistance(shuttleHudMemo.totalServiceDistM, clientGeoContext.distanceUnit)} total</span>
                            </span>
                            <span style={{ fontWeight: 800, color: '#6d28d9', background: '#ede9fe', padding: '1px 7px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                              Est. Finish {shuttleHudMemo.estFleetFinishFormatted}{shuttleHudMemo.estFleetFinishDayDiff ? ` ${shuttleHudMemo.estFleetFinishDayDiff}` : ''}
                            </span>
                          </div>
                        )
                      )}

                      {/* Smart Proactive Charter Schedule & Auto-Split Stop Wait Assistant */}
                      {(() => {
                        if (!routeDuration || !startTime || !endTime || (tripType !== 'roundtrip' && tripType !== 'multi-day')) return null;
                        if (tripType === 'roundtrip' && roundTripMode === 'transfer') return null;
                        const activeDate = multiDayStore[activeDayIdx]?.dateStr || startDate;
                        if (!activeDate) return null;

                        const {
                          validStopList,
                          dropoffIsActivityTarget,
                          expectedTotalMins,
                          pureBaselineTotalMins,
                        } = computeCharterTimingBreakdown();

                        const [sH, sM] = startTime.split(':').map(Number);
                        const [eH, eM] = endTime.split(':').map(Number);
                        const startMins = (sH || 0) * 60 + (sM || 0);
                        let endMins = (eH || 0) * 60 + (eM || 0);
                        if (endMins < startMins) endMins += 1440;
                        const selectedMins = Math.max(0, endMins - startMins);

                        const roundedMatchedMins = Math.min(1425, Math.ceil((startMins + expectedTotalMins) / 15) * 15);
                        const syncedEndStr = `${String(Math.floor(roundedMatchedMins / 60)).padStart(2, '0')}:${String(roundedMatchedMins % 60).padStart(2, '0')}`;

                        const roundedMinBaselineMins = Math.min(1425, Math.ceil((startMins + pureBaselineTotalMins) / 15) * 15);
                        const minBaselineEndStr = `${String(Math.floor(roundedMinBaselineMins / 60)).padStart(2, '0')}:${String(roundedMinBaselineMins % 60).padStart(2, '0')}`;

                        const minC = smartGroupWaitThresholds.minCharterHrs;
                        const expBillableHrs = Math.max(minC, Math.ceil(Math.max(0.1, (expectedTotalMins - 5) / 60)));
                        const selBillableHrs = Math.max(minC, Math.ceil(Math.max(0.1, (selectedMins - 5) / 60)));
                        const minBaselineBillableHrs = Math.max(minC, Math.ceil(Math.max(0.1, (pureBaselineTotalMins - 5) / 60)));

                        const activityCount = validStopList.length + (dropoffIsActivityTarget ? 1 : 0);
                        const hasAnyManualWait = validStopList.some(s => s.isManualWait) || (dropoffIsActivityTarget && isDropoffWaitCustom);
                        const unallocatedMins = Math.max(0, selectedMins - expectedTotalMins);

                        // 1. ONLY forced alert: User tried selecting LESS time than physically required by route + waits
                        if (ataAutoFixed) {
                          return (
                            <div style={{ marginTop: '28px', padding: '10px 12px', borderRadius: '12px', background: '#eff6ff', border: '1.5px solid #93c5fd', fontSize: '11px', color: '#1e3a8a', lineHeight: 1.45 }}>
                              <div style={{ fontWeight: 800, color: '#1e40af', marginBottom: '2px' }}>
                                ⚡ Minimum Route &amp; Wait Time Enforced ({formatTimeStr(endTime)} · {selBillableHrs} Hrs)
                              </div>
                              <div>
                                {proactiveTimingNotice || `Your route & stop waiting times require at least ${formatHumanWaitLabel(expectedTotalMins)}, so End Time cannot be earlier than ${formatTimeStr(endTime)}.`}
                              </div>
                            </div>
                          );
                        }

                        // 2. Optional Mode: Matched to Route + Stop Waits
                        if (syncEndTime) {
                          return (
                            <div style={{ marginTop: '28px', padding: '9px 12px', borderRadius: '12px', background: '#f0f9ff', border: '1px solid #bae6fd', fontSize: '11px', color: '#0c4a6e', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                              <span>
                                🔗 <b>Matched to Route &amp; Waits ({selBillableHrs} Billable Hrs)</b> · Finishes at {formatTimeStr(endTime)}
                              </span>
                            </div>
                          );
                        }

                        // 3. Default Mode: All Selected Hours Active (Auto-Split across stops + Optional Match Route button)
                        return (
                          <div style={{ marginTop: '28px', padding: '10px 12px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '11px', color: '#334155', lineHeight: 1.45 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '3px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 800, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <span style={{ width: '7px', height: '7px', borderRadius: '999px', background: '#10b981', display: 'inline-block' }} />
                                Full Schedule Active ({selBillableHrs} Billable Hrs · {formatTimeStr(startTime)} – {formatTimeStr(endTime)})
                              </span>
                            </div>
                            <div style={{ color: '#475569' }}>
                              {proactiveTimingNotice
                                ? proactiveTimingNotice
                                : unallocatedMins > 15
                                  ? `Includes +${formatHumanWaitLabel(unallocatedMins)} flexible standby buffer beyond your custom stop waits.`
                                  : activityCount > 0
                                    ? `Waiting time is automatically split across your ${activityCount === 1 ? 'destination' : `${activityCount} stops`}. Update any stop and other times rebalance automatically.`
                                    : `Full ${selBillableHrs}-hour charter window reserved.`}
                            </div>
                            {(selectedMins > pureBaselineTotalMins + 15 || hasAnyManualWait || unallocatedMins > 15) && (
                              <div style={{ display: 'flex', gap: '6px', marginTop: '7px', flexWrap: 'wrap' }}>
                                {(hasAnyManualWait || unallocatedMins > 15) && activityCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => distributeSelectedWindowAcrossStops(selectedMins, { resetAllManual: true })}
                                    style={{ padding: '4px 9px', borderRadius: '7px', background: '#0f172a', color: 'white', border: 'none', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    {unallocatedMins > 15 ? `Split +${formatHumanWaitLabel(unallocatedMins)} Across Stops` : 'Reset Equal Split'}
                                  </button>
                                )}
                                {unallocatedMins > 15 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setProactiveTimingNotice("");
                                      setSyncEndTime(true);
                                      setEndTime(syncedEndStr);
                                    }}
                                    style={{ padding: '4px 9px', borderRadius: '7px', background: 'white', color: '#2563eb', border: '1px solid #bfdbfe', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    Match Route + Custom Waits ({formatTimeStr(syncedEndStr)} · {expBillableHrs} Hrs)
                                  </button>
                                )}
                                {!unallocatedMins && selectedMins > pureBaselineTotalMins + 15 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const minS = smartGroupWaitThresholds.minStop;
                                      const minD = smartGroupWaitThresholds.minDropoff;
                                      setStops(prev => prev.map(s => ({ ...s, stopDurationMin: minS, isManualWait: false, waitConfirmed: true })));
                                      if (dropoffIsActivityTarget) {
                                        setDropoffWaitMin(minD);
                                        setIsDropoffWaitCustom(false);
                                      }
                                      setProactiveTimingNotice("");
                                      setSyncEndTime(true);
                                      setEndTime(minBaselineEndStr);
                                    }}
                                    style={{ padding: '4px 9px', borderRadius: '7px', background: 'white', color: '#2563eb', border: '1px solid #bfdbfe', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    Match Min Route + Waits ({formatTimeStr(minBaselineEndStr)} · {minBaselineBillableHrs} Hrs)
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )}


              {/* ── Location Card (Redesigned) ── */}
              <div data-tour="route-addresses-card" style={{ position: 'relative', marginBottom: '16px' }}>
                <style>{`
              @keyframes slideDown { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:translateY(0); } }
              @keyframes fadeIn { from { opacity:0; } to { opacity:1; } }
              .loc-card { border: 1.5px solid #e2e8f0; border-radius: 20px; background: white; overflow: visible; width: 100%; box-sizing: border-box; position: relative; box-shadow: 0 4px 20px rgba(0,0,0,0.04); transition: box-shadow 0.2s; }
              .loc-card:hover { box-shadow: 0 6px 28px rgba(0,0,0,0.07); }
              .loc-row { display: flex; align-items: center; padding: 0 16px; gap: 12px; min-height: 54px; }
              .loc-row-sep { height: 1px; background: #f1f5f9; margin: 0 16px; }
              .loc-dot-pickup { width:12px; height:12px; border-radius:50%; background:#0f172a; flex-shrink:0; box-shadow: 0 0 0 3px rgba(15,23,42,0.08); }
              .loc-dot-stop { width:10px; height:10px; border-radius:3px; background:#7c3aed; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
              .loc-dot-dropoff { width:12px; height:12px; border-radius:3px; background:#2563eb; flex-shrink:0; box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
              .loc-dot-return { width:12px; height:12px; border-radius:50%; background:#10b981; flex-shrink:0; }
              .loc-connector { width:2px; height:22px; background:linear-gradient(to bottom, #e2e8f0, #e2e8f0); border-radius:2px; margin-left:21px; flex-shrink:0; }
              .loc-leg-badge { display:inline-flex; align-items:center; gap:5px; font-size:10px; font-weight:700; color:#64748b; background:#f8fafc; border:1px solid #e2e8f0; border-radius:20px; padding:3px 10px; white-space:nowrap; animation:fadeIn 0.3s ease; }
              .loc-leg-badge.has-eta { color:#2563eb; background:#eff6ff; border-color:#bfdbfe; }
              .abbr-label { font-size:10px; font-weight:800; color:#64748b; text-transform:uppercase; letter-spacing:0.06em; cursor:help; border-bottom:1px dashed #cbd5e1; }
              .timing-grid { display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; }
              @keyframes slideInRight { from { transform: translateX(100%); } to { transform: translateX(0); } }
              .no-spinner::-webkit-outer-spin-button, .no-spinner::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
              .no-spinner { -moz-appearance: textfield; }
            `}</style>

                {multiDayStore.length > 1 && (
                  <div style={{ position: 'absolute', top: '-12px', left: '20px', zIndex: 5, background: '#eff6ff', padding: '2px 10px', borderRadius: '6px', border: '1px solid #bfdbfe', color: '#1d4ed8', fontSize: '10px', fontWeight: 800, letterSpacing: '0.5px' }}>
                    EDITING DAY {activeDayIdx + 1}
                  </div>
                )}

                {(() => {
                  const isLocationLocked = isItineraryLocked;
                  const lockPromptText = !hasEnteredValidPax
                    ? (tripType === 'shuttle' ? 'Enter Vehicles & Date above first' : 'Enter Passengers & Start Date above first')
                    : !hasSelectedValidDate
                      ? 'Select Start Date above first'
                      : 'Select Start Time above first';
                  const handleLockedRouteClick = () => {
                    if (!isLocationLocked) return;
                    if (!hasEnteredValidPax) {
                      setPulseField('pax');
                      paxInputRef.current?.focus();
                      setTimeout(() => setPulseField(null), 1600);
                    } else if (!hasSelectedValidDate) {
                      setPulseField('date');
                      setIsDatePopoverOpen(true);
                      setTimeout(() => setPulseField(null), 1600);
                    }
                  };
                  return (
                    <>
                      {isLocationLocked && (pulseField === 'pax' || pulseField === 'date') && (
                        <div
                          style={{
                            marginBottom: '8px',
                            padding: '6px 12px',
                            borderRadius: '10px',
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            color: '#1e40af',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            animation: 'fadeIn 0.2s ease',
                          }}
                        >
                          <span>↑</span>
                          <span>{lockPromptText}</span>
                        </div>
                      )}
                      <div className="loc-card" style={{ opacity: 1, transition: 'box-shadow 0.2s' }}>
                        {isLocationLocked && (
                          <div
                            onClick={handleLockedRouteClick}
                            title={lockPromptText}
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              right: 0,
                              bottom: 0,
                              zIndex: 10,
                              background: 'transparent',
                              borderRadius: '20px',
                              cursor: 'pointer',
                            }}
                          />
                        )}
                  {/* ── PICKUP ROW ── */}
                  <div style={{ padding: '10px 0 4px', pointerEvents: isLocationLocked ? 'none' : 'auto' }}>
                    <div className="loc-row" style={{ minHeight: '44px', padding: '0 14px', gap: '10px' }}>
                      <div
                        data-tour-field="pickup-input-field"
                        style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0, padding: '4px 6px 4px 2px', borderRadius: '10px' }}
                      >
                        <div title="Start / Pickup" style={{ width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a', flexShrink: 0 }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3" /></svg>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <LocationSearchInput
                            key={`pickup-${activeDayIdx}`}
                            hasError={missingFields.includes('pickup') && !isLocationLocked}
                            disabled={isLocationLocked}
                            placeholder="Start Location"
                            value={pickupValue}
                            showLocateMe
                            onLocateMe={() => detectLocation(true)}
                            bias={{ lat: clientGeoContext.lat, lon: clientGeoContext.lon, countryCode: clientGeoContext.countryCode, city: clientGeoContext.city }}
                            onSelect={(loc) => {
                              setPickupValue(loc.address)
                              setPickupLoc(loc)
                              saveRecentLocation(loc)
                              if (onPickupChange) onPickupChange(loc)
                              if (loc.coordinate) {
                                const parts = loc.address.split(',').map((s: string) => s.trim())
                                const city = loc.name || parts[0]
                                const country = parts.length > 1 ? parts[parts.length - 1] : parts[0]
                                setClientGeoContext((prev: any) => ({ ...prev, city, country, countryCode: loc.countryCode || prev.countryCode, lat: loc.coordinate!.lat, lon: loc.coordinate!.lon }))
                                GisClient.snapToDrivableRoad(loc.coordinate.lat, loc.coordinate.lon, clientGeoContext).then((snapped) => {
                                  if (snapped.distanceMovedMeters >= 15) {
                                    const snappedLoc = { ...loc, coordinate: { lat: snapped.lat, lon: snapped.lon } }
                                    setPickupLoc(snappedLoc)
                                    onPickupChange?.(snappedLoc)
                                  }
                                }).catch(() => {})
                              }
                            }}
                          />
                        </div>
                      </div>

                      {/* Pickup Waiting Duration Stepper */}
                      <div data-tour-field="pickup-wait-field" style={{ display: 'flex', alignItems: 'center', flexShrink: 0, padding: '2px', borderRadius: '10px' }}>
                        <SmartWaitStepper
                          valueMin={pickupWaitMin}
                          minFloor={smartGroupWaitThresholds.minPickup}
                          maxCeil={720}
                          ariaLabel="Pickup waiting duration"
                          tooltipLabel="Pickup waiting duration"
                          onChange={(newMin) => {
                            const minP = smartGroupWaitThresholds.minPickup;
                            const validNewMin = Math.min(720, Math.max(minP, newMin));
                            setIsPickupWaitCustom(validNewMin !== smartGroupWaitThresholds.defaultPickup);
                            setPickupWaitMin(validNewMin);
                          }}
                        />
                      </div>
                    </div>

                    {/* Pickup Schedule Labels (Always visible once Start Time exists — matching Guest Console 1:1) */}
                    <div style={{ padding: '4px 14px 6px 40px' }}>
                      {(() => {
                        const activeDateStr = ((tripType === 'multi-day' || tripType === 'roundtrip') ? (multiDayStore[activeDayIdx]?.dateStr || startDate) : startDate) || today || '2026-12-16';
                        const activeTimeStr = ((tripType === 'multi-day' || tripType === 'roundtrip') ? (multiDayStore[activeDayIdx]?.startTime || startTime) : startTime) || '09:00';
                        const result = addSecondsToDatetime(activeDateStr, activeTimeStr, pickupWaitMin * 60);
                        let daySuffix = '';
                        if (result.date !== activeDateStr) {
                          const origDate = new Date(`${activeDateStr}T00:00:00`);
                          const newDate = new Date(`${result.date}T00:00:00`);
                          const diffDays = Math.round((newDate.getTime() - origDate.getTime()) / (1000 * 3600 * 24));
                          if (diffDays === 1) daySuffix = ' (Next day)';
                          else if (diffDays > 1) daySuffix = ` (+${diffDays} days)`;
                        }
                        return (
                          <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '6px', overflowX: 'auto', scrollbarWidth: 'none' }}>
                            <span style={{ fontSize: '10px', color: '#16a34a', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                              Arrive {formatTimeStr(activeTimeStr)}
                            </span>
                            <span
                              title="Pickup waiting duration"
                              style={{ fontSize: '10px', color: '#6d28d9', fontWeight: 700, background: '#f5f3ff', border: '1px solid #ddd6fe', padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap', flexShrink: 0, lineHeight: 1.25, cursor: 'help' }}
                            >
                              ⏱ {formatHumanWaitLabel(pickupWaitMin)} {tripType === 'shuttle' ? 'Start Turnaround' : `Boarding (${smartGroupWaitThresholds.pax} Pax)`}
                            </span>
                            <span style={{ fontSize: '10px', color: '#7c3aed', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                              Depart {formatTimeStr(result.time)}{daySuffix}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <React.Fragment>
                      {/* ── INTERMEDIATE STOPS ── */}
                      {stops.map((stop, idx) => {
                        const legInfo = getLegEtaInfo(idx);
                        return (
                          <div key={stop.id} style={{ animation: 'slideDown 0.2s ease', pointerEvents: isLocationLocked ? 'none' : 'auto' }}>
                            <div className="loc-row-sep" />
                            <div className="loc-row" style={{ minHeight: '44px', padding: '6px 14px 2px', gap: '10px' }}>
                              <div className="loc-dot-stop" style={{ width: '16px', height: '16px', borderRadius: '5px', background: '#7c3aed' }}>
                                <span style={{ fontSize: '9px', color: 'white', fontWeight: 900 }}>{idx + 1}</span>
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <LocationSearchInput
                                  placeholder={`Stop ${idx + 1} address, landmark or hotel...`}
                                  value={stop.address}
                                  disabled={isLocationLocked}
                                  bias={{ lat: clientGeoContext.lat, lon: clientGeoContext.lon, countryCode: clientGeoContext.countryCode, city: clientGeoContext.city }}
                                  onSelect={(loc) => {
                                    updateStop(stop.id, { address: loc.address, loc });
                                    saveRecentLocation(loc);
                                    if (loc.coordinate) {
                                      GisClient.snapToDrivableRoad(loc.coordinate.lat, loc.coordinate.lon, clientGeoContext).then((snapped) => {
                                        if (snapped.distanceMovedMeters >= 15) {
                                          updateStop(stop.id, { address: loc.address, loc: { ...loc, coordinate: { lat: snapped.lat, lon: snapped.lon } } });
                                        }
                                      }).catch(() => {});
                                    }
                                  }}
                                />
                              </div>
                              {/* Stop Waiting Duration Stepper */}
                              <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                                <SmartWaitStepper
                                  valueMin={stop.stopDurationMin}
                                  minFloor={smartGroupWaitThresholds.minStop}
                                  maxCeil={720}
                                  ariaLabel="Stop waiting duration"
                                  tooltipLabel="Stop waiting duration"
                                  onChange={(newMin) => {
                                    const minS = smartGroupWaitThresholds.minStop;
                                    const validNewMin = Math.min(720, Math.max(minS, newMin));
                                    const nextStops = stops.map(s =>
                                      s.id === stop.id ? { ...s, stopDurationMin: validNewMin, waitConfirmed: true, isManualWait: true } : s
                                    );
                                    setStops(nextStops);
                                    if (!syncEndTime && startTime && endTime && (tripType === 'roundtrip' || tripType === 'multi-day')) {
                                      const [sH, sM] = startTime.split(':').map(Number);
                                      const [eH, eM] = endTime.split(':').map(Number);
                                      let selW = ((eH || 0) * 60 + (eM || 0)) - ((sH || 0) * 60 + (sM || 0));
                                      if (selW < 0) selW += 1440;
                                      distributeSelectedWindowAcrossStops(selW, {
                                        nextStops,
                                        announceSource: `Stop #${idx + 1} set to ${formatHumanWaitLabel(validNewMin)}`,
                                      });
                                    }
                                  }}
                                />
                              </div>

                              <button type="button" onClick={() => removeStop(stop.id)} title="Remove stop" style={{ width: '24px', height: '24px', borderRadius: '50%', border: '1.5px solid #fecaca', background: '#fff5f5', cursor: 'pointer', color: '#ef4444', fontSize: '14px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                            </div>

                            {/* Stop leg info + Explicit Waiting Duration Indicator */}
                            <div style={{ padding: '3px 14px 8px 40px', animation: 'slideDown 0.2s ease' }}>
                              <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '6px', overflowX: 'auto', scrollbarWidth: 'none' }}>
                                {stop.loc && legInfo?.eta ? (
                                  <span style={{ fontSize: '10px', color: '#16a34a', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                    Arrive {formatEtaStr(legInfo.eta)}
                                  </span>
                                ) : (
                                  <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                    Stop #{idx + 1}
                                  </span>
                                )}
                                <span
                                  title="Stop waiting duration"
                                  style={{ fontSize: '10px', color: '#6d28d9', fontWeight: 800, background: '#f5f3ff', border: '1px solid #ddd6fe', padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap', flexShrink: 0, lineHeight: 1.25, cursor: 'help' }}
                                >
                                  ⏱ Stop Wait: {formatHumanWaitLabel(stop.stopDurationMin)}{stop.isManualWait || tripType === 'one-way' || tripType === 'shuttle' ? '' : ' · Auto-split'}
                                </span>
                                {stop.loc && legInfo?.departEta && (
                                  <span style={{ fontSize: '10px', color: '#7c3aed', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                    Depart {formatEtaStr(legInfo.departEta)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* ── ADD STOP BUTTON ── */}
                      <div className="loc-row-sep" />
                      {(() => {
                        const canAddStop = !isLocationLocked && (pickupLoc !== null || pickupValue.trim().length >= 3) && (stops.length === 0 || stops[stops.length - 1].loc !== null || stops[stops.length - 1].address.trim().length >= 3);
                        return (
                          <div data-tour-field="add-stop-field" className="loc-row" style={{ minHeight: '38px', alignItems: 'center', background: '#fafafa', padding: '6px 14px', gap: '10px', opacity: 1, transition: 'background 0.2s' }}>
                            <div style={{ width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <button type="button" disabled={!canAddStop} onClick={() => addStop()} style={{ width: '20px', height: '20px', borderRadius: '50%', border: '1.5px dashed #7c3aed', background: '#f5f3ff', color: '#6d28d9', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canAddStop ? 'pointer' : 'default', flexShrink: 0, padding: 0 }}
                                onMouseEnter={e => { if (canAddStop) (e.currentTarget as HTMLElement).style.background = '#ede9fe'; }}
                                onMouseLeave={e => { if (canAddStop) (e.currentTarget as HTMLElement).style.background = '#f5f3ff'; }}>
                                <Plus size={12} strokeWidth={3} />
                              </button>
                            </div>
                            <div className="loc-input-wrapper" style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
                              <span onClick={() => canAddStop && addStop()} style={{ color: '#6d28d9', fontSize: '12.5px', fontWeight: 700, cursor: canAddStop ? 'pointer' : 'default', padding: '2px 0' }}>
                                Add Destination Stop
                              </span>
                            </div>
                          </div>
                        );
                      })()}

                    </React.Fragment>
                  {/* ── DROPOFF ROW ── */}
                  <div className="loc-row-sep" />
                  <div style={{ padding: '6px 0 6px', pointerEvents: isLocationLocked ? 'none' : 'auto' }}>
                    <div className="loc-row" style={{ minHeight: '44px', padding: '0 14px', gap: '10px', alignItems: 'center' }}>
                      <div
                        data-tour-field="dropoff-input-field"
                        style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0, padding: '4px 6px 4px 2px', borderRadius: '10px' }}
                      >
                        <div title="Destination / Finish" style={{ width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="#2563eb"><path d="M4 2v20h2V14h13l-2.5-4.5L19 4H6V2H4z" /></svg>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <LocationSearchInput
                            key={`dropoff-${activeDayIdx}`}
                            hasError={(missingFields.includes('dropoff') || missingFields.includes('same-location')) && !isLocationLocked}
                            disabled={isLocationLocked}
                            placeholder="Final Destination"
                            value={dropoffValue}
                            showLocateMe={tripType !== 'one-way'}
                            onLocateMe={() => {
                              if (pickupLoc) {
                                setDropoffValue(pickupLoc.address)
                                setDropoffLoc(pickupLoc)
                                onDropoffChange?.(pickupLoc)
                              } else {
                                detectLocation(true)
                              }
                            }}
                            bias={{ lat: clientGeoContext.lat, lon: clientGeoContext.lon, countryCode: clientGeoContext.countryCode, city: clientGeoContext.city }}
                            onSelect={(loc) => {
                              setDropoffValue(loc.address);
                              setDropoffLoc(loc);
                              saveRecentLocation(loc);
                              if (onDropoffChange) onDropoffChange(loc);
                              if (loc.coordinate) {
                                GisClient.snapToDrivableRoad(loc.coordinate.lat, loc.coordinate.lon, clientGeoContext).then((snapped) => {
                                  if (snapped.distanceMovedMeters >= 15) {
                                    const snappedLoc = { ...loc, coordinate: { lat: snapped.lat, lon: snapped.lon } };
                                    setDropoffLoc(snappedLoc);
                                    onDropoffChange?.(snappedLoc);
                                  }
                                }).catch(() => {});
                              }
                            }}
                          />
                          {missingFields.includes('same-location') && (
                            <div style={{ color: '#ef4444', fontSize: '11px', fontWeight: 600, marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <span>⚠️</span> Start and Final Destination cannot be the same.
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Final Drop Off Waiting Duration Stepper (Visible on ALL trip modes for 100% parity with Guest Console) */}
                      <div data-tour-field="dropoff-wait-field" style={{ display: 'flex', alignItems: 'center', flexShrink: 0, padding: '2px', borderRadius: '10px' }}>
                        <SmartWaitStepper
                          valueMin={dropoffWaitMin}
                          minFloor={smartGroupWaitThresholds.minDropoff}
                          maxCeil={720}
                          ariaLabel="Final Drop Off Waiting duration"
                          tooltipLabel="Final Drop Off Waiting duration"
                          onChange={(newMin) => {
                            const minD = smartGroupWaitThresholds.minDropoff;
                            const validNewMin = Math.min(720, Math.max(minD, newMin));
                            setIsDropoffWaitCustom(true);
                            setDropoffWaitMin(validNewMin);
                            if (!syncEndTime && startTime && endTime && (tripType === 'roundtrip' || tripType === 'multi-day')) {
                              const [sH, sM] = startTime.split(':').map(Number);
                              const [eH, eM] = endTime.split(':').map(Number);
                              let selW = ((eH || 0) * 60 + (eM || 0)) - ((sH || 0) * 60 + (sM || 0));
                              if (selW < 0) selW += 1440;
                              distributeSelectedWindowAcrossStops(selW, {
                                nextDropoffWait: validNewMin,
                                nextDropoffManual: true,
                                announceSource: `Destination wait set to ${formatHumanWaitLabel(validNewMin)}`,
                              });
                            }
                          }}
                        />
                      </div>
                    </div>

                    {/* Dropoff Schedule Labels (Always shows Offload chip + Arrive/Finish once route is calculated) */}
                    <div style={{ padding: '4px 14px 4px 40px' }}>
                      {(() => {
                        const legInfo = dropoffLoc ? getLegEtaInfo(stops.length) : null;
                        return (
                          <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '6px', overflowX: 'auto', scrollbarWidth: 'none' }}>
                            {legInfo?.eta && (
                              <span style={{ fontSize: '10px', color: '#16a34a', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                Arrive {formatEtaStr(legInfo.eta)}
                              </span>
                            )}
                            <span
                              title="Final Drop Off Waiting duration"
                              style={{ fontSize: '10px', color: '#6d28d9', fontWeight: 700, background: '#f5f3ff', border: '1px solid #ddd6fe', padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap', flexShrink: 0, lineHeight: 1.25, cursor: 'help' }}
                            >
                              ⏱ {formatHumanWaitLabel(dropoffWaitMin)} {tripType === 'shuttle' ? 'End Turnaround' : `Offload (${smartGroupWaitThresholds.pax} Pax)`}
                            </span>
                            {(legInfo?.departEta || (tripType !== 'one-way' && dropoffLoc && endTime)) && (
                              <span style={{ fontSize: '10px', color: '#7c3aed', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                Finish {tripType !== 'one-way' && endTime ? formatEtaStr({ date: endDate || startDate, time: endTime }) : formatEtaStr(legInfo?.departEta || legInfo?.eta || null)}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Unified Bottom Route Stats Pill (Matches Guest Console 1:1) */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 14px 10px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 10px', borderRadius: '999px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '10.5px', fontWeight: 700, color: '#64748b' }}>
                      <Navigation style={{ width: '11px', height: '11px', color: '#64748b' }} />
                      <span>{routeDistance !== null && pickupLoc && dropoffLoc ? formatDistance(routeDistance, clientGeoContext.distanceUnit) : `0.0 ${clientGeoContext.distanceUnit || 'km'}`}</span>
                      <span style={{ color: '#cbd5e1' }}>•</span>
                      <Clock style={{ width: '11px', height: '11px', color: '#64748b' }} />
                      <span>{routeDuration !== null && pickupLoc && dropoffLoc ? `${formatDuration(routeDuration)} total` : '0 min total'}</span>
                    </div>
                  </div>

                  {/* ── DROPOFF ENDS HERE ── */}

                </div>
                    </>
              );
            })()}

                {/* ── Pin drag indicators ── */}
                {pickupPinMoved && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 4px', marginTop: '6px', animation: 'fadeIn 0.2s ease' }}>
                    <span style={{ fontSize: '11px', color: '#f97316', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span>📍</span> Pickup pin adjusted
                    </span>
                    <button onClick={() => { onReinstatePickup?.(); setPickupValue(''); setPickupLoc(null); }} style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>↩ Reinstate</button>
                  </div>
                )}
                {dropoffPinMoved && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 4px', marginTop: '4px', animation: 'fadeIn 0.2s ease' }}>
                    <span style={{ fontSize: '11px', color: '#2563eb', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span>📍</span> Dropoff pin adjusted
                    </span>
                    <button onClick={() => { onReinstateDropoff?.(); setDropoffValue(''); setDropoffLoc(null); }} style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>↩ Reinstate</button>
                  </div>
                )}
              </div>






              {/* ── Smart Schedule Block (only Scheduled mode; hidden on desktop in Shuttle since unified Map HUD replaces it) ── */}
              {serviceMode === "scheduled" && tripType && tripType !== 'one-way' && (
                <div className={tripType === 'shuttle' ? 'md:hidden' : undefined} style={{ background: '#f8fafc', borderRadius: '16px', padding: '16px', marginBottom: '22px', border: '1.5px solid #e2e8f0' }}>

                  {/* ── Header ── */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                    <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8', margin: 0 }}>Active Day Timeline</p>
                    {(pickupLoc && dropoffLoc) || multiDayStore.length > 1 ? (
                      <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: '#0f172a', color: 'white', animation: 'fadeIn 0.3s ease' }}>
                        {tripType === 'roundtrip' ? '⇄ Smart Roundtrip' : tripType === 'multi-day' ? '🗺️ Multi-Day Tour' : '↺ Shuttle Service'}
                      </span>
                    ) : (
                      <span style={{ fontSize: '10px', fontWeight: 600, padding: '2px 8px', borderRadius: '6px', background: '#f1f5f9', color: '#64748b', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{ display: 'inline-block', width: '5px', height: '5px', borderRadius: '50%', background: '#94a3b8', animation: 'pulse 1.5s infinite' }} />
                        Detecting routing...
                      </span>
                    )}
                  </div>
                  {/* Step 1 completion note */}
                  {(!startDate || !startTime) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', background: '#f8fafc', border: '1px dashed #cbd5e1', marginBottom: '10px', animation: 'fadeIn 0.2s ease' }}>
                      <span style={{ fontSize: '13px' }}>💡</span>
                      <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>
                        {!startDate ? "Select a start date to unlock time scheduling" : "Select a start time to unlock route planning"}
                      </span>
                    </div>
                  )}
                  {/* ── Step 2 onwards: only show when start date+time are filled ── */}
                  {startDate && startTime && (
                    <>

                      {/* ── ROUNDTRIP: ATA bar + editable return date/time ── */}
                      {tripType === 'roundtrip' && roundTripMode !== 'transfer' && (
                        <div style={{ animation: 'fadeIn 0.2s ease', display: 'none' }}>


                          {/* Return fields summary / editor */}
                          {!(dropoffLoc || stops.some(s => !!s.loc)) ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '9px 12px', borderRadius: '10px', border: '1.5px dashed #e2e8f0', background: '#f8fafc' }}>
                              <span style={{ fontSize: '13px' }}>📍</span>
                              <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>Enter dropoff location — return date/time will be calculated automatically</span>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px', background: 'white', borderRadius: '12px', border: '1.5px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.02)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                <div style={{ width: '28px', height: '28px', borderRadius: '8px', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <Clock style={{ width: '14px', height: '14px', color: '#2563eb' }} />
                                </div>
                                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Completion Date &amp; Time</h4>
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                {(() => {
                                  let returnTripSec = 0;
                                  if (tripType === 'roundtrip') {
                                    const returnDuration = (roundTripMode === 'continuous' && routeLegs?.length)
                                      ? routeLegs[routeLegs.length - 1].duration
                                      : routeDuration;
                                    returnTripSec = Math.ceil(returnDuration * 1.15);
                                  }

                                  let minReturn;
                                  if (tripType === 'roundtrip' && ataDate && ataTime) {
                                    if (stops && stops.length > 0) {
                                      const lastStop = stops[stops.length - 1];
                                      const lastStopWaitMin = lastStop.stopDurationMin || 0;
                                      minReturn = addSecondsToDatetime(ataDate, ataTime, -lastStopWaitMin * 60 + dropoffWaitMin * 60 + returnTripSec);
                                    } else {
                                      minReturn = addSecondsToDatetime(ataDate, ataTime, returnTripSec);
                                    }
                                  } else {
                                    minReturn = { date: ataDate || startDate || today, time: ataTime || '00:00' };
                                  }

                                  return (
                                    <>
                                      <Popover>
                                        <PopoverTrigger style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '10px', background: '#f8fafc', border: missingFields.includes('return date') ? '1.5px solid #ef4444' : '1px solid #e2e8f0', cursor: 'pointer', outline: 'none', width: '100%', textAlign: 'left', transition: 'all 0.2s ease' }}>
                                          <CalendarDays style={{ width: '16px', height: '16px', color: '#64748b', flexShrink: 0 }} />
                                          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                                            <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.02em' }}>Date</span>
                                            <span style={{ fontSize: '13px', color: '#0f172a', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{formatDateStr(endDate || minReturn.date, today)}</span>
                                          </div>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[var(--anchor-width)] p-0" align="start" style={{ zIndex: 99999 }}>
                                          <Calendar
                                            mode="single"
                                            selected={endDate ? parseISO(endDate) : undefined}
                                            onSelect={(date) => {
                                              if (!date) return;
                                              handleEndChange(format(date, 'yyyy-MM-dd'), endTime);
                                            }}
                                            disabled={(date) => {
                                              const minDateObj = parseISO(minReturn.date);
                                              minDateObj.setHours(0, 0, 0, 0);
                                              return date < minDateObj;
                                            }}
                                          />
                                        </PopoverContent>
                                      </Popover>

                                      <TimePickerSelect value={endTime}
                                        prefix="End"
                                        onChange={(val) => handleEndChange(endDate, val)}
                                        minTime={endDate === minReturn.date ? minReturn.time : undefined}
                                        style={{ width: '100%', height: '100%', minHeight: '44px', padding: '0 12px', borderRadius: '10px', border: missingFields.includes('return time') ? '1.5px solid #ef4444' : `1px solid ${ataAutoFixed ? '#f97316' : '#e2e8f0'}`, fontSize: '13px', fontWeight: 700, background: '#f8fafc', boxSizing: 'border-box', color: '#0f172a', cursor: 'pointer' }}
                                      />
                                    </>
                                  );
                                })()}
                              </div>

                              {ataAutoFixed && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '10px', background: '#fff7ed', border: '1px solid #fed7aa', animation: 'fadeIn 0.2s ease' }}>
                                  <AlertTriangle style={{ width: '12px', height: '12px', color: '#ea580c', flexShrink: 0 }} />
                                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#9a3412' }}>Return time auto-adjusted based on driving duration and wait time</span>
                                </div>
                              )}

                              {(() => {
                                if (!endDate || !endTime || !routeDuration) return null;
                                const finalArrival = { date: endDate, time: endTime };
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '10px', background: '#f0fdf4', border: '1px solid #bbf7d0', animation: 'fadeIn 0.2s ease', width: '100%', marginTop: '4px' }}>
                                    <CheckCircle2 style={{ width: '16px', height: '16px', color: '#16a34a', flexShrink: 0 }} />
                                    <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                                      <span style={{ fontSize: '10px', color: '#15803d', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.02em' }}>Trip Completion</span>
                                      <span style={{ fontSize: '13px', color: '#14532d', fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {formatDateStr(finalArrival.date, today)} at {formatTimeStr(finalArrival.time)}
                                        {getDayDifferenceStr(multiDayStore[activeDayIdx]?.dateStr || startDate, finalArrival.date) && (
                                          <span style={{ fontSize: '11px', color: '#16a34a', marginLeft: '6px' }}>{getDayDifferenceStr(multiDayStore[activeDayIdx]?.dateStr || startDate, finalArrival.date)}</span>
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      )}

                      {/* ── SHUTTLE: explicit finish time + frequency calculation ── */}
                      {tripType === 'shuttle' && (
                        <div style={{ animation: 'fadeIn 0.2s ease' }}>


                          {/* Total route time — only visible after at least pickup + dropoff entered */}
                          {!pickupLoc || !dropoffLoc ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '9px 12px', borderRadius: '10px', border: '1.5px dashed #e2e8f0', background: '#f8fafc' }}>
                              <span style={{ fontSize: '13px' }}>📍</span>
                              <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>Add pickup &amp; dropoff locations — shuttle timing will unlock</span>
                            </div>
                          ) : (
                            <div>
                              {/* Display shuttle wait frequency and fleet dispatch timeline */}
                              {shuttleTotalSec && shuttleVehicles ? (() => {
                                const actDate = multiDayStore[activeDayIdx]?.dateStr || startDate;
                                let simDurMins = 0;
                                let oneWayMins = Math.ceil(shuttleTotalSec / 60);
                                let returnMins = shuttleReturnSec !== null ? Math.ceil(shuttleReturnSec / 60) : oneWayMins;
                                let roundTripMins = oneWayMins + returnMins;
                                let staggerMins = manualShuttleInterval || (shuttleStaggered && shuttleVehicles > 1 ? Math.ceil(roundTripMins / shuttleVehicles) : 0);

                                if (actDate && startTime && endDate && endTime) {
                                  const [y1, m1, d1] = actDate.split('-').map(Number);
                                  const [hr1, min1] = startTime.split(':').map(Number);
                                  const sDt = new Date(y1, m1 - 1, d1, hr1, min1);

                                  const [y2, m2, d2] = endDate.split('-').map(Number);
                                  const [hr2, min2] = endTime.split(':').map(Number);
                                  const eDt = new Date(y2, m2 - 1, d2, hr2, min2);
                                  const durSec = Math.max(0, (eDt.getTime() - sDt.getTime()) / 1000);
                                  simDurMins = Math.floor(durSec / 60);
                                }

                                let totalCompletedLegs = 0;
                                let maxLateReturnMins = 0;
                                let simulatedVehicleFinishMins = [];
                                let simulatedVehicleLegs = [];

                                // Simulate trips for each vehicle
                                for (let v = 0; v < shuttleVehicles; v++) {
                                  let vTime = v * staggerMins;
                                  let vLegs = 0;
                                  const endingId = shuttleVehicleEndings[v] || 'origin';

                                  let stopCumulativeMins = 0;
                                  if (endingId !== 'origin' && endingId !== 'destination') {
                                    const wp = shuttleWaypoints.find(w => w.id === endingId);
                                    if (wp) stopCumulativeMins = Math.ceil(wp.cumulativeSec / 60);
                                  }

                                  while (vTime < simDurMins) {
                                    if (returnMins === 0) {
                                      const isLateReturnAllowed = shuttleVehicleOvertimes[v] ?? true;
                                      if (vTime + oneWayMins <= simDurMins) {
                                        vTime += oneWayMins;
                                        vLegs++;
                                      } else {
                                        if (isLateReturnAllowed) {
                                          vTime += oneWayMins;
                                          vLegs++;
                                        }
                                        break;
                                      }
                                      continue;
                                    }
                                    const isReturnLeg = (vLegs % 2) === 1;
                                    const legDuration = isReturnLeg ? returnMins : oneWayMins;
                                    const isLateReturnAllowed = shuttleVehicleOvertimes[v] ?? true;

                                    if (!isLateReturnAllowed) {
                                      if (endingId === 'origin' && !isReturnLeg) {
                                        if (vTime + oneWayMins + returnMins > simDurMins) break;
                                      } else if (endingId === 'destination' && isReturnLeg) {
                                        if (vTime + returnMins + oneWayMins > simDurMins) break;
                                      } else if (endingId !== 'origin' && endingId !== 'destination') {
                                        if (!isReturnLeg) {
                                          if (vTime + oneWayMins + returnMins + stopCumulativeMins > simDurMins) {
                                            if (vTime + stopCumulativeMins <= simDurMins) {
                                              vTime += stopCumulativeMins;
                                            }
                                            break;
                                          }
                                        } else {
                                          if (vTime + returnMins + stopCumulativeMins > simDurMins) break;
                                        }
                                      }
                                    }

                                    if (endingId !== 'origin' && endingId !== 'destination' && !isReturnLeg && vTime + stopCumulativeMins > simDurMins) {
                                      if (isLateReturnAllowed) {
                                        vTime += stopCumulativeMins;
                                      }
                                      break;
                                    }

                                    if (vTime + legDuration <= simDurMins) {
                                      vTime += legDuration;
                                      vLegs++;
                                    } else {
                                      if (endingId === 'origin') {
                                        if (isReturnLeg) {
                                          vTime += legDuration;
                                          vLegs++;
                                        } else if (isLateReturnAllowed) {
                                          vTime += legDuration + returnMins;
                                          vLegs += 2;
                                        }
                                      } else if (endingId === 'destination') {
                                        if (!isReturnLeg) {
                                          vTime += legDuration;
                                          vLegs++;
                                        } else if (isLateReturnAllowed) {
                                          vTime += legDuration + oneWayMins;
                                          vLegs += 2;
                                        }
                                      } else {
                                        if (isReturnLeg && isLateReturnAllowed) {
                                          vTime += legDuration + stopCumulativeMins;
                                          vLegs += 1;
                                        }
                                      }
                                      break;
                                    }
                                  }
                                  maxLateReturnMins = Math.max(maxLateReturnMins, Math.max(0, vTime - simDurMins));
                                  simulatedVehicleFinishMins.push(vTime);
                                  simulatedVehicleLegs.push(vLegs || (simDurMins > 0 ? 1 : 0));
                                  totalCompletedLegs += vLegs;
                                }

                                let tripsPerBus = Math.floor(totalCompletedLegs / shuttleVehicles);
                                if (tripsPerBus === 0 && simDurMins > 0) tripsPerBus = 1;

                                return (
                                  <>
                                    <div style={{ marginBottom: '10px', transition: 'all 0.3s ease' }}>
                                      <div style={{ animation: 'fadeIn 0.2s ease' }}>
                                        {/* Shuttle Finish Time moved to top */}
                                        {maxLateReturnMins > 0 && (
                                          <div style={{ marginTop: '8px', padding: '8px 10px', background: '#fff7ed', borderRadius: '8px', border: '1px solid #ffedd5', animation: 'fadeIn 0.3s ease' }}>
                                            <p style={{ margin: 0, fontSize: '11px', color: '#9a3412', display: 'flex', alignItems: 'flex-start', gap: '6px', lineHeight: '1.4' }}>
                                              <AlertCircle style={{ width: '14px', height: '14px', marginTop: '1px', flexShrink: 0, color: '#f97316' }} />
                                              <span>
                                                <strong>Notice:</strong> One or more buses will run past the scheduled finish time to complete their trips. To reduce this, you can disable <strong>Late Return</strong> or adjust their ending locations.
                                              </span>
                                            </p>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '10px', animation: 'fadeIn 0.2s ease' }}>
                                      {/* ── CARD 1: Vehicle Dispatch ── */}
                                      <div style={{ padding: '12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', boxSizing: 'border-box', overflow: 'hidden' }}>
                                        <h4 style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a', margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                          <span>🚌</span> {shuttleVehicles > 1 ? 'Vehicles Dispatch' : 'Vehicle Dispatch'}
                                        </h4>

                                        {shuttleVehicles > 1 && (
                                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '10px', paddingBottom: '10px', borderBottom: '1px solid #e2e8f0' }}>
                                            <Tooltip>
                                              <TooltipTrigger>
                                                <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'help' }}>
                                                  Fleet Dispatch Mode
                                                  <Info className="w-3 h-3 text-slate-400" />
                                                </span>
                                              </TooltipTrigger>
                                              <TooltipContent>
                                                <p>Choose how vehicles should start their trips</p>
                                              </TooltipContent>
                                            </Tooltip>
                                            <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '6px', padding: '2px', maxWidth: '100%' }}>
                                              <Tooltip>
                                                <TooltipTrigger>
                                                  <button
                                                    onClick={() => setShuttleStaggered(true)}
                                                    style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 700, borderRadius: '4px', border: 'none', background: shuttleStaggered ? 'white' : 'transparent', color: shuttleStaggered ? '#7c3aed' : '#64748b', cursor: 'pointer', boxShadow: shuttleStaggered ? '0 1px 2px rgba(0,0,0,0.05)' : 'none', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                                    Interval Start
                                                    {shuttleStaggered && <Info className="w-3 h-3" />}
                                                  </button>
                                                </TooltipTrigger>
                                                <TooltipContent>
                                                  <p>Vehicles start one by one to reduce wait time for passengers</p>
                                                </TooltipContent>
                                              </Tooltip>
                                              <Tooltip>
                                                <TooltipTrigger>
                                                  <button
                                                    onClick={() => setShuttleStaggered(false)}
                                                    style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 700, borderRadius: '4px', border: 'none', background: !shuttleStaggered ? 'white' : 'transparent', color: !shuttleStaggered ? '#7c3aed' : '#64748b', cursor: 'pointer', boxShadow: !shuttleStaggered ? '0 1px 2px rgba(0,0,0,0.05)' : 'none', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                                    Start Together
                                                    {!shuttleStaggered && <Info className="w-3 h-3" />}
                                                  </button>
                                                </TooltipTrigger>
                                                <TooltipContent>
                                                  <p>All vehicles start at the exact same time</p>
                                                </TooltipContent>
                                              </Tooltip>
                                            </div>
                                          </div>
                                        )}

                                        {/* Manual Override Input */}
                                        {shuttleVehicles > 1 && (
                                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '10px 12px', background: 'white', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                            <div style={{ minWidth: 0 }}>
                                              <Tooltip>
                                                <TooltipTrigger>
                                                  <p style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '4px', cursor: 'help' }}>
                                                    Pickup Interval Settings
                                                    <Info className="w-3 h-3 text-slate-400" />
                                                  </p>
                                                </TooltipTrigger>
                                                <TooltipContent>
                                                  <p>How many minutes between each vehicle arriving at the pickup location</p>
                                                </TooltipContent>
                                              </Tooltip>
                                              <p style={{ fontSize: '10px', color: '#64748b', margin: '2px 0 0' }}>{manualShuttleInterval ? "Using your manual override" : "Using automated AI estimated ETA"}</p>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                              <SmartWaitStepper
                                                valueMin={manualShuttleInterval || (shuttleStaggered && shuttleVehicles > 1 ? Math.max(2, Math.ceil(roundTripMins / shuttleVehicles)) : roundTripMins)}
                                                minFloor={5}
                                                maxCeil={720}
                                                ariaLabel="Shuttle pickup interval"
                                                onChange={(nextMin) => setManualShuttleInterval(nextMin)}
                                              />
                                              {manualShuttleInterval && (
                                                <button
                                                  onClick={() => setManualShuttleInterval(null)}
                                                  style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '4px', fontSize: '9px', color: '#2563eb', fontWeight: 700, cursor: 'pointer', padding: '4px 6px', whiteSpace: 'nowrap' }}
                                                >
                                                  Reset to AI
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        )}

                                        <div style={{ marginTop: shuttleVehicles > 1 ? '10px' : '0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                          {Array.from({ length: shuttleVehicles }).map((_, i) => {
                                            const currentEndingId = shuttleVehicleEndings[i] || 'origin';
                                            const vFinishObj = addSecondsToDatetime(startDate || today, startTime, simulatedVehicleFinishMins[i] * 60);
                                            const vFinishTime = vFinishObj.time;
                                            const vFinishDayDiff = getDayDifferenceStr(startDate || today, vFinishObj.date);
                                            const hudVehicle = shuttleHudMemo?.vehicles[i];
                                            const vBaseLoops = hudVehicle?.baseLoops ?? 1;
                                            const vDisplayLoops = hudVehicle?.completedLoops ?? vBaseLoops;
                                            const vStartStr = hudVehicle?.startTimeFormatted ?? formatTimeStr(startTime);
                                            const vFinishStr = hudVehicle?.finishTimeFormatted ?? formatTimeStr(vFinishTime);
                                            const vDayDiffStr = hudVehicle?.finishDayDiff ?? vFinishDayDiff;
                                            const vActiveMins = hudVehicle?.activeDurationMins ?? 0;
                                            const vDistM = hudVehicle?.distanceM ?? 0;
                                            return (
                                              <div
                                                key={i}
                                                style={{
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                                  gap: '8px',
                                                  fontSize: '11px',
                                                  background: 'white',
                                                  padding: '9px 10px',
                                                  borderRadius: '8px',
                                                  border: '1px solid #ede9fe',
                                                  width: '100%',
                                                  boxSizing: 'border-box',
                                                  minWidth: 0,
                                                }}
                                              >
                                                {/* Row 1: Vehicle Badge + Start → Finish Timing + Per-Vehicle Loop +/- */}
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
                                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0 }}>
                                                    <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#ede9fe', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9.5px', fontWeight: 800, flexShrink: 0 }}>
                                                      {i + 1}
                                                    </span>
                                                    <span style={{ fontWeight: 700, color: '#4c1d95', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                                                      {shuttleVehicles > 1 ? `Vehicle ${i + 1}` : 'Vehicle'}
                                                    </span>
                                                    <span style={{ fontSize: '10px', fontWeight: 700, color: '#0f172a', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '1.5px 7px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                                                      {vStartStr} → {vFinishStr}{vDayDiffStr ? ` ${vDayDiffStr}` : ''}
                                                    </span>
                                                  </div>

                                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: '#f5f3ff', border: '1px solid #ddd6fe', padding: '2px 5px', borderRadius: '999px', flexShrink: 0 }}>
                                                    <button
                                                      type="button"
                                                      disabled={vBaseLoops <= 1}
                                                      onClick={() => vBaseLoops > 1 && shuttleHudMemo?.onStepVehicleLoops(i, -1)}
                                                      style={{ width: '18px', height: '18px', borderRadius: '50%', border: 'none', outline: 'none', background: vBaseLoops > 1 ? '#ffffff' : 'transparent', color: vBaseLoops > 1 ? '#5b21b6' : '#c4b5fd', fontSize: '12px', fontWeight: 900, cursor: vBaseLoops > 1 ? 'pointer' : 'not-allowed', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                                    >
                                                      −
                                                    </button>
                                                    <span style={{ fontSize: '10.5px', fontWeight: 900, color: '#5b21b6', minWidth: '46px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                                      {vDisplayLoops} {vDisplayLoops === 1 ? 'Loop' : 'Loops'}
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() => shuttleHudMemo?.onStepVehicleLoops(i, 1)}
                                                      style={{ width: '18px', height: '18px', borderRadius: '50%', border: 'none', outline: 'none', background: '#ffffff', color: '#5b21b6', fontSize: '12px', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                                    >
                                                      +
                                                    </button>
                                                  </div>
                                                </div>

                                                {/* Row 2: Ending Stop Selector + Vehicle Active Duration & Distance */}
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0, flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px dashed #f1f5f9' }}>
                                                  <select
                                                    value={currentEndingId}
                                                    aria-label={`Vehicle ${i + 1} ending location`}
                                                    onChange={(e) => setShuttleVehicleEndings(prev => ({ ...prev, [i]: e.target.value }))}
                                                    style={{
                                                      flex: '1 1 135px',
                                                      minWidth: 0,
                                                      fontSize: '10.5px',
                                                      fontWeight: 600,
                                                      padding: '4px 6px',
                                                      borderRadius: '5px',
                                                      border: '1px solid #cbd5e1',
                                                      background: '#f8fafc',
                                                      color: '#334155',
                                                      outline: 'none',
                                                      cursor: 'pointer',
                                                      textOverflow: 'ellipsis',
                                                    }}
                                                  >
                                                    <option value="origin">End at Origin Start</option>
                                                    {shuttleWaypoints.filter(wp => wp.id !== 'origin' && wp.id !== 'destination').map(wp => (
                                                      <option key={wp.id} value={wp.id}>End at {wp.name}</option>
                                                    ))}
                                                    <option value="destination">End at Destination</option>
                                                  </select>

                                                  <span style={{ fontSize: '10px', fontWeight: 800, color: '#6d28d9', background: '#faf5ff', border: '1px solid #ede9fe', padding: '2px 8px', borderRadius: '6px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                                    {formatSmartWaitDuration(vActiveMins)} · {formatDistance(vDistM, clientGeoContext.distanceUnit)}
                                                  </span>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>

                                      {/* ── CARD 2: Vehicle Activity ── */}
                                      <div style={{ padding: '12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                        <h4 style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a', margin: '0 0 12px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                          <span>⏱️</span> {shuttleVehicles > 1 ? 'Vehicles Activity' : 'Vehicle Activity'}
                                        </h4>

                                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                                          <Clock style={{ width: '16px', height: '16px', color: '#7c3aed', flexShrink: 0 }} />
                                          <div style={{ flex: 1 }}>
                                            {(() => {
                                              const oneWayMins = Math.ceil((shuttleTotalSec || 0) / 60);
                                              const returnMins = shuttleReturnSec !== null ? Math.ceil(shuttleReturnSec / 60) : oneWayMins;
                                              const roundTripMins = oneWayMins + returnMins;
                                              const staggerMins = manualShuttleInterval || (shuttleStaggered && shuttleVehicles > 1 ? Math.ceil(roundTripMins / shuttleVehicles) : roundTripMins);

                                              return (
                                                <>
                                                  <Tooltip>
                                                    <TooltipTrigger>
                                                      <p style={{ fontSize: '12px', margin: 0, fontWeight: 700, color: '#5b21b6', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'help' }}>
                                                        {shuttleVehicles > 1 ? (
                                                          <>
                                                            Pickup Frequency: ~<span style={{ fontWeight: 900 }}>{formatSmartWaitDuration(staggerMins)}</span> between each bus
                                                          </>
                                                        ) : (
                                                          <>
                                                            Full Loop Duration: ~<span style={{ fontWeight: 900 }}>{formatSmartWaitDuration(roundTripMins)}</span> (Start to End and back)
                                                          </>
                                                        )}
                                                        <Info className="w-3 h-3 text-violet-400" />
                                                      </p>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                      <p>{shuttleVehicles > 1 ? 'Expected waiting time between buses arriving at the pickup location' : 'Expected time for the vehicle to complete a full round trip'}</p>
                                                    </TooltipContent>
                                                  </Tooltip>
                                                  {shuttleVehicles > 1 && (
                                                    <p style={{ fontSize: '10px', margin: '2px 0 0', color: '#7c3aed' }}>
                                                      {shuttleStaggered
                                                        ? `(${formatSmartWaitDuration(roundTripMins)} for full loop ÷ ${shuttleVehicles} vehicles starting one by one)`
                                                        : `(${formatSmartWaitDuration(roundTripMins)} for full loop with ${shuttleVehicles} vehicles starting together)`
                                                      }
                                                    </p>
                                                  )}
                                                </>
                                              );
                                            })()}

                                            {/* Calculated Total Trips */}
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                                              {(() => {
                                                const isClosedCircuit = shuttleReturnSec === 0;
                                                const tripUnitLabel = (count: number) =>
                                                  isClosedCircuit
                                                    ? `${count} round-trip loop${count === 1 ? '' : 's'}`
                                                    : `${count} one-way trip${count === 1 ? '' : 's'}`;
                                                const legsMap = new Map<number, number[]>();
                                                simulatedVehicleLegs.forEach((legs, idx) => {
                                                  if (!legsMap.has(legs)) legsMap.set(legs, []);
                                                  legsMap.get(legs)!.push(idx + 1);
                                                });

                                                if (legsMap.size === 1) {
                                                  const legs = Array.from(legsMap.keys())[0];
                                                  return (
                                                    <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', background: '#f3e8ff', padding: '4px 8px', borderRadius: '4px', alignSelf: 'flex-start', maxWidth: '100%' }}>
                                                      <span style={{ fontSize: '10px', fontWeight: 700, color: '#5b21b6' }}>Total Estimated Trips:</span>
                                                      <span style={{ fontSize: '11px', fontWeight: 900, color: '#7c3aed' }}>{tripUnitLabel(legs)}{shuttleVehicles === 1 ? '' : ' per bus'}</span>
                                                    </div>
                                                  );
                                                }

                                                return Array.from(legsMap.entries()).map(([legs, vehicles]) => (
                                                  <div key={legs} style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', background: '#f3e8ff', padding: '4px 8px', borderRadius: '4px', alignSelf: 'flex-start', maxWidth: '100%' }}>
                                                    <span style={{ fontSize: '10px', fontWeight: 700, color: '#5b21b6' }}>
                                                      Vehicle{vehicles.length > 1 ? 's' : ''} {vehicles.join(', ')}:
                                                    </span>
                                                    <span style={{ fontSize: '11px', fontWeight: 900, color: '#7c3aed' }}>{tripUnitLabel(legs)}</span>
                                                  </div>
                                                ));
                                              })()}
                                            </div>
                                          </div>
                                        </div>
                                      </div>



                                    </div>
                                  </>
                                );
                              })() : (
                                <>
                                  <div style={{ marginBottom: '10px', transition: 'all 0.3s ease' }}>
                                    <div style={{ animation: 'fadeIn 0.2s ease' }}>
                                      {/* Shuttle Finish Time moved to top */}
                                    </div>
                                  </div>
                                  {shuttleLoading && (
                                    <div style={{ height: '40px', borderRadius: '10px', border: '1.5px solid #bfdbfe', background: '#eff6ff', display: 'flex', alignItems: 'center', padding: '0 12px', gap: '8px', marginTop: '10px' }}>
                                      <Clock style={{ width: '14px', height: '14px', color: '#2563eb' }} />
                                      <span style={{ fontSize: '12px', fontWeight: 600, color: '#2563eb' }}>Calculating all route legs…</span>
                                    </div>
                                  )}
                                </>
                              )}

                              {ataAutoFixed && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '10px', padding: '8px 12px', borderRadius: '10px', background: '#fff7ed', border: '1px solid #fed7aa' }}>
                                  <AlertTriangle style={{ width: '12px', height: '12px', color: '#ea580c', flexShrink: 0 }} />
                                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#9a3412' }}>Finish time auto-adjusted to ensure at least 1 full loop.</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}



              {/* ── Advanced Preferences Toggle ── */}
              {(pickupLoc && dropoffLoc) && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', animation: 'fadeIn 0.3s ease', marginBottom: '16px' }}>
                  <button
                    onClick={() => setShowAmenities(true)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px',
                      background: selectedAmenities.some(isChargeableAmenity) || adaRequired ? '#eff6ff' : '#f1f5f9',
                      padding: '8px 14px', borderRadius: '20px', cursor: 'pointer',
                      border: selectedAmenities.some(isChargeableAmenity) || adaRequired ? '1px solid #bfdbfe' : 'none',
                      color: selectedAmenities.some(isChargeableAmenity) || adaRequired ? '#1d4ed8' : '#475569',
                      fontSize: '12px', fontWeight: 700, transition: 'all 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = selectedAmenities.some(isChargeableAmenity) || adaRequired ? '#dbeafe' : '#e2e8f0'}
                    onMouseLeave={(e) => e.currentTarget.style.background = selectedAmenities.some(isChargeableAmenity) || adaRequired ? '#eff6ff' : '#f1f5f9'}
                  >
                    <Settings2 style={{ width: '14px', height: '14px' }} />
                    Advanced Preferences
                    {(selectedAmenities.length > 0 || adaRequired) && (
                      <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#1d4ed8', color: 'white', fontSize: '10.5px', fontWeight: 800 }}>
                        {selectedAmenities.length + (adaRequired ? 1 : 0)}
                      </span>
                    )}
                  </button>
                </div>
              )}

              {/* ── SlideOver for Advanced Preferences ── */}
              {showAmenities && mounted && createPortal(
                <div style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', justifyContent: 'flex-end' }}>
                  {/* Backdrop */}
                  <div
                    style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.6)', animation: 'fadeIn 0.3s ease' }}
                    onClick={() => setShowAmenities(false)}
                  />

                  {/* Side Panel */}
                  <div style={{ position: 'relative', width: '100%', maxWidth: '420px', background: 'white', height: '100%', display: 'flex', flexDirection: 'column', borderLeft: '1px solid #e2e8f0', animation: 'slideInRight 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)', willChange: 'transform' }}>
                    {/* Header */}
                    <div style={{ padding: '24px 24px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', background: '#f8fafc' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.3px' }}>Advanced Preferences</h3>
                        <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>Configure amenities and ADA accessibility.</p>
                      </div>
                      <button onClick={() => setShowAmenities(false)} style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'white', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#475569', transition: 'all 0.2s' }} onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9'; e.currentTarget.style.borderColor = '#94a3b8'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'white'; e.currentTarget.style.borderColor = '#cbd5e1'; }}>
                        <X style={{ width: '18px', height: '18px' }} />
                      </button>
                    </div>

                    {/* Body */}
                    <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>

                      {/* Wheelchair Accessible (ADA) */}
                      <div style={{ marginBottom: '32px' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}>
                          <div>
                            <p style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <Accessibility style={{ width: '16px', height: '16px', color: '#2563eb' }} />
                              Wheelchair Accessible (ADA)
                            </p>
                            <p style={{ fontSize: '13px', color: '#64748b', margin: 0, lineHeight: 1.5 }}>
                              ADA-accessible vehicles are <strong style={{ color: '#2563eb' }}>strictly guaranteed</strong> when requested. We exclusively match you with equipped vehicles.
                            </p>
                          </div>
                          <button onClick={() => setAdaRequired(!adaRequired)} style={{ width: '48px', height: '26px', borderRadius: '13px', background: adaRequired ? '#2563eb' : '#cbd5e1', position: 'relative', border: 'none', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0 }}>
                            <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'white', position: 'absolute', top: '2px', left: adaRequired ? '24px' : '2px', transition: 'left 0.2s', boxShadow: '0 2px 4px rgba(0,0,0,0.15)' }} />
                          </button>
                        </div>

                        {/* ADA Multi-Vehicle Selector */}
                        {adaRequired && ((tripType === 'shuttle' && shuttleVehicles > 1) || passengers > 4) && (
                          <div style={{ marginTop: '16px', padding: '16px', borderRadius: '12px', background: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'space-between', animation: 'fadeIn 0.2s ease' }}>
                            <div>
                              <p style={{ fontSize: '13px', fontWeight: 800, color: '#1e40af', margin: 0 }}>How many ADA vehicles?</p>
                              <p style={{ fontSize: '12px', color: '#3b82f6', margin: '2px 0 0', fontWeight: 600 }}>Specify the exact count required</p>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <button onClick={() => setAdaVehicleCount(Math.max(1, adaVehicleCount - 1))} style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'white', border: '1.5px solid #bfdbfe', color: '#1e40af', fontWeight: 800, cursor: 'pointer' }}>−</button>
                              <span style={{ fontSize: '16px', fontWeight: 900, color: '#1e40af', width: '28px', textAlign: 'center' }}>{adaVehicleCount}</span>
                              <button onClick={() => setAdaVehicleCount(adaVehicleCount + 1)} style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'white', border: '1.5px solid #bfdbfe', color: '#1e40af', fontWeight: 800, cursor: 'pointer' }}>+</button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div style={{ height: '1px', background: '#e2e8f0', margin: '0 0 24px' }} />

                      {/* Chargeable Extras */}
                      {(() => {
                        const prefCountry = (pickupLoc?.countryCode || clientGeoContext.countryCode || 'AE').toUpperCase();
                        const extraTariff = getMarketExtraTariff(accountPreferredCurrency || undefined, prefCountry);
                        return (
                      <div style={{ marginBottom: '24px' }}>
                        <h5 style={{ fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#94a3b8', margin: '0 0 12px' }}>Event &amp; Custom Options</h5>
                        <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 20px', lineHeight: 1.5 }}>
                          These premium services incur additional charges and are itemized separately in your booking summary.
                        </p>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
                          {/* Vehicle Branding */}
                          <button onClick={() => setSelectedAmenities(prev => prev.includes('Vehicle Branding (wrapping)') ? prev.filter(a => a !== 'Vehicle Branding (wrapping)') : [...prev, 'Vehicle Branding (wrapping)'])} style={{ padding: '12px 16px', borderRadius: '12px', background: selectedAmenities.includes('Vehicle Branding (wrapping)') ? '#0f172a' : '#f8fafc', color: selectedAmenities.includes('Vehicle Branding (wrapping)') ? 'white' : '#0f172a', fontSize: '14px', fontWeight: 700, border: selectedAmenities.includes('Vehicle Branding (wrapping)') ? '1.5px solid #0f172a' : '1.5px solid #cbd5e1', cursor: 'pointer', transition: 'all 0.15s', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span>Vehicle Branding (wrapping)</span>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: selectedAmenities.includes('Vehicle Branding (wrapping)') ? '#93c5fd' : '#2563eb' }}>
                                + {formatCurrencyAmount(extraTariff.currency, extraTariff.vehicleBrandingPerVehicle)} / vehicle
                              </span>
                            </div>
                            {selectedAmenities.includes('Vehicle Branding (wrapping)') && <span>✓</span>}
                          </button>

                          {/* On-board Coordinator */}
                          <button onClick={() => setSelectedAmenities(prev => prev.includes('On-board Coordinator') ? prev.filter(a => a !== 'On-board Coordinator') : [...prev, 'On-board Coordinator'])} style={{ padding: '12px 16px', borderRadius: '12px', background: selectedAmenities.includes('On-board Coordinator') ? '#0f172a' : '#f8fafc', color: selectedAmenities.includes('On-board Coordinator') ? 'white' : '#0f172a', fontSize: '14px', fontWeight: 700, border: selectedAmenities.includes('On-board Coordinator') ? '1.5px solid #0f172a' : '1.5px solid #cbd5e1', cursor: 'pointer', transition: 'all 0.15s', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                              <span>On-board Coordinator</span>
                              {selectedAmenities.includes('On-board Coordinator') && <span>✓</span>}
                            </div>
                            <span style={{ fontSize: '11px', fontWeight: 600, color: selectedAmenities.includes('On-board Coordinator') ? '#93c5fd' : '#2563eb' }}>
                              + {formatCurrencyAmount(extraTariff.currency, extraTariff.onboardCoordinatorPerVehicleDay)} / vehicle (One for each vehicle)
                            </span>
                          </button>

                          {/* Outside Coordinator */}
                          {(() => {
                            const amName = 'Outside Coordinator';
                            const currentVal = selectedAmenities.find(a => a.startsWith(amName));
                            const isSelected = !!currentVal;
                            const count = currentVal ? parseInt(currentVal.split(' x')[1] || '1', 10) : 1;

                            return (
                              <div style={{ border: isSelected ? '1.5px solid #0f172a' : '1.5px solid #cbd5e1', borderRadius: '12px', padding: '12px 16px', background: '#f8fafc', transition: 'all 0.15s' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => {
                                  if (isSelected) setSelectedAmenities(prev => prev.filter(a => !a.startsWith(amName)));
                                  else setSelectedAmenities(prev => [...prev, `${amName} x1`]);
                                }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>Outside Coordinator</span>
                                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
                                      + {formatCurrencyAmount(extraTariff.currency, extraTariff.outsideCoordinatorPerDay * (isSelected ? count : 1))}
                                      {isSelected && count > 1 ? ` (${count} × ${formatCurrencyAmount(extraTariff.currency, extraTariff.outsideCoordinatorPerDay)})` : ' / coordinator'}
                                    </span>
                                  </div>
                                  <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: isSelected ? '5px solid #0f172a' : '2px solid #cbd5e1', transition: 'all 0.15s' }} />
                                </div>
                                {isSelected && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #e2e8f0', animation: 'fadeIn 0.2s ease' }}>
                                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>How many coordinators?</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <button onClick={() => setSelectedAmenities(prev => [...prev.filter(a => !a.startsWith(amName)), `${amName} x${Math.max(1, count - 1)}`])} style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'white', border: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyItems: 'center', justifyContent: 'center' }}>−</button>
                                      <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a', width: '24px', textAlign: 'center' }}>{count}</span>
                                      <button onClick={() => setSelectedAmenities(prev => [...prev.filter(a => !a.startsWith(amName)), `${amName} x${count + 1}`])} style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'white', border: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyItems: 'center', justifyContent: 'center' }}>+</button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )
                          })()}

                          {/* Meet & Greet Service */}
                          {(() => {
                            const amName = 'Meet & Greet Service';
                            const currentVal = selectedAmenities.find(a => a.startsWith(amName));
                            const isSelected = !!currentVal;
                            const count = currentVal ? parseInt(currentVal.split(' x')[1] || '1', 10) : 1;

                            return (
                              <div style={{ border: isSelected ? '1.5px solid #0f172a' : '1.5px solid #cbd5e1', borderRadius: '12px', padding: '12px 16px', background: '#f8fafc', transition: 'all 0.15s' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => {
                                  if (isSelected) setSelectedAmenities(prev => prev.filter(a => !a.startsWith(amName)));
                                  else setSelectedAmenities(prev => [...prev, `${amName} x1`]);
                                }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>Meet &amp; Greet Service</span>
                                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>
                                      + {formatCurrencyAmount(extraTariff.currency, extraTariff.meetAndGreetPerGreeter * (isSelected ? count : 1))}
                                      {isSelected && count > 1 ? ` (${count} × ${formatCurrencyAmount(extraTariff.currency, extraTariff.meetAndGreetPerGreeter)})` : ' / greeter'}
                                    </span>
                                  </div>
                                  <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: isSelected ? '5px solid #0f172a' : '2px solid #cbd5e1', transition: 'all 0.15s' }} />
                                </div>
                                {isSelected && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #e2e8f0', animation: 'fadeIn 0.2s ease' }}>
                                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>How many greeters?</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <button onClick={() => setSelectedAmenities(prev => [...prev.filter(a => !a.startsWith(amName)), `${amName} x${Math.max(1, count - 1)}`])} style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'white', border: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyItems: 'center', justifyContent: 'center' }}>−</button>
                                      <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a', width: '24px', textAlign: 'center' }}>{count}</span>
                                      <button onClick={() => setSelectedAmenities(prev => [...prev.filter(a => !a.startsWith(amName)), `${amName} x${count + 1}`])} style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'white', border: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyItems: 'center', justifyContent: 'center' }}>+</button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )
                          })()}
                        </div>
                      </div>
                        );
                      })()}

                      <div style={{ height: '1px', background: '#e2e8f0', margin: '0 0 24px' }} />

                      {/* Amenities & Extras */}
                      <div>
                        <h5 style={{ fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#94a3b8', margin: '0 0 12px' }}>Amenities &amp; Features</h5>
                        <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 20px', lineHeight: 1.5, padding: '12px 14px', background: '#f1f5f9', borderRadius: '10px', borderLeft: '4px solid #3b82f6' }}>
                          We guarantee the reserved vehicle and passenger capacity. The only specific requirement guaranteed at reservation is ADA accessibility (where applicable). Other onboard amenities are optional, not guaranteed, and subject to operating company fleet availability.
                        </p>

                        <div style={{ marginBottom: '24px' }}>
                          <p style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a', margin: '0 0 12px' }}>Standard Amenities</p>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                            {['A/C', 'Heat', 'Restroom', 'WiFi', 'PA System', 'DVD', 'CD Player', 'Power Outlet', 'Satellite TV'].map(am => {
                              const isSelected = selectedAmenities.includes(am)
                              return (
                                <button key={am} onClick={() => setSelectedAmenities(prev => isSelected ? prev.filter(a => a !== am) : [...prev, am])} style={{ padding: '8px 14px', borderRadius: '20px', background: isSelected ? '#0f172a' : 'white', color: isSelected ? 'white' : '#475569', fontSize: '13px', fontWeight: 700, border: isSelected ? '1.5px solid #0f172a' : '1.5px solid #cbd5e1', cursor: 'pointer', transition: 'all 0.15s' }}>
                                  {isSelected && '✓ '} {am}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        <div>
                          <p style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a', margin: '0 0 12px' }}>Special Extras</p>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                            {['Child Seat', 'Booster Seat'].map(am => {
                              const isSelected = selectedAmenities.includes(am)
                              return (
                                <button key={am} onClick={() => setSelectedAmenities(prev => isSelected ? prev.filter(a => a !== am) : [...prev, am])} style={{ padding: '8px 14px', borderRadius: '20px', background: isSelected ? '#0f172a' : 'white', color: isSelected ? 'white' : '#475569', fontSize: '13px', fontWeight: 700, border: isSelected ? '1.5px solid #0f172a' : '1.5px solid #cbd5e1', cursor: 'pointer', transition: 'all 0.15s' }}>
                                  {isSelected && '✓ '} {am}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </div>

                    </div>

                    {/* Footer */}
                    <div style={{ padding: '24px', borderTop: '1px solid #e2e8f0', background: 'white' }}>
                      <button onClick={() => setShowAmenities(false)} style={{ width: '100%', height: '54px', borderRadius: '14px', background: '#0f172a', color: 'white', fontSize: '15px', fontWeight: 800, border: 'none', cursor: 'pointer', transition: 'opacity 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.opacity = '0.9'} onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}>
                        Apply Preferences
                      </button>
                    </div>
                  </div>
                </div>,
                document.body
              )}
                </div>
              )}
            </>
          )}

          {/* ── Sticky CTA ── */}
          {activeStep !== "quotation" && (
            <div data-tour="quote-search-cta" style={{
              position: 'sticky',
              bottom: 0,
              background: 'rgba(255, 255, 255, 0.98)',
              paddingTop: '16px',
              paddingBottom: '24px',
              marginTop: 'auto',
              zIndex: 50,
              borderTop: '1px solid rgba(226, 232, 240, 0.8)',
              display: 'flex',
              gap: '10px'
            }}>
              <button
                data-tour-field="reset-itinerary-btn"
                onClick={() => setShowCancelDialog(true)}
                style={{
                  width: '64px', height: '54px', borderRadius: '14px',
                  background: '#f8fafc', color: '#475569',
                  border: '1.5px solid #e2e8f0',
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxSizing: 'border-box', flexShrink: 0,
                  transition: 'all 0.2s',
                }}
                title="Cancel"
              >
                <X style={{ width: '24px', height: '24px' }} />
              </button>
              <button
                data-tour-field="request-price-btn"
                onClick={async () => {
                  if (!isFormValid) return;
                  setRouteLoading(true);
                  try {
                    let cCode = (pickupLoc?.countryCode || clientGeoContext.countryCode || "AE").toUpperCase();
                    if (!pickupLoc?.countryCode && clientGeoContext.country) {
                      const c = clientGeoContext.country.toLowerCase();
                      if (c.includes("united states") || c === "usa") cCode = "US";
                      else if (c.includes("emirates") || c === "uae") cCode = "AE";
                      else if (c.includes("saudi") || c === "ksa") cCode = "SA";
                      else if (c.includes("kingdom") || c === "uk") cCode = "GB";
                    }

                    // Save the itinerary to local storage as a draft
                    let finalDropoffValue = dropoffValue;
                    let finalDropoffLoc = dropoffLoc;
                    let finalStops = [...stops];

                    if (!finalDropoffLoc && finalStops.some(s => !!s.loc)) {
                      const validStops = finalStops.filter(s => !!s.loc);
                      const lastStop = validStops[validStops.length - 1];
                      finalDropoffValue = lastStop.address;
                      finalDropoffLoc = lastStop.loc;
                      finalStops = finalStops.filter(s => s.id !== lastStop.id);
                    }

                    const payload = {
                      draftSchemaVersion: 2,
                      isGenuineUserDraft: true,
                      savedAt: new Date().toISOString(),
                      pickupValue,
                      pickup: pickupLoc,
                      dropoffValue: finalDropoffValue,
                      dropoff: finalDropoffLoc,
                      returnValue: showReturn && roundTripMode === 'continuous' ? returnValue : undefined,
                      returnLoc: showReturn && roundTripMode === 'continuous' ? returnLoc : undefined,
                      startDate,
                      startTime,
                      endDate,
                      endTime,
                      tripType,
                      serviceMode,
                      countryCode: cCode,
                      country: clientGeoContext.country,
                      timeZone: (clientGeoContext as any).timeZone || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined),
                      passengers: tripType === 'shuttle' ? shuttleVehicles : passengers,
                      stops: finalStops,
                      multiDayStore,
                      selectedAmenities,
                      adaRequired,
                      adaVehicleCount,
                      distance: routeDistance ? Math.round(clientGeoContext.distanceUnit === 'mi' ? routeDistance * 0.000621371 : routeDistance / 1000) : 40,
                      duration: routeDuration || 3600,
                      quotation_db_id: quotationDbId,
                      routePolyline
                    };

                    localStorage.setItem("saved_itinerary", JSON.stringify(payload));

                    // Navigate to the Quotation view
                    goToStep("quotation");
                  } catch (e) {
                    console.error("Failed to push itinerary to local storage", e);
                    goToStep("quotation");
                  } finally {
                    setRouteLoading(false);
                  }
                }}
                disabled={!isFormValid || routeLoading}
                style={{
                  flex: 1, height: '54px', borderRadius: '14px',
                  background: isFormValid ? '#0f172a' : '#e2e8f0',
                  color: isFormValid ? 'white' : '#94a3b8',
                  fontWeight: 800, fontSize: '14px', letterSpacing: '-0.2px',
                  border: 'none',
                  cursor: isFormValid ? 'pointer' : 'not-allowed',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px',
                  boxSizing: 'border-box',
                  transition: 'all 0.2s',
                }}
              >
                {routeLoading ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '16px', height: '16px', border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                    Connecting to Backend...
                  </span>
                ) : (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Zap style={{ width: '16px', height: '16px', color: isFormValid ? '#fbbf24' : '#94a3b8' }} />
                    {editingQuoteRef ? (() => {
                      const displayQuoteCurr = accountPreferredCurrency || quoteCurrency
                      const displayQuotePrice = quotePrice
                        ? convertCurrencyAmount(Number(quotePrice), quoteCurrency, displayQuoteCurr)
                        : null
                      return `UPDATE QUOTATION ${displayQuotePrice ? '— ' + displayQuoteCurr + ' ' + Number(displayQuotePrice).toLocaleString('en-US', { minimumFractionDigits: Math.abs(Number(displayQuotePrice) - Math.round(Number(displayQuotePrice))) > 0.005 ? 2 : 0, maximumFractionDigits: 2 }) : ''}`
                    })() : 'REQUEST PRICE'}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
        {isCityModalOpen && (
          <CitySelectorModal
            isOpen={isCityModalOpen}
            onClose={() => setIsCityModalOpen(false)}
            currentContext={clientGeoContext}
            anchorRef={locationPillRef}
            onCitySelected={(ctx) => setClientGeoContext(prev => ({ ...prev, ...ctx }))}
          />
        )}
      </div>

      {activeStep === "quotation" && (
        <div 
          className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm rounded-3xl"
          style={{
          flex: 1,
          height: '100%',
          minWidth: '370px',
          overflowY: 'auto',
          overflowX: 'hidden',
          animation: 'fadeInSlideLeft 0.5s cubic-bezier(0.2, 0.8, 0.2, 1)'
        }}>
          <QuotationPanel
            onBack={() => goToStep("search")}
            onSelect={(id?: string) => {
              const ref = id || ('T-' + Math.random().toString(36).substring(2, 8).toUpperCase())
              router.push(`/trips/${ref}`)
            }}
            onSelectionChange={onQuoteSelected}
            onAmenitiesChange={setSelectedAmenities}
            tripType={tripType}
            passengers={tripType === 'shuttle' ? shuttleVehicles : passengers}
            routeDistanceKm={
              tripType === 'shuttle' && shuttleHudMemo?.ready
                ? Math.max(1, Math.round((shuttleHudMemo.totalServiceDistM / shuttleHudMemo.vehiclesCount) * (clientGeoContext.distanceUnit === 'mi' ? 0.000621371 : 0.001)))
                : (routeDistance ? Math.round(clientGeoContext.distanceUnit === 'mi' ? routeDistance * 0.000621371 : routeDistance / 1000) : 40)
            }
            bookingDetails={{
              pickup: pickupLoc,
              dropoff: dropoffLoc,
              returnLoc: returnLoc,
              startDate,
              startTime,
              pickupDate: startDate,
              pickupTime: startTime,
              date: startDate,
              time: startTime,
              endDate,
              endTime,
              ataDate,
              ataTime,
              estFinishDate: getLegEtaInfo(stops.length)?.eta?.date || ataDate,
              estFinishTime: getLegEtaInfo(stops.length)?.eta?.time || ataTime,
              pickupWaitMin,
              dropoffWaitMin,
              tripType,
              roundTripMode,
              serviceMode,
              routeLegs,
              shuttleVehicles,
              shuttleTotalLoops: shuttleHudMemo?.totalLoopsAllBuses,
              shuttleMaxBusLoops: shuttleHudMemo?.maxBusLoops,
              shuttleEstFinishFormatted: shuttleHudMemo?.estFleetFinishFormatted,
              shuttleVehicleOvertimes,
              shuttleVehicleEndings,
              shuttleVehicleCustomLoops,
              countryCode: (pickupLoc?.countryCode || clientGeoContext.countryCode || "US").toUpperCase(),
              preferredCurrency: accountPreferredCurrency || undefined,
              passengers: tripType === 'shuttle' ? shuttleVehicles : passengers,
              stops,
              multiDayStore,
              selectedAmenities,
              adaRequired,
              adaVehicleCount,
              distance: tripType === 'shuttle' && shuttleHudMemo?.ready
                ? Math.max(1, Math.round((shuttleHudMemo.totalServiceDistM / shuttleHudMemo.vehiclesCount) * (clientGeoContext.distanceUnit === 'mi' ? 0.000621371 : 0.001)))
                : (routeDistance ? Math.round(clientGeoContext.distanceUnit === 'mi' ? routeDistance * 0.000621371 : routeDistance / 1000) : 40),
              duration: tripType === 'shuttle' && shuttleHudMemo?.ready
                ? Math.max(60, Math.round((shuttleHudMemo.pureDrivingMinsPerBus || (shuttleHudMemo.totalFleetActiveMins / shuttleHudMemo.vehiclesCount)) * 60))
                : (routeDuration || 3600),
              ...(() => {
                if (tripType === 'shuttle' && shuttleHudMemo?.ready) {
                  return {
                    effectiveTotalHours: Math.max(1, (shuttleHudMemo.totalFleetActiveMins / shuttleHudMemo.vehiclesCount) / 60),
                    roadDrivingHours: ((shuttleHudMemo as any).roadDrivingMinsPerBus ?? shuttleHudMemo.pureDrivingMinsPerBus ?? (shuttleHudMemo.totalFleetActiveMins / shuttleHudMemo.vehiclesCount)) / 60,
                    pureDrivingHours: (shuttleHudMemo.pureDrivingMinsPerBus ?? (shuttleHudMemo.totalFleetActiveMins / shuttleHudMemo.vehiclesCount)) / 60,
                    onDutyWaitHours: (shuttleHudMemo.onDutyWaitMinsPerBus ?? 0) / 60,
                    offDutyWaitHours: (shuttleHudMemo.offDutyWaitMinsPerBus ?? 0) / 60,
                    waitBlocksMins: shuttleHudMemo.waitBlocksPerBusMins ?? [],
                  };
                }
                const parseClockToMins = (tStr?: string): number | null => {
                  if (!tStr) return null;
                  const s = String(tStr).trim().toUpperCase();
                  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
                  if (ampm) {
                    let h = parseInt(ampm[1], 10);
                    const m = parseInt(ampm[2], 10);
                    if (ampm[3] === 'PM' && h < 12) h += 12;
                    if (ampm[3] === 'AM' && h === 12) h = 0;
                    return h * 60 + m;
                  }
                  const h24 = s.match(/^(\d{1,2}):(\d{2})/);
                  if (h24) return parseInt(h24[1], 10) * 60 + parseInt(h24[2], 10);
                  return null;
                };
                const driveSec = (routeDuration || 3600) * (tripType === 'roundtrip' && !(roundTripMode === 'continuous' && routeLegs && routeLegs.length > 1) ? 2 : 1);
                const explicitBlocks = [
                  pickupWaitMin || 0,
                  ...stops.map(s => s.stopDurationMin || 0),
                  dropoffWaitMin || 0,
                ].filter(v => v > 0);
                const waitsSec = explicitBlocks.reduce((sum, v) => sum + v, 0) * 60;
                let windowSec = 0;
                if (startTime && endTime && (tripType === 'roundtrip' || tripType === 'shuttle' || tripType === 'multi-day')) {
                  const sMins = parseClockToMins(startTime);
                  const eMins = parseClockToMins(endTime);
                  if (sMins !== null && eMins !== null) {
                    let diffM = eMins - sMins;
                    if (diffM <= 0) diffM += 24 * 60;
                    windowSec = diffM * 60;
                  }
                }
                const totalCharterSec = Math.max(driveSec + waitsSec, windowSec);
                const hos = classifyCharterHosHours({
                  pureDrivingMins: driveSec / 60,
                  explicitWaitBlocksMins: explicitBlocks,
                  totalScheduledMins: totalCharterSec / 60,
                  onDutyThresholdMins: liveHosThresholds.onDutyMins,
                  offDutyThresholdMins: liveHosThresholds.offDutyMins,
                });
                return {
                  effectiveTotalHours: totalCharterSec / 3600,
                  roadDrivingHours: hos.roadDrivingHours,
                  pureDrivingHours: hos.pureDrivingHours,
                  onDutyWaitHours: hos.onDutyWaitHours,
                  offDutyWaitHours: hos.offDutyWaitHours,
                  waitBlocksMins: hos.waitBlocksMins,
                };
              })(),
              quotation_db_id: quotationDbId,
              option: hydratedOption,
              routePolyline: routePolyline
            }}
          />
        </div>
      )}
    </div>
  )
}
