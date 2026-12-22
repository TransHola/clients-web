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
  | "wait-duration"
  | "add-stop"
  | "dropoff-autocomplete"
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
  if (id.includes("time")) return "clock-time"
  if (id.includes("pickup-wait") || id.includes("dropoff-wait") || id.includes("waiting")) return "wait-duration"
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
 * Ultra-fast (~1.2s loop) 60fps micro-infographic simulator demonstrating each field's exact interaction
 * at a glance so first-time users understand the control instantaneously.
 */
export function TourActionSimulator({
  kind,
  accent = "blue",
}: {
  kind: TourSimulatorKind
  accent?: "blue" | "violet"
}) {
  // Fast 3-phase tick (0 -> 1 -> 2 every 450ms => complete visual story in ~1.35s!)
  const [phase, setPhase] = React.useState(0)

  React.useEffect(() => {
    setPhase(0)
    const timer = window.setInterval(() => {
      setPhase((p) => (p + 1) % 3)
    }, 450)
    return () => window.clearInterval(timer)
  }, [kind])

  const primaryBg = accent === "violet" ? "bg-violet-600" : "bg-blue-600"
  const primaryBorder = accent === "violet" ? "border-violet-400/50" : "border-blue-400/50"
  const primarySoft = accent === "violet" ? "bg-violet-500/20 text-violet-200" : "bg-blue-500/20 text-blue-200"

  return (
    <div className="relative h-[108px] w-full rounded-xl bg-slate-900/95 border border-slate-800 px-3.5 py-2.5 overflow-hidden select-none flex items-center justify-between gap-3">
      {/* Subtle animated grid backdrop */}
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      />

      {/* Live Fast-Sim Badge */}
      <span className="absolute top-2 right-2.5 z-10 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800/90 border border-slate-700/80 text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-300">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
        Instant Demo
      </span>

      {kind === "city-hub" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="flex flex-col gap-1.5">
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-extrabold transition-all duration-150 ${
                phase === 0
                  ? "bg-slate-800 border-slate-700 text-slate-200"
                  : "bg-blue-600/25 border-blue-400 text-white scale-[1.03]"
              }`}
            >
              <span>🇦🇪</span>
              <span>{phase < 2 ? "Abu Dhabi, UAE" : "Dubai, UAE"}</span>
              <span className="text-blue-300 underline">Change ▾</span>
            </div>
            <div className="text-[11px] text-slate-400 font-semibold">
              {phase === 0 ? "1. Tap Change" : phase === 1 ? "2. Pick Operating Hub" : "✓ Local Rates & GIS Synced"}
            </div>
          </div>
          <div className="flex flex-col gap-1 bg-slate-950/90 border border-slate-800 rounded-lg p-1.5 w-36">
            <div className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${phase < 2 ? "bg-slate-800 text-white" : "text-slate-400"}`}>
              🇦🇪 Abu Dhabi
            </div>
            <div className={`px-2 py-0.5 rounded text-[10.5px] font-bold transition-all duration-150 ${phase >= 1 ? `${primaryBg} text-white` : "text-slate-400"}`}>
              🇦🇪 Dubai, UAE {phase === 2 ? "✓" : ""}
            </div>
          </div>
        </div>
      )}

      {(kind === "mode-oneway" || kind === "mode-roundtrip" || kind === "mode-shuttle") && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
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
                  className={`px-2.5 py-1.5 rounded-full text-[11px] font-extrabold border transition-all duration-150 ${
                    active
                      ? `${primaryBg} text-white border-white/30 shadow-md ${phase === 1 ? "scale-105 ring-2 ring-blue-400/50" : ""}`
                      : "bg-slate-800/70 text-slate-400 border-slate-700"
                  }`}
                >
                  {pill.label}
                </span>
              )
            })}
          </div>
          <div className="flex items-center gap-2 bg-slate-950/85 border border-slate-800 rounded-xl px-3 py-2 min-w-[145px] justify-center">
            {kind === "mode-oneway" && (
              <div className="flex items-center gap-1.5 text-xs font-black text-blue-300">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <span>A</span>
                <span className="text-slate-500">━━{phase >= 1 ? "➤" : "─"}</span>
                <span>B</span>
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-400" />
              </div>
            )}
            {kind === "mode-roundtrip" && (
              <div className="flex flex-col items-center text-[10.5px] font-black">
                <span className="text-blue-300">Outbound: A ━━➤ B</span>
                <span className={`transition-opacity duration-150 ${phase >= 1 ? "opacity-100 text-emerald-300" : "opacity-40 text-slate-500"}`}>
                  Return: B ━━➤ A ✓
                </span>
              </div>
            )}
            {kind === "mode-shuttle" && (
              <div className="flex items-center gap-1.5 text-[11px] font-black text-violet-300">
                <span className={`inline-block transition-transform duration-300 ${phase === 1 ? "rotate-180" : phase === 2 ? "rotate-360" : ""}`}>
                  ↺
                </span>
                <span>Loop #{phase + 1} Active</span>
              </div>
            )}
          </div>
        </div>
      )}

      {kind === "passengers-stepper" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-4 pr-20">
          <div className="flex items-center gap-2 bg-white text-slate-900 rounded-xl px-3 py-2 shadow-sm border-2 border-blue-500">
            <span className="text-xs font-bold text-slate-500">👥 Pax:</span>
            <span className="text-base font-black w-8 text-center tabular-nums">
              {phase === 0 ? "1" : phase === 1 ? "14" : "28"}
            </span>
            <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-sm">
              −
            </span>
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-sm transition-transform duration-150 ${
                phase >= 1 ? "bg-blue-600 text-white scale-110" : "bg-slate-200 text-slate-800"
              }`}
            >
              +
            </span>
          </div>
          <div className="flex flex-col gap-1 text-xs">
            <span className="font-extrabold text-white">
              {phase === 0 ? "Sedan (1–3 Pax)" : phase === 1 ? "Executive Van (14 Pax)" : "Mini Coach (28 Pax) ✓"}
            </span>
            <span className="text-[11px] text-emerald-300 font-semibold">
              ⏱ Smart Wait: {phase === 0 ? "10m" : phase === 1 ? "15m" : "20m"} Auto-Tuned
            </span>
          </div>
        </div>
      )}

      {kind === "calendar-date" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-4 pr-20">
          <div className="bg-white text-slate-900 rounded-xl px-3 py-2 border-2 border-blue-500 flex items-center gap-2">
            <span className="text-blue-600 font-bold text-sm">📅</span>
            <span className="text-xs font-black">
              {phase === 0 ? "Pick date" : "Dec 28, 2026 ✓"}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1 bg-slate-950 border border-slate-800 p-1.5 rounded-lg">
            {[25, 26, 27, 28, 29].map((d) => (
              <span
                key={d}
                className={`w-6 h-6 rounded text-[10.5px] font-extrabold flex items-center justify-center transition-all duration-150 ${
                  d === 28 && phase >= 1
                    ? `${primaryBg} text-white scale-110 shadow`
                    : "bg-slate-800/80 text-slate-400"
                }`}
              >
                {d}
              </span>
            ))}
          </div>
        </div>
      )}

      {kind === "clock-time" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-4 pr-20">
          <div className="bg-white text-slate-900 rounded-xl px-3 py-2 border-2 border-blue-500 flex items-center gap-2">
            <span className="text-blue-600 text-sm">🕘</span>
            <span className="text-xs font-black tabular-nums">
              {phase === 0 ? "08:30 AM" : "09:00 AM ▾"}
            </span>
          </div>
          <div className="flex flex-col gap-1 bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-1.5">
            <span className="text-[11px] font-extrabold text-emerald-400">
              Arrive {phase === 0 ? "8:30 AM" : "9:00 AM"}
            </span>
            <span className="text-[10.5px] font-bold text-violet-300">
              Depart {phase === 0 ? "8:40 AM" : "9:10 AM"} • Staged On Time
            </span>
          </div>
        </div>
      )}

      {(kind === "pickup-autocomplete" || kind === "dropoff-autocomplete") && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="flex-1 flex flex-col gap-1">
            <div className="bg-white text-slate-900 rounded-lg px-2.5 py-1.5 border-2 border-blue-500 flex items-center gap-2 text-xs font-extrabold">
              <span className={kind === "pickup-autocomplete" ? "text-slate-900" : "text-blue-600"}>
                {kind === "pickup-autocomplete" ? "▶" : "⚑"}
              </span>
              <span className="truncate">
                {phase === 0
                  ? kind === "pickup-autocomplete"
                    ? "Typing: Dubai Airp..."
                    : "Typing: Louvre Abu..."
                  : kind === "pickup-autocomplete"
                  ? "DXB Airport Terminal 3 ✓"
                  : "Louvre Abu Dhabi, Saadiyat ✓"}
              </span>
            </div>
            <div
              className={`px-2.5 py-1 rounded-md text-[10.5px] font-bold transition-all duration-150 ${
                phase === 1
                  ? `${primaryBg} text-white`
                  : "bg-slate-800/80 text-emerald-300"
              }`}
            >
              {phase <= 1
                ? "📍 Tap Sovereign GIS Curb Suggestion"
                : "✓ Road-Curb Pin & Live OSRM Route Locked"}
            </div>
          </div>
        </div>
      )}

      {kind === "wait-duration" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-4 pr-20">
          <div className="flex items-center gap-2 bg-violet-950/70 border border-violet-400/50 rounded-xl px-3 py-2">
            <span className="text-xs font-black text-white tabular-nums">
              ⏱ {phase === 0 ? "10 min" : phase === 1 ? "15 min" : "20 min"}
            </span>
            <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center text-xs font-bold">
              −
            </span>
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-black transition-transform duration-150 ${
                phase >= 1 ? "bg-violet-500 text-white scale-110" : "bg-slate-700 text-white"
              }`}
            >
              +
            </span>
          </div>
          <div className="flex flex-col gap-0.5 text-xs">
            <span className="font-extrabold text-violet-200">Smart Boarding / Offload Buffer</span>
            <span className="text-[11px] text-emerald-300 font-semibold">
              ✓ Auto-updates Departure & Total ETA
            </span>
          </div>
        </div>
      )}

      {kind === "add-stop" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-all duration-150 ${
              phase === 0
                ? "bg-violet-500/20 border-violet-400 text-violet-200 scale-105"
                : "bg-slate-800 border-slate-700 text-slate-300"
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center text-xs font-black">
              +
            </span>
            <span>Add Stop</span>
          </div>
          <div className="flex-1 flex items-center justify-center gap-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-2 text-[11px] font-extrabold">
            <span className="text-emerald-400">▶ Pickup</span>
            <span className="text-slate-600">→</span>
            <span
              className={`px-2 py-0.5 rounded-md transition-all duration-150 ${
                phase >= 1
                  ? "bg-violet-600 text-white scale-105"
                  : "bg-slate-800/40 text-slate-500"
              }`}
            >
              ■ Stop 1 (15m)
            </span>
            <span className="text-slate-600">→</span>
            <span className="text-blue-400">⚑ Final</span>
          </div>
        </div>
      )}

      {kind === "request-price" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div
            className={`px-3.5 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 transition-all duration-150 ${
              phase === 0
                ? "bg-white text-slate-950 scale-105 shadow-lg"
                : `${primaryBg} text-white`
            }`}
          >
            <span className="text-amber-400">⚡</span>
            <span>REQUEST PRICE</span>
          </div>
          <div
            className={`flex-1 bg-slate-950/90 border rounded-xl px-3 py-1.5 transition-all duration-150 ${
              phase >= 1 ? "border-emerald-500/60 opacity-100" : "border-slate-800 opacity-60"
            }`}
          >
            <div className="text-[11px] font-black text-emerald-300">#1 Recommended Fleet • &lt;30s</div>
            <div className="text-[10.5px] font-bold text-slate-300">Best Price • Lowest CO₂ • Guaranteed</div>
          </div>
        </div>
      )}

      {kind === "currency-switch" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="flex items-center gap-1.5">
            {["AED", "USD", "EUR"].map((code, idx) => (
              <span
                key={code}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-black border transition-all duration-150 ${
                  phase === idx
                    ? `${primaryBg} text-white border-white/30 scale-105`
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                {code}
              </span>
            ))}
          </div>
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-2 text-right">
            <div className="text-xs font-black text-emerald-300 tabular-nums">
              {phase === 0 ? "AED 1,100.00" : phase === 1 ? "USD $299.50" : "EUR €276.40"}
            </div>
            <div className="text-[10px] font-bold text-slate-400">Synced Across Quotes &amp; Billing</div>
          </div>
        </div>
      )}

      {kind === "route-map" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <svg viewBox="0 0 180 54" className="w-44 h-14 shrink-0">
            <path
              d="M 14 40 Q 65 8, 164 16"
              fill="none"
              stroke="#3b82f6"
              strokeWidth="4"
              strokeLinecap="round"
            />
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
          <div className="flex flex-col gap-0.5 text-xs">
            <span className="font-black text-white">Real OSRM Road Geometry</span>
            <span className="text-[11px] text-emerald-300 font-bold">
              Booked vs. Actual Timestamps Synced
            </span>
          </div>
        </div>
      )}

      {kind === "chat-voip" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="flex flex-col gap-1 flex-1">
            <div className="self-start px-2.5 py-1 rounded-xl bg-slate-800 text-[11px] font-bold text-slate-200">
              📍 Chauffeur staged at VIP Gate 😊📎
            </div>
            <div className="self-end px-2.5 py-1 rounded-xl bg-blue-600 text-[11px] font-bold text-white flex items-center gap-1.5">
              <span>On our way out!</span>
              <span className="text-[10px] text-sky-200">{phase >= 1 ? "✓✓ Viewed" : "✓ Sent"}</span>
            </div>
          </div>
          <div className="px-2.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-black">
            📞 VoIP Live
          </div>
        </div>
      )}

      {kind === "star-rating" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="flex items-center gap-1 text-lg">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className="text-amber-400">★</span>
            ))}
            <span className="text-amber-300">{phase === 0 ? "☆" : "★"}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-black tabular-nums">
            {phase === 0 ? "4.25 ★" : phase === 1 ? "4.50 ★" : "4.75 ★"} Precision Rating
          </div>
        </div>
      )}

      {kind === "invoice-payout" && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-1.5">
            <div className="text-[10.5px] font-bold text-slate-400">INV #TRN-9042</div>
            <div className="text-xs font-black text-emerald-300">Paid • Remaining 0.00</div>
          </div>
          <div
            className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-all duration-150 ${
              phase >= 1 ? `${primaryBg} text-white ${primaryBorder} scale-105` : `${primarySoft} border-slate-700`
            }`}
          >
            ⬇ Download PDF {phase === 2 ? "✓" : ""}
          </div>
        </div>
      )}

      {(kind === "edit-trip" || kind === "support-submit" || kind === "search-filter") && (
        <div className="relative z-10 w-full flex items-center justify-between gap-3 pr-20">
          <div className="bg-slate-950/90 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-200 flex items-center gap-2">
            <span>{kind === "edit-trip" ? "✏️" : kind === "support-submit" ? "🛡️" : "🔍"}</span>
            <span>
              {kind === "edit-trip"
                ? phase === 0
                  ? "Click Edit Trip"
                  : "+2 Pax & +1 Stop → Net Delta Synced ✓"
                : kind === "support-submit"
                ? phase === 0
                  ? "Topic + #TRN Reference"
                  : "Anti-Bot Verified • Sent to 24/7 Desk ✓"
                : phase === 0
                ? "Filter / Search #TRN..."
                : "Instant Real-Time Match ✓"}
            </span>
          </div>
          <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${primaryBg} text-white`}>
            {phase === 2 ? "Done ✓" : "Click →"}
          </span>
        </div>
      )}
    </div>
  )
}
