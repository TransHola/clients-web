"use client"

import * as React from "react"
import { useState, useEffect } from "react"
import {
  Users,
  Zap,
  ShieldCheck,
  CheckCircle2,
  ChevronUp,
  ChevronDown,
  Droplets,
  Baby,
  Clock,
  Route,
  Briefcase,
} from "lucide-react"
import { resolveFleetImageUrl } from "./quotation-panel"

function resolveCleanCurrency(option: any): string {
  const code = String(option?.currency || '').trim().toUpperCase()
  if (code === 'EUR') return '€'
  if (code === 'USD') return '$'
  if (code === 'GBP') return '£'
  if (code) return code
  const sym = String(option?.currencySymbol || '').trim()
  if (sym === '€' || sym === '$' || sym === '£') return sym
  return 'AED'
}

function formatMoney(curr: string, amount: number): string {
  const cleanCurr = String(curr || 'AED').trim()
  const needsSpace = /^[A-Za-z]{2,4}$/.test(cleanCurr)
  const formatted = Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return needsSpace ? `${cleanCurr} ${formatted}` : `${cleanCurr}${formatted}`
}

function formatCompactNum(val: number): string {
  const n = Number(val || 0)
  if (!Number.isFinite(n)) return '0'
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

function resolveMainServiceTitle(variationRaw: string, days: number): string {
  const key = String(variationRaw || '').trim().toLowerCase().replace(/[\s_-]+/g, '')
  if (key === 'shuttle') return 'Shuttle Service Rate'
  if (days > 1 || key === 'multiday') return `Multi-Day Charter Rate (${days} Days)`
  if (key === 'roundtrip' || key === 'roundtripcontinuous') return 'Round-Trip Charter Rate'
  if (key === 'oneway') return 'Transfer Service Rate'
  return 'Charter Service Rate'
}

interface CustomerDisplayLine {
  label: string
  sublabel: string
  totalAmount: number
  category: string
}

/**
 * Consolidates raw or legacy rate-engine lineItems into a calm, transparent,
 * non-intimidating customer breakdown:
 *  1. Never exposes internal tier brackets (`0–4 hrs`, `Tier 1`, `Replace`, `Base 125/hr`) — combines all `engine` rows into a single Main Service Price.
 *  2. Combines meal allowances into a single row and clearly states when it covers 2 drivers per vehicle.
 *  3. Replaces cryptic `Secondary Driver (>10 hrs HOS)` jargon with a reassuring extended-driving safety explanation.
 */
function normalizeCustomerLineItems(
  rawItems: any[],
  count: number,
  days: number,
  rc: any,
  option: any,
  vehicleType: string
): CustomerDisplayLine[] {
  const variation = rc?.variation || option?.tripType || ''
  const mainTitle = resolveMainServiceTitle(variation, days)

  let engineTotal = 0
  let hasEngineRow = false
  let discountTotal = 0

  let secondDriverTotal = 0
  let hasSecondDriver = false
  let secondDriverKickHrs = 10
  let secondDriverAuthoritativeSub = ''

  let mealTotal = 0
  let hasMealRow = false

  let accomTotal = 0
  let hasAccomRow = false

  const otherItems: CustomerDisplayLine[] = []

  for (const item of rawItems) {
    const amt = Number(item?.totalAmount || 0)
    const cat = String(item?.category || '').toLowerCase()
    const lbl = String(item?.label || '')
    const lblLow = lbl.toLowerCase()

    if (amt < 0 || cat === 'discount' || lblLow.includes('discount')) {
      discountTotal = +(discountTotal + amt).toFixed(2)
      continue
    }

    if (cat === 'engine') {
      engineTotal = +(engineTotal + amt).toFixed(2)
      hasEngineRow = true
      continue
    }

    if (lblLow.includes('meal')) {
      mealTotal = +(mealTotal + amt).toFixed(2)
      hasMealRow = true
      if (lblLow.includes('2 driver') || lblLow.includes('secondary')) {
        hasSecondDriver = true
      }
      continue
    }

    if (lblLow.includes('accommodation') || lblLow.includes('lodging')) {
      accomTotal = +(accomTotal + amt).toFixed(2)
      hasAccomRow = true
      if (lblLow.includes('2 driver') || lblLow.includes('secondary')) {
        hasSecondDriver = true
      }
      continue
    }

    if (cat === 'secondary_driver' || lblLow.includes('secondary driver') || lblLow.includes('second driver') || lblLow.includes('relief')) {
      secondDriverTotal = +(secondDriverTotal + amt).toFixed(2)
      hasSecondDriver = true
      const rawSub = String(item?.sublabel || '').trim()
      if (rawSub && !/@/.test(rawSub)) {
        secondDriverAuthoritativeSub = rawSub
      }
      const matchHrs = (lbl + ' ' + rawSub).match(/(\d+)\s*-?\s*hr/i)
      if (matchHrs) {
        const parsed = Number(matchHrs[1])
        if (parsed >= 6 && parsed <= 16) secondDriverKickHrs = parsed
      }
      continue
    }

    if (cat === 'deadhead' || lblLow.includes('dead miles') || lblLow.includes('positioning')) {
      otherItems.push({
        label: 'Depot Positioning & Return',
        sublabel: count > 1 ? `Garage dispatch & return coverage · ${count} vehicles` : 'Garage dispatch & return coverage',
        totalAmount: amt,
        category: 'deadhead',
      })
      continue
    }

    otherItems.push({
      label: lbl || 'Additional Service',
      sublabel: count > 1 && !String(item?.sublabel || '').includes('vehicle')
        ? `${String(item?.sublabel || '').trim()}${item?.sublabel ? ' · ' : ''}${count} vehicles`
        : String(item?.sublabel || ''),
      totalAmount: amt,
      category: cat || 'other',
    })
  }

  const out: CustomerDisplayLine[] = []

  if (hasEngineRow && engineTotal > 0) {
    const hrs = Number(rc?.billableHours || 0)
    const dist = Number(rc?.distanceUnits || 0)
    const distUnit = String(rc?.distanceUnit || 'km')
    const parts: string[] = []
    if (days > 1) {
      parts.push(`${days} days charter`)
    } else if (hrs > 0) {
      parts.push(`${formatCompactNum(hrs)} hrs scheduled service`)
    } else if (dist > 0) {
      parts.push(`${formatCompactNum(dist)} ${distUnit} route`)
    }
    parts.push('Chauffeur, fuel & route coverage')
    if (count > 1) {
      parts.push(`${count}× ${vehicleType || 'Vehicle'}`)
    }

    out.push({
      label: mainTitle,
      sublabel: parts.join(' · '),
      totalAmount: engineTotal,
      category: 'engine',
    })
  }

  if (discountTotal < 0) {
    out.push({
      label: 'Multi-Day Loyalty Discount',
      sublabel: 'Multi-day charter savings applied',
      totalAmount: discountTotal,
      category: 'discount',
    })
  }

  if (hasSecondDriver && secondDriverTotal > 0) {
    out.push({
      label: 'Second Driver (Extended Driving Safety)',
      sublabel:
        secondDriverAuthoritativeSub ||
        (count > 1
          ? `1 relief co-driver per vehicle (${count} co-drivers) · Required when continuous driving & active on-duty stops exceed the ${secondDriverKickHrs}-hr single-driver HOS policy`
          : `Relief co-driver included because continuous driving & active on-duty stops exceed the ${secondDriverKickHrs}-hr single-driver HOS safety limit`),
      totalAmount: secondDriverTotal,
      category: 'secondary_driver',
    })
  }

  if (hasMealRow && mealTotal > 0) {
    if (hasSecondDriver) {
      out.push({
        label: count > 1 ? 'Drivers Meal Allowance (2 Drivers / Vehicle)' : 'Drivers Meal Allowance (2 Drivers)',
        sublabel:
          count > 1
            ? `Combined meal allowance for 2 drivers per vehicle (${count * 2} drivers total)`
            : 'Combined meal allowance for both assigned drivers',
        totalAmount: mealTotal,
        category: 'allowance',
      })
    } else {
      out.push({
        label: 'Driver Meal Allowance',
        sublabel:
          count > 1
            ? `Meal allowance for 1 chauffeur per vehicle (${count} drivers total)`
            : 'Meal allowance for assigned chauffeur',
        totalAmount: mealTotal,
        category: 'allowance',
      })
    }
  }

  if (hasAccomRow && accomTotal > 0) {
    if (hasSecondDriver) {
      out.push({
        label: count > 1 ? 'Drivers Overnight Accommodation (2 Drivers / Vehicle)' : 'Drivers Overnight Accommodation (2 Drivers)',
        sublabel:
          count > 1
            ? `Combined overnight lodging for 2 drivers per vehicle (${count * 2} drivers total)`
            : 'Combined overnight lodging for both assigned drivers',
        totalAmount: accomTotal,
        category: 'allowance',
      })
    } else {
      out.push({
        label: 'Driver Overnight Accommodation',
        sublabel:
          count > 1
            ? `Overnight lodging for 1 chauffeur per vehicle (${count} drivers total)`
            : 'Overnight lodging for assigned chauffeur',
        totalAmount: accomTotal,
        category: 'allowance',
      })
    }
  }

  out.push(...otherItems)
  return out
}

function buildVehicleBreakdown(v: any, idx: number, allVehicles: any[], option: any, currLabel: string) {
  const count = Math.max(1, Number(v.count || 1))
  const seats = Math.max(4, Number(v.seats || option.totalSeats || 14))
  const days = Math.max(1, Number(option.daysCount || (Array.isArray(v.dailyBreakdown) ? v.dailyBreakdown.length : 1)))
  const bagsPerUnit = Number(
    v.bagsPerUnit || (seats >= 45 ? 50 : seats >= 30 ? 30 : seats >= 18 ? 20 : seats >= 10 ? 12 : Math.max(4, seats - 1))
  )

  if (Array.isArray(v.lineItems) && v.lineItems.length > 0) {
    const grossTotal = Number(v.price ?? option.price ?? 0)
    const taxAmount = Number(v.taxAmount ?? 0)
    const netSubtotal = v.netSubtotal !== undefined ? Number(v.netSubtotal) : +(grossTotal - taxAmount).toFixed(2)
    const taxRatePct = Number(v.taxRatePct ?? v.rateCardSummary?.taxRatePct ?? option.taxRatePct ?? 0)
    const taxLabel = String(v.taxLabel || v.rateCardSummary?.taxLabel || option.taxLabel || `Transport VAT (${taxRatePct}%)`)
    const unitGross = v.unitPrice !== undefined ? Number(v.unitPrice) : +(grossTotal / count).toFixed(2)
    const unitNet = v.unitNetPrice !== undefined ? Number(v.unitNetPrice) : +(netSubtotal / count).toFixed(2)
    const rc = v.rateCardSummary || null

    return {
      count,
      seats,
      days,
      currLabel,
      bagsPerUnit,
      grossTotal,
      netSubtotal,
      taxRatePct,
      taxLabel,
      taxAmount,
      unitGross,
      unitNet,
      displayItems: normalizeCustomerLineItems(v.lineItems, count, days, rc, option, v.type || 'Vehicle'),
      imageUrl: v.imageUrl || resolveFleetImageUrl(v.iconName || v.type, seats),
    }
  }

  // Fallback for saved quotations that predate structured lineItems
  const weights = allVehicles.map((item: any) =>
    Math.max(1, Number(item.count || 1)) * Math.sqrt(Math.max(4, Number(item.seats || 14)))
  )
  const weightSum = weights.reduce((a: number, b: number) => a + b, 0) || 1
  const share = (weights[idx] || 1) / weightSum

  const optionGross = Math.max(1, Number(option.price || 0))
  const grossTotal =
    v.price !== undefined
      ? Number(v.price)
      : allVehicles.length === 1
        ? optionGross
        : +(optionGross * share).toFixed(2)

  const inferredTaxPct =
    v.taxRatePct !== undefined
      ? Number(v.taxRatePct)
      : option.taxRatePct !== undefined
        ? Number(option.taxRatePct)
        : currLabel === 'AED'
          ? 5
          : currLabel === '€'
            ? 10
            : currLabel === 'MAD'
              ? 14
              : 0

  const netSubtotal =
    inferredTaxPct > 0 ? +(grossTotal / (1 + inferredTaxPct / 100)).toFixed(2) : grossTotal
  const taxAmount = +(grossTotal - netSubtotal).toFixed(2)
  const unitGross = +(grossTotal / count).toFixed(2)
  const unitNet = +(netSubtotal / count).toFixed(2)
  const taxLabel = inferredTaxPct === 5 && currLabel === 'AED' ? 'UAE VAT (5%)' : `Transport Tax (${inferredTaxPct}%)`

  const displayItems: CustomerDisplayLine[] = [
    {
      label: resolveMainServiceTitle(option?.tripType || '', days),
      sublabel:
        count > 1
          ? `Chauffeur, fuel & route coverage · ${count}× ${v.type || 'Charter Vehicle'}`
          : 'Chauffeur, fuel & route coverage included',
      totalAmount: netSubtotal,
      category: 'engine',
    },
  ]

  return {
    count,
    seats,
    days,
    currLabel,
    bagsPerUnit,
    grossTotal,
    netSubtotal,
    taxRatePct: inferredTaxPct,
    taxLabel,
    taxAmount,
    unitGross,
    unitNet,
    displayItems,
    imageUrl: v.imageUrl || resolveFleetImageUrl(v.iconName || v.type, seats),
  }
}

export function VehicleDetailsPanel({
  option,
  amenities = [],
  adaRequired = false,
  adaVehicleCount = 1,
}: {
  option: any
  amenities?: string[]
  adaRequired?: boolean
  adaVehicleCount?: number
}) {
  const [expandedVehicles, setExpandedVehicles] = useState<Record<number, boolean>>({ 0: true, 1: true, 2: true })

  useEffect(() => {
    setExpandedVehicles({ 0: true, 1: true, 2: true })
  }, [option?.id, option?.label])

  if (!option) return null

  const curr = resolveCleanCurrency(option)

  const rawVehicles: any[] =
    Array.isArray(option.vehicles) && option.vehicles.length > 0
      ? option.vehicles
      : [{ type: option.label || option.title || 'Charter Bus', count: 1, seats: option.totalSeats || option.seats || 56 }]

  const computedVehicles = rawVehicles.map((v: any, idx: number) => ({
    raw: v,
    meta: buildVehicleBreakdown(v, idx, rawVehicles, option, curr),
  }))

  const totalGrossPrice = Number(option.price || computedVehicles.reduce((s, item) => s + item.meta.grossTotal, 0))
  const totalTaxAmount =
    option.taxAmount !== undefined
      ? Number(option.taxAmount)
      : +computedVehicles.reduce((s, item) => s + item.meta.taxAmount, 0).toFixed(2)
  const totalNetSubtotal = +(totalGrossPrice - totalTaxAmount).toFixed(2)
  const primaryTaxLabel = computedVehicles[0]?.meta.taxLabel || 'VAT / Transport Tax'
  const isMultiTypeFleet = computedVehicles.length > 1

  const toggleVehicleDropdown = (idx: number) => {
    setExpandedVehicles((prev) => ({
      ...prev,
      [idx]: !(prev[idx] ?? true),
    }))
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
      }}
    >
      {/* Scrollable Main Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 20px 16px' }}>
        {/* Clean, Reassuring Customer Header */}
        <div style={{ marginBottom: '14px' }}>
          <h4 style={{ fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#334155', margin: 0 }}>
            Pricing Breakdown
          </h4>
          <p style={{ fontSize: '11.5px', fontWeight: 500, color: '#64748b', margin: '3px 0 0' }}>
            All-inclusive rate · Chauffeur, fuel &amp; route coverage included
          </p>
        </div>

        {/* Selected Vehicle(s) Summary & Clean Breakdown Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
          {computedVehicles.map(({ raw: v, meta }, idx: number) => {
            const isExpanded = expandedVehicles[idx] ?? true
            const avgDailyRate = meta.days > 0 ? meta.grossTotal / meta.days : meta.grossTotal

            return (
              <div
                key={idx}
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  border: isExpanded ? '1.5px solid #bfdbfe' : '1px solid #e2e8f0',
                  boxShadow: isExpanded
                    ? '0 6px 18px -6px rgba(37, 99, 235, 0.10)'
                    : '0 2px 8px rgba(15, 23, 42, 0.03)',
                  overflow: 'hidden',
                  transition: 'all 0.18s ease',
                }}
              >
                {/* Clickable Vehicle Summary Header */}
                <button
                  type="button"
                  onClick={() => toggleVehicleDropdown(idx)}
                  style={{
                    width: '100%',
                    background: '#ffffff',
                    border: 'none',
                    padding: '14px 14px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: '54px',
                        height: '42px',
                        borderRadius: '10px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '3px',
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={meta.imageUrl}
                        alt={v.type || 'Vehicle'}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        loading="lazy"
                      />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 900,
                            color: '#1d4ed8',
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            padding: '1px 6px',
                            borderRadius: '5px',
                          }}
                        >
                          {meta.count}×
                        </span>
                        <span
                          style={{
                            fontSize: '14px',
                            fontWeight: 800,
                            color: '#0f172a',
                            textTransform: 'capitalize',
                            lineHeight: 1.2,
                          }}
                        >
                          {v.type}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginTop: '4px', flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: '#64748b' }}>
                          <Users size={11} color="#64748b" />
                          {meta.seats} Seats/unit ({meta.count * meta.seats} Total)
                        </span>
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#94a3b8' }}>·</span>
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b' }}>
                          {meta.days} Day{meta.days > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <p style={{ fontSize: '10px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 2px' }}>
                      {isMultiTypeFleet ? 'Vehicle Total' : 'Total incl. Tax'}
                    </p>
                    <p style={{ fontSize: '15px', fontWeight: 900, color: '#0f172a', margin: 0, whiteSpace: 'nowrap' }}>
                      {formatMoney(curr, meta.grossTotal)}
                    </p>
                  </div>
                </button>

                {/* Interactive Dropdown Trigger Bar */}
                <button
                  type="button"
                  onClick={() => toggleVehicleDropdown(idx)}
                  style={{
                    width: '100%',
                    background: isExpanded ? '#eff6ff' : '#f8fafc',
                    border: 'none',
                    borderTop: '1px solid #e2e8f0',
                    padding: '8px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 800, color: isExpanded ? '#1d4ed8' : '#475569', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <span>{isExpanded ? 'Hide Price Details' : 'View Price Details'}</span>
                    {meta.count > 1 && (
                      <span style={{ fontSize: '10px', fontWeight: 700, color: '#2563eb', background: '#dbeafe', padding: '1px 7px', borderRadius: '999px' }}>
                        {formatMoney(curr, meta.unitGross)} / vehicle
                      </span>
                    )}
                  </span>
                  {isExpanded ? <ChevronUp size={14} color="#1d4ed8" /> : <ChevronDown size={14} color="#64748b" />}
                </button>

                {/* Expanded Clean Customer Breakdown */}
                {isExpanded && (
                  <div style={{ padding: '12px 14px 14px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div
                      style={{
                        background: '#ffffff',
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        padding: '11px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      {meta.displayItems.map((item, liIdx) => {
                        const ItemIcon =
                          item.category === 'secondary_driver'
                            ? ShieldCheck
                            : item.category === 'allowance'
                              ? Briefcase
                              : item.category === 'deadhead'
                                ? Route
                                : Clock
                        const iconColor =
                          item.category === 'discount'
                            ? '#059669'
                            : item.category === 'secondary_driver'
                              ? '#0284c7'
                              : '#2563eb'

                        return (
                          <div
                            key={liIdx}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: '10px',
                              borderTop: liIdx > 0 ? '1px solid #f1f5f9' : 'none',
                              paddingTop: liIdx > 0 ? '9px' : 0,
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <ItemIcon size={13} color={iconColor} style={{ flexShrink: 0 }} />
                                <span>{item.label}</span>
                              </div>
                              {item.sublabel && (
                                <p style={{ fontSize: '11px', color: '#64748b', margin: '3px 0 0 19px', lineHeight: 1.4, fontWeight: 500 }}>
                                  {item.sublabel}
                                </p>
                              )}
                            </div>
                            <span
                              style={{
                                fontSize: '12.5px',
                                fontWeight: 800,
                                color: item.totalAmount < 0 ? '#059669' : '#0f172a',
                                whiteSpace: 'nowrap',
                                paddingTop: '1px',
                              }}
                            >
                              {formatMoney(curr, item.totalAmount)}
                            </span>
                          </div>
                        )
                      })}

                      {/* Per-card subtotal/tax shown only when comparing multiple mixed vehicle types */}
                      {isMultiTypeFleet && (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '8px', fontSize: '11.5px' }}>
                            <span style={{ fontWeight: 600, color: '#64748b' }}>Subtotal ({meta.count}× {v.type})</span>
                            <span style={{ fontWeight: 700, color: '#334155' }}>{formatMoney(curr, meta.netSubtotal)}</span>
                          </div>
                          {meta.taxAmount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px' }}>
                              <span style={{ fontWeight: 600, color: '#64748b' }}>{meta.taxLabel}</span>
                              <span style={{ fontWeight: 700, color: '#334155' }}>{formatMoney(curr, meta.taxAmount)}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Multi-Day Schedule Breakdown when > 1 Day */}
                    {meta.days > 1 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '2px' }}>
                        <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Daily Summary
                        </span>
                        {Array.from({ length: meta.days }).map((_, dayIdx) => {
                          const hasBreakdown = Array.isArray(v.dailyBreakdown) && v.dailyBreakdown.length > dayIdx
                          const dayTotalCost = hasBreakdown ? Number(v.dailyBreakdown[dayIdx]) : avgDailyRate
                          return (
                            <div
                              key={dayIdx}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '6px 10px',
                                background: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '7px',
                              }}
                            >
                              <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>Day {dayIdx + 1}</span>
                              <span style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a' }}>{formatMoney(curr, dayTotalCost)}</span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Requested Amenities */}
        {amenities.length > 0 && (
          <div style={{ marginBottom: '20px', paddingTop: '0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <h5 style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#0ea5e9', margin: 0 }}>
                Requested Amenities
              </h5>
            </div>
            <p style={{ fontSize: '10px', color: '#64748b', margin: '0 0 12px', padding: '8px 10px', background: '#f8fafc', borderRadius: '6px', borderLeft: '3px solid #3b82f6', lineHeight: 1.5 }}>
              <strong>Operational Policy:</strong> We only guarantee the vehicle itself and passenger capacity. The only specific requirement guaranteed at reservation is ADA accessibility (where applicable). Other onboard amenities are optional and depend on operating company fleet availability.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {amenities.map((am) => {
                const isWater = am.includes('Water')
                const isBaby = am.includes('Seat')
                const isVIP = am.includes('VIP')
                const Icon = isWater ? Droplets : isBaby ? Baby : isVIP ? ShieldCheck : Zap
                return (
                  <div key={am} style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'white', border: '1px solid #e0f2fe', borderRadius: '12px', padding: '10px 12px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#f0f9ff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Icon style={{ width: '15px', height: '15px', color: '#0284c7' }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a', margin: 0 }}>{am}</p>
                    </div>
                    <CheckCircle2 style={{ width: '16px', height: '16px', color: '#0284c7' }} />
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {adaRequired && (
          <div style={{ padding: '14px', borderRadius: '12px', background: '#eff6ff', border: '1px solid #bfdbfe', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <div style={{ width: '24px', height: '24px', borderRadius: '6px', background: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Users style={{ width: '12px', height: '12px', color: 'white' }} />
              </div>
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#1e40af', letterSpacing: '-0.3px' }}>100% ADA Guaranteed</span>
            </div>
            <p style={{ fontSize: '11px', color: '#1e3a8a', margin: 0, lineHeight: 1.5, fontWeight: 500 }}>
              {adaVehicleCount} ADA-compliant vehicle(s) strictly guaranteed for this trip. We exclusively match you with equipped vehicles.
            </p>
          </div>
        )}
      </div>

      {/* Pinned Static Footer containing Totals and Action Buttons */}
      <div style={{ flexShrink: 0, background: '#f8fafc', borderTop: '1px solid #e2e8f0', boxShadow: '0 -4px 16px rgba(0,0,0,0.02)', position: 'relative', zIndex: 40 }}>
        <div style={{ padding: '16px 20px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#475569', marginBottom: '6px' }}>
            <span>Subtotal</span>
            <span style={{ fontWeight: 700, color: '#1e293b' }}>{formatMoney(curr, totalNetSubtotal)}</span>
          </div>
          {totalTaxAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#475569', marginBottom: '6px' }}>
              <span>{primaryTaxLabel}</span>
              <span style={{ fontWeight: 700, color: '#1e293b' }}>{formatMoney(curr, totalTaxAmount)}</span>
            </div>
          )}
          <div style={{ borderTop: '1px dashed #cbd5e1', margin: '10px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '16px', color: '#0f172a', fontWeight: 900, marginBottom: '16px' }}>
            <span>Total</span>
            <span style={{ fontSize: '18px', letterSpacing: '-0.02em' }}>{formatMoney(curr, totalGrossPrice)}</span>
          </div>

          {/* Portal Target for Booking Buttons */}
          <div id="vehicle-details-footer-portal"></div>
        </div>
      </div>
    </div>
  )
}
