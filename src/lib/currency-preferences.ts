/**
 * Authoritative Account Preferred Currency & Deterministic FX Conversion Engine
 *
 * Synchronizes a logged-in client's preferred currency (`profiles.preferences.preferredCurrency`)
 * across:
 *   - Client Portal (`client.transhola.com`): Account Settings, Header, Book Service, Trips,
 *     Activities, Additional Services, Booking Summary, Checkout & Billing
 *   - Public Brand Portals (`bushola.com`, `tourshola.com`, `carshola.com`, `transhola.com`) via
 *     Cross-Domain SSO (`cw_client_session`, `sso-handoff`, `sso-claim`, `/api/auth/me`)
 *
 * Uses the exact same canonical FX rate table (relative to USD = 1.0) as `landing-page/src/lib/ratePublisher.ts`.
 */

export interface SupportedCurrencyMeta {
  code: string
  symbol: string
  label: string
  rate: number // units per 1.00 USD
  isPrefix: boolean
}

export const SUPPORTED_CURRENCIES: Record<string, SupportedCurrencyMeta> = {
  AED: { code: 'AED', symbol: 'AED', label: 'AED (د.إ)', rate: 3.67, isPrefix: false },
  USD: { code: 'USD', symbol: '$', label: 'USD ($)', rate: 1.0, isPrefix: true },
  EUR: { code: 'EUR', symbol: '€', label: 'EUR (€)', rate: 0.92, isPrefix: true },
  GBP: { code: 'GBP', symbol: '£', label: 'GBP (£)', rate: 0.79, isPrefix: true },
  MAD: { code: 'MAD', symbol: 'MAD', label: 'MAD (د.م.)', rate: 9.95, isPrefix: false },
  SAR: { code: 'SAR', symbol: 'SAR', label: 'SAR (ر.س)', rate: 3.75, isPrefix: false },
  QAR: { code: 'QAR', symbol: 'QAR', label: 'QAR (ر.ق)', rate: 3.64, isPrefix: false },
  KWD: { code: 'KWD', symbol: 'KWD', label: 'KWD (د.ك)', rate: 0.31, isPrefix: false },
  BHD: { code: 'BHD', symbol: 'BHD', label: 'BHD (.د.ب)', rate: 0.38, isPrefix: false },
  OMR: { code: 'OMR', symbol: 'OMR', label: 'OMR (ر.ع.)', rate: 0.385, isPrefix: false },
  JOD: { code: 'JOD', symbol: 'JOD', label: 'JOD (د.ا)', rate: 0.71, isPrefix: false },
  EGP: { code: 'EGP', symbol: 'EGP', label: 'EGP (ج.م)', rate: 49.0, isPrefix: false },
  CAD: { code: 'CAD', symbol: 'CA$', label: 'CAD (CA$)', rate: 1.38, isPrefix: true },
  AUD: { code: 'AUD', symbol: 'A$', label: 'AUD (A$)', rate: 1.52, isPrefix: true },
  NZD: { code: 'NZD', symbol: 'NZ$', label: 'NZD (NZ$)', rate: 1.66, isPrefix: true },
  CHF: { code: 'CHF', symbol: 'CHF', label: 'CHF', rate: 0.88, isPrefix: false },
  SEK: { code: 'SEK', symbol: 'kr', label: 'SEK (kr)', rate: 10.6, isPrefix: false },
  NOK: { code: 'NOK', symbol: 'kr', label: 'NOK (kr)', rate: 10.9, isPrefix: false },
  DKK: { code: 'DKK', symbol: 'kr', label: 'DKK (kr)', rate: 6.86, isPrefix: false },
  PLN: { code: 'PLN', symbol: 'zł', label: 'PLN (zł)', rate: 3.98, isPrefix: false },
  TRY: { code: 'TRY', symbol: '₺', label: 'TRY (₺)', rate: 34.5, isPrefix: true },
  INR: { code: 'INR', symbol: '₹', label: 'INR (₹)', rate: 84.0, isPrefix: true },
  PKR: { code: 'PKR', symbol: 'Rs', label: 'PKR (Rs)', rate: 278.0, isPrefix: true },
  IDR: { code: 'IDR', symbol: 'Rp', label: 'IDR (Rp)', rate: 15800.0, isPrefix: true },
  SGD: { code: 'SGD', symbol: 'S$', label: 'SGD (S$)', rate: 1.34, isPrefix: true },
  MYR: { code: 'MYR', symbol: 'RM', label: 'MYR (RM)', rate: 4.42, isPrefix: true },
  THB: { code: 'THB', symbol: '฿', label: 'THB (฿)', rate: 34.5, isPrefix: true },
  VND: { code: 'VND', symbol: '₫', label: 'VND (₫)', rate: 25300.0, isPrefix: false },
  PHP: { code: 'PHP', symbol: '₱', label: 'PHP (₱)', rate: 58.0, isPrefix: true },
  JPY: { code: 'JPY', symbol: '¥', label: 'JPY (¥)', rate: 152.0, isPrefix: true },
  KRW: { code: 'KRW', symbol: '₩', label: 'KRW (₩)', rate: 1380.0, isPrefix: true },
  CNY: { code: 'CNY', symbol: '¥', label: 'CNY (¥)', rate: 7.22, isPrefix: true },
  HKD: { code: 'HKD', symbol: 'HK$', label: 'HKD (HK$)', rate: 7.8, isPrefix: true },
  BRL: { code: 'BRL', symbol: 'R$', label: 'BRL (R$)', rate: 5.75, isPrefix: true },
  MXN: { code: 'MXN', symbol: 'MX$', label: 'MXN (MX$)', rate: 20.1, isPrefix: true },
  ZAR: { code: 'ZAR', symbol: 'R', label: 'ZAR (R)', rate: 18.1, isPrefix: true },
  NGN: { code: 'NGN', symbol: '₦', label: 'NGN (₦)', rate: 1650.0, isPrefix: true },
  KES: { code: 'KES', symbol: 'KSh', label: 'KES (KSh)', rate: 129.0, isPrefix: true },
}

export const SUPPORTED_CURRENCY_LIST: SupportedCurrencyMeta[] = Object.values(SUPPORTED_CURRENCIES)

const SYMBOL_TO_CODE: Record<string, string> = {
  $: 'USD',
  'US$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  DH: 'MAD',
  'د.إ': 'AED',
  'د.م.': 'MAD',
  'ر.س': 'SAR',
  'ر.ق': 'QAR',
  'CA$': 'CAD',
  'A$': 'AUD',
  'NZ$': 'NZD',
  'S$': 'SGD',
  'HK$': 'HKD',
  'R$': 'BRL',
  'MX$': 'MXN',
  '₹': 'INR',
  '¥': 'JPY',
  '₩': 'KRW',
  '₺': 'TRY',
  '฿': 'THB',
  '₱': 'PHP',
  '₫': 'VND',
  '₦': 'NGN',
  Rp: 'IDR',
  RM: 'MYR',
  Rs: 'PKR',
  KSh: 'KES',
  'zł': 'PLN',
}

export function normalizePreferredCurrencyCode(
  raw?: string | null,
  fallback = 'AED'
): string {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return fallback
  if (SYMBOL_TO_CODE[trimmed]) return SYMBOL_TO_CODE[trimmed]
  const upper = trimmed.toUpperCase()
  if (SYMBOL_TO_CODE[upper]) return SYMBOL_TO_CODE[upper]
  if (SUPPORTED_CURRENCIES[upper]) return upper
  const codeMatch = upper.match(/\b([A-Z]{3})\b/)
  if (codeMatch && SUPPORTED_CURRENCIES[codeMatch[1]]) {
    return codeMatch[1]
  }
  return /^[A-Z]{3}$/.test(upper) ? upper : fallback
}

export function isSupportedCurrencyCode(raw?: string | null): boolean {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return false
  const normalized = normalizePreferredCurrencyCode(trimmed, '')
  return Boolean(normalized && SUPPORTED_CURRENCIES[normalized])
}

export function getCurrencyMeta(raw?: string | null): SupportedCurrencyMeta {
  const code = normalizePreferredCurrencyCode(raw, 'AED')
  return (
    SUPPORTED_CURRENCIES[code] || {
      code,
      symbol: code,
      label: code,
      rate: 1.0,
      isPrefix: false,
    }
  )
}

export function getCurrencyDisplaySymbol(raw?: string | null): string {
  const meta = getCurrencyMeta(raw)
  // Keep 3-letter ISO codes explicit for unambiguous multi-currency display where appropriate,
  // or canonical symbol for EUR/USD/GBP
  if (meta.code === 'USD') return '$'
  if (meta.code === 'EUR') return '€'
  if (meta.code === 'GBP') return '£'
  return meta.code
}

export function getCurrencyConversionRatio(
  fromCurrency?: string | null,
  toCurrency?: string | null
): number {
  const fromCode = normalizePreferredCurrencyCode(fromCurrency, 'AED')
  const toCode = normalizePreferredCurrencyCode(toCurrency, fromCode)
  if (fromCode === toCode) return 1.0
  const fromRate = SUPPORTED_CURRENCIES[fromCode]?.rate || 1.0
  const toRate = SUPPORTED_CURRENCIES[toCode]?.rate || 1.0
  if (fromRate <= 0 || toRate <= 0) return 1.0
  return toRate / fromRate
}

export function convertCurrencyAmount(
  amount: number,
  fromCurrency?: string | null,
  toCurrency?: string | null,
  decimals = 2
): number {
  const num = Number(amount || 0)
  if (!Number.isFinite(num)) return 0
  const ratio = getCurrencyConversionRatio(fromCurrency, toCurrency)
  if (ratio === 1.0) return +num.toFixed(decimals)
  const factor = Math.pow(10, decimals)
  return Math.round(num * ratio * factor) / factor
}

function replaceCurrencyTokensInNote(
  note: string,
  fromCode: string,
  toCode: string,
  ratio: number
): string {
  if (!note || fromCode === toCode) return note
  const fromSym = getCurrencyDisplaySymbol(fromCode)
  const toLabel = toCode
  let updated = note

  // Convert patterns like "AED 450.00" or "EUR 120" or "$145.50"
  const escapedSym = fromSym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tokenPattern = new RegExp(
    `(?:\\b${fromCode}\\s*|${escapedSym}\\s*)(\\d+(?:,\\d{3})*(?:\\.\\d+)?)`,
    'g'
  )
  updated = updated.replace(tokenPattern, (_m, rawDigits) => {
    const val = parseFloat(String(rawDigits).replace(/,/g, ''))
    if (!Number.isFinite(val)) return _m
    const conv = (val * ratio).toFixed(2)
    return `${toLabel} ${conv}`
  })
  return updated
}

/**
 * Deterministically converts a vehicle/fleet quotation option from its native rate-engine
 * currency into the logged-in user's preferred currency without cumulative rounding drift.
 */
export function convertFleetOptionToCurrency(
  option: any,
  sourceCurrencyRaw?: string | null,
  targetCurrencyRaw?: string | null
): any {
  if (!option) return option

  const baseNativeSnapshot = option._nativeCurrencySnapshot || {
    currency: normalizePreferredCurrencyCode(
      sourceCurrencyRaw || option.currency || 'AED',
      'AED'
    ),
    price: Number(option.vehicleBasePrice ?? option.price ?? 0),
    originalPrice:
      typeof option.originalPrice === 'number' ? Number(option.originalPrice) : undefined,
    subtotal: typeof option.subtotal === 'number' ? Number(option.subtotal) : undefined,
    taxAmount: typeof option.taxAmount === 'number' ? Number(option.taxAmount) : undefined,
    vehicles: Array.isArray(option.vehicles)
      ? option.vehicles.map((v: any) => ({
          ...v,
          lineItems: Array.isArray(v?.lineItems)
            ? v.lineItems.map((li: any) => ({ ...li }))
            : undefined,
        }))
      : undefined,
  }

  const fromCode = baseNativeSnapshot.currency
  const toCode = normalizePreferredCurrencyCode(targetCurrencyRaw || fromCode, fromCode)
  const ratio = getCurrencyConversionRatio(fromCode, toCode)
  const targetSym = getCurrencyDisplaySymbol(toCode)

  const scale = (n: any): number => {
    const val = Number(n || 0)
    if (!Number.isFinite(val)) return 0
    return +(val * ratio).toFixed(2)
  }

  const convertedVehicles = Array.isArray(baseNativeSnapshot.vehicles)
    ? baseNativeSnapshot.vehicles.map((v: any) => ({
        ...v,
        currency: toCode,
        price: typeof v.price === 'number' ? scale(v.price) : v.price,
        unitPrice: typeof v.unitPrice === 'number' ? scale(v.unitPrice) : v.unitPrice,
        subtotal: typeof v.subtotal === 'number' ? scale(v.subtotal) : v.subtotal,
        taxAmount: typeof v.taxAmount === 'number' ? scale(v.taxAmount) : v.taxAmount,
        rateNote:
          typeof v.rateNote === 'string'
            ? replaceCurrencyTokensInNote(v.rateNote, fromCode, toCode, ratio)
            : v.rateNote,
        lineItems: Array.isArray(v.lineItems)
          ? v.lineItems.map((li: any) => ({
              ...li,
              amount: typeof li.amount === 'number' ? scale(li.amount) : li.amount,
              note:
                typeof li.note === 'string'
                  ? replaceCurrencyTokensInNote(li.note, fromCode, toCode, ratio)
                  : li.note,
            }))
          : v.lineItems,
      }))
    : option.vehicles

  const convertedVehicleGross =
    Array.isArray(convertedVehicles) &&
    convertedVehicles.length > 0 &&
    convertedVehicles.every((v: any) => typeof v?.price === 'number' && v.price > 0)
      ? +convertedVehicles
          .reduce((sum: number, v: any) => sum + Number(v.price || 0), 0)
          .toFixed(2)
      : scale(baseNativeSnapshot.price)

  const taxPct = Number(option.taxRatePct ?? convertedVehicles?.[0]?.taxRatePct ?? 0)
  const convertedVehicleNet =
    typeof baseNativeSnapshot.subtotal === 'number' && baseNativeSnapshot.subtotal > 0
      ? scale(baseNativeSnapshot.subtotal)
      : taxPct > 0
        ? +(convertedVehicleGross / (1 + taxPct / 100)).toFixed(2)
        : convertedVehicleGross
  const convertedVehicleTax = +(convertedVehicleGross - convertedVehicleNet).toFixed(2)

  return {
    ...option,
    _nativeCurrencySnapshot: baseNativeSnapshot,
    nativeCurrency: fromCode,
    nativeTotalPrice: baseNativeSnapshot.price,
    fxConversionRatio: +ratio.toFixed(6),
    currency: toCode,
    currencySymbol: targetSym,
    price: convertedVehicleGross,
    vehicleBasePrice: convertedVehicleGross,
    vehicleBaseSubtotal: convertedVehicleNet,
    vehicleBaseTaxAmount: convertedVehicleTax,
    originalPrice:
      typeof baseNativeSnapshot.originalPrice === 'number'
        ? scale(baseNativeSnapshot.originalPrice)
        : undefined,
    subtotal: convertedVehicleNet,
    taxAmount: convertedVehicleTax,
    vehicles: convertedVehicles,
  }
}

function decodeCookieJwtCurrency(): string | null {
  if (typeof document === 'undefined') return null
  try {
    const entries = document.cookie.split(';')
    for (const entry of entries) {
      const trimmed = entry.trim()
      if (trimmed.startsWith('cw_client_session=')) {
        const token = decodeURIComponent(trimmed.slice('cw_client_session='.length))
        if (!token || token.includes('OY2hIsG9vbIZRg1bLu3fAYy')) continue
        const parts = token.split('.')
        if (parts.length !== 3) continue
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
        const padded = b64 + '==='.slice((b64.length + 3) % 4)
        const bin = atob(padded)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const payload = JSON.parse(new TextDecoder().decode(bytes))
        const pref =
          payload?.user_metadata?.preferred_currency ||
          payload?.user_metadata?.preferredCurrency
        if (pref && isSupportedCurrencyCode(pref)) {
          return normalizePreferredCurrencyCode(pref)
        }
      }
    }
  } catch {}
  return null
}

export function getCachedAccountPreferredCurrency(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const direct = localStorage.getItem('transhola_account_preferred_currency')
    if (direct && isSupportedCurrencyCode(direct)) {
      return normalizePreferredCurrencyCode(direct)
    }
    const rawAuth = localStorage.getItem('transhola_auth_user')
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth)
      const authCurr =
        parsed?.preferredCurrency ||
        parsed?.preferences?.preferredCurrency ||
        parsed?.user_metadata?.preferred_currency
      if (authCurr && isSupportedCurrencyCode(authCurr)) {
        return normalizePreferredCurrencyCode(authCurr)
      }
    }
  } catch {}
  return decodeCookieJwtCurrency()
}

export function setCachedAccountPreferredCurrency(
  rawCurrency: string,
  options?: { silent?: boolean }
): string {
  const normalized = normalizePreferredCurrencyCode(rawCurrency, 'AED')
  if (typeof window === 'undefined') return normalized
  try {
    const prev = localStorage.getItem('transhola_account_preferred_currency')
    localStorage.setItem('transhola_account_preferred_currency', normalized)
    localStorage.setItem('transhola_selected_currency', normalized)

    const rawAuth = localStorage.getItem('transhola_auth_user')
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth)
      if (parsed && typeof parsed === 'object') {
        parsed.preferredCurrency = normalized
        localStorage.setItem('transhola_auth_user', JSON.stringify(parsed))
      }
    }

    const rawLoc = localStorage.getItem('transhola_user_location')
    if (rawLoc) {
      const loc = JSON.parse(rawLoc)
      if (loc && typeof loc === 'object' && loc.currency !== normalized) {
        loc.currency = normalized
        localStorage.setItem('transhola_user_location', JSON.stringify(loc))
      }
    }

    if (!options?.silent && prev !== normalized) {
      window.dispatchEvent(
        new CustomEvent('transhola:currency-changed', {
          detail: { currency: normalized, source: 'account' },
        })
      )
    } else if (!options?.silent) {
      window.dispatchEvent(
        new CustomEvent('transhola:currency-changed', {
          detail: { currency: normalized, source: 'account' },
        })
      )
    }
  } catch {}
  return normalized
}

export function clearCachedAccountPreferredCurrency(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem('transhola_account_preferred_currency')
  } catch {}
}
