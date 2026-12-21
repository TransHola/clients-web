import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import {
  CLIENT_TRUSTED_DEVICE_COOKIE,
  issueClientOtpChallenge,
  resolveClientAuthOtpPolicy,
  signClientTrustedDeviceCookie,
  verifyClientTrustedDeviceCookie,
} from '@/lib/security/loginOtpGuard'
import {
  extractClientIp,
  validateAuthInputs,
  checkLoginRateLimit,
  recordLoginFailure,
  recordLoginSuccess,
  enforceConstantTime,
  verifyRegisteredClientAccount,
  sanitizeAuthError,
} from '@/lib/security/authGuard'
import {
  applyClientSessionCookies,
  createClientSessionBundle,
  isTrustedEcosystemHost,
  isTrustedEcosystemOrigin,
} from '@/lib/auth/clientSession'
import {
  checkPortalSecurityGate,
  extractRequestCountry,
  hashSessionFingerprint,
  recordPortalAuthAttempt,
  registerPortalSecuritySession,
} from '@/lib/security/security-telemetry'
import { verifyBotShieldSubmission } from '@/lib/security/bot-shield'

function withCors(res: NextResponse, origin?: string | null) {
  const allowed = isTrustedEcosystemOrigin(origin) ? origin! : 'https://client.transhola.com'
  res.headers.set('Access-Control-Allow-Origin', allowed)
  res.headers.set('Access-Control-Allow-Credentials', 'true')
  res.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.headers.set('Vary', 'Origin')
  return res
}

export async function OPTIONS(request: Request) {
  return withCors(new NextResponse(null, { status: 204 }), request.headers.get('origin'))
}

export async function POST(request: NextRequest) {
  const startTime = Date.now()
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') || 'https'
  const clientIp = extractClientIp(request.headers)
  const userAgent = request.headers.get('user-agent') || 'Unknown Client'
  const country = extractRequestCountry(request.headers)
  const adminClient = createAdminClient()

  try {
    let body: any = {}
    try {
      body = await request.json()
    } catch {
      return withCors(
        NextResponse.json({ error: 'Malformed request payload.' }, { status: 400 }),
        origin
      )
    }

    const { email, password, rememberMe, botShieldToken, honeypot } = body || {}

    // 0. Sovereign Anti-Bot & reCAPTCHA Shield Verification
    const shield = await verifyBotShieldSubmission({
      token: botShieldToken,
      honeypot,
      expectedAction: 'login',
      clientIp,
      rateLimitScope: 'client_login_api',
      maxRequestsPerMinute: 12,
      requireToken: true,
      requestHeaders: request.headers,
      allowTrustedBrowserFallback: true,
    })
    if (!shield.allowed) {
      await enforceConstantTime(startTime, 250)
      return withCors(
        NextResponse.json(
          { error: shield.error || 'Automated bot request blocked by security shield.' },
          { status: shield.status || 403 }
        ),
        origin
      )
    }

    // 1. Rigorous input validation & Hash-Flooding DoS mitigation
    const validation = validateAuthInputs(email, password)
    if (!validation.isValid || !validation.normalizedEmail) {
      await recordPortalAuthAttempt(adminClient, {
        email: typeof email === 'string' ? email.trim().toLowerCase() : 'invalid-payload',
        portal: 'clients-web',
        ip: clientIp,
        userAgent,
        country,
        outcome: 'invalid_input',
        blockedAutomatically: true,
        reason: validation.error || 'Rejected malformed client login input',
      })
      await enforceConstantTime(startTime, 300)
      return withCors(
        NextResponse.json(
          { error: validation.error || 'Email and password are required.' },
          { status: 400 }
        ),
        origin
      )
    }

    const normalizedEmail = validation.normalizedEmail

    // 1b. Live Security Gate (IP Blocklist & Emergency Lock Mode)
    const gate = await checkPortalSecurityGate(adminClient, {
      ip: clientIp,
      email: normalizedEmail,
      portal: 'clients-web',
      userAgent,
      country,
    })
    if (!gate.allowed) {
      await enforceConstantTime(startTime, 300)
      return withCors(
        NextResponse.json(
          { error: gate.error },
          {
            status: gate.status || 403,
            headers: gate.retryAfterSeconds
              ? { 'Retry-After': String(gate.retryAfterSeconds) }
              : undefined,
          }
        ),
        origin
      )
    }

    // 2. Sliding-Window Adaptive Rate Limiting
    const rateLimit = checkLoginRateLimit(clientIp, normalizedEmail)
    if (!rateLimit.allowed) {
      await recordPortalAuthAttempt(adminClient, {
        email: normalizedEmail,
        portal: 'clients-web',
        ip: clientIp,
        userAgent,
        country,
        outcome: 'rate_limited',
        blockedAutomatically: true,
        reason: rateLimit.error || 'Client login rate limit triggered',
        policy: gate.policy,
      })
      await enforceConstantTime(startTime, 300)
      return withCors(
        NextResponse.json(
          { error: rateLimit.error },
          {
            status: 429,
            headers: { 'Retry-After': String(rateLimit.retryAfterSeconds || 60) },
          }
        ),
        origin
      )
    }

    // 3. Cryptographic Password Verification via Postgres pgcrypto RPC (with supabase-auth fallback)
    let verifiedUser: any = null

    const { data: rpcUser } = await (adminClient as any).rpc('verify_user_credentials', {
      p_email: normalizedEmail,
      p_password: password,
    })

    if (rpcUser && rpcUser.id) {
      verifiedUser = rpcUser
    } else {
      const { data: authData, error: authErr } = await adminClient.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })
      if (authData?.user?.id && !authErr) {
        verifiedUser = {
          id: authData.user.id,
          email: authData.user.email,
          user_metadata: authData.user.user_metadata,
          app_metadata: authData.user.app_metadata,
        }
      }
    }

    if (!verifiedUser || !verifiedUser.id) {
      recordLoginFailure(clientIp, normalizedEmail)
      await recordPortalAuthAttempt(adminClient, {
        email: normalizedEmail,
        portal: 'clients-web',
        ip: clientIp,
        userAgent,
        country,
        outcome: 'failed_credentials',
        blockedAutomatically: false,
        reason: 'Invalid client email or password',
        policy: gate.policy,
      })
      await enforceConstantTime(startTime, 350)
      return withCors(
        NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 }),
        origin
      )
    }

    // 4. Zero-Trust Client Portal Registration & Isolation Guard
    const regCheck = await verifyRegisteredClientAccount(
      adminClient,
      verifiedUser.id,
      normalizedEmail
    )
    if (!regCheck.allowed || !regCheck.profile) {
      recordLoginFailure(clientIp, normalizedEmail)
      await recordPortalAuthAttempt(adminClient, {
        email: normalizedEmail,
        userId: verifiedUser.id,
        portal: 'clients-web',
        ip: clientIp,
        userAgent,
        country,
        outcome: regCheck.outcome || 'role_denied',
        blockedAutomatically: true,
        reason: regCheck.error || 'Blocked unregistered or non-client account on Client Portal',
        policy: gate.policy,
      })
      await enforceConstantTime(startTime, 350)
      return withCors(
        NextResponse.json(
          {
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
    const role = regCheck.role || 'client'

    const userPhone =
      profile?.phone ||
      profile?.phone_number ||
      verifiedUser.user_metadata?.phone ||
      ''
    const redirectTo =
      profile?.status === 'Pending Verification'
        ? `/verify?email=${encodeURIComponent(normalizedEmail)}&phone=${encodeURIComponent(userPhone)}`
        : '/'

    // 5. Enforce 7-digit Email Verification on direct Client Portal logins unless trusted device cookie is present or express brand checkout
    const forwardedHost = request.headers.get('x-forwarded-host')
    const effectiveBrandHost = (forwardedHost || host || '').split(',')[0].split(':')[0].toLowerCase().trim()
    const isExpressLandingCheckout =
      (Boolean(origin) && isTrustedEcosystemOrigin(origin) && origin !== 'https://client.transhola.com') ||
      (Boolean(effectiveBrandHost) && isTrustedEcosystemHost(effectiveBrandHost) && effectiveBrandHost !== 'client.transhola.com')
    const clientCountry = (profile as any)?.country || country || 'GLOBAL'
    const authPolicy = await resolveClientAuthOtpPolicy(adminClient, clientCountry)

    const trustedCookie = request.cookies.get(CLIENT_TRUSTED_DEVICE_COOKIE)?.value
    const isDeviceTrusted =
      !authPolicy.webRequiresOtpEveryLogin &&
      authPolicy.webTrustedDurationSeconds > 0 &&
      verifyClientTrustedDeviceCookie(
        trustedCookie,
        verifiedUser.id,
        normalizedEmail,
        {
          currentUserAgent: userAgent,
          currentCountry: country || clientCountry,
          requireSameDevice: authPolicy.webRequireOtpOnNewDevice,
          requireSameCountry: authPolicy.webRequireOtpOnIpOrCountryChange,
          maxAllowedWindowSeconds: authPolicy.webTrustedDurationSeconds,
        }
      )

    if (!isExpressLandingCheckout && !isDeviceTrusted) {
      const challenge = await issueClientOtpChallenge({
        userId: verifiedUser.id,
        email: normalizedEmail,
        rememberMe: rememberMe !== false,
        redirectTo,
        country: clientCountry,
        clientIp,
        userAgent,
        otpValidityMinutes: authPolicy.otpCodeExpiryMinutes,
      })

      if (!challenge.ok) {
        return withCors(
          NextResponse.json(
            { error: challenge.error || 'Unable to send email verification code.' },
            { status: 502 }
          ),
          origin
        )
      }

      return withCors(
        NextResponse.json({
          requiresVerification: true,
          challengeToken: challenge.challengeToken,
          email: challenge.email,
          attemptTimeUtc: challenge.attemptTimeUtc,
          ipAddress: challenge.ipAddress,
          expiresInSeconds: challenge.expiresInSeconds,
        }),
        origin
      )
    }

    // 6. Issue real customer HS256 JWT & session cookies (never static admin mock)
    const bundle = await createClientSessionBundle({
      id: verifiedUser.id,
      email: verifiedUser.email || normalizedEmail,
      user_metadata: verifiedUser.user_metadata || {},
      app_metadata: verifiedUser.app_metadata || {},
      profile,
    })

    recordLoginSuccess(clientIp, normalizedEmail)

    const fp = hashSessionFingerprint(`clients-web:${verifiedUser.id}:${clientIp}:${userAgent}`)
    await Promise.all([
      registerPortalSecuritySession(adminClient, {
        sessionFingerprint: fp,
        userId: verifiedUser.id,
        email: normalizedEmail,
        actorName: profile?.full_name || verifiedUser.user_metadata?.full_name || normalizedEmail,
        role,
        portal: 'clients-web',
        ip: clientIp,
        userAgent,
        country,
        ttlHours: gate.policy?.sessionTtlHours || 12,
      }),
      recordPortalAuthAttempt(adminClient, {
        email: normalizedEmail,
        userId: verifiedUser.id,
        portal: 'clients-web',
        ip: clientIp,
        userAgent,
        country,
        outcome: 'success',
        blockedAutomatically: false,
        reason: 'Authenticated Client Portal session established',
        policy: gate.policy,
      }),
    ])

    const res = NextResponse.json({
      success: true,
      user: bundle.user,
      profile,
      session: bundle.session,
      redirectTo,
    })

    applyClientSessionCookies(
      res,
      bundle,
      host,
      proto,
      request.headers.get('x-forwarded-host')
    )

    if (
      isDeviceTrusted &&
      rememberMe !== false &&
      !authPolicy.webRequiresOtpEveryLogin &&
      authPolicy.webTrustedDurationSeconds > 0
    ) {
      res.cookies.set(
        CLIENT_TRUSTED_DEVICE_COOKIE,
        signClientTrustedDeviceCookie(verifiedUser.id, normalizedEmail, {
          ttlSeconds: authPolicy.webTrustedDurationSeconds,
          userAgent,
          country: country || clientCountry,
        }),
        {
          httpOnly: true,
          secure: proto === 'https' || process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: authPolicy.webTrustedDurationSeconds,
        }
      )
    }

    return withCors(res, origin)
  } catch (err: any) {
    await enforceConstantTime(startTime, 300)
    return withCors(
      NextResponse.json({ error: sanitizeAuthError(err) }, { status: 500 }),
      origin
    )
  }
}
