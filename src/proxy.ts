import { NextResponse, type NextRequest } from 'next/server'
import {
  CLIENT_SESSION_COOKIE,
  SUPABASE_SSR_COOKIE,
  appendClearClientCookiesHeaders,
  resolveVerifiedUserFromCookiesOrHeader,
} from '@/lib/auth/clientSession'
import {
  encodeClientResourceId,
  isMaliciousClientPath,
  resolveClientUrl,
  sanitizeClientRedirect,
  SENSITIVE_QUERY_KEYS,
} from '@/lib/security/url-taxonomy'

// Public routes accessible without authentication
const PUBLIC_PATHS = [
  '/login',
  '/register',
  '/reset-password',
  '/update-password',
  '/verify',
  '/auth',
  '/api/health',
  '/favicon.ico',
]

function applyClientSecurityHeaders(response: NextResponse, pathname?: string): NextResponse {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self)')
  response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')
  if (
    pathname &&
    (pathname === '/login' ||
      pathname === '/register' ||
      pathname === '/reset-password' ||
      pathname === '/update-password' ||
      pathname === '/verify' ||
      pathname.startsWith('/auth'))
  ) {
    response.headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('CDN-Cache-Control', 'no-store')
  }
  return response
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const ua = request.headers.get('user-agent') || ''
  if (
    (ua && /sqlmap|nikto|nmap|masscan|zgrab|nuclei|dirbuster|gobuster|wpscan|acunetix|nessus|openvas/i.test(ua)) ||
    isMaliciousClientPath(pathname)
  ) {
    return new NextResponse('Forbidden', {
      status: 403,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }

  // Allow static Next.js assets, public images, icons, GoTrue endpoints, API endpoints, and PostgREST rewrites
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/images') ||
    pathname.startsWith('/brand') ||
    pathname.startsWith('/static') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/auth/v1') ||
    pathname.startsWith('/rest/v1') ||
    pathname.includes('.')
  ) {
    return NextResponse.next()
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))

  // Strip leaked secret query params on non-auth browser navigation URLs
  if (!isPublic && (request.method === 'GET' || request.method === 'HEAD')) {
    let stripped = false
    const cleanUrl = request.nextUrl.clone()
    for (const key of SENSITIVE_QUERY_KEYS) {
      if (cleanUrl.searchParams.has(key)) {
        cleanUrl.searchParams.delete(key)
        stripped = true
      }
    }
    if (stripped) {
      return applyClientSecurityHeaders(NextResponse.redirect(cleanUrl, 307))
    }
  }

  const resolved = await resolveVerifiedUserFromCookiesOrHeader(
    request.cookies.getAll(),
    request.headers.get('authorization')
  )
  const user = resolved?.user || null

  // Legacy & direct email confirmation or quotation links (/?booking_ref=TRN-... or /?quote_ref=QTE-...)
  const emailBookingRef = request.nextUrl.searchParams.get('booking_ref')?.trim()
  const emailQuoteRef = (
    request.nextUrl.searchParams.get('quote_ref') ||
    request.nextUrl.searchParams.get('quoteRef')
  )?.trim()

  if (pathname === '/' && emailBookingRef) {
    const publicId = encodeClientResourceId(emailBookingRef)
    const tripPath = `/reservations/trips/${encodeURIComponent(publicId)}?ref=${encodeURIComponent(emailBookingRef)}`
    const url = request.nextUrl.clone()
    if (!user) {
      url.pathname = '/login'
      url.search = ''
      url.searchParams.set('redirect', tripPath)
      return applyClientSecurityHeaders(NextResponse.redirect(url))
    }
    url.pathname = `/reservations/trips/${encodeURIComponent(publicId)}`
    url.search = ''
    url.searchParams.set('ref', emailBookingRef)
    return applyClientSecurityHeaders(NextResponse.redirect(url))
  }

  if (pathname === '/' && emailQuoteRef) {
    const quoteParams = new URLSearchParams()
    quoteParams.set('quote_ref', emailQuoteRef)
    quoteParams.set('action', request.nextUrl.searchParams.get('action') || 'book')
    const qId = request.nextUrl.searchParams.get('quote_id')
    const fleet = request.nextUrl.searchParams.get('fleet')
    if (qId) quoteParams.set('quote_id', qId)
    if (fleet) quoteParams.set('fleet', fleet)
    const quotePath = `/reservations/quotations?${quoteParams.toString()}`
    const url = request.nextUrl.clone()
    if (!user) {
      url.pathname = '/login'
      url.search = ''
      url.searchParams.set('redirect', quotePath)
      return applyClientSecurityHeaders(NextResponse.redirect(url))
    }
    url.pathname = '/reservations/quotations'
    url.search = `?${quoteParams.toString()}`
    return applyClientSecurityHeaders(NextResponse.redirect(url))
  }

  // If unauthenticated and visiting a non-public route (including root /), redirect cleanly to /login
  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    if (pathname !== '/') {
      url.searchParams.set('redirect', sanitizeClientRedirect(pathname + (search || ''), '/'))
    } else if (search) {
      url.searchParams.set('redirect', sanitizeClientRedirect('/' + search, '/'))
    }
    return applyClientSecurityHeaders(NextResponse.redirect(url))
  }

  // If genuinely authenticated with a verified customer session and visiting /login or /register
  if (
    user &&
    !request.nextUrl.searchParams.has('error') &&
    (pathname === '/login' || pathname === '/register')
  ) {
    const safeTarget = sanitizeClientRedirect(request.nextUrl.searchParams.get('redirect'), '/')
    return applyClientSecurityHeaders(NextResponse.redirect(new URL(safeTarget, request.url)))
  }

  if (!isPublic) {
    const routeRes = resolveClientUrl(pathname)
    if (routeRes.action === 'reject') {
      return new NextResponse('Invalid or tampered resource identifier', {
        status: routeRes.status,
        headers: {
          'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    if (routeRes.action === 'redirect') {
      if ((request.method === 'GET' || request.method === 'HEAD') && !request.headers.has('next-action')) {
        const targetUrl = request.nextUrl.clone()
        targetUrl.pathname = routeRes.canonicalPath
        return applyClientSecurityHeaders(NextResponse.redirect(targetUrl, 307))
      }
      return applyClientSecurityHeaders(NextResponse.next({ request }))
    }
    if (routeRes.action === 'rewrite') {
      const internalUrl = request.nextUrl.clone()
      internalUrl.pathname = routeRes.internalPath
      return applyClientSecurityHeaders(NextResponse.rewrite(internalUrl, { request }))
    }
  }

  // Self-heal poisoned/expired/shadowed browser cookies whenever an unauthenticated client hits /login or /register
  if (!user && (pathname === '/login' || pathname === '/register')) {
    const staleAuthCookies = request.cookies
      .getAll()
      .filter(
        (c) =>
          c.name === CLIENT_SESSION_COOKIE ||
          c.name === SUPABASE_SSR_COOKIE ||
          c.name.startsWith(`${SUPABASE_SSR_COOKIE}.`)
      )
    if (staleAuthCookies.length > 0) {
      const cleanRes = applyClientSecurityHeaders(NextResponse.next({ request }), pathname)
      appendClearClientCookiesHeaders(
        cleanRes,
        request.headers.get('host'),
        request.headers.get('x-forwarded-proto') || 'https',
        request.headers.get('x-forwarded-host'),
        staleAuthCookies.map((c) => c.name)
      )
      return cleanRes
    }
  }

  return applyClientSecurityHeaders(NextResponse.next({ request }), pathname)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
