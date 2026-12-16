import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveVerifiedUserFromCookiesOrHeader } from '@/lib/auth/clientSession'

export const dynamic = 'force-dynamic'

const CHAT_ENGINE_URL =
  process.env.CHAT_ENGINE_URL ||
  (process.env.KUBERNETES_SERVICE_HOST ? 'http://chat-engine:4080' : 'http://localhost:4080')

const SUPERADMIN_AGENT_HOOK_URL =
  process.env.SUPERADMIN_INTERNAL_URL ||
  (process.env.KUBERNETES_SERVICE_HOST ? 'http://superadmin-service:80' : 'http://localhost:3005')

export type ClientTripChannelKind = 'dispatch' | 'support'

function normalizeChannelKind(raw?: string | null): ClientTripChannelKind {
  return String(raw || '').toLowerCase() === 'support' ? 'support' : 'dispatch'
}

function scrubPiiText(text: string): { cleanText: string; hasPii: boolean } {
  if (text.includes('[VOIP_CALL]') && text.includes('[/VOIP_CALL]')) {
    return { cleanText: text, hasPii: false }
  }
  const attMatch = text.match(/^(\[ATTACHMENT\][\s\S]*?\[\/ATTACHMENT\])([\s\S]*)$/)
  if (attMatch) {
    const attBlock = attMatch[1]
    const caption = attMatch[2] || ''
    if (!caption.trim()) return { cleanText: attBlock, hasPii: false }
    const scrubbed = scrubPiiText(caption)
    return { cleanText: `${attBlock}${scrubbed.cleanText}`, hasPii: scrubbed.hasPii }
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

function sanitizePeerDisplayForClient(
  rawSender: string | null | undefined,
  rawRole: string | null | undefined,
  senderPortal: string,
  channelKind: ClientTripChannelKind
): { sender: string; role: string } {
  if (channelKind === 'support' || senderPortal === 'superadmin') {
    return {
      sender: 'TransHola Trip Support',
      role: '1-on-1 Concierge Support',
    }
  }
  const lowerRole = String(rawRole || '').toLowerCase()
  if (lowerRole.includes('chauffeur') || lowerRole.includes('driver')) {
    const firstName = String(rawSender || '').trim().split(/\s+/)[0]
    return {
      sender: firstName ? `${firstName} (Chauffeur)` : 'Assigned Chauffeur',
      role: 'Assigned Chauffeur',
    }
  }
  return {
    sender: 'Trip Dispatch Desk',
    role: 'Verified Fleet Dispatch',
  }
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

  const cleanLookup = rawBookingId.replace(/-SUPPORT$/i, '')
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanLookup)
  let query = admin.from('bookings').select('*')
  query = isUuid ? query.eq('id', cleanLookup) : query.eq('booking_ref', cleanLookup.toUpperCase())
  const { data: booking } = await query.maybeSingle()

  if (!booking) {
    return { error: 'Trip not found', status: 404 }
  }

  const targetUserId = resolvedAuth?.user?.id || booking.user_id
  let profile: any = null
  if (targetUserId) {
    const { data: prof } = await admin
      .from('profiles')
      .select('id, full_name, email, role, preferences, status')
      .eq('id', targetUserId)
      .maybeSingle()
    profile = prof
  }

  let assignedDriver: any = null
  if (booking.driver_id) {
    const { data: drv } = await admin
      .from('drivers')
      .select('id, first_name, type')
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

  const clientFullName =
    profile?.full_name ||
    resolvedAuth?.user?.user_metadata?.full_name ||
    contactNameFromDetails ||
    (profile?.email ? profile.email.split('@')[0] : null) ||
    (resolvedAuth?.user?.email ? resolvedAuth.user.email.split('@')[0] : null) ||
    'Client'

  const clientType =
    profile?.preferences?.clientType ||
    resolvedAuth?.user?.user_metadata?.client_type ||
    (details?.company ? 'Corporate' : 'Client')

  const clientRoleBadge = String(clientType).toLowerCase().includes('gov')
    ? 'Government Client'
    : String(clientType).toLowerCase().includes('corp')
      ? 'Corporate Client'
      : 'Primary Passenger'

  const canonicalBaseRoomId = String(booking.booking_ref || booking.id).trim()
  const supportRoomId = `${canonicalBaseRoomId}-SUPPORT`
  const geo = resolveGeoInfo(
    booking.country_code || details?.countryCode,
    booking.pickup_location || details?.pickup?.address,
    booking.dropoff_location || details?.dropoff?.address
  )

  const driverFirstName = assignedDriver?.first_name ? String(assignedDriver.first_name).trim() : null

  return {
    admin,
    booking,
    canonicalBaseRoomId,
    supportRoomId,
    // Minimal non-PII client session context returned to browser (zero email, phone, company, or billing address)
    currentUser: {
      id: resolvedAuth?.user?.id || booking.user_id || `client_${canonicalBaseRoomId}`,
      name: clientFullName,
      role: clientRoleBadge,
      portal: 'client' as const,
    },
    // Strictly platform-mediated trip metadata (zero operator company name or direct phone/email)
    tripContext: {
      bookingId: booking.id,
      bookingRef: canonicalBaseRoomId,
      status: booking.status,
      pickup: booking.pickup_location || details?.pickup?.address || 'Scheduled Origin',
      dropoff: booking.dropoff_location || details?.dropoff?.address || 'Scheduled Destination',
      country: geo.country,
      countryCode: geo.countryCode,
      countryFlag: geo.countryFlag,
      region: geo.region,
      driverFirstName,
      hasAssignedOperator: Boolean(booking.assigned_operator_id || assignedDriver),
    },
  }
}

function isMessageFromClient(m: any): boolean {
  const portal = String(m.sender_portal || '').toLowerCase()
  const role = String(m.role || '').toLowerCase()
  return (
    portal === 'client' ||
    (!portal && !m.is_self && (role.includes('client') || role.includes('passenger') || role.includes('corporate')))
  )
}

export async function GET(request: NextRequest) {
  try {
    const bookingId = String(request.nextUrl.searchParams.get('bookingId') || '').trim()
    const channelKind = normalizeChannelKind(request.nextUrl.searchParams.get('channel'))
    if (!bookingId) {
      return NextResponse.json({ error: 'bookingId is required' }, { status: 400 })
    }

    const ctx = await resolveBookingAndClientContext(request, bookingId)
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    }

    const { admin, booking, canonicalBaseRoomId, supportRoomId, currentUser, tripContext } = ctx
    const dispatchKeys = Array.from(new Set([canonicalBaseRoomId, String(booking.id)]))
    const allQueryKeys = Array.from(new Set([...dispatchKeys, supportRoomId]))

    const { data: rows, error } = await admin
      .from('chat_messages')
      .select('*')
      .in('booking_id', allQueryKeys)
      .order('created_at', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const allRows: any[] = Array.isArray(rows) ? rows : []
    const dispatchRows = allRows.filter((r) => dispatchKeys.includes(String(r.booking_id)))
    const supportRows = allRows.filter((r) => String(r.booking_id) === supportRoomId)

    const activeRoomId = channelKind === 'support' ? supportRoomId : canonicalBaseRoomId
    const activeRows = channelKind === 'support' ? supportRows : dispatchRows

    // Mark incoming messages in the currently viewed channel as viewed
    const unreadActiveIds = activeRows
      .filter((m) => !isMessageFromClient(m) && m.status !== 'viewed')
      .map((m) => m.id)

    if (unreadActiveIds.length > 0) {
      const nowIso = new Date().toISOString()
      await admin
        .from('chat_messages')
        .update({
          status: 'viewed',
          viewed_at: nowIso,
          viewed_by_name: currentUser.name,
          viewed_by_role: currentUser.role,
        })
        .in('id', unreadActiveIds)

      fetch(`${CHAT_ENGINE_URL}/api/chat/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: activeRoomId,
          messageIds: unreadActiveIds,
          readBy: currentUser.name,
          readByRole: currentUser.role,
        }),
        signal: AbortSignal.timeout(1000),
      }).catch(() => {})
    }

    const buildChannelSummary = (list: any[], rId: string, isCurrent: boolean) => {
      const latest = list.length > 0 ? list[list.length - 1] : null
      const unread = isCurrent
        ? 0
        : list.filter((m) => !isMessageFromClient(m) && m.status !== 'viewed').length
      return {
        roomId: rId,
        lastMessage: latest?.message || '',
        lastMessageTime: latest?.created_at || null,
        unreadCount: unread,
        totalMessages: list.length,
      }
    }

    const channels = {
      dispatch: buildChannelSummary(dispatchRows, canonicalBaseRoomId, channelKind === 'dispatch'),
      support: buildChannelSummary(supportRows, supportRoomId, channelKind === 'support'),
    }

    const messages = activeRows.map((m) => {
      const portal = String(m.sender_portal || '').toLowerCase()
      const role = String(m.role || '').toLowerCase()
      const fromClient = isMessageFromClient(m)
      const resolvedPortal =
        portal ||
        (fromClient
          ? 'client'
          : m.is_self || role.includes('super') || role.includes('admin')
            ? 'superadmin'
            : 'operator')

      const peerDisplay = sanitizePeerDisplayForClient(m.sender, m.role, resolvedPortal, channelKind)

      return {
        id: m.id,
        roomId: activeRoomId,
        booking_id: activeRoomId,
        sender: fromClient ? 'You' : peerDisplay.sender,
        senderId: fromClient ? currentUser.id : null,
        senderPortal: resolvedPortal,
        role: fromClient ? currentUser.role : peerDisplay.role,
        message: m.message || '',
        isMe: fromClient,
        status: unreadActiveIds.includes(m.id) ? 'viewed' : m.status || 'sent',
        received_at: m.received_at,
        viewed_at: m.viewed_at,
        created_at: m.created_at,
        metadata: m.metadata || null,
      }
    })

    return NextResponse.json({
      success: true,
      channel: channelKind,
      roomId: activeRoomId,
      baseRoomId: canonicalBaseRoomId,
      supportRoomId,
      channels,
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
    const channelKind = normalizeChannelKind(body?.channel)
    const rawText = String(body?.message || body?.text || '').trim()

    if (!bookingId || !rawText) {
      return NextResponse.json({ error: 'bookingId and message are required' }, { status: 400 })
    }

    const ctx = await resolveBookingAndClientContext(request, bookingId)
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    }

    const { admin, booking, canonicalBaseRoomId, supportRoomId, currentUser, tripContext } = ctx
    const activeRoomId = channelKind === 'support' ? supportRoomId : canonicalBaseRoomId
    const { cleanText, hasPii } = scrubPiiText(rawText)
    const msgId =
      body?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(body.id))
        ? String(body.id)
        : crypto.randomUUID()
    const nowIso = new Date().toISOString()

    const notifSnippet = (() => {
      if (cleanText.includes('[VOIP_CALL]')) {
        return cleanText.replace(/\[VOIP_CALL\][\s\S]*?\[\/VOIP_CALL\]/, '').trim() || 'Voice call activity'
      }
      const attM = cleanText.match(/\[ATTACHMENT\]([\s\S]*?)\[\/ATTACHMENT\]/)
      if (attM && attM[1]) {
        try {
          const parsed = JSON.parse(attM[1])
          const rest = cleanText.replace(attM[0], '').trim()
          return rest ? `📎 ${parsed.name || 'Attachment'}: ${rest}` : `📎 Sent attachment: ${parsed.name || 'File'}`
        } catch {}
      }
      return cleanText.slice(0, 140)
    })()

    if (channelKind === 'dispatch' && booking?.assigned_operator_id && !cleanText.includes('[VOIP_CALL]')) {
      admin
        .from('operator_notifications')
        .insert({
          operator_id: booking.assigned_operator_id,
          operator_name: `Trip #${canonicalBaseRoomId}`,
          type: 'trip_chat',
          status: 'pending',
          read: false,
          payload: {
            message: `${currentUser.name}: ${notifSnippet}`,
            booking_id: booking.id,
            booking_ref: canonicalBaseRoomId,
            action_url: `/bookings/${booking.id}`,
          },
        })
        .then(() => {})
        .catch(() => {})
    }

    const insertPayload: Record<string, any> = {
      id: msgId,
      booking_id: activeRoomId,
      sender: currentUser.name,
      sender_id: currentUser.id,
      sender_portal: 'client',
      role: currentUser.role,
      message: cleanText,
      is_self: false,
      status: 'sent',
      created_at: nowIso,
      received_at: null,
      metadata: {
        bookingUuid: tripContext.bookingId,
        bookingRef: canonicalBaseRoomId,
        channelKind,
        privateSupport: channelKind === 'support',
        piiRedacted: hasPii,
        countryCode: tripContext.countryCode,
      },
    }

    const { error: dbErr } = await admin
      .from('chat_messages')
      .upsert(insertPayload, { onConflict: 'id' })

    if (dbErr) {
      const { error: fallbackErr } = await admin.from('chat_messages').upsert(
        {
          id: msgId,
          booking_id: activeRoomId,
          sender: currentUser.name,
          role: currentUser.role,
          message: cleanText,
          is_self: false,
          status: 'sent',
          created_at: nowIso,
          received_at: null,
        },
        { onConflict: 'id' }
      )
      if (fallbackErr) {
        return NextResponse.json({ error: fallbackErr.message }, { status: 500 })
      }
    }

    // Sub-2ms WebSocket fanout:
    // - `TRN-XXXXXX` fans out to Assigned Fleet Operator + SuperAdmin
    // - `TRN-XXXXXX-SUPPORT` fans out strictly 1-to-1 to SuperAdmin (`watchAll=1`) — isolated from Operator
    let resolvedDeliveryStatus: 'sent' | 'delivered' = 'sent'
    try {
      const fanoutRes = await fetch(`${CHAT_ENGINE_URL}/api/chat/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msgId,
          roomId: activeRoomId,
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderPortal: 'client',
          role: currentUser.role,
          text: cleanText,
          timestamp: nowIso,
          skipDb: true,
          metadata: {
            bookingUuid: tripContext.bookingId,
            bookingRef: canonicalBaseRoomId,
            assignedOperatorId: booking?.assigned_operator_id || null,
            channelKind,
            privateSupport: channelKind === 'support',
            clientName: currentUser.name,
            pickup: tripContext.pickup,
            dropoff: tripContext.dropoff,
            country: tripContext.country,
            countryFlag: tripContext.countryFlag,
            region: tripContext.region,
          },
        }),
        signal: AbortSignal.timeout(1500),
      })
      if (fanoutRes.ok) {
        const fanoutJson = await fanoutRes.json().catch(() => null)
        if (fanoutJson?.delivered || fanoutJson?.message?.status === 'delivered') {
          resolvedDeliveryStatus = 'delivered'
        }
      }
    } catch {}

    // Forward natural-language passenger reply to SuperAdmin Multi-Agent Supervisor for instant pickup confirmation / escalation
    if (!cleanText.includes('[VOIP_CALL]')) {
      fetch(`${SUPERADMIN_AGENT_HOOK_URL}/api/ai-agents/whatsapp-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'chat_reply_hook',
          bookingId: booking.id,
          stakeholder: 'client',
          senderName: currentUser.name,
          messageText: cleanText,
        }),
        signal: AbortSignal.timeout(1800),
      }).catch(() => {})
    }

    return NextResponse.json({
      success: true,
      channel: channelKind,
      roomId: activeRoomId,
      message: {
        id: msgId,
        roomId: activeRoomId,
        booking_id: activeRoomId,
        sender: 'You',
        senderId: currentUser.id,
        senderPortal: 'client',
        role: currentUser.role,
        message: cleanText,
        isMe: true,
        status: resolvedDeliveryStatus,
        created_at: nowIso,
        received_at: resolvedDeliveryStatus === 'delivered' ? nowIso : null,
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal error' }, { status: 500 })
  }
}
