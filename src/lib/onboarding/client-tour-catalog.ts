export interface OnScreenTextTarget {
  query: string
  pattern: string
  climbTo?: string
}

export interface ClientModuleActionStep {
  id: string
  title: string
  badge: string
  summary: string
  howToSteps: string[]
  proTip: string
  selectors: string[]
  textTargets?: OnScreenTextTarget[]
  preferredPlacement?: "right" | "left" | "bottom" | "top"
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
    subtitle:
      "Every booking field explained individually — from city, trip mode, passengers & schedule to pickup, add stop, final destination & instant pricing.",
    href: "/",
    iconName: "PlusCircle",
    accentColor: "blue",
    routeMatchers: ["/"],
    estimatedSeconds: 55,
    actions: [
      {
        id: "active-city-hub-selector",
        title: "Active Operating City & Region",
        badge: "Field • Operating Area",
        summary:
          "Displays your active city and country hub for address autocomplete, regional fleet tariffs, and local road routing.",
        howToSteps: [
          "Click 'Change' anytime to switch your active city or operating country.",
        ],
        proTip:
          "Address search automatically prioritizes landmarks, airports, and hotels in your selected city.",
        selectors: ["[data-tour-field='hub-selector']"],
        preferredPlacement: "right",
      },
      {
        id: "mode-one-way",
        title: "One Way Transfer Mode",
        badge: "Field • One Way",
        summary:
          "Select One Way for a direct point-to-point journey from your Pickup to your Final Destination (with optional intermediate stops).",
        howToSteps: [
          "Click 'One Way' when you only need outbound transport without keeping the vehicle for a return leg.",
        ],
        proTip:
          "You can still add intermediate pickup or drop-off stops along a One Way route.",
        selectors: ["[data-tour-field='mode-oneway']"],
        preferredPlacement: "right",
      },
      {
        id: "mode-round-trip",
        title: "Round Trip & Multi-Day Charter Mode",
        badge: "Field • Round Trip",
        summary:
          "Select Round Trip when you need outbound & return routing, hourly venue standby, or a multi-day charter itinerary.",
        howToSteps: [
          "Click 'Round Trip' to unlock return scheduling, multi-date selection, and automatic stop wait splitting.",
        ],
        proTip:
          "Round Trip renders dual-leg Outbound & Return road polylines on the live GIS map.",
        selectors: ["[data-tour-field='mode-roundtrip']"],
        preferredPlacement: "right",
      },
      {
        id: "mode-shuttle",
        title: "Continuous Shuttle Loop Mode",
        badge: "Field • Shuttle",
        summary:
          "Select Shuttle for continuous loop circuits cycling passengers between hotels, venues, or terminals.",
        howToSteps: [
          "Click 'Shuttle' to size loop vehicles and preview total circuit loops and turnaround times.",
        ],
        proTip:
          "Shuttle automatically presets fast 5-minute terminal turnarounds and 2-minute stop dwells.",
        selectors: ["[data-tour-field='mode-shuttle']"],
        preferredPlacement: "right",
      },
      {
        id: "passengers-field",
        title: "Passengers Headcount Field",
        badge: "Field • Passengers *",
        summary:
          "Enter your exact passenger headcount (or vehicle count in Shuttle mode) so the Recommended Fleet Engine sizes compliant vehicles.",
        howToSteps: [
          "Type a number directly or tap + / − to adjust your total group size.",
        ],
        proTip:
          "Your passenger count automatically calibrates smart AI boarding and offload waiting durations.",
        selectors: ["[data-tour-field='passengers-field']"],
        preferredPlacement: "right",
      },
      {
        id: "start-date-field",
        title: "Start Date Field",
        badge: "Field • Start Date *",
        summary:
          "Pick your departure date (or multiple calendar dates when booking a Round Trip / Multi-Day charter).",
        howToSteps: [
          "Click 'Pick date' to choose your travel date from the calendar.",
        ],
        proTip:
          "Same-day bookings automatically enforce the minimum operator dispatch preparation window.",
        selectors: ["[data-tour-field='start-date-field']"],
        preferredPlacement: "right",
      },
      {
        id: "start-time-field",
        title: "Start Time Field",
        badge: "Field • Start Time *",
        summary:
          "Set the exact curb arrival time when your vehicle should be staged and ready for passenger boarding at Pickup.",
        howToSteps: [
          "Select your desired pickup time from the 15-minute schedule selector.",
        ],
        proTip:
          "Arrival, boarding window, and departure timestamps update automatically below Pickup.",
        selectors: ["[data-tour-field='start-time-field']"],
        preferredPlacement: "right",
      },
      {
        id: "pickup-location-field",
        title: "Pickup (Start Location) Field",
        badge: "Field • Pickup",
        summary:
          "Enter your exact Pickup address, airport terminal, hotel, or landmark — or tap the GPS locate icon inside this field.",
        howToSteps: [
          "Type your Start Location and choose a verified result from the Sovereign GIS suggestions.",
        ],
        proTip:
          "Every pickup point snaps to the nearest drivable road curb; you can also fine-tune the green pin on the map.",
        selectors: ["[data-tour-field='pickup-input-field']"],
        preferredPlacement: "right",
      },
      {
        id: "pickup-waiting-duration-field",
        title: "Pickup Waiting Duration",
        badge: "Field • Pickup Wait",
        summary:
          "Controls how many minutes the vehicle waits at Pickup for passenger boarding before departing.",
        howToSteps: [
          "Hover to verify 'Pickup waiting duration' or tap + / − to add extra boarding buffer.",
        ],
        proTip:
          "Pre-filled intelligently based on your passenger count so large groups have comfortable boarding time.",
        selectors: ["[data-tour-field='pickup-wait-field']"],
        preferredPlacement: "right",
      },
      {
        id: "add-destination-stop-field",
        title: "Add Destination Stop (+ Stop)",
        badge: "Field • Add Stop",
        summary:
          "Insert one or more intermediate stops between Pickup and Final Destination — each with its own address and Stop Waiting Duration.",
        howToSteps: [
          "Click '+ Add Destination Stop' after entering Pickup to insert an intermediate stop row.",
        ],
        proTip:
          "Every added stop gets its own smart Stop Waiting Duration stepper and live leg ETA.",
        selectors: ["[data-tour-field='add-stop-field']"],
        preferredPlacement: "right",
      },
      {
        id: "final-destination-field",
        title: "Final Destination Field",
        badge: "Field • Final Destination",
        summary:
          "Enter where your journey finishes (venue, airport terminal, resort, or corporate headquarters).",
        howToSteps: [
          "Type your Final Destination address to compute exact drivable road distance and total travel time.",
        ],
        proTip:
          "Your live drivable road polyline and total distance/duration appear immediately on the map.",
        selectors: ["[data-tour-field='dropoff-input-field']"],
        preferredPlacement: "right",
      },
      {
        id: "final-dropoff-waiting-duration-field",
        title: "Final Drop-Off Waiting Duration",
        badge: "Field • Drop-Off Wait",
        summary:
          "Sets the passenger & luggage offload window (or venue turnaround window on Round Trips) at your Final Destination.",
        howToSteps: [
          "Hover to inspect 'Final Drop Off Waiting duration' and adjust minutes with + / − if needed.",
        ],
        proTip:
          "Included directly in total trip duration so operator schedules stay 100% conflict-free.",
        selectors: ["[data-tour-field='dropoff-wait-field']"],
        preferredPlacement: "right",
      },
      {
        id: "request-price-cta-field",
        title: "Request Instant <30s Price Button",
        badge: "Action • Request Price",
        summary:
          "Calculates guaranteed fleet rates in under 30 seconds — ranked by #1 Best Price, Lowest CO₂, and capacity fit.",
        howToSteps: [
          "Once Passengers, Date, Pickup, and Final Destination are filled, click 'REQUEST PRICE'.",
        ],
        proTip:
          "On the next screen you can add Airport Meet & Greet, book instantly, or lock an 18-hour PDF quotation.",
        selectors: ["[data-tour-field='request-price-btn']"],
        preferredPlacement: "right",
      },
      {
        id: "account-preferred-currency-field",
        title: "Account Preferred Currency Switcher",
        badge: "Field • Currency",
        summary:
          "Displays and switches your active currency — every trip rate, add-on, invoice, and checkout total follows this currency.",
        howToSteps: [
          "Click the currency button in the top header anytime to convert all displayed rates instantaneously.",
        ],
        proTip:
          "Your chosen currency stays synchronized across Book Service, Quotations, My Bookings, and Billing.",
        selectors: ["[data-tour-field='currency-switcher']"],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "quotations",
    title: "Quotations & 18-Hour Rate Locks",
    shortTitle: "Quotations",
    subtitle:
      "Search saved quotes, inspect 18-hour rate-lock validity, download PDFs, or convert to a booking.",
    href: "/quotations",
    iconName: "FileText",
    accentColor: "indigo",
    routeMatchers: ["/reservations/quotations", "/quotations"],
    estimatedSeconds: 25,
    actions: [
      {
        id: "search-quotations-input",
        title: "Search Quotations Field",
        badge: "Field • Search",
        summary:
          "Search your saved 18-hour rate-locked quotations by quote reference, pickup/destination city, or date.",
        howToSteps: [
          "Type a reference (QTE-...) or location keyword into this search field.",
        ],
        proTip:
          "Opening a quotation link from your email brings you straight to the matching quote.",
        selectors: [
          "main input[type='search']",
          "main input[type='text']",
          "main h1",
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "filter-quotation-status-tab",
        title: "Quotation Status Filter Tabs",
        badge: "Field • Status Filter",
        summary:
          "Filter between Active Rate-Locked quotes, Converted bookings, and Expired historical proposals.",
        howToSteps: [
          "Click any status filter pill to narrow your quotation list.",
        ],
        proTip:
          "All quoted amounts automatically display in your Account Preferred Currency.",
        selectors: ["[role='tablist'] button:first-child", "main button"],
        textTargets: [
          { query: "button", pattern: "^(All|Active|Valid|Pending)" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "convert-or-download-quote-btn",
        title: "Download PDF or Book Quote Action",
        badge: "Action • Book / PDF",
        summary:
          "Export an official PDF proposal or convert a valid quote into a confirmed e-ticket in 1 click.",
        howToSteps: [
          "Click 'Download PDF' to share internally or 'Book Now' to confirm at the locked tariff.",
        ],
        proTip:
          "Converting a quote preserves your exact stops, passenger count, and vehicle choice.",
        selectors: [],
        textTargets: [
          { query: "button, a", pattern: "Book Now|Convert|Download PDF|PDF" },
        ],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "my-bookings",
    title: "My Bookings & Itinerary Modifications",
    shortTitle: "My Bookings",
    subtitle:
      "Filter bookings individually, search trips, use the unified Edit Trip button, open E-Tickets, or cancel.",
    href: "/bookings",
    iconName: "CalendarCheck",
    accentColor: "emerald",
    routeMatchers: ["/reservations/my-bookings", "/bookings", "/booking-success"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "bookings-status-tab",
        title: "Booking Lifecycle Filter Tab",
        badge: "Field • Status Tab",
        summary:
          "Filter your reservations by Upcoming, In Progress, Completed, or Cancelled status.",
        howToSteps: [
          "Click Upcoming, In Progress, Completed, or Cancelled to focus on that trip stage.",
        ],
        proTip:
          "Cancelled bookings use a dedicated rose/red badge — never green — so statuses are unmistakable.",
        selectors: ["[role='tablist'] [role='tab']:first-child"],
        textTargets: [
          { query: "button", pattern: "^(Upcoming|All)" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "bookings-search-input",
        title: "Search Bookings Field",
        badge: "Field • Search",
        summary:
          "Quickly find any trip by booking reference (#TRN-...), pickup/destination address, or assigned vehicle.",
        howToSteps: [
          "Type your #TRN reference or destination name into this search box.",
        ],
        proTip:
          "Each card displays Assigned Vehicle (Make, Model, Serie, Plate, Capacity) and Driver (First & Last Name).",
        selectors: [
          "main input[placeholder*='Search']",
          "main input[type='search']",
          "main input[type='text']",
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "single-edit-trip-button",
        title: "Unified 'Edit Trip' Button",
        badge: "Action • Edit Trip",
        summary:
          "Modify passengers, intermediate stops, or schedule on an eligible upcoming booking through one single 'Edit Trip' button.",
        howToSteps: [
          "Click 'Edit Trip' to add passengers or stops with automatic net fare recalculation.",
        ],
        proTip:
          "Every modification is recorded in the trip's Job Audit Log with before/after pricing.",
        selectors: [],
        textTargets: [
          { query: "button, a", pattern: "^Edit Trip$" },
        ],
        preferredPlacement: "top",
      },
      {
        id: "open-trip-or-eticket-button",
        title: "Open Trip Profile / E-Ticket Action",
        badge: "Action • Trip & E-Ticket",
        summary:
          "Open the full Trip Profile to view your e-ticket boarding pass, live road navigation, chat/VoIP, or structured cancellation.",
        howToSteps: [
          "Click the trip action button to inspect your boarding pass, assigned chauffeur, and live map.",
        ],
        proTip:
          "Cancelling an eligible booking previews your exact refund or wallet credit before confirming.",
        selectors: [],
        textTargets: [
          { query: "button, a", pattern: "E-Ticket|View|Details|Manage|Cancel" },
        ],
        preferredPlacement: "top",
      },
    ],
  },
  {
    id: "trip-profile",
    title: "Trip Profile, Live Chat/VoIP & Reviews",
    shortTitle: "Trip Profile",
    subtitle:
      "Each Trip Profile tab spotlighted individually: Overview, Journey, Communication, Reviews, and Job Audit Log.",
    href: "/bookings",
    iconName: "MapPin",
    accentColor: "violet",
    routeMatchers: ["/reservations/trips", "/trips"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "trip-overview-tab",
        title: "Overview Tab",
        badge: "Tab • Overview",
        summary:
          "Displays compact itinerary timeline, assigned Vehicle (Make, Model, Serie, Plate, Capacity), and Chauffeur (First & Last Name).",
        howToSteps: [
          "Click 'Overview' to check vehicle specs, pickup schedule, and e-ticket download.",
        ],
        proTip:
          "Designed in a multi-column layout so key details are visible with minimal scrolling.",
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "^Overview" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-journey-tab",
        title: "Journey & Actual vs. Booked Tab",
        badge: "Tab • Journey",
        summary:
          "Follow live OSRM road navigation during the ride, and compare Booked Itinerary vs. Actual Itinerary once completed.",
        howToSteps: [
          "Click 'Journey' to inspect live curb-to-curb progress and actual arrival/departure timestamps.",
        ],
        proTip:
          "Booked vs. Actual timing variance is preserved automatically for SLA transparency.",
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "^Journey" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-communication-tab",
        title: "Communication (Live Chat & VoIP) Tab",
        badge: "Tab • Communication",
        summary:
          "Chat with live Delivered/Viewed status, emojis, and file attachments — or start a non-blocking browser VoIP call.",
        howToSteps: [
          "Click 'Communication' to message dispatch or place a 1-click voice call.",
        ],
        proTip:
          "The floating VoIP call bar keeps your Trip Profile fully accessible during calls.",
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "Communication" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-reviews-tab",
        title: "0.25-Step Precision Reviews Tab",
        badge: "Tab • Reviews",
        summary:
          "Rate punctuality, vehicle cleanliness, and chauffeur professionalism in 0.25 star steps (e.g. 4.25, 4.50, 4.75, 5.0).",
        howToSteps: [
          "Click 'Reviews' after completion and click across any star for instant fractional rating.",
        ],
        proTip:
          "Fractional star fills update instantaneously as you move or click across the stars.",
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "Review" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-audit-log-tab",
        title: "Job Audit Log Tab",
        badge: "Tab • Job Audit Log",
        summary:
          "Tracks every booking modification, operator change proposal, and approval timestamp with full actor attribution.",
        howToSteps: [
          "Click 'Job Audit Log' to review who updated any stop, passenger count, or schedule.",
        ],
        proTip:
          "Operator-proposed itinerary edits require Client or Super Admin approval right here.",
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "Job Audit Log|Audit" }],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "billing",
    title: "Billing, Invoices & Wallet Credits",
    shortTitle: "Billing",
    subtitle:
      "Individual financial metrics, invoice filters, and per-booking PDF receipt actions.",
    href: "/billing",
    iconName: "CreditCard",
    accentColor: "amber",
    routeMatchers: ["/account/billing", "/billing"],
    estimatedSeconds: 30,
    actions: [
      {
        id: "billing-primary-kpi-card",
        title: "Total Paid Summary Card",
        badge: "Metric • Total Paid",
        summary:
          "Shows your cumulative settled trip payments automatically converted into your Account Preferred Currency.",
        howToSteps: [
          "Check this card to verify total settled spend in your active currency.",
        ],
        proTip:
          "Switching your header currency converts every billing card and invoice row immediately.",
        selectors: ["main .grid > *:first-child"],
        preferredPlacement: "bottom",
      },
      {
        id: "billing-status-filter",
        title: "Invoice Status Filter",
        badge: "Field • Invoice Filter",
        summary:
          "Filter your booked event invoices by All, Paid, Due, or Credit/Refunded status.",
        howToSteps: [
          "Click Paid, Due, or All to isolate unsettled balances or completed tax receipts.",
        ],
        proTip:
          "Each invoice clearly shows Total Cost, Paid, Remaining Balance, and Status.",
        selectors: ["[role='tablist'] button:first-child"],
        textTargets: [
          { query: "button", pattern: "^(All|Paid|Due)" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "billing-download-pdf-btn",
        title: "Download PDF Invoice Action",
        badge: "Action • PDF Receipt",
        summary:
          "Export an itemized PDF invoice for any booked journey showing vehicle cost, add-ons, Paid, and Remaining balance.",
        howToSteps: [
          "Click the PDF / Download button on an invoice row to download your official receipt.",
        ],
        proTip:
          "Trip modifications bill or credit only the net difference — never duplicate charges.",
        selectors: [],
        textTargets: [
          { query: "button, a", pattern: "PDF|Download|Invoice|Receipt" },
        ],
        preferredPlacement: "left",
      },
    ],
  },
  {
    id: "profile-team",
    title: "Profile, Preferred Currency & Security",
    shortTitle: "Profile & Team",
    subtitle:
      "Update individual contact fields, preferred currency, and trusted-device security.",
    href: "/profile",
    iconName: "UserCog",
    accentColor: "cyan",
    routeMatchers: ["/account/profile", "/profile", "/account/notifications", "/notifications"],
    estimatedSeconds: 25,
    actions: [
      {
        id: "profile-first-input-field",
        title: "Account Profile Field",
        badge: "Field • Profile Info",
        summary:
          "Keep your registered name, email, and phone current so checkout auto-fills without re-entering details.",
        howToSteps: [
          "Update any field individually and click Save Changes.",
        ],
        proTip:
          "Your authenticated profile stays retained across all TransHola booking flows.",
        selectors: [
          "main form input:not([type='hidden'])",
          "main input:not([type='hidden'])",
        ],
        preferredPlacement: "right",
      },
      {
        id: "profile-save-or-security-btn",
        title: "Save Profile / Security Action",
        badge: "Action • Save",
        summary:
          "Persist your account preferences, preferred currency, and trusted-device OTP settings immediately.",
        howToSteps: [
          "Click Save to apply updates across all devices and active booking sessions.",
        ],
        proTip:
          "Passkeys and trusted-device durations follow your regional security policy.",
        selectors: ["main button[type='submit']"],
        textTargets: [
          { query: "button", pattern: "Save|Update|Passkey|Security" },
        ],
        preferredPlacement: "top",
      },
    ],
  },
  {
    id: "support",
    title: "24/7 Live Dispatch & Concierge Support",
    shortTitle: "Support",
    subtitle:
      "Individual support topic, trip reference, and verified submission controls.",
    href: "/support",
    iconName: "Headphones",
    accentColor: "rose",
    routeMatchers: ["/support"],
    estimatedSeconds: 20,
    actions: [
      {
        id: "support-first-field",
        title: "Support Topic / Message Field",
        badge: "Field • Inquiry",
        summary:
          "Enter your inquiry topic or Trip Reference (#TRN-...) so our 24/7 Operations Desk can assist immediately.",
        howToSteps: [
          "Fill in your subject or message in this field.",
        ],
        proTip:
          "For real-time curb updates on an active trip, use Communication inside your Trip Profile.",
        selectors: [
          "main form input:not([type='hidden'])",
          "main form select",
          "main form textarea",
          "main textarea",
        ],
        preferredPlacement: "right",
      },
      {
        id: "support-submit-button",
        title: "Send Verified Support Request Button",
        badge: "Action • Submit",
        summary:
          "Submits your inquiry protected by zero-fee smart anti-bot reCAPTCHA verification.",
        howToSteps: [
          "Click Send / Submit once your message is ready.",
        ],
        proTip:
          "Urgent active-trip tickets automatically alert live dispatch supervisors.",
        selectors: ["main form button[type='submit']"],
        textTargets: [
          { query: "button", pattern: "Send|Submit" },
        ],
        preferredPlacement: "top",
      },
    ],
  },
]

export function resolveClientModuleForPathname(pathname: string | null | undefined): ClientTourModule {
  const clean = (pathname || "/").split("?")[0].toLowerCase()
  if (clean === "/" || clean === "") {
    return CLIENT_TOUR_MODULES[0]
  }
  for (const mod of CLIENT_TOUR_MODULES) {
    if (mod.id === "book-service") continue
    if (mod.routeMatchers.some((m) => clean === m || clean.startsWith(`${m}/`))) {
      return mod
    }
  }
  return CLIENT_TOUR_MODULES[0]
}
