import type { NextResponse } from 'next/server'

const DEFAULT_JWT_SECRET =
  process.env.SUPABASE_JWT_SECRET ||
  process.env.JWT_SECRET ||
  process.env.PGRST_JWT_SECRET ||
  'super-secret-jwt-token-with-at-least-32-characters-long'

export const CLIENT_SESSION_COOKIE = 'cw_client_session'
export const SUPABASE_SSR_COOKIE = 'sb-client-session'
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7 // 7 days
export const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 30 // 30 days

function toBase64UrlFromBytes(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function toBase64UrlFromString(str: string): string {
  const bytes = new TextEncoder().encode(str)
  return toBase64UrlFromBytes(bytes)
}

function fromBase64UrlToString(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

let cachedDefaultKey: CryptoKey | null = null
async function getHmacKey(secret = DEFAULT_JWT_SECRET): Promise<CryptoKey> {
  if (cachedDefaultKey && secret === DEFAULT_JWT_SECRET) return cachedDefaultKey
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
  if (secret === DEFAULT_JWT_SECRET) cachedDefaultKey = key
  return key
}

export async function signSupabaseJwt(payload: Record<string, any>, secret = DEFAULT_JWT_SECRET): Promise<string> {
  const headerB64 = toBase64UrlFromString(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payloadB64 = toBase64UrlFromString(JSON.stringify(payload))
  const signingInput = `${headerB64}.${payloadB64}`
  const key = await getHmacKey(secret)
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput))
  const sigB64 = toBase64UrlFromBytes(new Uint8Array(sigBuf))
  return `${signingInput}.${sigB64}`
}

export async function verifySupabaseJwt(token: string, secret = DEFAULT_JWT_SECRET): Promise<Record<string, any> | null> {
  try {
    if (!token || typeof token !== 'string') return null
    const clean = token.replace(/^Bearer\s+/i, '').replace(/^th_rt_/, '').trim()
    // Reject the legacy hardcoded supabase-kong static mock token
    if (clean.includes('OY2hIsG9vbIZRg1bLu3fAYy')) return null

    const parts = clean.split('.')
    if (parts.length !== 3) return null
    const [headerB64, payloadB64, sigB64] = parts
    const key = await getHmacKey(secret)

    const padded = sigB64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((sigB64.length + 3) % 4)
    const binary = atob(padded)
    const sigBytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      sigBytes[i] = binary.charCodeAt(i)
    }

    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    )
    if (!valid) return null

    const payload = JSON.parse(fromBase64UrlToString(payloadB64))
    if (!payload?.sub || !payload?.email) return null
    if (payload.role === 'anon' || payload.token_use === 'refresh') return null
    if (payload.exp === 1983812996) return null
    const nowSec = Math.floor(Date.now() / 1000)
    if (typeof payload.exp === 'number' && payload.exp < nowSec) return null

    // Enforce strict Client Portal claim isolation: reject tokens minted for Operator or SuperAdmin portals
    const providers: string[] = Array.isArray(payload?.app_metadata?.providers)
      ? payload.app_metadata.providers
      : []
    const isClientToken =
      providers.includes('transhola_client') || payload.iss === 'transhola-sso'
    if (!isClientToken) {
      return null
    }

    const metaRole = String(payload?.user_metadata?.role || '').toLowerCase().trim()
    if (
      metaRole &&
      !['client', 'customer', 'corporate', 'government'].includes(metaRole)
    ) {
      return null
    }

    return payload
  } catch {
    return null
  }
}

export async function verifyClientRefreshJwt(
  token: string,
  secret = DEFAULT_JWT_SECRET
): Promise<Record<string, any> | null> {
  try {
    if (!token || typeof token !== 'string') return null
    const clean = token.replace(/^Bearer\s+/i, '').replace(/^th_rt_/, '').trim()
    if (clean.includes('OY2hIsG9vbIZRg1bLu3fAYy')) return null

    const parts = clean.split('.')
    if (parts.length !== 3) return null
    const [headerB64, payloadB64, sigB64] = parts
    const key = await getHmacKey(secret)

    const padded = sigB64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((sigB64.length + 3) % 4)
    const binary = atob(padded)
    const sigBytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      sigBytes[i] = binary.charCodeAt(i)
    }

    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    )
    if (!valid) return null

    const payload = JSON.parse(fromBase64UrlToString(payloadB64))
    if (!payload?.sub || !payload?.email || payload.role === 'anon') return null
    const nowSec = Math.floor(Date.now() / 1000)
    if (typeof payload.exp === 'number' && payload.exp < nowSec) return null
    return payload
  } catch {
    return null
  }
}

export interface ClientUserBuildInput {
  id: string
  email: string
  user_metadata?: Record<string, any>
  app_metadata?: Record<string, any>
  profile?: Record<string, any> | null
}

export function buildSupabaseUserObject(input: ClientUserBuildInput) {
  const meta = input.user_metadata || {}
  const prefs = input.profile?.preferences || {}

  const firstName = (meta.first_name || prefs.firstName || '').trim()
  const lastName = (meta.last_name || prefs.lastName || '').trim()
  const companyName = (prefs.companyName || meta.company_name || '').trim()
  const composedName = [firstName, lastName].filter(Boolean).join(' ').trim()
  const fullName = (
    input.profile?.full_name ||
    meta.full_name ||
    composedName ||
    companyName ||
    input.email.split('@')[0]
  ).trim()
  const clientType =
    prefs.clientType || (meta.is_company || companyName ? 'Corporate' : 'Individual')
  const phone = (
    input.profile?.phone ||
    input.profile?.phone_number ||
    meta.phone ||
    ''
  ).trim()
  const role = (input.profile?.role || meta.role || 'client').toLowerCase().trim()
  const preferredCurrency = String(
    prefs.preferredCurrency || meta.preferred_currency || meta.preferredCurrency || 'AED'
  )
    .toUpperCase()
    .trim()
  const preferredLanguage = String(
    prefs.preferredLanguage || meta.preferred_language || 'English'
  ).trim()
  const nowIso = new Date().toISOString()

  return {
    id: input.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: input.email.toLowerCase().trim(),
    email_confirmed_at: nowIso,
    phone,
    confirmed_at: nowIso,
    last_sign_in_at: nowIso,
    app_metadata: {
      provider: 'email',
      providers: ['email', 'transhola_client'],
      ...(input.app_metadata || {}),
    },
    user_metadata: {
      ...meta,
      first_name: firstName || fullName.split(' ')[0] || '',
      last_name: lastName,
      full_name: fullName,
      company_name: companyName,
      client_type: clientType,
      organization_id: prefs.organizationId || meta.organization_id || input.id,
      corporate_role:
        prefs.corporateRole ||
        meta.corporate_role ||
        (clientType === 'Corporate' ? 'owner' : 'individual'),
      permissions: Array.isArray(input.profile?.permissions)
        ? input.profile.permissions
        : Array.isArray(meta.permissions)
          ? meta.permissions
          : [],
      preferred_currency: preferredCurrency || 'AED',
      preferred_language: preferredLanguage || 'English',
      phone,
      role,
    },
    identities: [],
    created_at: input.profile?.created_at || nowIso,
    updated_at: nowIso,
  }
}

export async function createClientSessionBundle(input: ClientUserBuildInput) {
  const fullUser = buildSupabaseUserObject(input)
  const iat = Math.floor(Date.now() / 1000)
  const exp = iat + SESSION_TTL_SECONDS
  const refreshExp = iat + REFRESH_TTL_SECONDS

  // Keep cookie & JWT metadata strictly compact (< 1.4 KB total sb-client-session cookie)
  // so browser cookies NEVER exceed RFC 6265's 4,096-byte limit or split into .0/.1 chunks.
  const compactMeta = {
    first_name: String(fullUser.user_metadata?.first_name || '').slice(0, 64),
    last_name: String(fullUser.user_metadata?.last_name || '').slice(0, 64),
    full_name: String(fullUser.user_metadata?.full_name || '').slice(0, 120),
    company_name: String(fullUser.user_metadata?.company_name || '').slice(0, 120),
    client_type: fullUser.user_metadata?.client_type || 'Individual',
    organization_id: fullUser.user_metadata?.organization_id || fullUser.id,
    corporate_role: fullUser.user_metadata?.corporate_role || 'individual',
    preferred_currency: fullUser.user_metadata?.preferred_currency || 'AED',
    preferred_language: fullUser.user_metadata?.preferred_language || 'English',
    phone: String(fullUser.phone || '').slice(0, 32),
    role: fullUser.user_metadata?.role || 'client',
  }

  const compactAppMeta = {
    provider: 'email',
    providers: ['email', 'transhola_client'],
  }

  const cookieUser = {
    ...fullUser,
    app_metadata: compactAppMeta,
    user_metadata: compactMeta,
  }

  const accessToken = await signSupabaseJwt({
    iss: 'supabase-demo',
    sub: fullUser.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: fullUser.email,
    phone: compactMeta.phone,
    app_metadata: compactAppMeta,
    user_metadata: compactMeta,
    iat,
    exp,
  })

  const refreshToken = await signSupabaseJwt({
    iss: 'supabase-demo',
    sub: fullUser.id,
    email: fullUser.email,
    token_use: 'refresh',
    app_metadata: compactAppMeta,
    iat,
    exp: refreshExp,
  })

  const session = {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: SESSION_TTL_SECONDS,
    expires_at: exp,
    refresh_token: refreshToken,
    user: cookieUser,
  }

  const ssrCookieValue = `base64-${toBase64UrlFromString(JSON.stringify(session))}`

  return {
    user: fullUser,
    session,
    accessToken,
    refreshToken,
    ssrCookieValue,
  }
}

export const TRUSTED_ECOSYSTEM_DOMAINS = [
  'transhola.com',
  'bushola.com',
  'tourshola.com',
  'tourhola.com',
  'carshola.com',
  'rideshola.com',
  'ridehola.com',
  'truckshola.com',
  'truckhola.com',
] as const

export function isTrustedEcosystemHost(rawHost?: string | null): boolean {
  if (!rawHost) return false
  const host = rawHost.split(',')[0].split(':')[0].toLowerCase().trim()
  if (!host) return false
  if (host === 'localhost' || host === '127.0.0.1') return true
  return TRUSTED_ECOSYSTEM_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))
}

export function isTrustedEcosystemOrigin(origin?: string | null): boolean {
  if (!origin) return false
  try {
    const parsed = new URL(origin)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    if (
      parsed.protocol === 'http:' &&
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1'
    ) {
      return false
    }
    return isTrustedEcosystemHost(parsed.hostname)
  } catch {
    return false
  }
}

export function isTrustedEcosystemUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false
  try {
    const parsed = new URL(rawUrl)
    return isTrustedEcosystemOrigin(parsed.origin)
  } catch {
    return false
  }
}

export async function createSsoHandoffTicket(input: ClientUserBuildInput): Promise<string> {
  const user = buildSupabaseUserObject(input)
  const iat = Math.floor(Date.now() / 1000)
  const exp = iat + 180 // 3-minute short-lived cross-domain handoff ticket
  return signSupabaseJwt({
    iss: 'transhola-sso',
    typ: 'th_sso_handoff',
    sub: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    phone: user.phone || '',
    app_metadata: user.app_metadata,
    user_metadata: user.user_metadata,
    iat,
    exp,
  })
}

export async function verifySsoHandoffTicket(ticket: string): Promise<Record<string, any> | null> {
  const claims = await verifySupabaseJwt(ticket)
  if (!claims) return null
  return claims
}

export function resolveCookieDomain(
  hostHeader?: string | null,
  forwardedHostHeader?: string | null
): string | undefined {
  const effectiveRaw = (forwardedHostHeader || hostHeader || '').split(',')[0]
  if (!effectiveRaw) return undefined
  const host = effectiveRaw.split(':')[0].toLowerCase().trim()
  if (host === 'transhola.com' || host.endsWith('.transhola.com')) {
    return '.transhola.com'
  }
  // For bushola.com, tourshola.com, carshola.com, etc. return undefined so browser accepts a first-party host cookie
  return undefined
}

export function buildSessionCookieOptions(
  hostHeader?: string | null,
  protoHeader?: string | null,
  forwardedHostHeader?: string | null
) {
  const domain = resolveCookieDomain(hostHeader, forwardedHostHeader)
  const effectiveHost = (forwardedHostHeader || hostHeader || '').split(',')[0].split(':')[0].toLowerCase().trim()
  const isLocal = effectiveHost === 'localhost' || effectiveHost === '127.0.0.1'
  const isSecure =
    !isLocal &&
    (Boolean(domain) ||
      protoHeader === 'https' ||
      process.env.NODE_ENV === 'production')

  return {
    path: '/',
    sameSite: 'lax' as const,
    secure: isSecure,
    httpOnly: false,
    maxAge: SESSION_TTL_SECONDS,
    ...(domain ? { domain } : {}),
  }
}

function serializeExpiredCookieHeader(
  name: string,
  options: { domain?: string; secure?: boolean }
): string {
  const parts = [
    `${name}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'SameSite=Lax',
  ]
  if (options.domain) parts.push(`Domain=${options.domain}`)
  if (options.secure) parts.push('Secure')
  return parts.join('; ')
}

/**
 * Emits raw Set-Cookie headers expiring BOTH host-only AND `.transhola.com` domain variants
 * without triggering Next.js `response.cookies` Map name collisions.
 */
export function appendClearClientCookiesHeaders(
  response: NextResponse,
  hostHeader?: string | null,
  protoHeader?: string | null,
  forwardedHostHeader?: string | null,
  extraCookieNames?: string[]
) {
  const opts = buildSessionCookieOptions(hostHeader, protoHeader, forwardedHostHeader)
  const domain = resolveCookieDomain(hostHeader, forwardedHostHeader)
  const names = new Set<string>([
    CLIENT_SESSION_COOKIE,
    SUPABASE_SSR_COOKIE,
    `${SUPABASE_SSR_COOKIE}.0`,
    `${SUPABASE_SSR_COOKIE}.1`,
    `${SUPABASE_SSR_COOKIE}.2`,
    'sb-localhost-auth-token',
    ...(extraCookieNames || []),
  ])

  for (const name of names) {
    response.headers.append(
      'Set-Cookie',
      serializeExpiredCookieHeader(name, { secure: opts.secure })
    )
    if (domain) {
      response.headers.append(
        'Set-Cookie',
        serializeExpiredCookieHeader(name, { domain, secure: opts.secure })
      )
    }
  }
}

/**
 * Atomically sets canonical Client Portal session cookies while expiring any host-only
 * shadow cookies (RFC 6265 §5.4) and legacy `.0/.1/.2` chunked fragments.
 */
export function applyClientSessionCookies(
  response: NextResponse,
  bundle: Awaited<ReturnType<typeof createClientSessionBundle>>,
  hostHeader?: string | null,
  protoHeader?: string | null,
  forwardedHostHeader?: string | null
) {
  const cookieOpts = buildSessionCookieOptions(hostHeader, protoHeader, forwardedHostHeader)
  const domain = resolveCookieDomain(hostHeader, forwardedHostHeader)

  // If setting cookies on `.transhola.com`, explicitly delete any host-only shadow copies first
  if (domain) {
    for (const shadowName of [
      CLIENT_SESSION_COOKIE,
      SUPABASE_SSR_COOKIE,
      `${SUPABASE_SSR_COOKIE}.0`,
      `${SUPABASE_SSR_COOKIE}.1`,
      `${SUPABASE_SSR_COOKIE}.2`,
    ]) {
      response.headers.append(
        'Set-Cookie',
        serializeExpiredCookieHeader(shadowName, { secure: cookieOpts.secure })
      )
    }
  }

  for (const idx of [0, 1, 2]) {
    response.headers.append(
      'Set-Cookie',
      serializeExpiredCookieHeader(`${SUPABASE_SSR_COOKIE}.${idx}`, {
        ...(domain ? { domain } : {}),
        secure: cookieOpts.secure,
      })
    )
  }

  response.cookies.set(CLIENT_SESSION_COOKIE, bundle.accessToken, cookieOpts)
  response.cookies.set(SUPABASE_SSR_COOKIE, bundle.ssrCookieValue, cookieOpts)
}

export function extractCandidateAccessTokensFromCookies(
  allCookies: Array<{ name: string; value: string }>
): string[] {
  const candidates: string[] = []
  const seen = new Set<string>()
  const pushCandidate = (tok?: string | null) => {
    if (!tok || typeof tok !== 'string') return
    const trimmed = tok.trim()
    if (!trimmed || trimmed.includes('OY2hIsG9vbIZRg1bLu3fAYy') || seen.has(trimmed)) return
    seen.add(trimmed)
    candidates.push(trimmed)
  }

  // 1. Collect ALL cw_client_session cookies (reverse order prefers domain/newer cookies when host-only shadow exists)
  const direct = allCookies.filter((c) => c.name === CLIENT_SESSION_COOKIE && c.value)
  for (let i = direct.length - 1; i >= 0; i--) {
    pushCandidate(direct[i].value)
  }

  // 2. Collect ALL @supabase/ssr sb-client-session cookies
  const exactSsr = allCookies.filter((c) => c.name === SUPABASE_SSR_COOKIE && c.value)
  for (let i = exactSsr.length - 1; i >= 0; i--) {
    const parsed = parseSsrSessionCookieValue(exactSsr[i].value)
    if (parsed?.access_token) {
      pushCandidate(parsed.access_token)
    }
  }

  // 3. Reassemble chunked sb-client-session.0, sb-client-session.1, ...
  const chunks = allCookies
    .filter((c) => /^sb-client-session\.\d+$/.test(c.name))
    .sort((a, b) => {
      const idxA = parseInt(a.name.split('.').pop() || '0', 10)
      const idxB = parseInt(b.name.split('.').pop() || '0', 10)
      return idxA - idxB
    })
  if (chunks.length > 0) {
    const joined = chunks.map((c) => c.value).join('')
    const parsed = parseSsrSessionCookieValue(joined)
    if (parsed?.access_token) {
      pushCandidate(parsed.access_token)
    }
  }

  return candidates
}

export function extractAccessTokenFromCookies(
  allCookies: Array<{ name: string; value: string }>
): string | null {
  const list = extractCandidateAccessTokensFromCookies(allCookies)
  return list[0] || null
}

export function parseSsrSessionCookieValue(rawValue: string): any | null {
  try {
    let val = decodeURIComponent(rawValue)
    if (val.startsWith('base64-')) {
      val = fromBase64UrlToString(val.slice('base64-'.length))
    }
    return JSON.parse(val)
  } catch {
    return null
  }
}

export async function resolveVerifiedUserFromCookiesOrHeader(
  allCookies: Array<{ name: string; value: string }>,
  authHeader?: string | null
) {
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim()
    const verifiedBearer = await verifySupabaseJwt(bearer)
    if (verifiedBearer) {
      return buildUserFromJwtClaims(verifiedBearer, bearer)
    }
  }

  // Cryptographically test EVERY candidate cookie so a stale/expired host-only cookie
  // can NEVER shadow a valid `.transhola.com` session cookie!
  const candidates = extractCandidateAccessTokensFromCookies(allCookies)
  for (const token of candidates) {
    const claims = await verifySupabaseJwt(token)
    if (claims) {
      return buildUserFromJwtClaims(claims, token)
    }
  }

  return null
}

function buildUserFromJwtClaims(claims: Record<string, any>, accessToken: string) {
  const user = buildSupabaseUserObject({
    id: String(claims.sub),
    email: String(claims.email),
    user_metadata: claims.user_metadata || {},
    app_metadata: claims.app_metadata || {},
  })
  return {
    user,
    claims,
    accessToken,
  }
}

