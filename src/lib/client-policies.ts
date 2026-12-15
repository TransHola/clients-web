/**
 * Unified Client Policies Schema, Smart AI Dynamic Tier-Naming Agent,
 * Legacy Auto-Migrator & Deterministic Runtime Evaluator.
 *
 * Powers:
 * 1. SuperAdmin Per-Country Client Governance (`Clients › Policies`)
 * 2. SuperAdmin Global Client Defaults (`scope=cl-defaults › Policies`)
 * 3. Live Runtime Enforcement across Client Cancellation, No-Show Settlement,
 *    Expiring Platform Credit Wallet, and Operator-Reported Violations.
 */

export type ClientGovernanceActionType =
    | "warning"
    | "temporary_suspension"
    | "permanent_ban"

export type PolicyDurationUnit = "minutes" | "hours" | "days"
export type CreditExpiryUnit = "days" | "months"
export type FeeCalculationType = "flat" | "percentage"

export interface PolicyPayoutSplit {
    enabled: boolean
    operatorShareType: FeeCalculationType
    operatorShareAmount: number
    platformShareType: FeeCalculationType
    platformShareAmount: number
}

// ─── 1. CANCELLATION POLICY ───────────────────────────────────────────────────

export interface ClientCancellationTier {
    id: string
    enabled: boolean
    /** Dynamically synthesized by Smart AI Naming Agent from live tier config */
    name: string
    /** Minimum notice threshold before scheduled trip start (0 = last-minute window below smallest upper tier) */
    thresholdValue: number
    thresholdUnit: PolicyDurationUnit

    /** Frequency rule (Turn On / Off per tier) */
    frequencyEnabled: boolean
    minOccurrences: number
    /** null = unlimited (e.g., 3+ cancellations within windowDays) */
    maxOccurrences: number | null
    windowDays: number

    /** Cancellation Fee / Deduction (Turn On / Off per tier) */
    feeEnabled: boolean
    feeType: FeeCalculationType
    feeAmount: number
    payoutSplit: PolicyPayoutSplit

    /** Explicit Refund & Platform Credit Controls */
    refundAllowed: boolean // Refund: Yes / No
    refundPercentage: number // % of net balance refunded to original payment method when refundAllowed=true
    creditOnly: boolean // Credit Only: Yes / No
    creditPercentage: number // % of net balance issued as Platform Credit when creditOnly=true
    creditExpirationEnabled: boolean // Turn On / Off credit expiration
    creditExpirationValue: number
    creditExpirationUnit: CreditExpiryUnit

    /** Governance / Account Actions (Turn On / Off per tier) */
    actionsEnabled: boolean
    actions: ClientGovernanceActionType[]
    escalationEnabled: boolean
    warningsBeforeEscalation: number
    escalationAction: "temporary_suspension" | "permanent_ban"
    suspensionDays: number
}

export interface ClientCancellationPolicyConfig {
    enabled: boolean
    cutoffEnabled: boolean
    cutoffMinutesBeforeStart: number
    defaultFrequencyWindowDays: number
    tiers: ClientCancellationTier[]
}

// ─── 2. NO-SHOW POLICY ────────────────────────────────────────────────────────

export interface ClientNoShowTier {
    id: string
    enabled: boolean
    /** Dynamically synthesized by Smart AI Naming Agent from live tier config */
    name: string

    /** Frequency tier matching (e.g., 1st No-Show, 2nd No-Show, 3+ No-Shows within windowDays) */
    frequencyEnabled: boolean
    minOccurrences: number
    maxOccurrences: number | null
    windowDays: number

    /** Financial Fee / Deduction */
    feeEnabled: boolean
    feeType: FeeCalculationType
    feeAmount: number
    payoutSplit: PolicyPayoutSplit

    /** Explicit Refund & Platform Credit Controls */
    refundAllowed: boolean // Refund: Yes / No
    refundPercentage: number
    creditOnly: boolean // Credit Only: Yes / No
    creditPercentage: number
    creditExpirationEnabled: boolean
    creditExpirationValue: number
    creditExpirationUnit: CreditExpiryUnit

    /** Governance / Account Actions (Turn On / Off per tier) */
    actionsEnabled: boolean
    actions: ClientGovernanceActionType[]
    escalationEnabled: boolean
    warningsBeforeEscalation: number
    escalationAction: "temporary_suspension" | "permanent_ban"
    suspensionDays: number
}

export interface ClientNoShowPolicyConfig {
    enabled: boolean
    graceWaitMinutes: number
    requireGpsVerification: boolean
    detectionEvents: string[]
    tiers: ClientNoShowTier[]
}

// ─── 3. OPERATOR-REPORTED VIOLATIONS POLICY ───────────────────────────────────

export interface OperatorViolationTier {
    id: string
    enabled: boolean
    /** Dynamically synthesized by Smart AI Naming Agent from live tier config */
    name: string

    /** Frequency / Repeat Offense Tier Matching */
    frequencyEnabled: boolean
    minOccurrences: number
    maxOccurrences: number | null
    windowDays: number

    /** Penalty Fee & Operator/Platform Split */
    feeEnabled: boolean
    feeType: FeeCalculationType
    feeAmount: number
    payoutSplit: PolicyPayoutSplit

    /** Void any pending trip refund or booking credit on confirmed violation */
    forfeitTripRefundOrCredit: boolean

    /** Governance / Account Actions (Turn On / Off per tier) */
    actionsEnabled: boolean
    actions: ClientGovernanceActionType[]
    suspensionDays: number
}

export interface OperatorViolationCategoryConfig {
    id: string
    enabled: boolean
    name: string
    description: string
    requireEvidence: boolean
    resolutionMode: "manual_review" | "auto_resolve"
    tiers: OperatorViolationTier[]
}

export interface OperatorReportedViolationsPolicyConfig {
    enabled: boolean
    reportingWindowHours: number
    requireEvidenceByDefault: boolean
    appealsEnabled: boolean
    appealWindowDays: number
    holdChargeDuringReview: boolean
    categories: OperatorViolationCategoryConfig[]
}

// ─── 4. PUNCTUALITY & TARDINESS POLICY ────────────────────────────────────────

export interface ClientPunctualityTier {
    id: string
    enabled: boolean
    /** Dynamically synthesized by Smart AI Naming Agent from live tier config */
    name: string
    minutesLate: number
    frequencyEnabled: boolean
    minOccurrences: number
    windowDays: number
    feeEnabled: boolean
    feeType: FeeCalculationType
    feeAmount: number
    payoutSplit: PolicyPayoutSplit
    scoreImpact: number
    actionsEnabled: boolean
    actions: ClientGovernanceActionType[]
    suspensionDays: number
}

export interface ClientPunctualityPolicyConfig {
    enabled: boolean
    gracePeriodMinutes: number
    tiers: ClientPunctualityTier[]
}

// ─── ROOT UNIFIED CLIENT POLICIES CONFIG ──────────────────────────────────────

export interface UnifiedClientPoliciesConfig {
    version: 2
    cancellationPolicy: ClientCancellationPolicyConfig
    noShowPolicy: ClientNoShowPolicyConfig
    punctualityPolicy: ClientPunctualityPolicyConfig
    operatorReportedViolationsPolicy: OperatorReportedViolationsPolicyConfig
}

// ─── DURATION & SMART AI TIER-NAMING AGENT ────────────────────────────────────

export function durationToMinutes(value: number, unit: PolicyDurationUnit = "hours"): number {
    const v = Math.max(0, Number(value) || 0)
    if (unit === "days") return v * 24 * 60
    if (unit === "hours") return v * 60
    return v
}

export function formatCompactMinutes(mins: number): string {
    const m = Math.max(0, Math.round(Number(mins) || 0))
    if (m === 0) return "0m"
    if (m % (24 * 60) === 0) return `${m / (24 * 60)}d`
    if (m % 60 === 0) return `${m / 60}h`
    return `${m}m`
}

export function formatCompactDuration(value: number, unit: PolicyDurationUnit = "hours"): string {
    const v = Math.max(0, Number(value) || 0)
    if (unit === "days") return `${v}d`
    if (unit === "hours") return `${v}h`
    return `${v}m`
}

function ordinal(n: number): string {
    const v = Math.abs(Math.round(n))
    const mod100 = v % 100
    if (mod100 >= 11 && mod100 <= 13) return `${v}th`
    switch (v % 10) {
        case 1:
            return `${v}st`
        case 2:
            return `${v}nd`
        case 3:
            return `${v}rd`
        default:
            return `${v}th`
    }
}

function summarizeFrequencyCompact(
    enabled: boolean,
    minOccurrences: number,
    maxOccurrences: number | null,
    windowDays: number,
    noun?: string
): string | null {
    if (!enabled) return noun ? `All ${noun}` : null
    const min = Math.max(1, Number(minOccurrences) || 1)
    const win = Math.max(1, Number(windowDays) || 30)
    const max =
        maxOccurrences !== null && maxOccurrences !== undefined && Number(maxOccurrences) >= min
            ? Number(maxOccurrences)
            : null

    if (max !== null) {
        if (min === max) {
            return noun ? `${ordinal(min)} ${noun} in ${win}d` : `${ordinal(min)} in ${win}d`
        }
        return noun
            ? `${ordinal(min)}–${ordinal(max)} ${noun} in ${win}d`
            : `${ordinal(min)}–${ordinal(max)} in ${win}d`
    }
    return noun ? `Repeat ${noun} (${min}+ in ${win}d)` : `Repeat ${min}+ in ${win}d`
}

function summarizeSettlementAndFeeCompact(params: {
    feeEnabled: boolean
    feeType: FeeCalculationType
    feeAmount: number
    refundAllowed: boolean
    refundPercentage: number
    creditOnly: boolean
    creditPercentage: number
    creditExpirationEnabled: boolean
    creditExpirationValue: number
    creditExpirationUnit: CreditExpiryUnit
    currencySymbol: string
}): string {
    const sym = params.currencySymbol || "$"
    const hasFee = Boolean(params.feeEnabled && Number(params.feeAmount) > 0)
    const feeAmt = Number(params.feeAmount || 0)
    const is100PctFee = hasFee && params.feeType === "percentage" && feeAmt >= 100

    if (is100PctFee && !params.refundAllowed && !params.creditOnly) {
        return "Non-Refundable (100% Fee)"
    }

    const feeLabel = hasFee
        ? `${params.feeType === "percentage" ? `${feeAmt}%` : `${sym}${feeAmt}`} Fee`
        : null

    let settlementLabel = "Non-Refundable"
    if (params.creditOnly) {
        const pct = Number(params.creditPercentage ?? 100)
        const expLabel = params.creditExpirationEnabled
            ? `${params.creditExpirationValue}${params.creditExpirationUnit === "months" ? "mo" : "d"} Exp`
            : "No Exp"
        settlementLabel = `${pct < 100 ? `${pct}% ` : ""}Credit Only (${expLabel})`
    } else if (params.refundAllowed) {
        const pct = Number(params.refundPercentage ?? 100)
        settlementLabel = !hasFee && pct >= 100 ? "Full Refund" : `${pct}% Refund`
    }

    return feeLabel ? `${feeLabel} → ${settlementLabel}` : settlementLabel
}

function summarizeGovernanceActionsCompact(
    actionsEnabled: boolean | undefined,
    actions: ClientGovernanceActionType[] | undefined,
    suspensionDays?: number
): string | null {
    const active = actionsEnabled !== false && Array.isArray(actions) && actions.length > 0
    if (!active) return null
    if (actions!.includes("permanent_ban")) return "+ Permanent Ban"
    if (actions!.includes("temporary_suspension")) {
        return `+ ${Math.max(1, Number(suspensionDays) || 7)}d Suspension`
    }
    if (actions!.includes("warning")) return "+ Warning"
    return null
}

/**
 * Computes the exact human-readable time window for a Cancellation Tier relative to sibling tiers.
 */
export function describeCancellationTierWindow(
    tier: Pick<ClientCancellationTier, "thresholdValue" | "thresholdUnit" | "enabled">,
    allTiers: Pick<ClientCancellationTier, "thresholdValue" | "thresholdUnit" | "enabled">[]
): string {
    const pool = allTiers.filter((t) => t.enabled !== false)
    const effectivePool = pool.length > 0 ? pool : allTiers
    const distinctDesc = Array.from(
        new Set(effectivePool.map((t) => durationToMinutes(t.thresholdValue, t.thresholdUnit)))
    ).sort((a, b) => b - a)

    const myMins = durationToMinutes(tier.thresholdValue, tier.thresholdUnit)
    const idx = distinctDesc.indexOf(myMins)

    if (distinctDesc.length <= 1) {
        return myMins > 0 ? `≥ ${formatCompactDuration(tier.thresholdValue, tier.thresholdUnit)} Notice` : "All Cancellations"
    }

    if (idx <= 0) {
        return `≥ ${formatCompactDuration(tier.thresholdValue, tier.thresholdUnit)} Notice`
    }

    const upperMins = distinctDesc[idx - 1]
    const isSmallestBucket = idx === distinctDesc.length - 1

    if (myMins === 0) {
        return `< ${formatCompactMinutes(upperMins)} Last-Minute`
    }

    if (isSmallestBucket) {
        return `< ${formatCompactMinutes(upperMins)} Notice`
    }

    return `${formatCompactDuration(tier.thresholdValue, tier.thresholdUnit)}–${formatCompactMinutes(upperMins)} Notice`
}

/**
 * Smart AI Policy Naming Agent — Cancellation Tier
 * Deterministically synthesizes an always-accurate, conflict-free tier name from live config.
 */
export function synthesizeCancellationTierName(
    tier: ClientCancellationTier,
    allTiers: ClientCancellationTier[],
    currencySymbol = "$"
): string {
    const windowPart = describeCancellationTierWindow(tier, allTiers)
    const freqPart = summarizeFrequencyCompact(
        tier.frequencyEnabled,
        tier.minOccurrences,
        tier.maxOccurrences,
        tier.windowDays
    )
    const settlementPart = summarizeSettlementAndFeeCompact({
        feeEnabled: tier.feeEnabled,
        feeType: tier.feeType,
        feeAmount: tier.feeAmount,
        refundAllowed: tier.refundAllowed,
        refundPercentage: tier.refundPercentage,
        creditOnly: tier.creditOnly,
        creditPercentage: tier.creditPercentage,
        creditExpirationEnabled: tier.creditExpirationEnabled,
        creditExpirationValue: tier.creditExpirationValue,
        creditExpirationUnit: tier.creditExpirationUnit,
        currencySymbol,
    })
    const govPart = summarizeGovernanceActionsCompact(
        tier.actionsEnabled,
        tier.actions,
        tier.suspensionDays
    )

    const left = freqPart ? `${windowPart} (${freqPart})` : windowPart
    return [left, "—", settlementPart, govPart].filter(Boolean).join(" ")
}

/**
 * Smart AI Policy Naming Agent — No-Show Tier
 */
export function synthesizeNoShowTierName(
    tier: ClientNoShowTier,
    currencySymbol = "$"
): string {
    const freqPart =
        summarizeFrequencyCompact(
            tier.frequencyEnabled,
            tier.minOccurrences,
            tier.maxOccurrences,
            tier.windowDays,
            "No-Show"
        ) || "All No-Shows"
    const settlementPart = summarizeSettlementAndFeeCompact({
        feeEnabled: tier.feeEnabled,
        feeType: tier.feeType,
        feeAmount: tier.feeAmount,
        refundAllowed: tier.refundAllowed,
        refundPercentage: tier.refundPercentage,
        creditOnly: tier.creditOnly,
        creditPercentage: tier.creditPercentage,
        creditExpirationEnabled: tier.creditExpirationEnabled,
        creditExpirationValue: tier.creditExpirationValue,
        creditExpirationUnit: tier.creditExpirationUnit,
        currencySymbol,
    })
    const govPart = summarizeGovernanceActionsCompact(
        tier.actionsEnabled,
        tier.actions,
        tier.suspensionDays
    )
    return [freqPart, "—", settlementPart, govPart].filter(Boolean).join(" ")
}

/**
 * Smart AI Policy Naming Agent — Operator-Reported Violation Escalation Tier
 */
export function synthesizeViolationTierName(
    tier: OperatorViolationTier,
    currencySymbol = "$"
): string {
    const sym = currencySymbol || "$"
    const freqPart =
        summarizeFrequencyCompact(
            tier.frequencyEnabled,
            tier.minOccurrences,
            tier.maxOccurrences,
            tier.windowDays,
            "Offense"
        ) || "Any Confirmed Offense"

    const feePart =
        tier.feeEnabled && Number(tier.feeAmount) > 0
            ? `${tier.feeType === "percentage" ? `${tier.feeAmount}%` : `${sym}${tier.feeAmount}`} Penalty`
            : "No Financial Fee"

    const forfeitPart = tier.forfeitTripRefundOrCredit ? "• Voids Refund/Credit" : null
    const govPart = summarizeGovernanceActionsCompact(
        tier.actionsEnabled,
        tier.actions,
        tier.suspensionDays
    )

    return [freqPart, "—", feePart, forfeitPart, govPart].filter(Boolean).join(" ")
}

/**
 * Smart AI Policy Naming Agent — Punctuality & Tardiness Tier
 */
export function synthesizePunctualityTierName(
    tier: ClientPunctualityTier,
    currencySymbol = "$"
): string {
    const sym = currencySymbol || "$"
    const minsPart = `> ${Math.max(1, Number(tier.minutesLate) || 15)}m Late`
    const freqPart = tier.frequencyEnabled
        ? `(${Math.max(1, Number(tier.minOccurrences) || 1)}+ in ${Math.max(1, Number(tier.windowDays) || 30)}d)`
        : null
    const feePart =
        tier.feeEnabled && Number(tier.feeAmount) > 0
            ? `${tier.feeType === "percentage" ? `${tier.feeAmount}%` : `${sym}${tier.feeAmount}`} Hold Fee`
            : "Grace Warning"
    const scorePart = Number(tier.scoreImpact) > 0 ? `• -${tier.scoreImpact} Score` : null
    const govPart = summarizeGovernanceActionsCompact(
        tier.actionsEnabled,
        tier.actions,
        tier.suspensionDays
    )

    return [minsPart, freqPart, "—", feePart, scorePart, govPart].filter(Boolean).join(" ")
}

/**
 * Normalizes and synchronizes every tier's `name` across all 4 client policies
 * so saved JSON, audit logs, and live client previews never hold stale titles.
 */
export function synchronizeAllPolicyTierNames(
    policies: UnifiedClientPoliciesConfig,
    currencySymbol = "$"
): UnifiedClientPoliciesConfig {
    const cancelTiers = (policies.cancellationPolicy.tiers || []).map((t) => ({
        ...t,
        actionsEnabled: t.actionsEnabled ?? (Array.isArray(t.actions) && t.actions.length > 0),
        actions:
            (t.actionsEnabled ?? (Array.isArray(t.actions) && t.actions.length > 0))
                ? t.actions || []
                : [],
    }))
    const namedCancelTiers = cancelTiers.map((t) => ({
        ...t,
        name: synthesizeCancellationTierName(t, cancelTiers, currencySymbol),
    }))

    const namedNoShowTiers = (policies.noShowPolicy.tiers || []).map((t) => {
        const actionsEnabled = t.actionsEnabled ?? (Array.isArray(t.actions) && t.actions.length > 0)
        const normalized: ClientNoShowTier = {
            ...t,
            actionsEnabled,
            actions: actionsEnabled ? t.actions || [] : [],
        }
        return {
            ...normalized,
            name: synthesizeNoShowTierName(normalized, currencySymbol),
        }
    })

    const namedPunctTiers = (policies.punctualityPolicy.tiers || []).map((t) => {
        const actionsEnabled = t.actionsEnabled ?? (Array.isArray(t.actions) && t.actions.length > 0)
        const normalized: ClientPunctualityTier = {
            ...t,
            actionsEnabled,
            actions: actionsEnabled ? t.actions || [] : [],
        }
        return {
            ...normalized,
            name: synthesizePunctualityTierName(normalized, currencySymbol),
        }
    })

    const namedViolationCats = (policies.operatorReportedViolationsPolicy.categories || []).map(
        (cat) => ({
            ...cat,
            tiers: (cat.tiers || []).map((t) => {
                const actionsEnabled =
                    t.actionsEnabled ?? (Array.isArray(t.actions) && t.actions.length > 0)
                const normalized: OperatorViolationTier = {
                    ...t,
                    actionsEnabled,
                    actions: actionsEnabled ? t.actions || [] : [],
                }
                return {
                    ...normalized,
                    name: synthesizeViolationTierName(normalized, currencySymbol),
                }
            }),
        })
    )

    return {
        ...policies,
        cancellationPolicy: {
            ...policies.cancellationPolicy,
            tiers: namedCancelTiers,
        },
        noShowPolicy: {
            ...policies.noShowPolicy,
            tiers: namedNoShowTiers,
        },
        punctualityPolicy: {
            ...policies.punctualityPolicy,
            tiers: namedPunctTiers,
        },
        operatorReportedViolationsPolicy: {
            ...policies.operatorReportedViolationsPolicy,
            categories: namedViolationCats,
        },
    }
}

// ─── ENTERPRISE DEFAULTS ──────────────────────────────────────────────────────

const RAW_DEFAULT_POLICIES: UnifiedClientPoliciesConfig = {
    version: 2,
    cancellationPolicy: {
        enabled: true,
        cutoffEnabled: false,
        cutoffMinutesBeforeStart: 15,
        defaultFrequencyWindowDays: 30,
        tiers: [
            {
                id: "cancel-tier-1",
                enabled: true,
                name: "",
                thresholdValue: 24,
                thresholdUnit: "hours",
                frequencyEnabled: true,
                minOccurrences: 1,
                maxOccurrences: 2,
                windowDays: 30,
                feeEnabled: false,
                feeType: "flat",
                feeAmount: 0,
                payoutSplit: {
                    enabled: false,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                refundAllowed: true,
                refundPercentage: 100,
                creditOnly: false,
                creditPercentage: 100,
                creditExpirationEnabled: true,
                creditExpirationValue: 90,
                creditExpirationUnit: "days",
                actionsEnabled: false,
                actions: [],
                escalationEnabled: false,
                warningsBeforeEscalation: 3,
                escalationAction: "temporary_suspension",
                suspensionDays: 7,
            },
            {
                id: "cancel-tier-1-freq",
                enabled: true,
                name: "",
                thresholdValue: 24,
                thresholdUnit: "hours",
                frequencyEnabled: true,
                minOccurrences: 3,
                maxOccurrences: null,
                windowDays: 30,
                feeEnabled: false,
                feeType: "flat",
                feeAmount: 0,
                payoutSplit: {
                    enabled: false,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                refundAllowed: false,
                refundPercentage: 0,
                creditOnly: true,
                creditPercentage: 100,
                creditExpirationEnabled: true,
                creditExpirationValue: 90,
                creditExpirationUnit: "days",
                actionsEnabled: true,
                actions: ["warning"],
                escalationEnabled: true,
                warningsBeforeEscalation: 3,
                escalationAction: "temporary_suspension",
                suspensionDays: 7,
            },
            {
                id: "cancel-tier-2",
                enabled: true,
                name: "",
                thresholdValue: 2,
                thresholdUnit: "hours",
                frequencyEnabled: false,
                minOccurrences: 1,
                maxOccurrences: null,
                windowDays: 30,
                feeEnabled: true,
                feeType: "flat",
                feeAmount: 50,
                payoutSplit: {
                    enabled: true,
                    operatorShareType: "flat",
                    operatorShareAmount: 40,
                    platformShareType: "flat",
                    platformShareAmount: 10,
                },
                refundAllowed: false,
                refundPercentage: 0,
                creditOnly: true,
                creditPercentage: 100,
                creditExpirationEnabled: true,
                creditExpirationValue: 90,
                creditExpirationUnit: "days",
                actionsEnabled: false,
                actions: [],
                escalationEnabled: false,
                warningsBeforeEscalation: 3,
                escalationAction: "temporary_suspension",
                suspensionDays: 7,
            },
            {
                id: "cancel-tier-3",
                enabled: true,
                name: "",
                thresholdValue: 0,
                thresholdUnit: "hours",
                frequencyEnabled: false,
                minOccurrences: 1,
                maxOccurrences: null,
                windowDays: 30,
                feeEnabled: true,
                feeType: "percentage",
                feeAmount: 100,
                payoutSplit: {
                    enabled: true,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                refundAllowed: false,
                refundPercentage: 0,
                creditOnly: false,
                creditPercentage: 0,
                creditExpirationEnabled: true,
                creditExpirationValue: 60,
                creditExpirationUnit: "days",
                actionsEnabled: true,
                actions: ["warning"],
                escalationEnabled: true,
                warningsBeforeEscalation: 2,
                escalationAction: "temporary_suspension",
                suspensionDays: 7,
            },
        ],
    },
    noShowPolicy: {
        enabled: true,
        graceWaitMinutes: 15,
        requireGpsVerification: true,
        detectionEvents: [
            "Passenger Unreachable",
            "No Curbside Check-In",
            "Wait Window Elapsed",
            "Chauffeur Verified On-Site GPS",
        ],
        tiers: [
            {
                id: "noshow-tier-1",
                enabled: true,
                name: "",
                frequencyEnabled: true,
                minOccurrences: 1,
                maxOccurrences: 1,
                windowDays: 90,
                feeEnabled: true,
                feeType: "percentage",
                feeAmount: 50,
                payoutSplit: {
                    enabled: true,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                refundAllowed: false,
                refundPercentage: 0,
                creditOnly: true,
                creditPercentage: 100,
                creditExpirationEnabled: true,
                creditExpirationValue: 60,
                creditExpirationUnit: "days",
                actionsEnabled: true,
                actions: ["warning"],
                escalationEnabled: false,
                warningsBeforeEscalation: 2,
                escalationAction: "temporary_suspension",
                suspensionDays: 7,
            },
            {
                id: "noshow-tier-2",
                enabled: true,
                name: "",
                frequencyEnabled: true,
                minOccurrences: 2,
                maxOccurrences: 2,
                windowDays: 90,
                feeEnabled: true,
                feeType: "percentage",
                feeAmount: 100,
                payoutSplit: {
                    enabled: true,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                refundAllowed: false,
                refundPercentage: 0,
                creditOnly: false,
                creditPercentage: 0,
                creditExpirationEnabled: true,
                creditExpirationValue: 30,
                creditExpirationUnit: "days",
                actionsEnabled: true,
                actions: ["temporary_suspension"],
                escalationEnabled: false,
                warningsBeforeEscalation: 2,
                escalationAction: "temporary_suspension",
                suspensionDays: 7,
            },
            {
                id: "noshow-tier-3",
                enabled: true,
                name: "",
                frequencyEnabled: true,
                minOccurrences: 3,
                maxOccurrences: null,
                windowDays: 90,
                feeEnabled: true,
                feeType: "percentage",
                feeAmount: 100,
                payoutSplit: {
                    enabled: true,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                refundAllowed: false,
                refundPercentage: 0,
                creditOnly: false,
                creditPercentage: 0,
                creditExpirationEnabled: false,
                creditExpirationValue: 30,
                creditExpirationUnit: "days",
                actionsEnabled: true,
                actions: ["temporary_suspension"],
                escalationEnabled: false,
                warningsBeforeEscalation: 3,
                escalationAction: "permanent_ban",
                suspensionDays: 30,
            },
        ],
    },
    punctualityPolicy: {
        enabled: true,
        gracePeriodMinutes: 10,
        tiers: [
            {
                id: "punct-tier-1",
                enabled: true,
                name: "",
                minutesLate: 15,
                frequencyEnabled: false,
                minOccurrences: 1,
                windowDays: 30,
                feeEnabled: false,
                feeType: "flat",
                feeAmount: 0,
                payoutSplit: {
                    enabled: false,
                    operatorShareType: "percentage",
                    operatorShareAmount: 80,
                    platformShareType: "percentage",
                    platformShareAmount: 20,
                },
                scoreImpact: 1,
                actionsEnabled: false,
                actions: [],
                suspensionDays: 7,
            },
            {
                id: "punct-tier-2",
                enabled: true,
                name: "",
                minutesLate: 30,
                frequencyEnabled: false,
                minOccurrences: 1,
                windowDays: 30,
                feeEnabled: true,
                feeType: "flat",
                feeAmount: 25,
                payoutSplit: {
                    enabled: true,
                    operatorShareType: "flat",
                    operatorShareAmount: 20,
                    platformShareType: "flat",
                    platformShareAmount: 5,
                },
                scoreImpact: 3,
                actionsEnabled: true,
                actions: ["warning"],
                suspensionDays: 7,
            },
        ],
    },
    operatorReportedViolationsPolicy: {
        enabled: true,
        reportingWindowHours: 24,
        requireEvidenceByDefault: true,
        appealsEnabled: true,
        appealWindowDays: 7,
        holdChargeDuringReview: true,
        categories: [
            {
                id: "orv-cat-damage",
                enabled: true,
                name: "Vehicle Damage",
                description: "Interior or exterior physical vehicle damage caused by passengers during service.",
                requireEvidence: true,
                resolutionMode: "manual_review",
                tiers: [
                    {
                        id: "orv-damage-t1",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 1,
                        maxOccurrences: 1,
                        windowDays: 180,
                        feeEnabled: true,
                        feeType: "flat",
                        feeAmount: 150,
                        payoutSplit: {
                            enabled: true,
                            operatorShareType: "flat",
                            operatorShareAmount: 150,
                            platformShareType: "flat",
                            platformShareAmount: 0,
                        },
                        forfeitTripRefundOrCredit: true,
                        actionsEnabled: true,
                        actions: ["warning"],
                        suspensionDays: 7,
                    },
                    {
                        id: "orv-damage-t2",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 2,
                        maxOccurrences: null,
                        windowDays: 180,
                        feeEnabled: true,
                        feeType: "flat",
                        feeAmount: 350,
                        payoutSplit: {
                            enabled: true,
                            operatorShareType: "flat",
                            operatorShareAmount: 325,
                            platformShareType: "flat",
                            platformShareAmount: 25,
                        },
                        forfeitTripRefundOrCredit: true,
                        actionsEnabled: true,
                        actions: ["temporary_suspension"],
                        suspensionDays: 14,
                    },
                ],
            },
            {
                id: "orv-cat-smoking",
                enabled: true,
                name: "Smoking / Vaping in Vehicle",
                description: "Unauthorized smoking or vaping inside a non-smoking charter or chauffeur cabin.",
                requireEvidence: true,
                resolutionMode: "auto_resolve",
                tiers: [
                    {
                        id: "orv-smoke-t1",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 1,
                        maxOccurrences: 1,
                        windowDays: 180,
                        feeEnabled: true,
                        feeType: "flat",
                        feeAmount: 200,
                        payoutSplit: {
                            enabled: true,
                            operatorShareType: "flat",
                            operatorShareAmount: 180,
                            platformShareType: "flat",
                            platformShareAmount: 20,
                        },
                        forfeitTripRefundOrCredit: false,
                        actionsEnabled: true,
                        actions: ["warning"],
                        suspensionDays: 7,
                    },
                    {
                        id: "orv-smoke-t2",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 2,
                        maxOccurrences: null,
                        windowDays: 180,
                        feeEnabled: true,
                        feeType: "flat",
                        feeAmount: 300,
                        payoutSplit: {
                            enabled: true,
                            operatorShareType: "flat",
                            operatorShareAmount: 270,
                            platformShareType: "flat",
                            platformShareAmount: 30,
                        },
                        forfeitTripRefundOrCredit: true,
                        actionsEnabled: true,
                        actions: ["temporary_suspension"],
                        suspensionDays: 14,
                    },
                ],
            },
            {
                id: "orv-cat-cleaning",
                enabled: true,
                name: "Excessive Cleaning / Severe Mess",
                description: "Spills, trashing, or biohazard contamination requiring commercial deep-cleaning.",
                requireEvidence: true,
                resolutionMode: "manual_review",
                tiers: [
                    {
                        id: "orv-clean-t1",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 1,
                        maxOccurrences: 1,
                        windowDays: 180,
                        feeEnabled: true,
                        feeType: "flat",
                        feeAmount: 100,
                        payoutSplit: {
                            enabled: true,
                            operatorShareType: "flat",
                            operatorShareAmount: 85,
                            platformShareType: "flat",
                            platformShareAmount: 15,
                        },
                        forfeitTripRefundOrCredit: false,
                        actionsEnabled: false,
                        actions: [],
                        suspensionDays: 7,
                    },
                    {
                        id: "orv-clean-t2",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 2,
                        maxOccurrences: null,
                        windowDays: 180,
                        feeEnabled: true,
                        feeType: "flat",
                        feeAmount: 250,
                        payoutSplit: {
                            enabled: true,
                            operatorShareType: "flat",
                            operatorShareAmount: 220,
                            platformShareType: "flat",
                            platformShareAmount: 30,
                        },
                        forfeitTripRefundOrCredit: true,
                        actionsEnabled: true,
                        actions: ["temporary_suspension"],
                        suspensionDays: 7,
                    },
                ],
            },
            {
                id: "orv-cat-conduct",
                enabled: true,
                name: "Unruly or Unsafe Passenger Conduct",
                description: "Harassment, safety interference, or refusal to follow chauffeur safety directives.",
                requireEvidence: false,
                resolutionMode: "manual_review",
                tiers: [
                    {
                        id: "orv-conduct-t1",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 1,
                        maxOccurrences: 1,
                        windowDays: 365,
                        feeEnabled: false,
                        feeType: "flat",
                        feeAmount: 0,
                        payoutSplit: {
                            enabled: false,
                            operatorShareType: "flat",
                            operatorShareAmount: 0,
                            platformShareType: "flat",
                            platformShareAmount: 0,
                        },
                        forfeitTripRefundOrCredit: false,
                        actionsEnabled: true,
                        actions: ["warning"],
                        suspensionDays: 7,
                    },
                    {
                        id: "orv-conduct-t2",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 2,
                        maxOccurrences: 2,
                        windowDays: 365,
                        feeEnabled: false,
                        feeType: "flat",
                        feeAmount: 0,
                        payoutSplit: {
                            enabled: false,
                            operatorShareType: "flat",
                            operatorShareAmount: 0,
                            platformShareType: "flat",
                            platformShareAmount: 0,
                        },
                        forfeitTripRefundOrCredit: true,
                        actionsEnabled: true,
                        actions: ["temporary_suspension"],
                        suspensionDays: 30,
                    },
                    {
                        id: "orv-conduct-t3",
                        enabled: true,
                        name: "",
                        frequencyEnabled: true,
                        minOccurrences: 3,
                        maxOccurrences: null,
                        windowDays: 365,
                        feeEnabled: false,
                        feeType: "flat",
                        feeAmount: 0,
                        payoutSplit: {
                            enabled: false,
                            operatorShareType: "flat",
                            operatorShareAmount: 0,
                            platformShareType: "flat",
                            platformShareAmount: 0,
                        },
                        forfeitTripRefundOrCredit: true,
                        actionsEnabled: true,
                        actions: ["permanent_ban"],
                        suspensionDays: 0,
                    },
                ],
            },
        ],
    },
}

export const DEFAULT_UNIFIED_CLIENT_POLICIES: UnifiedClientPoliciesConfig =
    synchronizeAllPolicyTierNames(RAW_DEFAULT_POLICIES, "$")

export const DEFAULT_CLIENT_CANCELLATION_POLICY: ClientCancellationPolicyConfig =
    DEFAULT_UNIFIED_CLIENT_POLICIES.cancellationPolicy

export const DEFAULT_CLIENT_NO_SHOW_POLICY: ClientNoShowPolicyConfig =
    DEFAULT_UNIFIED_CLIENT_POLICIES.noShowPolicy

export const DEFAULT_OPERATOR_REPORTED_VIOLATIONS_POLICY: OperatorReportedViolationsPolicyConfig =
    DEFAULT_UNIFIED_CLIENT_POLICIES.operatorReportedViolationsPolicy

export const DEFAULT_CLIENT_PUNCTUALITY_POLICY: ClientPunctualityPolicyConfig =
    DEFAULT_UNIFIED_CLIENT_POLICIES.punctualityPolicy

// ─── HELPERS & LEGACY AUTO-MIGRATOR ───────────────────────────────────────────

export function computeCreditExpirationIso(
    enabled: boolean,
    value: number,
    unit: CreditExpiryUnit,
    fromDate: Date = new Date()
): string | null {
    if (!enabled) return null
    const amount = Math.max(1, Number(value) || 90)
    const exp = new Date(fromDate.getTime())
    if (unit === "months") {
        exp.setMonth(exp.getMonth() + amount)
    } else {
        exp.setDate(exp.getDate() + amount)
    }
    return exp.toISOString()
}

export function formatFrequencyBadgeLabel(
    frequencyEnabled: boolean,
    minOccurrences: number,
    maxOccurrences: number | null,
    windowDays: number
): string {
    if (!frequencyEnabled) return "Any Occurrence"
    const min = Math.max(1, Number(minOccurrences) || 1)
    const win = Math.max(1, Number(windowDays) || 30)
    if (maxOccurrences !== null && maxOccurrences !== undefined && Number(maxOccurrences) >= min) {
        const max = Number(maxOccurrences)
        if (min === max) return `Occurrence #${min} within ${win}d`
        return `Occurrences #${min}–${max} within ${win}d`
    }
    return `${min}+ Occurrences within ${win}d`
}

/**
 * Resolves UnifiedClientPoliciesConfig from a country_configurations.config JSON object,
 * seamlessly upgrading legacy structures and dynamically synthesizing accurate AI tier names.
 */
export function resolveClientPoliciesFromCountryConfig(rawCountryConfig: any): UnifiedClientPoliciesConfig {
    const cfg = rawCountryConfig || {}
    const sym = cfg?.currencySymbol || "$"

    const direct =
        cfg?.clientPolicies?.version === 2
            ? cfg.clientPolicies
            : cfg?.consumerGovernance?.clientPolicies?.version === 2
                ? cfg.consumerGovernance.clientPolicies
                : null

    if (direct) {
        return synchronizeAllPolicyTierNames(
            {
                version: 2,
                cancellationPolicy: {
                    ...DEFAULT_CLIENT_CANCELLATION_POLICY,
                    ...(direct.cancellationPolicy || {}),
                    tiers: Array.isArray(direct.cancellationPolicy?.tiers)
                        ? direct.cancellationPolicy.tiers
                        : DEFAULT_CLIENT_CANCELLATION_POLICY.tiers,
                },
                noShowPolicy: {
                    ...DEFAULT_CLIENT_NO_SHOW_POLICY,
                    ...(direct.noShowPolicy || {}),
                    tiers: Array.isArray(direct.noShowPolicy?.tiers)
                        ? direct.noShowPolicy.tiers
                        : DEFAULT_CLIENT_NO_SHOW_POLICY.tiers,
                },
                punctualityPolicy: {
                    ...DEFAULT_CLIENT_PUNCTUALITY_POLICY,
                    ...(direct.punctualityPolicy || {}),
                    tiers: Array.isArray(direct.punctualityPolicy?.tiers)
                        ? direct.punctualityPolicy.tiers
                        : DEFAULT_CLIENT_PUNCTUALITY_POLICY.tiers,
                },
                operatorReportedViolationsPolicy: {
                    ...DEFAULT_OPERATOR_REPORTED_VIOLATIONS_POLICY,
                    ...(direct.operatorReportedViolationsPolicy || {}),
                    categories: Array.isArray(direct.operatorReportedViolationsPolicy?.categories)
                        ? direct.operatorReportedViolationsPolicy.categories
                        : DEFAULT_OPERATOR_REPORTED_VIOLATIONS_POLICY.categories,
                },
            },
            sym
        )
    }

    const consumerCats: any[] = cfg?.consumerGovernance?.categories || cfg?.consumer_governance?.categories || []
    const legacyPolicyCat = consumerCats.find((c: any) => c?.id === "policy")
    const legacySections: any[] = legacyPolicyCat?.sections || []

    const legacyCancelSec = legacySections.find(
        (s: any) => s?.title === "Cancellation Logic" || s?.title === "Cancellation Policy"
    )
    const legacyNoShowSec = legacySections.find(
        (s: any) =>
            s?.title === "No-Show & Missed Trips" ||
            s?.title === "No-Show & Missed Jobs" ||
            s?.title === "No-Show Policy"
    )
    const legacyPunctSec = legacySections.find((s: any) => s?.title === "Punctuality & Tardiness")
    const legacyViolSec = legacySections.find((s: any) => s?.title === "Operator-Reported Violations")

    let migratedCancellation = { ...DEFAULT_CLIENT_CANCELLATION_POLICY }
    if (Array.isArray(legacyCancelSec?.slaRules?.cancellation_tiers) && legacyCancelSec.slaRules.cancellation_tiers.length > 0) {
        migratedCancellation = {
            ...DEFAULT_CLIENT_CANCELLATION_POLICY,
            enabled: true,
            tiers: legacyCancelSec.slaRules.cancellation_tiers.map((t: any, idx: number) => {
                const rawActions: string[] = Array.isArray(t.actions)
                    ? t.actions
                    : t.actionType
                        ? [t.actionType]
                        : []
                const hasFee = rawActions.includes("financial_fee") || Number(t.feeAmount || 0) > 0
                const feeType: FeeCalculationType =
                    String(t.feeType || "flat").toLowerCase() === "percentage" ? "percentage" : "flat"
                const feeAmount = hasFee ? Number(t.feeAmount || 0) : 0
                const isFullForfeit = hasFee && feeType === "percentage" && feeAmount >= 100
                const govActions = rawActions.filter(
                    (a): a is ClientGovernanceActionType =>
                        a === "warning" || a === "temporary_suspension" || a === "permanent_ban"
                )
                return {
                    id: t.id || `migrated-ct-${idx + 1}`,
                    enabled: t.enabled !== false,
                    name: "",
                    thresholdValue: Number(t.thresholdValue ?? 24),
                    thresholdUnit: (t.thresholdUnit as PolicyDurationUnit) || "hours",
                    frequencyEnabled: Boolean(t.occurrenceThreshold && Number(t.occurrenceThreshold) > 1),
                    minOccurrences: Number(t.occurrenceThreshold || 1),
                    maxOccurrences: null,
                    windowDays: Number(t.timeframeDays || 30),
                    feeEnabled: hasFee,
                    feeType,
                    feeAmount,
                    payoutSplit: {
                        enabled: Number(t.payoutToOperatorAmount || 0) > 0 || Number(t.payoutToPlatformAmount || 0) > 0,
                        operatorShareType: t.payoutToOperatorType === "percentage" ? "percentage" : "flat",
                        operatorShareAmount: Number(t.payoutToOperatorAmount || 0),
                        platformShareType: t.payoutToPlatformType === "percentage" ? "percentage" : "flat",
                        platformShareAmount: Number(t.payoutToPlatformAmount || 0),
                    },
                    refundAllowed: t.refundAllowed !== undefined ? Boolean(t.refundAllowed) : !hasFee,
                    refundPercentage: !hasFee ? 100 : 0,
                    creditOnly: t.creditOnly !== undefined ? Boolean(t.creditOnly) : hasFee && !isFullForfeit,
                    creditPercentage: hasFee && !isFullForfeit ? 100 : 0,
                    creditExpirationEnabled: true,
                    creditExpirationValue: 90,
                    creditExpirationUnit: "days",
                    actionsEnabled: govActions.length > 0,
                    actions: govActions,
                    escalationEnabled: Boolean(t.escalationThreshold),
                    warningsBeforeEscalation: Number(t.escalationThreshold || 3),
                    escalationAction:
                        t.escalationAction === "permanent_ban" ? "permanent_ban" : "temporary_suspension",
                    suspensionDays: Number(t.suspensionDurationDays || 7),
                }
            }),
        }
    }

    let migratedNoShow = { ...DEFAULT_CLIENT_NO_SHOW_POLICY }
    if (legacyNoShowSec?.slaRules && Array.isArray(legacyNoShowSec.slaRules.no_show_events)) {
        migratedNoShow = {
            ...DEFAULT_CLIENT_NO_SHOW_POLICY,
            detectionEvents:
                legacyNoShowSec.slaRules.no_show_events.length > 0
                    ? legacyNoShowSec.slaRules.no_show_events
                    : DEFAULT_CLIENT_NO_SHOW_POLICY.detectionEvents,
        }
    }

    let migratedPunctuality = { ...DEFAULT_CLIENT_PUNCTUALITY_POLICY }
    if (legacyPunctSec?.slaRules) {
        migratedPunctuality = {
            ...DEFAULT_CLIENT_PUNCTUALITY_POLICY,
            enabled: legacyPunctSec.slaRules.tardy_enabled ?? true,
            gracePeriodMinutes: Number(legacyPunctSec.slaRules.tardy_grace_period_minutes ?? 10),
        }
    }

    let migratedViolations = { ...DEFAULT_OPERATOR_REPORTED_VIOLATIONS_POLICY }
    if (
        Array.isArray(legacyViolSec?.slaRules?.client_reported_violations) &&
        legacyViolSec.slaRules.client_reported_violations.length > 0
    ) {
        migratedViolations = {
            ...DEFAULT_OPERATOR_REPORTED_VIOLATIONS_POLICY,
            categories: legacyViolSec.slaRules.client_reported_violations.map((v: any, idx: number) => {
                const hasFee = v.actionType === "financial_fee" || Number(v.feeAmount || 0) > 0
                const feeType: FeeCalculationType = v.feeType === "percentage" ? "percentage" : "flat"
                const feeAmt = Number(v.feeAmount || 0)
                const baseAction: ClientGovernanceActionType[] =
                    v.actionType === "permanent_ban"
                        ? ["permanent_ban"]
                        : v.actionType === "temporary_suspension"
                            ? ["temporary_suspension"]
                            : ["warning"]
                return {
                    id: v.id || `orv-cat-${idx + 1}`,
                    enabled: true,
                    name: v.scenarioType || `Violation Scenario ${idx + 1}`,
                    description: `Operator-reported ${v.scenarioType || "incident"} policy rules and tiered escalation.`,
                    requireEvidence: true,
                    resolutionMode: v.resolutionAction === "auto_resolve" ? "auto_resolve" : "manual_review",
                    tiers: [
                        {
                            id: `${v.id || idx}-t1`,
                            enabled: true,
                            name: "",
                            frequencyEnabled: true,
                            minOccurrences: 1,
                            maxOccurrences: 1,
                            windowDays: Number(v.timeframeDays || 180),
                            feeEnabled: hasFee,
                            feeType,
                            feeAmount: feeAmt,
                            payoutSplit: {
                                enabled: hasFee,
                                operatorShareType: v.payoutToOperatorType === "percentage" ? "percentage" : "flat",
                                operatorShareAmount: Number(v.payoutToOperatorAmount ?? feeAmt),
                                platformShareType: v.payoutToPlatformType === "percentage" ? "percentage" : "flat",
                                platformShareAmount: Number(v.payoutToPlatformAmount ?? 0),
                            },
                            forfeitTripRefundOrCredit: hasFee,
                            actionsEnabled: baseAction.length > 0,
                            actions: baseAction,
                            suspensionDays: Number(v.suspensionDurationDays || 7),
                        },
                        {
                            id: `${v.id || idx}-t2`,
                            enabled: true,
                            name: "",
                            frequencyEnabled: true,
                            minOccurrences: 2,
                            maxOccurrences: null,
                            windowDays: Number(v.timeframeDays || 180),
                            feeEnabled: hasFee,
                            feeType,
                            feeAmount: hasFee ? Math.round(feeAmt * 1.5) : 0,
                            payoutSplit: {
                                enabled: hasFee,
                                operatorShareType: v.payoutToOperatorType === "percentage" ? "percentage" : "flat",
                                operatorShareAmount: Math.round(Number(v.payoutToOperatorAmount ?? feeAmt) * 1.5),
                                platformShareType: v.payoutToPlatformType === "percentage" ? "percentage" : "flat",
                                platformShareAmount: Math.round(Number(v.payoutToPlatformAmount ?? 0) * 1.5),
                            },
                            forfeitTripRefundOrCredit: true,
                            actionsEnabled: true,
                            actions: baseAction.includes("permanent_ban")
                                ? ["permanent_ban"]
                                : ["temporary_suspension"],
                            suspensionDays: Math.max(14, Number(v.suspensionDurationDays || 7) * 2),
                        },
                    ],
                }
            }),
        }
    }

    return synchronizeAllPolicyTierNames(
        {
            version: 2,
            cancellationPolicy: migratedCancellation,
            noShowPolicy: migratedNoShow,
            punctualityPolicy: migratedPunctuality,
            operatorReportedViolationsPolicy: migratedViolations,
        },
        sym
    )
}

// ─── RUNTIME POLICY EVALUATION ENGINE ─────────────────────────────────────────

export interface PolicyEvaluationOutcome {
    policyEnabled: boolean
    policyType: "cancellation" | "no_show"
    blockedByCutoff: boolean
    cutoffMessage: string | null
    matchedTierId: string | null
    matchedTierName: string
    occurrenceNumber: number
    windowDays: number
    grossTripAmount: number
    feeCharged: number
    operatorPayoutAmount: number
    platformFeeAmount: number
    netRemainingBalance: number
    refundAllowed: boolean
    refundIssued: number
    creditOnly: boolean
    creditIssued: number
    creditExpirationEnabled: boolean
    creditExpiresAt: string | null
    creditExpirationLabel: string | null
    governanceActions: ClientGovernanceActionType[]
    suspensionDays: number
    summaryHeadline: string
    summaryDetail: string
}

function matchesFrequency(
    occurrenceNumber: number,
    frequencyEnabled: boolean,
    minOccurrences: number,
    maxOccurrences: number | null
): boolean {
    if (!frequencyEnabled) return true
    const min = Math.max(1, Number(minOccurrences) || 1)
    if (occurrenceNumber < min) return false
    if (maxOccurrences !== null && maxOccurrences !== undefined && Number(maxOccurrences) >= min) {
        if (occurrenceNumber > Number(maxOccurrences)) return false
    }
    return true
}

function calculateFeeAndSettlement(params: {
    grossAmount: number
    feeEnabled: boolean
    feeType: FeeCalculationType
    feeAmount: number
    payoutSplit: PolicyPayoutSplit
    refundAllowed: boolean
    refundPercentage: number
    creditOnly: boolean
    creditPercentage: number
    creditExpirationEnabled: boolean
    creditExpirationValue: number
    creditExpirationUnit: CreditExpiryUnit
    now: Date
}) {
    const gross = Math.max(0, Number(params.grossAmount) || 0)
    let feeCharged = 0
    if (params.feeEnabled && Number(params.feeAmount) > 0) {
        feeCharged =
            params.feeType === "percentage"
                ? Number(((gross * Math.min(100, Number(params.feeAmount))) / 100).toFixed(2))
                : Math.min(gross, Number(Number(params.feeAmount).toFixed(2)))
    }

    let operatorPayoutAmount = 0
    let platformFeeAmount = 0
    if (feeCharged > 0 && params.payoutSplit?.enabled) {
        operatorPayoutAmount =
            params.payoutSplit.operatorShareType === "percentage"
                ? Number(((feeCharged * Number(params.payoutSplit.operatorShareAmount || 0)) / 100).toFixed(2))
                : Math.min(feeCharged, Number(params.payoutSplit.operatorShareAmount || 0))
        platformFeeAmount =
            params.payoutSplit.platformShareType === "percentage"
                ? Number(((feeCharged * Number(params.payoutSplit.platformShareAmount || 0)) / 100).toFixed(2))
                : Math.max(0, Number((feeCharged - operatorPayoutAmount).toFixed(2)))
    }

    const netRemainingBalance = Math.max(0, Number((gross - feeCharged).toFixed(2)))

    let refundIssued = 0
    let creditIssued = 0
    let creditExpiresAt: string | null = null
    let creditExpirationLabel: string | null = null

    if (params.creditOnly) {
        const pct = Math.min(100, Math.max(0, Number(params.creditPercentage ?? 100)))
        creditIssued = Number(((netRemainingBalance * pct) / 100).toFixed(2))
        if (creditIssued > 0) {
            creditExpiresAt = computeCreditExpirationIso(
                params.creditExpirationEnabled,
                params.creditExpirationValue,
                params.creditExpirationUnit,
                params.now
            )
            creditExpirationLabel = params.creditExpirationEnabled
                ? `Expires in ${params.creditExpirationValue} ${params.creditExpirationUnit}`
                : "No Expiration"
        }
    } else if (params.refundAllowed) {
        const pct = Math.min(100, Math.max(0, Number(params.refundPercentage ?? 100)))
        refundIssued = Number(((netRemainingBalance * pct) / 100).toFixed(2))
    }

    return {
        feeCharged,
        operatorPayoutAmount,
        platformFeeAmount,
        netRemainingBalance,
        refundIssued,
        creditIssued,
        creditExpiresAt,
        creditExpirationLabel,
    }
}

export function evaluateClientCancellationPolicy(params: {
    policy: ClientCancellationPolicyConfig
    minutesBeforeStart: number
    priorCancellationsInWindow: number
    grossTripAmount: number
    currency: string
    now?: Date
}): PolicyEvaluationOutcome {
    const now = params.now || new Date()
    const gross = Math.max(0, Number(params.grossTripAmount) || 0)
    const occurrenceNumber = Math.max(0, Number(params.priorCancellationsInWindow) || 0) + 1
    const policy = params.policy || DEFAULT_CLIENT_CANCELLATION_POLICY

    if (!policy.enabled) {
        return {
            policyEnabled: false,
            policyType: "cancellation",
            blockedByCutoff: false,
            cutoffMessage: null,
            matchedTierId: null,
            matchedTierName: "Cancellation Policy Disabled (Free Cancellation)",
            occurrenceNumber,
            windowDays: policy.defaultFrequencyWindowDays || 30,
            grossTripAmount: gross,
            feeCharged: 0,
            operatorPayoutAmount: 0,
            platformFeeAmount: 0,
            netRemainingBalance: gross,
            refundAllowed: true,
            refundIssued: gross,
            creditOnly: false,
            creditIssued: 0,
            creditExpirationEnabled: false,
            creditExpiresAt: null,
            creditExpirationLabel: null,
            governanceActions: [],
            suspensionDays: 0,
            summaryHeadline: "Free Cancellation — Full Refund Eligible",
            summaryDetail: `Cancellation policy penalties are currently turned off. Full refund of ${params.currency} ${gross.toFixed(2)} applies.`,
        }
    }

    if (policy.cutoffEnabled && params.minutesBeforeStart < Number(policy.cutoffMinutesBeforeStart || 0)) {
        return {
            policyEnabled: true,
            policyType: "cancellation",
            blockedByCutoff: true,
            cutoffMessage: `Self-service cancellation closes ${policy.cutoffMinutesBeforeStart} minutes before scheduled departure. Please contact Live Dispatch Support.`,
            matchedTierId: null,
            matchedTierName: "Inside Non-Cancellable Cutoff Window",
            occurrenceNumber,
            windowDays: policy.defaultFrequencyWindowDays || 30,
            grossTripAmount: gross,
            feeCharged: gross,
            operatorPayoutAmount: 0,
            platformFeeAmount: 0,
            netRemainingBalance: 0,
            refundAllowed: false,
            refundIssued: 0,
            creditOnly: false,
            creditIssued: 0,
            creditExpirationEnabled: false,
            creditExpiresAt: null,
            creditExpirationLabel: null,
            governanceActions: [],
            suspensionDays: 0,
            summaryHeadline: "Self-Cancellation Locked Before Pickup",
            summaryDetail: `Bookings within ${policy.cutoffMinutesBeforeStart} minutes of pickup require Live Dispatch assistance.`,
        }
    }

    const activeTiers = (policy.tiers || []).filter((t) => t.enabled !== false)
    if (activeTiers.length === 0) {
        return {
            policyEnabled: true,
            policyType: "cancellation",
            blockedByCutoff: false,
            cutoffMessage: null,
            matchedTierId: null,
            matchedTierName: "No Active Cancellation Tiers",
            occurrenceNumber,
            windowDays: policy.defaultFrequencyWindowDays || 30,
            grossTripAmount: gross,
            feeCharged: 0,
            operatorPayoutAmount: 0,
            platformFeeAmount: 0,
            netRemainingBalance: gross,
            refundAllowed: true,
            refundIssued: gross,
            creditOnly: false,
            creditIssued: 0,
            creditExpirationEnabled: false,
            creditExpiresAt: null,
            creditExpirationLabel: null,
            governanceActions: [],
            suspensionDays: 0,
            summaryHeadline: "Full Refund Eligible",
            summaryDetail: `Full refund of ${params.currency} ${gross.toFixed(2)} will be issued.`,
        }
    }

    // Group distinct thresholds descending (e.g., [1440 (24h), 120 (2h), 0 (0h)]):
    // Zero-gap contiguous matching: largest threshold <= minutesBeforeStart, or smallest threshold if below all
    const sortedByTimeDesc = [...activeTiers].sort((a, b) => {
        const diff =
            durationToMinutes(b.thresholdValue, b.thresholdUnit) -
            durationToMinutes(a.thresholdValue, a.thresholdUnit)
        if (diff !== 0) return diff
        return (b.frequencyEnabled ? b.minOccurrences : 0) - (a.frequencyEnabled ? a.minOccurrences : 0)
    })

    const distinctThresholdsDesc = Array.from(
        new Set(sortedByTimeDesc.map((t) => durationToMinutes(t.thresholdValue, t.thresholdUnit)))
    ).sort((a, b) => b - a)

    const targetThresholdMins =
        distinctThresholdsDesc.find((th) => params.minutesBeforeStart >= th) ??
        distinctThresholdsDesc[distinctThresholdsDesc.length - 1]

    const bucketTiers = sortedByTimeDesc.filter(
        (t) => durationToMinutes(t.thresholdValue, t.thresholdUnit) === targetThresholdMins
    )

    const matchedTier =
        bucketTiers.find((t) =>
            matchesFrequency(occurrenceNumber, t.frequencyEnabled, t.minOccurrences, t.maxOccurrences)
        ) ||
        bucketTiers.find((t) => !t.frequencyEnabled) ||
        bucketTiers[0]

    const dynamicTierName = synthesizeCancellationTierName(
        matchedTier,
        activeTiers,
        `${params.currency} `
    )

    const settlement = calculateFeeAndSettlement({
        grossAmount: gross,
        feeEnabled: matchedTier.feeEnabled,
        feeType: matchedTier.feeType,
        feeAmount: matchedTier.feeAmount,
        payoutSplit: matchedTier.payoutSplit,
        refundAllowed: matchedTier.refundAllowed,
        refundPercentage: matchedTier.refundPercentage,
        creditOnly: matchedTier.creditOnly,
        creditPercentage: matchedTier.creditPercentage,
        creditExpirationEnabled: matchedTier.creditExpirationEnabled,
        creditExpirationValue: matchedTier.creditExpirationValue,
        creditExpirationUnit: matchedTier.creditExpirationUnit,
        now,
    })

    let summaryHeadline = "Non-Refundable Cancellation Window"
    let summaryDetail = `A cancellation fee of ${params.currency} ${settlement.feeCharged.toFixed(2)} applies. Refund: No • Credit: No.`

    if (matchedTier.creditOnly && settlement.creditIssued > 0) {
        summaryHeadline = `Platform Credit Only (${params.currency} ${settlement.creditIssued.toFixed(2)})`
        summaryDetail = `${
            settlement.feeCharged > 0
                ? `After ${params.currency} ${settlement.feeCharged.toFixed(2)} cancellation fee, `
                : ""
        }${params.currency} ${settlement.creditIssued.toFixed(2)} will be credited to your Platform Wallet (${
            settlement.creditExpirationLabel || "No Expiration"
        }). Cash Refund: No.`
    } else if (matchedTier.refundAllowed && settlement.refundIssued > 0) {
        summaryHeadline =
            settlement.feeCharged > 0
                ? `Partial Refund Eligible (${params.currency} ${settlement.refundIssued.toFixed(2)})`
                : `Full Refund Eligible (${params.currency} ${settlement.refundIssued.toFixed(2)})`
        summaryDetail =
            settlement.feeCharged > 0
                ? `Cancellation fee of ${params.currency} ${settlement.feeCharged.toFixed(2)} applies. ${params.currency} ${settlement.refundIssued.toFixed(2)} will be refunded to your original payment method.`
                : `Full refund of ${params.currency} ${settlement.refundIssued.toFixed(2)} will be issued to your original payment method.`
    }

    const effectiveActions =
        matchedTier.actionsEnabled !== false ? matchedTier.actions || [] : []

    return {
        policyEnabled: true,
        policyType: "cancellation",
        blockedByCutoff: false,
        cutoffMessage: null,
        matchedTierId: matchedTier.id,
        matchedTierName: dynamicTierName,
        occurrenceNumber,
        windowDays: matchedTier.windowDays || policy.defaultFrequencyWindowDays || 30,
        grossTripAmount: gross,
        ...settlement,
        refundAllowed: matchedTier.refundAllowed,
        creditOnly: matchedTier.creditOnly,
        creditExpirationEnabled: matchedTier.creditExpirationEnabled,
        governanceActions: effectiveActions,
        suspensionDays: matchedTier.suspensionDays || 0,
        summaryHeadline,
        summaryDetail,
    }
}

export function evaluateClientNoShowPolicy(params: {
    policy: ClientNoShowPolicyConfig
    priorNoShowsInWindow: number
    grossTripAmount: number
    currency: string
    now?: Date
}): PolicyEvaluationOutcome {
    const now = params.now || new Date()
    const gross = Math.max(0, Number(params.grossTripAmount) || 0)
    const occurrenceNumber = Math.max(0, Number(params.priorNoShowsInWindow) || 0) + 1
    const policy = params.policy || DEFAULT_CLIENT_NO_SHOW_POLICY

    if (!policy.enabled) {
        return {
            policyEnabled: false,
            policyType: "no_show",
            blockedByCutoff: false,
            cutoffMessage: null,
            matchedTierId: null,
            matchedTierName: "No-Show Policy Disabled",
            occurrenceNumber,
            windowDays: 90,
            grossTripAmount: gross,
            feeCharged: 0,
            operatorPayoutAmount: 0,
            platformFeeAmount: 0,
            netRemainingBalance: gross,
            refundAllowed: false,
            refundIssued: 0,
            creditOnly: false,
            creditIssued: 0,
            creditExpirationEnabled: false,
            creditExpiresAt: null,
            creditExpirationLabel: null,
            governanceActions: [],
            suspensionDays: 0,
            summaryHeadline: "No-Show Automated Penalties Disabled",
            summaryDetail: "No automatic no-show penalty or credit rule is active for this country.",
        }
    }

    const activeTiers = (policy.tiers || []).filter((t) => t.enabled !== false)
    const sortedTiers = [...activeTiers].sort((a, b) => (b.minOccurrences || 1) - (a.minOccurrences || 1))
    const matchedTier =
        sortedTiers.find((t) =>
            matchesFrequency(occurrenceNumber, t.frequencyEnabled, t.minOccurrences, t.maxOccurrences)
        ) ||
        activeTiers[activeTiers.length - 1]

    if (!matchedTier) {
        return {
            policyEnabled: true,
            policyType: "no_show",
            blockedByCutoff: false,
            cutoffMessage: null,
            matchedTierId: null,
            matchedTierName: "No Active No-Show Tiers",
            occurrenceNumber,
            windowDays: 90,
            grossTripAmount: gross,
            feeCharged: 0,
            operatorPayoutAmount: 0,
            platformFeeAmount: 0,
            netRemainingBalance: gross,
            refundAllowed: false,
            refundIssued: 0,
            creditOnly: false,
            creditIssued: 0,
            creditExpirationEnabled: false,
            creditExpiresAt: null,
            creditExpirationLabel: null,
            governanceActions: [],
            suspensionDays: 0,
            summaryHeadline: "No Active No-Show Tier",
            summaryDetail: "No active no-show tier matched.",
        }
    }

    const dynamicTierName = synthesizeNoShowTierName(matchedTier, `${params.currency} `)

    const settlement = calculateFeeAndSettlement({
        grossAmount: gross,
        feeEnabled: matchedTier.feeEnabled,
        feeType: matchedTier.feeType,
        feeAmount: matchedTier.feeAmount,
        payoutSplit: matchedTier.payoutSplit,
        refundAllowed: matchedTier.refundAllowed,
        refundPercentage: matchedTier.refundPercentage,
        creditOnly: matchedTier.creditOnly,
        creditPercentage: matchedTier.creditPercentage,
        creditExpirationEnabled: matchedTier.creditExpirationEnabled,
        creditExpirationValue: matchedTier.creditExpirationValue,
        creditExpirationUnit: matchedTier.creditExpirationUnit,
        now,
    })

    const summaryHeadline = matchedTier.creditOnly && settlement.creditIssued > 0
        ? `No-Show Credit Settlement (${params.currency} ${settlement.creditIssued.toFixed(2)})`
        : matchedTier.refundAllowed && settlement.refundIssued > 0
            ? `No-Show Partial Refund (${params.currency} ${settlement.refundIssued.toFixed(2)})`
            : `No-Show Forfeiture (${params.currency} ${settlement.feeCharged.toFixed(2)} Fee)`

    const summaryDetail = matchedTier.creditOnly && settlement.creditIssued > 0
        ? `Occurrence #${occurrenceNumber}: ${params.currency} ${settlement.feeCharged.toFixed(2)} no-show fee applied; ${params.currency} ${settlement.creditIssued.toFixed(2)} issued as Platform Credit (${settlement.creditExpirationLabel}).`
        : matchedTier.refundAllowed && settlement.refundIssued > 0
            ? `Occurrence #${occurrenceNumber}: ${params.currency} ${settlement.feeCharged.toFixed(2)} no-show fee applied; ${params.currency} ${settlement.refundIssued.toFixed(2)} refunded.`
            : `Occurrence #${occurrenceNumber}: ${params.currency} ${settlement.feeCharged.toFixed(2)} no-show penalty applied (Refund: No • Credit: No).`

    const effectiveActions =
        matchedTier.actionsEnabled !== false ? matchedTier.actions || [] : []

    return {
        policyEnabled: true,
        policyType: "no_show",
        blockedByCutoff: false,
        cutoffMessage: null,
        matchedTierId: matchedTier.id,
        matchedTierName: dynamicTierName,
        occurrenceNumber,
        windowDays: matchedTier.windowDays || 90,
        grossTripAmount: gross,
        ...settlement,
        refundAllowed: matchedTier.refundAllowed,
        creditOnly: matchedTier.creditOnly,
        creditExpirationEnabled: matchedTier.creditExpirationEnabled,
        governanceActions: effectiveActions,
        suspensionDays: matchedTier.suspensionDays || 0,
        summaryHeadline,
        summaryDetail,
    }
}
