/**
 * Authoritative Trip & Quotation Schedule Resolver for TransHola Client Portal
 * Guarantees:
 * 1. Never returns "Date pending" when any valid date exists across booking_details or DB columns.
 * 2. Always formats times in 12-hour AM/PM notation (e.g. "8:30 AM", "2:17 PM").
 * 3. Parses calendar dates without UTC timezone off-by-one shifts.
 * 4. Computes exact Estimated Finish ("Est. Finish") timing for One-Way transfers
 *    (and fallback Round-Trip / Shuttle / Multi-Day schedules when explicit endTime is absent).
 */

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * Smart AI Predefined Waiting Duration Engine
 * Dynamically computes minimum floors AND intelligent predefined default waiting durations for:
 *   1. Pickup waiting duration
 *   2. Stop waiting duration
 *   3. Final Drop Off Waiting duration
 * using Passenger Count (boarding/offloading physics + multi-coach staging), Trip Duration
 * (scheduled Start -> End window when present, or GIS route drive time on One-Way), Stop Count,
 * and Airport/Terminal curbside security detection.
 */
export interface SmartAiWaitInput {
  passengers: number
  mode: 'one-way' | 'roundtrip' | 'multi-day' | 'shuttle'
  startTime?: string | null
  endTime?: string | null
  routeDurationSec?: number | null
  stopsCount?: number
  pickupAddress?: string | null
  dropoffAddress?: string | null
  hasDistinctActivityDropoff?: boolean
}

export interface SmartAiWaitOutput {
  pax: number
  tripWindowMins: number
  minPickup: number
  minStop: number
  minDropoff: number
  defaultPickup: number
  defaultStop: number
  defaultDropoff: number
  minCharterHrs: number
}

const AIRPORT_OR_TERMINAL_RE =
  /\b(airport|terminal|aeroport|aeropuerto|auh|dxb|dwc|shj|jfk|ewr|lga|lhr|lgw|cdg|ory|mad|bcn|cmn|rak|port|cruise)\b/i

function parseClockToMins(clock?: string | null): number | null {
  if (!clock) return null
  const norm = normalizeTime24(clock)
  if (!norm) return null
  const [h, m] = norm.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  return h * 60 + m
}

function snap5(mins: number, minFloor: number, maxCeil = 720): number {
  const rounded = Math.round(mins / 5) * 5
  return Math.min(maxCeil, Math.max(minFloor, rounded))
}

export function computeSmartAiWaitDurations(input: SmartAiWaitInput): SmartAiWaitOutput {
  const pax = Math.max(1, Math.round(Number(input.passengers) || 1))
  const stopsCount = Math.max(0, Math.round(Number(input.stopsCount) || 0))
  const routeDriveMins =
    input.routeDurationSec && input.routeDurationSec > 0
      ? Math.ceil((Number(input.routeDurationSec) * 1.15) / 60)
      : 0

  let tripWindowMins = 0
  if (input.mode !== 'one-way') {
    const sM = parseClockToMins(input.startTime)
    const eM = parseClockToMins(input.endTime)
    if (sM !== null && eM !== null) {
      let diff = eM - sM
      if (diff <= 0) diff += 1440
      tripWindowMins = diff
    }
  }

  // 1. Shuttle Loop Mode: rapid turnaround scaled by group size & service window
  if (input.mode === 'shuttle') {
    const windowBoost = tripWindowMins >= 360 ? 2 : 0
    const defaultPickup = (pax <= 14 ? 5 : pax <= 35 ? 8 : pax <= 56 ? 10 : 15) + windowBoost
    const defaultStop = pax <= 18 ? 2 : pax <= 56 ? 4 : 5
    const defaultDropoff = pax <= 14 ? 5 : pax <= 35 ? 6 : pax <= 56 ? 8 : 10
    return {
      pax,
      tripWindowMins,
      minPickup: 1,
      minStop: 1,
      minDropoff: 1,
      defaultPickup,
      defaultStop,
      defaultDropoff,
      minCharterHrs: 2,
    }
  }

  // 2. Passenger Boarding & Offloading Physics Floors (One-Way, Round Trip, Multi-Day)
  let minPickup = 10
  let minStop = 10
  let minDropoff = 10

  if (pax >= 221) {
    minPickup = 45
    minStop = 35
    minDropoff = 35
  } else if (pax >= 113) {
    minPickup = 40
    minStop = 30
    minDropoff = 30
  } else if (pax >= 57) {
    minPickup = 30
    minStop = 25
    minDropoff = 25
  } else if (pax >= 36) {
    minPickup = 25
    minStop = 20
    minDropoff = 20
  } else if (pax >= 19) {
    minPickup = 20
    minStop = 15
    minDropoff = 15
  } else if (pax >= 8) {
    minPickup = 15
    minStop = 15
    minDropoff = 10
  }

  if (AIRPORT_OR_TERMINAL_RE.test(input.pickupAddress || '')) {
    minPickup += 10
  }
  if (AIRPORT_OR_TERMINAL_RE.test(input.dropoffAddress || '')) {
    minDropoff += 5
  }

  const minCharterHrs = pax >= 30 ? 5 : pax >= 8 ? 4 : 2

  // 3A. One-Way Transfer Mode (no End Time; scales by pax + intercity route duration)
  if (input.mode === 'one-way' || tripWindowMins <= 0) {
    const longHaulPickupBoost = routeDriveMins >= 180 ? 10 : routeDriveMins >= 90 ? 5 : 0
    const longHaulStopBoost = routeDriveMins >= 180 ? 15 : routeDriveMins >= 105 ? 10 : 0
    const longHaulDropoffBoost = routeDriveMins >= 180 ? 5 : 0

    const defaultPickup = snap5(minPickup + longHaulPickupBoost, minPickup)
    const baseOneWayStop = Math.max(minStop, pax >= 36 ? 30 : pax >= 15 ? 20 : 15)
    const defaultStop = snap5(baseOneWayStop + longHaulStopBoost, minStop)
    const defaultDropoff = snap5(minDropoff + longHaulDropoffBoost, minDropoff)

    return {
      pax,
      tripWindowMins,
      minPickup,
      minStop,
      minDropoff,
      defaultPickup,
      defaultStop,
      defaultDropoff,
      minCharterHrs,
    }
  }

  // 3B. Timed Charter Mode with Start & End Time (Round Trip / Multi-Day)
  const effectiveDriveMins =
    routeDriveMins > 0
      ? routeDriveMins
      : Math.min(90, Math.max(30, Math.round((tripWindowMins * 0.22) / 5) * 5))

  const baselineSlackMins = Math.max(
    0,
    tripWindowMins - effectiveDriveMins - minPickup - minDropoff - stopsCount * minStop
  )

  let pickupDurationBoost = 0
  if (tripWindowMins >= 420 && baselineSlackMins >= 90) {
    pickupDurationBoost = pax >= 19 ? 10 : 5
  } else if (tripWindowMins >= 240 && baselineSlackMins >= 45) {
    pickupDurationBoost = 5
  }
  const defaultPickup = snap5(minPickup + pickupDurationBoost, minPickup)

  let offloadDurationBoost = 0
  if (tripWindowMins >= 420 && baselineSlackMins >= 90) {
    offloadDurationBoost = pax >= 36 ? 10 : 5
  } else if (tripWindowMins >= 240 && baselineSlackMins >= 45 && pax >= 19) {
    offloadDurationBoost = 5
  }
  const baseOffloadDefault = snap5(minDropoff + offloadDurationBoost, minDropoff)

  const activeDwellSlots = stopsCount + (input.hasDistinctActivityDropoff ? 1 : 0)
  if (activeDwellSlots > 0) {
    const netDwellPool =
      tripWindowMins -
      effectiveDriveMins -
      defaultPickup -
      (input.hasDistinctActivityDropoff ? 0 : baseOffloadDefault)
    const perSlotRaw = Math.floor(netDwellPool / activeDwellSlots / 5) * 5
    const defaultStop = Math.min(720, Math.max(minStop, perSlotRaw))
    const defaultDropoff = input.hasDistinctActivityDropoff
      ? Math.min(720, Math.max(minDropoff, perSlotRaw))
      : baseOffloadDefault

    return {
      pax,
      tripWindowMins,
      minPickup,
      minStop,
      minDropoff,
      defaultPickup,
      defaultStop,
      defaultDropoff,
      minCharterHrs,
    }
  }

  // Before stops/distinct destination are added: pre-compute smart single-stop dwell from Start/End window
  const previewSingleStopPool =
    tripWindowMins - effectiveDriveMins - defaultPickup - baseOffloadDefault
  const defaultStop = Math.min(
    720,
    Math.max(minStop, Math.floor(previewSingleStopPool / 5) * 5)
  )

  return {
    pax,
    tripWindowMins,
    minPickup,
    minStop,
    minDropoff,
    defaultPickup,
    defaultStop,
    defaultDropoff: baseOffloadDefault,
    minCharterHrs,
  }
}

/**
 * Formats waiting/layover durations smartly:
 * - Less than 60 minutes (< 1h): displayed in minutes, e.g. "25 min", "45 min"
 * - 60 minutes or more (>= 1h): displayed in hours, e.g. "1 hr", "2 hr", "4h 10m", "4h 5m"
 */
export function formatSmartWaitDuration(mins?: number | null): string {
  const safe = Math.max(0, Math.round(Number(mins) || 0))
  if (safe >= 60) {
    const h = Math.floor(safe / 60)
    const m = safe % 60
    return m > 0 ? `${h}h ${m}m` : `${h} hr`
  }
  return `${safe} min`
}

/**
 * Steps waiting duration smartly:
 * - Under 1 hour (< 60 min): steps in 5-minute increments (e.g. 25 min -> 30 min -> ... -> 55 min -> 1 hr)
 * - 1 hour and above (>= 60 min): snaps/steps cleanly on 30-minute half-hour marks
 *   (e.g. 4h 10m -> + -> 4h 30m -> 5 hr; 4h 10m -> − -> 4 hr -> 3h 30m -> ... -> 1 hr -> 55 min)
 */
export function stepSmartWaitDuration(
  currentMins: number,
  dir: 1 | -1,
  minFloor = 5,
  maxCeil = 720
): number {
  const floor = Math.max(1, Math.round(minFloor))
  const cur = Math.max(floor, Math.round(Number(currentMins) || floor))
  let next = cur

  if (dir > 0) {
    if (cur < 10) {
      next = cur + 1
    } else if (cur < 60) {
      next = Math.min(60, Math.floor(cur / 5) * 5 + 5)
    } else {
      next = Math.floor(cur / 30) * 30 + 30
    }
  } else {
    if (cur <= 10) {
      next = cur - 1
    } else if (cur <= 60) {
      next = Math.ceil(cur / 5) * 5 - 5
    } else {
      next = Math.max(60, Math.ceil(cur / 30) * 30 - 30)
    }
  }

  return Math.min(maxCeil, Math.max(floor, next))
}

/**
 * Parses flexible human input ("2", "2.5", "2h 30m", "2:30", "45", "45m", "3 hr") into minutes.
 */
export function parseSmartWaitDurationInput(
  rawInput: string,
  unitHint: 'min' | 'hr',
  minFloor = 5,
  maxCeil = 720
): number | null {
  const s = String(rawInput || '').trim().toLowerCase()
  if (!s) return null

  // 1. Colon format "H:MM" (e.g. "2:30" -> 150m)
  const colonMatch = s.match(/^(\d+)\s*:\s*(\d{1,2})$/)
  if (colonMatch) {
    const total = parseInt(colonMatch[1], 10) * 60 + parseInt(colonMatch[2], 10)
    return Math.min(maxCeil, Math.max(minFloor, total))
  }

  // 2. Combined or explicit unit tokens e.g. "4h 10m", "2.5h", "3 hr", "45m", "45 min"
  const hrMatch = s.match(/(\d+(?:\.\d+)?)\s*h(?:r|rs|our|ours)?/)
  const minMatch = s.match(/(\d+(?:\.\d+)?)\s*m(?:in|ins|inute|inutes)?/)
  if (hrMatch || minMatch) {
    const hMins = hrMatch ? Math.round(parseFloat(hrMatch[1]) * 60) : 0
    const mMins = minMatch ? Math.round(parseFloat(minMatch[1])) : 0
    return Math.min(maxCeil, Math.max(minFloor, hMins + mMins))
  }

  // 3. Plain number e.g. "3", "2.5", "45", "90"
  const num = parseFloat(s)
  if (!Number.isFinite(num) || num <= 0) return null

  let candidateMins: number
  if (!Number.isInteger(num)) {
    // Decimals like "1.5" or "2.5" always represent hours
    candidateMins = Math.round(num * 60)
  } else if (unitHint === 'hr') {
    // In hour mode: 1..12 = hours (e.g. "3" -> 3 hr); >= 15 = minutes (e.g. "45" -> 45 min)
    candidateMins = num <= 12 ? num * 60 : num
  } else {
    // In minute mode: if someone types 1..12 and minFloor >= 15, treat 1..12 as hours only if explicitly small?
    // Keep minute mode predictable: >= 10 is minutes; 1..9 (< 10m charter floor) is hours (e.g. typing "2" -> 2 hr)
    candidateMins = num < 10 && minFloor >= 10 ? num * 60 : num
  }

  return Math.min(maxCeil, Math.max(minFloor, Math.round(candidateMins)))
}

/**
 * Formats English ordinals cleanly (1st, 2nd, 3rd, 4th, 11th, 12th, 21st, etc.)
 */
export function formatOrdinal(n: number): string {
  const safe = Math.round(Number(n) || 0)
  const mod100 = Math.abs(safe) % 100
  if (mod100 >= 11 && mod100 <= 13) return `${safe}th`
  switch (Math.abs(safe) % 10) {
    case 1:
      return `${safe}st`
    case 2:
      return `${safe}nd`
    case 3:
      return `${safe}rd`
    default:
      return `${safe}th`
  }
}

export interface ShuttleVehicleDispatchRow {
  index: number
  endingId: string
  baseLoops: number
  completedLoops: number
  startTimeFormatted: string
  finishTimeFormatted: string
  finishDayDiff: string
  activeDurationMins: number
  distanceM: number
}

export interface ShuttleHudData {
  ready: boolean
  loading: boolean
  isClosedCircuit: boolean
  vehiclesCount: number
  stopsCount: number
  pickupWaitMin: number
  stopWaitMin: number
  dropoffWaitMin: number
  outboundMins: number
  outboundDistM: number
  outboundLabel: string
  returnWayMins: number
  returnWayDistM: number
  returnWayLabel: string
  roundTripMins: number
  roundTripDistM: number
  headwayMins: number
  loopsPerBus: number
  maxBusLoops?: number
  pureDrivingMinsPerBus?: number
  onDutyWaitMinsPerBus?: number
  offDutyWaitMinsPerBus?: number
  waitBlocksPerBusMins?: number[]
  allBusesEqualLoops: boolean
  totalLoopsAllBuses: number
  totalServiceMins: number
  totalFleetActiveMins: number
  totalServiceDistM: number
  startTimeFormatted: string
  selectedEndTimeFormatted: string
  estFleetFinishFormatted: string
  estFleetFinishDayDiff: string
  staggered: boolean
  manualIntervalMin: number | null
  waypoints: { id: string; name: string }[]
  vehicles: ShuttleVehicleDispatchRow[]
  onSetStaggered: (staggered: boolean) => void
  onSetManualInterval: (mins: number | null) => void
  onSetVehicleEnding: (vehicleIdx: number, endingId: string) => void
  onStepVehicleLoops: (vehicleIdx: number, delta: 1 | -1) => void
}

export function normalizeDateIso(raw?: any): string {
  if (!raw) return ''
  const s = String(raw).trim()
  if (!s || /^(date pending|tbd|n\/a|invalid|null|undefined)$/i.test(s)) return ''

  // Match leading YYYY-MM-DD (handles "2026-11-19", "2026-11-19T08:30:00Z", "2026-11-19 08:30:00+00")
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
  }

  const parsed = new Date(s)
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear()
    const m = String(parsed.getMonth() + 1).padStart(2, '0')
    const d = String(parsed.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  return ''
}

export function normalizeTime24(raw?: any): string {
  if (!raw) return ''
  const s = String(raw).trim()
  if (!s || /^(date pending|tbd|n\/a|scheduled|flexible|null|undefined)$/i.test(s)) return ''

  // 12-hour AM/PM e.g. "8:30 AM", "08:30 pm", "12:15:00 PM"
  const ampmMatch = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i)
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10)
    const m = parseInt(ampmMatch[2], 10)
    const mer = ampmMatch[3].toUpperCase()
    if (mer === 'PM' && h < 12) h += 12
    if (mer === 'AM' && h === 12) h = 0
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }

  // Plain 24-hour e.g. "08:30", "8:30", "14:45:00"
  const h24Match = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (h24Match) {
    const h = parseInt(h24Match[1], 10)
    const m = parseInt(h24Match[2], 10)
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }

  // Full timestamp e.g. "2026-11-19 08:30:00+00" or "2026-11-19T08:30:00.000Z"
  // Extract literal clock component before timezone offset so trip-local wall time is preserved
  const tsMatch = s.match(/[T\s](\d{2}):(\d{2})(?::\d{2})?/)
  if (tsMatch) {
    const h = parseInt(tsMatch[1], 10)
    const m = parseInt(tsMatch[2], 10)
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }

  return ''
}

export function formatTimeAmPm(raw?: any): string {
  const t24 = normalizeTime24(raw)
  if (!t24) return ''
  const [hStr, mStr] = t24.split(':')
  const h = parseInt(hStr, 10)
  const m = parseInt(mStr, 10)
  if (Number.isNaN(h) || Number.isNaN(m)) return ''
  const ampm = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 || 12
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`
}

export function formatDateHuman(
  rawDate?: any,
  opts?: { includeWeekday?: boolean; includeYear?: boolean }
): string {
  const iso = normalizeDateIso(rawDate)
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso

  const localCal = new Date(y, m - 1, d, 12, 0, 0)
  const mon = MONTH_SHORT[m - 1] || ''
  const wk = opts?.includeWeekday ? `${WEEKDAY_SHORT[localCal.getDay()]}, ` : ''
  const yr = opts?.includeYear === false ? '' : `, ${y}`
  return `${wk}${mon} ${d}${yr}`
}

export function addSecondsToSchedule(
  dateIso: string,
  time24: string,
  addSeconds: number
): { dateIso: string; time24: string; dayOffset: number } {
  const cleanDate = normalizeDateIso(dateIso)
  const cleanTime = normalizeTime24(time24) || '09:00'
  if (!cleanDate) {
    return { dateIso: '', time24: cleanTime, dayOffset: 0 }
  }

  const [y, m, d] = cleanDate.split('-').map(Number)
  const [hh, mm] = cleanTime.split(':').map(Number)
  const startMidnightMs = new Date(y, m - 1, d, 0, 0, 0).getTime()
  const target = new Date(y, m - 1, d, hh || 0, mm || 0, 0)
  target.setSeconds(target.getSeconds() + Math.max(0, Math.round(addSeconds || 0)))

  const fy = target.getFullYear()
  const fm = String(target.getMonth() + 1).padStart(2, '0')
  const fd = String(target.getDate()).padStart(2, '0')
  const fh = String(target.getHours()).padStart(2, '0')
  const fmin = String(target.getMinutes()).padStart(2, '0')
  const targetMidnightMs = new Date(fy, target.getMonth(), target.getDate(), 0, 0, 0).getTime()
  const dayOffset = Math.max(0, Math.round((targetMidnightMs - startMidnightMs) / 86400000))

  return {
    dateIso: `${fy}-${fm}-${fd}`,
    time24: `${fh}:${fmin}`,
    dayOffset,
  }
}

export interface ResolvedTripSchedule {
  hasDate: boolean
  dateIso: string
  displayDate: string
  displayDateShort: string
  displayDateWithWeekday: string
  startTime24: string
  startTimeAmPm: string
  finishDateIso: string
  finishTime24: string
  finishTimeAmPm: string
  finishDayOffset: number
  isEstimatedFinish: boolean
  isOneWay: boolean
  finishLabel: string
  finishBadgeText: string
  timeSummaryText: string
  startLocalIso: string
  endLocalIso: string
}

export function resolveTripSchedule(
  detailsRaw?: any,
  dbRow?: any,
  dayIdx: number = 0
): ResolvedTripSchedule {
  const details = detailsRaw || dbRow?.booking_details || dbRow?.quotation_details || {}
  const mds = Array.isArray(details.multiDayStore) ? details.multiDayStore : []
  const dayEntry = mds[dayIdx] || mds[0] || null

  const tripTypeKey = String(details.tripType || dbRow?.trip_type || 'one-way')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
  const isOneWay = tripTypeKey === 'one-way' || tripTypeKey === 'oneway'
  const isMultiDay = tripTypeKey === 'multi-day' && mds.length > 1

  // 1. Resolve Start Date (exhaustive multi-source fallback)
  const dateCandidates = isMultiDay
    ? [
        mds[dayIdx]?.dateStr,
        details.startDate,
        details.date,
        details.pickupDate,
        dbRow?.start_date,
        dbRow?.scheduled_at,
        dbRow?.pickup_date,
      ]
    : [
        details.startDate,
        details.date,
        details.pickupDate,
        dayEntry?.dateStr,
        dbRow?.start_date,
        dbRow?.scheduled_at,
        dbRow?.pickup_date,
      ]

  let dateIso = ''
  for (const cand of dateCandidates) {
    const norm = normalizeDateIso(cand)
    if (norm) {
      dateIso = norm
      break
    }
  }

  // 2. Resolve Start Time (exhaustive multi-source fallback, always formatted AM/PM)
  const timeCandidates = isMultiDay
    ? [
        mds[dayIdx]?.startTime,
        details.startTime,
        details.time,
        details.pickupTime,
        dbRow?.scheduled_at,
        dbRow?.pickup_date,
      ]
    : [
        details.startTime,
        details.time,
        details.pickupTime,
        dayEntry?.startTime,
        dbRow?.scheduled_at,
        dbRow?.pickup_date,
      ]

  let startTime24 = ''
  for (const cand of timeCandidates) {
    const norm = normalizeTime24(cand)
    if (norm) {
      startTime24 = norm
      break
    }
  }

  const hasDate = Boolean(dateIso)
  const displayDate = hasDate ? formatDateHuman(dateIso) : 'Date pending'
  const displayDateShort = hasDate ? formatDateHuman(dateIso, { includeYear: false }) : 'Date pending'
  const displayDateWithWeekday = hasDate ? formatDateHuman(dateIso, { includeWeekday: true }) : 'Date pending'
  const startTimeAmPm = formatTimeAmPm(startTime24)

  // 3. Resolve End Time or Estimated Finish ("Est. Finish") Timing
  const activeStops = Array.isArray(isMultiDay ? mds[dayIdx]?.stops : details.stops)
    ? (isMultiDay ? mds[dayIdx]?.stops : details.stops)
    : []
  const activeRouteLegs = Array.isArray(isMultiDay ? mds[dayIdx]?.routeLegs : details.routeLegs)
    ? (isMultiDay ? mds[dayIdx]?.routeLegs : details.routeLegs)
    : []
  const pickupWaitMin = Number(
    (isMultiDay ? mds[dayIdx]?.pickupWaitMin : details.pickupWaitMin) ??
      details.pickupWaitMin ??
      0
  )
  const dropoffWaitMin = isOneWay
    ? 0
    : Number(
        (isMultiDay ? mds[dayIdx]?.dropoffWaitMin : details.dropoffWaitMin) ??
          details.dropoffWaitMin ??
          0
      )

  let finishDateIso = ''
  let finishTime24 = ''
  let finishDayOffset = 0
  let isEstimatedFinish = isOneWay

  const explicitEndTime = normalizeTime24(
    isMultiDay ? mds[dayIdx]?.endTime : details.endTime || dayEntry?.endTime
  )
  const explicitEndDate =
    normalizeDateIso(isMultiDay ? mds[dayIdx]?.dateStr : details.endDate) || dateIso

  if (!isOneWay && explicitEndTime && dateIso) {
    isEstimatedFinish = false
    finishTime24 = explicitEndTime
    finishDateIso = explicitEndDate || dateIso
    if (finishDateIso === dateIso && finishTime24 < (startTime24 || '00:00')) {
      const next = addSecondsToSchedule(dateIso, '00:00', 86400)
      finishDateIso = next.dateIso
      finishDayOffset = 1
    } else if (finishDateIso && dateIso && finishDateIso !== dateIso) {
      const [sy, sm, sd] = dateIso.split('-').map(Number)
      const [ey, em, ed] = finishDateIso.split('-').map(Number)
      finishDayOffset = Math.max(
        0,
        Math.round(
          (new Date(ey, em - 1, ed).getTime() - new Date(sy, sm - 1, sd).getTime()) / 86400000
        )
      )
    }
  } else if (dateIso && startTime24) {
    // One-Way (or Round-Trip / Multi-Day without saved explicit endTime): compute exact Est. Finish
    isEstimatedFinish = true
    const savedEstTime = normalizeTime24(details.estFinishTime)
    const savedEstDate = normalizeDateIso(details.estFinishDate) || dateIso

    // Compute physical route + boarding + intermediate stop duration (matches booking-panel getLegEtaInfo 100%)
    let driveSeconds = 0
    if (activeRouteLegs.length > 0) {
      driveSeconds = activeRouteLegs.reduce(
        (sum: number, leg: any) => sum + (Number(leg?.duration) || 0),
        0
      )
    } else {
      const rawDur = Number(
        (isMultiDay ? mds[dayIdx]?.routeDuration : undefined) ??
          details.routeDuration ??
          details.duration ??
          0
      )
      if (rawDur > 60) {
        driveSeconds = rawDur
      } else if (rawDur > 0) {
        driveSeconds = rawDur * 3600
      } else {
        const distKm = Number(details.distance || details.routeDistanceKm || 0)
        if (distKm > 0) driveSeconds = Math.round((distKm / 65) * 3600)
      }
    }

    const stopWaitSeconds = activeStops.reduce(
      (sum: number, st: any) => sum + (Number(st?.stopDurationMin) || 0) * 60,
      0
    )
    const waitSeconds = Math.max(0, pickupWaitMin) * 60 + stopWaitSeconds + Math.max(0, dropoffWaitMin) * 60

    if (driveSeconds > 0 || waitSeconds > 0) {
      let totalTripSeconds = Math.ceil((driveSeconds + waitSeconds) * 1.15)
      if (tripTypeKey === 'roundtrip' && activeRouteLegs.length === 0 && driveSeconds > 0) {
        // Legacy roundtrip where only one-way drive duration was stored
        totalTripSeconds = Math.ceil(driveSeconds * 1.15) + waitSeconds
      }
      const computed = addSecondsToSchedule(dateIso, startTime24, totalTripSeconds)
      finishDateIso = computed.dateIso
      finishTime24 = computed.time24
      finishDayOffset = computed.dayOffset
    } else if (savedEstTime) {
      finishDateIso = savedEstDate
      finishTime24 = savedEstTime
      if (finishDateIso && dateIso && finishDateIso !== dateIso) {
        const [sy, sm, sd] = dateIso.split('-').map(Number)
        const [ey, em, ed] = finishDateIso.split('-').map(Number)
        finishDayOffset = Math.max(
          0,
          Math.round(
            (new Date(ey, em - 1, ed).getTime() - new Date(sy, sm - 1, sd).getTime()) / 86400000
          )
        )
      }
    } else {
      const savedAtaTime = normalizeTime24(details.ataTime)
      if (savedAtaTime) {
        finishDateIso = normalizeDateIso(details.ataDate) || dateIso
        finishTime24 = savedAtaTime
      }
    }
  }

  const rawFinishAmPm = formatTimeAmPm(finishTime24)
  const dayOffsetSuffix =
    finishDayOffset === 1 ? ' (+1d)' : finishDayOffset > 1 ? ` (+${finishDayOffset}d)` : ''
  const finishTimeAmPm = rawFinishAmPm ? `${rawFinishAmPm}${dayOffsetSuffix}` : ''
  const finishLabel = isEstimatedFinish ? 'Est. Finish' : 'End'
  const finishBadgeText = finishTimeAmPm ? `${finishLabel} ${finishTimeAmPm}` : ''

  let timeSummaryText = startTimeAmPm
  if (startTimeAmPm && finishTimeAmPm) {
    timeSummaryText = isEstimatedFinish
      ? `${startTimeAmPm} · Est. Finish ${finishTimeAmPm}`
      : `${startTimeAmPm} – ${finishTimeAmPm}`
  }

  const startLocalIso =
    dateIso && startTime24
      ? `${dateIso}T${startTime24}:00`
      : dateIso
        ? `${dateIso}T09:00:00`
        : ''
  const endLocalIso =
    finishDateIso && finishTime24
      ? `${finishDateIso}T${finishTime24}:00`
      : startLocalIso

  return {
    hasDate,
    dateIso,
    displayDate,
    displayDateShort,
    displayDateWithWeekday,
    startTime24,
    startTimeAmPm,
    finishDateIso,
    finishTime24,
    finishTimeAmPm,
    finishDayOffset,
    isEstimatedFinish,
    isOneWay,
    finishLabel,
    finishBadgeText,
    timeSummaryText,
    startLocalIso,
    endLocalIso,
  }
}

export function computeWaypointTimings(detailsRaw?: any, dbRow?: any, dayIdx: number = 0) {
  const details = detailsRaw || dbRow?.booking_details || dbRow?.quotation_details || {}
  const sched = resolveTripSchedule(details, dbRow, dayIdx)
  const mds = Array.isArray(details.multiDayStore) ? details.multiDayStore : []
  const isMultiDay =
    String(details.tripType || '').toLowerCase() === 'multi-day' && mds.length > 1

  const effStops = Array.isArray(isMultiDay ? mds[dayIdx]?.stops : details.stops)
    ? (isMultiDay ? mds[dayIdx]?.stops : details.stops)
    : []
  const effLegs = Array.isArray(isMultiDay ? mds[dayIdx]?.routeLegs : details.routeLegs)
    ? (isMultiDay ? mds[dayIdx]?.routeLegs : details.routeLegs)
    : []
  const pickupWaitMin = Math.max(
    0,
    Number((isMultiDay ? mds[dayIdx]?.pickupWaitMin : details.pickupWaitMin) ?? 0)
  )

  const pickupArriveAmPm = sched.startTimeAmPm
  const pickupDepartObj =
    sched.dateIso && sched.startTime24 && pickupWaitMin > 0
      ? addSecondsToSchedule(sched.dateIso, sched.startTime24, pickupWaitMin * 60)
      : null
  const pickupDepartAmPm = pickupDepartObj ? formatTimeAmPm(pickupDepartObj.time24) : ''

  const stopTimings: Array<{ arriveAmPm: string; departAmPm: string; waitMin: number }> = []
  if (sched.dateIso && sched.startTime24 && effLegs.length > 0) {
    let cumSec = pickupWaitMin * 60
    for (let i = 0; i < effStops.length; i++) {
      cumSec += Number(effLegs[i]?.duration || 0)
      const smartArrSec = Math.ceil(cumSec * 1.15)
      const arrObj = addSecondsToSchedule(sched.dateIso, sched.startTime24, smartArrSec)
      const waitMin = Math.max(0, Number(effStops[i]?.stopDurationMin || 0))
      const depObj =
        waitMin > 0
          ? addSecondsToSchedule(arrObj.dateIso, arrObj.time24, waitMin * 60)
          : arrObj
      stopTimings.push({
        arriveAmPm: formatTimeAmPm(arrObj.time24),
        departAmPm: waitMin > 0 ? formatTimeAmPm(depObj.time24) : '',
        waitMin,
      })
      cumSec += waitMin * 60
    }
  } else {
    for (let i = 0; i < effStops.length; i++) {
      stopTimings.push({
        arriveAmPm: '',
        departAmPm: '',
        waitMin: Math.max(0, Number(effStops[i]?.stopDurationMin || 0)),
      })
    }
  }

  return {
    schedule: sched,
    pickupWaitMin,
    pickupArriveAmPm,
    pickupDepartAmPm,
    stopTimings,
  }
}

/**
 * Commercial Passenger Hours-of-Service (HOS) Standby Thresholds:
 * - Individual waits <= 3 min (Wait-to-On-Duty default) remain part of Driving Time (e.g. brief shuttle curb stops).
 * - Individual waits > 3 min and <= 45 min switch the driver to On-Duty (Not Driving) (O.D. short stops).
 * - Individual waits > 45 min allow the driver to park the vehicle and log Off-Duty Rest, saving HOS
 *   so clients are never charged for a Second Driver simply because the vehicle waits at a destination!
 */
export const DEFAULT_ON_DUTY_WAIT_THRESHOLD_MINS = 3
export const DEFAULT_OFF_DUTY_WAIT_THRESHOLD_MINS = 45

export interface CharterHosClassification {
  roadDrivingHours: number
  pureDrivingHours: number
  onDutyWaitHours: number
  offDutyWaitHours: number
  activeOnDutyHours: number
  waitBlocksMins: number[]
}

export function classifyCharterHosHours(params: {
  pureDrivingMins: number
  explicitWaitBlocksMins: number[]
  totalScheduledMins?: number
  onDutyThresholdMins?: number
  offDutyThresholdMins?: number
}): CharterHosClassification {
  const onDutyThreshold = Math.max(
    0,
    Number(
      params.onDutyThresholdMins !== undefined
        ? params.onDutyThresholdMins
        : DEFAULT_ON_DUTY_WAIT_THRESHOLD_MINS
    )
  )
  const offDutyThreshold = Math.max(
    onDutyThreshold,
    Number(params.offDutyThresholdMins || DEFAULT_OFF_DUTY_WAIT_THRESHOLD_MINS)
  )
  const roadDriveMins = Math.max(5, Number(params.pureDrivingMins || 0))
  const blocks: number[] = []
  let explicitSum = 0

  for (const raw of params.explicitWaitBlocksMins || []) {
    const w = Math.max(0, Number(raw || 0))
    if (w > 0) {
      blocks.push(w)
      explicitSum += w
    }
  }

  const totalSched = Number(params.totalScheduledMins || 0)
  if (totalSched > roadDriveMins + explicitSum + 1) {
    blocks.push(totalSched - roadDriveMins - explicitSum)
  }

  let microStopDriveMins = 0
  let onDutyMins = 0
  let offDutyMins = 0
  for (const w of blocks) {
    if (w <= onDutyThreshold) {
      microStopDriveMins += w
    } else if (w <= offDutyThreshold) {
      onDutyMins += w
    } else {
      offDutyMins += w
    }
  }

  const effectiveDriveMins = roadDriveMins + microStopDriveMins
  const roadDrivingHours = +(roadDriveMins / 60).toFixed(4)
  const pureDrivingHours = +(effectiveDriveMins / 60).toFixed(4)
  const onDutyWaitHours = +(onDutyMins / 60).toFixed(4)
  const offDutyWaitHours = +(offDutyMins / 60).toFixed(4)
  const activeOnDutyHours = +((effectiveDriveMins + onDutyMins) / 60).toFixed(4)

  return {
    roadDrivingHours,
    pureDrivingHours,
    onDutyWaitHours,
    offDutyWaitHours,
    activeOnDutyHours,
    waitBlocksMins: blocks.map((b) => Math.round(b * 10) / 10),
  }
}

export interface ResolvedBookingLifecycle {
  category: 'upcoming' | 'in_progress' | 'completed' | 'cancelled'
  effectiveDbStatus: string
  scheduleBadge?: { label: string; color: string }
  customStatusLabel?: string
  startMs: number
  endMs: number
  isPastWindow: boolean
  canCancel: boolean
}

const CUSTOM_BADGE_COLORS: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
}

function localCalendarYmd(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Authoritative Time-Aware Booking Lifecycle Resolver:
 * - Respects explicit terminal statuses (cancelled / completed / no_show) and operator custom statuses.
 * - Automatically transitions confirmed/scheduled trips whose scheduled finish time has already passed
 *   into "completed" (never leaving a past trip stuck in "Upcoming" or "Scheduled Today").
 * - Restricts "Scheduled Today" strictly to trips scheduled on today's local calendar date whose window hasn't ended.
 * - Restricts `canCancel` strictly to future trips (`nowMs < startMs`).
 */
export function resolveBookingLifecycleState(
  dbRow: any,
  detailsRaw?: any,
  nowMs: number = Date.now()
): ResolvedBookingLifecycle {
  const b = dbRow || {}
  const details = detailsRaw || b.booking_details || {}
  const rawStatus = String(b.status || details.status || 'confirmed').trim().toLowerCase()

  const mds = Array.isArray(details.multiDayStore) ? details.multiDayStore : []
  const lastDayIdx = mds.length > 1 ? mds.length - 1 : 0

  const firstDaySched = resolveTripSchedule(details, b, 0)
  const lastDaySched = lastDayIdx > 0 ? resolveTripSchedule(details, b, lastDayIdx) : firstDaySched

  let startMs = 0
  if (details.actualStartAt) {
    const t = new Date(details.actualStartAt).getTime()
    if (!Number.isNaN(t)) startMs = t
  }
  if (!startMs && firstDaySched.startLocalIso) {
    const t = new Date(firstDaySched.startLocalIso).getTime()
    if (!Number.isNaN(t)) startMs = t
  }
  if (!startMs && (b.scheduled_at || b.pickup_date || b.start_time)) {
    const t = new Date(b.scheduled_at || b.pickup_date || b.start_time).getTime()
    if (!Number.isNaN(t)) startMs = t
  }

  let endMs = 0
  if (details.actualEndAt) {
    const t = new Date(details.actualEndAt).getTime()
    if (!Number.isNaN(t)) endMs = t
  }
  if (!endMs && b.end_time) {
    const t = new Date(b.end_time).getTime()
    if (!Number.isNaN(t) && t > startMs) endMs = t
  }
  if (!endMs && lastDaySched.endLocalIso) {
    const t = new Date(lastDaySched.endLocalIso).getTime()
    if (!Number.isNaN(t)) endMs = t
  }
  if (startMs > 0 && (!endMs || endMs <= startMs)) {
    // Minimum 2-hour operational window when only a pickup timestamp was stored
    endMs = startMs + 2 * 60 * 60 * 1000
  }

  const isPastWindow = endMs > 0 && nowMs > endMs
  const customLabel = typeof details.customStatusLabel === 'string' && details.customStatusLabel.trim()
    ? details.customStatusLabel.trim()
    : undefined
  const customColorKey = String(details.customStatusColor || 'indigo').toLowerCase()
  const customColorClass = CUSTOM_BADGE_COLORS[customColorKey] || CUSTOM_BADGE_COLORS.indigo
  const customCategory = typeof details.customStatusCategory === 'string'
    ? details.customStatusCategory.toLowerCase()
    : undefined
  const operatorUpdatedMs = details.operatorStatusUpdatedAt
    ? new Date(details.operatorStatusUpdatedAt).getTime() || 0
    : 0
  // If operator manually set an active/hold status AFTER the original scheduled end time, honor their live override
  const operatorOverrideAfterEnd = operatorUpdatedMs > endMs && endMs > 0

  // 1. Terminal Cancelled / No-Show
  if (b.cancelled_at || rawStatus === 'cancelled' || rawStatus === 'canceled' || rawStatus === 'no_show') {
    return {
      category: 'cancelled',
      effectiveDbStatus: rawStatus === 'no_show' ? 'no_show' : 'cancelled',
      scheduleBadge: customLabel
        ? { label: customLabel, color: CUSTOM_BADGE_COLORS.rose }
        : rawStatus === 'no_show'
          ? { label: 'Passenger No-Show', color: CUSTOM_BADGE_COLORS.rose }
          : undefined,
      customStatusLabel: customLabel,
      startMs,
      endMs,
      isPastWindow,
      canCancel: false,
    }
  }

  // 2. Explicit Completed
  if (b.completed_at || rawStatus === 'completed') {
    return {
      category: 'completed',
      effectiveDbStatus: 'completed',
      scheduleBadge: customLabel
        ? { label: customLabel, color: customColorClass }
        : undefined,
      customStatusLabel: customLabel,
      startMs,
      endMs,
      isPastWindow: true,
      canCancel: false,
    }
  }

  // 3. Operator explicit custom category override (if set after scheduled end or trip hasn't ended yet)
  if (
    customCategory &&
    ['upcoming', 'in_progress', 'completed', 'cancelled'].includes(customCategory) &&
    (!isPastWindow || operatorOverrideAfterEnd || customCategory === 'completed' || customCategory === 'cancelled')
  ) {
    const cat = customCategory as 'upcoming' | 'in_progress' | 'completed' | 'cancelled'
    return {
      category: cat,
      effectiveDbStatus: rawStatus,
      scheduleBadge: customLabel ? { label: customLabel, color: customColorClass } : undefined,
      customStatusLabel: customLabel,
      startMs,
      endMs,
      isPastWindow,
      canCancel: cat === 'upcoming' && (startMs === 0 || nowMs < startMs),
    }
  }

  // 4. Past Trip Auto-Completion (scheduled finish window has elapsed!)
  if (isPastWindow && !operatorOverrideAfterEnd) {
    return {
      category: 'completed',
      effectiveDbStatus: 'completed',
      scheduleBadge: customLabel
        ? { label: customLabel, color: customColorClass }
        : undefined,
      customStatusLabel: customLabel,
      startMs,
      endMs,
      isPastWindow: true,
      canCancel: false,
    }
  }

  // 5. Active / In-Progress Window
  const isActiveStatus = ['in_progress', 'en_route', 'arrived', 'active', 'delayed', 'on_hold'].includes(rawStatus)
  const isInsideScheduledWindow = startMs > 0 && endMs > 0 && nowMs >= startMs && nowMs <= endMs

  if (isActiveStatus || Boolean(b.started_at) || isInsideScheduledWindow) {
    let badge = customLabel ? { label: customLabel, color: customColorClass } : undefined
    if (!badge) {
      if (rawStatus === 'en_route') badge = { label: 'Chauffeur En Route', color: CUSTOM_BADGE_COLORS.indigo }
      else if (rawStatus === 'arrived') badge = { label: 'Arrived at Pickup', color: CUSTOM_BADGE_COLORS.emerald }
      else if (rawStatus === 'delayed') badge = { label: 'Delayed', color: CUSTOM_BADGE_COLORS.amber }
      else if (rawStatus === 'on_hold') badge = { label: 'On Hold', color: CUSTOM_BADGE_COLORS.amber }
      else badge = { label: 'In Progress', color: CUSTOM_BADGE_COLORS.indigo }
    }
    return {
      category: 'in_progress',
      effectiveDbStatus: isActiveStatus ? rawStatus : 'in_progress',
      scheduleBadge: badge,
      customStatusLabel: customLabel,
      startMs,
      endMs,
      isPastWindow: false,
      canCancel: false,
    }
  }

  // 6. Future Upcoming Trip (startMs > nowMs)
  const todayYmd = localCalendarYmd(nowMs)
  const tomorrowYmd = localCalendarYmd(nowMs + 86_400_000)
  const tripYmd = startMs > 0 ? localCalendarYmd(startMs) : firstDaySched.dateIso

  let upcomingBadge: { label: string; color: string }
  if (customLabel) {
    upcomingBadge = { label: customLabel, color: customColorClass }
  } else if (rawStatus === 'assigned') {
    upcomingBadge = { label: 'Chauffeur Assigned', color: CUSTOM_BADGE_COLORS.blue }
  } else if (tripYmd && tripYmd === todayYmd) {
    upcomingBadge = { label: 'Scheduled Today', color: CUSTOM_BADGE_COLORS.blue }
  } else if (tripYmd && tripYmd === tomorrowYmd) {
    upcomingBadge = { label: 'Scheduled Tomorrow', color: CUSTOM_BADGE_COLORS.indigo }
  } else {
    upcomingBadge = { label: 'On Schedule', color: CUSTOM_BADGE_COLORS.emerald }
  }

  return {
    category: 'upcoming',
    effectiveDbStatus: rawStatus || 'confirmed',
    scheduleBadge: upcomingBadge,
    customStatusLabel: customLabel,
    startMs,
    endMs,
    isPastWindow: false,
    canCancel: startMs === 0 || nowMs < startMs,
  }
}



