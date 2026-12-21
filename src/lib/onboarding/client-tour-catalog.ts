export type ClientVisualSceneType =
  | "booking_route_quote"
  | "smart_wait_ai"
  | "recommended_fleet"
  | "quotations_lock"
  | "my_bookings_manage"
  | "edit_trip_recalc"
  | "trip_chat_voip"
  | "fractional_review"
  | "billing_invoices"
  | "profile_currency_rbac"
  | "concierge_support"

export interface ClientModuleActionStep {
  id: string
  title: string
  badge: string
  summary: string
  howToSteps: string[]
  proTip: string
  visualScene: ClientVisualSceneType
  spotlightSelector?: string
}

export interface ClientTourModule {
  id: string
  title: string
  shortTitle: string
  subtitle: string
  href: string
  iconName:
    | "PlusCircle"
    | "FileText"
    | "CalendarCheck"
    | "MapPin"
    | "CreditCard"
    | "UserCog"
    | "Headphones"
  accentColor: string
  routeMatchers: string[]
  estimatedSeconds: number
  actions: ClientModuleActionStep[]
}

export const CLIENT_TOUR_MODULES: ClientTourModule[] = [
  {
    id: "book-service",
    title: "Book Service & Instant <30s Quote",
    shortTitle: "Book Service",
    subtitle: "Get guaranteed operator pricing, AI boarding wait windows & e-tickets in under 30 seconds.",
    href: "/",
    iconName: "PlusCircle",
    accentColor: "blue",
    routeMatchers: ["/"],
    estimatedSeconds: 45,
    actions: [
      {
        id: "select-trip-type-and-route",
        title: "Choose Trip Type, Passengers & Route Pins",
        badge: "Action 1 • Route Setup",
        summary:
          "Select One-Way, Round Trip, or Shuttle, enter passenger & luggage counts, and type addresses or drag curb pins directly on the live GIS map.",
        howToSteps: [
          "Pick your journey mode at the top of the booking card (One-Way, Round Trip, or Shuttle).",
          "Type your Pickup Origin, optional Intermediate Stops, and Final Destination — address inputs stay visible whether logged in or browsing.",
          "Fine-tune any curb pickup point by dragging the green/blue pins directly on the live road-network map.",
        ],
        proTip:
          "Switch your active hub or preferred currency anytime from the top header — every fare updates live.",
        visualScene: "booking_route_quote",
        spotlightSelector: "main, [data-tour='booking-panel']",
      },
      {
        id: "smart-waiting-durations",
        title: "Configure AI Smart Boarding, Stop & Drop-Off Wait Windows",
        badge: "Action 2 • Smart Wait AI",
        summary:
          "Predefined waiting durations automatically scale based on passenger group size and trip schedule, with clear hover tooltips.",
        howToSteps: [
          "Hover over any wait chip to inspect Pickup Waiting Duration, Stop Waiting Duration, or Final Drop-Off Waiting Duration.",
          "Adjust minutes up or down with the +/- stepper when your group needs extra boarding or venue dwell time.",
          "Watch your arrival and finish timestamps recalculate instantaneously across the itinerary timeline.",
        ],
        proTip:
          "Larger groups (e.g., 25–56 passengers) automatically receive extended smart boarding buffers so you never incur surprise hold fees.",
        visualScene: "smart_wait_ai",
      },
      {
        id: "compare-recommended-fleet",
        title: "Select Recommended Fleet (Best Price & Lowest CO₂)",
        badge: "Action 3 • Fleet & Add-Ons",
        summary:
          "Our Recommended Fleet Engine ranks single-service and multi-vehicle combinations by lowest price, seat efficiency, and lowest CO₂/pax-km.",
        howToSteps: [
          "Review the #1 Recommended Fleet option badged 'Best Price & Lowest CO₂' alongside larger comfort upgrades.",
          "Click any vehicle card to inspect photorealistic fleet specs, seat/baggage capacity, and cabin amenities.",
          "For airport pickups, toggle 'Meet & Greet Service' — the service charge is itemized separately and added to your guaranteed total.",
        ],
        proTip:
          "All prices automatically display in the preferred currency configured on your account.",
        visualScene: "recommended_fleet",
      },
      {
        id: "checkout-or-lock-quote",
        title: "Book Guaranteed E-Ticket or Lock 18-Hour PDF Quotation",
        badge: "Action 4 • Checkout & Rate Lock",
        summary:
          "Confirm your booking immediately using saved account details & vaulted cards, or save/email an official 18-hour rate-locked PDF quotation.",
        howToSteps: [
          "Click 'Book Now' to confirm with your saved profile details and corporate/personal payment method — zero duplicate typing.",
          "Or click 'Save as Quotation' / 'Email Quotation' to lock direct operator rates for 18 hours and deliver a branded PDF + route map.",
          "Receive your airline-style e-ticket confirmation immediately upon checkout.",
        ],
        proTip:
          "Your authenticated account session stays active across BusHola, CarsHola, and ToursHola without re-entering personal info.",
        visualScene: "quotations_lock",
      },
    ],
  },
  {
    id: "quotations",
    title: "Quotations & 18-Hour Rate Locks",
    shortTitle: "Quotations",
    subtitle: "Manage saved quotes, download official PDFs, and convert locked tariffs into confirmed trips.",
    href: "/reservations/quotations",
    iconName: "FileText",
    accentColor: "indigo",
    routeMatchers: ["/reservations/quotations", "/quotations"],
    estimatedSeconds: 30,
    actions: [
      {
        id: "review-rate-locked-quotes",
        title: "Track Active 18-Hour Guaranteed Quotations",
        badge: "Action 1 • Rate Lock",
        summary:
          "View every saved or emailed quotation with its live 18-hour rate-lock countdown, route distance, passenger count, and tariff breakdown.",
        howToSteps: [
          "Open 'Quotations' from the top navigation bar to view active and historical charter quotes.",
          "Check the Guaranteed Rate Lock badge to verify remaining validity hours before operator tariff expiry.",
          "Inspect the itemized base fare, Meet & Greet / add-ons, and statutory VAT/tax in your account currency.",
        ],
        proTip:
          "Clicking 'Open in Account & Book' inside any quotation email brings you straight to that exact quote ready to confirm.",
        visualScene: "quotations_lock",
      },
      {
        id: "convert-or-export-quote",
        title: "Download Official PDF or Convert Quote to Booking",
        badge: "Action 2 • 1-Click Book",
        summary:
          "Export shareable PDF proposals for corporate approval or convert any valid quote into a confirmed e-ticket in one click.",
        howToSteps: [
          "Click 'Download PDF' or 'Email Quotation' to share the official tariff sheet with finance or event stakeholders.",
          "Click 'Book Now' on any active quotation to convert it directly into a confirmed reservation at the locked price.",
        ],
        proTip:
          "Converted quotations preserve your exact route pins, passenger manifest, and selected fleet configuration.",
        visualScene: "recommended_fleet",
      },
    ],
  },
  {
    id: "my-bookings",
    title: "My Bookings & Itinerary Modifications",
    shortTitle: "My Bookings",
    subtitle: "Track all journeys, edit trips with live price recalculation, download e-tickets, or cancel cleanly.",
    href: "/reservations/my-bookings",
    iconName: "CalendarCheck",
    accentColor: "emerald",
    routeMatchers: ["/reservations/my-bookings", "/bookings", "/booking-success"],
    estimatedSeconds: 45,
    actions: [
      {
        id: "filter-and-inspect-bookings",
        title: "Filter Journeys & Inspect Trip Type, Pax & Assigned Fleet",
        badge: "Action 1 • Booking Ledger",
        summary:
          "Every card displays service vertical (Bus Rentals, Tours, Executive Car), Trip Type (One-Way, Round Trip, Shuttle), passenger count, and assigned vehicle/driver.",
        howToSteps: [
          "Filter your reservations by Upcoming, In Progress, Completed, or Cancelled tabs.",
          "Check the Trip Type pill (One-Way / Round Trip / Shuttle) and # of Passengers badge directly on each listing card.",
          "View the assigned Vehicle (Make, Model, Serie, Plate Number, Seat Capacity) and Driver (First & Last Name) once dispatched.",
        ],
        proTip:
          "Distinct semantic status colors clearly differentiate Confirmed, In-Progress, Completed, and Cancelled bookings.",
        visualScene: "my_bookings_manage",
      },
      {
        id: "single-edit-trip-action",
        title: "Modify Passengers, Stops or Schedule via 'Edit Trip'",
        badge: "Action 2 • Edit Trip & Fare Sync",
        summary:
          "Use the single unified 'Edit Trip' button to update passengers, add intermediate stops, or adjust pickup times with automatic live fare recalculation.",
        howToSteps: [
          "Click 'Edit Trip' on any eligible upcoming booking.",
          "Add passengers, insert an intermediate stop, or update schedule details — the revised booking total recalculates live with zero duplicate charges.",
          "Confirm your changes to update your e-ticket and record both original and revised amounts in the Job Audit Log.",
        ],
        proTip:
          "We consolidated all itinerary and passenger changes into the single 'Edit Trip' action so there is never confusion between multiple edit buttons.",
        visualScene: "edit_trip_recalc",
      },
      {
        id: "download-eticket-or-cancel",
        title: "Download E-Ticket Pass or Cancel with Structured Reason",
        badge: "Action 3 • E-Ticket & Cancellation",
        summary:
          "Download airline-style e-tickets with route map snapshots, or cancel eligible bookings with transparent refund/wallet-credit calculation.",
        howToSteps: [
          "Click 'E-Ticket' to view or download your boarding pass showing stops, final destination, fleet capacity, and route snapshot.",
          "If your plans change, click 'Cancel Trip', select a predefined cancellation reason (or choose 'Other' to enter a custom note), and review your eligible refund or wallet credit before confirming.",
        ],
        proTip:
          "Once a trip is cancelled, operator start/modify controls are locked immediately across the entire platform.",
        visualScene: "my_bookings_manage",
      },
    ],
  },
  {
    id: "trip-profile",
    title: "Trip Profile, Live Chat/VoIP & Fractional Reviews",
    shortTitle: "Trip Profile",
    subtitle: "Monitor live road navigation, compare booked vs. actual itinerary, chat/call your operator, and rate your ride.",
    href: "/reservations/my-bookings",
    iconName: "MapPin",
    accentColor: "violet",
    routeMatchers: ["/reservations/trips", "/trips"],
    estimatedSeconds: 45,
    actions: [
      {
        id: "live-route-and-actual-itinerary",
        title: "Track Road Navigation & Compare Booked vs. Actual Itinerary",
        badge: "Action 1 • Journey & Telemetry",
        summary:
          "Follow real road-network navigation during active trips, and compare estimated Booked Itinerary vs. Actual Completed timestamps once finished.",
        howToSteps: [
          "Open any booking to enter its side-by-side Trip Profile (optimized for minimal scrolling).",
          "Open the 'Journey' tab to follow real road-network routing and live stop arrival/departure milestones.",
          "On completed trips, compare 'Booked Itinerary' vs. 'Actual Itinerary' side by side for complete timing transparency.",
        ],
        proTip:
          "Open the 'Job Audit Log' tab inside any Trip Profile to see who made every modification and when it was approved.",
        visualScene: "booking_route_quote",
      },
      {
        id: "live-chat-attachments-voip",
        title: "Use Realtime Chat (Emojis & Attachments) & Non-Blocking VoIP Calls",
        badge: "Action 2 • Communication",
        summary:
          "Message your operator or coordinator with instant read receipts (Delivered / Viewed), file/photo attachments, emojis, and crystal-clear WebRTC voice calls.",
        howToSteps: [
          "Switch to the 'Communication' tab inside your Trip Profile.",
          "Send messages with emojis or attach photos/documents (e.g., flight gate sign or pickup landmark) and see live Undelivered → Delivered → Viewed ticks.",
          "Click the Phone icon to place a live browser VoIP call — the floating call bar keeps the entire portal accessible while you talk, and logs call direction, duration, and Answered/Missed status.",
        ],
        proTip:
          "Background sound notifications alert you immediately when a new message or call arrives, even while working in another tab.",
        visualScene: "trip_chat_voip",
      },
      {
        id: "bilateral-fractional-reviews",
        title: "Rate Chauffeur, Vehicle & Punctuality (0.25-Step Precision)",
        badge: "Action 3 • Trip Review",
        summary:
          "Submit detailed post-trip feedback with instant visual fractional star ratings (e.g., 4.25, 4.50, 4.75, 5.0).",
        howToSteps: [
          "Once a trip is marked Completed, open the 'Reviews' tab on the Trip Profile.",
          "Move across or click any star in 0.25 increments (.25, .50, .75, .00) — the visual star fill updates instantaneously as you adjust.",
          "Rate punctuality, driving safety, cabin cleanliness, and professionalism, add quick tags, and submit.",
        ],
        proTip:
          "Your verified rating directly powers operator quality rankings in the Recommended Fleet Engine.",
        visualScene: "fractional_review",
      },
    ],
  },
  {
    id: "billing",
    title: "Billing, Invoices & Wallet Credits",
    shortTitle: "Billing",
    subtitle: "Full financial clarity: per-booking costs, Due / Paid / Remaining balances, account currency & tax invoices.",
    href: "/account/billing",
    iconName: "CreditCard",
    accentColor: "amber",
    routeMatchers: ["/account/billing", "/billing"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "inspect-invoice-breakdown",
        title: "Review Per-Event Costs, Due, Paid, Remaining & Invoice Status",
        badge: "Action 1 • Invoice Ledger",
        summary:
          "Every booked journey displays its exact event cost, amount Paid, amount Due, Remaining balance, and real-time Invoice Status in your preferred currency.",
        howToSteps: [
          "Navigate to 'Billing' in the top navigation bar.",
          "Review the top financial KPI summary cards (Total Paid, Outstanding Due, Active Wallet Credits, and Net Balance).",
          "Inspect each invoice row to verify the associated trip reference, total event fee, Paid amount, Remaining balance, and Status pill (Paid, Partially Paid, Due, Refunded).",
        ],
        proTip:
          "All invoice figures automatically convert and display in your Account Preferred Currency.",
        visualScene: "billing_invoices",
      },
      {
        id: "credits-cards-and-receipts",
        title: "Apply Policy Wallet Credits, Manage Cards & Download Invoices",
        badge: "Action 2 • Credits & Receipts",
        summary:
          "Track active travel credits (including expiration dates from cancellation/no-show policies), manage saved cards, and export PDF tax invoices.",
        howToSteps: [
          "Check your Active Credits balance and credit expiration dates issued under eligible cancellation tiers.",
          "Click 'Download Invoice' on any row to export an itemized accounting receipt.",
          "Add or set your default corporate or personal payment card for 1-click future checkouts.",
        ],
        proTip:
          "When you modify an existing booking, only the net delta is charged or credited — never a duplicate full charge.",
        visualScene: "billing_invoices",
      },
    ],
  },
  {
    id: "profile-team",
    title: "Account Profile, Preferred Currency & Team Access",
    shortTitle: "Profile & Team",
    subtitle: "Personalize currency & language, manage corporate team permissions, and configure trusted-device security.",
    href: "/account/profile",
    iconName: "UserCog",
    accentColor: "cyan",
    routeMatchers: ["/account/profile", "/profile", "/account/notifications", "/notifications"],
    estimatedSeconds: 30,
    actions: [
      {
        id: "preferred-currency-and-settings",
        title: "Set Account Preferred Currency, Units & Notifications",
        badge: "Action 1 • Preferences",
        summary:
          "Your preferred currency syncs immediately across Book Service, Quotations, Checkout, and Billing.",
        howToSteps: [
          "Change your currency either from the quick Currency Pill in the top header or inside 'My Profile & Settings'.",
          "Configure distance units (km / mi) and real-time email/bell notification preferences.",
        ],
        proTip:
          "Currency changes apply live without reloading or losing an in-progress booking quote.",
        visualScene: "profile_currency_rbac",
      },
      {
        id: "corporate-team-and-passkeys",
        title: "Manage Corporate Team Roles & Trusted-Device Security",
        badge: "Action 2 • Team & Security",
        summary:
          "Corporate accounts can invite team bookers/accountants with granular module access and manage passkeys & trusted OTP durations.",
        howToSteps: [
          "Corporate Owners can open 'Team & Access Control' to assign Booking, Quotations, or Billing permissions per colleague.",
          "Enable biometric Passkey sign-in or trust your browser device for the configured OTP duration.",
        ],
        proTip:
          "Restricted modules are hidden cleanly behind RBAC permissions so team members see a focused workspace.",
        visualScene: "profile_currency_rbac",
      },
    ],
  },
  {
    id: "support",
    title: "24/7 Concierge & Policy Support",
    shortTitle: "Support",
    subtitle: "Reach live human dispatchers 24/7, report lost & found items, and review transparent booking policies.",
    href: "/concierge/support",
    iconName: "Headphones",
    accentColor: "rose",
    routeMatchers: ["/concierge/support", "/support"],
    estimatedSeconds: 25,
    actions: [
      {
        id: "priority-dispatch-help",
        title: "Submit Trip Support, Lost & Found, or Start Live Concierge Chat",
        badge: "Action 1 • 24/7 Concierge",
        summary:
          "Connect directly with TransHola's live operations desk linked to your booking reference, protected by zero-friction anti-bot security.",
        howToSteps: [
          "Open 'Support' from the top bar and link your booking reference (e.g., TRN-...) for priority routing.",
          "Submit an inquiry, Lost & Found ticket, or open instant live chat / voice support with a human coordinator.",
        ],
        proTip:
          "For urgent curbside coordination on an active ride, you can also call or message your operator directly inside Trip Profile → Communication.",
        visualScene: "concierge_support",
      },
    ],
  },
]

export function resolveClientModuleForPathname(pathname: string | null | undefined): ClientTourModule {
  const clean = (pathname || "/").split("?")[0].toLowerCase()
  if (clean === "/") return CLIENT_TOUR_MODULES[0]
  for (const mod of CLIENT_TOUR_MODULES) {
    if (mod.id === "book-service") continue
    if (mod.routeMatchers.some((m) => clean === m || clean.startsWith(`${m}/`))) {
      return mod
    }
  }
  return CLIENT_TOUR_MODULES[0]
}
