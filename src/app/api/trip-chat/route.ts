import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveVerifiedUserFromCookiesOrHeader } from '@/lib/auth/clientSession'

export const dynamic = 'force-dynamic'

const CHAT_ENGINE_URL =
  process.env.CHAT_ENGINE_URL ||
  (process.env.KUBERNETES_SERVICE_HOST ? 'http://chat-engine:4080' : 'http://localhost:4080')

function scrubPiiText(text: string): { cleanText: string; hasPii: boolean } {
  if (text.includes('[VOIP_CALL]') && text.includes('[/VOIP_CALL]')) {
    return { cleanText: text, hasPii: false }
  }
  const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}\b/g
  const creditCardRegex = /\b(?:\d[ -]*?){13,16}\b/g
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g

  let hasPii = false
  let clean = text

  if (creditCardRegex.test(clean)) {
    hasPii = true
    clean = clean.replace(creditCardRegex, '[REDACTED_CARD]')
  }
  if (emailRegex.test(clean)) {
    hasPii = true
    clean = clean.replace(emailRegex, '[REDACTED_EMAIL]')
  }
  if (phoneRegex.test(clean)) {
    const matches = clean.match(phoneRegex)
    if (matches && matches.some((m) => m.replace(/\D/g, '').length >= 8)) {
      hasPii = true
      clean = clean.replace(phoneRegex, (m) =>
        m.replace(/\D/g, '').length >= 8 ? '[REDACTED_PHONE]' : m
      )
    }
  }
  return { cleanText: clean, hasPii }
}

function resolveGeoInfo(countryCode?: string | null, pickup?: string | null, dropoff?: string | null) {
  const code = String(countryCode || '').toUpperCase()
  const combined = `${pickup || ''} ${dropoff || ''}`.toLowerCase()

  if (code === 'AE' || combined.includes('emirates') || combined.includes('uae') || combined.includes('abu dhabi') || combined.includes('dubai')) {
    return {
      country: 'United Arab Emirates',
      countryCode: 'AE',
      countryFlag: '🇦🇪',
      region: combined.includes('abu dhabi') || combined.includes('reem') || combined.includes('yas') || combined.includes('auh') ? 'Abu Dhabi' : 'Dubai',
    }
  }
  if (code === 'MA' || combined.includes('morocco') || combined.includes('maroc') || combined.includes('casablanca') || combined.includes('rabat') || combined.includes('marrakech')) {
    return {
      country: 'Morocco',
      countryCode: 'MA',
      countryFlag: '🇲🇦',
      region: combined.includes('rabat') ? 'Rabat-Salé-Kénitra' : combined.includes('marrakech') ? 'Marrakech-Safi' : 'Casablanca-Settat',
    }
  }
  if (code === 'US' || combined.includes('united states') || combined.includes('usa') || combined.includes('washington') || combined.includes('new york')) {
    return {
      country: 'United States',
      countryCode: 'US',
      countryFlag: '🇺🇸',
      region: combined.includes('new york') ? 'New York' : combined.includes('california') ? 'California' : 'District of Columbia',
    }
  }
  if (code === 'SA' || combined.includes('saudi') || combined.includes('riyadh') || combined.includes('jeddah')) {
    return {
      country: 'Saudi Arabia',
      countryCode: 'SA',
      countryFlag: '🇸🇦',
      region: combined.includes('jeddah') || combined.includes('makkah') ? 'Makkah Province' : 'Riyadh Province',
    }
  }
  return {
    country: 'Spain',
    countryCode: 'ES',
    countryFlag: '🇪🇸',
    region: combined.includes('madrid') ? 'Comunidad de Madrid' : combined.includes('barcelona') ? 'Cataluña' : 'Andalusia',
  }
}

async function resolveBookingAndClientContext(request: NextRequest, rawBookingId: string) {
  const admin = createAdminClient() as any
  const resolvedAuth = await resolveVerifiedUserFromCookiesOrHeader(
    request.cookies.getAll(),
    request.headers.get('authorization')
  )

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawBookingId)
  let query = admin.from('bookings').select('*')
  query = isUuid ? query.eq('id', rawBookingId) : query.eq('booking_ref', rawBookingId.toUpperCase())
  const { data: booking } = await query.maybeSingle()

  if (!booking) {
    return { error: 'Trip not found', status: 404 }
  }

  // Fetch client profile (either authenticated user or booking owner)
  const targetUserId = resolvedAuth?.user?.id || booking.user_id
  let profile: any = null
  if (targetUserId) {
    const { data: prof } = await admin
      .from('profiles')
      .select('id, full_name, email, phone, phone_number, role, preferences, status')
      .eq('id', targetUserId)
      .maybeSingle()
    profile = prof
  }

  // Fetch assigned operator & driver if present
  let operatorCompany: any = null
  if (booking.assigned_operator_id) {
    const { data: comp } = await admin
      .from('company_profiles')
      .select('id, company_name, country, phone_number, support_contact')
      .eq('id', booking.assigned_operator_id)
      .maybeSingle()
    operatorCompany = comp
  }

  let assignedDriver: any = null
  if (booking.driver_id) {
    const { data: drv } = await admin
      .from('drivers')
      .select('id, first_name, last_name, phone, email, license_class, type')
      .eq('id', booking.driver_id)
      .maybeSingle()
    assignedDriver = drv
  }

  const details = (booking.booking_details && typeof booking.booking_details === 'object')
    ? booking.booking_details
    : {}

  const contactNameFromDetails = details?.contact?.firstName
    ? `${details.contact.firstName} ${details.contact.lastName || ''}`.trim()
    : null

  const clientName =
    profile?.full_name ||
    resolvedAuth?.user?.user_metadata?.full_name ||
    contactNameFromDetails ||
    (profile?.email ? profile.email.split('@')[0] : null) ||
    (resolvedAuth?.user?.email ? resolvedAuth.user.email.split('@')[0] : null) ||
    'Client Principal'

  const clientEmail =
    profile?.email ||
    resolvedAuth?.user?.email ||
    details?.contact?.email ||
    ''

  const clientPhone =
    profile?.phone ||
    profile?.phone_number ||
    resolvedAuth?.user?.user_metadata?.phone ||
    details?.contact?.phone ||
    ''

  const clientType =
    profile?.preferences?.clientType ||
    resolvedAuth?.user?.user_metadata?.client_type ||
    (details?.company ? 'Corporate' : 'Corporate Client')

  const clientCompany =
    details?.company ||
    details?.billing?.company ||
    profile?.preferences?.companyName ||
    resolvedAuth?.user?.user_metadata?.company_name ||
    (String(clientType).toLowerCase().includes('corp') ? `${clientName} Corporate Account` : 'Individual Account')

  const clientRoleBadge = String(clientType).toLowerCase().includes('gov')
    ? 'Government Client'
    : String(clientType).toLowerCase().includes('corp')
      ? 'Corporate Client'
      : 'Primary Passenger'

  const canonicalRoomId = String(booking.booking_ref || booking.id).trim()
  const geo = resolveGeoInfo(
    booking.country_code || details?.countryCode,
    booking.pickup_location || details?.pickup?.address,
    booking.dropoff_location || details?.dropoff?.address
  )

  return {
    admin,
    booking,
    canonicalRoomId,
    resolvedAuth,
    currentUser: {
      id: resolvedAuth?.user?.id || booking.user_id || `client_${canonicalRoomId}`,
      name: clientName,
      email: clientEmail,
      phone: clientPhone,
      company: clientCompany,
      role: clientRoleBadge,
      portal: 'client' as const,
    },
    tripContext: {
      bookingId: booking.id,
      bookingRef: canonicalRoomId,
      status: booking.status,
      pickup: booking.pickup_location || details?.pickup?.address || 'Scheduled Origin',
      dropoff: booking.dropoff_location || details?.dropoff?.address || 'Scheduled Destination',
      country: geo.country,
      countryCode: geo.countryCode,
      countryFlag: geo.countryFlag,
      region: geo.region,
      operatorName: operatorCompany?.company_name || details?.operatorName || null,
      operatorSupportContact: operatorCompany?.support_contact || null,
      driverName: assignedDriver ? `${assignedDriver.first_name || ''} ${assignedDriver.last_name || ''}`.trim() : null,
      driverRole: assignedDriver ? 'Assigned Chauffeur' : operatorCompany ? 'Fleet Operations Desk' : '24/7 Operations & Dispatch Desk',
    },
  }
}

export async function GET(request: NextRequest) {
  try {
    const bookingId = String(request.nextUrl.searchParams.get('bookingId') || '').trim()
    if (!bookingId) {
      return NextResponse.json({ error: 'bookingId is required' }, { status: 400 })
    }

    const ctx = await resolveBookingAndClientContext(request, bookingId)
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    }

    const { admin, booking, canonicalRoomId, currentUser, tripContext } = ctx
    const roomKeys = Array.from(new Set([canonicalRoomId, String(booking.id)]))

    const { data: rows, error } = await admin
      .from('chat_messages')
      .select('*')
      .in('booking_id', roomKeys)
      .order('created_at', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const rawMessages: any[] = Array.isArray(rows) ? rows : []

    // Mark incoming messages from operator or superadmin as viewed
    const unreadIncomingIds = rawMessages
      .filter((m) => {
        const portal = String(m.sender_portal || '').toLowerCase()
        const role = String(m.role || '').toLowerCase()
        const isFromClient =
          portal === 'client' ||
          (!portal && !m.is_self && (role.includes('client') || role.includes('passenger') || role.includes('corporate')))
        return !isFromClient && m.status !== 'viewed'
      })
      .map((m) => m.id)

    if (unreadIncomingIds.length > 0) {
      const nowIso = new Date().toISOString()
      await admin
        .from('chat_messages')
        .update({
          status: 'viewed',
          viewed_at: nowIso,
          viewed_by_name: currentUser.name,
          viewed_by_role: currentUser.role,
        })
        .in('id', unreadIncomingIds)

      fetch(`${CHAT_ENGINE_URL}/api/chat/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: canonicalRoomId,
          messageIds: unreadIncomingIds,
          readBy: currentUser.name,
          readByRole: currentUser.role,
        }),
        signal: AbortSignal.timeout(1000),
      }).catch(() => {})
    }

    const messages = rawMessages.map((m) => {
      const portal = String(m.sender_portal || '').toLowerCase()
      const role = String(m.role || '').toLowerCase()
      const isFromClient =
        portal === 'client' ||
        (!portal && !m.is_self && (role.includes('client') || role.includes('passenger') || role.includes('corporate')))

      return {
        id: m.id,
        roomId: canonicalRoomId,
        booking_id: canonicalRoomId,
        sender: m.sender || (isFromClient ? currentUser.name : 'TransHola Operations'),
        senderId: m.sender_id || null,
        senderPortal: portal || (isFromClient ? 'client' : m.is_self || role.includes('super') || role.includes('admin') ? 'superadmin' : 'operator'),
        role: m.role || (isFromClient ? currentUser.role : 'Operations Desk'),
        message: m.message || '',
        isMe: isFromClient,
        status: unreadIncomingIds.includes(m.id) ? 'viewed' : m.status || 'sent',
        received_at: m.received_at,
        viewed_at: m.viewed_at,
        created_at: m.created_at,
      }
    })

    return NextResponse.json({
      success: true,
      roomId: canonicalRoomId,
      currentUser,
      tripContext,
      messages,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const bookingId = String(body?.bookingId || '').trim()
    const rawText = String(body?.message || body?.text || '').trim()

    if (!bookingId || !rawText) {
      return NextResponse.json({ error: 'bookingId and message are required' }, { status: 400 })
    }

    const ctx = await resolveBookingAndClientContext(request, bookingId)
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    }

    const { admin, canonicalRoomId, currentUser, tripContext } = ctx
    const { cleanText, hasPii } = scrubPiiText(rawText)
    const msgId =
      body?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(body.id))
        ? String(body.id)
        : crypto.randomUUID()
    const nowIso = new Date().toISOString()

    // 1. Persist atomically via service_role in public.chat_messages
    const insertPayload: Record<string, any> = {
      id: msgId,
      booking_id: canonicalRoomId,
      sender: currentUser.name,
      sender_id: currentUser.id,
      sender_portal: 'client',
      role: currentUser.role,
      message: cleanText,
      is_self: false,
      status: 'delivered',
      created_at: nowIso,
      received_at: nowIso,
      metadata: {
        bookingUuid: tripContext.bookingId,
        bookingRef: canonicalRoomId,
        piiRedacted: hasPii,
        countryCode: tripContext.countryCode,
      },
    }

    const { error: dbErr } = await admin
      .from('chat_messages')
      .upsert(insertPayload, { onConflict: 'id' })

    if (dbErr) {
      // Graceful fallback if optional columns haven't migrated yet
      const { error: fallbackErr } = await admin.from('chat_messages').upsert(
        {
          id: msgId,
          booking_id: canonicalRoomId,
          sender: currentUser.name,
          role: currentUser.role,
          message: cleanText,
          is_self: false,
          status: 'delivered',
          created_at: nowIso,
          received_at: nowIso,
        },
        { onConflict: 'id' }
      )
      if (fallbackErr) {
        return NextResponse.json({ error: fallbackErr.message }, { status: 500 })
      }
    }

    // 2. Sub-2ms WebSocket fanout to SuperAdmin & Assigned Fleet Operator via chat-engine (:4080)
    fetch(`${CHAT_ENGINE_URL}/api/chat/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: msgId,
        roomId: canonicalRoomId,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderPortal: 'client',
        role: currentUser.role,
        text: cleanText,
        timestamp: nowIso,
        skipDb: true,
        metadata: {
          bookingUuid: tripContext.bookingId,
          bookingRef: canonicalRoomId,
          clientName: currentUser.name,
          pickup: tripContext.pickup,
          dropoff: tripContext.dropoff,
          country: tripContext.country,
          countryFlag: tripContext.countryFlag,
          region: tripContext.region,
        },
      }),
      signal: AbortSignal.timeout(1500),
    }).catch(() => {})

    return NextResponse.json({
      success: true,
      roomId: canonicalRoomId,
      message: {
        id: msgId,
        roomId: canonicalRoomId,
        booking_id: canonicalRoomId,
        sender: currentUser.name,
        senderId: currentUser.id,
        senderPortal: 'client',
        role: currentUser.role,
        message: cleanText,
        isMe: true,
        status: 'delivered',
        created_at: nowIso,
        received_at: nowIso,
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal error' }, { status: 500 })
  }
}
