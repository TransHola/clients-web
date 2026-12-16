export interface PredefinedCancellationReason {
  code: string
  label: string
  description: string
}

export const CLIENT_CANCELLATION_REASONS: PredefinedCancellationReason[] = [
  {
    code: "schedule_changed",
    label: "Schedule or event date changed",
    description: "Trip timing or travel date shifted",
  },
  {
    code: "event_cancelled",
    label: "Event, meeting, or flight was cancelled",
    description: "The underlying activity is no longer taking place",
  },
  {
    code: "group_size_vehicle",
    label: "Passenger count or vehicle requirements changed",
    description: "Need a different fleet capacity or vehicle class",
  },
  {
    code: "route_destination",
    label: "Pickup location, stops, or destination changed",
    description: "Rebooking with a new route itinerary",
  },
  {
    code: "booked_by_mistake",
    label: "Booked by mistake or duplicate reservation",
    description: "Accidental or duplicate trip entry",
  },
  {
    code: "alternative_transport",
    label: "Arranged alternative transportation",
    description: "Using a different travel arrangement",
  },
  {
    code: "other",
    label: "Other (enter your own reason)",
    description: "Specify a custom reason not listed above",
  },
]

export function resolveClientCancellationSubmission(
  selectedCode: string,
  otherCustomReason: string
): {
  valid: boolean
  error?: string
  reasonCode: string
  reasonLabel: string
  customReason: string | null
  finalReason: string
} {
  const code = String(selectedCode || "").trim()
  if (!code) {
    return {
      valid: false,
      error: "Please select a reason for cancelling this trip.",
      reasonCode: "",
      reasonLabel: "",
      customReason: null,
      finalReason: "",
    }
  }

  const matched = CLIENT_CANCELLATION_REASONS.find((r) => r.code === code)
  const cleanCustom = String(otherCustomReason || "").trim()

  if (code === "other") {
    if (cleanCustom.length < 3) {
      return {
        valid: false,
        error: "Please enter your cancellation reason in the text box below.",
        reasonCode: "other",
        reasonLabel: "Other",
        customReason: null,
        finalReason: "",
      }
    }
    return {
      valid: true,
      reasonCode: "other",
      reasonLabel: "Other",
      customReason: cleanCustom,
      finalReason: cleanCustom,
    }
  }

  const baseLabel = matched?.label || code
  const finalReason = cleanCustom ? `${baseLabel} — ${cleanCustom}` : baseLabel

  return {
    valid: true,
    reasonCode: code,
    reasonLabel: baseLabel,
    customReason: cleanCustom || null,
    finalReason,
  }
}

export function extractBookingCancellationReason(
  bookingRowOrDetails: any
): string | null {
  if (!bookingRowOrDetails || typeof bookingRowOrDetails !== "object") return null
  const details =
    bookingRowOrDetails.booking_details && typeof bookingRowOrDetails.booking_details === "object"
      ? bookingRowOrDetails.booking_details
      : bookingRowOrDetails

  const candidate =
    bookingRowOrDetails.cancellation_reason ||
    details?.cancellationInfo?.reason ||
    details?.cancellationReason ||
    details?.policySettlement?.reason ||
    null

  if (!candidate) return null
  const str = String(candidate).trim()
  if (!str || str === "Client-initiated cancellation") return str || null
  return str
}
