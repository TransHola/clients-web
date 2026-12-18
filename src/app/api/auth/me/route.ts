import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import {
  CLIENT_SESSION_COOKIE,
  SUPABASE_SSR_COOKIE,
  buildSessionCookieOptions,
  buildSupabaseUserObject,
  createClientSessionBundle,
  isTrustedEcosystemOrigin,
  resolveVerifiedUserFromCookiesOrHeader,
} from '@/lib/auth/clientSession'
import { normalizePreferredCurrencyCode } from '@/lib/currency-preferences'
import { verifyRegisteredClientAccount } from '@/lib/security/authGuard'

export const dynamic = 'force-dynamic'

const BOOKING_ENGINE_INTERNAL_URL =
  process.env.BOOKING_ENGINE_URL || 'http://booking-engine:8000'

function withCors(res: NextResponse, origin?: string | null) {
  const allowed = isTrustedEcosystemOrigin(origin) ? origin! : 'https://client.transhola.com'
  res.headers.set('Access-Control-Allow-Origin', allowed)
  res.headers.set('Access-Control-Allow-Credentials', 'true')
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.headers.set('Vary', 'Origin')
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate')
  return res
}

export async function loadCustomerSavedPaymentCards(
  adminClient: any,
  userId: string,
  userEmail: string,
  profilePrefs?: Record<string, any> | null,
  holderFallback?: string
): Promise<Array<{ id: string; brand: string; last4: string; exp: string; holder: string; isDefault?: boolean }>> {
  const merged = new Map<string, { id: string; brand: string; last4: string; exp: string; holder: string; isDefault?: boolean }>()

  // 1. Saved cards stored on profile preferences
  const prefCards = Array.isArray(profilePrefs?.savedPaymentCards) ? profilePrefs.savedPaymentCards : []
  for (const c of prefCards) {
    if (c?.last4 && String(c.last4).length === 4) {
      const brand = String(c.brand || 'Card')
      const key = `${brand.toLowerCase()}_${c.last4}`
      merged.set(key, {
        id: String(c.id || `pm_${key}`),
        brand,
        last4: String(c.last4),
        exp: String(c.exp || c.expiry || '12/28'),
        holder: String(c.holder || holderFallback || ''),
        isDefault: Boolean(c.isDefault),
      })
    }
  }

  // 2. Stripe / Booking Engine vaulted payment methods (fast 1.2s bounded lookup)
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1200)
    const pmRes = await fetch(`${BOOKING_ENGINE_INTERNAL_URL}/api/bookings/payment-methods`, {
      method: 'GET',
      headers: {
        'x-user-id': userId,
        'x-user-email': userEmail,
      },
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer))

    if (pmRes.ok) {
      const pmJson = await pmRes.json().catch(() => null)
      const list = Array.isArray(pmJson?.data) ? pmJson.data : []
      for (const c of list) {
        if (c?.last4) {
          const rawBrand = String(c.brand || c.type || 'Card')
          const brand = rawBrand.charAt(0).toUpperCase() + rawBrand.slice(1)
          const key = `${brand.toLowerCase()}_${c.last4}`
          merged.set(key, {
            id: String(c.id),
            brand,
            last4: String(c.last4),
            exp: String(c.exp || c.expiry || '12/28'),
            holder: String(holderFallback || ''),
            isDefault: Boolean(c.isDefault),
          })
        }
      }
    }
  } catch {}

  // 3. Fallback: inspect recent paid bookings on this user account for card brand + last4 summary
  if (merged.size === 0) {
    try {
      const { data: recentBookings } = await adminClient
        .from('bookings')
        .select('booking_details')
        .or(`user_id.eq.${userId},customer_id.eq.${userId}`)
        .order('created_at', { ascending: false })
        .limit(5)

      for (const row of recentBookings || []) {
        const pmLabel = String(
          row?.booking_details?.paymentMethod ||
            row?.booking_details?.paymentSummaryLabel ||
            ''
        )
        const match = pmLabel.match(/(Visa|Mastercard|Amex|Card)[^0-9]*([0-9]{4})/i)
        if (match) {
          const brand = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase()
          const last4 = match[2]
          const key = `${brand.toLowerCase()}_${last4}`
          if (!merged.has(key)) {
            merged.set(key, {
              id: `acct_card_${key}`,
              brand,
              last4,
              exp: String(row?.booking_details?.cardExp || '08/29'),
              holder: String(holderFallback || ''),
              isDefault: merged.size === 0,
            })
          }
        }
      }
    } catch {}
  }

  return Array.from(merged.values())
}

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request.headers.get('origin'))
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin')
  const resolved = await resolveVerifiedUserFromCookiesOrHeader(
    request.cookies.getAll(),
    request.headers.get('authorization')
  )

  if (!resolved?.user) {
    return withCors(
      NextResponse.json({ authenticated: false, user: null, profile: null, savedCards: [] }, { status: 200 }),
      origin
    )
  }

  const adminClient = createAdminClient()
  const regCheck = await verifyRegisteredClientAccount(
    adminClient,
    resolved.user.id,
    resolved.user.email
  )
  if (!regCheck.allowed || !regCheck.profile) {
    const deniedRes = NextResponse.json(
      { authenticated: false, user: null, profile: null, savedCards: [] },
      { status: 200 }
    )
    deniedRes.cookies.set(CLIENT_SESSION_COOKIE, '', { path: '/', maxAge: 0, expires: new Date(0) })
    deniedRes.cookies.set(SUPABASE_SSR_COOKIE, '', { path: '/', maxAge: 0, expires: new Date(0) })
    return withCors(deniedRes, origin)
  }
  const profile = regCheck.profile

  const enrichedUser = buildSupabaseUserObject({
    id: resolved.user.id,
    email: resolved.user.email,
    user_metadata: resolved.user.user_metadata,
    app_metadata: resolved.user.app_metadata,
    profile,
  })

  const resolvedClientType =
    profile?.preferences?.clientType ||
    enrichedUser.user_metadata?.client_type ||
    (enrichedUser.user_metadata?.company_name ? 'Corporate' : 'Individual')

  const resolvedPreferredCurrency = normalizePreferredCurrencyCode(
    profile?.preferences?.preferredCurrency ||
      enrichedUser.user_metadata?.preferred_currency ||
      'AED',
    'AED'
  )

  const normalizedProfile = profile
    ? {
        ...profile,
        preferences: {
          ...(profile.preferences || {}),
          clientType: resolvedClientType,
          preferredCurrency: resolvedPreferredCurrency,
          companyName:
            profile.preferences?.companyName ||
            enrichedUser.user_metadata?.company_name ||
            null,
        },
      }
    : {
        id: enrichedUser.id,
        email: enrichedUser.email,
        full_name: enrichedUser.user_metadata?.full_name || enrichedUser.email.split('@')[0],
        first_name: enrichedUser.user_metadata?.first_name || '',
        last_name: enrichedUser.user_metadata?.last_name || '',
        phone: enrichedUser.phone || '',
        role: enrichedUser.user_metadata?.role || 'client',
        status: 'Active',
        preferences: {
          clientType: resolvedClientType,
          preferredCurrency: resolvedPreferredCurrency,
          companyName: enrichedUser.user_metadata?.company_name || null,
        },
      }

  const savedCards = await loadCustomerSavedPaymentCards(
    adminClient as any,
    enrichedUser.id,
    enrichedUser.email,
    normalizedProfile.preferences,
    normalizedProfile.full_name || enrichedUser.user_metadata?.full_name || ''
  )

  return withCors(
    NextResponse.json({
      authenticated: true,
      preferredCurrency: resolvedPreferredCurrency,
      user: enrichedUser,
      profile: normalizedProfile,
      savedCards,
    }),
    origin
  )
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  const resolved = await resolveVerifiedUserFromCookiesOrHeader(
    request.cookies.getAll(),
    request.headers.get('authorization')
  )
  if (!resolved?.user) {
    return withCors(NextResponse.json({ error: 'Authentication required' }, { status: 401 }), origin)
  }

  try {
    const body = await request.json().catch(() => ({}))
    if (body?.action === 'save_card' && body?.card?.last4) {
      const adminClient = createAdminClient() as any
      const { data: prof } = await adminClient
        .from('profiles')
        .select('preferences')
        .eq('id', resolved.user.id)
        .maybeSingle()

      const prevPrefs = prof?.preferences && typeof prof.preferences === 'object' ? prof.preferences : {}
      const prevCards = Array.isArray(prevPrefs.savedPaymentCards) ? prevPrefs.savedPaymentCards : []
      const last4 = String(body.card.last4).replace(/\D/g, '').slice(-4)
      const brand = String(body.card.brand || 'Card').trim()
      const exp = String(body.card.exp || '12/29').trim()
      const holder = String(body.card.holder || '').trim()

      const filtered = prevCards.filter(
        (c: any) => !(String(c?.last4) === last4 && String(c?.brand || '').toLowerCase() === brand.toLowerCase())
      )
      const nextCards = [
        {
          id: String(body.card.id || `card_${brand.toLowerCase()}_${last4}`),
          brand,
          last4,
          exp,
          holder,
          isDefault: true,
          savedAt: new Date().toISOString(),
        },
        ...filtered.map((c: any) => ({ ...c, isDefault: false })),
      ].slice(0, 5)

      await adminClient
        .from('profiles')
        .update({
          preferences: {
            ...prevPrefs,
            savedPaymentCards: nextCards,
          },
        })
        .eq('id', resolved.user.id)

      return withCors(NextResponse.json({ success: true, savedCards: nextCards }), origin)
    }

    if (body?.action === 'update_preferred_currency' && body?.preferredCurrency) {
      const nextCurrency = normalizePreferredCurrencyCode(body.preferredCurrency, 'AED')
      const adminClient = createAdminClient() as any
      const { data: prof } = await adminClient
        .from('profiles')
        .select('*')
        .eq('id', resolved.user.id)
        .maybeSingle()

      const prevPrefs = prof?.preferences && typeof prof.preferences === 'object' ? prof.preferences : {}
      const updatedPrefs = {
        ...prevPrefs,
        preferredCurrency: nextCurrency,
      }

      const { data: savedProf } = await adminClient
        .from('profiles')
        .update({
          preferences: updatedPrefs,
          updated_at: new Date().toISOString(),
        })
        .eq('id', resolved.user.id)
        .select('*')
        .maybeSingle()

      try {
        await adminClient.rpc('sync_client_auth_metadata', {
          p_user_id: resolved.user.id,
          p_meta: {
            ...(resolved.user.user_metadata || {}),
            preferred_currency: nextCurrency,
          },
        })
      } catch {}

      const bundle = await createClientSessionBundle({
        id: resolved.user.id,
        email: resolved.user.email,
        user_metadata: {
          ...(resolved.user.user_metadata || {}),
          preferred_currency: nextCurrency,
        },
        app_metadata: resolved.user.app_metadata,
        profile: savedProf || { ...(prof || {}), preferences: updatedPrefs },
      })

      const res = NextResponse.json({
        success: true,
        preferredCurrency: nextCurrency,
      })
      const host = request.headers.get('host')
      const forwardedHost = request.headers.get('x-forwarded-host')
      const proto = request.headers.get('x-forwarded-proto') || 'https'
      const cookieOpts = buildSessionCookieOptions(host, proto, forwardedHost)
      res.cookies.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
      res.cookies.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

      return withCors(res, origin)
    }

    return withCors(NextResponse.json({ error: 'Unsupported action' }, { status: 400 }), origin)
  } catch (err: any) {
    return withCors(NextResponse.json({ error: err?.message || 'Failed to update account' }, { status: 500 }), origin)
  }
}
