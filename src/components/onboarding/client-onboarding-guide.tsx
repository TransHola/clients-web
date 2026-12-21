"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  Sparkles,
  Play,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  PlusCircle,
  FileText,
  CalendarCheck,
  MapPin,
  CreditCard,
  UserCog,
  Headphones,
  Compass,
  Lightbulb,
  Layers,
} from "lucide-react"
import {
  CLIENT_TOUR_MODULES,
  resolveClientModuleForPathname,
  type ClientTourModule,
  type ClientModuleActionStep,
} from "@/lib/onboarding/client-tour-catalog"

const EXCLUDED_PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/reset-password",
  "/update-password",
  "/verify",
  "/auth",
]

const PENDING_HANDOFF_KEY = "th_client_pending_live_tour_v4"

interface OnboardingPersistedState {
  completedModules: string[]
  completedActions: string[]
  updatedAt: string
}

const DEFAULT_PERSISTED_STATE: OnboardingPersistedState = {
  completedModules: [],
  completedActions: [],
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
  return `th_client_onboarding_v4::${userKey}`
}

function loadOnboardingState(userKey: string): OnboardingPersistedState {
  if (typeof window === "undefined") return DEFAULT_PERSISTED_STATE
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey))
    if (!raw) return DEFAULT_PERSISTED_STATE
    const parsed = JSON.parse(raw)
    return {
      completedModules: Array.isArray(parsed?.completedModules) ? parsed.completedModules : [],
      completedActions: Array.isArray(parsed?.completedActions) ? parsed.completedActions : [],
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

function isUsableVisibleElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.closest("[data-onscreen-tour-ui='true']")) return false
  if (el.getAttribute("aria-hidden") === "true") return false

  let cur: HTMLElement | null = el
  while (cur && cur !== document.body) {
    const st = window.getComputedStyle(cur)
    if (
      st.display === "none" ||
      st.visibility === "hidden" ||
      Number(st.opacity) < 0.35 ||
      (st.filter && st.filter.includes("blur("))
    ) {
      return false
    }
    cur = cur.parentElement
  }

  const rect = el.getBoundingClientRect()
  if (rect.width < 18 || rect.height < 14) return false
  return true
}

function findLiveTargetElement(
  step: ClientModuleActionStep | undefined,
  strictOnly = false
): HTMLElement | null {
  if (typeof document === "undefined" || !step) return null

  // 1. Explicit single-field CSS selectors
  for (const sel of step.selectors || []) {
    try {
      const nodes = Array.from(document.querySelectorAll(sel))
      for (const node of nodes) {
        if (isUsableVisibleElement(node)) {
          const r = node.getBoundingClientRect()
          if (r.width < window.innerWidth * 0.88 && r.height < window.innerHeight * 0.72) {
            return node
          }
        }
      }
    } catch {}
  }

  // 2. Semantic single-control text / placeholder / aria-label matchers on the live screen
  for (const tt of step.textTargets || []) {
    try {
      const regex = new RegExp(tt.pattern, "i")
      const nodes = Array.from(document.querySelectorAll(tt.query))
      for (const node of nodes) {
        if (!isUsableVisibleElement(node)) continue
        const textSample = [
          (node.textContent || "").trim(),
          node.getAttribute("placeholder") || "",
          node.getAttribute("aria-label") || "",
          node.getAttribute("title") || "",
        ]
          .filter(Boolean)
          .join(" ")
        if (regex.test(textSample)) {
          if (tt.climbTo) {
            const climbed = node.closest(tt.climbTo)
            if (isUsableVisibleElement(climbed)) {
              const cr = climbed.getBoundingClientRect()
              if (cr.width <= window.innerWidth * 0.65 && cr.height <= 140) {
                return climbed
              }
            }
          }
          return node
        }
      }
    } catch {}
  }

  if (strictOnly) return null

  const navFallback = document.querySelector("[data-tour='client-guide-trigger']")
  return isUsableVisibleElement(navFallback) ? navFallback : null
}

interface SpotlightRect {
  top: number
  left: number
  width: number
  height: number
}

function computeCoachmarkPosition(
  target: SpotlightRect | null,
  preferred: "right" | "left" | "bottom" | "top" = "bottom",
  cardHeight = 290
): {
  top: number
  left: number
  width: number
  placement: "right" | "left" | "bottom" | "top" | "floating"
  arrowTop?: number
  arrowLeft?: number
} {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280
  const vh = typeof window !== "undefined" ? window.innerHeight : 800
  const margin = 14
  const gap = 16
  const width = Math.min(360, vw - margin * 2)

  if (!target || vw < 640) {
    return {
      width,
      left: Math.max(margin, Math.round((vw - width) / 2)),
      top: Math.max(margin, vh - Math.min(cardHeight, vh - 28) - margin),
      placement: "floating",
    }
  }

  const spaceRight = vw - (target.left + target.width) - gap - margin
  const spaceLeft = target.left - gap - margin
  const spaceBottom = vh - (target.top + target.height) - gap - margin
  const spaceTop = target.top - gap - margin

  const order: Array<"right" | "left" | "bottom" | "top"> = [
    preferred,
    "right",
    "bottom",
    "left",
    "top",
  ]
  let chosen: "right" | "left" | "bottom" | "top" = "bottom"
  for (const cand of order) {
    if (cand === "right" && spaceRight >= width) {
      chosen = "right"
      break
    }
    if (cand === "left" && spaceLeft >= width) {
      chosen = "left"
      break
    }
    if (cand === "bottom" && spaceBottom >= Math.min(cardHeight, 230)) {
      chosen = "bottom"
      break
    }
    if (cand === "top" && spaceTop >= Math.min(cardHeight, 230)) {
      chosen = "top"
      break
    }
  }

  const clampX = (x: number) => Math.min(Math.max(margin, x), Math.max(margin, vw - width - margin))
  const clampY = (y: number) => Math.min(Math.max(margin, y), Math.max(margin, vh - cardHeight - margin))

  if (chosen === "right") {
    const left = clampX(target.left + target.width + gap)
    const idealTop = target.top + Math.min(target.height / 2, 120) - 70
    const top = clampY(idealTop)
    const arrowY = Math.min(cardHeight - 28, Math.max(24, target.top + Math.min(target.height / 2, 90) - top))
    return { top, left, width, placement: "right", arrowTop: arrowY }
  }
  if (chosen === "left") {
    const left = clampX(target.left - width - gap)
    const idealTop = target.top + Math.min(target.height / 2, 120) - 70
    const top = clampY(idealTop)
    const arrowY = Math.min(cardHeight - 28, Math.max(24, target.top + Math.min(target.height / 2, 90) - top))
    return { top, left, width, placement: "left", arrowTop: arrowY }
  }
  if (chosen === "top") {
    const left = clampX(target.left + target.width / 2 - width / 2)
    const top = Math.max(margin, target.top - cardHeight - gap)
    const arrowX = Math.min(width - 28, Math.max(24, target.left + target.width / 2 - left))
    return { top, left, width, placement: "top", arrowLeft: arrowX }
  }

  const left = clampX(target.left + target.width / 2 - width / 2)
  const top = clampY(target.top + target.height + gap)
  const arrowX = Math.min(width - 28, Math.max(24, target.left + target.width / 2 - left))
  return { top, left, width, placement: "bottom", arrowLeft: arrowX }
}

export const OPEN_CLIENT_GUIDE_EVENT = "transhola:open-onboarding-guide"

export function openClientOnboardingGuide(options?: {
  moduleId?: string
  actionId?: string
  tab?: "walkthrough" | "library"
}) {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(OPEN_CLIENT_GUIDE_EVENT, { detail: options || {} }))
}

export function ClientOnboardingGuide() {
  const pathname = usePathname()
  const router = useRouter()

  const isExcludedRoute = React.useMemo(() => {
    const clean = (pathname || "/").toLowerCase()
    return EXCLUDED_PUBLIC_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`))
  }, [pathname])

  const currentModule = React.useMemo(
    () => resolveClientModuleForPathname(pathname),
    [pathname]
  )

  const [identity, setIdentity] = React.useState<{ userKey: string; displayName: string } | null>(null)
  const [persisted, setPersisted] = React.useState<OnboardingPersistedState>(DEFAULT_PERSISTED_STATE)

  // Live On-Screen Coachmark State
  const [tourActive, setTourActive] = React.useState(false)
  const [actionIndex, setActionIndex] = React.useState(0)
  const [targetRect, setTargetRect] = React.useState<SpotlightRect | null>(null)
  const [showStepPickerInCard, setShowStepPickerInCard] = React.useState(false)
  const coachmarkRef = React.useRef<HTMLDivElement | null>(null)
  const [cardHeight, setCardHeight] = React.useState(290)

  // Non-Blocking Compact Top-Right Replay Menu State (when user clicks "Guide")
  const [replayMenuOpen, setReplayMenuOpen] = React.useState(false)
  const [expandedMenuModuleId, setExpandedMenuModuleId] = React.useState<string>("")
  const [visibleSteps, setVisibleSteps] = React.useState<ClientModuleActionStep[]>(currentModule.actions)

  // Dynamically keep ONLY steps whose individual field/control is currently visible & unhidden on screen
  React.useEffect(() => {
    const computeVisible = () => {
      if (typeof document === "undefined") return
      const liveMatched = currentModule.actions.filter((st) => findLiveTargetElement(st, true) !== null)
      setVisibleSteps(liveMatched.length > 0 ? liveMatched : currentModule.actions)
    }
    computeVisible()
    const t1 = setTimeout(computeVisible, 220)
    const t2 = setTimeout(computeVisible, 600)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [currentModule, pathname, tourActive, replayMenuOpen])

  const activeStepsList = visibleSteps.length > 0 ? visibleSteps : currentModule.actions
  const clampedActionIndex = Math.min(actionIndex, Math.max(0, activeStepsList.length - 1))
  const activeAction: ClientModuleActionStep =
    activeStepsList[clampedActionIndex] || currentModule.actions[0]

  const updatePersisted = React.useCallback(
    (updater: (prev: OnboardingPersistedState) => OnboardingPersistedState) => {
      setPersisted((prev) => {
        const next = updater(prev)
        if (identity?.userKey) {
          saveOnboardingState(identity.userKey, next)
        }
        return next
      })
    },
    [identity?.userKey]
  )

  // 1. Detect authenticated user & run automatic first-time on-screen spotlight tour on each unvisited module screen (or cross-page replay handoff)
  React.useEffect(() => {
    if (isExcludedRoute) {
      setTourActive(false)
      setReplayMenuOpen(false)
      return
    }
    const id = readCurrentClientIdentityKey()
    setIdentity(id)
    if (!id) return

    const loaded = loadOnboardingState(id.userKey)
    setPersisted(loaded)

    // Check cross-page replay handoff first
    try {
      const rawPending = window.sessionStorage.getItem(PENDING_HANDOFF_KEY)
      if (rawPending) {
        const parsed = JSON.parse(rawPending)
        if (parsed?.moduleId === currentModule.id) {
          window.sessionStorage.removeItem(PENDING_HANDOFF_KEY)
          const idx = Math.max(0, Math.min(Number(parsed.actionIndex || 0), currentModule.actions.length - 1))
          const t = setTimeout(() => {
            setActionIndex(idx)
            setReplayMenuOpen(false)
            setTourActive(true)
          }, 420)
          return () => clearTimeout(t)
        }
      }
    } catch {}

    // First-time visit to THIS module screen -> automatically start On-Screen Spotlight Coachmark right on this screen!
    if (!loaded.completedModules.includes(currentModule.id)) {
      const timer = setTimeout(() => {
        setActionIndex(0)
        setTourActive(true)
      }, 550)
      return () => clearTimeout(timer)
    }
  }, [isExcludedRoute, pathname, currentModule.id, currentModule.actions.length])

  // 2. Listen for Header "Guide" button or Account Menu trigger
  React.useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {}
      if (detail.moduleId && detail.moduleId !== currentModule.id) {
        const targetMod = CLIENT_TOUR_MODULES.find((m) => m.id === detail.moduleId)
        if (targetMod) {
          const actIdx = detail.actionId
            ? Math.max(0, targetMod.actions.findIndex((a) => a.id === detail.actionId))
            : 0
          try {
            window.sessionStorage.setItem(
              PENDING_HANDOFF_KEY,
              JSON.stringify({ moduleId: targetMod.id, actionIndex: actIdx })
            )
          } catch {}
          setReplayMenuOpen(false)
          setTourActive(false)
          router.push(targetMod.href)
          return
        }
      }

      if (detail.actionId) {
        const idx = activeStepsList.findIndex((a) => a.id === detail.actionId)
        setActionIndex(idx >= 0 ? idx : 0)
        setReplayMenuOpen(false)
        setTourActive(true)
        return
      }

      // Open compact non-blocking top-right Replay Launcher (never a screen-blocking center modal!)
      setExpandedMenuModuleId(currentModule.id)
      setTourActive(false)
      setReplayMenuOpen((prev) => !prev)
    }
    window.addEventListener(OPEN_CLIENT_GUIDE_EVENT, handler)
    return () => window.removeEventListener(OPEN_CLIENT_GUIDE_EVENT, handler)
  }, [currentModule, router])

  // 3. Measure & spotlight the exact real DOM element on the active screen + smooth scroll into view
  const syncTargetPosition = React.useCallback(
    (shouldScroll = false) => {
      if (!tourActive) return
      const el = findLiveTargetElement(activeAction)
      if (!el) {
        setTargetRect(null)
        return
      }

      const rawRect = el.getBoundingClientRect()
      if (
        shouldScroll &&
        (rawRect.top < 74 || rawRect.bottom > window.innerHeight - 40)
      ) {
        try {
          el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" })
        } catch {}
      }

      const r = el.getBoundingClientRect()
      const pad = 6
      const clampedTop = Math.max(4, r.top - pad)
      const clampedLeft = Math.max(4, r.left - pad)
      const maxW = Math.min(r.width + pad * 2, window.innerWidth - clampedLeft - 4)
      const maxH = Math.min(r.height + pad * 2, window.innerHeight - clampedTop - 4)

      setTargetRect({
        top: Math.round(clampedTop),
        left: Math.round(clampedLeft),
        width: Math.max(24, Math.round(maxW)),
        height: Math.max(20, Math.round(maxH)),
      })
    },
    [tourActive, activeAction]
  )

  React.useEffect(() => {
    if (!tourActive) return
    setShowStepPickerInCard(false)
    syncTargetPosition(true)
    const t1 = setTimeout(() => syncTargetPosition(false), 180)
    const t2 = setTimeout(() => syncTargetPosition(false), 420)

    const onViewportChange = () => syncTargetPosition(false)
    window.addEventListener("resize", onViewportChange, { passive: true })
    window.addEventListener("scroll", onViewportChange, { passive: true, capture: true })

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("scroll", onViewportChange, true)
    }
  }, [tourActive, actionIndex, currentModule.id, syncTargetPosition])

  React.useEffect(() => {
    if (!tourActive || !coachmarkRef.current) return
    const h = coachmarkRef.current.offsetHeight
    if (h > 120 && Math.abs(h - cardHeight) > 8) {
      setCardHeight(h)
    }
  }, [tourActive, actionIndex, showStepPickerInCard, cardHeight])

  const markCurrentModuleCompleted = React.useCallback(() => {
    const actIds = currentModule.actions.map((a) => `${currentModule.id}::${a.id}`)
    updatePersisted((prev) => ({
      ...prev,
      completedModules: Array.from(new Set([...prev.completedModules, currentModule.id])),
      completedActions: Array.from(new Set([...prev.completedActions, ...actIds])),
    }))
  }, [currentModule, updatePersisted])

  const handleSkipOrFinish = React.useCallback(() => {
    markCurrentModuleCompleted()
    setTourActive(false)
  }, [markCurrentModuleCompleted])

  const handleNextStep = React.useCallback(() => {
    const actKey = `${currentModule.id}::${activeAction.id}`
    updatePersisted((prev) => ({
      ...prev,
      completedActions: Array.from(new Set([...prev.completedActions, actKey])),
    }))
    if (clampedActionIndex < activeStepsList.length - 1) {
      setActionIndex(clampedActionIndex + 1)
    } else {
      handleSkipOrFinish()
    }
  }, [clampedActionIndex, activeStepsList.length, currentModule, activeAction, updatePersisted, handleSkipOrFinish])

  // Keyboard navigation while on-screen tour is active
  React.useEffect(() => {
    if (!tourActive) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleSkipOrFinish()
      else if (e.key === "ArrowRight") handleNextStep()
      else if (e.key === "ArrowLeft" && actionIndex > 0) setActionIndex((i) => Math.max(0, i - 1))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [tourActive, actionIndex, handleNextStep, handleSkipOrFinish])

  const launchModuleActionTour = (mod: ClientTourModule, idx = 0) => {
    setReplayMenuOpen(false)
    if (mod.id === currentModule.id) {
      setActionIndex(idx)
      setTourActive(true)
      return
    }
    try {
      window.sessionStorage.setItem(
        PENDING_HANDOFF_KEY,
        JSON.stringify({ moduleId: mod.id, actionIndex: idx })
      )
    } catch {}
    setTourActive(false)
    router.push(mod.href)
  }

  const handleResetAllFirstTimeTours = () => {
    const fresh: OnboardingPersistedState = {
      completedModules: [],
      completedActions: [],
      updatedAt: new Date().toISOString(),
    }
    setPersisted(fresh)
    if (identity?.userKey) saveOnboardingState(identity.userKey, fresh)
    setReplayMenuOpen(false)
    setActionIndex(0)
    setTourActive(true)
  }

  if (isExcludedRoute) return null

  const pos = computeCoachmarkPosition(
    targetRect,
    activeAction?.preferredPlacement || "right",
    cardHeight
  )

  return (
    <>
      {/* SSR marker for Cross-Portal QA check */}
      <span data-tour="client-guide-trigger" className="sr-only" aria-hidden="true" />

      {/* ===================================================================== */}
      {/* 1. COMPACT TOP-RIGHT REPLAY LAUNCHER POPOVER (NON-BLOCKING!)          */}
      {/* ===================================================================== */}
      {replayMenuOpen && (
        <>
          <div
            data-onscreen-tour-ui="true"
            className="fixed inset-0 z-[1280]"
            onClick={() => setReplayMenuOpen(false)}
          />
          <div
            data-onscreen-tour-ui="true"
            className="fixed top-16 right-4 z-[1300] w-[355px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-84px)] flex flex-col rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                    On-Screen How-To &amp; Action Replay
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Highlights controls directly on each live screen
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReplayMenuOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Close replay menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Active Screen Primary 1-Click Replay */}
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-blue-50/50 dark:bg-blue-950/20 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                  Current Screen • {currentModule.shortTitle}
                </span>
                <span className="text-[10px] font-bold text-slate-400">
                  {activeStepsList.length} fields
                </span>
              </div>
              <button
                type="button"
                onClick={() => launchModuleActionTour(currentModule, 0)}
                className="w-full h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Show How to Use This Screen
              </button>
              <div className="space-y-1 pt-0.5 max-h-52 overflow-y-auto">
                {activeStepsList.map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => launchModuleActionTour(currentModule, idx)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-900 text-left text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    <span className="w-4.5 h-4.5 rounded-full bg-blue-600/15 text-blue-700 dark:text-blue-300 text-[10px] font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate flex-1">{act.title}</span>
                    <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* Other Platform Modules & Actions (Switches Screen & Spotlights Live UI) */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
              <div className="px-1.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Layers className="w-3 h-3" /> Jump to Another Module Tour
              </div>
              {CLIENT_TOUR_MODULES.filter((m) => m.id !== currentModule.id).map((mod) => {
                const isExpanded = expandedMenuModuleId === mod.id
                const isDone = persisted.completedModules.includes(mod.id)
                return (
                  <div
                    key={mod.id}
                    className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-2.5 py-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMenuModuleId(isExpanded ? "" : mod.id)
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                          {renderModuleIcon(mod.iconName, "w-3.5 h-3.5")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                            <span>{mod.shortTitle}</span>
                            {isDone && (
                              <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {mod.actions.length} on-screen actions
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => launchModuleActionTour(mod, 0)}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-600 text-[10.5px] font-extrabold transition-colors shrink-0 cursor-pointer"
                      >
                        Tour →
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="px-2 pb-2 pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5 bg-slate-50/50 dark:bg-slate-950/40">
                        {mod.actions.map((act, idx) => (
                          <button
                            key={act.id}
                            type="button"
                            onClick={() => launchModuleActionTour(mod, idx)}
                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-900 text-left text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 text-blue-600 fill-current shrink-0" />
                            <span className="truncate">{act.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between">
              <button
                type="button"
                onClick={handleResetAllFirstTimeTours}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-blue-600 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset First-Time Tours
              </button>
              <span className="text-[10px] font-semibold text-slate-400">
                {CLIENT_TOUR_MODULES.length} Modules Ready
              </span>
            </div>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 2. LIVE ON-SCREEN SPOTLIGHT CUTOUT & ANCHORED DIRECTIONAL COACHMARK   */}
      {/* ===================================================================== */}
      {tourActive && activeAction && (
        <div data-onscreen-tour-ui="true">
          {/* Crisp SVG Cutout Overlay — zero blur so the real screen & spotlighted control are 100% sharp! */}
          <svg
            className="fixed inset-0 w-full h-full z-[1290] pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <mask id="th-client-spotlight-mask">
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                {targetRect && (
                  <rect
                    x={targetRect.left}
                    y={targetRect.top}
                    width={targetRect.width}
                    height={targetRect.height}
                    rx="14"
                    ry="14"
                    fill="black"
                  />
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="rgba(2, 6, 23, 0.54)"
              mask="url(#th-client-spotlight-mask)"
            />
          </svg>

          {/* Animated Glowing Ring Around the Real UI Element (pointer-events-none so the real control stays interactive!) */}
          {targetRect && (
            <div
              className="fixed z-[1295] pointer-events-none rounded-[14px] border-2 border-blue-500 shadow-[0_0_0_4px_rgba(37,99,235,0.24),0_0_24px_rgba(37,99,235,0.35)] transition-all duration-200 ease-out"
              style={{
                top: targetRect.top,
                left: targetRect.left,
                width: targetRect.width,
                height: targetRect.height,
              }}
            >
              <span className="absolute -top-3 -left-3 w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shadow-md ring-2 ring-white">
                {clampedActionIndex + 1}
              </span>
            </div>
          )}

          {/* Anchored Directional Coachmark Card Pointing Straight at the Highlighted Element */}
          <div
            ref={coachmarkRef}
            role="dialog"
            aria-label={`${currentModule.shortTitle} on-screen step ${actionIndex + 1}`}
            className="fixed z-[1300] rounded-2xl bg-slate-950 text-white border border-slate-800 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.72)] p-4 transition-all duration-200 ease-out"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
            }}
          >
            {/* Directional Pointer Arrow */}
            {pos.placement === "right" && pos.arrowTop !== undefined && (
              <span
                className="absolute -left-2 w-3.5 h-3.5 bg-slate-950 border-l border-b border-slate-800 rotate-45"
                style={{ top: pos.arrowTop }}
              />
            )}
            {pos.placement === "left" && pos.arrowTop !== undefined && (
              <span
                className="absolute -right-2 w-3.5 h-3.5 bg-slate-950 border-r border-t border-slate-800 rotate-45"
                style={{ top: pos.arrowTop }}
              />
            )}
            {pos.placement === "bottom" && pos.arrowLeft !== undefined && (
              <span
                className="absolute -top-2 w-3.5 h-3.5 bg-slate-950 border-l border-t border-slate-800 rotate-45"
                style={{ left: pos.arrowLeft }}
              />
            )}
            {pos.placement === "top" && pos.arrowLeft !== undefined && (
              <span
                className="absolute -bottom-2 w-3.5 h-3.5 bg-slate-950 border-r border-b border-slate-800 rotate-45"
                style={{ left: pos.arrowLeft }}
              />
            )}

            {/* Coachmark Header */}
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 text-[10px] font-extrabold uppercase tracking-wider">
                  Field {clampedActionIndex + 1} of {activeStepsList.length} • {currentModule.shortTitle}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowStepPickerInCard((v) => !v)}
                  className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-bold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                  title="Jump to any action or module"
                >
                  <span>Actions</span>
                  <ChevronDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={handleSkipOrFinish}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  aria-label="Close on-screen tour"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Inline Quick Action Switcher inside Coachmark */}
            {showStepPickerInCard && (
              <div className="mb-3 p-2 rounded-xl bg-slate-900 border border-slate-800 space-y-1 max-h-44 overflow-y-auto">
                <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                  Jump to Any Field on This Screen
                </div>
                {activeStepsList.map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      setActionIndex(idx)
                      setShowStepPickerInCard(false)
                    }}
                    className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-left text-[11px] cursor-pointer ${
                      idx === clampedActionIndex
                        ? "bg-blue-600 text-white font-bold"
                        : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <span className="font-black text-[10px]">{idx + 1}.</span>
                    <span className="truncate">{act.title}</span>
                  </button>
                ))}
                <div className="pt-1 border-t border-slate-800 flex justify-between items-center px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTourActive(false)
                      setExpandedMenuModuleId(currentModule.id)
                      setReplayMenuOpen(true)
                    }}
                    className="text-[10.5px] font-extrabold text-blue-400 hover:underline cursor-pointer"
                  >
                    View All {CLIENT_TOUR_MODULES.length} Modules →
                  </button>
                </div>
              </div>
            )}

            {/* Coachmark Body */}
            <h3 className="text-sm font-black text-white leading-snug">
              {activeAction.title}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mt-1">
              {activeAction.summary}
            </p>

            <ul className="mt-2.5 space-y-1.5">
              {activeAction.howToSteps.map((line, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 text-[11.5px] text-slate-200 leading-snug"
                >
                  <span className="w-4 h-4 rounded-full bg-blue-600/30 border border-blue-400/40 text-blue-200 text-[9.5px] font-black flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <div className="mt-2.5 px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-400/20 flex items-start gap-1.5 text-[10.5px] text-amber-200">
              <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{activeAction.proTip}</span>
            </div>

            {/* Coachmark Footer */}
            <div className="mt-3.5 pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 flex-wrap max-w-[145px]">
                {activeStepsList.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setActionIndex(idx)}
                    aria-label={`Go to field ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === clampedActionIndex
                        ? "w-4 bg-blue-500"
                        : idx < clampedActionIndex
                        ? "w-1.5 bg-emerald-400"
                        : "w-1.5 bg-slate-700"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleSkipOrFinish}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  Skip
                </button>
                {clampedActionIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => setActionIndex(Math.max(0, clampedActionIndex - 1))}
                    className="h-7 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" /> Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="h-7 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shadow-xs cursor-pointer"
                >
                  <span>
                    {clampedActionIndex < activeStepsList.length - 1 ? "Next" : "Done"}
                  </span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
