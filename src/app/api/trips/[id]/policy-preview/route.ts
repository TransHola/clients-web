import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { resolveVerifiedUserFromCookiesOrHeader } from "@/lib/auth/clientSession"
import { previewBookingPolicyOutcome } from "@/lib/client-policy-settlement"

export const dynamic = "force-dynamic"

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await context.params
        const cleanId = String(id || "").trim()
        if (!cleanId) {
            return NextResponse.json({ error: "Booking ID required" }, { status: 400 })
        }

        const resolved = await resolveVerifiedUserFromCookiesOrHeader(
            request.cookies.getAll(),
            request.headers.get("authorization")
        )
        const userId = resolved?.user?.id || null

        const adminClient = createAdminClient()
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)
        const query = (adminClient as any).from("bookings").select("*")
        const { data: booking, error } = await (isUuid
            ? query.eq("id", cleanId)
            : query.eq("booking_ref", cleanId.toUpperCase())
        ).maybeSingle()

        if (error || !booking) {
            return NextResponse.json({ error: "Booking not found" }, { status: 404 })
        }

        const { outcome, minutesBeforeStart } = await previewBookingPolicyOutcome({
            adminClient,
            booking,
            eventType: "cancellation",
        })

        let activeWalletCredits: any[] = []
        const ownerId = booking.user_id || booking.customer_id || userId
        if (ownerId) {
            try {
                const { data: prof } = await (adminClient as any)
                    .from("profiles")
                    .select("preferences")
                    .eq("id", ownerId)
                    .maybeSingle()
                const rawCredits = Array.isArray(prof?.preferences?.walletCredits)
                    ? prof.preferences.walletCredits
                    : []
                const nowMs = Date.now()
                activeWalletCredits = rawCredits.filter((c: any) => {
                    if (c?.status !== "active" || Number(c?.remainingAmount ?? c?.amount ?? 0) <= 0)
                        return false
                    if (!c?.expiresAt) return true
                    return new Date(c.expiresAt).getTime() > nowMs
                })
            } catch {}
        }

        return NextResponse.json(
            {
                bookingId: booking.id,
                bookingRef: booking.booking_ref,
                currency: String(booking.currency || "AED").toUpperCase(),
                minutesBeforeStart,
                cancellationPreview: outcome,
                existingSettlement: booking.booking_details?.policySettlement || null,
                activeWalletCredits,
            },
            { status: 200 }
        )
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to evaluate cancellation policy" },
            { status: 500 }
        )
    }
}
