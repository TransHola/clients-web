'use client'

/**
 * TransHola Background-Proof Sound & OS Notification Engine
 */

export type BackgroundSoundKind = 'chat' | 'opportunity' | 'alert' | 'ring'

export interface PlayBackgroundSoundOptions {
  dedupeKey?: string
  dedupeWindowMs?: number
  force?: boolean
  flashTitle?: string
  desktopNotification?: {
    title: string
    body: string
    url?: string
    tag?: string
  }
}

interface ToneNote {
  freq: number
  harmFreq?: number
  harmGain?: number
  startSec: number
  durSec: number
  peak: number
}

const MUTE_STORAGE_KEY = 'transhola_sound_notifications_muted_v1'
const LEGACY_OP_MUTE_KEY = 'transhola_op_opportunity_sound_muted'
const DEDUPE_STORAGE_KEY = 'transhola_bg_sound_dedupe_v1'
export const SOUND_MUTE_CHANGE_EVENT = 'transhola:sound-mute-changed'

const SAMPLE_RATE = 22050

let engineInitialized = false
let audioUnlocked = false
let sharedAudioCtx: AudioContext | null = null
const wavUrlCache = new Map<BackgroundSoundKind | 'silent', string>()
const audioPool = new Map<BackgroundSoundKind, HTMLAudioElement>()
let activeRingAudio: HTMLAudioElement | null = null
let activeRingFallbackTimer: ReturnType<typeof setInterval> | null = null

let baseTitle: string | null = null
let titleFlashTimer: ReturnType<typeof setInterval> | null = null
let unreadBgCount = 0

function encodePcm16WavDataUri(samples: Float32Array, sampleRate = SAMPLE_RATE): string {
  const numSamples = samples.length
  const byteRate = sampleRate * 2
  const dataSize = numSamples * 2
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, byteRate, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
    view.setInt16(offset, int16 | 0, true)
    offset += 2
  }

  if (typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }))
    } catch {}
  }

  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return `data:audio/wav;base64,${btoa(binary)}`
}

function synthesizeProfileWav(kind: BackgroundSoundKind | 'silent'): string {
  const cached = wavUrlCache.get(kind)
  if (cached) return cached

  if (kind === 'silent') {
    const silentSamples = new Float32Array(128)
    const uri = encodePcm16WavDataUri(silentSamples)
    wavUrlCache.set(kind, uri)
    return uri
  }

  let totalSec = 0.55
  let notes: ToneNote[] = []

  if (kind === 'chat') {
    totalSec = 0.48
    notes = [
      { freq: 587.33, harmFreq: 1174.66, harmGain: 0.22, startSec: 0.0, durSec: 0.18, peak: 0.34 },
      { freq: 880.0, harmFreq: 1760.0, harmGain: 0.2, startSec: 0.1, durSec: 0.34, peak: 0.4 },
    ]
  } else if (kind === 'opportunity') {
    totalSec = 0.96
    notes = [
      { freq: 523.25, harmFreq: 1046.5, harmGain: 0.25, startSec: 0.0, durSec: 0.26, peak: 0.34 },
      { freq: 659.25, harmFreq: 1318.51, harmGain: 0.25, startSec: 0.11, durSec: 0.28, peak: 0.36 },
      { freq: 783.99, harmFreq: 1567.98, harmGain: 0.25, startSec: 0.22, durSec: 0.34, peak: 0.38 },
      { freq: 1046.5, harmFreq: 2093.0, harmGain: 0.22, startSec: 0.34, durSec: 0.58, peak: 0.44 },
    ]
  } else if (kind === 'alert') {
    totalSec = 0.66
    notes = [
      { freq: 659.25, harmFreq: 1318.51, harmGain: 0.2, startSec: 0.0, durSec: 0.18, peak: 0.36 },
      { freq: 987.77, harmFreq: 1975.53, harmGain: 0.2, startSec: 0.11, durSec: 0.22, peak: 0.38 },
      { freq: 1318.51, harmFreq: 2637.02, harmGain: 0.16, startSec: 0.23, durSec: 0.38, peak: 0.42 },
    ]
  } else {
    totalSec = 2.2
    notes = [
      { freq: 523.25, harmFreq: 659.25, harmGain: 0.85, startSec: 0.0, durSec: 0.42, peak: 0.32 },
      { freq: 587.33, harmFreq: 783.99, harmGain: 0.85, startSec: 0.5, durSec: 0.52, peak: 0.34 },
    ]
  }

  const totalSamples = Math.ceil(totalSec * SAMPLE_RATE)
  const samples = new Float32Array(totalSamples)
  const twoPi = Math.PI * 2

  for (const n of notes) {
    const startIdx = Math.max(0, Math.floor(n.startSec * SAMPLE_RATE))
    const endIdx = Math.min(totalSamples, Math.floor((n.startSec + n.durSec) * SAMPLE_RATE))
    const attackSamples = Math.max(1, Math.floor(0.016 * SAMPLE_RATE))
    const noteLen = Math.max(1, endIdx - startIdx)

    for (let i = startIdx; i < endIdx; i++) {
      const localIdx = i - startIdx
      const t = localIdx / SAMPLE_RATE
      let env = 1
      if (localIdx < attackSamples) {
        env = localIdx / attackSamples
      } else {
        const decayProgress = (localIdx - attackSamples) / Math.max(1, noteLen - attackSamples)
        env = Math.exp(-3.6 * decayProgress)
      }
      let val = Math.sin(twoPi * n.freq * t)
      if (n.harmFreq && n.harmGain) {
        val += n.harmGain * Math.sin(twoPi * n.harmFreq * t)
      }
      samples[i] += val * n.peak * env
    }
  }

  for (let i = 0; i < totalSamples; i++) {
    if (samples[i] > 0.95) samples[i] = 0.95
    else if (samples[i] < -0.95) samples[i] = -0.95
  }

  const uri = encodePcm16WavDataUri(samples)
  wavUrlCache.set(kind, uri)
  return uri
}

function getOrCreatePoolAudio(kind: BackgroundSoundKind): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null
  let el = audioPool.get(kind)
  if (!el) {
    el = new Audio(synthesizeProfileWav(kind))
    el.preload = 'auto'
    audioPool.set(kind, el)
  }
  return el
}

function getOrCreateAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') return sharedAudioCtx
  const Ctx = window.AudioContext || (window as any).webkitAudioContext
  if (!Ctx) return null
  try {
    sharedAudioCtx = new Ctx()
    return sharedAudioCtx
  } catch {
    return null
  }
}

function clearFlashingTabTitle() {
  if (typeof document === 'undefined') return
  unreadBgCount = 0
  if (titleFlashTimer) {
    clearInterval(titleFlashTimer)
    titleFlashTimer = null
  }
  if (baseTitle) {
    document.title = baseTitle
    baseTitle = null
  }
}

function startFlashingTabTitle(alertLabel: string) {
  if (typeof document === 'undefined') return
  unreadBgCount += 1
  if (!baseTitle) {
    baseTitle = document.title.replace(/^🔔\s*\(\d+\)\s*.*?•\s*/, '') || document.title
  }
  const flashText = `🔔 (${unreadBgCount}) ${alertLabel}`
  document.title = flashText
  if (titleFlashTimer) return
  let toggle = false
  titleFlashTimer = setInterval(() => {
    if (!document.hidden && document.hasFocus()) {
      clearFlashingTabTitle()
      return
    }
    toggle = !toggle
    document.title = toggle ? flashText : baseTitle || document.title
  }, 1600)
}

export function isSoundNotificationsMuted(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return (
      window.localStorage.getItem(MUTE_STORAGE_KEY) === '1' ||
      window.localStorage.getItem(LEGACY_OP_MUTE_KEY) === '1'
    )
  } catch {
    return false
  }
}

export function setSoundNotificationsMuted(muted: boolean) {
  if (typeof window === 'undefined') return
  try {
    if (muted) {
      window.localStorage.setItem(MUTE_STORAGE_KEY, '1')
      window.localStorage.setItem(LEGACY_OP_MUTE_KEY, '1')
    } else {
      window.localStorage.removeItem(MUTE_STORAGE_KEY)
      window.localStorage.removeItem(LEGACY_OP_MUTE_KEY)
    }
  } catch {}
  window.dispatchEvent(new CustomEvent(SOUND_MUTE_CHANGE_EVENT, { detail: { muted } }))
  window.dispatchEvent(new CustomEvent('transhola:opportunity-sound-pref', { detail: { muted } }))
}

export function unlockBackgroundAudioNow() {
  if (typeof window === 'undefined') return
  const ctx = getOrCreateAudioCtx()
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {})
  }

  if (!audioUnlocked && typeof Audio !== 'undefined') {
    try {
      const silent = new Audio(synthesizeProfileWav('silent'))
      silent.volume = 0.001
      const p = silent.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audioUnlocked = true
        }).catch(() => {})
      } else {
        audioUnlocked = true
      }
      getOrCreatePoolAudio('chat')
      getOrCreatePoolAudio('opportunity')
      getOrCreatePoolAudio('alert')
      getOrCreatePoolAudio('ring')
    } catch {}
  }
}

export function requestBackgroundAlertPermissions() {
  unlockBackgroundAudioNow()
  if (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'default'
  ) {
    try {
      Notification.requestPermission().catch(() => {})
    } catch {}
  }
}

export function initBackgroundSoundEngine() {
  if (typeof window === 'undefined' || engineInitialized) return
  engineInitialized = true

  const onFirstGesture = () => {
    unlockBackgroundAudioNow()
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      try {
        const askedKey = 'th_notif_perm_prompted_v1'
        if (!window.sessionStorage.getItem(askedKey)) {
          window.sessionStorage.setItem(askedKey, '1')
          Notification.requestPermission().catch(() => {})
        }
      } catch {}
    }
  }

  window.addEventListener('pointerdown', onFirstGesture, { passive: true })
  window.addEventListener('keydown', onFirstGesture, { passive: true })
  window.addEventListener('touchstart', onFirstGesture, { passive: true })

  const onRegainFocus = () => {
    if (!document.hidden) {
      clearFlashingTabTitle()
    }
  }
  window.addEventListener('focus', onRegainFocus)
  document.addEventListener('visibilitychange', onRegainFocus)
}

function playWebAudioFallback(kind: BackgroundSoundKind) {
  const ctx = getOrCreateAudioCtx()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {})
  }
  try {
    const now = ctx.currentTime
    const seq =
      kind === 'opportunity'
        ? [
            { f: 523.25, t: 0, d: 0.24 },
            { f: 659.25, t: 0.11, d: 0.26 },
            { f: 783.99, t: 0.22, d: 0.3 },
            { f: 1046.5, t: 0.34, d: 0.5 },
          ]
        : kind === 'alert'
          ? [
              { f: 659.25, t: 0, d: 0.16 },
              { f: 987.77, t: 0.11, d: 0.22 },
              { f: 1318.51, t: 0.22, d: 0.34 },
            ]
          : [
              { f: 587.33, t: 0, d: 0.16 },
              { f: 880.0, t: 0.1, d: 0.28 },
            ]

    for (const s of seq) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(s.f, now + s.t)
      g.gain.setValueAtTime(0.0001, now + s.t)
      g.gain.exponentialRampToValueAtTime(0.18, now + s.t + 0.018)
      g.gain.exponentialRampToValueAtTime(0.0001, now + s.t + s.d)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(now + s.t)
      osc.stop(now + s.t + s.d + 0.02)
    }
  } catch {}
}

function dispatchOsNotificationIfBackground(
  notif?: PlayBackgroundSoundOptions['desktopNotification'],
  flashTitle?: string
) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const isBackground = document.hidden || !document.hasFocus()
  if (!isBackground) return

  if (flashTitle || notif?.title) {
    startFlashingTabTitle(flashTitle || notif!.title)
  }

  if (
    notif &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    try {
      const n = new Notification(notif.title, {
        body: notif.body,
        tag: notif.tag || `th-${Date.now()}`,
        silent: false,
      })
      n.onclick = () => {
        try {
          window.focus()
          if (notif.url && window.location.pathname + window.location.search !== notif.url) {
            window.location.href = notif.url
          }
          n.close()
        } catch {}
      }
    } catch {}
  }
}

export function playBackgroundSound(
  kind: BackgroundSoundKind = 'chat',
  options?: PlayBackgroundSoundOptions
): boolean {
  if (typeof window === 'undefined') return false
  initBackgroundSoundEngine()

  const force = Boolean(options?.force)
  if (!force && isSoundNotificationsMuted()) {
    dispatchOsNotificationIfBackground(options?.desktopNotification, options?.flashTitle)
    return false
  }

  const dedupeKey = options?.dedupeKey
  const dedupeWindowMs = options?.dedupeWindowMs ?? 4500
  if (dedupeKey && !force) {
    try {
      const raw = window.localStorage.getItem(DEDUPE_STORAGE_KEY)
      const map: Record<string, number> = raw ? JSON.parse(raw) : {}
      const now = Date.now()
      if (map[dedupeKey] && now - map[dedupeKey] < dedupeWindowMs) {
        return false
      }
      const nextMap: Record<string, number> = { [dedupeKey]: now }
      for (const [k, ts] of Object.entries(map)) {
        if (now - Number(ts) < 30_000) nextMap[k] = ts
      }
      window.localStorage.setItem(DEDUPE_STORAGE_KEY, JSON.stringify(nextMap))
    } catch {}
  }

  dispatchOsNotificationIfBackground(options?.desktopNotification, options?.flashTitle)

  try {
    const baseEl = getOrCreatePoolAudio(kind)
    if (baseEl) {
      const playEl = baseEl.paused ? baseEl : (baseEl.cloneNode(true) as HTMLAudioElement)
      playEl.volume = 0.92
      playEl.currentTime = 0
      const playPromise = playEl.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          playWebAudioFallback(kind)
        })
      }
      return true
    }
  } catch {}

  playWebAudioFallback(kind)
  return true
}

export function startBackgroundRingLoop(options?: {
  callerName?: string
  subtitle?: string
  url?: string
}) {
  if (typeof window === 'undefined') return
  initBackgroundSoundEngine()
  stopBackgroundRingLoop()

  dispatchOsNotificationIfBackground(
    options?.callerName
      ? {
          title: `📞 Incoming Voice Call • ${options.callerName}`,
          body: options.subtitle || 'Click to open and answer live VoIP call.',
          url: options.url,
          tag: 'th-incoming-voip-call',
        }
      : undefined,
    options?.callerName ? `Incoming Call: ${options.callerName}` : 'Incoming Voice Call'
  )

  if (isSoundNotificationsMuted()) return

  try {
    const ringEl = new Audio(synthesizeProfileWav('ring'))
    ringEl.loop = true
    ringEl.volume = 0.92
    activeRingAudio = ringEl
    const p = ringEl.play()
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        playWebAudioFallback('alert')
        activeRingFallbackTimer = setInterval(() => {
          playWebAudioFallback('alert')
        }, 2400)
      })
    }
  } catch {
    playWebAudioFallback('alert')
  }
}

export function stopBackgroundRingLoop() {
  if (activeRingFallbackTimer) {
    clearInterval(activeRingFallbackTimer)
    activeRingFallbackTimer = null
  }
  if (activeRingAudio) {
    try {
      activeRingAudio.pause()
      activeRingAudio.currentTime = 0
    } catch {}
    activeRingAudio = null
  }
}
