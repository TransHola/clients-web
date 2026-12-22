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
import {
  TourActionSimulator,
  inferClientSimulatorKind,
} from "@/components/onboarding/tour-action-simulator"

const EXCLUDED_PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/reset-password",
  "/update-password",
  "/verify",
  "/auth",
]

const PENDING_HANDOFF_KEY = "th_client_pending_live_tour_v7"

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
  return `th_client_onboarding_v7::${userKey}`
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
  return rect.width >= 18 && rect.height >= 14
}

function findLiveTargetElement(
  step: ClientModuleActionStep | undefined,
  strictOnly = false
): HTMLElement | null {
  if (typeof document === "undefined" || !step) return null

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

interface CardPlacement {
  left: number
  top: number
  width: number
  height: number
}

function rectOverlapArea(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number }
): number {
  const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return ox * oy
}

/**
 * Keeps the explanation card in the middle of the page whenever unobstructed, and automatically
 * docks it into a single stationary non-overlapping pocket whenever a highlighted indication
 * sits behind the center — preventing BOTH hidden indications and per-click button jumping.
 */
function solveCollisionFreeCardPlacement(params: {
  activeTarget: SpotlightRect | null
  allStepTargets: Array<SpotlightRect | null>
  activeIdx: number
  prevPlacement: CardPlacement | null
}): CardPlacement {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440
  const vh = typeof window !== "undefined" ? window.innerHeight : 900
  const margin = 14
  const W = Math.min(536, Math.max(300, vw - margin * 2))
  const H = Math.min(444, Math.max(320, vh - margin * 2))
  const cx0 = Math.round((vw - W) / 2)
  const cy0 = Math.round((vh - H) / 2)

  const clampX = (x: number) => Math.round(Math.min(Math.max(margin, x), Math.max(margin, vw - W - margin)))
  const clampY = (y: number) => Math.round(Math.min(Math.max(margin, y), Math.max(margin, vh - H - margin)))

  const isGiantCanvas = (r: SpotlightRect | null) =>
    !r || r.width * r.height > vw * vh * 0.36

  const expandTarget = (r: SpotlightRect) => ({
    left: r.left - 20,
    top: r.top - 20,
    right: r.left + r.width + 14,
    bottom: r.top + r.height + 14,
  })

  if (!params.activeTarget || isGiantCanvas(params.activeTarget)) {
    if (params.prevPlacement && params.prevPlacement.width === W && params.prevPlacement.height === H) {
      return params.prevPlacement
    }
    return { left: clampX(cx0), top: clampY(cy0), width: W, height: H }
  }

  const activeBox = expandTarget(params.activeTarget)

  // 1. Sticky stationary lock: if the card already has a position from the previous step and does NOT cover the active indication, DO NOT MOVE IT (0px shift!)
  if (
    params.prevPlacement &&
    params.prevPlacement.width === W &&
    params.prevPlacement.height === H &&
    params.prevPlacement.left >= margin &&
    params.prevPlacement.left + W <= vw - margin + 2 &&
    params.prevPlacement.top >= margin &&
    params.prevPlacement.top + H <= vh - margin + 2
  ) {
    const prevCardBox = {
      left: params.prevPlacement.left,
      top: params.prevPlacement.top,
      right: params.prevPlacement.left + W,
      bottom: params.prevPlacement.top + H,
    }
    if (rectOverlapArea(prevCardBox, activeBox) === 0) {
      return params.prevPlacement
    }
  }

  // 2. Build candidate coordinates (Center first, plus exact clearance pockets around all step targets on this screen)
  const xs = new Set<number>([cx0, margin, vw - W - margin, activeBox.right + 18, activeBox.left - W - 18])
  const ys = new Set<number>([cy0, 68, vh - H - margin, activeBox.bottom + 18, activeBox.top - H - 18])

  const expandedAll = params.allStepTargets.map((r) =>
    r && !isGiantCanvas(r) ? expandTarget(r) : null
  )
  for (const box of expandedAll) {
    if (!box) continue
    xs.add(box.right + 18)
    xs.add(box.left - W - 18)
    ys.add(box.bottom + 18)
    ys.add(box.top - H - 18)
  }

  const candidates: Array<{ left: number; top: number }> = []
  const seen = new Set<string>()
  const pushCand = (rawX: number, rawY: number) => {
    const left = clampX(rawX)
    const top = clampY(rawY)
    const key = `${left}:${top}`
    if (!seen.has(key)) {
      seen.add(key)
      candidates.push({ left, top })
    }
  }

  // Always evaluate exact viewport center first
  pushCand(cx0, cy0)
  for (const x of xs) {
    for (const y of ys) {
      pushCand(x, y)
    }
  }

  let best = { left: clampX(cx0), top: clampY(cy0) }
  let bestActiveOverlap = Infinity
  let bestConsecutiveClear = -1
  let bestTotalClear = -1
  let bestCenterDist = Infinity

  for (const cand of candidates) {
    const cBox = {
      left: cand.left,
      top: cand.top,
      right: cand.left + W,
      bottom: cand.top + H,
    }
    const activeOverlap = rectOverlapArea(cBox, activeBox)

    let consecutiveClear = 0
    for (let i = params.activeIdx + 1; i < expandedAll.length; i++) {
      const b = expandedAll[i]
      if (!b || rectOverlapArea(cBox, b) === 0) consecutiveClear++
      else break
    }

    let totalClear = 0
    for (const b of expandedAll) {
      if (!b || rectOverlapArea(cBox, b) === 0) totalClear++
    }

    const refX = params.prevPlacement ? params.prevPlacement.left : cx0
    const refY = params.prevPlacement ? params.prevPlacement.top : cy0
    const distScore = Math.hypot(cand.left - cx0, cand.top - cy0) + Math.hypot(cand.left - refX, cand.top - refY) * 0.35

    const isBetter =
      activeOverlap < bestActiveOverlap ||
      (activeOverlap === bestActiveOverlap &&
        (consecutiveClear > bestConsecutiveClear ||
          (consecutiveClear === bestConsecutiveClear &&
            (totalClear > bestTotalClear ||
              (totalClear === bestTotalClear && distScore < bestCenterDist)))))

    if (isBetter) {
      best = cand
      bestActiveOverlap = activeOverlap
      bestConsecutiveClear = consecutiveClear
      bestTotalClear = totalClear
      bestCenterDist = distScore
    }
  }

  return { left: best.left, top: best.top, width: W, height: H }
}

/**
 * Computes an animated SVG connector line from the Fixed-Center Explanation Card
 * directly to the currently spotlighted field on screen.
 */
function computeConnectorBeam(
  target: SpotlightRect | null,
  cardRect: { left: number; top: number; width: number; height: number } | null
): { x1: number; y1: number; x2: number; y2: number } | null {
  if (!target || !cardRect) return null
  const tx = target.left + target.width / 2
  const ty = target.top + target.height / 2
  const cx = cardRect.left + cardRect.width / 2
  const cy = cardRect.top + cardRect.height / 2

  // If the spotlighted field sits directly behind the center card, skip connector line
  const overlapsCard =
    tx >= cardRect.left - 12 &&
    tx <= cardRect.left + cardRect.width + 12 &&
    ty >= cardRect.top - 12 &&
    ty <= cardRect.top + cardRect.height + 12
  if (overlapsCard) return null

  // Pick nearest edge point on the center card
  let x1 = cx
  let y1 = cy
  const dx = tx - cx
  const dy = ty - cy
  if (Math.abs(dx) * cardRect.height > Math.abs(dy) * cardRect.width) {
    x1 = dx < 0 ? cardRect.left : cardRect.left + cardRect.width
    y1 = Math.max(cardRect.top + 36, Math.min(cardRect.top + cardRect.height - 36, ty))
  } else {
    y1 = dy < 0 ? cardRect.top : cardRect.top + cardRect.height
    x1 = Math.max(cardRect.left + 36, Math.min(cardRect.left + cardRect.width - 36, tx))
  }

  // Pick nearest edge point on the spotlight target ring
  const x2 = Math.max(target.left, Math.min(target.left + target.width, cx))
  const y2 = Math.max(target.top, Math.min(target.top + target.height, cy))

  return { x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2) }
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

  // Live On-Screen Tour State (Collision-Free Sticky-Center Card + Moving Field Spotlight)
  const [tourActive, setTourActive] = React.useState(false)
  const [actionIndex, setActionIndex] = React.useState(0)
  const [targetRect, setTargetRect] = React.useState<SpotlightRect | null>(null)
  const [cardBox, setCardBox] = React.useState<CardPlacement | null>(null)
  const [showStepPickerInCard, setShowStepPickerInCard] = React.useState(false)
  const coachmarkRef = React.useRef<HTMLDivElement | null>(null)
  const cardPlacementRef = React.useRef<CardPlacement | null>(null)
  const relocatedGuardUntilRef = React.useRef<number>(0)

  React.useEffect(() => {
    cardPlacementRef.current = null
  }, [pathname, currentModule.id])

  // Non-Blocking Compact Top-Right Replay Menu State (when user clicks "Guide")
  const [replayMenuOpen, setReplayMenuOpen] = React.useState(false)
  const [expandedMenuModuleId, setExpandedMenuModuleId] = React.useState<string>("")
  const [visibleSteps, setVisibleSteps] = React.useState<ClientModuleActionStep[]>(currentModule.actions)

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

    if (!loaded.completedModules.includes(currentModule.id)) {
      const timer = setTimeout(() => {
        setActionIndex(0)
        setTourActive(true)
      }, 550)
      return () => clearTimeout(timer)
    }
  }, [isExcludedRoute, pathname, currentModule.id, currentModule.actions.length])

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

      setExpandedMenuModuleId(currentModule.id)
      setTourActive(false)
      setReplayMenuOpen((prev) => !prev)
    }
    window.addEventListener(OPEN_CLIENT_GUIDE_EVENT, handler)
    return () => window.removeEventListener(OPEN_CLIENT_GUIDE_EVENT, handler)
  }, [currentModule, activeStepsList, router])

  const syncTargetPosition = React.useCallback(
    (shouldScroll = false) => {
      if (!tourActive) return
      const el = findLiveTargetElement(activeAction)
      let nextTarget: SpotlightRect | null = null
      if (!el) {
        setTargetRect(null)
      } else {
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

        nextTarget = {
          top: Math.round(clampedTop),
          left: Math.round(clampedLeft),
          width: Math.max(24, Math.round(maxW)),
          height: Math.max(20, Math.round(maxH)),
        }
        setTargetRect(nextTarget)
      }

      // Measure all visible step rects on the current screen so we pick a stationary pocket that never covers active indications
      const allRects: Array<SpotlightRect | null> = activeStepsList.map((st, idx) => {
        if (idx === clampedActionIndex && nextTarget) return nextTarget
        const node = findLiveTargetElement(st, true)
        if (!node) return null
        const nr = node.getBoundingClientRect()
        return {
          top: Math.round(nr.top - 6),
          left: Math.round(nr.left - 6),
          width: Math.round(nr.width + 12),
          height: Math.round(nr.height + 12),
        }
      })

      const prev = cardPlacementRef.current
      const solved = solveCollisionFreeCardPlacement({
        activeTarget: nextTarget,
        allStepTargets: allRects,
        activeIdx: clampedActionIndex,
        prevPlacement: prev,
      })
      if (prev && (Math.abs(prev.left - solved.left) > 8 || Math.abs(prev.top - solved.top) > 8)) {
        relocatedGuardUntilRef.current = Date.now() + 360
      }
      cardPlacementRef.current = solved
      setCardBox(solved)
    },
    [tourActive, activeAction, activeStepsList, clampedActionIndex]
  )

  React.useEffect(() => {
    if (!tourActive) return
    setShowStepPickerInCard(false)
    syncTargetPosition(true)
    const t1 = setTimeout(() => syncTargetPosition(false), 160)
    const t2 = setTimeout(() => syncTargetPosition(false), 400)

    const onViewportChange = () => syncTargetPosition(false)
    window.addEventListener("resize", onViewportChange, { passive: true })
    window.addEventListener("scroll", onViewportChange, { passive: true, capture: true })

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("scroll", onViewportChange, true)
    }
  }, [tourActive, clampedActionIndex, currentModule.id, syncTargetPosition])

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
    cardPlacementRef.current = null
    setTourActive(false)
  }, [markCurrentModuleCompleted])

  const handleSafeDismissClick = React.useCallback(() => {
    if (Date.now() < relocatedGuardUntilRef.current) return
    handleSkipOrFinish()
  }, [handleSkipOrFinish])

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

  React.useEffect(() => {
    if (!tourActive) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleSkipOrFinish()
      else if (e.key === "ArrowRight") handleNextStep()
      else if (e.key === "ArrowLeft" && clampedActionIndex > 0)
        setActionIndex(Math.max(0, clampedActionIndex - 1))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [tourActive, clampedActionIndex, handleNextStep, handleSkipOrFinish])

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

  const beam = computeConnectorBeam(targetRect, cardBox)

  return (
    <>
      <span data-tour="client-guide-trigger" className="sr-only" aria-hidden="true" />
      <span data-tour="fixed-center-collision-free-v7" className="sr-only" aria-hidden="true" />

      {/* ===================================================================== */}
      {/* 1. COMPACT TOP-RIGHT REPLAY LAUNCHER POPOVER (NON-BLOCKING)           */}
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
            className="fixed top-16 right-4 z-[1300] w-[360px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-84px)] flex flex-col rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                    On-Screen How-To &amp; Fast Simulator
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Fixed center card + live field spotlight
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
                            {mod.actions.length} field guides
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
      {/* 2. MOVING FIELD SPOTLIGHT + LOCKED CENTER EXPLANATION & SIMULATOR     */}
      {/* ===================================================================== */}
      {tourActive && activeAction && (
        <div data-onscreen-tour-ui="true">
          {/* Crisp SVG Cutout Overlay + Animated Connector Beam from Center Card to Active Field */}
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
              fill="rgba(2, 6, 23, 0.52)"
              mask="url(#th-client-spotlight-mask)"
            />
            {beam && (
              <g>
                <line
                  x1={beam.x1}
                  y1={beam.y1}
                  x2={beam.x2}
                  y2={beam.y2}
                  stroke="rgba(59, 130, 246, 0.35)"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <line
                  x1={beam.x1}
                  y1={beam.y1}
                  x2={beam.x2}
                  y2={beam.y2}
                  stroke="#60a5fa"
                  strokeWidth="2.2"
                  strokeDasharray="7 5"
                  strokeLinecap="round"
                />
                <circle cx={beam.x2} cy={beam.y2} r="4.5" fill="#3b82f6" stroke="#ffffff" strokeWidth="1.5" />
              </g>
            )}
          </svg>

          {/* Glowing Ring Around the Active Field on the Underlying Screen */}
          {targetRect && (
            <div
              className="fixed z-[1295] pointer-events-none rounded-[14px] border-2 border-blue-500 shadow-[0_0_0_4px_rgba(37,99,235,0.28),0_0_26px_rgba(37,99,235,0.45)] transition-all duration-200 ease-out"
              style={{
                top: targetRect.top,
                left: targetRect.left,
                width: targetRect.width,
                height: targetRect.height,
              }}
            >
              <span className="absolute -top-3.5 -left-3.5 w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center shadow-lg ring-2 ring-white">
                {clampedActionIndex + 1}
              </span>
            </div>
          )}

          {/* COLLISION-FREE STICKY-CENTER EXPLANATION CARD (Uncovers any indication behind it & locks buttons!) */}
          <div
            ref={coachmarkRef}
            role="dialog"
            aria-label={`${currentModule.shortTitle} field guide ${clampedActionIndex + 1}`}
            className="fixed z-[1300] flex flex-col rounded-3xl bg-slate-950 text-white border border-slate-800 shadow-[0_28px_80px_-12px_rgba(0,0,0,0.82)] p-6 select-none transition-[top,left] duration-200 ease-out"
            style={
              cardBox
                ? {
                    left: cardBox.left,
                    top: cardBox.top,
                    width: cardBox.width,
                    height: cardBox.height,
                  }
                : {
                    left: "50%",
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                    width: "min(536px, calc(100vw - 28px))",
                    height: "min(444px, calc(100dvh - 28px))",
                  }
            }
          >
            {/* 1. Fixed Top Header */}
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 shadow">
                  {clampedActionIndex + 1}
                </span>
                <span className="px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 text-xs font-extrabold uppercase tracking-wider truncate">
                  Field {clampedActionIndex + 1} of {activeStepsList.length} • {currentModule.shortTitle}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowStepPickerInCard((v) => !v)}
                  className="h-8 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  title="Jump to any field or module"
                >
                  <span>All Fields</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleSafeDismissClick}
                  className="w-8 h-8 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                  aria-label="Close on-screen tour"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Optional Quick Field Picker Overlay Inside Fixed Card (does NOT alter card height!) */}
            {showStepPickerInCard ? (
              <div className="mt-3 flex-1 rounded-2xl bg-slate-900 border border-slate-800 p-3 overflow-y-auto space-y-1">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-800">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Jump to Any Field on {currentModule.shortTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTourActive(false)
                      setExpandedMenuModuleId(currentModule.id)
                      setReplayMenuOpen(true)
                    }}
                    className="text-xs font-extrabold text-blue-400 hover:underline cursor-pointer"
                  >
                    Switch Module ({CLIENT_TOUR_MODULES.length}) →
                  </button>
                </div>
                {activeStepsList.map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      setActionIndex(idx)
                      setShowStepPickerInCard(false)
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs cursor-pointer ${
                      idx === clampedActionIndex
                        ? "bg-blue-600 text-white font-extrabold"
                        : "text-slate-200 hover:bg-slate-800 font-semibold"
                    }`}
                  >
                    <span className="font-black text-xs w-5">{idx + 1}.</span>
                    <span className="truncate flex-1">{act.title}</span>
                  </button>
                ))}
              </div>
            ) : (
              <>
                {/* 2. Fast Animated Infographic Simulator (~1.3s visual action loop) */}
                <div className="mt-3.5 shrink-0">
                  <TourActionSimulator
                    kind={inferClientSimulatorKind(activeAction.id)}
                    accent="blue"
                  />
                </div>

                {/* 3. Larger, Easy-to-Read Field Explanation Body (Flex-1 with clean scroll if needed) */}
                <div className="mt-4 flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-white leading-tight tracking-tight">
                      {activeAction.title}
                    </h3>
                    <p className="text-sm text-slate-200 leading-relaxed mt-1.5">
                      {activeAction.summary}
                    </p>

                    <ul className="mt-3 space-y-1.5">
                      {activeAction.howToSteps.map((line, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2.5 text-[13px] text-slate-100 font-medium leading-snug"
                        >
                          <span className="w-5 h-5 rounded-full bg-blue-600/35 border border-blue-400/45 text-blue-200 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {activeAction.proTip && (
                    <div className="mt-3 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 flex items-center gap-2 text-xs text-amber-200 shrink-0">
                      <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="line-clamp-2">{activeAction.proTip}</span>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 4. Pinned Bottom Footer — Skip, Back, and Next NEVER change position! */}
            <div className="mt-4 pt-3.5 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-1.5 flex-wrap max-w-[210px]">
                {activeStepsList.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setActionIndex(idx)}
                    aria-label={`Go to field ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === clampedActionIndex
                        ? "w-6 bg-blue-500"
                        : idx < clampedActionIndex
                        ? "w-2 bg-emerald-400"
                        : "w-2 bg-slate-700"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSafeDismissClick}
                  className="h-10 px-3.5 rounded-xl text-xs font-extrabold text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  Skip
                </button>
                <button
                  type="button"
                  disabled={clampedActionIndex === 0}
                  onClick={() => {
                    if (clampedActionIndex > 0) {
                      setActionIndex(Math.max(0, clampedActionIndex - 1))
                    }
                  }}
                  className={`h-10 w-[92px] rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                    clampedActionIndex === 0
                      ? "bg-slate-900/40 border-slate-800/60 text-slate-600 cursor-not-allowed"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100 cursor-pointer"
                  }`}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="h-10 w-[104px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black inline-flex items-center justify-center gap-1 shadow-md transition-colors cursor-pointer"
                >
                  <span>
                    {clampedActionIndex < activeStepsList.length - 1 ? "Next" : "Done"}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
