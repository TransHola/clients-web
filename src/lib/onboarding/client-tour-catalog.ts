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
  proTip?: string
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
    title: "Book Service",
    shortTitle: "Book Service",
    subtitle:
      "Step-by-step guide covering every option inside each booking field.",
    href: "/",
    iconName: "PlusCircle",
    accentColor: "blue",
    routeMatchers: ["/"],
    estimatedSeconds: 55,
    actions: [
      {
        id: "active-city-hub-selector",
        title: "Operating City & Country Selector",
        badge: "Field • City & Country",
        summary:
          "Sets your active city hub for local address search, regional vehicle classes, and distance units (km / mi).",
        howToSteps: [
          "Click 'Change' to pick any country and city from the regional list.",
          "Type a city name in the search box inside the selector to jump directly to it.",
          "Or tap 'Locate Me' to detect your current city automatically via GPS.",
        ],
        selectors: ["[data-tour-field='hub-selector']"],
        preferredPlacement: "right",
      },
      {
        id: "mode-one-way",
        title: "One Way Trip Mode",
        badge: "Field • One Way",
        summary:
          "Point-to-point transport starting at Pickup and finishing at Final Destination.",
        howToSteps: [
          "Select 'One Way' when you do not need the vehicle to return to the origin.",
          "Add intermediate stops along the route if passengers board or exit at multiple points.",
          "After picking a Start Date, use '+ Add Transfer' if you want to book multiple separate transfers together.",
        ],
        selectors: ["[data-tour-field='mode-oneway']"],
        preferredPlacement: "right",
      },
      {
        id: "mode-round-trip",
        title: "Round Trip Mode",
        badge: "Field • Round Trip",
        summary:
          "Outbound and return journeys, hourly standby charters, or multi-day itineraries.",
        howToSteps: [
          "Select 'Round Trip' to unlock both Start and End times plus multi-date selection.",
          "Check 'Match End Time to route & stop waits' to auto-calculate finish time, or uncheck it to reserve a fixed hourly block.",
        ],
        selectors: ["[data-tour-field='mode-roundtrip']"],
        preferredPlacement: "right",
      },
      {
        id: "mode-shuttle",
        title: "Shuttle Service Mode",
        badge: "Field • Shuttle",
        summary:
          "Continuous loop transport cycling passengers repeatedly between your selected locations.",
        howToSteps: [
          "Select 'Shuttle' to switch the headcount field to 'Vehicles *' and set your operating time window.",
          "Review total loops, turnaround time per loop, and total circuit distance live on the map.",
        ],
        selectors: ["[data-tour-field='mode-shuttle']"],
        preferredPlacement: "right",
      },
      {
        id: "passengers-field",
        title: "Passengers Field",
        badge: "Field • Passengers *",
        summary:
          "Sets total passenger count (or vehicle count when Shuttle is selected) to size compliant single or multi-vehicle options.",
        howToSteps: [
          "Click '+' or '−' to increase or decrease the count step by step.",
          "Or click the number directly and type any exact headcount manually (1 to 999).",
        ],
        selectors: ["[data-tour-field='passengers-field']"],
        preferredPlacement: "right",
      },
      {
        id: "start-date-field",
        title: "Start Date Field",
        badge: "Field • Start Date *",
        summary:
          "Selects your travel date (or multiple travel days when Round Trip or Shuttle is active).",
        howToSteps: [
          "Click 'Pick date' to choose a single date from the calendar.",
          "In Round Trip or Shuttle, click two dates to auto-fill a full multi-day date range (or toggle individual days).",
          "Click the '×' icon inside the field anytime to clear the selected date.",
        ],
        selectors: ["[data-tour-field='start-date-field']"],
        preferredPlacement: "right",
      },
      {
        id: "start-time-field",
        title: "Start Time Field",
        badge: "Field • Start Time *",
        summary:
          "Sets the exact time the vehicle arrives at your Pickup location.",
        howToSteps: [
          "Click the time field to choose any 15-minute slot from the dropdown list.",
          "When today's date is selected, past times are hidden automatically.",
          "In Round Trip or Shuttle mode, set the 'End' time beside it to define your full schedule.",
        ],
        selectors: ["[data-tour-field='start-time-field']"],
        preferredPlacement: "right",
      },
      {
        id: "pickup-location-field",
        title: "Pickup (Start Location) Field",
        badge: "Field • Start Location",
        summary:
          "Sets the exact pickup address, hotel, airport terminal, or landmark where passengers board.",
        howToSteps: [
          "Click the field to pick from your Recent Locations or popular city hubs, or type to search live addresses.",
          "Click the GPS target icon inside the right side of the field to use your current location.",
          "After selecting, drag the Pickup pin on the map if you want to adjust the exact curb spot.",
        ],
        selectors: ["[data-tour-field='pickup-input-field']"],
        preferredPlacement: "right",
      },
      {
        id: "pickup-waiting-duration-field",
        title: "Pickup Waiting Time Duration",
        badge: "Field • Pickup Waiting Time",
        summary:
          "Sets how long the vehicle waits at Pickup before departing (updates Depart time underneath automatically).",
        howToSteps: [
          "Click '+' or '−' to add or reduce waiting time.",
          "Click directly on the time value (e.g. '10 min') to pick a predefined duration or switch between Min and Hour.",
          "Or type a custom time manually after clicking the value (e.g. 25m, 45m, 2h, or 2h 30m) and press Enter.",
        ],
        selectors: ["[data-tour-field='pickup-wait-field']"],
        preferredPlacement: "right",
      },
      {
        id: "add-destination-stop-field",
        title: "Add Destination Stop",
        badge: "Field • + Add Stop",
        summary:
          "Inserts one or more intermediate stops between Pickup and Final Destination.",
        howToSteps: [
          "Click '+ Add Destination Stop' (after entering Pickup) to add Stop 1, Stop 2, and so on.",
          "On each added stop, enter its address and set its Stop Waiting Time Duration via + / −, presets, or manual typing.",
          "Click the '×' button on any stop row to remove that stop.",
        ],
        selectors: ["[data-tour-field='add-stop-field']"],
        preferredPlacement: "right",
      },
      {
        id: "final-destination-field",
        title: "Final Destination Field",
        badge: "Field • Final Destination",
        summary:
          "Sets where the journey ends and triggers live road route, distance, and travel duration calculation.",
        howToSteps: [
          "Click to choose from Recent / Popular locations or type any destination address, venue, or terminal.",
          "In Round Trip or Shuttle mode, click the target icon inside the field to reuse your Pickup address in one click.",
          "Drag the destination pin on the map anytime to fine-tune the exact drop-off point.",
        ],
        selectors: ["[data-tour-field='dropoff-input-field']"],
        preferredPlacement: "right",
      },
      {
        id: "final-dropoff-waiting-duration-field",
        title: "Final Drop-Off Waiting Time Duration",
        badge: "Field • Final Drop-Off Waiting Time",
        summary:
          "Sets the waiting time duration at your Final Destination before the trip finishes (or before the return leg on Round Trips).",
        howToSteps: [
          "Click '+' or '−' to increase or decrease the Final Drop-Off waiting time.",
          "Click directly on the time value to choose a predefined preset or toggle Min / Hour.",
          "Or type any custom duration manually (e.g. 20m, 1h, 2h 30m) and press Enter.",
        ],
        selectors: ["[data-tour-field='dropoff-wait-field']"],
        preferredPlacement: "right",
      },
      {
        id: "request-price-cta-field",
        title: "Request Price Button",
        badge: "Action • Request Price",
        summary:
          "Generates instant guaranteed vehicle pricing ranked by best price, capacity fit, and CO₂ efficiency.",
        howToSteps: [
          "Activates automatically once Passengers, Date, Time, Pickup, and Final Destination are filled.",
          "Click 'REQUEST PRICE' to select your vehicle, add optional Airport Meet & Greet, and Book or Save an 18-Hour Quotation.",
          "Use the '×' button to the left anytime you want to clear and reset the itinerary form.",
        ],
        selectors: ["[data-tour-field='request-price-btn']"],
        preferredPlacement: "right",
      },
      {
        id: "account-preferred-currency-field",
        title: "Account Preferred Currency",
        badge: "Field • Currency",
        summary:
          "Controls the display currency across Trip Rates, Quotations, My Bookings, Checkout, and Billing.",
        howToSteps: [
          "Click the currency button (e.g. AED, USD, EUR, GBP) in the top header to open the supported currency list.",
          "Select any currency to convert all displayed prices immediately and save it to your profile.",
        ],
        selectors: ["[data-tour-field='currency-switcher']"],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "quotations",
    title: "Quotations",
    shortTitle: "Quotations",
    subtitle: "Search, filter, export PDF, or book rate-locked quotations.",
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
          "Finds saved quotations by reference code, city, pickup/destination address, or date.",
        howToSteps: [
          "Click the search box and type a quote reference (QTE-...) or address keyword.",
          "Clear the text to return to the full quotation list.",
        ],
        selectors: [
          "main input[type='search']",
          "main input[type='text']",
          "main h1",
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "filter-quotation-status-tab",
        title: "Quotation Status Filter",
        badge: "Field • Status Filter",
        summary:
          "Filters your saved proposals by validity state.",
        howToSteps: [
          "Click All, Active (within 18-hour rate lock), Converted, or Expired to filter the list.",
        ],
        selectors: ["[role='tablist'] button:first-child", "main button"],
        textTargets: [
          { query: "button", pattern: "^(All|Active|Valid|Pending)" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "convert-or-download-quote-btn",
        title: "Download PDF or Book Quote",
        badge: "Action • PDF / Book",
        summary:
          "Exports an itemized PDF quotation or converts an active quote directly into a confirmed booking.",
        howToSteps: [
          "Click 'Download PDF' to save or share the official tariff sheet.",
          "Click 'Book Now' to confirm the reservation at the locked rate without re-entering trip details.",
        ],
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
    title: "My Bookings",
    shortTitle: "My Bookings",
    subtitle: "Filter bookings, search trips, edit upcoming itineraries, or open E-Tickets.",
    href: "/bookings",
    iconName: "CalendarCheck",
    accentColor: "emerald",
    routeMatchers: ["/reservations/my-bookings", "/bookings", "/booking-success"],
    estimatedSeconds: 35,
    actions: [
      {
        id: "bookings-status-tab",
        title: "Booking Status Tabs",
        badge: "Field • Status Tabs",
        summary:
          "Switches the booking list between Upcoming, In Progress, Completed, and Cancelled journeys.",
        howToSteps: [
          "Click any status tab to view trips in that lifecycle stage along with assigned vehicle and driver details.",
        ],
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
          "Filters your bookings by #TRN reference, pickup/drop-off address, vehicle plate, or driver name.",
        howToSteps: [
          "Type a #TRN code or location keyword to filter matching bookings immediately.",
        ],
        selectors: [
          "main input[placeholder*='Search']",
          "main input[type='search']",
          "main input[type='text']",
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "single-edit-trip-button",
        title: "Edit Trip Action",
        badge: "Action • Edit Trip",
        summary:
          "Single unified action for modifying passengers, stops, or schedule on an eligible upcoming booking.",
        howToSteps: [
          "Click 'Edit Trip' to add/remove stops, adjust passenger count, or update pickup timing.",
          "Review the recalculated fare difference (only the net delta is charged or credited) and confirm.",
        ],
        selectors: [],
        textTargets: [
          { query: "button, a", pattern: "^Edit Trip$" },
        ],
        preferredPlacement: "top",
      },
      {
        id: "open-trip-or-eticket-button",
        title: "Trip Profile, E-Ticket & Cancel Controls",
        badge: "Action • E-Ticket / Cancel",
        summary:
          "Opens your full Trip Profile, downloads the E-Ticket boarding pass, or cancels with a structured reason.",
        howToSteps: [
          "Click View / E-Ticket to open the boarding pass, assigned vehicle & driver specs, and live route map.",
          "To cancel an upcoming trip, click 'Cancel Trip', select a predefined reason (or type 'Other'), and review your refund/credit.",
        ],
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
    title: "Trip Profile",
    shortTitle: "Trip Profile",
    subtitle: "Overview, Journey comparison, Live Chat & VoIP, 0.25-star Reviews, and Job Audit Log.",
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
          "Shows the full itinerary, assigned Vehicle (Make, Model, Serie, Plate, Capacity), and Driver (First & Last Name).",
        howToSteps: [
          "Click 'Overview' to review schedule details, download the E-Ticket, or approve operator-proposed changes.",
        ],
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "^Overview" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-journey-tab",
        title: "Journey Tab (Live Route & Booked vs. Actual)",
        badge: "Tab • Journey",
        summary:
          "Displays real road navigation during the ride and compares Booked Itinerary vs. Actual Itinerary once completed.",
        howToSteps: [
          "Click 'Journey' to track live progress along the road polyline or compare planned vs. actual arrival/departure times.",
        ],
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "^Journey" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-communication-tab",
        title: "Communication Tab (Live Chat & VoIP)",
        badge: "Tab • Communication",
        summary:
          "Direct messaging and two-way browser voice calls with your assigned operator.",
        howToSteps: [
          "Type messages, pick emojis, or attach files/photos with live Undelivered / Delivered / Viewed status ticks.",
          "Click the Phone button to start a VoIP call while keeping the rest of the page accessible via the floating call bar.",
        ],
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "Communication" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-reviews-tab",
        title: "Reviews Tab (0.25-Step Rating)",
        badge: "Tab • Reviews",
        summary:
          "Submit verified ratings for punctuality, driving, cleanliness, and vehicle quality after completion.",
        howToSteps: [
          "Move or click across any star to select exact quarter-star steps (.25, .50, .75, or whole stars) with instant visual fill.",
          "Select quick tags, add optional notes, and submit your review.",
        ],
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "Review" }],
        preferredPlacement: "bottom",
      },
      {
        id: "trip-audit-log-tab",
        title: "Job Audit Log Tab",
        badge: "Tab • Job Audit Log",
        summary:
          "Chronological record of every trip update, actor name, timestamp, and fee adjustment.",
        howToSteps: [
          "Click 'Job Audit Log' to inspect all historical changes or accept/decline pending operator edit proposals.",
        ],
        selectors: [],
        textTargets: [{ query: "button, [role='tab']", pattern: "Job Audit Log|Audit" }],
        preferredPlacement: "bottom",
      },
    ],
  },
  {
    id: "billing",
    title: "Billing",
    shortTitle: "Billing",
    subtitle: "Financial totals, invoice status filters, and per-booking PDF invoices.",
    href: "/billing",
    iconName: "CreditCard",
    accentColor: "amber",
    routeMatchers: ["/account/billing", "/billing"],
    estimatedSeconds: 30,
    actions: [
      {
        id: "billing-primary-kpi-card",
        title: "Financial Summary Cards",
        badge: "Metric • Paid / Due / Credits",
        summary:
          "Summarizes Total Paid, Outstanding Due, and Active Credits in your Account Preferred Currency.",
        howToSteps: [
          "Review your live balances at the top of Billing; switch currency in the header anytime to view converted totals.",
        ],
        selectors: ["main .grid > *:first-child"],
        preferredPlacement: "bottom",
      },
      {
        id: "billing-status-filter",
        title: "Invoice Status Filter",
        badge: "Field • Status Filter",
        summary:
          "Filters booked event invoices by All, Paid, Due, or Refunded/Credit.",
        howToSteps: [
          "Click Paid, Due, or All to inspect per-booking Total Cost, Paid amount, Remaining balance, and Invoice Status.",
        ],
        selectors: ["[role='tablist'] button:first-child"],
        textTargets: [
          { query: "button", pattern: "^(All|Paid|Due)" },
        ],
        preferredPlacement: "bottom",
      },
      {
        id: "billing-download-pdf-btn",
        title: "Download PDF Invoice",
        badge: "Action • PDF Invoice",
        summary:
          "Downloads an official PDF invoice for any individual booking.",
        howToSteps: [
          "Click Download / PDF on any invoice row to save the itemized receipt or settle an open balance.",
        ],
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
    title: "Profile & Security",
    shortTitle: "Profile & Team",
    subtitle: "Contact details, preferred currency, team members, and login security.",
    href: "/profile",
    iconName: "UserCog",
    accentColor: "cyan",
    routeMatchers: ["/account/profile", "/profile", "/account/notifications", "/notifications"],
    estimatedSeconds: 25,
    actions: [
      {
        id: "profile-first-input-field",
        title: "Account Details & Preferences",
        badge: "Field • Profile",
        summary:
          "Stores your name, phone, company info, and default currency so checkout pre-fills automatically.",
        howToSteps: [
          "Click any field to edit your contact details or default currency.",
        ],
        selectors: [
          "main form input:not([type='hidden'])",
          "main input:not([type='hidden'])",
        ],
        preferredPlacement: "right",
      },
      {
        id: "profile-save-or-security-btn",
        title: "Save Changes & Security Settings",
        badge: "Action • Save & Security",
        summary:
          "Saves profile edits, Passkeys, and trusted-device OTP settings.",
        howToSteps: [
          "Click Save / Update to apply changes, or manage Passkeys and corporate team roles in Security.",
        ],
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
    title: "Support",
    shortTitle: "Support",
    subtitle: "Submit verified inquiries linked to your booking reference.",
    href: "/support",
    iconName: "Headphones",
    accentColor: "rose",
    routeMatchers: ["/support"],
    estimatedSeconds: 20,
    actions: [
      {
        id: "support-first-field",
        title: "Inquiry Topic & Message Fields",
        badge: "Field • Support Details",
        summary:
          "Captures your topic, optional #TRN booking reference, and message for the 24/7 Operations Desk.",
        howToSteps: [
          "Select a category, attach your #TRN reference if related to a booking, and type your request.",
        ],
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
        title: "Submit Support Request",
        badge: "Action • Submit",
        summary:
          "Sends your ticket after automatic anti-bot reCAPTCHA verification.",
        howToSteps: [
          "Complete the security check if prompted and click Send / Submit.",
        ],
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
