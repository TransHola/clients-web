import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { resolveVerifiedUserFromCookiesOrHeader } from "@/lib/auth/clientSession"
import {
  previewBookingPolicyOutcome,
  applyClientCreditAndGovernanceLedger,
} from "@/lib/client-policy-settlement"
import { buildBookedItinerarySnapshot } from "@/lib/itinerary-comparison"

export const dynamic = "force-dynamic"

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params
    const resolved = await resolveVerifiedUserFromCookiesOrHeader(
      request.cookies.getAll(),
      request.headers.get("authorization")
    )
    if (!resolved?.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }

    const body = await request.json()
    const requestId = String(body?.requestId || "").trim()
    const decision: "accept" | "reject" = body?.decision === "reject" ? "reject" : "accept"
    const decisionNote = String(body?.note || "").trim()

    if (!requestId) {
      return NextResponse.json({ error: "requestId is required" }, { status: 400 })
    }

    const admin = createAdminClient() as any
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)
    let bQuery = admin.from("bookings").select("*, booking_legs(id, leg_order, start_time, end_time)")
    bQuery = isUuid ? bQuery.eq("id", rawId) : bQuery.eq("booking_ref", rawId.toUpperCase())
    const { data: booking, error: fetchErr } = await bQuery.maybeSingle()

    if (fetchErr || !booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 })
    }

    const ownerId = booking.user_id || booking.customer_id
    if (ownerId && String(ownerId) !== String(resolved.user.id)) {
      return NextResponse.json({ error: "You can only approve changes on your own bookings." }, { status: 403 })
    }

    const { data: clientProf } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", resolved.user.id)
      .maybeSingle()

    const clientActorName = String(
      clientProf?.full_name ||
        resolved.user.user_metadata?.full_name ||
        resolved.user.email?.split("@")[0] ||
        "Registered Client"
    ).trim()

    const prevDetails =
      booking.booking_details && typeof booking.booking_details === "object"
        ? { ...booking.booking_details }
        : {}

    const requestsList: any[] = Array.isArray(prevDetails.operatorChangeRequests)
      ? [...prevDetails.operatorChangeRequests]
      : []

    const targetReq = requestsList.find((r) => r.id === requestId)
    if (!targetReq) {
      return NextResponse.json({ error: "Change request not found." }, { status: 404 })
    }
    if (targetReq.state !== "pending") {
      return NextResponse.json(
        { error: `This change request was already ${targetReq.state}${targetReq.decidedBy?.name ? ` by ${targetReq.decidedBy.name}` : ""}.` },
        { status: 400 }
      )
    }

    const nowIso = new Date().toISOString()
    const bookingRef = String(
      booking.booking_ref || prevDetails.ref || `TRN-${String(booking.id).slice(0, 6).toUpperCase()}`
    )
    const countryCode = String(booking.country_code || prevDetails.countryCode || "AE").toUpperCase()

    const decidedBy = {
      userId: resolved.user.id,
      name: clientActorName,
      role: "Client" as const,
      portal: "clients-web" as const,
      note: decisionNote || undefined,
    }

    const nextRequests = requestsList.map((r) =>
      r.id === requestId
        ? {
            ...r,
            state: decision === "accept" ? "accepted" : "rejected",
            decidedAt: nowIso,
            decidedBy,
          }
        : r
    )
    const stillHasPending = nextRequests.some((r) => r.state === "pending")

    const nextDetails: Record<string, any> = {
      ...prevDetails,
      operatorChangeRequests: nextRequests,
      hasPendingOperatorChanges: stillHasPending,
    }

    const dbPatch: Record<string, any> = {
      booking_details: nextDetails,
      updated_at: nowIso,
    }

    const patch = targetReq.proposedPatch || {}

    if (decision === "accept") {
      // Preserve immutable Booked Itinerary baseline before applying operational status/actual updates
      nextDetails.bookedItinerarySnapshot =
        prevDetails.bookedItinerarySnapshot || buildBookedItinerarySnapshot(booking, prevDetails)

      // Apply approved Operator patch atomically to live booking
      if (patch.status) {
        const nextStatus = String(patch.status).toLowerCase()
        dbPatch.status = nextStatus
        nextDetails.status = nextStatus

        try {
          const { data: stRow } = await admin
            .from("booking_statuses")
            .select("id")
            .eq("code", nextStatus)
            .maybeSingle()
          if (stRow?.id) dbPatch.status_id = stRow.id
        } catch {}

        if (["en_route", "arrived", "in_progress", "active"].includes(nextStatus) && !booking.started_at) {
          dbPatch.started_at = patch.actualStartAt || nowIso
          nextDetails.actualStartAt = patch.actualStartAt || prevDetails.actualStartAt || nowIso
        }
        if (nextStatus === "completed") {
          const resolvedEnd = patch.actualEndAt || booking.completed_at || nowIso
          dbPatch.completed_at = resolvedEnd
          nextDetails.actualEndAt = patch.actualEndAt || prevDetails.actualEndAt || resolvedEnd
          dbPatch.cancelled_at = null
        } else if (nextStatus === "cancelled" || nextStatus === "no_show") {
          dbPatch.cancelled_at = booking.cancelled_at || nowIso
          if (patch.releaseOperatorOnCancel) {
            dbPatch.assigned_operator_id = null
          }
          if (nextStatus === "no_show") {
            const { outcome } = await previewBookingPolicyOutcome({
              adminClient: admin,
              booking,
              eventType: "no_show",
            })
            const { creditVoucherId } = await applyClientCreditAndGovernanceLedger({
              adminClient: admin,
              ownerId: booking.user_id || booking.customer_id || resolved.user.id || null,
              booking,
              outcome,
            })
            nextDetails.policySettlement = {
              ...outcome,
              creditVoucherId,
              settledAt: nowIso,
              reason: "Confirmed Client No-Show Policy Settlement",
            }
          }
        }
      }

      if (patch.customStatusLabel !== undefined) {
        nextDetails.customStatusLabel = patch.customStatusLabel
        nextDetails.customStatusColor = patch.customStatusColor || "indigo"
        nextDetails.customStatusCategory = patch.customStatusCategory || null
      }

      if (patch.startDate) {
        nextDetails.startDate = patch.startDate
        dbPatch.start_date = patch.startDate
      }
      if (patch.startTime) {
        nextDetails.startTime = patch.startTime
      }
      if (patch.endDate) {
        nextDetails.endDate = patch.endDate
        nextDetails.estFinishDate = patch.endDate
        dbPatch.end_date = patch.endDate
      }
      if (patch.endTime) {
        nextDetails.endTime = patch.endTime
        nextDetails.estFinishTime = patch.endTime
      }
      if (patch.startIso) {
        dbPatch.scheduled_at = patch.startIso
        dbPatch.pickup_date = patch.startIso
        dbPatch.start_time = patch.startIso
      }
      if (patch.endIso) {
        dbPatch.end_time = patch.endIso
      }
      if (patch.actualStartAt !== undefined) {
        nextDetails.actualStartAt = patch.actualStartAt
        if (patch.actualStartAt) dbPatch.started_at = patch.actualStartAt
      }
      if (patch.actualEndAt !== undefined) {
        nextDetails.actualEndAt = patch.actualEndAt
        if (patch.actualEndAt) dbPatch.completed_at = patch.actualEndAt
      }
      if (Array.isArray(patch.actualStops)) {
        nextDetails.actualStops = patch.actualStops
      }
      if (patch.vehicleId) {
        dbPatch.vehicle_id = patch.vehicleId
        nextDetails.assignedVehicleId = patch.vehicleId
      }
      if (patch.driverId) {
        dbPatch.driver_id = patch.driverId
        nextDetails.assignedDriverId = patch.driverId
      }
      if (Array.isArray(patch.secondaryVehicleIds)) {
        nextDetails.secondaryVehicleIds = patch.secondaryVehicleIds
      }
      if (Array.isArray(patch.secondaryDriverIds)) {
        nextDetails.secondaryDriverIds = patch.secondaryDriverIds
      }
      if (patch.operatorAmendmentNote) {
        nextDetails.operatorAmendmentNote = patch.operatorAmendmentNote
      }

      // Sync manualStatusTimeline if timeline milestone or status/schedule changed
      const existingTimeline: any[] = Array.isArray(prevDetails.manualStatusTimeline)
        ? [...prevDetails.manualStatusTimeline]
        : []

      if (patch.timelineAction) {
        const { mode, entry } = patch.timelineAction
        let nextTl = [...existingTimeline]
        if (mode === "add") {
          nextTl = [
            {
              id: `st_${Date.now()}`,
              statusCode: String(entry?.statusCode || dbPatch.status || booking.status || "confirmed"),
              label: String(entry?.label || "Milestone").trim(),
              color: String(entry?.color || "indigo"),
              timestamp: entry?.timestamp || nowIso,
              note: String(entry?.note || "").trim(),
              actor: `${targetReq.requestedBy?.displayActor || "Operator"} (Approved by Client ${clientActorName})`,
            },
            ...nextTl,
          ]
        } else if (mode === "edit" && entry?.id) {
          nextTl = nextTl.map((it) => (it.id === entry.id ? { ...it, ...entry, editedAt: nowIso } : it))
        } else if (mode === "delete" && entry?.id) {
          nextTl = nextTl.filter((it) => it.id !== entry.id)
        }
        nextDetails.manualStatusTimeline = nextTl
      } else if (patch.status || patch.startIso || patch.endIso) {
        nextDetails.manualStatusTimeline = [
          {
            id: `st_${Date.now()}`,
            statusCode: String(dbPatch.status || booking.status || "confirmed"),
            label:
              patch.customStatusLabel ||
              String(dbPatch.status || booking.status || "confirmed")
                .replace(/_/g, " ")
                .toUpperCase(),
            color: patch.customStatusColor || "emerald",
            timestamp: nowIso,
            note: `Requested by ${targetReq.requestedBy?.displayActor || "Operator"} • Accepted by Client (${clientActorName})`,
            actor: `${targetReq.requestedBy?.displayActor || "Operator"} → Approved by ${clientActorName}`,
          },
          ...existingTimeline,
        ]
      }

      dbPatch.booking_details = nextDetails
    }

    const { error: updErr } = await admin.from("bookings").update(dbPatch).eq("id", booking.id)
    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    // Sync booking_legs if schedule accepted
    if (decision === "accept" && Array.isArray(booking.booking_legs) && booking.booking_legs.length > 0 && (patch.startIso || patch.endIso)) {
      try {
        const dayIdx = typeof patch.dayIdx === "number" ? patch.dayIdx : 0
        const sortedLegs = [...booking.booking_legs].sort((a: any, b: any) => (a.leg_order ?? 0) - (b.leg_order ?? 0))
        const targetLeg = sortedLegs[dayIdx] || sortedLegs[0]
        if (targetLeg?.id) {
          await admin
            .from("booking_legs")
            .update({
              ...(patch.startIso ? { start_time: patch.startIso } : {}),
              ...(patch.endIso ? { end_time: patch.endIso } : {}),
            })
            .eq("id", targetLeg.id)
        }
      } catch {}
    }

    const changesLabelList = Array.isArray(targetReq.changes)
      ? targetReq.changes.map((c: any) => c.label).join(", ")
      : "Trip Update"
    const requestedByActor = targetReq.requestedBy?.displayActor || "Fleet Operator"

    // Record Immutable Audit Log with BOTH requester AND approver/decliner identity
    await admin
      .from("audit_logs")
      .insert({
        action: decision === "accept" ? "OPERATOR_CHANGE_ACCEPTED" : "OPERATOR_CHANGE_REJECTED",
        actor: clientActorName,
        actor_name: clientActorName,
        user_id: resolved.user.id,
        company_id: targetReq.requestedBy?.companyId || booking.assigned_operator_id || null,
        country: countryCode,
        platform: "clients-web",
        entity_type: "bookings",
        entity_id: booking.id,
        target_id: booking.id,
        status: decision === "accept" ? "success" : "warning",
        detail:
          decision === "accept"
            ? `Client ${clientActorName} ACCEPTED operator change requested by ${requestedByActor} (${changesLabelList}).${decisionNote ? ` Note: "${decisionNote}"` : ""}`
            : `Client ${clientActorName} DECLINED operator change requested by ${requestedByActor} (${changesLabelList}).${decisionNote ? ` Reason: "${decisionNote}"` : ""}`,
        metadata: {
          booking_id: booking.id,
          id: booking.id,
          booking_ref: bookingRef,
          actor_name: clientActorName,
          actor_role: "Client",
          actor_portal: "clients-web",
          request_id: requestId,
          requested_by: requestedByActor,
          decided_by: `${clientActorName} (Client)`,
          decision: decision === "accept" ? "accepted" : "rejected",
          decision_note: decisionNote || null,
          changes: targetReq.changes || [],
        },
      })
      .catch(() => {})

    // Notify Assigned Operator immediately!
    const targetOperatorId = targetReq.requestedBy?.companyId || booking.assigned_operator_id
    if (targetOperatorId) {
      await admin
        .from("operator_notifications")
        .insert({
          operator_id: targetOperatorId,
          operator_name: `Trip #${bookingRef}`,
          type: decision === "accept" ? "change_request_accepted" : "change_request_rejected",
          status: "pending",
          read: false,
          payload: {
            title:
              decision === "accept"
                ? `Trip #${bookingRef} Change Accepted by Client`
                : `Trip #${bookingRef} Change Declined by Client`,
            message:
              decision === "accept"
                ? `${clientActorName} accepted your proposed update (${changesLabelList}). Changes are now live.`
                : `${clientActorName} declined your proposed update (${changesLabelList}).${decisionNote ? ` Note: "${decisionNote}"` : ""}`,
            booking_id: booking.id,
            booking_ref: bookingRef,
            action_url: `/bookings/${booking.id}`,
          },
        })
        .catch(() => {})
    }

    return NextResponse.json({
      success: true,
      decision: decision === "accept" ? "accepted" : "rejected",
      decidedBy,
      operatorChangeRequests: nextRequests,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to process operator change decision" },
      { status: 500 }
    )
  }
}
