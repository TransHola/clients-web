/**
 * Authoritative Additional Services & Chargeable Extras Pricing Engine
 *
 * Ensures chargeable services selected by the client (such as Airport Meet & Greet Service,
 * Outside Coordinator, On-board Coordinator, and Vehicle Branding) are:
 *  1. Priced deterministically by market/currency (honoring SuperAdmin country_configurations overrides when present).
 *  2. Separated cleanly from Vehicle Cost (never mutating or double-compounding the base vehicle rate).
 *  3. Summed accurately into Subtotal, Statutory Tax/VAT, and Final Booking Total across:
 *     Preferences -> Vehicle Selection -> Booking Summary -> Payment Intent -> Checkout -> DB -> E-Ticket & PDF.
 */

import {
  convertCurrencyAmount,
  convertFleetOptionToCurrency,
  getCurrencyDisplaySymbol,
  normalizePreferredCurrencyCode,
} from '@/lib/currency-preferences'

export interface ChargeableServiceLine {
  code: 'meet_and_greet' | 'outside_coordinator' | 'onboard_coordinator' | 'vehicle_branding'
  rawAmenity: string
  label: string
  sublabel: string
  quantity: number
  unitGrossAmount: number
  grossAmount: number
  netAmount: number
  taxAmount: number
}

export interface OptionPricingBreakdown {
  currency: string
  taxRatePct: number
  taxLabel: string
  vehicleGrossCost: number
  vehicleNetCost: number
  vehicleTaxAmount: number
  additionalServices: ChargeableServiceLine[]
  additionalServicesGrossTotal: number
  additionalServicesNetTotal: number
  additionalServicesTaxTotal: number
  complimentaryAmenities: string[]
  combinedNetSubtotal: number
  combinedTaxAmount: number
  finalGrossTotal: number
}

interface MarketExtraTariff {
  currency: string
  meetAndGreetPerGreeter: number
  outsideCoordinatorPerDay: number
  onboardCoordinatorPerVehicleDay: number
  vehicleBrandingPerVehicle: number
}

const MARKET_EXTRA_TARIFFS_BY_CURRENCY: Record<string, MarketExtraTariff> = {
  AED: {
    currency: 'AED',
    meetAndGreetPerGreeter: 150,
    outsideCoordinatorPerDay: 350,
    onboardCoordinatorPerVehicleDay: 400,
    vehicleBrandingPerVehicle: 900,
  },
  SAR: {
    currency: 'SAR',
    meetAndGreetPerGreeter: 150,
    outsideCoordinatorPerDay: 350,
    onboardCoordinatorPerVehicleDay: 400,
    vehicleBrandingPerVehicle: 900,
  },
  QAR: {
    currency: 'QAR',
    meetAndGreetPerGreeter: 150,
    outsideCoordinatorPerDay: 350,
    onboardCoordinatorPerVehicleDay: 400,
    vehicleBrandingPerVehicle: 900,
  },
  USD: {
    currency: 'USD',
    meetAndGreetPerGreeter: 45,
    outsideCoordinatorPerDay: 95,
    onboardCoordinatorPerVehicleDay: 110,
    vehicleBrandingPerVehicle: 250,
  },
  EUR: {
    currency: 'EUR',
    meetAndGreetPerGreeter: 40,
    outsideCoordinatorPerDay: 85,
    onboardCoordinatorPerVehicleDay: 95,
    vehicleBrandingPerVehicle: 225,
  },
  GBP: {
    currency: 'GBP',
    meetAndGreetPerGreeter: 35,
    outsideCoordinatorPerDay: 75,
    onboardCoordinatorPerVehicleDay: 85,
    vehicleBrandingPerVehicle: 195,
  },
  MAD: {
    currency: 'MAD',
    meetAndGreetPerGreeter: 450,
    outsideCoordinatorPerDay: 950,
    onboardCoordinatorPerVehicleDay: 1100,
    vehicleBrandingPerVehicle: 2500,
  },
  CAD: {
    currency: 'CAD',
    meetAndGreetPerGreeter: 60,
    outsideCoordinatorPerDay: 125,
    onboardCoordinatorPerVehicleDay: 145,
    vehicleBrandingPerVehicle: 325,
  },
  AUD: {
    currency: 'AUD',
    meetAndGreetPerGreeter: 65,
    outsideCoordinatorPerDay: 135,
    onboardCoordinatorPerVehicleDay: 155,
    vehicleBrandingPerVehicle: 350,
  },
  SGD: {
    currency: 'SGD',
    meetAndGreetPerGreeter: 60,
    outsideCoordinatorPerDay: 125,
    onboardCoordinatorPerVehicleDay: 145,
    vehicleBrandingPerVehicle: 325,
  },
  CHF: {
    currency: 'CHF',
    meetAndGreetPerGreeter: 45,
    outsideCoordinatorPerDay: 95,
    onboardCoordinatorPerVehicleDay: 110,
    vehicleBrandingPerVehicle: 250,
  },
  EGP: {
    currency: 'EGP',
    meetAndGreetPerGreeter: 1500,
    outsideCoordinatorPerDay: 3200,
    onboardCoordinatorPerVehicleDay: 3800,
    vehicleBrandingPerVehicle: 8500,
  },
  INR: {
    currency: 'INR',
    meetAndGreetPerGreeter: 2800,
    outsideCoordinatorPerDay: 6500,
    onboardCoordinatorPerVehicleDay: 7500,
    vehicleBrandingPerVehicle: 18000,
  },
  JPY: {
    currency: 'JPY',
    meetAndGreetPerGreeter: 6500,
    outsideCoordinatorPerDay: 14000,
    onboardCoordinatorPerVehicleDay: 16500,
    vehicleBrandingPerVehicle: 38000,
  },
  BRL: {
    currency: 'BRL',
    meetAndGreetPerGreeter: 220,
    outsideCoordinatorPerDay: 480,
    onboardCoordinatorPerVehicleDay: 550,
    vehicleBrandingPerVehicle: 1250,
  },
  MXN: {
    currency: 'MXN',
    meetAndGreetPerGreeter: 850,
    outsideCoordinatorPerDay: 1800,
    onboardCoordinatorPerVehicleDay: 2100,
    vehicleBrandingPerVehicle: 4800,
  },
  IDR: {
    currency: 'IDR',
    meetAndGreetPerGreeter: 650000,
    outsideCoordinatorPerDay: 1450000,
    onboardCoordinatorPerVehicleDay: 1650000,
    vehicleBrandingPerVehicle: 3800000,
  },
}

const COUNTRY_TO_CURRENCY: Record<string, string> = {
  AE: 'AED',
  SA: 'SAR',
  QA: 'QAR',
  US: 'USD',
  ES: 'EUR',
  FR: 'EUR',
  DE: 'EUR',
  IT: 'EUR',
  NL: 'EUR',
  BE: 'EUR',
  PT: 'EUR',
  IE: 'EUR',
  GB: 'GBP',
  UK: 'GBP',
  MA: 'MAD',
  CA: 'CAD',
  AU: 'AUD',
  SG: 'SGD',
  CH: 'CHF',
  EG: 'EGP',
  IN: 'INR',
  JP: 'JPY',
  BR: 'BRL',
  MX: 'MXN',
  ID: 'IDR',
}

export function normalizeCurrencyCode(rawCurrency?: string | null, countryCode?: string | null): string {
  const clean = String(rawCurrency || '').trim()
  if (clean) {
    return normalizePreferredCurrencyCode(clean, COUNTRY_TO_CURRENCY[String(countryCode || '').trim().toUpperCase()] || 'AED')
  }
  const cc = String(countryCode || '').trim().toUpperCase()
  return COUNTRY_TO_CURRENCY[cc] || 'AED'
}

export function getMarketExtraTariff(
  rawCurrency?: string | null,
  countryCode?: string | null,
  customOverrides?: Partial<MarketExtraTariff> | null
): MarketExtraTariff {
  const code = normalizeCurrencyCode(rawCurrency, countryCode)
  const usdRef = MARKET_EXTRA_TARIFFS_BY_CURRENCY.USD
  const base = MARKET_EXTRA_TARIFFS_BY_CURRENCY[code] || {
    currency: code,
    meetAndGreetPerGreeter: Math.round(convertCurrencyAmount(usdRef.meetAndGreetPerGreeter, 'USD', code)),
    outsideCoordinatorPerDay: Math.round(convertCurrencyAmount(usdRef.outsideCoordinatorPerDay, 'USD', code)),
    onboardCoordinatorPerVehicleDay: Math.round(convertCurrencyAmount(usdRef.onboardCoordinatorPerVehicleDay, 'USD', code)),
    vehicleBrandingPerVehicle: Math.round(convertCurrencyAmount(usdRef.vehicleBrandingPerVehicle, 'USD', code)),
  }
  if (!customOverrides) return base
  const overrideSourceCurr = customOverrides.currency
    ? normalizeCurrencyCode(customOverrides.currency, countryCode)
    : code
  const convOverride = (val: number | undefined, fallbackVal: number) => {
    if (!(Number(val) > 0)) return fallbackVal
    return overrideSourceCurr === code
      ? Number(val)
      : convertCurrencyAmount(Number(val), overrideSourceCurr, code)
  }
  return {
    currency: code,
    meetAndGreetPerGreeter: convOverride(customOverrides.meetAndGreetPerGreeter, base.meetAndGreetPerGreeter),
    outsideCoordinatorPerDay: convOverride(customOverrides.outsideCoordinatorPerDay, base.outsideCoordinatorPerDay),
    onboardCoordinatorPerVehicleDay: convOverride(
      customOverrides.onboardCoordinatorPerVehicleDay,
      base.onboardCoordinatorPerVehicleDay
    ),
    vehicleBrandingPerVehicle: convOverride(customOverrides.vehicleBrandingPerVehicle, base.vehicleBrandingPerVehicle),
  }
}

export function isAirportLocationText(rawLoc: any): boolean {
  const text =
    typeof rawLoc === 'string'
      ? rawLoc
      : String(rawLoc?.name || '') + ' ' + String(rawLoc?.address || '') + ' ' + String(rawLoc?.label || '')
  return /\b(airport|terminal|aeropuerto|aéroport|flughafen|aeroporto|auh|dxb|dwc|shj|jfk|lga|ewr|lax|ord|sfo|mia|iad|dca|atl|dfw|bos|lhr|lgw|stn|cdg|ory|mad|bcn|agp|cmn|rak|ruh|jed|doh)\b/i.test(
    text
  )
}

function parseAmenityCount(entry: string): number {
  const m = String(entry || '').match(/\bx\s*(\d+)\b/i)
  if (!m) return 1
  const parsed = parseInt(m[1], 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

export function isChargeableAmenity(entry: string): boolean {
  const s = String(entry || '').trim().toLowerCase()
  return (
    s.startsWith('meet & greet') ||
    s.startsWith('meet and greet') ||
    s.startsWith('outside coordinator') ||
    s.startsWith('on-board coordinator') ||
    s.startsWith('onboard coordinator') ||
    s.startsWith('vehicle branding')
  )
}

export function evaluateAdditionalServices(params: {
  selectedAmenities?: string[] | null
  currency?: string | null
  countryCode?: string | null
  vehicleCount?: number
  daysCount?: number
  taxRatePct?: number
  customTariff?: Partial<MarketExtraTariff> | null
}): {
  lines: ChargeableServiceLine[]
  complimentaryAmenities: string[]
  grossTotal: number
  netTotal: number
  taxTotal: number
} {
  const list = Array.isArray(params.selectedAmenities) ? params.selectedAmenities : []
  const tariff = getMarketExtraTariff(params.currency, params.countryCode, params.customTariff)
  const vehCount = Math.max(1, Number(params.vehicleCount || 1))
  const days = Math.max(1, Number(params.daysCount || 1))
  const taxPct = Math.max(0, Number(params.taxRatePct ?? 0))

  const lines: ChargeableServiceLine[] = []
  const complimentaryAmenities: string[] = []

  for (const raw of list) {
    const clean = String(raw || '').trim()
    if (!clean) continue
    const low = clean.toLowerCase()

    if (low.startsWith('meet & greet') || low.startsWith('meet and greet')) {
      const count = parseAmenityCount(clean)
      const unitGross = tariff.meetAndGreetPerGreeter
      const gross = +(unitGross * count).toFixed(2)
      const net = taxPct > 0 ? +(gross / (1 + taxPct / 100)).toFixed(2) : gross
      const tax = +(gross - net).toFixed(2)
      lines.push({
        code: 'meet_and_greet',
        rawAmenity: clean,
        label: count > 1 ? `Meet & Greet Service (${count} Greeters)` : 'Meet & Greet Service',
        sublabel:
          count > 1
            ? `${count} terminal/lobby arrival greeters · Nameboard & luggage escort`
            : 'Terminal/lobby arrival greeter · Nameboard & luggage escort',
        quantity: count,
        unitGrossAmount: unitGross,
        grossAmount: gross,
        netAmount: net,
        taxAmount: tax,
      })
      continue
    }

    if (low.startsWith('outside coordinator')) {
      const count = parseAmenityCount(clean)
      const unitGross = +(tariff.outsideCoordinatorPerDay * days).toFixed(2)
      const gross = +(unitGross * count).toFixed(2)
      const net = taxPct > 0 ? +(gross / (1 + taxPct / 100)).toFixed(2) : gross
      const tax = +(gross - net).toFixed(2)
      lines.push({
        code: 'outside_coordinator',
        rawAmenity: clean,
        label: count > 1 ? `Outside Coordinator (${count} Coordinators)` : 'Outside Coordinator',
        sublabel:
          days > 1
            ? `Dedicated curbside dispatch coordinator · ${days} days`
            : 'Dedicated curbside dispatch & Staging coordinator',
        quantity: count,
        unitGrossAmount: unitGross,
        grossAmount: gross,
        netAmount: net,
        taxAmount: tax,
      })
      continue
    }

    if (low.startsWith('on-board coordinator') || low.startsWith('onboard coordinator')) {
      const unitGross = +(tariff.onboardCoordinatorPerVehicleDay * days).toFixed(2)
      const gross = +(unitGross * vehCount).toFixed(2)
      const net = taxPct > 0 ? +(gross / (1 + taxPct / 100)).toFixed(2) : gross
      const tax = +(gross - net).toFixed(2)
      lines.push({
        code: 'onboard_coordinator',
        rawAmenity: clean,
        label: vehCount > 1 ? `On-board Coordinator (${vehCount} Vehicles)` : 'On-board Coordinator',
        sublabel:
          vehCount > 1
            ? `1 dedicated host per vehicle (${vehCount} total)${days > 1 ? ` · ${days} days` : ''}`
            : `Dedicated on-board passenger host${days > 1 ? ` · ${days} days` : ''}`,
        quantity: vehCount,
        unitGrossAmount: unitGross,
        grossAmount: gross,
        netAmount: net,
        taxAmount: tax,
      })
      continue
    }

    if (low.startsWith('vehicle branding')) {
      const unitGross = tariff.vehicleBrandingPerVehicle
      const gross = +(unitGross * vehCount).toFixed(2)
      const net = taxPct > 0 ? +(gross / (1 + taxPct / 100)).toFixed(2) : gross
      const tax = +(gross - net).toFixed(2)
      lines.push({
        code: 'vehicle_branding',
        rawAmenity: clean,
        label: vehCount > 1 ? `Vehicle Branding / Wrapping (${vehCount} Vehicles)` : 'Vehicle Branding (Wrapping)',
        sublabel: 'Custom corporate/event exterior branding installation & removal',
        quantity: vehCount,
        unitGrossAmount: unitGross,
        grossAmount: gross,
        netAmount: net,
        taxAmount: tax,
      })
      continue
    }

    complimentaryAmenities.push(clean)
  }

  const grossTotal = +lines.reduce((s, l) => s + l.grossAmount, 0).toFixed(2)
  const netTotal = +lines.reduce((s, l) => s + l.netAmount, 0).toFixed(2)
  const taxTotal = +(grossTotal - netTotal).toFixed(2)

  return {
    lines,
    complimentaryAmenities,
    grossTotal,
    netTotal,
    taxTotal,
  }
}

export function computeOptionPricingBreakdown(
  option: any,
  selectedAmenities?: string[] | null,
  context?: {
    countryCode?: string | null
    currency?: string | null
    daysCount?: number
  }
): OptionPricingBreakdown {
  const cCode = String(
    context?.countryCode || option?.countryCode || option?.bookingDetails?.countryCode || 'AE'
  ).toUpperCase()
  const optionSourceCurrency = normalizeCurrencyCode(
    option?.currency || option?.bookingDetails?.currency,
    cCode
  )
  const currency = normalizeCurrencyCode(
    context?.currency || optionSourceCurrency,
    cCode
  )

  const defaultTaxPct = cCode === 'AE' ? 5 : cCode === 'ES' ? 10 : cCode === 'MA' ? 14 : 0
  const taxRatePct =
    option?.taxRatePct !== undefined
      ? Number(option.taxRatePct)
      : option?.vehicles?.[0]?.taxRatePct !== undefined
        ? Number(option.vehicles[0].taxRatePct)
        : defaultTaxPct

  const taxLabel =
    option?.taxLabel ||
    option?.vehicles?.[0]?.taxLabel ||
    (cCode === 'AE' && taxRatePct === 5
      ? 'UAE VAT (5%)'
      : taxRatePct > 0
        ? `Transport VAT (${taxRatePct}%)`
        : 'Taxes & Fees')

  // Recover pure vehicle base cost without ever double-adding additionalServices
  const existingStoredVehicleCost =
    typeof option?.vehicleBasePrice === 'number' && option.vehicleBasePrice > 0
      ? Number(option.vehicleBasePrice)
      : typeof option?.pricingBreakdown?.vehicleGrossCost === 'number' && option.pricingBreakdown.vehicleGrossCost > 0
        ? Number(option.pricingBreakdown.vehicleGrossCost)
        : Array.isArray(option?.vehicles) &&
            option.vehicles.length > 0 &&
            option.vehicles.every((v: any) => typeof v?.price === 'number' && v.price > 0)
          ? +option.vehicles.reduce((s: number, v: any) => s + Number(v.price || 0), 0).toFixed(2)
          : Number(option?.price || 0)

  const rawVehicleGrossCost = +Math.max(0, existingStoredVehicleCost).toFixed(2)
  const vehicleGrossCost =
    optionSourceCurrency !== currency
      ? convertCurrencyAmount(rawVehicleGrossCost, optionSourceCurrency, currency)
      : rawVehicleGrossCost
  const rawStoredNet =
    typeof option?.vehicleBaseSubtotal === 'number' && option.vehicleBaseSubtotal > 0
      ? Number(option.vehicleBaseSubtotal)
      : null
  const vehicleNetCost =
    rawStoredNet !== null
      ? optionSourceCurrency !== currency
        ? convertCurrencyAmount(rawStoredNet, optionSourceCurrency, currency)
        : rawStoredNet
      : taxRatePct > 0
        ? +(vehicleGrossCost / (1 + taxRatePct / 100)).toFixed(2)
        : vehicleGrossCost
  const vehicleTaxAmount = +(vehicleGrossCost - vehicleNetCost).toFixed(2)

  const vehicleCount =
    Array.isArray(option?.vehicles) && option.vehicles.length > 0
      ? option.vehicles.reduce((s: number, v: any) => s + Math.max(1, Number(v?.count || 1)), 0)
      : Math.max(1, Number(option?.vehicleCount || 1))

  const daysCount = Math.max(
    1,
    Number(context?.daysCount || option?.daysCount || option?.bookingDetails?.multiDayStore?.length || 1)
  )

  const effectiveAmenities =
    Array.isArray(selectedAmenities)
      ? selectedAmenities
      : Array.isArray(option?.selectedAmenities)
        ? option.selectedAmenities
        : Array.isArray(option?.bookingDetails?.selectedAmenities)
          ? option.bookingDetails.selectedAmenities
          : []

  const extras = evaluateAdditionalServices({
    selectedAmenities: effectiveAmenities,
    currency,
    countryCode: cCode,
    vehicleCount,
    daysCount,
    taxRatePct,
  })

  const finalGrossTotal = +(vehicleGrossCost + extras.grossTotal).toFixed(2)
  const combinedNetSubtotal = +(vehicleNetCost + extras.netTotal).toFixed(2)
  const combinedTaxAmount = +(finalGrossTotal - combinedNetSubtotal).toFixed(2)

  return {
    currency,
    taxRatePct,
    taxLabel,
    vehicleGrossCost,
    vehicleNetCost,
    vehicleTaxAmount,
    additionalServices: extras.lines,
    additionalServicesGrossTotal: extras.grossTotal,
    additionalServicesNetTotal: extras.netTotal,
    additionalServicesTaxTotal: extras.taxTotal,
    complimentaryAmenities: extras.complimentaryAmenities,
    combinedNetSubtotal,
    combinedTaxAmount,
    finalGrossTotal,
  }
}

export function applyAdditionalServicesToOption(
  option: any,
  selectedAmenities?: string[] | null,
  context?: {
    countryCode?: string | null
    currency?: string | null
    daysCount?: number
  }
): any {
  if (!option) return option
  const cCode = String(
    context?.countryCode || option?.countryCode || option?.bookingDetails?.countryCode || 'AE'
  ).toUpperCase()
  const optCurr = normalizeCurrencyCode(option?.currency || option?.bookingDetails?.currency, cCode)
  const targetCurr = normalizeCurrencyCode(context?.currency || optCurr, cCode)
  const alignedOption =
    optCurr !== targetCurr
      ? convertFleetOptionToCurrency(option, optCurr, targetCurr)
      : option

  const breakdown = computeOptionPricingBreakdown(alignedOption, selectedAmenities, {
    ...context,
    countryCode: cCode,
    currency: targetCurr,
  })
  return {
    ...alignedOption,
    currency: breakdown.currency,
    currencySymbol: getCurrencyDisplaySymbol(breakdown.currency),
    vehicleBasePrice: breakdown.vehicleGrossCost,
    vehicleBaseSubtotal: breakdown.vehicleNetCost,
    vehicleBaseTaxAmount: breakdown.vehicleTaxAmount,
    additionalServices: breakdown.additionalServices,
    additionalServicesCost: breakdown.additionalServicesGrossTotal,
    pricingBreakdown: breakdown,
    subtotal: breakdown.combinedNetSubtotal,
    taxAmount: breakdown.combinedTaxAmount,
    taxRatePct: breakdown.taxRatePct,
    taxLabel: breakdown.taxLabel,
    price: breakdown.finalGrossTotal,
  }
}

export function formatCurrencyAmount(currencyCodeOrSym: string, amount: number): string {
  const clean = String(currencyCodeOrSym || 'AED').trim()
  const sym = clean === 'EUR' ? '€' : clean === 'USD' ? '$' : clean === 'GBP' ? '£' : clean
  const needsSpace = /^[A-Za-z]{2,4}$/.test(sym)
  const num = Number(amount || 0)
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return needsSpace ? `${sym} ${formatted}` : `${sym}${formatted}`
}
