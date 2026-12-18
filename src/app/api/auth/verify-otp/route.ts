import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import {
  extractClientIp,
  recordLoginFailure,
  recordLoginSuccess,
  enforceConstantTime,
  verifyRegisteredClientAccount,
  sanitizeAuthError,
} from '@/lib/security/authGuard'
import {
  CLIENT_SESSION_COOKIE,
  SUPABASE_SSR_COOKIE,
  buildSessionCookieOptions,
  createClientSessionBundle,
} from '@/lib/auth/clientSession'
import {
  CLIENT_TRUSTED_DEVICE_COOKIE,
  resendClientOtpCode,
  resolveClientAuthOtpPolicy,
  signClientTrustedDeviceCookie,
  verifyClientOtpCode,
} from '@/lib/security/loginOtpGuard'

export async function POST(request: Request) {
  const startTime = Date.now()
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') || 'https'
  const clientIp = extractClientIp(request.headers)
  const userAgent = request.headers.get('user-agent') || 'Unknown Browser'

  try {
    const body = await request.json().catch(() => ({}))
    const action = String(body?.action || 'verify')

    if (action === 'resend') {
      const res = await resendClientOtpCode(
        String(body?.challengeToken || ''),
        clientIp,
        userAgent
      )
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: 400 })
      }
      return NextResponse.json({
        requiresVerification: true,
        challengeToken: res.challengeToken,
        email: res.email,
        attemptTimeUtc: res.attemptTimeUtc,
        ipAddress: res.ipAddress,
        expiresInSeconds: res.expiresInSeconds,
      })
    }

    const check = verifyClientOtpCode(
      String(body?.challengeToken || ''),
      String(body?.otpCode || '')
    )
    if (!check.ok || !check.envelope) {
      recordLoginFailure(clientIp, 'cw-otp')
      await enforceConstantTime(startTime, 250)
      return NextResponse.json(
        { error: check.error || 'Invalid verification code.' },
        { status: 401 }
      )
    }

    const env = check.envelope
    const adminClient = createAdminClient()
    const [{ data: authUserRes }, regCheck] = await Promise.all([
      adminClient.auth.admin.getUserById(env.userId),
      verifyRegisteredClientAccount(adminClient, env.userId, env.email),
    ])

    if (!regCheck.allowed || !regCheck.profile) {
      recordLoginFailure(clientIp, env.email)
      await enforceConstantTime(startTime, 250)
      return NextResponse.json(
        {
          error:
            regCheck.error ||
            'Access Denied: This email is not registered as a Client account.',
        },
        { status: regCheck.statusHttp || 403 }
      )
    }

    const profile = regCheck.profile

    const bundle = await createClientSessionBundle({
      id: env.userId,
      email: env.email,
      user_metadata: authUserRes?.user?.user_metadata || {},
      app_metadata: authUserRes?.user?.app_metadata || {},
      profile,
    })

    recordLoginSuccess(clientIp, env.email)

    const res = NextResponse.json({
      success: true,
      user: bundle.user,
      profile,
      session: bundle.session,
      redirectTo: env.redirectTo || '/',
    })

    const cookieOpts = buildSessionCookieOptions(host, proto)
    res.cookies.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
    res.cookies.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

    const geoCountry =
      request.headers.get('cf-ipcountry') ||
      request.headers.get('x-vercel-ip-country') ||
      ''
    const clientCountry =
      (profile as any)?.country || env.country || geoCountry || 'GLOBAL'
    const authPolicy = await resolveClientAuthOtpPolicy(adminClient, clientCountry)

    if (
      !authPolicy.webRequiresOtpEveryLogin &&
      authPolicy.webTrustedDurationSeconds > 0 &&
      env.rememberMe
    ) {
      res.cookies.set(
        CLIENT_TRUSTED_DEVICE_COOKIE,
        signClientTrustedDeviceCookie(env.userId, env.email, {
          ttlSeconds: authPolicy.webTrustedDurationSeconds,
          userAgent,
          country: geoCountry || clientCountry,
        }),
        {
          httpOnly: true,
          secure: proto === 'https',
          sameSite: 'lax',
          path: '/',
          maxAge: authPolicy.webTrustedDurationSeconds,
        }
      )
    } else if (authPolicy.webRequiresOtpEveryLogin) {
      res.cookies.delete(CLIENT_TRUSTED_DEVICE_COOKIE)
    }

    return res
  } catch (err: any) {
    await enforceConstantTime(startTime, 250)
    return NextResponse.json({ error: sanitizeAuthError(err) }, { status: 500 })
  }
}
