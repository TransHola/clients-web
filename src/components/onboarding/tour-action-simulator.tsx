"use client"

import * as React from "react"

export type TourSimulatorKind =
  | "city-hub"
  | "mode-oneway"
  | "mode-roundtrip"
  | "mode-shuttle"
  | "passengers-stepper"
  | "calendar-date"
  | "clock-time"
  | "pickup-autocomplete"
  | "pickup-wait-duration"
  | "add-stop"
  | "dropoff-autocomplete"
  | "dropoff-wait-duration"
  | "request-price"
  | "currency-switch"
  | "search-filter"
  | "route-map"
  | "chat-voip"
  | "star-rating"
  | "invoice-payout"
  | "edit-trip"
  | "support-submit"

export function inferClientSimulatorKind(stepId: string): TourSimulatorKind {
  const id = stepId.toLowerCase()
  if (id.includes("city") || id.includes("hub")) return "city-hub"
  if (id.includes("one-way") || id.includes("oneway")) return "mode-oneway"
  if (id.includes("round-trip") || id.includes("roundtrip")) return "mode-roundtrip"
  if (id.includes("shuttle")) return "mode-shuttle"
  if (id.includes("passenger")) return "passengers-stepper"
  if (id.includes("date")) return "calendar-date"
  if (id.includes("time") && !id.includes("waiting")) return "clock-time"
  if (id.includes("pickup-waiting")) return "pickup-wait-duration"
  if (id.includes("dropoff-waiting")) return "dropoff-wait-duration"
  if (id.includes("add-destination-stop") || id.includes("add-stop")) return "add-stop"
  if (id.includes("pickup")) return "pickup-autocomplete"
  if (id.includes("final-destination") || id.includes("dropoff")) return "dropoff-autocomplete"
  if (id.includes("request-price")) return "request-price"
  if (id.includes("currency")) return "currency-switch"
  if (id.includes("journey") || id.includes("overview") || id.includes("audit")) return "route-map"
  if (id.includes("communication") || id.includes("chat") || id.includes("voip")) return "chat-voip"
  if (id.includes("review")) return "star-rating"
  if (id.includes("billing") || id.includes("pdf") || id.includes("quote")) return "invoice-payout"
  if (id.includes("edit-trip") || id.includes("eticket") || id.includes("profile")) return "edit-trip"
  if (id.includes("support")) return "support-submit"
  return "search-filter"
}

/**
 * Fast 3-option visual infographic simulator (zero "Instant Demo" badge, exact field labels,
 * demonstrating EVERY interaction method available inside the spotlighted field).
 */
export function TourActionSimulator({
  kind,
  accent = "blue",
}: {
  kind: TourSimulatorKind
  accent?: "blue" | "violet"
}) {
  // Fast 550ms 3-step visual sweep across all options of the field (clickable too!)
  const [phase, setPhase] = React.useState(0)

  React.useEffect(() => {
    setPhase(0)
    const timer = window.setInterval(() => {
      setPhase((p) => (p + 1) % 3)
    }, 550)
    return () => window.clearInterval(timer)
  }, [kind])

  const primaryBg = accent === "violet" ? "bg-violet-600" : "bg-blue-600"

  const optionCardClass = (idx: number) =>
    `flex-1 min-w-0 rounded-xl border px-2.5 py-2 transition-all duration-150 cursor-pointer ${
      phase === idx
        ? "bg-slate-800/95 border-blue-400 shadow-[0_0_0_1px_rgba(96,165,250,0.35)] scale-[1.015]"
        : "bg-slate-950/75 border-slate-800/90 opacity-75"
    }`

  return (
    <div className="relative h-[126px] w-full rounded-2xl bg-slate-900/95 border border-slate-800 p-3 overflow-hidden select-none flex items-center">
      {/* 1. PICKUP WAITING TIME DURATION & FINAL DROP-OFF WAITING TIME DURATION (Shows all 3 options: +/- | Presets Min/Hour | Manual Typing) */}
      {(kind === "pickup-wait-duration" || kind === "dropoff-wait-duration") && (
        <div className="w-full flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold">
            <span className="text-violet-300">
              {kind === "pickup-wait-duration"
                ? "Pickup Waiting Time Duration — 3 Ways to Set:"
                : "Final Drop-Off Waiting Time Duration — 3 Ways to Set:"}
            </span>
            <span className="text-emerald-300 tabular-nums">
              {kind === "pickup-wait-duration"
                ? phase === 0
                  ? "Arrive 9:00 → Depart 9:15"
                  : phase === 1
                  ? "Arrive 9:00 → Depart 9:30"
                  : "Arrive 9:00 → Depart 9:45"
                : phase === 0
                ? "Arrive 10:15 → Finish 10:30"
                : phase === 1
                ? "Arrive 10:15 → Finish 11:15"
                : "Arrive 10:15 → Finish 12:45"}
            </span>
          </div>

          <div className="flex items-stretch gap-2">
            {/* Option 1: Tap + / - */}
            <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
              <div className="text-[10px] font-extrabold text-slate-400 mb-1">1. Click + / −</div>
              <div className="h-7 rounded-lg bg-white text-slate-900 px-2 flex items-center justify-between border border-violet-300">
                <span className="text-[11px] font-black">
                  15 <span className="text-violet-600 text-[10px]">min</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-4 h-4 rounded-full bg-violet-100 text-violet-800 text-xs font-bold flex items-center justify-center">
                    −
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full text-xs font-black flex items-center justify-center ${
                      phase === 0 ? "bg-violet-600 text-white scale-110" : "bg-violet-100 text-violet-800"
                    }`}
                  >
                    +
                  </span>
                </span>
              </div>
            </div>

            {/* Option 2: Click Time -> Predefined Presets + Min/Hour */}
            <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
              <div className="flex items-center justify-between text-[10px] font-extrabold text-slate-400 mb-1">
                <span>2. Click Time → Preset</span>
                <span className="px-1 rounded bg-violet-600 text-white text-[9px]">Min | Hr</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(kind === "pickup-wait-duration"
                  ? ["10m", "15m", "30m", "1h"]
                  : ["15m", "30m", "1h", "2h"]
                ).map((p, i) => (
                  <span
                    key={p}
                    className={`py-1 rounded text-[10px] font-black text-center border ${
                      phase === 1 && i === 2
                        ? "bg-violet-600 text-white border-violet-400"
                        : "bg-slate-900 text-slate-300 border-slate-700"
                    }`}
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>

            {/* Option 3: Type Custom Duration Manually */}
            <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
              <div className="text-[10px] font-extrabold text-slate-400 mb-1">3. Type Manually</div>
              <div className="h-7 rounded-lg bg-white text-slate-900 px-2 flex items-center justify-between border-2 border-violet-500">
                <span className="text-[11px] font-black tabular-nums">
                  {kind === "pickup-wait-duration" ? "45m" : "2h 30m"}
                  <span className="text-violet-600 animate-pulse">|</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[9px] font-black">
                  Enter ↵
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. PASSENGERS FIELD (Shows both +/- and Manual Keyboard Entry) */}
      {kind === "passengers-stepper" && (
        <div className="w-full flex items-stretch gap-2.5">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Click + / − Buttons</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2.5 flex items-center justify-between border border-blue-400">
              <span className="text-xs font-black">👥 14</span>
              <span className="flex items-center gap-1">
                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-xs font-bold">
                  −
                </span>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-black ${phase === 0 ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-800"}`}>
                  +
                </span>
              </span>
            </div>
          </div>

          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">2. Or Type Exact Number</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2.5 flex items-center justify-between border-2 border-blue-500">
              <span className="text-xs font-black tabular-nums">
                👥 32<span className="text-blue-600 animate-pulse">|</span>
              </span>
              <span className="text-[10px] font-bold text-slate-400">1–999</span>
            </div>
          </div>

          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Auto-Sizes Fleet</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-emerald-500/40 px-2.5 flex items-center justify-between text-[11px] font-black text-emerald-300">
              <span>Mini Coach (33 Seats)</span>
              <span>✓</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. CITY / COUNTRY HUB SELECTOR (Shows Browse List | Search City | GPS Locate) */}
      {kind === "city-hub" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Click Change</div>
            <div className="h-8 rounded-full bg-white text-slate-900 px-3 flex items-center justify-between text-[11px] font-black">
              <span>🇦🇪 Dubai, UAE</span>
              <span className="text-blue-600">Change ▾</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">2. Search or Pick City</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2.5 flex items-center justify-between text-[11px] font-bold text-white">
              <span>🔍 Abu Dhabi / Riyadh</span>
              <span className="text-blue-400">✓</span>
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Or GPS Locate</div>
            <div className="h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/40 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-black text-emerald-300">
              <span>⌖</span>
              <span>Current City (km/mi)</span>
            </div>
          </div>
        </div>
      )}

      {/* 4. TRIP MODES (One Way | Round Trip | Shuttle) */}
      {(kind === "mode-oneway" || kind === "mode-roundtrip" || kind === "mode-shuttle") && (
        <div className="w-full flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              {[
                { k: "mode-oneway", label: "⇀ One Way" },
                { k: "mode-roundtrip", label: "⇄ Round Trip" },
                { k: "mode-shuttle", label: "↺ Shuttle" },
              ].map((pill) => {
                const active = pill.k === kind
                return (
                  <span
                    key={pill.k}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold border ${
                      active
                        ? `${primaryBg} text-white border-blue-300 shadow`
                        : "bg-slate-800/70 text-slate-400 border-slate-700"
                    }`}
                  >
                    {pill.label}
                  </span>
                )
              })}
            </div>
            <div className="text-[11px] font-bold text-slate-300">
              {kind === "mode-oneway"
                ? "Direct Pickup → Optional Stops → Final Destination (+ Multi-Transfer option)"
                : kind === "mode-roundtrip"
                ? "Single or Multi-Day Dates + Start & End Times + Match Route or Hourly Standby"
                : "Vehicles Count + Start & End Window + Automatic Continuous Loop Calculation"}
            </div>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-black shrink-0">
            {kind === "mode-oneway" && <span className="text-blue-300">▶ A ━━{phase >= 1 ? "■ ━━" : ""}➤ ⚑ B</span>}
            {kind === "mode-roundtrip" && (
              <div className="flex flex-col text-[11px]">
                <span className="text-blue-300">Leg 1: A ━━➤ B</span>
                <span className="text-emerald-300">Leg 2: B ━━➤ A</span>
              </div>
            )}
            {kind === "mode-shuttle" && <span className="text-violet-300">↺ Loop #{phase + 1} • Continuous</span>}
          </div>
        </div>
      )}

      {/* 5. START DATE FIELD (Single Date | Multi-Day Range | Clear ×) */}
      {kind === "calendar-date" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Single Date</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2.5 flex items-center gap-1.5 text-[11px] font-black">
              <span className="text-blue-600">📅</span>
              <span>Dec 28, 2026</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">2. Multi-Day (Round Trip)</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2 flex items-center justify-center gap-1">
              {[28, 29, 30].map((d) => (
                <span key={d} className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10.5px] font-black">
                  {d}
                </span>
              ))}
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Clear &amp; Re-pick</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2.5 flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-400">Pick date</span>
              <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-black">
                ×
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 6. START TIME FIELD (15-Min Slots | Same-Day Valid Filter | End Time Pair) */}
      {kind === "clock-time" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Pick 15-Min Slot</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2.5 flex items-center justify-between text-[11px] font-black">
              <span>🕘 9:00 AM</span>
              <span>▾</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">2. Scroll Time List</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2 flex items-center justify-around text-[10.5px] font-bold">
              <span className="text-slate-400">8:45</span>
              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-black">9:00 AM</span>
              <span className="text-slate-400">9:15</span>
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Round Trip Start/End</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2 flex items-center justify-center gap-1.5 text-[10.5px] font-extrabold text-emerald-300">
              <span>Start 9:00</span>
              <span>→</span>
              <span>End 5:00 PM</span>
            </div>
          </div>
        </div>
      )}

      {/* 7. PICKUP & FINAL DESTINATION FIELDS (Recent/Popular + Type Search | GPS Target Icon | Drag Map Pin) */}
      {(kind === "pickup-autocomplete" || kind === "dropoff-autocomplete") && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Type or Pick Recent</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2 flex items-center gap-1.5 text-[10.5px] font-black truncate">
              <span className={kind === "pickup-autocomplete" ? "text-slate-900" : "text-blue-600"}>
                {kind === "pickup-autocomplete" ? "▶" : "⚑"}
              </span>
              <span className="truncate">
                {kind === "pickup-autocomplete" ? "DXB Terminal 3" : "Louvre Abu Dhabi"}
              </span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">
              {kind === "pickup-autocomplete" ? "2. Click GPS Icon (⌖)" : "2. Reuse Pickup (⌖)"}
            </div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2.5 flex items-center justify-between text-[11px] font-bold text-emerald-300">
              <span>{kind === "pickup-autocomplete" ? "Current Location" : "Match Origin"}</span>
              <span className="w-5 h-5 rounded bg-blue-600 text-white flex items-center justify-center text-xs">
                ⌖
              </span>
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Or Drag Map Pin</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-bold text-blue-300">
              <span>📍</span>
              <span>Fine-Tune Curb Pin</span>
            </div>
          </div>
        </div>
      )}

      {/* 8. ADD DESTINATION STOP (+ Add Stop | Stop Address + Stop Waiting Time | Remove ×) */}
      {kind === "add-stop" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Click + Add Stop</div>
            <div className="h-8 rounded-lg bg-violet-500/20 border border-violet-400/50 px-2.5 flex items-center gap-1.5 text-[11px] font-black text-violet-200">
              <span className="w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center text-xs">
                +
              </span>
              <span>Destination Stop</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">2. Address &amp; Stop Wait</div>
            <div className="h-8 rounded-lg bg-white text-slate-900 px-2 flex items-center justify-between text-[10.5px] font-black">
              <span className="truncate">■ Stop 1</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800">15m −/+</span>
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Remove Stop (×)</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2.5 flex items-center justify-between text-[11px] font-bold text-slate-300">
              <span>Delete Stop Row</span>
              <span className="w-5 h-5 rounded-full bg-rose-500/20 border border-rose-400 text-rose-300 flex items-center justify-center font-black">
                ×
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 9. REQUEST PRICE CTA */}
      {kind === "request-price" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">1. Click Request Price</div>
            <div className="h-8 rounded-lg bg-blue-600 text-white px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-black">
              <span>⚡</span>
              <span>REQUEST PRICE</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">2. Pick Fleet &amp; Add-Ons</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-emerald-500/40 px-2 flex items-center justify-center text-[10.5px] font-black text-emerald-300">
              #1 Best Price + Meet &amp; Greet
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1.5">3. Book or Lock 18h Quote</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2 flex items-center justify-center text-[10.5px] font-bold text-white">
              Book Now · Save PDF Quote
            </div>
          </div>
        </div>
      )}

      {/* 10. ACCOUNT PREFERRED CURRENCY */}
      {kind === "currency-switch" && (
        <div className="w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {["AED", "USD", "EUR", "GBP"].map((code, idx) => (
              <span
                key={code}
                className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all duration-150 ${
                  phase === idx % 3 && idx < 3
                    ? `${primaryBg} text-white border-blue-300 scale-105`
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                {code}
              </span>
            ))}
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-right">
            <div className="text-sm font-black text-emerald-300 tabular-nums">
              {phase === 0 ? "AED 1,100.00" : phase === 1 ? "USD $299.50" : "EUR €276.40"}
            </div>
            <div className="text-[10.5px] font-bold text-slate-400">All Rates &amp; Invoices Converted</div>
          </div>
        </div>
      )}

      {/* 11. ROUTE MAP & BOOKED VS ACTUAL */}
      {kind === "route-map" && (
        <div className="w-full flex items-center justify-between gap-3">
          <svg viewBox="0 0 180 54" className="w-44 h-14 shrink-0">
            <path d="M 14 40 Q 65 8, 164 16" fill="none" stroke="#3b82f6" strokeWidth="4" strokeLinecap="round" />
            <path
              d="M 164 22 Q 95 48, 14 44"
              fill="none"
              stroke="#10b981"
              strokeWidth="3"
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
            <circle cx="14" cy="40" r="5" fill="#10b981" />
            <circle cx="164" cy="18" r="5" fill="#3b82f6" />
            <circle
              cx={phase === 0 ? 45 : phase === 1 ? 105 : 155}
              cy={phase === 0 ? 27 : phase === 1 ? 15 : 17}
              r="5.5"
              fill="#ffffff"
              stroke="#2563eb"
              strokeWidth="2.5"
            />
          </svg>
          <div className="flex flex-col gap-1 text-xs">
            <span className="font-black text-white">Live Road Polyline &amp; Assigned Fleet Specs</span>
            <span className="text-[11px] text-emerald-300 font-bold">
              Booked Itinerary vs. Actual Timestamps &amp; Audit Log
            </span>
          </div>
        </div>
      )}

      {/* 12. COMMUNICATION: CHAT + EMOJIS + ATTACHMENTS + VOIP */}
      {kind === "chat-voip" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1">1. Chat &amp; Emojis</div>
            <div className="h-8 rounded-lg bg-blue-600 text-white px-2.5 flex items-center justify-between text-[10.5px] font-bold">
              <span>Ready 😊</span>
              <span className="text-sky-200">✓✓ Viewed</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1">2. Attach Files</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-200">
              <span>📎</span>
              <span>Photo / PDF</span>
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1">3. Live VoIP Call</div>
            <div className="h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-black text-emerald-300">
              <span>📞</span>
              <span>Floating Call Bar</span>
            </div>
          </div>
        </div>
      )}

      {/* 13. 0.25-STEP FRACTIONAL STAR REVIEWS */}
      {kind === "star-rating" && (
        <div className="w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 text-2xl">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className="text-amber-400">★</span>
            ))}
            <span className="text-amber-300">{phase === 0 ? "☆" : "★"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {["4.25 ★", "4.50 ★", "4.75 ★"].map((lbl, idx) => (
              <span
                key={lbl}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-black border tabular-nums ${
                  phase === idx
                    ? "bg-amber-500/25 border-amber-400 text-amber-200 scale-105"
                    : "bg-slate-950 border-slate-800 text-slate-400"
                }`}
              >
                {lbl}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 14. BILLING & QUOTATION PDF / LEDGER */}
      {kind === "invoice-payout" && (
        <div className="w-full flex items-stretch gap-2">
          <div onClick={() => setPhase(0)} className={optionCardClass(0)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1">1. Cost Breakdown</div>
            <div className="h-8 rounded-lg bg-slate-900 border border-slate-700 px-2.5 flex items-center justify-between text-[10.5px] font-black text-white">
              <span>Paid / Due</span>
              <span className="text-emerald-300">AED</span>
            </div>
          </div>
          <div onClick={() => setPhase(1)} className={optionCardClass(1)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1">2. Status Pill</div>
            <div className="h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/40 px-2.5 flex items-center justify-center text-[11px] font-black text-emerald-300">
              ✓ PAID · 0.00 Due
            </div>
          </div>
          <div onClick={() => setPhase(2)} className={optionCardClass(2)}>
            <div className="text-[10px] font-extrabold text-slate-400 mb-1">3. Export / Book</div>
            <div className="h-8 rounded-lg bg-blue-600 text-white px-2.5 flex items-center justify-center text-[11px] font-black">
              ⬇ Download PDF
            </div>
          </div>
        </div>
      )}

      {/* 15. EDIT TRIP / SUPPORT / SEARCH FILTER */}
      {(kind === "edit-trip" || kind === "support-submit" || kind === "search-filter") && (
        <div className="w-full flex items-center justify-between gap-3">
          <div className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-200 flex items-center gap-2">
            <span>{kind === "edit-trip" ? "✏️" : kind === "support-submit" ? "🛡️" : "🔍"}</span>
            <span>
              {kind === "edit-trip"
                ? phase === 0
                  ? "1. Click Edit Trip (or Profile Field)"
                  : phase === 1
                  ? "2. Update Passengers, Stops, or Time"
                  : "3. Save — Net Difference Recalculated ✓"
                : kind === "support-submit"
                ? phase === 0
                  ? "1. Select Topic & Optional #TRN Reference"
                  : phase === 1
                  ? "2. Protected by reCAPTCHA Check"
                  : "3. Submit to 24/7 Operations Desk ✓"
                : phase === 0
                ? "1. Click Tab or Type #TRN / City in Search"
                : phase === 1
                ? "2. Instant Real-Time List Filtering"
                : "3. Click Clear (×) to Reset View ✓"}
            </span>
          </div>
          <span className={`px-3 py-2 rounded-xl text-xs font-black ${primaryBg} text-white shrink-0`}>
            {phase === 2 ? "Applied ✓" : `Step ${phase + 1}/3`}
          </span>
        </div>
      )}
    </div>
  )
}
