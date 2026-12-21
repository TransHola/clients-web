"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  X,
  PlusCircle,
  FileText,
  CalendarCheck,
  MapPin,
  CreditCard,
  UserCog,
  Headphones,
  Compass,
  Layers,
  Lightbulb,
  ArrowUpRight,
  Clock,
  PhoneCall,
  MessageSquare,
  Paperclip,
  Star,
  ShieldCheck,
  Coins,
} from "lucide-react"
import {
  CLIENT_TOUR_MODULES,
  resolveClientModuleForPathname,
  type ClientTourModule,
  type ClientModuleActionStep,
  type ClientVisualSceneType,
} from "@/lib/onboarding/client-tour-catalog"

const EXCLUDED_PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/reset-password",
  "/update-password",
  "/verify",
  "/auth",
]

interface OnboardingPersistedState {
  welcomeCompleted: boolean
  completedModules: string[]
  completedActions: string[]
  dismissedNewModuleHints: string[]
  updatedAt: string
}

const DEFAULT_PERSISTED_STATE: OnboardingPersistedState = {
  welcomeCompleted: false,
  completedModules: [],
  completedActions: [],
  dismissedNewModuleHints: [],
  updatedAt: "",
}

function readCurrentClientIdentityKey(): { userKey: string; displayName: string } | null {
  if (typeof document === "undefined") return null
  try {
    const rawCookies = document.cookie.split(";")
    for (let i = rawCookies.length - 1; i >= 0; i--) {
      const trimmed = rawCookies[i].trim()
      if (!trimmed.startsWith("cw_client_session=")) continue
      const token = decodeURIComponent(trimmed.slice("cw_client_session=".length))
      const parts = token.split(".")
      if (parts.length !== 3) continue
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
      const padded = b64 + "===".slice((b64.length + 3) % 4)
      const json = JSON.parse(atob(padded))
      if (json?.sub && json?.email) {
        const name =
          json?.user_metadata?.first_name ||
          json?.user_metadata?.full_name ||
          String(json.email).split("@")[0]
        return {
          userKey: String(json.sub),
          displayName: String(name || "there").trim(),
        }
      }
    }
  } catch {}
  return null
}

function getStorageKey(userKey: string): string {
  return `th_client_onboarding_v2::${userKey}`
}

function loadOnboardingState(userKey: string): OnboardingPersistedState {
  if (typeof window === "undefined") return DEFAULT_PERSISTED_STATE
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey))
    if (!raw) return DEFAULT_PERSISTED_STATE
    const parsed = JSON.parse(raw)
    return {
      welcomeCompleted: Boolean(parsed?.welcomeCompleted),
      completedModules: Array.isArray(parsed?.completedModules) ? parsed.completedModules : [],
      completedActions: Array.isArray(parsed?.completedActions) ? parsed.completedActions : [],
      dismissedNewModuleHints: Array.isArray(parsed?.dismissedNewModuleHints)
        ? parsed.dismissedNewModuleHints
        : [],
      updatedAt: String(parsed?.updatedAt || ""),
    }
  } catch {
    return DEFAULT_PERSISTED_STATE
  }
}

function saveOnboardingState(userKey: string, next: OnboardingPersistedState) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      getStorageKey(userKey),
      JSON.stringify({ ...next, updatedAt: new Date().toISOString() })
    )
  } catch {}
}

function renderModuleIcon(name: ClientTourModule["iconName"], className = "w-4 h-4") {
  switch (name) {
    case "PlusCircle":
      return <PlusCircle className={className} />
    case "FileText":
      return <FileText className={className} />
    case "CalendarCheck":
      return <CalendarCheck className={className} />
    case "MapPin":
      return <MapPin className={className} />
    case "CreditCard":
      return <CreditCard className={className} />
    case "UserCog":
      return <UserCog className={className} />
    case "Headphones":
      return <Headphones className={className} />
    default:
      return <Compass className={className} />
  }
}

/**
 * Rich interactive visual micro-simulation stage demonstrating how each Client Portal action works in real life.
 */
function ActionVisualDemonstrationStage({ scene }: { scene: ClientVisualSceneType }) {
  if (scene === "booking_route_quote" || scene === "smart_wait_ai") {
    return (
      <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-3 select-none">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-400/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            Round Trip • 25 Passengers
          </span>
          <span className="text-emerald-400 font-bold">100% Verified OSRM Route</span>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
              <div className="truncate">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Pickup Origin • 09:00 AM</div>
                <div className="text-xs font-bold text-white truncate">Etihad Towers, Abu Dhabi</div>
              </div>
            </div>
            <span
              title="Pickup waiting duration"
              className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-extrabold shrink-0"
            >
              ⏱ 20m Pickup Wait
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-blue-500/30 px-3 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
              <div className="truncate">
                <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">Intermediate Stop • Louvre</div>
                <div className="text-xs font-bold text-white truncate">Saadiyat Cultural District</div>
              </div>
            </div>
            <span
              title="Stop waiting duration"
              className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-extrabold shrink-0"
            >
              ⏱ 45m Stop Wait
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-400 shrink-0" />
              <div className="truncate">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Final Destination • 11:15 AM</div>
                <div className="text-xs font-bold text-white truncate">Yas Island Marina Circuit</div>
              </div>
            </div>
            <span
              title="Final Drop Off Waiting duration"
              className="px-2 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[10px] font-extrabold shrink-0"
            >
              ⏱ 15m Drop-Off Wait
            </span>
          </div>
        </div>
      </div>
    )
  }

  if (scene === "recommended_fleet" || scene === "quotations_lock") {
    return (
      <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-2.5 select-none">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-300">
            Recommended Fleet Engine
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
            18h Guaranteed Rate Lock
          </span>
        </div>
        <div className="rounded-xl bg-gradient-to-r from-blue-950/90 to-slate-900 border-2 border-blue-500 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-white">1 × Mini Coach</span>
                <span className="px-2 py-0.5 rounded-md bg-blue-500 text-white text-[10px] font-extrabold">
                  Best Price & Lowest CO₂
                </span>
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                33 Seats • 30 Bags • 185g CO₂/pax-km
              </div>
            </div>
            <div className="text-right">
              <div className="text-base font-black text-emerald-400">AED 1,371</div>
              <div className="text-[10px] text-slate-400">incl. Meet & Greet + 5% VAT</div>
            </div>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-800 text-[11px]">
            <span className="text-emerald-300 font-semibold">✓ Airport Meet & Greet (+AED 95 included)</span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold">Book Now →</span>
          </div>
        </div>
      </div>
    )
  }

  if (scene === "my_bookings_manage" || scene === "edit_trip_recalc") {
    return (
      <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-2.5 select-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-white">#TRN-8492KP</span>
            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px] font-bold">
              Bus Rentals • Round Trip • 28 Pax
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-extrabold">
            CONFIRMED
          </span>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5 flex items-center justify-between text-xs">
          <div>
            <div className="text-[10px] text-slate-400 uppercase font-bold">Assigned Vehicle & Chauffeur</div>
            <div className="font-bold text-white mt-0.5">Mercedes-Benz Tourismo • Serie RHD • Plate D-48291 (35 Seats)</div>
            <div className="text-[11px] text-emerald-300 font-semibold">Chauffeur: Tariq Al-Mansoori</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="text-[11px] text-slate-300">
            Revised Fare Sync: <strong className="text-emerald-400">AED 1,490</strong> <span className="text-slate-500">(+1 Stop Recalculated)</span>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-extrabold shrink-0 shadow">
            ✎ Edit Trip
          </span>
        </div>
      </div>
    )
  }

  if (scene === "trip_chat_voip") {
    return (
      <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-2.5 select-none">
        <div className="flex items-center justify-between rounded-xl bg-emerald-950/60 border border-emerald-500/30 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <PhoneCall className="w-3.5 h-3.5 animate-pulse" />
            <span>Live VoIP Connected • 02:14 (Page Remains Fully Accessible)</span>
          </div>
          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
            Answered
          </span>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 max-w-[88%]">
            <div className="text-[10px] text-slate-400 font-bold">Karim • Emirates Chauffeurs • 08:48 AM</div>
            <div className="text-slate-100 mt-0.5">Chauffeur staged at VIP Gate B, Terminal 1 🚐</div>
          </div>
          <div className="bg-blue-600/90 rounded-xl px-3 py-2 max-w-[88%] ml-auto text-right">
            <div className="inline-flex items-center gap-1.5 text-white font-semibold">
              <Paperclip className="w-3 h-3" />
              <span>Flight_Arrival_GateB.jpg • Heading out now 👍</span>
            </div>
            <div className="text-[10px] text-blue-100 mt-0.5">08:49 AM • ✓✓ Viewed</div>
          </div>
        </div>
      </div>
    )
  }

  if (scene === "fractional_review") {
    return (
      <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-2.5 select-none">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-200">Instant Fractional Star Rating (.25 / .50 / .75)</span>
          <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/30 text-sm font-black">
            4.75 ★
          </span>
        </div>
        <div className="flex items-center gap-1.5 py-1">
          {[1, 2, 3, 4].map((n) => (
            <Star key={n} className="w-6 h-6 text-amber-400 fill-amber-400" />
          ))}
          <div className="relative w-6 h-6">
            <Star className="w-6 h-6 text-slate-700 fill-slate-700" />
            <div className="absolute inset-0 overflow-hidden" style={{ width: "75%" }}>
              <Star className="w-6 h-6 text-amber-400 fill-amber-400" />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
          <span className="px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">✓ Punctual Pickup</span>
          <span className="px-2 py-1 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30">✓ Spotless Cabin</span>
          <span className="px-2 py-1 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/30">✓ Smooth Driving</span>
        </div>
      </div>
    )
  }

  if (scene === "billing_invoices") {
    return (
      <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-2.5 select-none">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-300">Account Billing & Invoices (Preferred Currency: AED)</span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
            Active Credit: AED 240
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-2">
            <div className="text-[10px] text-slate-400 font-bold">EVENT COST</div>
            <div className="text-xs font-black text-white mt-0.5">AED 1,371</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-2">
            <div className="text-[10px] text-emerald-400 font-bold">PAID</div>
            <div className="text-xs font-black text-emerald-300 mt-0.5">AED 1,371</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-2">
            <div className="text-[10px] text-amber-400 font-bold">DUE / REM.</div>
            <div className="text-xs font-black text-slate-200 mt-0.5">AED 0.00</div>
          </div>
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/30 p-2">
            <div className="text-[10px] text-emerald-300 font-bold">STATUS</div>
            <div className="text-xs font-black text-emerald-400 mt-0.5">✓ PAID</div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full rounded-2xl bg-slate-950 text-white p-4 border border-slate-800 shadow-inner space-y-2.5 select-none">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
          <Coins className="w-4 h-4" />
          <span>Dynamic Account Currency & Corporate RBAC</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px] font-bold">
          Passkey + Trusted OTP
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400 font-bold uppercase">Preferred Currency</div>
          <div className="font-bold text-white mt-0.5">AED / USD / EUR / MAD</div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400 font-bold uppercase">24/7 Live Concierge</div>
          <div className="font-bold text-emerald-400 mt-0.5">Direct Chat, VoIP & Policy Help</div>
        </div>
      </div>
    </div>
  )
}

export function openClientOnboardingGuide(options?: {
  moduleId?: string
  actionId?: string
  tab?: "walkthrough" | "library"
}) {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent("th:open-client-guide", {
      detail: options || {},
    })
  )
}

export function ClientOnboardingGuide() {
  const pathname = usePathname()
  const router = useRouter()

  const isExcludedPublicRoute = React.useMemo(() => {
    if (!pathname) return true
    return EXCLUDED_PUBLIC_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  }, [pathname])

  const currentModule = React.useMemo(
    () => resolveClientModuleForPathname(pathname),
    [pathname]
  )

  const [identity, setIdentity] = React.useState<{ userKey: string; displayName: string } | null>(null)
  const [persisted, setPersisted] = React.useState<OnboardingPersistedState>(DEFAULT_PERSISTED_STATE)
  const [open, setOpen] = React.useState(false)
  const [isFirstTimeBannerMode, setIsFirstTimeBannerMode] = React.useState(false)
  const [activeTab, setActiveTab] = React.useState<"walkthrough" | "library">("walkthrough")
  const [selectedModuleId, setSelectedModuleId] = React.useState<string>(currentModule.id)
  const [actionIndex, setActionIndex] = React.useState<number>(0)
  const [autoPlaying, setAutoPlaying] = React.useState<boolean>(false)
  const [showNewModulePill, setShowNewModulePill] = React.useState<boolean>(false)

  // Keep current module synced when user navigates while modal is closed
  React.useEffect(() => {
    if (!open) {
      setSelectedModuleId(currentModule.id)
      setActionIndex(0)
    }
  }, [currentModule.id, open])

  // Detect authenticated user & check first-time user status after paint (0ms blocking impact)
  React.useEffect(() => {
    if (isExcludedPublicRoute) {
      setOpen(false)
      setShowNewModulePill(false)
      return
    }

    const timer = window.setTimeout(() => {
      const id = readCurrentClientIdentityKey()
      if (!id) return
      setIdentity(id)
      const state = loadOnboardingState(id.userKey)
      setPersisted(state)

      if (!state.welcomeCompleted) {
        setSelectedModuleId(currentModule.id)
        setActionIndex(0)
        setActiveTab("walkthrough")
        setIsFirstTimeBannerMode(true)
        setOpen(true)
        setShowNewModulePill(false)
      } else if (
        !state.completedModules.includes(currentModule.id) &&
        !state.dismissedNewModuleHints.includes(currentModule.id)
      ) {
        setShowNewModulePill(true)
      } else {
        setShowNewModulePill(false)
      }
    }, 550)

    return () => window.clearTimeout(timer)
  }, [pathname, isExcludedPublicRoute, currentModule.id])

  // Listen for global "Guide & Replay" trigger events from header / dropdown / buttons
  React.useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {}
      const id = identity || readCurrentClientIdentityKey() || {
        userKey: "guest",
        displayName: "Client",
      }
      if (!identity) {
        setIdentity(id)
        setPersisted(loadOnboardingState(id.userKey))
      }

      const targetModId = detail.moduleId || currentModule.id
      const mod =
        CLIENT_TOUR_MODULES.find((m) => m.id === targetModId) || currentModule
      let targetIdx = 0
      if (detail.actionId) {
        const foundIdx = mod.actions.findIndex((a) => a.id === detail.actionId)
        if (foundIdx >= 0) targetIdx = foundIdx
      }

      setSelectedModuleId(mod.id)
      setActionIndex(targetIdx)
      setActiveTab(detail.tab || "walkthrough")
      setIsFirstTimeBannerMode(false)
      setAutoPlaying(Boolean(detail.autoPlay))
      setShowNewModulePill(false)
      setOpen(true)
    }

    window.addEventListener("th:open-client-guide", handler)
    return () => window.removeEventListener("th:open-client-guide", handler)
  }, [identity, currentModule])

  const selectedModule = React.useMemo(
    () =>
      CLIENT_TOUR_MODULES.find((m) => m.id === selectedModuleId) || currentModule,
    [selectedModuleId, currentModule]
  )

  const activeAction: ClientModuleActionStep =
    selectedModule.actions[Math.min(actionIndex, selectedModule.actions.length - 1)] ||
    selectedModule.actions[0]

  const updatePersisted = React.useCallback(
    (updater: (prev: OnboardingPersistedState) => OnboardingPersistedState) => {
      setPersisted((prev) => {
        const next = updater(prev)
        const key = identity?.userKey || readCurrentClientIdentityKey()?.userKey || "guest"
        saveOnboardingState(key, next)
        return next
      })
    },
    [identity]
  )

  // Mark individual action viewed when displayed inside open studio
  React.useEffect(() => {
    if (!open || !activeAction) return
    const actionKey = `${selectedModule.id}::${activeAction.id}`
    if (!persisted.completedActions.includes(actionKey)) {
      updatePersisted((prev) => ({
        ...prev,
        completedActions: Array.from(new Set([...prev.completedActions, actionKey])),
      }))
    }
  }, [open, selectedModule.id, activeAction, persisted.completedActions, updatePersisted])

  // Auto-play timer (5.5s per action step)
  React.useEffect(() => {
    if (!open || !autoPlaying || activeTab !== "walkthrough") return
    const timer = window.setTimeout(() => {
      if (actionIndex < selectedModule.actions.length - 1) {
        setActionIndex((i) => i + 1)
      } else {
        setAutoPlaying(false)
        updatePersisted((prev) => ({
          ...prev,
          welcomeCompleted: true,
          completedModules: Array.from(new Set([...prev.completedModules, selectedModule.id])),
        }))
      }
    }, 5500)
    return () => window.clearTimeout(timer)
  }, [open, autoPlaying, activeTab, actionIndex, selectedModule, updatePersisted])

  const handleCompleteOrClose = () => {
    setAutoPlaying(false)
    updatePersisted((prev) => ({
      ...prev,
      welcomeCompleted: true,
      completedModules:
        actionIndex >= selectedModule.actions.length - 1
          ? Array.from(new Set([...prev.completedModules, selectedModule.id]))
          : prev.completedModules,
    }))
    setIsFirstTimeBannerMode(false)
    setOpen(false)
  }

  const handleNextAction = () => {
    if (actionIndex < selectedModule.actions.length - 1) {
      setActionIndex((i) => i + 1)
    } else {
      updatePersisted((prev) => ({
        ...prev,
        welcomeCompleted: true,
        completedModules: Array.from(new Set([...prev.completedModules, selectedModule.id])),
      }))
      setActiveTab("library")
    }
  }

  const handleReplayModule = (modId: string, startAutoPlay = false) => {
    setSelectedModuleId(modId)
    setActionIndex(0)
    setActiveTab("walkthrough")
    setAutoPlaying(startAutoPlay)
  }

  const handleNavigateAndPractice = (mod: ClientTourModule) => {
    updatePersisted((prev) => ({
      ...prev,
      welcomeCompleted: true,
    }))
    setAutoPlaying(false)
    setOpen(false)
    if (pathname !== mod.href) {
      router.push(mod.href)
    }
  }

  const handleResetAllTours = () => {
    const fresh: OnboardingPersistedState = {
      welcomeCompleted: false,
      completedModules: [],
      completedActions: [],
      dismissedNewModuleHints: [],
      updatedAt: new Date().toISOString(),
    }
    const key = identity?.userKey || readCurrentClientIdentityKey()?.userKey || "guest"
    saveOnboardingState(key, fresh)
    setPersisted(fresh)
    setSelectedModuleId(currentModule.id)
    setActionIndex(0)
    setActiveTab("walkthrough")
    setIsFirstTimeBannerMode(true)
  }

  if (isExcludedPublicRoute) return null

  const totalActionsCount = CLIENT_TOUR_MODULES.reduce((acc, m) => acc + m.actions.length, 0)

  return (
    <>
      <span data-tour="client-guide-trigger" className="sr-only" aria-hidden="true" />
      {/* Non-Blocking First-Time Module Hint Pill (shown when visiting an unexplored module for the first time) */}
      {!open && showNewModulePill && (
        <div className="fixed bottom-5 right-5 z-[1150] max-w-sm animate-in slide-in-from-bottom-5 fade-in duration-300">
          <div className="rounded-2xl bg-slate-950/95 dark:bg-slate-900/95 text-white border border-blue-500/35 shadow-2xl p-3.5 backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600/25 border border-blue-400/30 flex items-center justify-center text-blue-300 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-blue-300">
                    First Time in {currentModule.shortTitle}
                  </div>
                  <div className="text-xs font-bold text-white mt-0.5">
                    See how all {currentModule.actions.length} actions work ({currentModule.estimatedSeconds}s)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewModulePill(false)
                  updatePersisted((prev) => ({
                    ...prev,
                    dismissedNewModuleHints: Array.from(
                      new Set([...prev.dismissedNewModuleHints, currentModule.id])
                    ),
                  }))
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
                aria-label="Dismiss module guide hint"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2 mt-3">
              <button
                type="button"
                onClick={() => {
                  setShowNewModulePill(false)
                  handleReplayModule(currentModule.id, true)
                  setOpen(true)
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold transition-colors cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                Watch Module Guide
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewModulePill(false)
                  setActiveTab("library")
                  setOpen(true)
                }}
                className="inline-flex items-center justify-center h-8 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                All Modules
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive First-Time Onboarding & Per-Module Action Replay Studio Modal */}
      {open && (
        <div
          className="fixed inset-0 z-[1300] flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="TransHola Client Portal Interactive Module Guide"
        >
          <div className="relative w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-[0_32px_90px_-15px_rgba(0,0,0,0.65)] overflow-hidden">
            {/* Top Studio Header */}
            <div className="flex-none px-5 sm:px-7 py-4 border-b border-slate-200/80 dark:border-slate-800 bg-gradient-to-r from-slate-50 via-blue-50/40 to-indigo-50/30 dark:from-slate-950 dark:via-blue-950/20 dark:to-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-600/25 shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white">
                        {isFirstTimeBannerMode
                          ? `Welcome${identity?.displayName ? `, ${identity.displayName}` : ""}! Interactive Client Portal Guide`
                          : "Interactive Module Guide & Action Replay"}
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-blue-600/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 text-[10px] font-extrabold uppercase tracking-wider">
                        {CLIENT_TOUR_MODULES.length} Modules • {totalActionsCount} Action Demos
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Learn every module step by step — replay any full module or individual action anytime.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* View Switcher */}
                  <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-300/50 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setActiveTab("walkthrough")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                        activeTab === "walkthrough"
                          ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      Action Walkthrough
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoPlaying(false)
                        setActiveTab("library")
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                        activeTab === "library"
                          ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      All Modules & Replay
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCompleteOrClose}
                    className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                    aria-label="Close guide"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Main Body */}
            {activeTab === "walkthrough" ? (
              <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                {/* Left Module & Action Selector Rail */}
                <div className="w-full lg:w-72 flex-none border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 overflow-y-auto p-3.5 space-y-3">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-1.5">
                    Select Module to Demonstrate
                  </div>
                  <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0 no-scrollbar">
                    {CLIENT_TOUR_MODULES.map((mod) => {
                      const isSelected = mod.id === selectedModule.id
                      const isCurrentPage = mod.id === currentModule.id
                      const isDone = persisted.completedModules.includes(mod.id)
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => {
                            setSelectedModuleId(mod.id)
                            setActionIndex(0)
                            setAutoPlaying(false)
                          }}
                          className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all shrink-0 lg:shrink cursor-pointer ${
                            isSelected
                              ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                              : "bg-white dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-800"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? "bg-white/20 text-white"
                                  : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                              }`}
                            >
                              {renderModuleIcon(mod.iconName, "w-3.5 h-3.5")}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">{mod.shortTitle}</div>
                              <div
                                className={`text-[10px] truncate ${
                                  isSelected ? "text-blue-100" : "text-slate-400"
                                }`}
                              >
                                {mod.actions.length} Actions
                                {isCurrentPage ? " • Current Page" : ""}
                              </div>
                            </div>
                          </div>
                          {isDone && (
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                isSelected ? "text-emerald-200" : "text-emerald-500"
                              }`}
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Quick Jump to Any Action in Selected Module */}
                  <div className="hidden lg:block pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between px-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Actions in {selectedModule.shortTitle}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleReplayModule(selectedModule.id, true)}
                        className="inline-flex items-center gap-1 text-[10px] font-extrabold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        Replay All
                      </button>
                    </div>
                    {selectedModule.actions.map((act, idx) => {
                      const active = idx === actionIndex
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onClick={() => {
                            setActionIndex(idx)
                            setAutoPlaying(false)
                          }}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-extrabold border border-blue-200 dark:border-blue-800/60"
                              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 font-medium"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                              active
                                ? "bg-blue-600 text-white"
                                : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="truncate">{act.title}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Right Interactive Demonstration Canvas */}
                <div className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-7 space-y-5">
                  {/* Module Banner + Auto-Play / Replay Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
                    <div>
                      <div className="inline-flex items-center gap-2 text-xs font-extrabold text-blue-600 dark:text-blue-400">
                        {renderModuleIcon(selectedModule.iconName, "w-4 h-4")}
                        <span>{selectedModule.title}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {selectedModule.subtitle}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAutoPlaying((p) => !p)}
                        className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                          autoPlaying
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"
                            : "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                        }`}
                      >
                        {autoPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" /> Pause Auto-Play
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" /> Auto-Play Actions
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActionIndex(0)
                          setAutoPlaying(true)
                        }}
                        title="Replay this module from Action 1"
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Replay
                      </button>
                    </div>
                  </div>

                  {/* Step Progress Pills */}
                  <div className="flex items-center gap-1.5">
                    {selectedModule.actions.map((step, idx) => (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => {
                          setActionIndex(idx)
                          setAutoPlaying(false)
                        }}
                        className={`h-2 flex-1 rounded-full transition-all cursor-pointer ${
                          idx === actionIndex
                            ? "bg-blue-600"
                            : idx < actionIndex
                              ? "bg-emerald-500/70"
                              : "bg-slate-200 dark:bg-slate-800"
                        }`}
                        aria-label={`Jump to action ${idx + 1}: ${step.title}`}
                      />
                    ))}
                  </div>

                  {/* Visual Live Simulation Stage */}
                  <ActionVisualDemonstrationStage scene={activeAction.visualScene} />

                  {/* Step-by-Step Action Instructions */}
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-600/10 text-blue-700 dark:text-blue-300 text-[11px] font-extrabold">
                        {activeAction.badge} ({actionIndex + 1} of {selectedModule.actions.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleNavigateAndPractice(selectedModule)}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <span>
                          {pathname === selectedModule.href
                            ? "Try This Action on Current Page"
                            : `Open ${selectedModule.shortTitle} Module`}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                      {activeAction.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeAction.summary}
                    </p>

                    <div className="grid gap-2">
                      {activeAction.howToSteps.map((line, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800/80"
                        >
                          <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium leading-snug">
                            {line}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200">
                      <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <div>
                        <strong className="font-extrabold">Pro Tip:</strong> {activeAction.proTip}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* ALL MODULES & PER-ACTION REPLAY LIBRARY TAB */
              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Replay Any Module or Individual Action On Demand
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click any action chip below to jump straight into its visual demonstration, or replay the full module walkthrough.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetAllTours}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset First-Time User Tour
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {CLIENT_TOUR_MODULES.map((mod) => {
                    const isDone = persisted.completedModules.includes(mod.id)
                    const isCurrent = mod.id === currentModule.id
                    return (
                      <div
                        key={mod.id}
                        className={`rounded-2xl border p-4 space-y-3 transition-all ${
                          isCurrent
                            ? "border-blue-500/50 bg-blue-50/30 dark:bg-blue-950/20"
                            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                              {renderModuleIcon(mod.iconName, "w-4.5 h-4.5")}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                                  {mod.shortTitle}
                                </h4>
                                {isCurrent && (
                                  <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-extrabold uppercase">
                                    Active Page
                                  </span>
                                )}
                                {isDone && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-extrabold uppercase">
                                    Completed
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                                {mod.subtitle}
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 shrink-0">
                            <Clock className="w-3 h-3" /> {mod.estimatedSeconds}s
                          </span>
                        </div>

                        {/* Individual Action Replay Buttons */}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                            Replay Specific Actions ({mod.actions.length}):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {mod.actions.map((act, idx) => (
                              <button
                                key={act.id}
                                type="button"
                                onClick={() => {
                                  setSelectedModuleId(mod.id)
                                  setActionIndex(idx)
                                  setActiveTab("walkthrough")
                                  setAutoPlaying(false)
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-600 hover:text-white dark:bg-slate-800 dark:hover:bg-blue-600 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                <Play className="w-2.5 h-2.5 fill-current shrink-0" />
                                <span className="truncate max-w-[210px]">{act.title}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleReplayModule(mod.id, true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Replay All {mod.actions.length} Actions
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNavigateAndPractice(mod)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            Open Module <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Bottom Studio Footer */}
            <div className="flex-none px-5 sm:px-7 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  Replay anytime via the <strong className="text-slate-700 dark:text-slate-200">Guide</strong> button in the top header.
                </span>
              </div>

              {activeTab === "walkthrough" ? (
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={handleCompleteOrClose}
                    className="h-9 px-3.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Skip for Now
                  </button>
                  <button
                    type="button"
                    disabled={actionIndex === 0}
                    onClick={() => {
                      setAutoPlaying(false)
                      setActionIndex((i) => Math.max(0, i - 1))
                    }}
                    className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    onClick={handleNextAction}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
                  >
                    <span>
                      {actionIndex < selectedModule.actions.length - 1
                        ? "Next Action"
                        : "Finish Module & View All"}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleCompleteOrClose}
                  className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold ml-auto cursor-pointer"
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
