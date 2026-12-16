"use client"

import React, { useEffect, useState, useMemo } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { ReceiptModal } from "@/components/booking/receipt-modal"
import { AirlineBoardingPass } from "@/components/booking/airline-boarding-pass"
import { resolveTripSchedule } from "@/lib/schedule-utils"
import { computeOptionPricingBreakdown } from "@/lib/additional-services-pricing"

function formatTripTypeLabel(rawType?: string | null): string {
  const t = String(rawType || "oneway").toLowerCase().replace(/[_\s]+/g, "-")
  if (t.includes("multi")) return "Multi-Day Charter"
  if (t.includes("round")) return "Round-Trip Charter"
  if (t.includes("shuttle")) return "Shuttle Service"
  return "One-Way Charter"
}

export default function BookingSuccessPage() {
  const { id } = useParams()
  const router = useRouter()
  const [booking, setBooking] = useState<any>(null)
  const [sessionUserName, setSessionUserName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showReceipt, setShowReceipt] = useState(false)

  const supabase = useMemo(() => createClient(), [])

  useEffect(() => {
    let active = true
    async function fetchBooking() {
      if (!id) return
      let record: any = null
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        const headers: Record<string, string> = {}
        if (session?.access_token) {
          headers["Authorization"] = `Bearer ${session.access_token}`
        }
        const metaName =
          session?.user?.user_metadata?.full_name ||
          session?.user?.user_metadata?.name ||
          session?.user?.email?.split("@")[0] ||
          null
        if (active && metaName) setSessionUserName(metaName)

        const rawParam = String(id).trim()
        const res = await fetch(`/api/client-records?id=${encodeURIComponent(rawParam)}`, {
          credentials: "include",
          headers,
          cache: "no-store",
        })
        const json = await res.json().catch(() => null)
        if (json?.found && json?.record) {
          record = json.record
        }
      } catch {}

      if (!record) {
        const rawParam = String(id).trim()
        const isUuid = /^[0-9a-f-]{36}$/i.test(rawParam)
        const { data } = await supabase
          .from("bookings")
          .select("*")
          .eq(isUuid ? "id" : "booking_ref", isUuid ? rawParam : rawParam.toUpperCase())
          .maybeSingle()
        if (data) record = data
      }

      if (active) {
        if (record) setBooking(record)
        setLoading(false)
      }
    }
    fetchBooking()
    return () => {
      active = false
    }
  }, [id, supabase])

  const details = booking?.booking_details || {}
  const ref =
    booking?.booking_ref ||
    details?.ref ||
    (id ? `TRN-${String(id).substring(0, 8).toUpperCase()}` : "TRN-CONFIRMED")
  const amendmentRef =
    details?.latestAmendmentRef ||
    (Array.isArray(details?.modificationHistory) && details.modificationHistory.length > 0
      ? `${ref}-R${details.modificationHistory.length}`
      : undefined)

  const sched = useMemo(() => resolveTripSchedule(details, booking), [details, booking])

  const exactVehicles =
    details.option?.vehicles && Array.isArray(details.option.vehicles) && details.option.vehicles.length > 0
      ? details.option.vehicles.map((v: any) => `${v.count}x ${v.type}`).join(" + ")
      : booking?.vehicle_type || details.option?.label || details.option?.title || "1x Charter Fleet"

  const pickupAddress =
    booking?.pickup_address ||
    booking?.pickup_location ||
    details?.pickup?.address ||
    details?.pickup?.name ||
    details?.multiDayStore?.[0]?.pickupValue ||
    "Confirmed Pickup Curb"

  const dropoffAddress =
    booking?.dropoff_address ||
    booking?.dropoff_location ||
    details?.dropoff?.address ||
    details?.dropoff?.name ||
    details?.multiDayStore?.[0]?.dropoffValue ||
    pickupAddress

  const rawStops = Array.isArray(details?.stops)
    ? details.stops
    : Array.isArray(details?.multiDayStore?.[0]?.stops)
      ? details.multiDayStore[0].stops
      : []

  const normalizedStops = rawStops.map((s: any) => ({
    name: s?.loc?.name || s?.name || undefined,
    address: s?.loc?.address || s?.address || undefined,
    stopDurationMin: s?.stopDurationMin,
  }))

  const passengerName =
    (details?.isThirdParty && details?.thirdPartyInfo?.name) ||
    (details?.contact?.firstName
      ? `${details.contact.firstName} ${details.contact.lastName || ""}`.trim()
      : null) ||
    booking?.resolved_passenger_name ||
    sessionUserName ||
    details?.userEmail?.split("@")[0] ||
    "Lead Charter Passenger"

  const passengersCount = Number(booking?.passengers || details?.passengers || 1)
  const currency = String(booking?.currency || details?.currency || "AED").toUpperCase()
  const countryCode = String(booking?.country_code || details?.countryCode || "AE").toUpperCase()

  const persistedAmenities: string[] = Array.isArray(details?.selectedAmenities)
    ? details.selectedAmenities
    : Array.isArray(booking?.amenities)
      ? booking.amenities
      : []

  const computedBreakdown = useMemo(() => {
    const baseOpt = details?.option || {
      price: Number(booking?.total_price ?? booking?.price ?? 0),
      vehicleBasePrice: details?.vehicleBasePrice ?? details?.pricingBreakdown?.vehicleGrossCost,
    }
    return computeOptionPricingBreakdown(baseOpt, persistedAmenities, {
      countryCode,
      currency,
      daysCount: Array.isArray(details?.multiDayStore) ? details.multiDayStore.length : 1,
    })
  }, [details, booking?.total_price, booking?.price, persistedAmenities, countryCode, currency])

  const rawSavedTotal = Number(booking?.total_price ?? booking?.price ?? details?.option?.price ?? 0)
  const totalPrice =
    computedBreakdown.additionalServices.length > 0 &&
    computedBreakdown.finalGrossTotal > rawSavedTotal
      ? computedBreakdown.finalGrossTotal
      : rawSavedTotal || computedBreakdown.finalGrossTotal
  const vehicleCost = computedBreakdown.vehicleGrossCost
  const additionalServices = computedBreakdown.additionalServices

  const departureDate = sched.hasDate ? sched.displayDate : "Confirmed Date"
  const departureTime = sched.startTimeAmPm || details?.startTime || "Scheduled"
  const arrivalTime = sched.finishTimeAmPm
    ? sched.finishTimeAmPm
    : sched.finishBadgeText
      ? sched.finishBadgeText.replace(/^End\s+/i, "")
      : details?.endTime || details?.estFinishTime || "Scheduled"

  const distanceVal = Number(details?.routeDistanceKm || details?.distance || 0)
  const distanceText = distanceVal > 0 ? `${distanceVal.toFixed(1)} km` : undefined
  const durationVal = Number(details?.durationHours || details?.duration || 0)
  const durationText =
    durationVal > 0
      ? durationVal >= 60
        ? `${Math.round(durationVal / 60)} min`
        : `${durationVal.toFixed(1)} hrs`
      : undefined

  const issuedDate = booking?.created_at
    ? new Date(booking.created_at).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : undefined

  if (loading) {
    return (
      <div className="min-h-screen bg-[#020617] flex items-center justify-center">
        <div className="w-12 h-12 border-3 border-sky-500/30 border-t-sky-400 rounded-full animate-spin" />
      </div>
    )
  }

  const tripTargetId = booking?.id || ref

  return (
    <div className="min-h-screen bg-[#020617] flex flex-col items-center justify-center py-10 px-4 sm:px-6 relative overflow-hidden selection:bg-sky-500/30">
      {/* Subtle Ambient Aviation Lighting */}
      <div className="absolute top-[-18%] left-[-10%] w-[520px] h-[520px] rounded-full bg-sky-600/15 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[560px] h-[560px] rounded-full bg-emerald-600/12 blur-[140px] pointer-events-none" />

      <div className="w-full z-10">
        <AirlineBoardingPass
          bookingRef={ref}
          amendmentRef={amendmentRef}
          passengerName={passengerName}
          passengersCount={passengersCount}
          fleetLabel={exactVehicles}
          tripTypeLabel={formatTripTypeLabel(booking?.trip_type || details?.tripType)}
          pickupAddress={pickupAddress}
          dropoffAddress={dropoffAddress}
          stops={normalizedStops}
          countryCode={countryCode}
          departureDate={departureDate}
          departureTime={departureTime}
          arrivalTime={arrivalTime}
          distanceText={distanceText}
          durationText={durationText}
          totalPrice={totalPrice}
          vehicleCost={vehicleCost}
          additionalServices={additionalServices}
          currency={currency}
          issuedDate={issuedDate}
          onViewTrip={() => router.push(`/trips/${encodeURIComponent(String(tripTargetId))}`)}
          onOpenReceipt={() => setShowReceipt(true)}
          onNewBooking={() => {
            window.location.href = "/"
          }}
        />
      </div>

      <ReceiptModal
        isOpen={showReceipt}
        onClose={() => setShowReceipt(false)}
        bookingDetails={{
          ...details,
          ref,
          passengerName,
          passengers: passengersCount,
          currency,
          price: totalPrice,
          vehicleBasePrice: vehicleCost,
          additionalServices,
          selectedAmenities: persistedAmenities,
          countryCode,
          pickup: { address: pickupAddress },
          dropoff: { address: dropoffAddress },
          stops: normalizedStops,
          vehicle_type: exactVehicles,
        }}
      />
    </div>
  )
}
