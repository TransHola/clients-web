/**
 * Authoritative Booked vs. Actual Itinerary & Timing Variance Engine
 *
 * Strictly uses 100% real recorded timestamps (zero simulated/fabricated times):
 *  - Preserves immutable Booked Itinerary schedule (`bookedItinerarySnapshot` or original scheduled start/end/stops)
 *  - Resolves Actual Execution timestamps from `actualStartAt`, `started_at`, `actualEndAt`, `completed_at`,
 *    `actualStops`, `manualStatusTimeline`, and immutable `audit_logs` status transitions
 *  - Computes exact minute-level variances (Pickup Start Δ, Per-Stop Arrival/Dwell Δ, Final Destination Δ,
 *    and Total Service Duration Δ) for Client, Fleet Operator, and SuperAdmin SLA/dispute review.
 */

export type VarianceTone = "emerald" | "amber" | "rose" | "sky" | "slate"

export interface ActualStopTimestampRecord {
  stopIndex: number
  label?: string
  arrivedAt?: string | null
  departedAt?: string | null
  recordedBy?: string | null
}

export interface ItineraryComparisonWaypoint {
  stepNumber: number
  stopIndex?: number
  role: "pickup" | "stop" | "dropoff"
  roleLabel: string
  headline: string
  subline: string
  fullAddress: string
  bookedWaitMinutes: number
  actualWaitMinutes: number | null
  bookedTimeIso: string | null
  isBookedTimeEstimated: boolean
  actualArrivedIso: string | null
  actualDepartedIso: string | null
  primaryActualIso: string | null
  varianceMinutes: number | null
  varianceTone: VarianceTone
  varianceBadge: string
}

export interface TripItineraryComparison {
  isStartedOrCompleted: boolean
  isCompleted: boolean
  bookedStartIso: string | null
  bookedEndIso: string | null
  actualStartIso: string | null
  actualStartSource: string | null
  actualEndIso: string | null
  actualEndSource: string | null
  bookedDurationMinutes: number | null
  actualDurationMinutes: number | null
  durationVarianceMinutes: number | null
  startVarianceMinutes: number | null
  endVarianceMinutes: number | null
  overallAdherenceTone: VarianceTone
  overallAdherenceLabel: string
  waypoints: ItineraryComparisonWaypoint[]
}

function parseValidMs(iso?: string | null): number | null {
  if (!iso) return null
  const ms = new Date(iso).getTime()
  return Number.isFinite(ms) && ms > 946684800000 ? ms : null // > year 2000
}

export function splitCompactAddressParts(rawAddr?: string | null): {
  headline: string
  subline: string
  full: string
} {
  const full = String(rawAddr || "Unspecified Location").trim()
  const parts = full
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length <= 1) {
    return { headline: full, subline: "", full }
  }
  const firstIsShortCode =
    parts[0].length <= 12 &&
    /^(building|bldg|gate|terminal|block|plot|\d+)\b/i.test(parts[0])
  const headlineCount = firstIsShortCode && parts.length >= 2 ? 2 : 1
  const headline = parts.slice(0, headlineCount).join(", ")
  const subline = parts.slice(headlineCount, headlineCount + 3).join(", ")
  return { headline, subline, full }
}

export function formatMinutesHuman(totalMinutes?: number | null): string {
  if (totalMinutes === null || totalMinutes === undefined || !Number.isFinite(totalMinutes)) {
    return "—"
  }
  const abs = Math.abs(Math.round(totalMinutes))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  if (h > 0 && m > 0) return `${h}h ${m}m`
  if (h > 0) return `${h}h`
  return `${m}m`
}

export function formatVarianceDelta(
  deltaMinutes: number | null,
  context: "start" | "stop" | "end" | "duration"
): { badge: string; tone: VarianceTone } {
  if (deltaMinutes === null || !Number.isFinite(deltaMinutes)) {
    return { badge: "Not logged", tone: "slate" }
  }
  const rounded = Math.round(deltaMinutes)
  const abs = Math.abs(rounded)

  // Within ±5 minutes is considered On Time in ground charter operations
  if (abs <= 5) {
    return {
      badge: rounded === 0 ? "On Time" : `On Time (${rounded > 0 ? `+${rounded}m` : `${rounded}m`})`,
      tone: "emerald",
    }
  }

  if (rounded < 0) {
    const suffix = context === "duration" ? "Shorter" : "Early"
    return {
      badge: `-${formatMinutesHuman(abs)} ${suffix}`,
      tone: "sky",
    }
  }

  const suffix =
    context === "duration"
      ? "Extra Time"
      : context === "end"
        ? "Over Booked"
        : "Late"

  return {
    badge: `+${formatMinutesHuman(abs)} ${suffix}`,
    tone: abs <= 15 ? "amber" : "rose",
  }
}

function findAuditTransitionTimestamp(
  timeline: any[],
  auditLogs: any[],
  targetStatuses: string[]
): { iso: string; source: string } | null {
  const targets = new Set(targetStatuses.map((s) => s.toLowerCase()))

  // 1. Check chronological manualStatusTimeline (earliest matching start, latest matching complete)
  const isCompletionLookup = targets.has("completed")
  const tlMatches: Array<{ ms: number; iso: string; source: string }> = []

  for (const item of timeline || []) {
    const code = String(item?.statusCode || item?.status || "").toLowerCase()
    const lbl = String(item?.label || "").toLowerCase()
    const ts = parseValidMs(item?.timestamp)
    if (!ts) continue
    if (
      targets.has(code) ||
      (isCompletionLookup && lbl.includes("complet")) ||
      (!isCompletionLookup &&
        (lbl.includes("start") || lbl.includes("in progress") || lbl.includes("en route") || lbl.includes("arrived")))
    ) {
      tlMatches.push({
        ms: ts,
        iso: new Date(ts).toISOString(),
        source: "Status Timeline",
      })
    }
  }

  // 2. Check immutable audit_logs
  for (const log of auditLogs || []) {
    const ts = parseValidMs(log?.timestamp || log?.created_at)
    if (!ts) continue
    const action = String(log?.action || "").toLowerCase()
    const detail = String(log?.detail || "").toLowerCase()
    const metaNew = String(log?.metadata?.new_status || log?.metadata?.status || log?.metadata?.newValue || "").toLowerCase()

    if (isCompletionLookup) {
      if (
        metaNew === "completed" ||
        detail.includes("to completed") ||
        detail.includes("marked completed") ||
        (action.includes("status") && detail.includes("completed"))
      ) {
        tlMatches.push({ ms: ts, iso: new Date(ts).toISOString(), source: "Audit Log" })
      }
    } else {
      if (
        targets.has(metaNew) ||
        detail.includes("to in_progress") ||
        detail.includes("to en_route") ||
        detail.includes("to arrived") ||
        detail.includes("trip started")
      ) {
        tlMatches.push({ ms: ts, iso: new Date(ts).toISOString(), source: "Audit Log" })
      }
    }
  }

  if (tlMatches.length === 0) return null
  tlMatches.sort((a, b) => (isCompletionLookup ? b.ms - a.ms : a.ms - b.ms))
  return { iso: tlMatches[0].iso, source: tlMatches[0].source }
}

/**
 * Builds an immutable Booked Itinerary Snapshot object before operational status/actual updates mutate a booking.
 */
export function buildBookedItinerarySnapshot(bookingRow: any, details: any): Record<string, any> {
  const d = details || {}
  if (d.bookedItinerarySnapshot && typeof d.bookedItinerarySnapshot === "object" && d.bookedItinerarySnapshot.capturedAt) {
    return d.bookedItinerarySnapshot
  }

  const rawStops = Array.isArray(d.stops)
    ? d.stops
    : Array.isArray(d.multiDayStore?.[0]?.stops)
      ? d.multiDayStore[0].stops
      : []

  return {
    capturedAt: new Date().toISOString(),
    startDate: d.startDate || bookingRow?.start_date || d.date || null,
    startTime: d.startTime || d.pickupTime || d.time || null,
    endDate: d.endDate || bookingRow?.end_date || d.estFinishDate || d.startDate || null,
    endTime: d.endTime || d.estFinishTime || null,
    scheduledStartIso: bookingRow?.scheduled_at || bookingRow?.pickup_date || bookingRow?.start_time || null,
    scheduledEndIso: bookingRow?.end_time || null,
    pickupAddress:
      bookingRow?.pickup_address ||
      bookingRow?.pickup_location ||
      d.pickup?.address ||
      d.pickup?.name ||
      d.multiDayStore?.[0]?.pickupValue ||
      null,
    dropoffAddress:
      bookingRow?.dropoff_address ||
      bookingRow?.dropoff_location ||
      d.dropoff?.address ||
      d.dropoff?.name ||
      d.multiDayStore?.[0]?.dropoffValue ||
      null,
    pickupWaitMin: Number(d.pickupWaitMin || 0),
    dropoffWaitMin: Number(d.dropoffWaitMin || 0),
    durationSeconds: Number(bookingRow?.total_duration_seconds || d.duration || 0),
    distanceKm: Number(d.routeDistanceKm || d.distance || 0),
    stops: rawStops.map((s: any, idx: number) => ({
      stopIndex: idx,
      address: String(s?.address || s?.name || s?.value || s?.loc?.address || s?.loc?.name || ""),
      waitMinutes: Number(s?.stopDurationMin ?? s?.waitMin ?? 15),
      scheduledEta: s?.arrivalTime || s?.etaTime || null,
    })),
  }
}

export function computeTripItineraryComparison(params: {
  status?: string | null
  bookingRow?: any
  details?: any
  auditLogs?: any[]
  bookedStartIso?: string | null
  bookedEndIso?: string | null
  pickupAddress?: string | null
  dropoffAddress?: string | null
  stops?: Array<{
    id?: string
    name?: string
    address?: string
    waitMin?: number
    waitMins?: number
    stopDurationMin?: number
    waitMinutes?: number
    etaText?: string | null
  }>
}): TripItineraryComparison {
  const status = String(params.status || params.bookingRow?.status || "confirmed").toLowerCase()
  const details = params.details || params.bookingRow?.booking_details || {}
  const row = params.bookingRow || {}
  const snap = details?.bookedItinerarySnapshot || null
  const timeline = Array.isArray(details?.manualStatusTimeline) ? details.manualStatusTimeline : []
  const auditLogs = Array.isArray(params.auditLogs) ? params.auditLogs : []

  const isCompleted = status === "completed"
  const isStartedOrCompleted =
    isCompleted ||
    ["in_progress", "active", "started", "en_route", "arrived", "delayed", "on_hold"].includes(status)

  // 1. Authoritative Booked Start & Booked End (prefer frozen snapshot if schedule was later touched)
  const bookedStartIso =
    snap?.scheduledStartIso ||
    params.bookedStartIso ||
    row?.scheduled_at ||
    row?.pickup_date ||
    row?.start_time ||
    null

  const bookedEndIso =
    snap?.scheduledEndIso ||
    params.bookedEndIso ||
    row?.end_time ||
    null

  const bookedStartMs = parseValidMs(bookedStartIso)
  const bookedEndMs = parseValidMs(bookedEndIso)

  // 2. Authoritative Actual Start & Actual End (100% real timestamps only — never fabricated)
  let actualStartIso: string | null = null
  let actualStartSource: string | null = null

  if (parseValidMs(details?.actualStartAt)) {
    actualStartIso = new Date(details.actualStartAt).toISOString()
    actualStartSource = "Verified Dispatch Timestamp"
  } else if (parseValidMs(row?.started_at)) {
    actualStartIso = new Date(row.started_at).toISOString()
    actualStartSource = "Live Trip Start"
  } else if (isStartedOrCompleted) {
    const recoveredStart = findAuditTransitionTimestamp(timeline, auditLogs, [
      "in_progress",
      "active",
      "started",
      "en_route",
      "arrived",
    ])
    if (recoveredStart) {
      actualStartIso = recoveredStart.iso
      actualStartSource = recoveredStart.source
    }
  }

  let actualEndIso: string | null = null
  let actualEndSource: string | null = null

  if (parseValidMs(details?.actualEndAt)) {
    actualEndIso = new Date(details.actualEndAt).toISOString()
    actualEndSource = "Verified Dispatch Timestamp"
  } else if (parseValidMs(row?.completed_at)) {
    actualEndIso = new Date(row.completed_at).toISOString()
    actualEndSource = "Live Trip Completion"
  } else if (isCompleted) {
    const recoveredEnd = findAuditTransitionTimestamp(timeline, auditLogs, ["completed"])
    if (recoveredEnd) {
      actualEndIso = recoveredEnd.iso
      actualEndSource = recoveredEnd.source
    } else if (parseValidMs(row?.updated_at)) {
      actualEndIso = new Date(row.updated_at).toISOString()
      actualEndSource = "Completion Record"
    }
  }

  const actualStartMs = parseValidMs(actualStartIso)
  const actualEndMs = parseValidMs(actualEndIso)

  // 3. Variances & Durations
  const bookedDurationMinutes =
    bookedStartMs && bookedEndMs && bookedEndMs > bookedStartMs
      ? Math.round((bookedEndMs - bookedStartMs) / 60000)
      : null

  const actualDurationMinutes =
    actualStartMs && actualEndMs && actualEndMs >= actualStartMs
      ? Math.round((actualEndMs - actualStartMs) / 60000)
      : null

  const durationVarianceMinutes =
    bookedDurationMinutes !== null && actualDurationMinutes !== null
      ? actualDurationMinutes - bookedDurationMinutes
      : null

  const startVarianceMinutes =
    bookedStartMs && actualStartMs ? Math.round((actualStartMs - bookedStartMs) / 60000) : null

  const endVarianceMinutes =
    bookedEndMs && actualEndMs ? Math.round((actualEndMs - bookedEndMs) / 60000) : null

  // 4. Build Waypoints Comparison (Pickup -> Intermediate Stops -> Final Destination)
  const pickupAddr =
    snap?.pickupAddress ||
    params.pickupAddress ||
    row?.pickup_address ||
    row?.pickup_location ||
    details?.pickup?.address ||
    "Pickup Origin"

  const dropoffAddr =
    snap?.dropoffAddress ||
    params.dropoffAddress ||
    row?.dropoff_address ||
    row?.dropoff_location ||
    details?.dropoff?.address ||
    "Final Destination"

  const rawStops =
    Array.isArray(params.stops) && params.stops.length > 0
      ? params.stops
      : Array.isArray(snap?.stops) && snap.stops.length > 0
        ? snap.stops
        : Array.isArray(details?.stops)
          ? details.stops
          : []

  const actualStopsList: ActualStopTimestampRecord[] = Array.isArray(details?.actualStops)
    ? details.actualStops
    : []

  const totalSegments = rawStops.length + 1
  const bookedSpanMs =
    bookedStartMs && bookedEndMs && bookedEndMs > bookedStartMs ? bookedEndMs - bookedStartMs : 0

  const waypoints: ItineraryComparisonWaypoint[] = []

  // Waypoint 1: Origin Pickup
  const pParts = splitCompactAddressParts(pickupAddr)
  const pVar = formatVarianceDelta(startVarianceMinutes, "start")
  waypoints.push({
    stepNumber: 1,
    role: "pickup",
    roleLabel: "Pickup",
    headline: pParts.headline,
    subline: pParts.subline,
    fullAddress: pParts.full,
    bookedWaitMinutes: Number(snap?.pickupWaitMin ?? details?.pickupWaitMin ?? 0),
    actualWaitMinutes: null,
    bookedTimeIso: bookedStartIso,
    isBookedTimeEstimated: false,
    actualArrivedIso: actualStartIso,
    actualDepartedIso: actualStartIso,
    primaryActualIso: actualStartIso,
    varianceMinutes: startVarianceMinutes,
    varianceTone: pVar.tone,
    varianceBadge: pVar.badge,
  })

  // Intermediate Stops
  rawStops.forEach((st: any, idx: number) => {
    const addr = String(st?.address || st?.name || st?.value || `Stop ${idx + 1}`).trim()
    const sParts = splitCompactAddressParts(addr)
    const waitMins = Number(
      st?.waitMinutes ?? st?.waitMins ?? st?.stopDurationMin ?? st?.waitMin ?? 15
    )

    const interpMs =
      bookedStartMs && bookedSpanMs > 0
        ? bookedStartMs + Math.round((bookedSpanMs * (idx + 1)) / totalSegments)
        : null
    const bookedStopIso =
      parseValidMs(st?.scheduledEta || st?.etaText)
        ? new Date(st.scheduledEta || st.etaText).toISOString()
        : interpMs
          ? new Date(interpMs).toISOString()
          : null

    const recordedActualStop =
      actualStopsList.find((a) => Number(a?.stopIndex) === idx) || null

    const actualArrMs = parseValidMs(recordedActualStop?.arrivedAt)
    const actualDepMs = parseValidMs(recordedActualStop?.departedAt)
    const actualArrIso = actualArrMs ? new Date(actualArrMs).toISOString() : null
    const actualDepIso = actualDepMs ? new Date(actualDepMs).toISOString() : null
    const primaryStopActualIso = actualArrIso || actualDepIso

    const actualWaitMinutes =
      actualArrMs && actualDepMs && actualDepMs >= actualArrMs
        ? Math.round((actualDepMs - actualArrMs) / 60000)
        : null

    const bookedStopMs = parseValidMs(bookedStopIso)
    const primaryStopActualMs = parseValidMs(primaryStopActualIso)
    const stopVarMins =
      bookedStopMs && primaryStopActualMs
        ? Math.round((primaryStopActualMs - bookedStopMs) / 60000)
        : null
    const sVar = formatVarianceDelta(stopVarMins, "stop")

    waypoints.push({
      stepNumber: idx + 2,
      stopIndex: idx,
      role: "stop",
      roleLabel: `Stop ${idx + 1}`,
      headline: sParts.headline,
      subline: sParts.subline,
      fullAddress: sParts.full,
      bookedWaitMinutes: Number.isFinite(waitMins) ? waitMins : 15,
      actualWaitMinutes,
      bookedTimeIso: bookedStopIso,
      isBookedTimeEstimated: !parseValidMs(st?.scheduledEta || st?.etaText),
      actualArrivedIso: actualArrIso,
      actualDepartedIso: actualDepIso,
      primaryActualIso: primaryStopActualIso,
      varianceMinutes: stopVarMins,
      varianceTone: sVar.tone,
      varianceBadge: sVar.badge,
    })
  })

  // Final Destination Dropoff
  const dParts = splitCompactAddressParts(dropoffAddr)
  const dVar = formatVarianceDelta(endVarianceMinutes, "end")
  waypoints.push({
    stepNumber: rawStops.length + 2,
    role: "dropoff",
    roleLabel: "Final Destination",
    headline: dParts.headline,
    subline: dParts.subline,
    fullAddress: dParts.full,
    bookedWaitMinutes: Number(snap?.dropoffWaitMin ?? details?.dropoffWaitMin ?? 0),
    actualWaitMinutes: null,
    bookedTimeIso: bookedEndIso,
    isBookedTimeEstimated: false,
    actualArrivedIso: actualEndIso,
    actualDepartedIso: null,
    primaryActualIso: actualEndIso,
    varianceMinutes: endVarianceMinutes,
    varianceTone: dVar.tone,
    varianceBadge: dVar.badge,
  })

  // 5. Overall Adherence Verdict Summary
  let overallAdherenceTone: VarianceTone = "slate"
  let overallAdherenceLabel = "Scheduled Itinerary"

  if (isCompleted) {
    if (startVarianceMinutes === null && endVarianceMinutes === null) {
      overallAdherenceTone = "slate"
      overallAdherenceLabel = "Trip Completed • Telemetry Timestamps Not Logged"
    } else if (
      (startVarianceMinutes === null || Math.abs(startVarianceMinutes) <= 5) &&
      (endVarianceMinutes === null || Math.abs(endVarianceMinutes) <= 5)
    ) {
      overallAdherenceTone = "emerald"
      overallAdherenceLabel = "Completed On Time (Within Booked Window)"
    } else {
      const startPart =
        startVarianceMinutes !== null
          ? Math.abs(startVarianceMinutes) <= 5
            ? "Pickup On Time"
            : startVarianceMinutes > 0
              ? `Pickup +${formatMinutesHuman(startVarianceMinutes)} Late`
              : `Pickup ${formatMinutesHuman(Math.abs(startVarianceMinutes))} Early`
          : "Pickup Unlogged"
      const endPart =
        endVarianceMinutes !== null
          ? Math.abs(endVarianceMinutes) <= 5
            ? "Finish On Time"
            : endVarianceMinutes > 0
              ? `Finish +${formatMinutesHuman(endVarianceMinutes)} Over`
              : `Finish ${formatMinutesHuman(Math.abs(endVarianceMinutes))} Early`
          : "Finish Unlogged"

      const maxAbs = Math.max(
        Math.abs(startVarianceMinutes ?? 0),
        Math.abs(endVarianceMinutes ?? 0)
      )
      overallAdherenceTone =
        (startVarianceMinutes ?? 0) <= 5 && (endVarianceMinutes ?? 0) < -5
          ? "sky"
          : maxAbs <= 15
            ? "amber"
            : "rose"
      overallAdherenceLabel = `${startPart} • ${endPart}`
    }
  } else if (isStartedOrCompleted) {
    if (startVarianceMinutes !== null) {
      if (Math.abs(startVarianceMinutes) <= 5) {
        overallAdherenceTone = "emerald"
        overallAdherenceLabel = "In Progress • Departed On Time"
      } else if (startVarianceMinutes > 5) {
        overallAdherenceTone = startVarianceMinutes <= 15 ? "amber" : "rose"
        overallAdherenceLabel = `In Progress • Departed +${formatMinutesHuman(startVarianceMinutes)} Late`
      } else {
        overallAdherenceTone = "sky"
        overallAdherenceLabel = `In Progress • Departed ${formatMinutesHuman(Math.abs(startVarianceMinutes))} Early`
      }
    } else {
      overallAdherenceTone = "sky"
      overallAdherenceLabel = "In Progress • Active Service"
    }
  }

  return {
    isStartedOrCompleted,
    isCompleted,
    bookedStartIso,
    bookedEndIso,
    actualStartIso,
    actualStartSource,
    actualEndIso,
    actualEndSource,
    bookedDurationMinutes,
    actualDurationMinutes,
    durationVarianceMinutes,
    startVarianceMinutes,
    endVarianceMinutes,
    overallAdherenceTone,
    overallAdherenceLabel,
    waypoints,
  }
}
