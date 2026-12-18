import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { resolveVerifiedUserFromCookiesOrHeader } from "@/lib/auth/clientSession"

export const dynamic = "force-dynamic"

const SUPERADMIN_INTERNAL_URL =
  process.env.SUPERADMIN_INTERNAL_URL ||
  (process.env.KUBERNETES_SERVICE_HOST ? "http://superadmin-service:80" : "http://localhost:3005")

export async function GET(request: NextRequest) {
  const bookingId = String(request.nextUrl.searchParams.get("bookingId") || "").trim()
  if (!bookingId) {
    return NextResponse.json({ error: "bookingId is required" }, { status: 400 })
  }

  // Primary path: delegate to SuperAdmin Bilateral Review Engine (<= 2.5s SLA)
  try {
    const res = await fetch(
      `${SUPERADMIN_INTERNAL_URL}/api/ai-agents/trip-reviews?bookingId=${encodeURIComponent(bookingId)}&viewer=client`,
      {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
      }
    )
    if (res.ok) {
      const json = await res.json()
      return NextResponse.json(json)
    }
  } catch {
    // Fall through to resilient direct Postgres read
  }

  // Resilient direct Postgres fallback
  try {
    const admin = (await createAdminClient()) as any
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)
    let bQuery = admin.from("bookings").select("id, booking_ref")
    bQuery = isUuid ? bQuery.eq("id", bookingId) : bQuery.eq("booking_ref", bookingId.toUpperCase())
    const { data: booking } = await bQuery.maybeSingle()
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 })
    }

    const { data: rows } = await admin
      .from("trip_bilateral_reviews")
      .select("*")
      .eq("booking_id", booking.id)

    const clientReview = (rows || []).find((r: any) => r.reviewer_side === "client_to_operator") || null
    const driverReview = (rows || []).find((r: any) => r.reviewer_side === "driver_to_client") || null

    return NextResponse.json({
      success: true,
      bookingId: booking.id,
      bookingRef: booking.booking_ref || booking.id,
      doubleBlindLocked: Boolean(driverReview && !clientReview),
      clientReview,
      driverReview: clientReview ? driverReview : null,
      counterpartySubmitted: Boolean(driverReview),
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load trip review" },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}))
    const bookingId = String(body?.bookingId || "").trim()
    if (!bookingId) {
      return NextResponse.json({ error: "bookingId is required" }, { status: 400 })
    }

    let verifiedName: string | undefined
    try {
      const verified = await resolveVerifiedUserFromCookiesOrHeader(
        request.cookies.getAll(),
        request.headers.get("authorization")
      )
      if (verified?.user) {
        verifiedName =
          String(
            verified.user.user_metadata?.full_name ||
              [verified.user.user_metadata?.first_name, verified.user.user_metadata?.last_name]
                .filter(Boolean)
                .join(" ") ||
              verified.user.email?.split("@")[0] ||
              ""
          ).trim() || undefined
      }
    } catch {}

    const payload = {
      ...body,
      bookingId,
      reviewerSide: "client_to_operator",
      reviewerName: body?.reviewerName || verifiedName || "Client Passenger",
      submittedVia: "client_portal",
    }

    // Primary path: SuperAdmin Bilateral Review & Reputation Triage Engine (<= 2.8s SLA)
    try {
      const res = await fetch(`${SUPERADMIN_INTERNAL_URL}/api/ai-agents/trip-reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(2800),
      })
      if (res.ok) {
        const json = await res.json()
        return NextResponse.json(json)
      }
    } catch {
      // Fall through to resilient direct Postgres upsert
    }

    const admin = (await createAdminClient()) as any
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)
    let bQuery = admin
      .from("bookings")
      .select("id, booking_ref, user_id, customer_id, company_id, assigned_operator_id, driver_id, vehicle_id")
    bQuery = isUuid ? bQuery.eq("id", bookingId) : bQuery.eq("booking_ref", bookingId.toUpperCase())
    const { data: booking } = await bQuery.maybeSingle()
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 })
    }

    const clamp = (v: unknown) => {
      const n = Number(v)
      const val = Number.isFinite(n) && n > 0 ? n : 5
      return Number(Math.max(0.25, Math.min(5, Math.round(val * 4) / 4)).toFixed(2))
    }
    const overall = clamp(payload.overallRating)
    const row = {
      booking_id: booking.id,
      booking_ref: booking.booking_ref || booking.id,
      reviewer_side: "client_to_operator",
      client_user_id: booking.user_id || booking.customer_id || null,
      reviewer_name: payload.reviewerName,
      company_id: booking.assigned_operator_id || booking.company_id || null,
      driver_id: booking.driver_id || null,
      vehicle_id: booking.vehicle_id || null,
      overall_rating: overall,
      punctuality_rating: clamp(payload.punctualityRating),
      professionalism_rating: clamp(payload.professionalismRating),
      driving_safety_rating: clamp(payload.drivingSafetyRating),
      cleanliness_rating: clamp(payload.cleanlinessRating),
      vehicle_condition_rating: clamp(payload.vehicleConditionRating),
      operator_service_rating: clamp(payload.operatorServiceRating),
      would_repeat: payload.wouldRepeat !== false,
      tags: Array.isArray(payload.tags) ? payload.tags.slice(0, 12) : [],
      comment: payload.comment ? String(payload.comment).trim().slice(0, 2000) : null,
      flagged_for_superadmin: overall <= 2,
      submitted_via: "client_portal",
      updated_at: new Date().toISOString(),
    }

    const { data: saved, error } = await admin
      .from("trip_bilateral_reviews")
      .upsert(row, { onConflict: "booking_id,reviewer_side" })
      .select("*")
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, review: saved })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to submit trip review" },
      { status: 500 }
    )
  }
}
