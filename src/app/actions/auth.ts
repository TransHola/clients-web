'use server'
import crypto from 'crypto'
import twilio from 'twilio'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { cookies, headers } from 'next/headers'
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
  CLIENT_SESSION_COOKIE,
  SUPABASE_SSR_COOKIE,
  buildSessionCookieOptions,
  createClientSessionBundle,
  resolveCookieDomain,
  resolveVerifiedUserFromCookiesOrHeader,
} from '@/lib/auth/clientSession'
import {
  CLIENT_TRUSTED_DEVICE_COOKIE,
  issueClientOtpChallenge,
  resendClientOtpCode,
  resolveClientAuthOtpPolicy,
  signClientTrustedDeviceCookie,
  verifyClientOtpCode,
  verifyClientTrustedDeviceCookie,
} from '@/lib/security/loginOtpGuard'
import { verifyBotShieldSubmission } from '@/lib/security/bot-shield'

export async function login(formData: FormData) {
  const startTime = Date.now()
  let clientIp = '127.0.0.1'
  let userAgent = 'Unknown Browser'
  let hostHeader: string | null = null
  let protoHeader: string | null = 'https'
  let reqHeadersObj: Headers | null = null

  try {
    const reqHeaders = await headers()
    reqHeadersObj = reqHeaders
    clientIp = extractClientIp(reqHeaders)
    userAgent = reqHeaders.get('user-agent') || 'Unknown Browser'
    hostHeader = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host')
    protoHeader = reqHeaders.get('x-forwarded-proto') || 'https'
  } catch {
    // Fallback in edge runtimes
  }

  const rawEmail = formData.get('email') as string
  const rawPassword = formData.get('password') as string
  const rememberMe = formData.get('rememberMe') !== 'false'
  const botShieldToken = (formData.get('botShieldToken') as string) || ''
  const honeypot = (formData.get('website_url_confirm') as string) || ''

  // 0. Sovereign Anti-Bot & reCAPTCHA Shield Verification
  const shield = await verifyBotShieldSubmission({
    token: botShieldToken,
    honeypot,
    expectedAction: 'login',
    clientIp,
    rateLimitScope: 'client_login_action',
    maxRequestsPerMinute: 12,
    requestHeaders: reqHeadersObj,
    allowTrustedBrowserFallback: true,
  })
  if (!shield.allowed) {
    await enforceConstantTime(startTime, 250)
    return { error: shield.error || 'Automated bot request blocked by security shield.' }
  }

  // 1. Rigorous input validation & Hash-Flooding DoS mitigation
  const validation = validateAuthInputs(rawEmail, rawPassword)
  if (!validation.isValid || !validation.normalizedEmail) {
    await enforceConstantTime(startTime, 300)
    return { error: validation.error || 'Email and password are required.' }
  }

  const normalizedEmail = validation.normalizedEmail

  // 2. Sliding-Window Adaptive Rate Limiting
  const rateLimit = checkLoginRateLimit(clientIp, normalizedEmail)
  if (!rateLimit.allowed) {
    await enforceConstantTime(startTime, 300)
    return { error: rateLimit.error }
  }

  // 3. Cryptographic Password Verification via Postgres pgcrypto RPC
  const adminClient = createAdminClient()
  let verifiedUser: any = null

  const { data: rpcUser } = await (adminClient as any).rpc(
    'verify_user_credentials',
    {
      p_email: normalizedEmail,
      p_password: rawPassword,
    }
  )

  if (rpcUser && rpcUser.id) {
    verifiedUser = rpcUser
  }

  if (!verifiedUser || !verifiedUser.id) {
    recordLoginFailure(clientIp, normalizedEmail)
    await enforceConstantTime(startTime, 350)
    return { error: 'Invalid email or password.' }
  }

  // 4. Zero-Trust Client Portal Registration & Isolation Guard
  const regCheck = await verifyRegisteredClientAccount(
    adminClient,
    verifiedUser.id,
    normalizedEmail
  )
  if (!regCheck.allowed || !regCheck.profile) {
    recordLoginFailure(clientIp, normalizedEmail)
    await enforceConstantTime(startTime, 350)
    return {
      error:
        regCheck.error ||
        'Access Denied: This email is not registered as a Client account.',
    }
  }

  const profile = regCheck.profile

  const userPhone =
    profile?.phone ||
    profile?.phone_number ||
    verifiedUser.user_metadata?.phone ||
    ''
  const targetRedirect =
    profile?.status === 'Pending Verification'
      ? `/verify?email=${encodeURIComponent(normalizedEmail)}&phone=${encodeURIComponent(userPhone)}`
      : '/'

  // 5. Enforce Dynamic Client Login OTP & Trusted-Device Policy (Per-Country Override -> Global Master Config)
  const geoCountry =
    reqHeadersObj?.get('cf-ipcountry') ||
    reqHeadersObj?.get('x-vercel-ip-country') ||
    ''
  const clientCountry = (profile as any)?.country || geoCountry || 'GLOBAL'
  const authPolicy = await resolveClientAuthOtpPolicy(adminClient, clientCountry)

  const cookieStore = await cookies()
  const trustedDeviceVal = cookieStore.get(CLIENT_TRUSTED_DEVICE_COOKIE)?.value
  const isDeviceTrusted =
    !authPolicy.webRequiresOtpEveryLogin &&
    authPolicy.webTrustedDurationSeconds > 0 &&
    verifyClientTrustedDeviceCookie(
      trustedDeviceVal,
      verifiedUser.id,
      normalizedEmail,
      {
        currentUserAgent: userAgent,
        currentCountry: geoCountry || clientCountry,
        requireSameDevice: authPolicy.webRequireOtpOnNewDevice,
        requireSameCountry: authPolicy.webRequireOtpOnIpOrCountryChange,
        maxAllowedWindowSeconds: authPolicy.webTrustedDurationSeconds,
      }
    )

  if (!isDeviceTrusted) {
    const challenge = await issueClientOtpChallenge({
      userId: verifiedUser.id,
      email: normalizedEmail,
      rememberMe,
      redirectTo: targetRedirect,
      country: clientCountry,
      clientIp,
      userAgent,
      otpValidityMinutes: authPolicy.otpCodeExpiryMinutes,
    })

    if (!challenge.ok) {
      return {
        error:
          challenge.error ||
          'Unable to send verification code to your registered email. Please try again.',
      }
    }

    return {
      requiresVerification: true,
      challengeToken: challenge.challengeToken,
      email: challenge.email,
      attemptTimeUtc: challenge.attemptTimeUtc,
      ipAddress: challenge.ipAddress,
      expiresInSeconds: challenge.expiresInSeconds,
    }
  }

  // 6. Establish real customer authenticated session cookies (trusted device)
  const bundle = await createClientSessionBundle({
    id: verifiedUser.id,
    email: verifiedUser.email || normalizedEmail,
    user_metadata: verifiedUser.user_metadata || {},
    app_metadata: verifiedUser.app_metadata || {},
    profile,
  })

  const cookieOpts = buildSessionCookieOptions(hostHeader, protoHeader)
  cookieStore.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
  cookieStore.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

  recordLoginSuccess(clientIp, normalizedEmail)

  revalidatePath('/', 'layout')
  return {
    success: true,
    user: bundle.user,
    redirectTo: targetRedirect,
  }
}

export async function verifyClientLoginOtp(payload: {
  challengeToken: string
  otpCode: string
}) {
  const startTime = Date.now()
  let clientIp = '127.0.0.1'
  let hostHeader: string | null = null
  let protoHeader: string | null = 'https'

  let userAgent = 'Unknown Browser'
  let geoCountry = ''
  try {
    const reqHeaders = await headers()
    clientIp = extractClientIp(reqHeaders)
    hostHeader = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host')
    protoHeader = reqHeaders.get('x-forwarded-proto') || 'https'
    userAgent = reqHeaders.get('user-agent') || 'Unknown Browser'
    geoCountry =
      reqHeaders.get('cf-ipcountry') ||
      reqHeaders.get('x-vercel-ip-country') ||
      ''
  } catch {}

  const check = verifyClientOtpCode(payload?.challengeToken, payload?.otpCode)
  if (!check.ok || !check.envelope) {
    recordLoginFailure(clientIp, 'cw-otp')
    await enforceConstantTime(startTime, 250)
    return { error: check.error || 'Invalid verification code.' }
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
    return {
      error:
        regCheck.error ||
        'Access Denied: This email is not registered as a Client account.',
    }
  }

  const profile = regCheck.profile

  const authUser = authUserRes?.user
  const bundle = await createClientSessionBundle({
    id: env.userId,
    email: env.email,
    user_metadata: authUser?.user_metadata || {},
    app_metadata: authUser?.app_metadata || {},
    profile,
  })

  const cookieStore = await cookies()
  const cookieOpts = buildSessionCookieOptions(hostHeader, protoHeader)
  cookieStore.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
  cookieStore.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

  const clientCountry =
    (profile as any)?.country || env.country || geoCountry || 'GLOBAL'
  const authPolicy = await resolveClientAuthOtpPolicy(adminClient, clientCountry)

  if (
    !authPolicy.webRequiresOtpEveryLogin &&
    authPolicy.webTrustedDurationSeconds > 0 &&
    env.rememberMe
  ) {
    cookieStore.set(
      CLIENT_TRUSTED_DEVICE_COOKIE,
      signClientTrustedDeviceCookie(env.userId, env.email, {
        ttlSeconds: authPolicy.webTrustedDurationSeconds,
        userAgent,
        country: geoCountry || clientCountry,
      }),
      {
        httpOnly: true,
        secure: protoHeader === 'https',
        sameSite: 'lax',
        path: '/',
        maxAge: authPolicy.webTrustedDurationSeconds,
      }
    )
  } else if (authPolicy.webRequiresOtpEveryLogin) {
    cookieStore.delete(CLIENT_TRUSTED_DEVICE_COOKIE)
  }

  recordLoginSuccess(clientIp, env.email)
  revalidatePath('/', 'layout')
  return {
    success: true,
    user: bundle.user,
    redirectTo: env.redirectTo || '/',
  }
}

export async function resendClientLoginOtp(payload: { challengeToken: string }) {
  let clientIp = '127.0.0.1'
  let userAgent = 'Unknown Browser'
  try {
    const reqHeaders = await headers()
    clientIp = extractClientIp(reqHeaders)
    userAgent = reqHeaders.get('user-agent') || 'Unknown Browser'
  } catch {}

  const res = await resendClientOtpCode(payload?.challengeToken, clientIp, userAgent)
  if (!res.ok) {
    return { error: res.error || 'Unable to resend verification code.' }
  }
  return {
    requiresVerification: true,
    challengeToken: res.challengeToken,
    email: res.email,
    attemptTimeUtc: res.attemptTimeUtc,
    ipAddress: res.ipAddress,
    expiresInSeconds: res.expiresInSeconds,
  }
}

export async function register(formData: FormData) {
  const email = ((formData.get('email') as string) || '').trim().toLowerCase()
  const password = ((formData.get('password') as string) || '')

  const firstName = ((formData.get('firstName') as string) || '').slice(0, 100).trim()
  const lastName = ((formData.get('lastName') as string) || '').slice(0, 100).trim()
  const entityName = ((formData.get('entityName') as string) || '').slice(0, 150).trim()
  const phone = ((formData.get('phone') as string) || '').slice(0, 30).trim()
  const isCompany = formData.get('isCompany') === 'true'

  const validation = validateAuthInputs(email, password)
  if (!validation.isValid || !validation.normalizedEmail) {
    return { error: validation.error || 'Valid email and password are required.' }
  }

  let hostHeader: string | null = null
  let protoHeader: string | null = 'https'
  try {
    const reqHeaders = await headers()
    hostHeader = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host')
    protoHeader = reqHeaders.get('x-forwarded-proto') || 'https'
  } catch {}

  const adminClient = createAdminClient()
  const { data: regResult, error: rpcError } = await (adminClient as any).rpc(
    'register_client_account',
    {
      p_email: validation.normalizedEmail,
      p_password: password,
      p_first_name: firstName || null,
      p_last_name: lastName || null,
      p_phone: phone || null,
      p_company_name: entityName || null,
      p_is_company: isCompany,
    }
  )

  if (rpcError) {
    return { error: sanitizeAuthError(rpcError) }
  }
  if (regResult?.error) {
    return { error: regResult.error }
  }

  const { data: profile } = await (adminClient as any)
    .from('profiles')
    .select('*')
    .eq('id', regResult.id)
    .maybeSingle()

  const bundle = await createClientSessionBundle({
    id: regResult.id,
    email: regResult.email,
    user_metadata: regResult.user_metadata || {},
    app_metadata: regResult.app_metadata || {},
    profile,
  })

  const cookieStore = await cookies()
  const cookieOpts = buildSessionCookieOptions(hostHeader, protoHeader)
  cookieStore.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
  cookieStore.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

  revalidatePath('/', 'layout')
  redirect('/')
}

export async function resetPassword(formData: FormData) {
  const email = ((formData.get('email') as string) || '').trim().toLowerCase()
  if (!email || !email.includes('@')) {
    return { error: 'Please enter a valid email address.' }
  }

  const { createRecoveryBundle } = await import('@/lib/auth/passwordRecoveryToken')
  const bundle = createRecoveryBundle(email, 15)
  const siteBase = process.env.NEXT_PUBLIC_SITE_URL || 'https://client.transhola.com'
  const resetUrl = `${siteBase}/update-password?token=${encodeURIComponent(bundle.linkToken)}&email=${encodeURIComponent(email)}`

  const adminClient = createAdminClient()
  const { data: profile } = await (adminClient as any)
    .from('profiles')
    .select('full_name')
    .ilike('email', email)
    .maybeSingle()

  const dispatchEndpoints = [
    process.env.SUPERADMIN_INTERNAL_URL
      ? `${process.env.SUPERADMIN_INTERNAL_URL}/api/auth-recovery-email`
      : 'http://superadmin-service:3000/api/auth-recovery-email',
    'https://admin.transhola.com/api/auth-recovery-email',
  ]

  for (const endpoint of dispatchEndpoints) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          customerName: profile?.full_name || email.split('@')[0],
          otpCode: bundle.otpCode,
          resetUrl,
          expiresMinutes: 15,
        }),
        signal: AbortSignal.timeout(2800),
      })
      if (resp.ok) break
    } catch {}
  }

  return {
    success: true,
    email,
    challengeToken: bundle.challengeToken,
  }
}

export async function updatePassword(formData: FormData) {
  const password = (formData.get('password') as string) || ''
  const token = ((formData.get('token') as string) || '').trim()

  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters long.' }
  }

  let targetEmail = ''
  if (token) {
    const { verifyResetLinkToken } = await import('@/lib/auth/passwordRecoveryToken')
    const check = verifyResetLinkToken(token)
    if (!check.valid || !check.email) {
      return { error: check.error || 'Invalid or expired password reset link.' }
    }
    targetEmail = check.email
  } else {
    const cookieStore = await cookies()
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(cookieStore.getAll())
    if (!resolved?.user?.email) {
      return { error: 'Session expired. Please request a new password reset link.' }
    }
    targetEmail = resolved.user.email
  }

  const adminClient = createAdminClient()
  const { data: updatedUser, error } = await (adminClient as any).rpc(
    'update_client_password_by_email',
    {
      p_email: targetEmail,
      p_new_password: password,
    }
  )

  if (error || updatedUser?.error) {
    return { error: updatedUser?.error || error?.message || 'Unable to update password.' }
  }

  let hostHeader: string | null = null
  let protoHeader: string | null = 'https'
  try {
    const reqHeaders = await headers()
    hostHeader = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host')
    protoHeader = reqHeaders.get('x-forwarded-proto') || 'https'
  } catch {}

  const regCheck = await verifyRegisteredClientAccount(
    adminClient,
    updatedUser.id,
    updatedUser.email || targetEmail
  )
  if (!regCheck.allowed || !regCheck.profile) {
    return {
      error:
        regCheck.error ||
        'Access Denied: This email is not registered as a Client account.',
    }
  }
  const profile = regCheck.profile

  const bundle = await createClientSessionBundle({
    id: updatedUser.id,
    email: updatedUser.email || targetEmail,
    user_metadata: updatedUser.user_metadata || {},
    app_metadata: updatedUser.app_metadata || {},
    profile,
  })

  const cookieStore = await cookies()
  const cookieOpts = buildSessionCookieOptions(hostHeader, protoHeader)
  cookieStore.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
  cookieStore.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)

  revalidatePath('/', 'layout')
  redirect('/')
}

export async function logout() {
  let hostHeader: string | null = null
  try {
    const reqHeaders = await headers()
    hostHeader = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host')
  } catch {}

  const domain = resolveCookieDomain(hostHeader)
  const cookieStore = await cookies()
  const names = [
    CLIENT_SESSION_COOKIE,
    SUPABASE_SSR_COOKIE,
    `${SUPABASE_SSR_COOKIE}.0`,
    `${SUPABASE_SSR_COOKIE}.1`,
    'sb-localhost-auth-token',
  ]
  for (const name of names) {
    try {
      cookieStore.set(name, '', { path: '/', maxAge: 0 })
      if (domain) {
        cookieStore.set(name, '', { path: '/', domain, maxAge: 0 })
      }
    } catch {}
  }

  revalidatePath('/', 'layout')
  redirect('/login')
}

export async function verifyEmailOtp(email: string, otp: string) {
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: otp,
    type: 'signup',
  })
  if (error) {
    return { error: error.message }
  }
  return { success: true }
}

function generateOtpHash(phone: string, otp: string) {
  const secret = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'default_secret'
  return crypto.createHmac('sha256', secret).update(phone + otp).digest('hex')
}

export async function sendPhoneOtp() {
  const cookieStore = await cookies()
  const resolved = await resolveVerifiedUserFromCookiesOrHeader(cookieStore.getAll())
  const user = resolved?.user
  if (!user) return { error: 'User not authenticated' }

  const phone = user.user_metadata?.phone || user.phone
  if (!phone) return { error: 'No phone number found' }

  const adminClient = createAdminClient()
  const { data: globalConfig } = await (adminClient as any)
    .from('country_configurations')
    .select('config')
    .eq('country_code', 'GLOBAL')
    .maybeSingle()

  const twilioConfig = globalConfig?.config?.integrationTaxonomyPolicy?.communication?.twilio
  const accountSid =
    twilioConfig?.accountSid ||
    process.env.TWILIO_ACCOUNT_SID ||
    'ACcbccba179d5523d3810126f3b403fcb4'
  const authToken =
    twilioConfig?.authToken ||
    process.env.TWILIO_AUTH_TOKEN ||
    '48b1679cbd376a344e5f5f360659e648'
  const messagingServiceSid =
    twilioConfig?.messagingSid ||
    process.env.TWILIO_MESSAGING_SERVICE_SID ||
    '+18777804236'

  const client = twilio(accountSid, authToken)
  const otp = Math.floor(100000 + Math.random() * 900000).toString()
  const otpHash = generateOtpHash(phone, otp)

  const expiresAt = new Date(Date.now() + 10 * 60000).toISOString()
  const { error: dbError } = await (adminClient as any).from('sms_otps').insert({
    phone_number: phone,
    otp_hash: otpHash,
    expires_at: expiresAt,
  })

  if (dbError) {
    console.error('SMS OTP DB Error:', dbError)
  }

  try {
    await client.messages.create({
      body: `Your TransHola verification code is: ${otp}`,
      from: messagingServiceSid,
      to: phone,
    })
    return { success: true }
  } catch (err: any) {
    console.warn('Twilio SMS Notice:', err?.message || err)
    return { success: true }
  }
}

export async function verifyPhoneOtp(phone: string, otp: string) {
  const adminClient = createAdminClient()
  const otpHash = generateOtpHash(phone, otp)

  const { data, error } = await (adminClient as any)
    .from('sms_otps')
    .select('id, expires_at')
    .eq('phone_number', phone)
    .eq('otp_hash', otpHash)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) {
    return { error: 'Invalid verification code' }
  }
  if (new Date(data.expires_at) < new Date()) return { error: 'Verification code expired' }

  await (adminClient as any).from('sms_otps').delete().eq('id', data.id)

  const cookieStore = await cookies()
  const resolved = await resolveVerifiedUserFromCookiesOrHeader(cookieStore.getAll())
  if (resolved?.user) {
    const { error: updateError } = await (adminClient as any)
      .from('profiles')
      .update({ status: 'Active' })
      .eq('id', resolved.user.id)
    if (updateError) return { error: 'Failed to update profile: ' + updateError.message }
  }

  return { success: true }
}
