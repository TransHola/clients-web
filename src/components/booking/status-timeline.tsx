"use client"

import * as React from "react"
import { ReceiptModal } from "./receipt-modal"
import {
  AirlineBoardingPass,
  resolveETicketFleetManifest,
  resolveETicketItinerary,
} from "./airline-boarding-pass"

export function StatusTimeline({
  bookingDetails,
}: {
  serviceMode?: "scheduled" | "asap"
  bookingDetails?: any
}) {
  const [showReceipt, setShowReceipt] = React.useState(false)
  const b = bookingDetails || {}
  const ref = b.ref || "TRN-CONFIRMED"
  const passengersCount = Number(b.passengers || 1)
  const itinerary = resolveETicketItinerary(b)
  const fleetManifest = resolveETicketFleetManifest({
    vehicles: b.option?.vehicles || b.vehicles,
    option: b.option,
    fallbackLabel: b.option?.label || b.vehicle_type || "Charter Fleet",
    passengersCount,
  })

  return (
    <div className="flex flex-col h-full bg-[#020617] overflow-y-auto p-5 items-center justify-center">
      <AirlineBoardingPass
        compact={true}
        bookingRef={ref}
        passengerName={b.passengerName || "Charter Client"}
        passengersCount={passengersCount}
        fleetLabel={fleetManifest.summaryWithCapacity}
        fleetVehicles={b.option?.vehicles || b.vehicles}
        fleetOption={b.option}
        tripTypeLabel={String(b.tripType || "One-Way Charter")}
        pickupAddress={itinerary.pickupAddress}
        dropoffAddress={itinerary.finalDestinationAddress}
        stops={itinerary.stops}
        countryCode={b.countryCode}
        departureDate={b.startDate || "Confirmed Date"}
        departureTime={b.startTime || "Scheduled"}
        arrivalTime={b.endTime || "Scheduled"}
        totalPrice={Number(b.option?.price ?? b.price ?? 0)}
        currency={String(b.currency || "AED")}
        onOpenReceipt={() => setShowReceipt(true)}
      />
      <ReceiptModal
        isOpen={showReceipt}
        onClose={() => setShowReceipt(false)}
        bookingDetails={{
          ...b,
          pickup: { address: itinerary.pickupAddress },
          dropoff: { address: itinerary.finalDestinationAddress },
          stops: itinerary.stops,
          vehicle_type: fleetManifest.summaryWithCapacity,
        }}
      />
    </div>
  )
}
