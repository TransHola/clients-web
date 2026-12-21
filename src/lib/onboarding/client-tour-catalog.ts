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
    subtitle: "Configure your route, passengers, smart wait times & lock guaranteed fleet rates directly on this screen.",
    href: "/",
    iconName: "PlusCircle",
    accentColor: "blue",
    routeMatchers: ["/"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "select-trip-type-and-mode",
        title: "Choose Your Journey Mode (One-Way, Round Trip, Shuttle)",
        badge: "Step 1 • Trip Type",
        summary:
          "Start right here by picking whether your group needs a One-Way transfer, a Round Trip charter, or a continuous Shuttle loop.",
        howToSteps: [
          "Click One Way, Round Trip, or Shuttle to match your itinerary.",
          "Switch your preferred display currency anytime from the top header currency pill.",
        ],
        proTip:
          "Round Trip automatically calculates return routing and venue turnaround waiting windows.",
        selectors: [
          "[data-tour='trip-mode-tabs']",
          "[data-tour='booking-panel'] button",
        ],
        textTargets: [
          { query: "button", pattern: "One Way|Round Trip", climbTo: "div" },
        ],
        preferredPlacement: "right",
      },
      {
        id: "passengers-and-dates",
        title: "Set Passengers & Travel Date / Time",
        badge: "Step 2 • Pax & Schedule",
        summary:
          "Enter your passenger headcount and pick your departure date & time so our Recommended Fleet Engine sizes vehicles accurately.",
        howToSteps: [
          "Type or use + / − to set total Passengers (or Shuttle vehicle count).",
          "Select your Start Date (or multiple dates for multi-day charters) and departure time.",
        ],
        proTip:
          "Entering accurate passenger counts automatically tunes smart boarding wait buffers.",
        selectors: ["[data-tour='pax-date-schedule']"],
        textTargets: [
          { query: "label", pattern: "Passengers|Start Date", climbTo: "div" },
        ],
        preferredPlacement: "right",
      },
      {
        id: "addresses-and-smart-waits",
        title: "Enter Pickup, Stops, Drop-Off & Smart Waiting Durations",
        badge: "Step 3 • Route & Smart Wait",
        summary:
          "Type your Pickup, optional Intermediate Stops, and Final Destination — and hover or adjust the smart waiting duration chips on each stop.",
        howToSteps: [
          "Type your Pickup and Drop-off addresses (and click '+ Add Stop' for multi-stop trips).",
          "Hover any wait stepper to inspect Pickup, Stop, or Final Drop-Off Waiting Duration and adjust minutes with + / −.",
        ],
        proTip:
          "You can also fine-tune exact curb pickup points by dragging the green/blue pins directly on the live map.",
        selectors: [
          "[data-tour='route-addresses-card']",
          ".loc-card",
        ],
        textTargets: [
          { query: "input", pattern: "Pickup|Where|Destination|Drop", climbTo: ".loc-card" },
        ],
        preferredPlacement: "right",
      },
      {
        id: "live-map-and-instant-quotes",
        title: "Preview Live Road Map & Get Instant <30s Fleet Quotes",
        badge: "Step 4 • Map & Guaranteed Pricing",
        summary:
          "Watch your drivable road route update live on the map, then click the search button below to compare Recommended Fleet options or lock an 18h PDF quote.",
        howToSteps: [
          "Continue to Recommended Fleet to pick the #1 Best Price & Lowest CO₂ vehicle or add Airport Meet & Greet.",
          "Confirm immediately with saved account details or click 'Save as Quotation' for an 18-hour rate lock.",
        ],
        proTip:
          "All fleet tariffs display in your Account Preferred Currency from search through checkout.",
        selectors: [
          "[data-tour='quote-search-cta']",
          "[data-tour='live-gis-map']",
        ],
        preferredPlacement: "right",
      },
    ],
  },
  {
    id: "quotations",
    title: "Quotations & 18-Hour Rate Locks",
    shortTitle: "Quotations",
    subtitle: "Inspect saved rate-locked quotes, download official PDFs, and convert into confirmed bookings.",
    href: "/quotations",
    iconName: "FileText",
    accentColor: "indigo",
    routeMatchers: ["/reservations/quotations", "/quotations"],
    estimatedSeconds: 25,
    actions: [
      {
        id: "review-rate-locked-quotes",
        title: "Inspect Active 18-Hour Rate-Locked Quotations",
        badge: "Step 1 • Rate Lock Ledger",
        summary:
          "Review your active and historical charter quotations with remaining 18-hour rate-lock validity, passenger manifest, and itemized fare.",
        howToSteps: [
          "Use the filter tabs or search bar on this page to locate any saved quotation.",
          "Check the Guaranteed Rate Lock countdown and itemized tariff in your preferred currency.",
        ],
        proTip:
          "Clicking 'Open in Account & Book' inside any quotation email brings you directly here.",
        selectors: [
          "main input[type='text']",
          "main input[type='search']",
          "main h1",
        ],
        textTargets: [
          { query: "h1, h2", pattern: "Quotation", climbTo: "div" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "convert-or-export-quote",
        title: "Download PDF Proposal or Book in 1 Click",
        badge: "Step 2 • Export & Convert",
        summary:
          "Download shareable PDF tariff sheets for internal approval or convert any valid quote directly into a confirmed reservation.",
        howToSteps: [
          "Click 'Download PDF' or 'Email' on a quote card to export the official quotation.",
          "Click 'Book Now' to lock your e-ticket at the guaranteed rate without re-typing route details.",
        ],
        proTip:
          "Converted quotes retain your exact stops, passenger count, and selected vehicle configuration.",
        selectors: [
          "main table",
          "main [class*='rounded-2xl']",
        ],
        textTargets: [
          { query: "button, a", pattern: "Book|PDF|Download|Quote", climbTo: "div" },
        ],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "my-bookings",
    title: "My Bookings & Itinerary Modifications",
    shortTitle: "My Bookings",
    subtitle: "Filter your journeys, modify upcoming trips via Edit Trip, download e-tickets, or cancel cleanly.",
    href: "/bookings",
    iconName: "CalendarCheck",
    accentColor: "emerald",
    routeMatchers: ["/reservations/my-bookings", "/bookings", "/booking-success"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "filter-and-inspect-bookings",
        title: "Filter Journeys & Check Assigned Vehicle & Chauffeur",
        badge: "Step 1 • Journey Filters",
        summary:
          "Switch between Upcoming, In Progress, Completed, and Cancelled tabs to view Trip Type, passenger count, and assigned fleet.",
        howToSteps: [
          "Click Upcoming, In Progress, Completed, or Cancelled to filter your trips.",
          "Inspect each card for Assigned Vehicle (Make, Model, Serie, Plate, Capacity) and Driver (First & Last Name).",
        ],
        proTip:
          "Semantic status colors clearly distinguish Confirmed, In-Progress, Completed, and Cancelled bookings.",
        selectors: [
          "[role='tablist']",
          "main input[placeholder*='Search']",
        ],
        textTargets: [
          { query: "button", pattern: "Upcoming|Completed|All", climbTo: "div" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "single-edit-trip-action",
        title: "Modify Passengers, Stops or Schedule via 'Edit Trip'",
        badge: "Step 2 • Unified Edit Trip",
        summary:
          "Use the single 'Edit Trip' action on any eligible upcoming booking to add passengers, insert stops, or adjust pickup times with live fare recalculation.",
        howToSteps: [
          "Click 'Edit Trip' on your upcoming booking card.",
          "Update passengers or add stops — only the net fare difference is charged or credited, and logged in the Job Audit Log.",
        ],
        proTip:
          "All permitted modifications live inside 'Edit Trip' so there are never duplicate edit buttons.",
        selectors: ["main [class*='rounded-2xl']"],
        textTargets: [
          { query: "button, a", pattern: "Edit Trip", climbTo: "div" },
        ],
        preferredPlacement: "top",
      },
      {
        id: "download-eticket-or-cancel",
        title: "Open E-Ticket Pass or Cancel with Structured Reason",
        badge: "Step 3 • E-Ticket & Cancel",
        summary:
          "View your airline-style e-ticket with route map snapshot, or cancel eligible bookings with transparent refund/credit preview.",
        howToSteps: [
          "Click 'E-Ticket' or open the trip to download your boarding pass and route map.",
          "To cancel, click 'Cancel Trip' and select a reason (or 'Other') to preview your refund or wallet credit.",
        ],
        proTip:
          "Cancelling immediately locks operator start/modify controls across all portals.",
        selectors: ["main [class*='rounded-2xl']"],
        textTargets: [
          { query: "button, a", pattern: "Ticket|Cancel|View|Manage", climbTo: "div" },
        ],
        preferredPlacement: "top",
      },
    ],
  },
  {
    id: "trip-profile",
    title: "Trip Profile, Live Chat/VoIP & Reviews",
    shortTitle: "Trip Profile",
    subtitle: "Follow road navigation, compare Booked vs. Actual itinerary, chat/call via VoIP, and rate in 0.25 star steps.",
    href: "/bookings",
    iconName: "MapPin",
    accentColor: "violet",
    routeMatchers: ["/reservations/trips", "/trips"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "live-route-and-actual-itinerary",
        title: "Inspect Journey Map & Booked vs. Actual Itinerary",
        badge: "Step 1 • Journey & Audit Log",
        summary:
          "Follow real OSRM road navigation on active trips, and compare Booked vs. Actual timestamps on completed trips.",
        howToSteps: [
          "Use the Overview, Journey, Communication, Reviews, and Job Audit Log tabs right here on the Trip Profile.",
          "On completed trips, compare Booked Itinerary vs. Actual Itinerary side by side.",
        ],
        proTip:
          "Job Audit Log records who made every update and approval across Client, Operator, and Super Admin.",
        selectors: ["[role='tablist']", "main h1"],
        textTargets: [
          { query: "button", pattern: "Overview|Journey|Audit", climbTo: "div" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "live-chat-attachments-voip",
        title: "Chat with Attachments/Emojis & Place Non-Blocking VoIP Calls",
        badge: "Step 2 • Communication",
        summary:
          "Coordinate with your operator using live Delivered / Viewed receipts, photo attachments, emojis, and two-way browser VoIP.",
        howToSteps: [
          "Click the 'Communication' tab to send messages, emojis, or curb photos.",
          "Click the Phone icon for a live VoIP call — the floating call bar keeps the whole page accessible while talking.",
        ],
        proTip:
          "Call history logs caller side, time, duration, and Answered / Missed status directly in the thread.",
        selectors: ["[role='tablist']"],
        textTargets: [
          { query: "button", pattern: "Communication|Chat|Call" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "bilateral-fractional-reviews",
        title: "Submit 0.25-Increment Fractional Star Reviews",
        badge: "Step 3 • Precision Review",
        summary:
          "Once completed, rate your driver, vehicle, and punctuality in 0.25 star increments (e.g. 4.25, 4.50, 4.75, 5.0).",
        howToSteps: [
          "Open the 'Reviews' tab after trip completion.",
          "Hover or click across any star — the fractional star fill updates instantaneously.",
        ],
        proTip:
          "Verified ratings directly power operator ranking in the Recommended Fleet Engine.",
        selectors: ["[role='tablist']"],
        textTargets: [
          { query: "button", pattern: "Review" },
        ],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "billing",
    title: "Billing, Invoices & Wallet Credits",
    shortTitle: "Billing",
    subtitle: "Inspect per-booking fees, Paid / Due / Remaining balances, active credits, and PDF invoices.",
    href: "/billing",
    iconName: "CreditCard",
    accentColor: "amber",
    routeMatchers: ["/account/billing", "/billing"],
    estimatedSeconds: 30,
    actions: [
      {
        id: "inspect-invoice-breakdown",
        title: "Track Total Paid, Outstanding Due & Active Wallet Credits",
        badge: "Step 1 • Financial Summary",
        summary:
          "These KPI cards summarize your Total Paid, Due balances, and Active Wallet Credits automatically converted into your Account Currency.",
        howToSteps: [
          "Review your Total Paid, Outstanding Due, and Active Policy Credits at the top of Billing.",
          "Filter invoices by All, Paid, Due, or Refunded status.",
        ],
        proTip:
          "Changing your currency in the top header immediately converts every billing figure on this screen.",
        selectors: [
          "main .grid",
          "main h1",
        ],
        textTargets: [
          { query: "div, span", pattern: "Total Paid|Active Credit|Outstanding|Due", climbTo: ".grid" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "credits-cards-and-receipts",
        title: "Inspect Per-Event Costs, Status & Download PDF Invoices",
        badge: "Step 2 • Invoice Ledger",
        summary:
          "Every booked event row displays its exact cost, Paid amount, Remaining balance, Status pill, and 1-click PDF invoice download.",
        howToSteps: [
          "Check Paid, Due, Remaining, and Status on each booked trip invoice row.",
          "Click Download PDF to export tax receipts or settle any open balance online.",
        ],
        proTip:
          "Booking modifications only bill or credit the net delta — never a duplicate full charge.",
        selectors: [
          "main table",
          "main [class*='rounded-2xl']",
        ],
        textTargets: [
          { query: "th, button", pattern: "Invoice|Remaining|Download|Status", climbTo: "table" },
        ],
        preferredPlacement: "top",
      },
    ],
  },
  {
    id: "profile-team",
    title: "Profile, Preferred Currency & Security",
    shortTitle: "Profile & Team",
    subtitle: "Set preferred currency, corporate team access, and passkey / trusted-device OTP settings.",
    href: "/profile",
    iconName: "UserCog",
    accentColor: "cyan",
    routeMatchers: ["/account/profile", "/profile", "/account/notifications", "/notifications"],
    estimatedSeconds: 25,
    actions: [
      {
        id: "preferred-currency-and-settings",
        title: "Personalize Account Currency, Contact Info & Preferences",
        badge: "Step 1 • Profile & Currency",
        summary:
          "Update your personal/company details and preferred currency so quotes, bookings, and invoices match your accounting currency.",
        howToSteps: [
          "Edit your profile details or switch your preferred currency here or via the top header pill.",
          "Save changes to apply immediately across every module without losing active sessions.",
        ],
        proTip:
          "Saved profile details auto-fill checkout so you never re-enter name, email, or phone.",
        selectors: ["main form", "main [class*='rounded-2xl']"],
        preferredPlacement: "bottom",
      },
      {
        id: "corporate-team-and-passkeys",
        title: "Manage Corporate Team Roles & Trusted-Device Security",
        badge: "Step 2 • Team & Security",
        summary:
          "Configure corporate team member permissions and manage Passkeys / trusted-device OTP settings.",
        howToSteps: [
          "Review Security & Passkey options or invite team members with role-based module access.",
        ],
        proTip:
          "Trusted devices remember your verified browser for the SuperAdmin-configured OTP window.",
        selectors: ["header [data-tour='client-guide-trigger']", "main"],
        textTargets: [
          { query: "button, h2, h3", pattern: "Security|Team|Password|Passkey", climbTo: "div" },
        ],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "support",
    title: "24/7 Live Dispatch & Concierge Support",
    shortTitle: "Support",
    subtitle: "Reach live dispatch coordinators protected by frictionless anti-bot verification.",
    href: "/support",
    iconName: "Headphones",
    accentColor: "rose",
    routeMatchers: ["/support"],
    estimatedSeconds: 20,
    actions: [
      {
        id: "submit-verified-support-ticket",
        title: "Send Priority Support or Trip Assistance Requests",
        badge: "Step 1 • Priority Support",
        summary:
          "Submit an inquiry linked to your booking reference for priority handling by our 24/7 Operations Desk.",
        howToSteps: [
          "Select your topic and optional Trip Reference (#TRN-...), describe your request, and click Send.",
        ],
        proTip:
          "For immediate curbside updates on an active ride, use Live Chat or VoIP directly inside your Trip Profile.",
        selectors: ["main form", "main [class*='rounded-2xl']"],
        preferredPlacement: "right",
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
