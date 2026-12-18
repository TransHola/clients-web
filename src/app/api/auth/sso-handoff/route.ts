import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import {
  buildSupabaseUserObject,
  createSsoHandoffTicket,
  isTrustedEcosystemOrigin,
  isTrustedEcosystemUrl,
  resolveVerifiedUserFromCookiesOrHeader,
} from '@/lib/auth/clientSession'
import { verifyRegisteredClientAccount } from '@/lib/security/authGuard'

export const dynamic = 'force-dynamic'

function withCors(res: NextResponse, origin?: string | null) {
  const allowed = isTrustedEcosystemOrigin(origin) ? origin! : 'https://client.transhola.com'
  res.headers.set('Access-Control-Allow-Origin', allowed)
  res.headers.set('Access-Control-Allow-Credentials', 'true')
  res.headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.headers.set('Vary', 'Origin')
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate')
  return res
}

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request.headers.get('origin'))
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin')
  const mode = request.nextUrl.searchParams.get('mode')
  const rawTarget =
    request.nextUrl.searchParams.get('target') ||
    request.nextUrl.searchParams.get('redirect') ||
    'https://bushola.com/'

  const safeTarget = isTrustedEcosystemUrl(rawTarget) ? rawTarget : 'https://bushola.com/'

  const resolved = await resolveVerifiedUserFromCookiesOrHeader(
    request.cookies.getAll(),
    request.headers.get('authorization')
  )

  if (!resolved?.user) {
    if (mode === 'json') {
      return withCors(NextResponse.json({ authenticated: false, ssoTicket: null }, { status: 200 }), origin)
    }
    return NextResponse.redirect(safeTarget, { status: 302 })
  }

  const adminClient = createAdminClient() as any
  const regCheck = await verifyRegisteredClientAccount(
    adminClient,
    resolved.user.id,
    resolved.user.email
  )
  if (!regCheck.allowed || !regCheck.profile) {
    if (mode === 'json') {
      return withCors(NextResponse.json({ authenticated: false, ssoTicket: null }, { status: 200 }), origin)
    }
    return NextResponse.redirect(safeTarget, { status: 302 })
  }
  const profile = regCheck.profile

  const enrichedUser = buildSupabaseUserObject({
    id: resolved.user.id,
    email: resolved.user.email,
    user_metadata: resolved.user.user_metadata,
    app_metadata: resolved.user.app_metadata,
    profile,
  })

  const ssoTicket = await createSsoHandoffTicket({
    id: enrichedUser.id,
    email: enrichedUser.email,
    user_metadata: enrichedUser.user_metadata,
    app_metadata: enrichedUser.app_metadata,
    profile,
  })

  if (mode === 'json') {
    const preferredCurrency = String(
      profile?.preferences?.preferredCurrency ||
        enrichedUser.user_metadata?.preferred_currency ||
        'AED'
    )
      .toUpperCase()
      .trim()
    return withCors(
      NextResponse.json({
        authenticated: true,
        preferredCurrency,
        ssoTicket,
        user: enrichedUser,
        profile,
      }),
      origin
    )
  }

  const targetUrl = new URL(safeTarget)
  targetUrl.searchParams.set('th_sso', ssoTicket)
  const redirectRes = NextResponse.redirect(targetUrl.toString(), { status: 302 })
  redirectRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate')
  return redirectRes
}

