import crypto from 'crypto'

const INTERNAL_RELAY_SECRET =
  process.env.TRANSHOLA_INTERNAL_RELAY_KEY || 'th-internal-otp-relay-7c91e4a2b805d3f6'

const OTP_SIGNING_SECRET =
  process.env.TRANSHOLA_MFA_SECRET ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'th-client-mfa-gate-6c29d48e15a7b03f'

export const CLIENT_TRUSTED_DEVICE_COOKIE = 'th_cw_trusted_device'

export interface ClientOtpEnvelope {
  challengeId: string
  userId: string
  email: string
  rememberMe: boolean
  redirectTo: string
  clientIp: string
  userAgent: string
  attemptTimeUtc: string
  issuedAtMs: number
  expiresAtMs: number
  resendCount: number
  otpDigest: string
}

const CHALLENGE_TTL_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5
const RESEND_COOLDOWN_MS = 25 * 1000

const g = globalThis as unknown as {
  __CW_OTP_STATE__?: Map<string, { attempts: number; used: boolean; expiresAtMs: number }>
}
if (!g.__CW_OTP_STATE__) {
  g.__CW_OTP_STATE__ = new Map()
}
const stateMap = g.__CW_OTP_STATE__

function deriveAesKey(): Buffer {
  return crypto.createHash('sha256').update(`cw-aes::${OTP_SIGNING_SECRET}`).digest()
}

function computeOtpDigest(challengeId: string, email: string, otpCode: string): string {
  return crypto
    .createHmac('sha256', OTP_SIGNING_SECRET)
    .update(`cw-otp:${challengeId}:${email.toLowerCase()}:${otpCode}`)
    .digest('hex')
}

export function signClientTrustedDeviceCookie(userId: string, email: string): string {
  const expSec = Math.floor(Date.now() / 1000) + 30 * 24 * 3600
  const payload = `v1.${userId}.${Buffer.from(email.toLowerCase()).toString('base64url')}.${expSec}`
  const sig = crypto.createHmac('sha256', OTP_SIGNING_SECRET).update(payload).digest('hex')
  return `${payload}.${sig}`
}

export function verifyClientTrustedDeviceCookie(
  cookieVal: string | undefined | null,
  expectedUserId: string,
  expectedEmail: string
): boolean {
  if (!cookieVal) return false
  const parts = cookieVal.split('.')
  if (parts.length !== 5 || parts[0] !== 'v1') return false
  const [, uid, emailB64, expStr, sig] = parts
  const expSec = Number(expStr)
  if (uid !== expectedUserId || !Number.isFinite(expSec) || expSec <= Math.floor(Date.now() / 1000)) {
    return false
  }
  try {
    const decodedEmail = Buffer.from(emailB64, 'base64url').toString('utf8')
    if (decodedEmail !== expectedEmail.toLowerCase()) return false
    const payload = `v1.${uid}.${emailB64}.${expStr}`
    const expectedSig = crypto.createHmac('sha256', OTP_SIGNING_SECRET).update(payload).digest('hex')
    return (
      sig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedSig, 'hex'))
    )
  } catch {
    return false
  }
}

function sealEnvelope(env: ClientOtpEnvelope): string {
  const key = deriveAesKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(JSON.stringify(env), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`
}

function openEnvelope(token: string): ClientOtpEnvelope | null {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return null
  try {
    const iv = Buffer.from(parts[0], 'base64url')
    const tag = Buffer.from(parts[1], 'base64url')
    const data = Buffer.from(parts[2], 'base64url')
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveAesKey(), iv)
    decipher.setAuthTag(tag)
    const dec = Buffer.concat([decipher.update(data), decipher.final()])
    return JSON.parse(dec.toString('utf8')) as ClientOtpEnvelope
  } catch {
    return null
  }
}

async function sendOtpViaSuperAdminRelay(params: {
  email: string
  otpCode: string
  ipAddress: string
  userAgent: string
  attemptTimeUtc: string
}): Promise<boolean> {
  const endpoints = [
    process.env.SUPERADMIN_INTERNAL_URL
      ? `${process.env.SUPERADMIN_INTERNAL_URL}/api/auth-login-otp-email`
      : 'http://superadmin-service:80/api/auth-login-otp-email',
    'http://superadmin-service:3000/api/auth-login-otp-email',
    'https://admin.transhola.com/api/auth-login-otp-email',
  ]

  for (const url of endpoints) {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 3000)
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-transhola-internal-gate': INTERNAL_RELAY_SECRET,
        },
        body: JSON.stringify({
          email: params.email,
          otpCode: params.otpCode,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          attemptTimeUtc: params.attemptTimeUtc,
          portal: 'client',
        }),
        signal: ctrl.signal,
      })
      clearTimeout(timer)
      if (res.ok) return true
    } catch {
      // Fallback
    }
  }
  return false
}

export async function issueClientOtpChallenge(params: {
  userId: string
  email: string
  rememberMe: boolean
  redirectTo: string
  clientIp: string
  userAgent: string
  resendCount?: number
}) {
  const otpCode = String(crypto.randomInt(1_000_000, 10_000_000))
  const challengeId = crypto.randomBytes(16).toString('hex')
  const now = Date.now()
  const attemptTimeUtc = new Date(now).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
  const normalizedEmail = params.email.trim().toLowerCase()

  const env: ClientOtpEnvelope = {
    challengeId,
    userId: params.userId,
    email: normalizedEmail,
    rememberMe: params.rememberMe,
    redirectTo: params.redirectTo,
    clientIp: params.clientIp || 'Unknown',
    userAgent: params.userAgent || 'Unknown Browser',
    attemptTimeUtc,
    issuedAtMs: now,
    expiresAtMs: now + CHALLENGE_TTL_MS,
    resendCount: params.resendCount ?? 0,
    otpDigest: computeOtpDigest(challengeId, normalizedEmail, otpCode),
  }

  stateMap.set(challengeId, { attempts: 0, used: false, expiresAtMs: env.expiresAtMs })

  const sent = await sendOtpViaSuperAdminRelay({
    email: normalizedEmail,
    otpCode,
    ipAddress: env.clientIp,
    userAgent: env.userAgent,
    attemptTimeUtc,
  })

  if (!sent) {
    return {
      ok: false,
      error: 'Unable to send verification code to your registered email. Please try again.',
    }
  }

  return {
    ok: true,
    challengeToken: sealEnvelope(env),
    email: normalizedEmail,
    attemptTimeUtc,
    ipAddress: env.clientIp,
    expiresInSeconds: 600,
  }
}

export function verifyClientOtpCode(challengeToken: string, otpCode: string) {
  const clean = String(otpCode || '').replace(/\D/g, '').trim()
  if (clean.length !== 7) {
    return { ok: false, error: 'Please enter the 7-digit verification code sent to your email.' }
  }
  const env = openEnvelope(challengeToken)
  if (!env) {
    return { ok: false, error: 'Invalid or expired verification session. Please sign in again.' }
  }
  if (Date.now() > env.expiresAtMs) {
    return { ok: false, error: 'Verification code has expired. Please request a new code.' }
  }
  let st = stateMap.get(env.challengeId)
  if (!st) {
    st = { attempts: 0, used: false, expiresAtMs: env.expiresAtMs }
    stateMap.set(env.challengeId, st)
  }
  if (st.used) {
    return { ok: false, error: 'This code has already been used. Please sign in again.' }
  }
  if (st.attempts >= MAX_ATTEMPTS) {
    return { ok: false, error: 'Maximum verification attempts exceeded. Please sign in again.' }
  }

  const expected = computeOtpDigest(env.challengeId, env.email, clean)
  const match =
    expected.length === env.otpDigest.length &&
    crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(env.otpDigest, 'hex'))

  if (!match) {
    st.attempts += 1
    const rem = Math.max(0, MAX_ATTEMPTS - st.attempts)
    return {
      ok: false,
      error:
        rem > 0
          ? `Incorrect verification code. ${rem} attempt${rem === 1 ? '' : 's'} remaining.`
          : 'Too many incorrect attempts. Please sign in again.',
    }
  }

  st.used = true
  return { ok: true, envelope: env }
}

export async function resendClientOtpCode(
  challengeToken: string,
  clientIp: string,
  userAgent: string
) {
  const env = openEnvelope(challengeToken)
  if (!env) {
    return { ok: false, error: 'Verification session expired. Please sign in again.' }
  }
  const elapsed = Date.now() - env.issuedAtMs
  if (elapsed < RESEND_COOLDOWN_MS) {
    return {
      ok: false,
      error: `Please wait ${Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000)}s before requesting another code.`,
    }
  }
  if (env.resendCount >= 4) {
    return { ok: false, error: 'Maximum resend limit reached. Please start a fresh login.' }
  }
  const prev = stateMap.get(env.challengeId)
  if (prev) prev.used = true

  return issueClientOtpChallenge({
    userId: env.userId,
    email: env.email,
    rememberMe: env.rememberMe,
    redirectTo: env.redirectTo,
    clientIp: clientIp || env.clientIp,
    userAgent: userAgent || env.userAgent,
    resendCount: env.resendCount + 1,
  })
}
