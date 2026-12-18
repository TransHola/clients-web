"use client"

import { useCallback, useEffect, useState } from "react"
import {
  Star,
  ShieldCheck,
  Clock,
  Sparkles,
  Bus,
  CheckCircle2,
  Lock,
  Loader2,
  ThumbsUp,
  ThumbsDown,
  Pencil,
  Send,
  UserCheck,
  Navigation,
  MessageSquareHeart,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

interface ClientTripReviewCardProps {
  bookingId: string
  bookingRef: string
  clientName?: string
  driverName?: string
  vehicleName?: string
}

const CLIENT_DIMENSIONS = [
  {
    key: "punctualityRating",
    dbKey: "punctuality_rating",
    label: "Punctuality & On-Time Pickup",
    sub: "Curbside staging, departure adherence & intermediate stop timing",
    icon: Clock,
  },
  {
    key: "professionalismRating",
    dbKey: "professionalism_rating",
    label: "Chauffeur Professionalism & Courtesy",
    sub: "Hospitality, dress code, luggage assistance & helpfulness",
    icon: UserCheck,
  },
  {
    key: "drivingSafetyRating",
    dbKey: "driving_safety_rating",
    label: "Safe & Smooth Driving",
    sub: "Defensive driving, smooth braking, speed compliance & route knowledge",
    icon: Navigation,
  },
  {
    key: "cleanlinessRating",
    dbKey: "cleanliness_rating",
    label: "Cabin Cleanliness & AC Comfort",
    sub: "Interior spotless presentation, fresh climate control & seating",
    icon: Sparkles,
  },
  {
    key: "vehicleConditionRating",
    dbKey: "vehicle_condition_rating",
    label: "Vehicle Condition & Class Accuracy",
    sub: "Mechanical smoothness, amenities & exact match to reserved fleet class",
    icon: Bus,
  },
  {
    key: "operatorServiceRating",
    dbKey: "operator_service_rating",
    label: "Operator Dispatch & Coordination",
    sub: "Pre-trip readiness, dispatch responsiveness & itinerary execution",
    icon: ShieldCheck,
  },
] as const

const POSITIVE_TAGS = [
  "Spotless Cabin",
  "5-Star Chauffeur",
  "Early Curbside Arrival",
  "Smooth & Safe Driving",
  "Cold AC & Comfort",
  "Great Multi-Stop Coordination",
]

const ISSUE_TAGS = [
  "Late Pickup",
  "Rough Driving",
  "Cabin Cleanliness Issue",
  "AC / Comfort Issue",
  "Vehicle Class Mismatch",
  "Slow Dispatch Communication",
]

function snapQuarterStar(v: number): number {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return 5
  return Number(Math.max(0.25, Math.min(5, Math.round(n * 4) / 4)).toFixed(2))
}

function formatStarScore(v: number): string {
  const q = snapQuarterStar(v)
  const frac = Math.round((q - Math.floor(q)) * 100)
  if (frac === 25 || frac === 75) return q.toFixed(2)
  return q.toFixed(1)
}

function StarRow({
  value,
  onChange,
  onPreviewChange,
  readOnly = false,
  size = "md",
  showFractionBar = false,
}: {
  value: number
  onChange?: (val: number) => void
  onPreviewChange?: (val: number | null) => void
  readOnly?: boolean
  size?: "sm" | "md" | "lg"
  showFractionBar?: boolean
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const cleanValue = snapQuarterStar(value)
  const display = hovered !== null ? hovered : cleanValue
  const iconCls =
    size === "lg" ? "h-7 w-7" : size === "sm" ? "h-4 w-4" : "h-5 w-5"

  const resolveQuarterFromPointer = (starIndexOneBased: number, e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const relX = Math.max(0.01, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
    const quarter = Math.ceil(relX * 4) / 4
    return snapQuarterStar(starIndexOneBased - 1 + quarter)
  }

  const updatePreview = (next: number | null) => {
    setHovered(next)
    onPreviewChange?.(next)
  }

  const commit = (next: number) => {
    const snapped = snapQuarterStar(next)
    updatePreview(null)
    onChange?.(snapped)
  }

  const activeFraction = Number((display - Math.floor(display)).toFixed(2))

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <div
        className="inline-flex items-center gap-0.5"
        onMouseLeave={() => !readOnly && updatePreview(null)}
      >
        {!readOnly && (
          <button
            type="button"
            onClick={() => commit(cleanValue - 0.25)}
            disabled={cleanValue <= 0.25}
            title="Decrease by 0.25 stars"
            aria-label="Decrease rating by 0.25"
            className="mr-1 h-6 w-6 rounded-md border border-amber-300/80 bg-white/90 hover:bg-amber-100 text-amber-900 font-black text-xs inline-flex items-center justify-center transition-colors disabled:opacity-35 cursor-pointer"
          >
            −
          </button>
        )}

        {[1, 2, 3, 4, 5].map((n) => {
          const fillRatio = Math.max(0, Math.min(1, display - (n - 1)))
          const fillPct = Math.round(fillRatio * 4) * 25

          if (readOnly) {
            return (
              <span key={n} className="relative inline-flex">
                <Star className={`${iconCls} text-slate-200 fill-slate-100`} />
                {fillPct > 0 && (
                  <span
                    className="absolute inset-y-0 left-0 overflow-hidden pointer-events-none"
                    style={{ width: `${fillPct}%` }}
                  >
                    <Star className={`${iconCls} text-amber-500 fill-amber-400`} />
                  </span>
                )}
              </span>
            )
          }

          return (
            <button
              key={n}
              type="button"
              onMouseMove={(e) => updatePreview(resolveQuarterFromPointer(n, e))}
              onClick={(e) => commit(resolveQuarterFromPointer(n, e))}
              aria-label={`Rate up to ${n} out of 5 stars`}
              className="relative p-0.5 rounded-md transition-transform hover:scale-110 focus:outline-none cursor-pointer"
            >
              <Star className={`${iconCls} text-slate-300 fill-slate-200/70`} />
              {fillPct > 0 && (
                <span
                  className="absolute inset-y-0.5 left-0.5 overflow-hidden pointer-events-none"
                  style={{ width: `calc((100% - 4px) * ${fillPct / 100})` }}
                >
                  <Star className={`${iconCls} text-amber-500 fill-amber-400`} />
                </span>
              )}
            </button>
          )
        })}

        {!readOnly && (
          <button
            type="button"
            onClick={() => commit(cleanValue + 0.25)}
            disabled={cleanValue >= 5}
            title="Increase by 0.25 stars"
            aria-label="Increase rating by 0.25"
            className="ml-1 h-6 w-6 rounded-md border border-amber-300/80 bg-white/90 hover:bg-amber-100 text-amber-900 font-black text-xs inline-flex items-center justify-center transition-colors disabled:opacity-35 cursor-pointer"
          >
            +
          </button>
        )}
      </div>

      {!readOnly && showFractionBar && (
        <div className="inline-flex items-center rounded-lg border border-amber-300/70 bg-white/90 p-0.5 gap-0.5">
          {([0, 0.25, 0.5, 0.75] as const).map((frac) => {
            const label = frac === 0 ? ".0" : frac === 0.5 ? ".5" : String(frac).slice(1)
            const isActive = activeFraction === frac
            return (
              <button
                key={frac}
                type="button"
                onClick={() => {
                  let base = Math.floor(cleanValue)
                  if (base >= 5 && frac > 0) base = 4
                  if (base <= 0 && frac === 0) base = 1
                  commit(base + frac)
                }}
                className={`px-1.5 py-0.5 rounded text-[10.5px] font-black font-mono transition-colors cursor-pointer ${
                  isActive
                    ? "bg-amber-500 text-white shadow-2xs"
                    : "text-amber-900/75 hover:bg-amber-100"
                }`}
                title={`Set ${label} fractional star`}
              >
                {label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function ClientTripReviewCard({
  bookingId,
  bookingRef,
  clientName,
  driverName,
  vehicleName,
}: ClientTripReviewCardProps) {
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const [clientReview, setClientReview] = useState<any | null>(null)
  const [driverReview, setDriverReview] = useState<any | null>(null)
  const [doubleBlindLocked, setDoubleBlindLocked] = useState(false)
  const [counterpartySubmitted, setCounterpartySubmitted] = useState(false)

  const [overallRating, setOverallRating] = useState(5)
  const [overallPreview, setOverallPreview] = useState<number | null>(null)
  const [dimensionPreviews, setDimensionPreviews] = useState<Record<string, number | null>>({})
  const [dimensions, setDimensions] = useState<Record<string, number>>({
    punctualityRating: 5,
    professionalismRating: 5,
    drivingSafetyRating: 5,
    cleanlinessRating: 5,
    vehicleConditionRating: 5,
    operatorServiceRating: 5,
  })
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "Spotless Cabin",
    "5-Star Chauffeur",
    "Smooth & Safe Driving",
  ])
  const [wouldRepeat, setWouldRepeat] = useState(true)
  const [comment, setComment] = useState("")

  const hydrateFromExisting = useCallback((existing: any) => {
    if (!existing) return
    setOverallRating(Number(existing.overall_rating) || 5)
    setDimensions({
      punctualityRating: Number(existing.punctuality_rating) || 5,
      professionalismRating: Number(existing.professionalism_rating) || 5,
      drivingSafetyRating: Number(existing.driving_safety_rating) || 5,
      cleanlinessRating: Number(existing.cleanliness_rating) || 5,
      vehicleConditionRating: Number(existing.vehicle_condition_rating) || 5,
      operatorServiceRating: Number(existing.operator_service_rating) || 5,
    })
    setSelectedTags(Array.isArray(existing.tags) ? existing.tags : [])
    setWouldRepeat(existing.would_repeat !== false)
    setComment(existing.comment || "")
  }, [])

  const loadReviews = useCallback(async () => {
    if (!bookingId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/trip-reviews?bookingId=${encodeURIComponent(bookingId)}`, {
        cache: "no-store",
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json) {
        setClientReview(json.clientReview || null)
        setDriverReview(json.driverReview || null)
        setDoubleBlindLocked(Boolean(json.doubleBlindLocked))
        setCounterpartySubmitted(Boolean(json.counterpartySubmitted))
        if (json.clientReview) {
          hydrateFromExisting(json.clientReview)
          setIsEditing(false)
        } else {
          setIsEditing(true)
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false)
    }
  }, [bookingId, hydrateFromExisting])

  useEffect(() => {
    loadReviews()
  }, [loadReviews])

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    )
  }

  const handleSubmit = async () => {
    setSubmitting(true)
    setErrorMsg(null)
    setSuccessMsg(null)
    try {
      const res = await fetch("/api/trip-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId,
          reviewerName: clientName,
          overallRating,
          ...dimensions,
          tags: selectedTags,
          wouldRepeat,
          comment: comment.trim(),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json?.error || "Unable to save review")
      }
      setSuccessMsg("Thank you! Your verified 360° trip review has been recorded.")
      await loadReviews()
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to submit review")
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <Card className="rounded-3xl border border-border/80 shadow-xs">
        <CardContent className="p-10 flex items-center justify-center gap-3 text-sm font-semibold text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading Verified 360° Trip Review Concierge...
        </CardContent>
      </Card>
    )
  }

  return (
    <div id="trip-review" className="space-y-6">
      {/* Double-Blind Counterparty Notification Banner */}
      {doubleBlindLocked && !clientReview && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-black text-indigo-950">
              Your Assigned Chauffeur Has Already Reviewed Trip #{bookingRef}
            </h4>
            <p className="text-xs text-indigo-900/80 mt-0.5 leading-relaxed">
              To guarantee 100% unbiased double-blind fairness, both sides remain sealed until you submit your trip rating below. Once submitted, the chauffeur&apos;s feedback unlocks immediately.
            </p>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* LEFT / MAIN: Client -> Chauffeur, Vehicle & Operator 360° Review */}
        <div className="lg:col-span-8">
          <Card className="rounded-3xl border border-border/80 shadow-xs overflow-hidden">
            <CardHeader className="bg-muted/20 border-b border-border/60 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600">
                    <MessageSquareHeart className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <CardTitle className="font-black text-base">
                        Your 360° Trip, Chauffeur &amp; Vehicle Review
                      </CardTitle>
                      <Badge
                        variant="outline"
                        className="text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border-emerald-200"
                      >
                        Verified Passenger • #{bookingRef}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs pt-0.5">
                      Rate punctuality, chauffeur professionalism, driving safety, cabin cleanliness, vehicle condition &amp; operator coordination
                      {driverName ? ` • Chauffeur: ${driverName}` : ""}
                      {vehicleName ? ` • Fleet: ${vehicleName}` : ""}
                    </CardDescription>
                  </div>
                </div>

                {clientReview && !isEditing && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSuccessMsg(null)
                      setIsEditing(true)
                    }}
                    className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Update Review
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-6 space-y-6">
              {successMsg && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 flex items-center gap-2.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                  {errorMsg}
                </div>
              )}

              {/* READ-ONLY PREVIEW VIEW WHEN SUBMITTED */}
              {clientReview && !isEditing ? (
                <div className="space-y-5">
                  <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/70 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-amber-800/80 block">
                        Overall Experience Score
                      </span>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-3xl font-black text-slate-900">
                          {formatStarScore(Number(clientReview.overall_rating) || 5)}
                        </span>
                        <StarRow value={Number(clientReview.overall_rating) || 5} readOnly size="md" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        className={`text-xs font-bold px-3 py-1 ${
                          clientReview.would_repeat !== false
                            ? "bg-emerald-600 text-white"
                            : "bg-rose-600 text-white"
                        }`}
                      >
                        {clientReview.would_repeat !== false
                          ? "✓ Would Book Again"
                          : "✕ Would Not Book Again"}
                      </Badge>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    {CLIENT_DIMENSIONS.map((dim) => {
                      const Icon = dim.icon
                      const score = Number(clientReview[dim.dbKey]) || Number(clientReview.overall_rating) || 5
                      return (
                        <div
                          key={dim.key}
                          className="p-3.5 rounded-2xl border border-border/70 bg-muted/20 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-8 w-8 rounded-xl bg-background border flex items-center justify-center text-primary shrink-0">
                              <Icon className="h-4 w-4" />
                            </div>
                            <span className="text-xs font-bold text-foreground truncate">
                              {dim.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <StarRow value={score} readOnly size="sm" />
                            <span className="text-xs font-black font-mono text-slate-700 min-w-[2.6rem] text-right">
                              {formatStarScore(score)}★
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {Array.isArray(clientReview.tags) && clientReview.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {clientReview.tags.map((tag: string) => (
                        <span
                          key={tag}
                          className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {clientReview.comment && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                        Written Trip Remarks
                      </span>
                      <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                        &ldquo;{clientReview.comment}&rdquo;
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                /* INTERACTIVE 360° REVIEW FORM */
                <div className="space-y-6">
                  {/* Overall Star Rating */}
                  <div className="p-5 rounded-2xl bg-gradient-to-r from-amber-50/80 via-orange-50/40 to-background border border-amber-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-amber-800 block">
                        1. Overall Trip Experience
                      </span>
                      <h4 className="text-base font-black text-slate-900 mt-0.5">
                        How was your overall journey on Trip #{bookingRef}?
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <StarRow
                        value={overallRating}
                        onChange={setOverallRating}
                        onPreviewChange={setOverallPreview}
                        size="lg"
                        showFractionBar
                      />
                      <span className="text-xl font-black text-amber-700 font-mono min-w-[3.4rem] text-right">
                        {formatStarScore(overallPreview ?? overallRating)}
                      </span>
                    </div>
                  </div>

                  {/* 6 Granular Quality Dimensions */}
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-3">
                      2. Service, Safety, Cleanliness &amp; Fleet Quality Breakdown
                    </span>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {CLIENT_DIMENSIONS.map((dim) => {
                        const Icon = dim.icon
                        const val = dimensions[dim.key] ?? 5
                        const liveDimVal = dimensionPreviews[dim.key] ?? val
                        return (
                          <div
                            key={dim.key}
                            className="p-3.5 rounded-2xl border border-border/80 bg-muted/15 hover:bg-muted/30 transition-colors space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                  <Icon className="h-3.5 w-3.5" />
                                </div>
                                <div>
                                  <p className="text-xs font-black text-foreground leading-tight">
                                    {dim.label}
                                  </p>
                                  <p className="text-[10.5px] text-muted-foreground leading-snug mt-0.5">
                                    {dim.sub}
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-border/50">
                              <StarRow
                                value={val}
                                onPreviewChange={(p) =>
                                  setDimensionPreviews((prev) => ({ ...prev, [dim.key]: p }))
                                }
                                onChange={(next) => {
                                  setDimensions((prev) => {
                                    const updated = { ...prev, [dim.key]: next }
                                    const vals = CLIENT_DIMENSIONS.map((d) => updated[d.key] ?? 5)
                                    const mean = vals.reduce((a, b) => a + b, 0) / vals.length
                                    setOverallRating(snapQuarterStar(mean))
                                    return updated
                                  })
                                }}
                                size="sm"
                                showFractionBar
                              />
                              <span className="text-xs font-mono font-black text-slate-700 min-w-[4.1rem] text-right">
                                {formatStarScore(liveDimVal)} / 5
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Quick Highlight & Feedback Tags */}
                  <div className="space-y-2.5">
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">
                      3. Quick Highlights &amp; Observations (Optional)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {POSITIVE_TAGS.map((tag) => {
                        const active = selectedTags.includes(tag)
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                              active
                                ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                                : "bg-background text-foreground border-border hover:border-emerald-400"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {tag}
                          </button>
                        )
                      })}
                      {ISSUE_TAGS.map((tag) => {
                        const active = selectedTags.includes(tag)
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                              active
                                ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                                : "bg-background text-muted-foreground border-border hover:border-rose-300"
                            }`}
                          >
                            {active ? "⚠ " : ""}
                            {tag}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Would Repeat Toggle + Written Comment */}
                  <div className="grid sm:grid-cols-12 gap-4 items-start">
                    <div className="sm:col-span-5 p-3.5 rounded-2xl border border-border/80 bg-muted/20 space-y-2">
                      <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">
                        4. Future Preference
                      </span>
                      <p className="text-xs font-bold text-foreground">
                        Would you travel with this chauffeur &amp; fleet operator again?
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setWouldRepeat(true)}
                          className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                            wouldRepeat
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-background text-foreground border-border"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setWouldRepeat(false)}
                          className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                            !wouldRepeat
                              ? "bg-rose-600 text-white border-rose-600"
                              : "bg-background text-foreground border-border"
                          }`}
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                          No
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-7 space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">
                        5. Written Review for Chauffeur &amp; Operator (Optional)
                      </label>
                      <textarea
                        rows={4}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Share details on punctuality, driving comfort, vehicle cleanliness, or special shout-outs for your chauffeur..."
                        className="w-full rounded-2xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/60">
                    {clientReview && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          hydrateFromExisting(clientReview)
                          setIsEditing(false)
                        }}
                        disabled={submitting}
                        className="rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      type="button"
                      onClick={handleSubmit}
                      disabled={submitting}
                      className="rounded-xl font-black text-xs px-5 gap-2 cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      {clientReview ? "Save Updated Review" : "Submit Verified 360° Review"}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Driver / Operator -> Client Review Card (Double-Blind Protected) */}
        <div className="lg:col-span-4">
          <Card className="rounded-3xl border border-border/80 shadow-xs overflow-hidden h-full">
            <CardHeader className="bg-muted/20 border-b border-border/60 pb-4">
              <CardTitle className="font-black text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Chauffeur&apos;s Trip Feedback
              </CardTitle>
              <CardDescription className="text-xs">
                Bilateral passenger courtesy &amp; boarding punctuality rating from your assigned chauffeur.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5">
              {driverReview ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/70 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 block">
                        Passenger Group Rating
                      </span>
                      <p className="text-2xl font-black text-slate-900 mt-0.5">
                        {formatStarScore(Number(driverReview.overall_rating) || 5)} / 5.0
                      </p>
                    </div>
                    <StarRow value={Number(driverReview.overall_rating) || 5} readOnly size="sm" />
                  </div>

                  <div className="space-y-2 text-xs">
                    {[
                      { label: "Boarding & Stop Punctuality", val: driverReview.punctuality_rating },
                      { label: "Passenger Courtesy & Respect", val: driverReview.behavior_rating },
                      { label: "Cabin Care & Cleanliness", val: driverReview.cleanliness_rating },
                      { label: "Pickup Communication", val: driverReview.communication_rating },
                    ].map((row) =>
                      row.val ? (
                        <div
                          key={row.label}
                          className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-b-0"
                        >
                          <span className="font-semibold text-muted-foreground">{row.label}</span>
                          <span className="font-black text-foreground">{formatStarScore(Number(row.val))} ★</span>
                        </div>
                      ) : null
                    )}
                  </div>

                  {Array.isArray(driverReview.tags) && driverReview.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {driverReview.tags.map((t: string) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100/70 text-emerald-900 border border-emerald-200"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {driverReview.comment && (
                    <p className="text-xs italic text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      &ldquo;{driverReview.comment}&rdquo;
                    </p>
                  )}
                </div>
              ) : doubleBlindLocked || counterpartySubmitted ? (
                <div className="p-5 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 text-center space-y-2">
                  <Lock className="h-6 w-6 text-indigo-600 mx-auto" />
                  <p className="text-xs font-black text-indigo-950">
                    Sealed Under Double-Blind Fairness
                  </p>
                  <p className="text-[11px] text-indigo-900/80 leading-relaxed">
                    Your chauffeur has already submitted their rating. Submit your review on the left to unlock their feedback immediately.
                  </p>
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-muted/30 border border-dashed border-border text-center space-y-2">
                  <Clock className="h-6 w-6 text-muted-foreground mx-auto" />
                  <p className="text-xs font-bold text-foreground">
                    Awaiting Chauffeur Feedback
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Vera (our Review Concierge) has sent a 1-tap trip review link to your assigned chauffeur and fleet operator.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
