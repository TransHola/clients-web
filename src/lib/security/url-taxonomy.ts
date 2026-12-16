/**
 * Client Portal — Enterprise URL Taxonomy, Opaque Resource Tokenization & Zero-Trust Edge Firewall
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OPAQUE_ID_REGEX = /^id_([A-Za-z0-9_-]{22})_([0-9a-f]{4})$/

const MASK_KEY = [
  0x54, 0x72, 0x61, 0x6e, 0x73, 0x48, 0x6f, 0x6c,
  0x61, 0x5a, 0x65, 0x72, 0x6f, 0x54, 0x73, 0x74,
]

function computeIntegrityTag(bytes: Uint8Array): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i] ^ MASK_KEY[i % MASK_KEY.length]
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return (hash & 0xffff).toString(16).padStart(4, "0")
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function base64UrlToBytes(b64url: string): Uint8Array | null {
  try {
    let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/")
    while (b64.length % 4 !== 0) b64 += "="
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

export function encodeClientResourceId(rawId: string): string {
  const clean = String(rawId || "").trim()
  if (!UUID_REGEX.test(clean)) return clean

  const hex = clean.replace(/-/g, "").toLowerCase()
  const masked = new Uint8Array(16)
  const rawBytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) {
    const b = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
    rawBytes[i] = b
    masked[i] = b ^ MASK_KEY[i]
  }
  return `id_${bytesToBase64Url(masked)}_${computeIntegrityTag(rawBytes)}`
}

export function decodeClientResourceId(segment: string): string | null {
  const clean = String(segment || "").trim()
  if (!clean) return clean
  if (UUID_REGEX.test(clean)) return clean.toLowerCase()

  const match = OPAQUE_ID_REGEX.exec(clean)
  if (!match) {
    if (clean.startsWith("id_")) return null
    return clean
  }

  const masked = base64UrlToBytes(match[1])
  if (!masked || masked.length !== 16) return null

  const rawBytes = new Uint8Array(16)
  let hex = ""
  for (let i = 0; i < 16; i++) {
    rawBytes[i] = masked[i] ^ MASK_KEY[i]
    hex += rawBytes[i].toString(16).padStart(2, "0")
  }
  if (computeIntegrityTag(rawBytes) !== match[2]) return null
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

const MALICIOUS_PATH_REGEX =
  /(?:\.\.|%2e%2e|%00|%0d|%0a|\\|%5c|<script|%3cscript|union(?:%20|\+)select|\/etc\/passwd|^\/(?:\.env|\.git|\.aws|wp-admin|wp-login|phpmyadmin|cgi-bin|actuator)(?:\/|$))/i

export const SENSITIVE_QUERY_KEYS = [
  "password",
  "passwd",
  "secret",
  "api_key",
  "apikey",
  "private_key",
  "client_secret",
  "service_role",
]

export function isMaliciousClientPath(rawPathname: string): boolean {
  return MALICIOUS_PATH_REGEX.test(rawPathname)
}

export const CLIENT_STATIC_ROUTES: ReadonlyArray<{
  canonical: string
  internal: string
  aliases?: string[]
}> = [
  {
    canonical: "/reservations/my-bookings",
    internal: "/bookings",
    aliases: ["/reservations/bookings"],
  },
  {
    canonical: "/reservations/trips",
    internal: "/trips",
  },
  {
    canonical: "/reservations/quotations",
    internal: "/quotations",
  },
  {
    canonical: "/account/billing",
    internal: "/billing",
  },
  {
    canonical: "/account/profile",
    internal: "/profile",
  },
  {
    canonical: "/account/notifications",
    internal: "/notifications",
  },
  {
    canonical: "/concierge/support",
    internal: "/support",
    aliases: ["/account/support"],
  },
]

const CANONICAL_TO_INTERNAL = new Map<string, string>()
const LEGACY_TO_CANONICAL = new Map<string, string>()

for (const entry of CLIENT_STATIC_ROUTES) {
  CANONICAL_TO_INTERNAL.set(entry.canonical, entry.internal)
  if (entry.internal !== entry.canonical) {
    LEGACY_TO_CANONICAL.set(entry.internal, entry.canonical)
  }
  for (const alias of entry.aliases || []) {
    LEGACY_TO_CANONICAL.set(alias, entry.canonical)
  }
}

function normalizeSlugPath(pathname: string): string {
  let decoded = pathname
  try {
    decoded = decodeURIComponent(pathname)
  } catch {}
  return (
    decoded
      .replace(/\/+/g, "/")
      .replace(/\/$/, "")
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "-") || "/"
  )
}

export type ClientRouteResolution =
  | { action: "pass" }
  | { action: "reject"; status: number }
  | { action: "redirect"; canonicalPath: string }
  | { action: "rewrite"; internalPath: string; canonicalPath: string }

export function resolveClientUrl(rawPathname: string): ClientRouteResolution {
  if (!rawPathname || rawPathname === "/") {
    return { action: "pass" }
  }
  if (isMaliciousClientPath(rawPathname)) {
    return { action: "reject", status: 403 }
  }

  const trimmed =
    rawPathname.length > 1 && rawPathname.endsWith("/")
      ? rawPathname.replace(/\/+$/, "")
      : rawPathname

  if (trimmed.toLowerCase() === "/book-service") {
    return { action: "redirect", canonicalPath: "/" }
  }

  const exactInternal = CANONICAL_TO_INTERNAL.get(trimmed)
  if (exactInternal) {
    if (rawPathname !== trimmed) return { action: "redirect", canonicalPath: trimmed }
    return { action: "rewrite", internalPath: exactInternal, canonicalPath: trimmed }
  }

  const slugged = normalizeSlugPath(trimmed)
  if (CANONICAL_TO_INTERNAL.has(slugged)) {
    return { action: "redirect", canonicalPath: slugged }
  }
  const mappedCanonical = LEGACY_TO_CANONICAL.get(slugged)
  if (mappedCanonical) {
    return { action: "redirect", canonicalPath: mappedCanonical }
  }

  const segments = trimmed.split("/").filter(Boolean)

  // 3-segment Canonical Dynamic Routes (`/reservations/trips/:id`, `/reservations/confirmation/:id`)
  if (segments.length === 3) {
    const prefix = `/${segments[0].toLowerCase()}/${segments[1].toLowerCase()}`
    const idSeg = segments[2]
    const dynamicCanonicalMap: Record<string, string> = {
      "/reservations/trips": "/trips",
      "/reservations/confirmation": "/booking-success",
    }
    const internalPrefix = dynamicCanonicalMap[prefix]
    if (internalPrefix) {
      const decodedId = decodeClientResourceId(idSeg)
      if (!decodedId) return { action: "reject", status: 400 }
      const publicId = encodeClientResourceId(decodedId)
      const canonicalPath = `${prefix}/${publicId}`
      if (rawPathname !== canonicalPath) {
        return { action: "redirect", canonicalPath }
      }
      return {
        action: "rewrite",
        internalPath: `${internalPrefix}/${decodedId}`,
        canonicalPath,
      }
    }
  }

  // 2-segment Legacy Dynamic Routes (`/trips/:id`, `/booking-success/:id`)
  if (segments.length === 2) {
    const legPrefix = `/${segments[0].toLowerCase()}`
    const idSeg = segments[1]
    const legacyDynamicToCanonical: Record<string, string> = {
      "/trips": "/reservations/trips",
      "/booking-success": "/reservations/confirmation",
    }
    const targetPrefix = legacyDynamicToCanonical[legPrefix]
    if (targetPrefix) {
      const decodedId = decodeClientResourceId(idSeg)
      if (!decodedId) return { action: "reject", status: 400 }
      return {
        action: "redirect",
        canonicalPath: `${targetPrefix}/${encodeClientResourceId(decodedId)}`,
      }
    }
  }

  return { action: "pass" }
}

const TRUSTED_BRAND_REDIRECT_HOSTS = [
  "transhola.com",
  "bushola.com",
  "tourshola.com",
  "tourhola.com",
  "carshola.com",
  "rideshola.com",
  "ridehola.com",
  "truckshola.com",
  "truckhola.com",
]

export function isTrustedExternalBrandRedirect(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false
  try {
    const u = new URL(rawUrl.trim())
    if (u.protocol !== "https:" && u.hostname !== "localhost") return false
    const h = u.hostname.toLowerCase()
    if (h === "client.transhola.com") return false
    if (h === "localhost") return true
    return TRUSTED_BRAND_REDIRECT_HOSTS.some((d) => h === d || h.endsWith(`.${d}`))
  } catch {
    return false
  }
}

export function sanitizeClientRedirect(
  rawRedirect: string | null | undefined,
  fallback: string = "/"
): string {
  if (!rawRedirect) return fallback
  const trimmed = rawRedirect.trim()
  if (MALICIOUS_PATH_REGEX.test(trimmed)) {
    return fallback
  }
  if (trimmed.includes("://")) {
    try {
      const extUrl = new URL(trimmed)
      if (extUrl.hostname.toLowerCase() === "client.transhola.com") {
        const resolved = resolveClientUrl(extUrl.pathname)
        return (resolved.action === "redirect" ? resolved.canonicalPath : extUrl.pathname) + extUrl.search
      }
      if (isTrustedExternalBrandRedirect(trimmed)) {
        return `/api/auth/sso-handoff?target=${encodeURIComponent(extUrl.toString())}`
      }
    } catch {}
    return fallback
  }
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback
  }
  try {
    const parsed = new URL(trimmed, "https://client.transhola.com")
    const resolved = resolveClientUrl(parsed.pathname)
    if (resolved.action === "redirect") {
      return resolved.canonicalPath + parsed.search
    }
    return parsed.pathname + parsed.search
  } catch {
    return fallback
  }
}
