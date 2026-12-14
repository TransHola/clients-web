import { NextResponse, type NextRequest } from 'next/server'
import { resolveVerifiedUserFromCookiesOrHeader } from '@/lib/auth/clientSession'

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

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const ua = request.headers.get('user-agent') || ''
  if (ua && /sqlmap|nikto|nmap|masscan|zgrab|nuclei|dirbuster|gobuster|wpscan|acunetix|nessus|openvas/i.test(ua)) {
    return new NextResponse('Forbidden', {
      status: 403,
      headers: { 'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet' },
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

  const resolved = await resolveVerifiedUserFromCookiesOrHeader(
    request.cookies.getAll(),
    request.headers.get('authorization')
  )
  const user = resolved?.user || null

  // Legacy & direct email confirmation links (/?booking_ref=TRN-XXXXXX) -> redirect straight to /trips/TRN-XXXXXX
  const emailBookingRef = request.nextUrl.searchParams.get('booking_ref')?.trim()
  if (pathname === '/' && emailBookingRef) {
    const tripPath = `/trips/${encodeURIComponent(emailBookingRef)}?ref=${encodeURIComponent(emailBookingRef)}`
    const url = request.nextUrl.clone()
    if (!user) {
      url.pathname = '/login'
      url.search = ''
      url.searchParams.set('redirect', tripPath)
      return NextResponse.redirect(url)
    }
    url.pathname = `/trips/${encodeURIComponent(emailBookingRef)}`
    url.search = ''
    url.searchParams.set('ref', emailBookingRef)
    return NextResponse.redirect(url)
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))

  // If unauthenticated and visiting a non-public route (including root /), redirect cleanly to /login
  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    if (pathname !== '/') {
      url.searchParams.set('redirect', pathname + (request.nextUrl.search || ''))
    } else if (request.nextUrl.search) {
      url.searchParams.set('redirect', '/' + request.nextUrl.search)
    }
    return NextResponse.redirect(url)
  }

  // If genuinely authenticated with a verified customer session and visiting /login or /register, go to /
  if (user && (pathname === '/login' || pathname === '/register')) {
    const redirectParam = request.nextUrl.searchParams.get('redirect')
    const url = request.nextUrl.clone()
    if (redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')) {
      const parsed = new URL(redirectParam, 'https://client.transhola.com')
      url.pathname = parsed.pathname
      url.search = parsed.search
      return NextResponse.redirect(url)
    }
    url.pathname = '/'
    url.search = ''
    return NextResponse.redirect(url)
  }

  const response = NextResponse.next({ request })
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self)')
  response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
