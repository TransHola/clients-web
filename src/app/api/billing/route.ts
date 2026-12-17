import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveVerifiedUserFromCookiesOrHeader } from '@/lib/auth/clientSession'
import { loadCustomerSavedPaymentCards } from '@/app/api/auth/me/route'
import {
  convertCurrencyAmount,
  normalizePreferredCurrencyCode,
} from '@/lib/currency-preferences'
import { computeOptionPricingBreakdown } from '@/lib/additional-services-pricing'

export const dynamic = 'force-dynamic'

const BOOKING_ENGINE_INTERNAL_URL =
  process.env.BOOKING_ENGINE_URL || 'http://booking-engine:8000'

export type BillingInvoiceStatus =
  | 'paid'
  | 'partial'
  | 'due'
  | 'overdue'
  | 'cancelled'
  | 'refunded'
  | 'credited'

export interface BillingServiceLine {
  label: string
  sublabel?: string
  quantity: number
  nativeGrossAmount: number
}

export interface BillingInvoiceRecord {
  id: string
  invoiceNumber: string
  externalStripeInvoiceId: string | null
  bookingId: string
  bookingRef: string
  brandCode: 'bushola' | 'tourshola' | 'carshola'
  brandLabel: string
  tripTypeCode: 'one-way' | 'round-trip' | 'shuttle'
  tripTypeLabel: 'One Way' | 'Round Trip' | 'Shuttle'
  eventTitle: string
  vehicleSummary: string
  passengers: number
  pickupName: string
  pickupAddress: string
  dropoffName: string
  dropoffAddress: string
  stopsCount: number
  stopsNames: string[]
  routeSummary: string
  tripDateIso: string
  issuedAtIso: string
  dueDateIso: string
  paidAtIso: string | null
  bookingStatus: string
  invoiceStatus: BillingInvoiceStatus
  paymentMethodLabel: string
  isAmended: boolean
  revisionNumber: number
  latestAmendmentRef: string | null
  nativeCurrency: string
  nativeOriginalAmount: number | null
  nativeDueAmount: number
  nativePaidAmount: number
  nativeRemainingAmount: number
  nativeRefundedAmount: number
  nativeCreditedAmount: number
  policyNote: string | null
  breakdown: {
    vehicleCharterCost: number
    intermediateStopCost: number
    passengerAdjustmentCost: number
    additionalServices: BillingServiceLine[]
    additionalServicesTotal: number
    netSubtotal: number
    taxRatePct: number
    taxLabel: string
    taxAmount: number
    finalGrossTotal: number
  }
}

export interface BillingPaymentLedgerItem {
  id: string
  transactionRef: string
  invoiceNumber: string
  bookingId: string
  bookingRef: string
  eventTitle: string
  routeSummary: string
  label: string
  type: 'initial_booking' | 'amendment_charge' | 'amendment_credit' | 'invoice_settlement' | 'refund'
  status: 'paid' | 'credited' | 'refunded' | 'pending'
  paymentMethodLabel: string
  nativeCurrency: string
  nativeAmount: number
  createdAt: string
}

function shortLocationName(raw?: string | null, fallback = 'Location'): string {
  const str = String(raw || '').trim()
  if (!str) return fallback
  const first = str.split(',')[0]?.trim()
  return first || str
}

function resolveTripType(rawTrip?: string | null, details?: any): {
  code: 'one-way' | 'round-trip' | 'shuttle'
  label: 'One Way' | 'Round Trip' | 'Shuttle'
} {
  const norm = String(
    rawTrip || details?.tripType || details?.trip_type || details?.option?.tripType || 'one-way'
  )
    .toLowerCase()
    .replace(/[_\s]+/g, '-')

  if (norm.includes('shuttle')) {
    return { code: 'shuttle', label: 'Shuttle' }
  }
  if (
    norm.includes('round') ||
    norm.includes('multi') ||
    (Array.isArray(details?.multiDayStore) && details.multiDayStore.length > 1)
  ) {
    return { code: 'round-trip', label: 'Round Trip' }
  }
  return { code: 'one-way', label: 'One Way' }
}

function resolvePassengers(row: any, details?: any, tripCode?: string): number {
  const direct = Number(
    row?.passengers ?? details?.passengers ?? details?.passengerCount ?? details?.pax ?? 0
  )
  const seats = Number(details?.option?.totalSeats ?? details?.option?.seats ?? 0)
  const shuttleVehs = Number(details?.shuttleVehicles ?? 0)
  if (tripCode === 'shuttle' && shuttleVehs > 0 && direct === shuttleVehs && seats > direct) {
    return seats
  }
  if (direct > 0) return direct
  if (seats > 0) return seats
  return 1
}

function resolveBrand(row: any, details?: any): {
  code: 'bushola' | 'tourshola' | 'carshola'
  label: string
} {
  const src = String(
    row?.source_brand || details?.sourceBrand || details?.brand || details?.serviceVertical || 'bushola'
  ).toLowerCase()
  if (src.includes('tour')) return { code: 'tourshola', label: 'Tours' }
  if (src.includes('car') || src.includes('chauffeur')) return { code: 'carshola', label: 'Chauffeur' }
  return { code: 'bushola', label: 'Bus Rentals' }
}

function resolveVehicleSummary(row: any, details?: any): string {
  const opt = details?.option || {}
  if (Array.isArray(opt?.vehicles) && opt.vehicles.length > 0) {
    const parts = opt.vehicles
      .map((v: any) => {
        const count = Math.max(1, Number(v?.count || 1))
        const name = String(v?.type || v?.name || v?.label || 'Charter Vehicle').trim()
        return `${count} × ${name}`
      })
      .filter(Boolean)
    if (parts.length > 0) return parts.join(' + ')
  }
  const rawTitle = String(
    opt?.title ||
      opt?.label ||
      details?.vehicleType ||
      details?.vehicle_type ||
      row?.vehicle_type ||
      'Charter Vehicle'
  ).trim()
  if (/^\d+\s*[x×]/i.test(rawTitle)) {
    return rawTitle.replace(/^(\d+)\s*[x×]\s*/i, '$1 × ')
  }
  const count = Math.max(1, Number(opt?.vehicleCount || details?.vehicleCount || 1))
  return `${count} × ${rawTitle}`
}

async function fetchBookingEngineJson(path: string, userId: string, userEmail: string, timeoutMs = 1400) {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    const res = await fetch(`${BOOKING_ENGINE_INTERNAL_URL}${path}`, {
      method: 'GET',
      headers: {
        'x-user-id': userId,
        'x-user-email': userEmail,
      },
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer))
    if (!res.ok) return null
    return await res.json().catch(() => null)
  } catch {
    return null
  }
}

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get('authorization')
    )

    if (!resolved?.user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const adminClient = createAdminClient()
    const userId = resolved.user.id
    const userEmail = (resolved.user.email || '').trim().toLowerCase()

    // 1. Load Profile, Company Tax Profile, and Country Payment Configurations in parallel
    const [profileRes, companyRes, configsRes] = await Promise.all([
      (adminClient as any)
        .from('profiles')
        .select('id, full_name, email, phone, country_code, company_name, role, preferences')
        .eq('id', userId)
        .maybeSingle(),
      (adminClient as any)
        .from('company_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null })),
      (adminClient as any)
        .from('country_configurations')
        .select('country_code, country_name, config'),
    ])

    const profile = profileRes?.data || null
    const prefs = (profile?.preferences && typeof profile.preferences === 'object') ? profile.preferences : {}
    const companyRow = companyRes?.data || null

    const preferredCurrency = normalizePreferredCurrencyCode(
      prefs?.preferredCurrency ||
        prefs?.preferred_currency ||
        (resolved.user.user_metadata as any)?.preferred_currency ||
        (resolved.user.user_metadata as any)?.preferredCurrency ||
        'AED'
    )

    const holderName = String(
      profile?.full_name || resolved.user.user_metadata?.full_name || userEmail.split('@')[0] || 'Client'
    )

    // Resolve Tax Profile
    const storedTax = prefs?.billingTaxProfile || {}
    const taxProfile = {
      companyName: String(
        companyRow?.company_name ||
          storedTax?.companyName ||
          profile?.company_name ||
          profile?.full_name ||
          ''
      ),
      taxId: String(companyRow?.tax_id || storedTax?.taxId || ''),
      billingEmail: String(companyRow?.billing_email || storedTax?.billingEmail || profile?.email || userEmail),
      address: String(companyRow?.address || storedTax?.address || ''),
      city: String(companyRow?.city || storedTax?.city || ''),
      country: String(companyRow?.country || storedTax?.country || profile?.country_code || 'AE'),
      postalCode: String(companyRow?.postal_code || storedTax?.postalCode || ''),
    }

    // Resolve SuperAdmin Payment Policy
    const userCountryCode = String(profile?.country_code || 'AE').toUpperCase()
    const allConfigs = Array.isArray(configsRes?.data) ? configsRes.data : []
    const countryCfg = allConfigs.find((c: any) => String(c.country_code).toUpperCase() === userCountryCode)
    const globalCfg = allConfigs.find((c: any) => c.country_code === 'GLOBAL')
    const resolvedPaymentCfg =
      countryCfg?.config?.client_payment_options ||
      globalCfg?.config?.client_payment_options ||
      null

    const paymentPolicy = resolvedPaymentCfg
      ? {
          paymentTiming: (resolvedPaymentCfg.payment_timing || 'pay_at_booking') as
            | 'pay_at_booking'
            | 'pay_later'
            | 'flexible',
          invoiceDueDays: Number(resolvedPaymentCfg.invoice_due_days ?? 14),
          requireSavedCardForPayLater: Boolean(resolvedPaymentCfg.require_saved_card_for_pay_later ?? true),
          depositPercentage: Number(resolvedPaymentCfg.deposit_percentage ?? 100),
          policyNotes: String(resolvedPaymentCfg.policy_notes || ''),
          countryName: countryCfg?.config?.client_payment_options
            ? countryCfg.country_name || userCountryCode
            : 'Global Platform Policy',
        }
      : {
          paymentTiming: 'pay_at_booking' as const,
          invoiceDueDays: 14,
          requireSavedCardForPayLater: true,
          depositPercentage: 100,
          policyNotes: 'Upfront payment is enforced at booking creation before confirmation.',
          countryName: 'Global Platform Policy',
        }

    // Active platform credits (from cancellations / policy credit vouchers)
    const creditVouchers = Array.isArray(prefs?.creditVouchers) ? prefs.creditVouchers : []
    const activeNativeCreditsTotalAED = creditVouchers
      .filter((v: any) => {
        if (v?.status && v.status !== 'active') return false
        if (v?.expiresAt && new Date(v.expiresAt).getTime() < Date.now()) return false
        return Number(v?.remainingAmount ?? v?.amount ?? 0) > 0
      })
      .reduce((sum: number, v: any) => {
        const vCurr = normalizePreferredCurrencyCode(v?.currency || 'AED')
        const rem = Number(v?.remainingAmount ?? v?.amount ?? 0)
        return sum + convertCurrencyAmount(rem, vCurr, preferredCurrency)
      }, 0)

    // 2. Fetch Saved Cards, Authoritative Bookings & Optional Booking-Engine Stripe Records in parallel
    const orgId =
      prefs?.organizationId &&
      ['owner', 'admin', 'finance_manager'].includes(String(prefs?.corporateRole || 'owner'))
        ? String(prefs.organizationId)
        : null

    const bookingsMap = new Map<string, any>()
    const addRows = (rows: any[] | null | undefined) => {
      for (const r of rows || []) {
        if (r?.id && String(r.status || '').toLowerCase() !== 'quotation') {
          bookingsMap.set(r.id, r)
        }
      }
    }

    const [savedCards, byUserRes, byCustomerRes, byOrgRes, recentEmailScanRes, extInvoicesJson, extPaymentsJson] =
      await Promise.all([
        loadCustomerSavedPaymentCards(adminClient, userId, userEmail, prefs, holderName),
        (adminClient as any)
          .from('bookings')
          .select('*')
          .eq('user_id', userId)
          .neq('status', 'quotation')
          .order('created_at', { ascending: false })
          .limit(200),
        (adminClient as any)
          .from('bookings')
          .select('*')
          .eq('customer_id', userId)
          .neq('status', 'quotation')
          .order('created_at', { ascending: false })
          .limit(200),
        orgId
          ? (adminClient as any)
              .from('bookings')
              .select('*')
              .eq('organization_id', orgId)
              .neq('status', 'quotation')
              .order('created_at', { ascending: false })
              .limit(200)
          : Promise.resolve({ data: [] }),
        userEmail
          ? (adminClient as any)
              .from('bookings')
              .select('*')
              .neq('status', 'quotation')
              .order('created_at', { ascending: false })
              .limit(250)
          : Promise.resolve({ data: [] }),
        fetchBookingEngineJson('/api/bookings/invoices', userId, userEmail, 1300),
        fetchBookingEngineJson('/api/bookings/payments', userId, userEmail, 1300),
      ])

    addRows(byUserRes?.data)
    addRows(byCustomerRes?.data)
    addRows(byOrgRes?.data)

    if (userEmail && Array.isArray(recentEmailScanRes?.data)) {
      for (const row of recentEmailScanRes.data) {
        const d = row?.booking_details || {}
        const rowEmail = String(
          d?.contact?.email || d?.passengerEmail || d?.customerEmail || d?.guestEmail || ''
        )
          .trim()
          .toLowerCase()
        if (rowEmail && rowEmail === userEmail) {
          addRows([row])
        }
      }
    }

    const bookingsList = Array.from(bookingsMap.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    )

    const extInvoices: any[] = Array.isArray(extInvoicesJson?.data) ? extInvoicesJson.data : []
    const extPayments: any[] = Array.isArray(extPaymentsJson?.data) ? extPaymentsJson.data : []

    const defaultCard = savedCards.find((c) => c.isDefault) || savedCards[0] || null
    const fallbackCardLabel = defaultCard
      ? `${defaultCard.brand.toUpperCase()} •••• ${defaultCard.last4}`
      : 'Card Payment'

    const invoices: BillingInvoiceRecord[] = []
    const paymentsLedger: BillingPaymentLedgerItem[] = []
    const seenPaymentKeys = new Set<string>()

    for (const b of bookingsList) {
      const details = (b.booking_details && typeof b.booking_details === 'object') ? b.booking_details : {}
      const ref = String(b.booking_ref || details?.bookingRef || b.id.slice(0, 8).toUpperCase())
      const countryCode = String(b.country_code || details?.countryCode || userCountryCode || 'AE').toUpperCase()
      const nativeCurrency = normalizePreferredCurrencyCode(
        b.currency ||
          details?.currency ||
          details?.pricingBreakdown?.currency ||
          details?.option?.currency ||
          (countryCode === 'AE' ? 'AED' : preferredCurrency)
      )

      // Match external Stripe invoice & payments if present
      const matchedExtInv = extInvoices.find(
        (inv: any) =>
          inv?.booking_id === ref ||
          inv?.booking_id === b.id ||
          (typeof inv?.notes === 'string' && inv.notes.includes(ref))
      )
      const matchedExtPayments = extPayments.filter(
        (p: any) => p?.booking_id === ref || p?.booking_id === b.id
      )

      // Resolve authoritative booking total in native currency
      const storedTotalCandidates = [
        Number(b.total_price || 0),
        Number(details?.totalAmount || 0),
        Number(details?.pricingBreakdown?.finalGrossTotal || 0),
        Number(details?.option?.price || 0),
        Number(matchedExtInv?.total_amount || 0),
      ].filter((n) => Number.isFinite(n) && n > 0)

      const authoritativeStoredTotal =
        storedTotalCandidates.length > 0 ? +storedTotalCandidates[0].toFixed(2) : 0

      const optionForBreakdown = details?.option || {
        price: authoritativeStoredTotal,
        currency: nativeCurrency,
        countryCode,
        vehicleBasePrice: details?.vehicleBasePrice ?? details?.pricingBreakdown?.vehicleGrossCost,
        vehicles: details?.vehicles,
      }

      const computedBreakdown = computeOptionPricingBreakdown(
        optionForBreakdown,
        Array.isArray(details?.selectedAmenities) ? details.selectedAmenities : undefined,
        {
          countryCode,
          currency: nativeCurrency,
          daysCount: Array.isArray(details?.multiDayStore) ? details.multiDayStore.length : 1,
        }
      )

      const nativeTotalCost =
        authoritativeStoredTotal > 0
          ? authoritativeStoredTotal
          : +Math.max(0, computedBreakdown.finalGrossTotal).toFixed(2)

      // Itemized cost decomposition guaranteed to sum to nativeTotalCost
      const additionalServicesLines: BillingServiceLine[] = (
        Array.isArray(details?.additionalServices) && details.additionalServices.length > 0
          ? details.additionalServices
          : computedBreakdown.additionalServices
      ).map((srv: any) => ({
        label: String(srv?.label || 'Additional Service'),
        sublabel: srv?.sublabel ? String(srv.sublabel) : undefined,
        quantity: Math.max(1, Number(srv?.quantity || 1)),
        nativeGrossAmount: +Number(srv?.grossAmount || 0).toFixed(2),
      }))

      const additionalServicesTotal = +additionalServicesLines
        .reduce((s, l) => s + l.nativeGrossAmount, 0)
        .toFixed(2)

      const intermediateStopCost = +Math.max(
        0,
        Number(details?.intermediateStopChargeGross ?? details?.option?.intermediateStopChargeGross ?? 0)
      ).toFixed(2)

      const passengerAdjustmentCost = +Math.max(
        0,
        Number(details?.passengerChargeGross ?? details?.option?.passengerChargeGross ?? 0)
      ).toFixed(2)

      const vehicleCharterCost = +Math.max(
        0,
        nativeTotalCost - additionalServicesTotal - intermediateStopCost - passengerAdjustmentCost
      ).toFixed(2)

      const taxRatePct = Number(computedBreakdown.taxRatePct || 0)
      const taxLabel = computedBreakdown.taxLabel || (taxRatePct > 0 ? `VAT (${taxRatePct}%)` : 'Taxes & Fees')
      const netSubtotal =
        taxRatePct > 0
          ? +(nativeTotalCost / (1 + taxRatePct / 100)).toFixed(2)
          : nativeTotalCost
      const taxAmount = +(nativeTotalCost - netSubtotal).toFixed(2)

      // Trip & Route Metadata
      const brand = resolveBrand(b, details)
      const tripType = resolveTripType(b.trip_type, details)
      const passengers = resolvePassengers(b, details, tripType.code)
      const vehicleSummary = resolveVehicleSummary(b, details)
      const eventTitle =
        brand.code === 'tourshola'
          ? String(details?.tourTitle || details?.option?.title || `${vehicleSummary} • Tour`)
          : `${vehicleSummary} • ${tripType.label}`

      const pickupAddress = String(
        b.pickup_address ||
          details?.pickup?.address ||
          details?.pickupLocation ||
          details?.multiDayStore?.[0]?.pickupValue ||
          'Origin Pickup'
      )
      const dropoffAddress = String(
        b.dropoff_address ||
          details?.dropoff?.address ||
          details?.dropoffLocation ||
          details?.multiDayStore?.[0]?.dropoffValue ||
          'Destination Dropoff'
      )
      const pickupName = shortLocationName(details?.pickup?.name || pickupAddress, 'Pickup')
      const dropoffName = shortLocationName(details?.dropoff?.name || dropoffAddress, 'Dropoff')

      const rawStops = Array.isArray(details?.stops)
        ? details.stops
        : Array.isArray(details?.multiDayStore?.[0]?.stops)
          ? details.multiDayStore[0].stops
          : []
      const stopsNames = rawStops
        .map((s: any) => shortLocationName(typeof s === 'string' ? s : s?.name || s?.address || s?.value, ''))
        .filter(Boolean)

      const routeSummary =
        stopsNames.length > 0
          ? `${pickupName} → ${stopsNames.join(' → ')} → ${dropoffName}`
          : `${pickupName} → ${dropoffName}`

      const issuedAtIso = String(b.created_at || new Date().toISOString())
      const tripDateIso = String(
        b.pickup_time ||
          b.start_time ||
          (details?.startDate ? `${details.startDate}T${details?.startTime || '09:00'}:00` : issuedAtIso)
      )
      const dueDays = Math.max(0, paymentPolicy.invoiceDueDays || 14)
      const dueDateIso = matchedExtInv?.due_date
        ? String(matchedExtInv.due_date)
        : paymentPolicy.paymentTiming === 'pay_at_booking'
          ? issuedAtIso
          : new Date(new Date(issuedAtIso).getTime() + dueDays * 86400000).toISOString()

      // Payment method label
      const rawMethod = String(
        details?.paymentSummaryLabel ||
          details?.paymentMethodLabel ||
          details?.paymentMethod ||
          ''
      ).trim()
      const paymentMethodLabel =
        rawMethod && !['card', 'stripe', 'prepaid'].includes(rawMethod.toLowerCase())
          ? rawMethod
          : fallbackCardLabel

      // Payment & Settlement Calculation (Due / Paid / Remaining / Status)
      const bookingStatus = String(b.status || 'confirmed').toLowerCase()
      const rawPaymentStatus = String(
        b.payment_status || details?.paymentStatus || details?.payment_status || ''
      ).toLowerCase()

      const isCancelled = bookingStatus === 'cancelled' || bookingStatus === 'canceled'
      const settlement = details?.policySettlement || null
      const nativeRefundedAmount = +Number(settlement?.refundAmount || 0).toFixed(2)
      const nativeCreditedAmount = +Number(settlement?.creditAmount || 0).toFixed(2)

      const bookingLedger = Array.isArray(details?.paymentLedger) ? details.paymentLedger : []
      let settledFromLedger = 0
      let hasExplicitUnpaidEntry = false

      if (bookingLedger.length > 0) {
        for (const entry of bookingLedger) {
          const eStatus = String(entry?.status || 'paid').toLowerCase()
          const eCurr = normalizePreferredCurrencyCode(entry?.currency || nativeCurrency)
          const rawAmt = Number(entry?.amount || 0)
          const convAmt = convertCurrencyAmount(rawAmt, eCurr, nativeCurrency)
          if (['paid', 'succeeded', 'completed', 'credited'].includes(eStatus)) {
            settledFromLedger += convAmt
          } else if (['pending', 'unpaid', 'due', 'open'].includes(eStatus)) {
            hasExplicitUnpaidEntry = true
          }
        }
      }

      const settledExtPayments = matchedExtPayments
        .filter((p: any) => ['succeeded', 'paid', 'completed'].includes(String(p?.status || '').toLowerCase()))
        .reduce((s: number, p: any) => {
          const pCurr = normalizePreferredCurrencyCode(p?.currency || nativeCurrency)
          return s + convertCurrencyAmount(Number(p?.amount || 0), pCurr, nativeCurrency)
        }, 0)

      const nativeDueAmount = +Math.max(0, nativeTotalCost).toFixed(2)
      let nativePaidAmount = 0

      if (
        rawPaymentStatus === 'unpaid' ||
        rawPaymentStatus === 'open' ||
        rawPaymentStatus === 'pending_invoice' ||
        bookingStatus === 'pending_payment'
      ) {
        nativePaidAmount = settledFromLedger > 0 ? +settledFromLedger.toFixed(2) : 0
      } else if (rawPaymentStatus === 'partial' || rawPaymentStatus === 'partially_paid' || hasExplicitUnpaidEntry) {
        nativePaidAmount =
          settledFromLedger > 0
            ? +Math.min(nativeDueAmount, settledFromLedger).toFixed(2)
            : +Math.min(nativeDueAmount, Number(details?.amountPaid || details?.depositPaid || 0)).toFixed(2)
      } else if (bookingLedger.length > 0 && settledFromLedger > 0) {
        nativePaidAmount = +Math.min(nativeDueAmount, Math.max(0, settledFromLedger)).toFixed(2)
      } else if (settledExtPayments > 0) {
        nativePaidAmount = +Math.min(nativeDueAmount, settledExtPayments).toFixed(2)
      } else {
        // Confirmed / completed / in_progress / cancelled prepaid bookings
        nativePaidAmount = nativeDueAmount
      }

      const nativeRemainingAmount = isCancelled
        ? 0
        : +Math.max(0, +(nativeDueAmount - nativePaidAmount).toFixed(2)).toFixed(2)

      let invoiceStatus: BillingInvoiceStatus = 'paid'
      if (isCancelled) {
        if (nativeRefundedAmount > 0) invoiceStatus = 'refunded'
        else if (nativeCreditedAmount > 0) invoiceStatus = 'credited'
        else invoiceStatus = 'cancelled'
      } else if (nativeRemainingAmount <= 0.01) {
        invoiceStatus = 'paid'
      } else if (nativePaidAmount > 0.01 && nativeRemainingAmount > 0.01) {
        invoiceStatus = 'partial'
      } else {
        const isPastDue = new Date(dueDateIso).getTime() < Date.now() - 86400000
        invoiceStatus = isPastDue ? 'overdue' : 'due'
      }

      const latestAmendmentRef = details?.latestAmendmentRef ? String(details.latestAmendmentRef) : null
      const revisionNumber = Number(
        details?.revisionNumber ||
          (Array.isArray(details?.modificationHistory) ? details.modificationHistory.length : 0)
      )
      const isAmended = revisionNumber > 0 || Boolean(latestAmendmentRef)
      const invoiceNumber = latestAmendmentRef ? `INV-${latestAmendmentRef}` : `INV-${ref}`
      const externalStripeInvoiceId =
        matchedExtInv?.invoice_number && String(matchedExtInv.invoice_number).startsWith('in_')
          ? String(matchedExtInv.invoice_number)
          : null

      const nativeOriginalAmount =
        isAmended && Number(details?.originalBookingAmount || 0) > 0
          ? +Number(details.originalBookingAmount).toFixed(2)
          : null

      const paidAtIso =
        nativePaidAmount > 0
          ? String(matchedExtInv?.paid_at || details?.lastModifiedAt || issuedAtIso)
          : null

      const policyNote = isCancelled
        ? settlement?.summaryDetail
          ? String(settlement.summaryDetail)
          : details?.cancellationInfo?.reason
            ? `Cancelled: ${details.cancellationInfo.reason}`
            : 'Booking cancelled'
        : null

      invoices.push({
        id: b.id,
        invoiceNumber,
        externalStripeInvoiceId,
        bookingId: b.id,
        bookingRef: ref,
        brandCode: brand.code,
        brandLabel: brand.label,
        tripTypeCode: tripType.code,
        tripTypeLabel: tripType.label,
        eventTitle,
        vehicleSummary,
        passengers,
        pickupName,
        pickupAddress,
        dropoffName,
        dropoffAddress,
        stopsCount: stopsNames.length,
        stopsNames,
        routeSummary,
        tripDateIso,
        issuedAtIso,
        dueDateIso,
        paidAtIso,
        bookingStatus,
        invoiceStatus,
        paymentMethodLabel,
        isAmended,
        revisionNumber,
        latestAmendmentRef,
        nativeCurrency,
        nativeOriginalAmount,
        nativeDueAmount,
        nativePaidAmount,
        nativeRemainingAmount,
        nativeRefundedAmount,
        nativeCreditedAmount,
        policyNote,
        breakdown: {
          vehicleCharterCost,
          intermediateStopCost,
          passengerAdjustmentCost,
          additionalServices: additionalServicesLines,
          additionalServicesTotal,
          netSubtotal,
          taxRatePct,
          taxLabel,
          taxAmount,
          finalGrossTotal: nativeDueAmount,
        },
      })

      // Populate clean Payments Ledger entries for this booking
      if (bookingLedger.length > 0) {
        for (const entry of bookingLedger) {
          const entryId = String(entry?.id || `${b.id}_${entry?.timestamp || issuedAtIso}`)
          if (seenPaymentKeys.has(entryId)) continue
          seenPaymentKeys.add(entryId)
          const rawType = String(entry?.type || 'initial_booking')
          const eStatus = String(entry?.status || 'paid').toLowerCase()
          paymentsLedger.push({
            id: entryId,
            transactionRef: String(entry?.ref || ref),
            invoiceNumber,
            bookingId: b.id,
            bookingRef: ref,
            eventTitle,
            routeSummary,
            label: String(entry?.label || `Booking Payment (#${ref})`),
            type:
              rawType === 'amendment_charge'
                ? 'amendment_charge'
                : rawType === 'amendment_credit'
                  ? 'amendment_credit'
                  : rawType === 'invoice_settlement'
                    ? 'invoice_settlement'
                    : 'initial_booking',
            status:
              eStatus === 'credited'
                ? 'credited'
                : eStatus === 'refunded'
                  ? 'refunded'
                  : eStatus === 'pending'
                    ? 'pending'
                    : 'paid',
            paymentMethodLabel,
            nativeCurrency: normalizePreferredCurrencyCode(entry?.currency || nativeCurrency),
            nativeAmount: +Number(entry?.amount || 0).toFixed(2),
            createdAt: String(entry?.timestamp || issuedAtIso),
          })
        }
      } else if (nativePaidAmount > 0) {
        const payKey = `initial-${b.id}`
        if (!seenPaymentKeys.has(payKey)) {
          seenPaymentKeys.add(payKey)
          paymentsLedger.push({
            id: payKey,
            transactionRef: `TXN-${ref}`,
            invoiceNumber,
            bookingId: b.id,
            bookingRef: ref,
            eventTitle,
            routeSummary,
            label: `Booking Payment (#${ref})`,
            type: 'initial_booking',
            status: 'paid',
            paymentMethodLabel,
            nativeCurrency,
            nativeAmount: nativePaidAmount,
            createdAt: paidAtIso || issuedAtIso,
          })
        }
      }

      if (isCancelled && nativeRefundedAmount > 0) {
        const refKey = `refund-${b.id}`
        if (!seenPaymentKeys.has(refKey)) {
          seenPaymentKeys.add(refKey)
          paymentsLedger.push({
            id: refKey,
            transactionRef: `RFD-${ref}`,
            invoiceNumber,
            bookingId: b.id,
            bookingRef: ref,
            eventTitle,
            routeSummary,
            label: `Policy Cancellation Refund (#${ref})`,
            type: 'refund',
            status: 'refunded',
            paymentMethodLabel,
            nativeCurrency,
            nativeAmount: -nativeRefundedAmount,
            createdAt: String(settlement?.settledAt || b.cancelled_at || issuedAtIso),
          })
        }
      }
    }

    paymentsLedger.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    )

    return NextResponse.json(
      {
        preferredCurrency,
        accountHolderName: holderName,
        accountEmail: profile?.email || userEmail,
        accountType: profile?.company_name || prefs?.organizationId ? 'Corporate' : 'Individual',
        activeCreditsInPreferredCurrency: +activeNativeCreditsTotalAED.toFixed(2),
        paymentPolicy,
        savedCards,
        taxProfile,
        invoices,
        paymentsLedger,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    )
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load billing summary' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get('authorization')
    )
    if (!resolved?.user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const adminClient = createAdminClient()
    const userId = resolved.user.id
    const userEmail = (resolved.user.email || '').trim().toLowerCase()
    const body = await request.json().catch(() => ({}))
    const action = String(body?.action || '')

    if (action === 'save_tax_profile') {
      const tp = body?.taxProfile || {}
      const sanitized = {
        companyName: String(tp.companyName || '').trim(),
        taxId: String(tp.taxId || '').trim(),
        billingEmail: String(tp.billingEmail || userEmail).trim(),
        address: String(tp.address || '').trim(),
        city: String(tp.city || '').trim(),
        country: String(tp.country || '').trim(),
        postalCode: String(tp.postalCode || '').trim(),
        updatedAt: new Date().toISOString(),
      }

      const { data: existingProfile } = await (adminClient as any)
        .from('profiles')
        .select('preferences, company_name')
        .eq('id', userId)
        .maybeSingle()

      const prevPrefs =
        existingProfile?.preferences && typeof existingProfile.preferences === 'object'
          ? existingProfile.preferences
          : {}

      await (adminClient as any)
        .from('profiles')
        .update({
          ...(sanitized.companyName ? { company_name: sanitized.companyName } : {}),
          preferences: {
            ...prevPrefs,
            billingTaxProfile: sanitized,
          },
        })
        .eq('id', userId)

      // Best-effort sync to company_profiles if present
      try {
        const { data: existingComp } = await (adminClient as any)
          .from('company_profiles')
          .select('id')
          .eq('user_id', userId)
          .maybeSingle()

        const compPayload = {
          user_id: userId,
          company_name: sanitized.companyName,
          tax_id: sanitized.taxId,
          billing_email: sanitized.billingEmail,
          address: sanitized.address,
          city: sanitized.city,
          country: sanitized.country,
          postal_code: sanitized.postalCode,
        }
        if (existingComp?.id) {
          await (adminClient as any)
            .from('company_profiles')
            .update(compPayload)
            .eq('id', existingComp.id)
        } else {
          await (adminClient as any).from('company_profiles').insert(compPayload)
        }
      } catch {}

      return NextResponse.json({ ok: true, taxProfile: sanitized })
    }

    if (action === 'settle_invoice') {
      const bookingId = String(body?.bookingId || '').trim()
      const cardLabel = String(body?.paymentMethodLabel || 'Saved Card').trim()
      if (!bookingId) {
        return NextResponse.json({ error: 'Missing bookingId' }, { status: 400 })
      }

      const { data: booking } = await (adminClient as any)
        .from('bookings')
        .select('*')
        .eq('id', bookingId)
        .maybeSingle()

      if (!booking) {
        return NextResponse.json({ error: 'Booking invoice not found' }, { status: 404 })
      }

      const details = (booking.booking_details && typeof booking.booking_details === 'object')
        ? booking.booking_details
        : {}
      const bookingEmail = String(
        details?.contact?.email || details?.passengerEmail || details?.customerEmail || ''
      )
        .trim()
        .toLowerCase()

      const isOwner =
        booking.user_id === userId ||
        booking.customer_id === userId ||
        (userEmail && bookingEmail === userEmail)

      if (!isOwner) {
        return NextResponse.json({ error: 'Not authorized to settle this invoice' }, { status: 403 })
      }

      const nativeCurrency = normalizePreferredCurrencyCode(
        booking.currency || details?.currency || 'AED'
      )
      const totalCost = Number(
        booking.total_price || details?.totalAmount || details?.pricingBreakdown?.finalGrossTotal || 0
      )
      const prevLedger = Array.isArray(details?.paymentLedger) ? [...details.paymentLedger] : []
      const alreadyPaid = prevLedger
        .filter((e: any) => ['paid', 'succeeded', 'completed', 'credited'].includes(String(e?.status || 'paid')))
        .reduce((s: number, e: any) => {
          const eCurr = normalizePreferredCurrencyCode(e?.currency || nativeCurrency)
          return s + convertCurrencyAmount(Number(e?.amount || 0), eCurr, nativeCurrency)
        }, 0)

      const remainingToSettle = +Math.max(0, totalCost - alreadyPaid).toFixed(2)
      const nowIso = new Date().toISOString()
      const ref = String(booking.booking_ref || booking.id.slice(0, 8).toUpperCase())

      if (remainingToSettle > 0) {
        prevLedger.push({
          id: `settle-${Date.now()}`,
          type: 'invoice_settlement',
          ref: `PAY-${ref}`,
          label: `Invoice Balance Settlement (#${ref})`,
          amount: remainingToSettle,
          currency: nativeCurrency,
          status: 'paid',
          timestamp: nowIso,
        })
      }

      const nextDetails = {
        ...details,
        paymentStatus: 'paid',
        payment_status: 'paid',
        paymentSummaryLabel: cardLabel,
        paymentLedger: prevLedger,
      }

      await (adminClient as any)
        .from('bookings')
        .update({
          booking_details: nextDetails,
        })
        .eq('id', booking.id)

      try {
        await (adminClient as any).from('audit_logs').insert({
          user_id: userId,
          actor: resolved.user.user_metadata?.full_name || userEmail || 'Client',
          actor_name: resolved.user.user_metadata?.full_name || userEmail || 'Client',
          platform: 'Client Portal',
          action: 'CLIENT_INVOICE_SETTLED',
          entity_type: 'booking',
          entity_id: booking.id,
          target_id: booking.id,
          detail: `Settled remaining invoice balance ${nativeCurrency} ${remainingToSettle.toFixed(2)} via ${cardLabel}`,
          metadata: {
            booking_id: booking.id,
            booking_ref: ref,
            amount_settled: remainingToSettle,
            currency: nativeCurrency,
            payment_method: cardLabel,
          },
        })
      } catch {}

      return NextResponse.json({
        ok: true,
        settledAmount: remainingToSettle,
        currency: nativeCurrency,
        settledAt: nowIso,
      })
    }

    return NextResponse.json({ error: 'Unsupported billing action' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Billing operation failed' },
      { status: 500 }
    )
  }
}
