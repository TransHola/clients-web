"use client"

import { useEffect, useRef } from "react"

export interface ClientRealtimeEvent {
  type: string
  table?: string
  op?: string
  domains?: string[]
  id?: string | null
  bookingId?: string | null
  bookingRef?: string | null
  userId?: string | null
  customerId?: string | null
  companyId?: string | null
  status?: string | null
  ts?: number
  [key: string]: any
}

type ClientRtListener = (evt: ClientRealtimeEvent) => void

interface ClientRtSingleton {
  ws: WebSocket | null
  listeners: Set<ClientRtListener>
  extraTopics: Set<string>
  reconnectTimer: ReturnType<typeof setTimeout> | null
  pingTimer: ReturnType<typeof setInterval> | null
  bc: BroadcastChannel | null
  attempt: number
}

const BC_NAME = "transhola-client-rt-v1"

function getSingleton(): ClientRtSingleton {
  const g = globalThis as any
  if (!g.__TRANSHOLA_CLIENT_RT__) {
    g.__TRANSHOLA_CLIENT_RT__ = {
      ws: null,
      listeners: new Set<ClientRtListener>(),
      extraTopics: new Set<string>(),
      reconnectTimer: null,
      pingTimer: null,
      bc: null,
      attempt: 0,
    } as ClientRtSingleton
  }
  return g.__TRANSHOLA_CLIENT_RT__
}

function resolveClientWsBase(): string {
  if (typeof window === "undefined") return ""
  const envUrl = process.env.NEXT_PUBLIC_CHAT_ENGINE_WS_URL
  if (envUrl && !envUrl.includes("localhost") && !envUrl.includes("127.0.0.1")) {
    return envUrl.replace(/\/+$/, "")
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:"
  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return "ws://localhost:4080"
  }
  return `${proto}//${window.location.host}`
}

function emitLocal(evt: ClientRealtimeEvent, crossTab = true) {
  const state = getSingleton()
  for (const fn of state.listeners) {
    try {
      fn(evt)
    } catch {}
  }
  if (crossTab && state.bc) {
    try {
      state.bc.postMessage(evt)
    } catch {}
  }
}

function ensureConnected() {
  if (typeof window === "undefined") return
  const state = getSingleton()

  if (!state.bc && typeof BroadcastChannel !== "undefined") {
    try {
      state.bc = new BroadcastChannel(BC_NAME)
      state.bc.onmessage = (e) => {
        if (e?.data && typeof e.data === "object") {
          emitLocal(e.data, false)
        }
      }
    } catch {}
  }

  if (
    state.ws &&
    (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)
  ) {
    return
  }

  const scheduleReconnect = () => {
    if (state.reconnectTimer || state.listeners.size === 0) return
    const delay = Math.min(4000, 350 * Math.pow(1.6, Math.min(state.attempt, 5)))
    state.attempt++
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null
      if (state.listeners.size > 0) ensureConnected()
    }, delay)
  }

  try {
    const ws = new WebSocket(`${resolveClientWsBase()}/ws/chat?roomId=__rt_all__&portal=system`)
    state.ws = ws

    ws.onopen = () => {
      state.attempt = 0
      if (state.extraTopics.size > 0) {
        ws.send(
          JSON.stringify({
            type: "rt:subscribe",
            topics: Array.from(state.extraTopics),
          })
        )
      }
      if (state.pingTimer) clearInterval(state.pingTimer)
      state.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "chat:ping" }))
        }
      }, 28_000)
    }

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data))
        if (!parsed || parsed.type === "chat:pong" || parsed.type === "rt:ready") return
        emitLocal(parsed, true)
      } catch {}
    }

    ws.onerror = () => {}
    ws.onclose = () => {
      if (state.pingTimer) {
        clearInterval(state.pingTimer)
        state.pingTimer = null
      }
      if (state.ws === ws) state.ws = null
      scheduleReconnect()
    }
  } catch {
    scheduleReconnect()
  }
}

export function subscribeClientRealtime(listener: ClientRtListener, topics?: string[]): () => void {
  if (typeof window === "undefined") return () => {}
  const state = getSingleton()
  state.listeners.add(listener)

  const addedTopics: string[] = []
  if (Array.isArray(topics)) {
    for (const t of topics) {
      if (t && !state.extraTopics.has(t)) {
        state.extraTopics.add(t)
        addedTopics.push(t)
      }
    }
  }

  ensureConnected()
  if (addedTopics.length > 0 && state.ws && state.ws.readyState === WebSocket.OPEN) {
    try {
      state.ws.send(JSON.stringify({ type: "rt:subscribe", topics: addedTopics }))
    } catch {}
  }

  return () => {
    state.listeners.delete(listener)
    if (state.listeners.size === 0) {
      if (state.reconnectTimer) {
        clearTimeout(state.reconnectTimer)
        state.reconnectTimer = null
      }
      if (state.pingTimer) {
        clearInterval(state.pingTimer)
        state.pingTimer = null
      }
      if (state.ws) {
        try {
          state.ws.close()
        } catch {}
        state.ws = null
      }
    }
  }
}

export function useClientRealtime(
  filters: string | string[],
  onEvent: (evt: ClientRealtimeEvent) => void,
  opts?: {
    bookingId?: string | null
    bookingRef?: string | null
    userId?: string | null
    debounceMs?: number
  }
) {
  const cbRef = useRef(onEvent)
  cbRef.current = onEvent

  const filterKey = Array.isArray(filters) ? filters.join("|") : filters
  const bookingId = opts?.bookingId || null
  const bookingRef = opts?.bookingRef ? opts.bookingRef.toUpperCase() : null
  const userId = opts?.userId || null
  const debounceMs = opts?.debounceMs ?? 40

  useEffect(() => {
    const wanted = filterKey
      .split("|")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    const matchAll = wanted.includes("*")

    const extraTopics: string[] = []
    if (userId) extraTopics.push(`__rt_user__:${userId}`)
    if (bookingId) extraTopics.push(`__rt_booking__:${bookingId}`)
    if (bookingRef) extraTopics.push(`__rt_booking__:${bookingRef}`)

    let timer: ReturnType<typeof setTimeout> | null = null
    let latest: ClientRealtimeEvent | null = null

    const unsub = subscribeClientRealtime((evt) => {
      const tbl = String(evt.table || "").toLowerCase()
      const evtType = String(evt.type || "").toLowerCase()
      const doms = Array.isArray(evt.domains)
        ? evt.domains.map((d) => String(d).toLowerCase())
        : []

      const matchesFilter =
        matchAll ||
        (tbl && wanted.includes(tbl)) ||
        (evtType && wanted.includes(evtType)) ||
        doms.some((d) => wanted.includes(d))

      if (!matchesFilter) return

      if (bookingId || bookingRef) {
        const evtBid = evt.bookingId ? String(evt.bookingId) : null
        const evtRef = evt.bookingRef ? String(evt.bookingRef).toUpperCase() : null
        if (evtBid || evtRef) {
          const bidMatch = Boolean(bookingId && (evtBid === bookingId || evtRef === bookingId.toUpperCase()))
          const refMatch = Boolean(bookingRef && (evtRef === bookingRef || evtBid === bookingRef))
          if (!bidMatch && !refMatch) return
        }
      }

      if (userId && (evt.userId || evt.customerId)) {
        if (evt.userId !== userId && evt.customerId !== userId) {
          // Allow booking-matched events even when operator updated row without user_id in trigger delta
          if (!bookingId && !bookingRef) return
        }
      }

      latest = evt
      if (debounceMs <= 0) {
        cbRef.current(evt)
        return
      }
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        if (latest) cbRef.current(latest)
      }, debounceMs)
    }, extraTopics)

    return () => {
      if (timer) clearTimeout(timer)
      unsub()
    }
  }, [filterKey, bookingId, bookingRef, userId, debounceMs])
}
