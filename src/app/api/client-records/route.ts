import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveVerifiedUserFromCookiesOrHeader } from '@/lib/auth/clientSession'
import { resolveBookingLifecycleState } from '@/lib/schedule-utils'
import {
  previewBookingPolicyOutcome,
  applyClientCreditAndGovernanceLedger,
} from '@/lib/client-policy-settlement'
import {
  normalizeAssignedDriver,
  normalizeAssignedVehicle,
  type AssignedDriverInfo,
  type AssignedVehicleInfo,
} from '@/lib/assigned-fleet-info'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let cachedStatusIds: { completed?: string; cancelled?: string; fetchedAt: number } | null = null
let lastGlobalElapsedSweepAt = 0

async function getBookingStatusIds(adminClient: any): Promise<{ completed?: string; cancelled?: string }> {
  if (cachedStatusIds && Date.now() - cachedStatusIds.fetchedAt < 10 * 60_000) {
    return cachedStatusIds
  }
  try {
    const { data } = await adminClient
      .from('booking_statuses')
      .select('id, code')
      .in('code', ['completed', 'cancelled'])
    const map: { completed?: string; cancelled?: string; fetchedAt: number } = { fetchedAt: Date.now() }
    for (const row of Array.isArray(data) ? data : []) {
      if (row?.code === 'completed') map.completed = String(row.id)
      if (row?.code === 'cancelled') map.cancelled = String(row.id)
    }
    cachedStatusIds = map
    return map
  } catch {
    return {}
  }
}

async function runThrottledElapsedBookingsSweep(adminClient: any): Promise<void> {
  const now = Date.now()
  if (now - lastGlobalElapsedSweepAt < 60_000) return
  lastGlobalElapsedSweepAt = now
  try {
    await Promise.race([
      adminClient.rpc('auto_close_elapsed_bookings'),
      new Promise((resolve) => setTimeout(resolve, 600)),
    ])
  } catch {}
}

async function enrichBookingsWithAssignedAssets(adminClient: any, rows: any[]): Promise<any[]> {
  if (!Array.isArray(rows) || rows.length === 0) return rows

  try {
    const bookingIds = Array.from(
      new Set(
        rows
          .map((r) => String(r?.id || '').trim())
          .filter((id) => UUID_RE.test(id))
      )
    )
    const tourScheduleIds = Array.from(
      new Set(
        rows
          .map((r) => String(r?.tour_schedule_id || r?.booking_details?.tourScheduleId || '').trim())
          .filter((id) => UUID_RE.test(id))
      )
    )

    const [daRes, tourDaRes] = await Promise.all([
      bookingIds.length > 0
        ? adminClient
            .from('dispatch_assignments')
            .select('id, booking_id, vehicle_id, driver_id, status, created_at')
            .in('booking_id', bookingIds)
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [] }),
      tourScheduleIds.length > 0
        ? adminClient
            .from('tour_day_assignments')
            .select('tour_schedule_id, day_number, vehicle_id, driver_id, dispatch_units')
            .in('tour_schedule_id', tourScheduleIds)
            .order('day_number', { ascending: true })
        : Promise.resolve({ data: [] }),
    ])

    const daByBookingId = new Map<string, any[]>()
    for (const da of Array.isArray(daRes?.data) ? daRes.data : []) {
      const bId = String(da?.booking_id || '')
      if (!bId) continue
      const list = daByBookingId.get(bId) || []
      list.push(da)
      daByBookingId.set(bId, list)
    }

    const tourDaByScheduleId = new Map<string, any[]>()
    for (const tda of Array.isArray(tourDaRes?.data) ? tourDaRes.data : []) {
      const sId = String(tda?.tour_schedule_id || '')
      if (!sId) continue
      const list = tourDaByScheduleId.get(sId) || []
      list.push(tda)
      tourDaByScheduleId.set(sId, list)
    }

    const vehicleIdSet = new Set<string>()
    const driverIdSet = new Set<string>()

    const addVehId = (val: unknown) => {
      const v = String(val || '').trim()
      if (UUID_RE.test(v)) vehicleIdSet.add(v)
    }
    const addDrvId = (val: unknown) => {
      const d = String(val || '').trim()
      if (UUID_RE.test(d)) driverIdSet.add(d)
    }

    for (const row of rows) {
      if (!row) continue
      const bd = row.booking_details && typeof row.booking_details === 'object' ? row.booking_details : {}
      addVehId(row.vehicle_id)
      addVehId(bd.assignedVehicleId)
      if (Array.isArray(bd.secondaryVehicleIds)) bd.secondaryVehicleIds.forEach(addVehId)

      addDrvId(row.driver_id)
      addDrvId(bd.assignedDriverId)
      if (Array.isArray(bd.secondaryDriverIds)) bd.secondaryDriverIds.forEach(addDrvId)

      const das = daByBookingId.get(String(row.id || '')) || []
      for (const da of das) {
        addVehId(da.vehicle_id)
        addDrvId(da.driver_id)
      }

      const schedId = String(row.tour_schedule_id || bd.tourScheduleId || '').trim()
      if (schedId) {
        for (const tda of tourDaByScheduleId.get(schedId) || []) {
          addVehId(tda.vehicle_id)
          addDrvId(tda.driver_id)
          if (Array.isArray(tda.dispatch_units)) {
            for (const u of tda.dispatch_units) {
              addVehId(u?.vehicle_id)
              addDrvId(u?.driver_id)
            }
          }
        }
      }
    }

    const [vehRes, drvRes] = await Promise.all([
      vehicleIdSet.size > 0
        ? adminClient
            .from('vehicles')
            .select('id, name, make, model, series, year, type, license_plate, pax_capacity, color')
            .in('id', Array.from(vehicleIdSet))
        : Promise.resolve({ data: [] }),
      driverIdSet.size > 0
        ? adminClient
            .from('drivers')
            .select('id, first_name, last_name, full_name, license_class, rating')
            .in('id', Array.from(driverIdSet))
        : Promise.resolve({ data: [] }),
    ])

    const vehicleMap = new Map<string, any>()
    for (const v of Array.isArray(vehRes?.data) ? vehRes.data : []) {
      if (v?.id) vehicleMap.set(String(v.id), v)
    }

    const driverMap = new Map<string, any>()
    for (const d of Array.isArray(drvRes?.data) ? drvRes.data : []) {
      if (d?.id) driverMap.set(String(d.id), d)
    }

    return rows.map((row) => {
      if (!row) return row
      const bd = row.booking_details && typeof row.booking_details === 'object' ? row.booking_details : {}
      const orderedVehIds: string[] = []
      const orderedDrvIds: string[] = []

      const pushUniqueVeh = (val: unknown) => {
        const v = String(val || '').trim()
        if (UUID_RE.test(v) && !orderedVehIds.includes(v)) orderedVehIds.push(v)
      }
      const pushUniqueDrv = (val: unknown) => {
        const d = String(val || '').trim()
        if (UUID_RE.test(d) && !orderedDrvIds.includes(d)) orderedDrvIds.push(d)
      }

      pushUniqueVeh(row.vehicle_id)
      pushUniqueVeh(bd.assignedVehicleId)
      pushUniqueDrv(row.driver_id)
      pushUniqueDrv(bd.assignedDriverId)

      for (const da of daByBookingId.get(String(row.id || '')) || []) {
        pushUniqueVeh(da.vehicle_id)
        pushUniqueDrv(da.driver_id)
      }

      if (Array.isArray(bd.secondaryVehicleIds)) bd.secondaryVehicleIds.forEach(pushUniqueVeh)
      if (Array.isArray(bd.secondaryDriverIds)) bd.secondaryDriverIds.forEach(pushUniqueDrv)

      const schedId = String(row.tour_schedule_id || bd.tourScheduleId || '').trim()
      if (schedId) {
        for (const tda of tourDaByScheduleId.get(schedId) || []) {
          pushUniqueVeh(tda.vehicle_id)
          pushUniqueDrv(tda.driver_id)
          if (Array.isArray(tda.dispatch_units)) {
            for (const u of tda.dispatch_units) {
              pushUniqueVeh(u?.vehicle_id)
              pushUniqueDrv(u?.driver_id)
            }
          }
        }
      }

      const fallbackPax = Number(row.passengers ?? bd.passengers ?? bd.option?.totalSeats ?? 0)
      const fallbackType = String(row.vehicle_type || bd.option?.label || '')

      const assignedVehicles: AssignedVehicleInfo[] = orderedVehIds
        .map((id) => normalizeAssignedVehicle(vehicleMap.get(id), fallbackPax, fallbackType))
        .filter((v): v is AssignedVehicleInfo => Boolean(v))

      if (assignedVehicles.length === 0 && (bd.assignedVehicle || bd.vehicle)) {
        const snap = normalizeAssignedVehicle(bd.assignedVehicle || bd.vehicle, fallbackPax, fallbackType)
        if (snap) assignedVehicles.push(snap)
      }

      const assignedDrivers: AssignedDriverInfo[] = orderedDrvIds
        .map((id) => normalizeAssignedDriver(driverMap.get(id), { includePhone: false }))
        .filter((d): d is AssignedDriverInfo => Boolean(d))

      if (assignedDrivers.length === 0 && (bd.driver || bd.assignedDriverName)) {
        const snap = normalizeAssignedDriver(
          bd.driver || { full_name: bd.assignedDriverName },
          { includePhone: false }
        )
        if (snap) assignedDrivers.push(snap)
      }

      return {
        ...row,
        assigned_vehicles: assignedVehicles,
        assigned_drivers: assignedDrivers,
        primary_vehicle: assignedVehicles[0] || null,
        primary_driver: assignedDrivers[0] || null,
      }
    })
  } catch {
    return rows
  }
}

async function autoCompleteElapsedBookingsIfNeeded(adminClient: any, rows: any[]): Promise<any[]> {
  if (!Array.isArray(rows) || rows.length === 0) return rows
  const nowMs = Date.now()
  const graceMs = 15 * 60 * 1000 // 15 min post-finish grace before DB auto-heal
  const unfulfilledExpireMs = 24 * 60 * 60 * 1000 // 24h post-window unfulfilled auto-expiry
  const toHealItems: Array<{
    id: string
    nextStatus: 'completed' | 'cancelled'
    endIso: string
    nextDetails?: Record<string, any>
  }> = []

  const normalized = rows.map((r) => {
    if (!r) return r
    const st = String(r.status || '').toLowerCase()
    const ref = String(r.booking_ref || r.booking_details?.ref || '').toUpperCase()
    const isQuote = st === 'quotation' || ref.startsWith('QTE-') || ref.startsWith('Q-') || ref.startsWith('TH-Q-')
    if (isQuote || st === 'completed' || st === 'cancelled' || st === 'canceled' || st === 'no_show') {
      return r
    }
    const lifecycle = resolveBookingLifecycleState(r, r.booking_details, nowMs)
    if (lifecycle.category === 'completed' && lifecycle.isPastWindow && lifecycle.endMs > 0 && nowMs - lifecycle.endMs >= graceMs) {
      const endIso = new Date(lifecycle.endMs).toISOString()
      const wasAssignedOrStarted = Boolean(
        r.assigned_operator_id ||
          r.vehicle_id ||
          r.driver_id ||
          r.started_at ||
          r.booking_details?.assignedVehicleId ||
          r.booking_details?.assignedDriverId
      )
      if (!wasAssignedOrStarted && nowMs - lifecycle.endMs >= unfulfilledExpireMs) {
        const nextDetails = {
          ...(r.booking_details && typeof r.booking_details === 'object' ? r.booking_details : {}),
          customStatusLabel: 'Expired / Unfulfilled',
          customStatusCategory: 'cancelled',
          customStatusColor: 'rose',
          autoExpiredAt: new Date(nowMs).toISOString(),
        }
        toHealItems.push({ id: r.id, nextStatus: 'cancelled', endIso, nextDetails })
        return {
          ...r,
          status: 'cancelled',
          cancelled_at: r.cancelled_at || new Date(nowMs).toISOString(),
          booking_details: nextDetails,
        }
      }
      toHealItems.push({ id: r.id, nextStatus: 'completed', endIso })
      return {
        ...r,
        status: 'completed',
        completed_at: r.completed_at || endIso,
      }
    }
    return r
  })

  if (toHealItems.length > 0) {
    const statusIds = await getBookingStatusIds(adminClient)
    await Promise.race([
      Promise.allSettled(
        toHealItems.map((item) =>
          adminClient
            .from('bookings')
            .update(
              item.nextStatus === 'cancelled'
                ? {
                    status: 'cancelled',
                    ...(statusIds.cancelled ? { status_id: statusIds.cancelled } : {}),
                    cancelled_at: new Date(nowMs).toISOString(),
                    ...(item.nextDetails ? { booking_details: item.nextDetails } : {}),
                  }
                : {
                    status: 'completed',
                    ...(statusIds.completed ? { status_id: statusIds.completed } : {}),
                    completed_at: item.endIso,
                  }
            )
            .eq('id', item.id)
        )
      ),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]).catch(() => {})
  }

  return enrichBookingsWithAssignedAssets(adminClient, normalized)
}

export async function GET(request: NextRequest) {
  const mode = (request.nextUrl.searchParams.get('mode') || 'quotations').toLowerCase()
  const refsParam = request.nextUrl.searchParams.get('refs') || ''
  const lookupRef = (request.nextUrl.searchParams.get('lookupRef') || '').trim().toUpperCase()
  const singleId = (request.nextUrl.searchParams.get('id') || '').trim()

  const guestRefs = refsParam
    .split(',')
    .map((r) => r.trim())
    .filter((r) => /^[A-Z0-9_-]{4,24}$/i.test(r))
    .slice(0, 40)

  let verifiedUser: any = null
  try {
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get('authorization')
    )
    verifiedUser = resolved?.user || null
  } catch {}

  const adminClient = createAdminClient()
  await runThrottledElapsedBookingsSweep(adminClient)

  // Single-UUID or Single-PNR booking/quotation hydration (e.g. /booking-success/[id] or ?quote=<uuid> or ?quote_ref=QTE-...)
  if (singleId) {
    const isUuid = /^[0-9a-f-]{36}$/i.test(singleId)
    const cleanRef = singleId.trim().toUpperCase()
    let data: any = null
    let error: any = null

    if (isUuid) {
      const res = await (adminClient as any)
        .from('bookings')
        .select('*, operator:assigned_operator_id(company_name, phone_number)')
        .eq('id', singleId)
        .limit(1)
        .maybeSingle()
      data = res.data
      error = res.error
    } else {
      const resPrimary = await (adminClient as any)
        .from('bookings')
        .select('*, operator:assigned_operator_id(company_name, phone_number)')
        .ilike('booking_ref', cleanRef)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      data = resPrimary.data
      error = resPrimary.error

      if (!data) {
        const resAlt = await (adminClient as any)
          .from('bookings')
          .select('*, operator:assigned_operator_id(company_name, phone_number)')
          .or(`booking_details->>ref.ilike.${cleanRef},booking_details->>quotation_ref.ilike.${cleanRef}`)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (resAlt.data) {
          data = resAlt.data
          error = null
        }
      }
    }

    if (error || !data) {
      return NextResponse.json({ found: false, error: error?.message || 'Not found' }, { status: 200 })
    }

    const uid = verifiedUser?.id || null
    let userOrgId: string | null = verifiedUser?.user_metadata?.organization_id || null
    let ownerFullName: string | null =
      verifiedUser?.user_metadata?.full_name ||
      verifiedUser?.user_metadata?.name ||
      null

    const profileLookupId = data.user_id || data.customer_id || uid
    if (profileLookupId) {
      try {
        const { data: prof } = await (adminClient as any)
          .from('profiles')
          .select('full_name, first_name, last_name, email, preferences')
          .eq('id', profileLookupId)
          .maybeSingle()
        if (prof) {
          if (!userOrgId && profileLookupId === uid) {
            userOrgId = prof?.preferences?.organizationId || null
          }
          const resolvedProfName =
            prof.full_name ||
            `${prof.first_name || ''} ${prof.last_name || ''}`.trim() ||
            null
          if (resolvedProfName) ownerFullName = resolvedProfName
        }
      } catch {}
    }

    const rowRef = String(
      data.booking_ref || data.booking_details?.ref || data.booking_details?.quotation_ref || ''
    ).toUpperCase()
    const isDirectRefLookup = !isUuid && rowRef === cleanRef
    const isGuestRefMatch = rowRef && guestRefs.some((r) => r.toUpperCase() === rowRef)
    const isUnclaimedGuestRecord = !data.customer_id && !data.user_id
    const isAuthorizedOwner =
      Boolean(
        uid &&
          (data.customer_id === uid ||
            data.user_id === uid ||
            (userOrgId && (data.customer_id === userOrgId || data.user_id === userOrgId)))
      ) ||
      isDirectRefLookup ||
      isGuestRefMatch ||
      isUnclaimedGuestRecord

    if (!isAuthorizedOwner) {
      return NextResponse.json({ found: false, error: 'Unauthorized' }, { status: 403 })
    }

    const [healedSingle] = await autoCompleteElapsedBookingsIfNeeded(adminClient, [data])
    return NextResponse.json(
      {
        found: true,
        record: {
          ...healedSingle,
          resolved_passenger_name: ownerFullName || healedSingle.booking_details?.userEmail || null,
        },
      },
      { status: 200 }
    )
  }

  // Optional single-reference lookup for guest booking search
  if (lookupRef) {
    let { data, error } = await (adminClient as any)
      .from('bookings')
      .select('*, operator:assigned_operator_id(company_name, phone_number)')
      .ilike('booking_ref', lookupRef)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!data && !error) {
      const alt = await (adminClient as any)
        .from('bookings')
        .select('*, operator:assigned_operator_id(company_name, phone_number)')
        .or(`booking_details->>ref.ilike.${lookupRef},booking_details->>quotation_ref.ilike.${lookupRef}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      data = alt.data
    }

    if (error) {
      return NextResponse.json({ found: false, error: error.message }, { status: 200 })
    }
    const healedLookup = data
      ? (await autoCompleteElapsedBookingsIfNeeded(adminClient, [data]))[0]
      : null
    return NextResponse.json({ found: Boolean(healedLookup), record: healedLookup || null }, { status: 200 })
  }

  const userId = verifiedUser?.id || null
  let orgId: string | null = verifiedUser?.user_metadata?.organization_id || null

  if (userId && !orgId) {
    try {
      const { data: prof } = await (adminClient as any)
        .from('profiles')
        .select('preferences')
        .eq('id', userId)
        .maybeSingle()
      orgId = prof?.preferences?.organizationId || null
    } catch {}
  }

  if (!userId && guestRefs.length === 0) {
    return NextResponse.json({ authenticated: false, records: [] }, { status: 200 })
  }

  try {
    let query = (adminClient as any)
      .from('bookings')
      .select('*, operator:assigned_operator_id(company_name, phone_number)')
      .order('created_at', { ascending: false })
      .limit(100)

    const ownershipClauses: string[] = []
    if (userId) {
      ownershipClauses.push(`customer_id.eq.${userId}`, `user_id.eq.${userId}`)
    }
    if (orgId && orgId !== userId && /^[0-9a-f-]{36}$/i.test(orgId)) {
      ownershipClauses.push(`customer_id.eq.${orgId}`, `user_id.eq.${orgId}`)
    }
    if (guestRefs.length > 0) {
      ownershipClauses.push(`booking_ref.in.(${guestRefs.join(',')})`)
    }

    if (ownershipClauses.length > 0) {
      query = query.or(ownershipClauses.join(','))
    }

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ authenticated: Boolean(userId), records: [], error: error.message }, { status: 200 })
    }

    const rows: any[] = await autoCompleteElapsedBookingsIfNeeded(
      adminClient,
      Array.isArray(data) ? data : []
    )
    const filtered = rows.filter((r) => {
      const st = String(r.status || '').toLowerCase()
      const ref = String(r.booking_ref || r.booking_details?.ref || '').toUpperCase()
      const isQuote =
        st === 'quotation' ||
        (st !== 'confirmed' &&
          st !== 'pending' &&
          st !== 'in_progress' &&
          st !== 'completed' &&
          (ref.startsWith('QTE-') || ref.startsWith('Q-') || ref.startsWith('TH-Q-') || ref.startsWith('TH-P-')))
      return mode === 'quotations' ? isQuote : !isQuote
    })

    return NextResponse.json(
      {
        authenticated: Boolean(userId),
        userId,
        records: filtered,
      },
      { status: 200 }
    )
  } catch (err: any) {
    return NextResponse.json(
      { authenticated: Boolean(userId), records: [], error: err?.message || 'Unexpected error' },
      { status: 200 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()
    const bookingId = String(body?.bookingId || '').trim()
    const action = String(body?.action || '').trim()

    if (!bookingId || action !== 'cancel') {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get('authorization')
    )
    const userId = resolved?.user?.id

    const adminClient = createAdminClient()
  await runThrottledElapsedBookingsSweep(adminClient)
    const { data: existing } = await (adminClient as any)
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .maybeSingle()

    if (!existing) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    }

    // Verify ownership (either authenticated owner or matching guest reference)
    const guestRef = String(body?.bookingRef || '').trim().toUpperCase()
    const isOwner =
      (userId && (existing.customer_id === userId || existing.user_id === userId)) ||
      (guestRef && String(existing.booking_ref || '').toUpperCase() === guestRef)

    if (!isOwner) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const currentStatus = String(existing.status || '').toLowerCase()
    if (currentStatus === 'cancelled' || currentStatus === 'canceled') {
      return NextResponse.json({ error: 'This trip is already cancelled.' }, { status: 409 })
    }
    if (currentStatus === 'completed' || currentStatus === 'in_progress') {
      return NextResponse.json(
        { error: `Cannot cancel a trip that is already ${currentStatus.replace('_', ' ')}.` },
        { status: 409 }
      )
    }

    const rawReason = String(body?.reason || '').trim()
    const reasonCode = String(body?.reasonCode || '').trim()
    const customReason = body?.customReason ? String(body.customReason).trim() : null
    if (!rawReason || (reasonCode === 'other' && (!customReason || customReason.length < 3))) {
      return NextResponse.json(
        { error: 'Please select or enter a valid reason to cancel this trip.' },
        { status: 400 }
      )
    }

    const { outcome } = await previewBookingPolicyOutcome({
      adminClient,
      booking: existing,
      eventType: 'cancellation',
    })

    if (outcome.blockedByCutoff) {
      return NextResponse.json(
        { error: outcome.cutoffMessage || 'Cancellation blocked by pickup cutoff window', settlement: outcome },
        { status: 409 }
      )
    }

    const nowIso = new Date().toISOString()
    const actorName =
      resolved?.user?.user_metadata?.full_name ||
      resolved?.user?.email ||
      existing.booking_details?.passengerName ||
      existing.booking_details?.contact?.firstName ||
      'Client'

    const ownerId = existing.user_id || existing.customer_id || userId || null
    const { creditVoucherId } = await applyClientCreditAndGovernanceLedger({
      adminClient,
      ownerId,
      booking: existing,
      outcome,
    })

    const prevDetails = ((existing.booking_details as any) || {})
    const supersededOperatorRequests = Array.isArray(prevDetails.operatorChangeRequests)
      ? prevDetails.operatorChangeRequests.map((req: any) =>
          req?.state === 'pending'
            ? {
                ...req,
                state: 'rejected',
                decidedAt: nowIso,
                decidedByName: actorName,
                decidedByRole: 'Client (Trip Cancelled)',
                decisionNote: `Automatically closed because client cancelled trip (${rawReason}).`,
              }
            : req
        )
      : undefined

    const nextDetails = {
      ...prevDetails,
      customStatusLabel: null,
      customStatusCategory: null,
      ...(supersededOperatorRequests ? { operatorChangeRequests: supersededOperatorRequests } : {}),
      cancellationInfo: {
        reason: rawReason,
        reasonCode: reasonCode || 'predefined',
        reasonLabel: String(body?.reasonLabel || rawReason),
        customReason,
        cancelledBy: 'client',
        cancelledByName: actorName,
        cancelledAt: nowIso,
      },
      policySettlement: {
        ...outcome,
        creditVoucherId,
        settledAt: nowIso,
        reason: rawReason,
        reasonCode: reasonCode || 'predefined',
      },
    }

    const statusIds = await getBookingStatusIds(adminClient)
    const { error: updErr } = await (adminClient as any)
      .from('bookings')
      .update({
        status: 'cancelled',
        ...(statusIds.cancelled ? { status_id: statusIds.cancelled } : {}),
        cancelled_at: nowIso,
        booking_details: nextDetails,
      })
      .eq('id', bookingId)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    try {
      await (adminClient as any).from('audit_logs').insert({
        user_id: userId || null,
        actor: actorName,
        actor_name: actorName,
        platform: 'Client Portal',
        action: 'CLIENT_TRIP_CANCELLED_WITH_POLICY',
        entity_type: 'booking',
        entity_id: existing.id,
        target_id: existing.id,
        detail: `Reason: ${rawReason} • ${outcome.matchedTierName} • ${outcome.summaryDetail}`,
        metadata: {
          booking_id: existing.id,
          booking_ref: existing.booking_ref,
          actor_role: 'Client',
          cancellation_reason: rawReason,
          cancellation_reason_code: reasonCode || 'predefined',
          policy_settlement: nextDetails.policySettlement,
        },
      })

      if (existing.assigned_operator_id) {
        await (adminClient as any).from('operator_notifications').insert({
          operator_id: existing.assigned_operator_id,
          operator_name: `Trip #${existing.booking_ref || existing.id}`,
          type: 'booking_cancelled',
          status: 'pending',
          read: false,
          payload: {
            message: `Trip #${existing.booking_ref || ''} was cancelled by client (${actorName}). Reason: ${rawReason}`,
            booking_id: existing.id,
            booking_ref: existing.booking_ref,
            cancellation_reason: rawReason,
            action_url: `/bookings/${existing.id}`,
          },
        })
      }
    } catch {}

    return NextResponse.json(
      {
        success: true,
        settlement: nextDetails.policySettlement,
        cancellationInfo: nextDetails.cancellationInfo,
      },
      { status: 200 }
    )
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to update booking' }, { status: 500 })
  }
}

