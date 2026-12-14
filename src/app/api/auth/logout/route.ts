import { NextRequest, NextResponse } from 'next/server'
import {
  CLIENT_SESSION_COOKIE,
  SUPABASE_SSR_COOKIE,
  resolveCookieDomain,
} from '@/lib/auth/clientSession'

const DEFAULT_PUBLIC_ORIGIN =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') || 'https://client.transhola.com'

function isInternalBindHost(host: string): boolean {
  const hostname = host.split(':')[0]?.trim().toLowerCase() || ''
  if (!hostname) return true
  if (hostname === '0.0.0.0' || hostname === '127.0.0.1' || hostname === '[::]') return true
  if (process.env.NODE_ENV === 'production' && hostname === 'localhost') return true
  return false
}

function resolvePublicOrigin(request: NextRequest): string {
  const rawHost = (
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    ''
  )
    .split(',')[0]
    .trim()

  if (rawHost && !isInternalBindHost(rawHost)) {
    const rawProto = (request.headers.get('x-forwarded-proto') || '')
      .split(',')[0]
      .trim()
      .toLowerCase()
    const isTranshola = rawHost.toLowerCase().endsWith('transhola.com')
    const proto = isTranshola ? 'https' : rawProto === 'http' || rawProto === 'https' ? rawProto : 'https'
    return `${proto}://${rawHost}`
  }

  return DEFAULT_PUBLIC_ORIGIN
}

function clearCookies(res: NextResponse, hostHeader?: string | null, request?: NextRequest) {
  const domain = resolveCookieDomain(hostHeader)
  const names = new Set<string>([
    CLIENT_SESSION_COOKIE,
    SUPABASE_SSR_COOKIE,
    `${SUPABASE_SSR_COOKIE}.0`,
    `${SUPABASE_SSR_COOKIE}.1`,
    'sb-localhost-auth-token',
  ])

  if (request) {
    for (const c of request.cookies.getAll()) {
      if (
        c.name === CLIENT_SESSION_COOKIE ||
        c.name.startsWith('sb-client') ||
        c.name.startsWith(SUPABASE_SSR_COOKIE) ||
        c.name.startsWith('sb-')
      ) {
        names.add(c.name)
      }
    }
  }

  for (const name of names) {
    res.cookies.set(name, '', { path: '/', maxAge: 0, expires: new Date(0) })
    if (domain) {
      res.cookies.set(name, '', { path: '/', domain, maxAge: 0, expires: new Date(0) })
    }
  }
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate')
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 })
}

export async function POST(request: NextRequest) {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const res = NextResponse.json({ success: true })
  clearCookies(res, host, request)
  return res
}

export async function GET(request: NextRequest) {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const redirectParam = request.nextUrl.searchParams.get('redirect') || '/login'
  const safeTarget =
    redirectParam.startsWith('https://transhola.com') ||
    redirectParam.startsWith('https://client.transhola.com') ||
    (redirectParam.startsWith('/') && !redirectParam.startsWith('//'))
      ? redirectParam
      : '/login'

  const publicOrigin = resolvePublicOrigin(request)
  const url = safeTarget.startsWith('http')
    ? new URL(safeTarget)
    : new URL(safeTarget, publicOrigin)

  const res = NextResponse.redirect(url, { status: 303 })
  clearCookies(res, host, request)
  return res
}
