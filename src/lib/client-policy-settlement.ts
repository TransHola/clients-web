import {
    resolveClientPoliciesFromCountryConfig,
    evaluateClientCancellationPolicy,
    evaluateClientNoShowPolicy,
    DEFAULT_UNIFIED_CLIENT_POLICIES,
    type UnifiedClientPoliciesConfig,
    type PolicyEvaluationOutcome,
} from "@/lib/client-policies"

export async function loadCountryClientPolicies(
    adminClient: any,
    countryCodeRaw?: string | null
): Promise<UnifiedClientPoliciesConfig> {
    const code = String(countryCodeRaw || "AE").trim().toUpperCase() || "AE"
    try {
        const codesToFetch = code === "GLOBAL" ? ["GLOBAL"] : [code, "GLOBAL"]
        const { data: rows } = await (adminClient as any)
            .from("country_configurations")
            .select("country_code, config")
            .in("country_code", codesToFetch)

        const exact = (rows || []).find(
            (r: any) => String(r.country_code || "").toUpperCase() === code
        )
        const globalRow = (rows || []).find(
            (r: any) => String(r.country_code || "").toUpperCase() === "GLOBAL"
        )

        const chosenConfig = exact?.config || globalRow?.config || {}
        return resolveClientPoliciesFromCountryConfig(chosenConfig)
    } catch {
        return DEFAULT_UNIFIED_CLIENT_POLICIES
    }
}

export function computeMinutesBeforeBookingStart(booking: any, now: Date = new Date()): number {
    const details = (booking?.booking_details as any) || {}
    let startIso: string | null = booking?.scheduled_at || null
    if (!startIso && booking?.start_date) {
        const t = booking?.start_time || details?.startTime || "09:00"
        startIso = `${booking.start_date}T${String(t).slice(0, 5)}:00`
    }
    if (!startIso) return 24 * 60
    const startMs = new Date(startIso).getTime()
    if (!Number.isFinite(startMs)) return 24 * 60
    return Math.round((startMs - now.getTime()) / 60000)
}

export async function countClientPriorOccurrences(params: {
    adminClient: any
    ownerId: string | null
    excludeBookingId: string
    eventType: "cancellation" | "no_show"
    windowDays: number
}): Promise<number> {
    if (!params.ownerId) return 0
    const cutoff = new Date(
        Date.now() - Math.max(1, params.windowDays || 30) * 24 * 60 * 60 * 1000
    ).toISOString()

    try {
        const statuses =
            params.eventType === "no_show" ? ["no_show"] : ["cancelled", "canceled"]
        const { count } = await (params.adminClient as any)
            .from("bookings")
            .select("id", { count: "exact", head: true })
            .or(`user_id.eq.${params.ownerId},customer_id.eq.${params.ownerId}`)
            .neq("id", params.excludeBookingId)
            .in("status", statuses)
            .gte("created_at", cutoff)

        return Number(count || 0)
    } catch {
        return 0
    }
}

export async function previewBookingPolicyOutcome(params: {
    adminClient: any
    booking: any
    eventType: "cancellation" | "no_show"
}): Promise<{
    policies: UnifiedClientPoliciesConfig
    outcome: PolicyEvaluationOutcome
    minutesBeforeStart: number
}> {
    const details = (params.booking?.booking_details as any) || {}
    const countryCode =
        params.booking?.country_code || details?.countryCode || details?.country_code || "AE"
    const policies = await loadCountryClientPolicies(params.adminClient, countryCode)
    const ownerId = params.booking?.user_id || params.booking?.customer_id || null
    const grossTripAmount = Number(
        params.booking?.total_price ?? params.booking?.price ?? details?.totalPrice ?? 0
    )
    const currency = String(params.booking?.currency || details?.currency || "AED").toUpperCase()
    const now = new Date()
    const minutesBeforeStart = computeMinutesBeforeBookingStart(params.booking, now)

    if (params.eventType === "no_show") {
        const maxWindow = Math.max(
            90,
            ...(policies.noShowPolicy.tiers || []).map((t) => Number(t.windowDays || 90))
        )
        const priorNoShows = await countClientPriorOccurrences({
            adminClient: params.adminClient,
            ownerId,
            excludeBookingId: params.booking.id,
            eventType: "no_show",
            windowDays: maxWindow,
        })
        const outcome = evaluateClientNoShowPolicy({
            policy: policies.noShowPolicy,
            priorNoShowsInWindow: priorNoShows,
            grossTripAmount,
            currency,
            now,
        })
        return { policies, outcome, minutesBeforeStart }
    }

    const maxWindow = Math.max(
        policies.cancellationPolicy.defaultFrequencyWindowDays || 30,
        ...(policies.cancellationPolicy.tiers || []).map((t) => Number(t.windowDays || 30))
    )
    const priorCancels = await countClientPriorOccurrences({
        adminClient: params.adminClient,
        ownerId,
        excludeBookingId: params.booking.id,
        eventType: "cancellation",
        windowDays: maxWindow,
    })

    const outcome = evaluateClientCancellationPolicy({
        policy: policies.cancellationPolicy,
        minutesBeforeStart,
        priorCancellationsInWindow: priorCancels,
        grossTripAmount,
        currency,
        now,
    })

    return { policies, outcome, minutesBeforeStart }
}

export async function applyClientCreditAndGovernanceLedger(params: {
    adminClient: any
    ownerId: string | null
    booking: any
    outcome: PolicyEvaluationOutcome
}): Promise<{ creditVoucherId: string | null }> {
    if (!params.ownerId) return { creditVoucherId: null }
    let creditVoucherId: string | null = null
    const nowIso = new Date().toISOString()

    try {
        const { data: prof } = await (params.adminClient as any)
            .from("profiles")
            .select("id, preferences")
            .eq("id", params.ownerId)
            .maybeSingle()

        if (!prof) return { creditVoucherId: null }
        const prefs = (prof.preferences as any) || {}
        const existingCredits = Array.isArray(prefs.walletCredits) ? prefs.walletCredits : []
        const existingLedger = Array.isArray(prefs.policyGovernanceLedger)
            ? prefs.policyGovernanceLedger
            : []

        let nextCredits = [...existingCredits]
        if (params.outcome.creditOnly && params.outcome.creditIssued > 0) {
            creditVoucherId = `CRD-${Date.now().toString(36).toUpperCase()}`
            nextCredits = [
                {
                    id: creditVoucherId,
                    amount: params.outcome.creditIssued,
                    remainingAmount: params.outcome.creditIssued,
                    currency: String(params.booking?.currency || "AED").toUpperCase(),
                    sourceBookingId: params.booking.id,
                    sourceBookingRef: params.booking.booking_ref,
                    policyType: params.outcome.policyType,
                    tierName: params.outcome.matchedTierName,
                    issuedAt: nowIso,
                    expiresAt: params.outcome.creditExpiresAt,
                    expirationLabel: params.outcome.creditExpirationLabel,
                    status: "active",
                },
                ...existingCredits,
            ]
        }

        let nextAccountStatus = prefs.policyAccountStatus || "active"
        let suspendedUntil = prefs.policySuspendedUntil || null
        if (params.outcome.governanceActions.includes("permanent_ban")) {
            nextAccountStatus = "permanently_banned"
        } else if (params.outcome.governanceActions.includes("temporary_suspension")) {
            nextAccountStatus = "temporarily_suspended"
            const exp = new Date()
            exp.setDate(exp.getDate() + Math.max(1, params.outcome.suspensionDays || 7))
            suspendedUntil = exp.toISOString()
        }

        const nextLedger = [
            {
                id: `pol-${Date.now()}`,
                bookingId: params.booking.id,
                bookingRef: params.booking.booking_ref,
                policyType: params.outcome.policyType,
                tierName: params.outcome.matchedTierName,
                occurrenceNumber: params.outcome.occurrenceNumber,
                feeCharged: params.outcome.feeCharged,
                refundIssued: params.outcome.refundIssued,
                creditIssued: params.outcome.creditIssued,
                creditExpiresAt: params.outcome.creditExpiresAt,
                governanceActions: params.outcome.governanceActions,
                recordedAt: nowIso,
            },
            ...existingLedger,
        ].slice(0, 100)

        await (params.adminClient as any)
            .from("profiles")
            .update({
                preferences: {
                    ...prefs,
                    walletCredits: nextCredits,
                    policyGovernanceLedger: nextLedger,
                    policyAccountStatus: nextAccountStatus,
                    policySuspendedUntil: suspendedUntil,
                },
            })
            .eq("id", params.ownerId)
    } catch {
        // Non-blocking profile ledger sync
    }

    return { creditVoucherId }
}
