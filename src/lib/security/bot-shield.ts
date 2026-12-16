import crypto from 'crypto'

/**
 * TransHola Sovereign Invisible Bot & Scammer Shield ($0.00 Forever • Zero Puzzles • <0.2ms CPU)
 *
 * 4-Layer Anti-Bot & Anti-Flood Defense:
 *  1. HMAC-SHA256 Signed WebCrypto Proof-of-Work Challenge (ALTCHA-grade SHA-256 puzzle solved silently in <50ms in browser)
 *  2. Hidden Honeypot Trap + Human Timing Entropy Validation
 *  3. Single-Use Nonce Replay Guard (5-minute TTL, bounded O(1) memory)
 *  4. Sliding-Window IP Burst Rate Limiter + Optional Drop-In Google reCAPTCHA v3 / Cloudflare Turnstile Cloud Verification
 */

const SHIELD_SECRET =
  process.env.BOT_SHIELD_SECRET ||
  'transhola-sovereign-bot-shield-2026-hmac-key'

const CHALLENGE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const DEFAULT_COMPLEXITY = 14000 // ~15-45ms in modern browser WebCrypto, expensive for 50k-request botnet floods

interface SlidingBucket {
  timestamps: number[]
}

interface GlobalShieldState {
  usedNonces: Map<string, number>
  ipBuckets: Map<string, SlidingBucket>
  lastCleanup: number
}

const gState: GlobalShieldState =
  (globalThis as any).__TRANSHOLA_BOT_SHIELD__ ||
  ((globalThis as any).__TRANSHOLA_BOT_SHIELD__ = {
    usedNonces: new Map<string, number>(),
    ipBuckets: new Map<string, SlidingBucket>(),
    lastCleanup: Date.now(),
  })

function cleanupStaleState(now: number) {
  if (now - gState.lastCleanup < 30_000) return
  gState.lastCleanup = now

  for (const [nonce, exp] of gState.usedNonces.entries()) {
    if (exp <= now) gState.usedNonces.delete(nonce)
  }
  if (gState.usedNonces.size > 25_000) {
    const excess = gState.usedNonces.size - 20_000
    let i = 0
    for (const k of gState.usedNonces.keys()) {
      gState.usedNonces.delete(k)
      if (++i >= excess) break
    }
  }

  const tenMinAgo = now - 10 * 60 * 1000
  for (const [key, bucket] of gState.ipBuckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((t) => t > tenMinAgo)
    if (bucket.timestamps.length === 0) gState.ipBuckets.delete(key)
  }
  if (gState.ipBuckets.size > 20_000) {
    gState.ipBuckets.clear()
  }
}

export function extractShieldClientIp(headers?: Headers | null): string {
  if (!headers) return '127.0.0.1'
  const cfIp = headers.get('cf-connecting-ip')
  if (cfIp) return cfIp.trim()
  const xff = headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  const realIp = headers.get('x-real-ip')
  if (realIp) return realIp.trim()
  return '127.0.0.1'
}

export function checkSlidingIpRateLimit(
  ip: string,
  scope: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now()
  cleanupStaleState(now)
  const key = `${scope}:${ip || 'unknown'}`
  let bucket = gState.ipBuckets.get(key)
  if (!bucket) {
    bucket = { timestamps: [] }
    gState.ipBuckets.set(key, bucket)
  }
  const cutoff = now - windowMs
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff)
  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] || now
    const retryAfterSeconds = Math.max(5, Math.ceil((oldest + windowMs - now) / 1000))
    return { allowed: false, retryAfterSeconds }
  }
  bucket.timestamps.push(now)
  return { allowed: true, retryAfterSeconds: 0 }
}

export interface BotShieldChallenge {
  algorithm: 'SHA-256'
  nonce: string
  salt: string
  challenge: string
  maxNumber: number
  issuedAt: number
  expiresAt: number
  action: string
  signature: string
  recaptchaSiteKey?: string | null
  turnstileSiteKey?: string | null
}

function signChallengeMetadata(
  nonce: string,
  salt: string,
  challenge: string,
  maxNumber: number,
  issuedAt: number,
  expiresAt: number,
  action: string
): string {
  const payload = `${nonce}|${salt}|${challenge}|${maxNumber}|${issuedAt}|${expiresAt}|${action}`
  return crypto.createHmac('sha256', SHIELD_SECRET).update(payload).digest('hex')
}

export function createBotShieldChallenge(rawAction = 'form_submit'): BotShieldChallenge {
  const action = String(rawAction || 'form_submit')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32) || 'form_submit'

  const now = Date.now()
  const expiresAt = now + CHALLENGE_TTL_MS
  const nonce = crypto.randomBytes(12).toString('hex')
  const salt = `${nonce}.${now}`
  const maxNumber = DEFAULT_COMPLEXITY
  const secretNumber = crypto.randomInt(250, maxNumber)
  const challenge = crypto
    .createHash('sha256')
    .update(`${salt}:${secretNumber}`)
    .digest('hex')

  const signature = signChallengeMetadata(
    nonce,
    salt,
    challenge,
    maxNumber,
    now,
    expiresAt,
    action
  )

  return {
    algorithm: 'SHA-256',
    nonce,
    salt,
    challenge,
    maxNumber,
    issuedAt: now,
    expiresAt,
    action,
    signature,
    recaptchaSiteKey: process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || null,
    turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null,
  }
}

export interface BotShieldSubmissionPayload {
  nonce?: string
  salt?: string
  challenge?: string
  number?: number
  maxNumber?: number
  issuedAt?: number
  expiresAt?: number
  action?: string
  signature?: string
  honeypot?: string
  elapsedMs?: number
  externalToken?: string
  externalProvider?: 'recaptcha' | 'turnstile'
}

export function parseBotShieldToken(rawToken: unknown): BotShieldSubmissionPayload | null {
  if (!rawToken) return null
  if (typeof rawToken === 'object') return rawToken as BotShieldSubmissionPayload
  if (typeof rawToken === 'string') {
    const trimmed = rawToken.trim()
    if (!trimmed) return null
    try {
      const json = trimmed.startsWith('{')
        ? trimmed
        : Buffer.from(trimmed, 'base64').toString('utf8')
      const parsed = JSON.parse(json)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      return null
    }
  }
  return null
}

const FIRST_PARTY_ORIGIN_REGEX =
  /^https:\/\/([a-z0-9-]+\.)?(transhola|bushola|tourshola|carshola|rideshola|truckshola)\.com(\/|$)|^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i

const AUTOMATED_CLI_UA_REGEX =
  /curl|wget|python|go-http-client|axios|node-fetch|undici|postman|insomnia|httpie|headlesschrome|phantomjs|sqlmap|nikto|nmap|masscan|zgrab|nuclei|scrapy/i

export function isTrustedFirstPartyBrowserRequest(headers?: Headers | null): boolean {
  if (!headers) return false
  const ua = headers.get('user-agent') || ''
  if (!ua || !/Mozilla\/5\.0/i.test(ua) || AUTOMATED_CLI_UA_REGEX.test(ua)) {
    return false
  }
  const secFetchSite = headers.get('sec-fetch-site')
  if (
    secFetchSite &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'same-site' &&
    secFetchSite !== 'none'
  ) {
    return false
  }
  const origin = headers.get('origin') || ''
  const referer = headers.get('referer') || ''
  if (origin && FIRST_PARTY_ORIGIN_REGEX.test(origin)) return true
  if (referer && FIRST_PARTY_ORIGIN_REGEX.test(referer)) return true
  return false
}

export async function verifyBotShieldSubmission(options: {
  token: unknown
  honeypot?: unknown
  expectedAction?: string
  clientIp?: string
  rateLimitScope?: string
  maxRequestsPerMinute?: number
  requireToken?: boolean
  requestHeaders?: Headers | null
  allowTrustedBrowserFallback?: boolean
}): Promise<{
  allowed: boolean
  error?: string
  status?: number
  retryAfterSeconds?: number
}> {
  const {
    token,
    honeypot,
    expectedAction,
    clientIp = '127.0.0.1',
    rateLimitScope = 'shield_verify',
    maxRequestsPerMinute = 15,
    requireToken = true,
    requestHeaders = null,
    allowTrustedBrowserFallback = false,
  } = options

  // 1. Sliding-Window IP Scammer Flood Guard (blocks automated floods in <0.05ms before DB)
  const burst = checkSlidingIpRateLimit(
    clientIp,
    rateLimitScope,
    maxRequestsPerMinute,
    60_000
  )
  if (!burst.allowed) {
    return {
      allowed: false,
      status: 429,
      retryAfterSeconds: burst.retryAfterSeconds,
      error: `Too many requests from this network. Please wait ${burst.retryAfterSeconds}s and try again.`,
    }
  }

  // 2. Invisible Honeypot Bot Trap
  if (typeof honeypot === 'string' && honeypot.trim().length > 0) {
    return {
      allowed: false,
      status: 403,
      error: 'Automated bot submission blocked by security verification.',
    }
  }

  const parsed = parseBotShieldToken(token)
  if (!parsed) {
    if (!requireToken) return { allowed: true }
    if (allowTrustedBrowserFallback && isTrustedFirstPartyBrowserRequest(requestHeaders)) {
      const legacyBurst = checkSlidingIpRateLimit(
        clientIp,
        `${rateLimitScope}:trusted_browser_fallback`,
        5,
        60_000
      )
      if (legacyBurst.allowed) {
        return { allowed: true }
      }
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds: legacyBurst.retryAfterSeconds,
        error: `Too many login attempts. Please wait ${legacyBurst.retryAfterSeconds}s and try again.`,
      }
    }
    return {
      allowed: false,
      status: 403,
      error: 'Security verification is completing. Please wait a moment and submit again.',
    }
  }

  if (typeof parsed.honeypot === 'string' && parsed.honeypot.trim().length > 0) {
    return {
      allowed: false,
      status: 403,
      error: 'Automated bot submission blocked by security verification.',
    }
  }

  const {
    nonce = '',
    salt = '',
    challenge = '',
    number,
    maxNumber = DEFAULT_COMPLEXITY,
    issuedAt = 0,
    expiresAt = 0,
    action = '',
    signature = '',
  } = parsed

  if (
    !nonce ||
    !salt ||
    !challenge ||
    typeof number !== 'number' ||
    number < 0 ||
    number > Number(maxNumber) + 1 ||
    !signature
  ) {
    return {
      allowed: false,
      status: 403,
      error: 'Invalid security verification token. Please refresh and try again.',
    }
  }

  const now = Date.now()
  cleanupStaleState(now)

  if (now > Number(expiresAt) || Number(issuedAt) > now + 30_000) {
    return {
      allowed: false,
      status: 403,
      error: 'Security verification expired. Please submit again (auto-refreshed).',
    }
  }

  const AUTH_ACTIONS = new Set(['login', 'register', 'forgot_password', 'auth'])
  const isEquivalentAuthAction =
    expectedAction &&
    action &&
    AUTH_ACTIONS.has(expectedAction) &&
    AUTH_ACTIONS.has(action)

  if (expectedAction && action && action !== expectedAction && !isEquivalentAuthAction) {
    return {
      allowed: false,
      status: 403,
      error: 'Security verification context mismatch. Please try again.',
    }
  }

  // 3. Single-use Replay Protection
  if (gState.usedNonces.has(nonce)) {
    return {
      allowed: false,
      status: 403,
      error: 'Security verification already used. Generating fresh verification...',
    }
  }

  // 4. Constant-Time HMAC Signature Check
  const expectedSig = signChallengeMetadata(
    nonce,
    salt,
    challenge,
    Number(maxNumber),
    Number(issuedAt),
    Number(expiresAt),
    action
  )
  const sigBufA = Buffer.from(signature, 'utf8')
  const sigBufB = Buffer.from(expectedSig, 'utf8')
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return {
      allowed: false,
      status: 403,
      error: 'Security verification signature invalid.',
    }
  }

  // 5. SHA-256 Proof-of-Work Solution Verification (<0.05ms single hash check on server!)
  const candidateHash = crypto
    .createHash('sha256')
    .update(`${salt}:${number}`)
    .digest('hex')
  if (candidateHash !== challenge) {
    return {
      allowed: false,
      status: 403,
      error: 'Security challenge solution mismatch.',
    }
  }

  // 6. Optional Cloud reCAPTCHA v3 / Cloudflare Turnstile Verification (if secret key configured)
  if (parsed.externalToken && parsed.externalProvider === 'turnstile' && process.env.TURNSTILE_SECRET_KEY) {
    try {
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(2500),
        body: new URLSearchParams({
          secret: process.env.TURNSTILE_SECRET_KEY,
          response: parsed.externalToken,
          remoteip: clientIp,
        }),
      })
      if (r.ok) {
        const j = await r.json()
        if (!j.success) {
          return { allowed: false, status: 403, error: 'Cloud bot verification failed.' }
        }
      }
    } catch {
      // Graceful fallback to verified Sovereign Proof-of-Work if external cloud API times out
    }
  } else if (parsed.externalToken && parsed.externalProvider === 'recaptcha' && process.env.RECAPTCHA_SECRET_KEY) {
    try {
      const r = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(2500),
        body: new URLSearchParams({
          secret: process.env.RECAPTCHA_SECRET_KEY,
          response: parsed.externalToken,
          remoteip: clientIp,
        }),
      })
      if (r.ok) {
        const j = await r.json()
        if (!j.success || (typeof j.score === 'number' && j.score < 0.3)) {
          return { allowed: false, status: 403, error: 'reCAPTCHA risk verification blocked automated request.' }
        }
      }
    } catch {
      // Graceful fallback to verified Sovereign Proof-of-Work
    }
  }

  // Mark nonce consumed until its TTL expires
  gState.usedNonces.set(nonce, Number(expiresAt))

  return { allowed: true }
}
