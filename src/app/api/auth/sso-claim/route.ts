import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import {
  CLIENT_SESSION_COOKIE,
  SUPABASE_SSR_COOKIE,
  buildSessionCookieOptions,
  createClientSessionBundle,
  isTrustedEcosystemOrigin,
  verifySsoHandoffTicket,
} from '@/lib/auth/clientSession'
import { loadCustomerSavedPaymentCards } from '@/app/api/auth/me/route'
import { normalizePreferredCurrencyCode } from '@/lib/currency-preferences'
import { verifyRegisteredClientAccount } from '@/lib/security/authGuard'

export const dynamic = 'force-dynamic'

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

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request.headers.get('origin'))
}

async function handleClaim(request: NextRequest, ticket: string) {
  const origin = request.headers.get('origin')
  if (!ticket) {
    return withCors(NextResponse.json({ authenticated: false, error: 'Missing SSO ticket' }, { status: 400 }), origin)
  }

  const claims = await verifySsoHandoffTicket(ticket)
  if (!claims || !claims.sub || !claims.email) {
    return withCors(
      NextResponse.json({ authenticated: false, error: 'Invalid or expired SSO ticket' }, { status: 401 }),
      origin
    )
  }

  const adminClient = createAdminClient() as any
  const regCheck = await verifyRegisteredClientAccount(
    adminClient,
    String(claims.sub),
    String(claims.email)
  )
  if (!regCheck.allowed || !regCheck.profile) {
    return withCors(
      NextResponse.json(
        {
          authenticated: false,
          error:
            regCheck.error ||
            'Access Denied: This email is not registered as a Client account.',
        },
        { status: regCheck.statusHttp || 403 }
      ),
      origin
    )
  }
  const profile = regCheck.profile

  const bundle = await createClientSessionBundle({
    id: String(claims.sub),
    email: String(claims.email),
    user_metadata: claims.user_metadata || {},
    app_metadata: claims.app_metadata || {},
    profile,
  })

  const resolvedClientType =
    profile?.preferences?.clientType ||
    bundle.user.user_metadata?.client_type ||
    (bundle.user.user_metadata?.company_name ? 'Corporate' : 'Individual')

  const resolvedPreferredCurrency = normalizePreferredCurrencyCode(
    profile?.preferences?.preferredCurrency ||
      bundle.user.user_metadata?.preferred_currency ||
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
            bundle.user.user_metadata?.company_name ||
            null,
        },
      }
    : {
        id: bundle.user.id,
        email: bundle.user.email,
        full_name: bundle.user.user_metadata?.full_name || bundle.user.email.split('@')[0],
        first_name: bundle.user.user_metadata?.first_name || '',
        last_name: bundle.user.user_metadata?.last_name || '',
        phone: bundle.user.phone || '',
        role: bundle.user.user_metadata?.role || 'client',
        status: 'Active',
        preferences: {
          clientType: resolvedClientType,
          preferredCurrency: resolvedPreferredCurrency,
          companyName: bundle.user.user_metadata?.company_name || null,
        },
      }

  const savedCards = await loadCustomerSavedPaymentCards(
    adminClient,
    bundle.user.id,
    bundle.user.email,
    normalizedProfile.preferences,
    normalizedProfile.full_name || bundle.user.user_metadata?.full_name || ''
  )

  const res = NextResponse.json({
    authenticated: true,
    preferredCurrency: resolvedPreferredCurrency,
    user: bundle.user,
    profile: normalizedProfile,
    savedCards,
    accessToken: bundle.accessToken,
  })

  const host = request.headers.get('host')
  const forwardedHost = request.headers.get('x-forwarded-host')
  const proto = request.headers.get('x-forwarded-proto') || 'https'
  const cookieOpts = buildSessionCookieOptions(host, proto, forwardedHost)

  res.cookies.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
  res.cookies.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

  return withCors(res, origin)
}

export async function GET(request: NextRequest) {
  const ticket = request.nextUrl.searchParams.get('ticket') || request.nextUrl.searchParams.get('th_sso') || ''
  return handleClaim(request, ticket)
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const ticket = String(body?.ticket || body?.th_sso || '').trim()
  return handleClaim(request, ticket)
}

