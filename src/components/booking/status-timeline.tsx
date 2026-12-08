"use client"

import * as React from "react"
import { ReceiptModal } from "./receipt-modal"
import { AirlineBoardingPass } from "./airline-boarding-pass"

export function StatusTimeline({
  bookingDetails,
}: {
  serviceMode?: "scheduled" | "asap"
  bookingDetails?: any
}) {
  const [showReceipt, setShowReceipt] = React.useState(false)
  const b = bookingDetails || {}
  const ref = b.ref || "TRN-CONFIRMED"

  return (
    <div className="flex flex-col h-full bg-[#020617] overflow-y-auto p-5 items-center justify-center">
      <AirlineBoardingPass
        compact={true}
        bookingRef={ref}
        passengerName={b.passengerName || "Lead Charter Passenger"}
        passengersCount={Number(b.passengers || 1)}
        fleetLabel={b.option?.label || b.vehicle_type || "Charter Fleet"}
        tripTypeLabel={String(b.tripType || "One-Way Charter")}
        pickupAddress={b.pickup?.address || b.pickup?.name || "Confirmed Pickup Curb"}
        dropoffAddress={b.dropoff?.address || b.dropoff?.name || "Confirmed Destination"}
        stops={Array.isArray(b.stops) ? b.stops : []}
        countryCode={b.countryCode}
        departureDate={b.startDate || "Confirmed Date"}
        departureTime={b.startTime || "Scheduled"}
        arrivalTime={b.endTime || "Scheduled"}
        totalPrice={Number(b.option?.price ?? b.price ?? 0)}
        currency={String(b.currency || "AED")}
        onOpenReceipt={() => setShowReceipt(true)}
      />
      <ReceiptModal isOpen={showReceipt} onClose={() => setShowReceipt(false)} bookingDetails={b} />
    </div>
  )
}
