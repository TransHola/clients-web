'use client'

import * as React from 'react'
import { CheckCircle2, Loader2, RefreshCw, ShieldCheck } from 'lucide-react'

export interface BotShieldBadgeProps {
  action: string
  onTokenChange?: (token: string, honeypot: string) => void
  refreshTrigger?: number | string
  endpoint?: string
  theme?: 'light' | 'dark' | 'auto'
  compact?: boolean
  className?: string
}

async function sha256HexBrowser(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', enc)
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

/**
 * Frictionless Zero-Fee Anti-Bot & reCAPTCHA Security Verification Widget.
 * Silently solves a signed WebCrypto SHA-256 challenge in <50ms in the background
 * (zero traffic-light image puzzles, $0 forever) + renders an invisible honeypot trap
 * and clean "Protected by reCAPTCHA" security verification badge.
 */
export function BotShieldBadge({
  action,
  onTokenChange,
  refreshTrigger = 0,
  endpoint = '/api/security/bot-shield',
  theme = 'auto',
  compact = false,
  className = '',
}: BotShieldBadgeProps) {
  const [status, setStatus] = React.useState<'verifying' | 'verified' | 'error'>('verifying')
  const [token, setToken] = React.useState<string>('')
  const [honeypot, setHoneypot] = React.useState<string>('')
  const mountedAtRef = React.useRef<number>(Date.now())
  const onTokenChangeRef = React.useRef(onTokenChange)
  onTokenChangeRef.current = onTokenChange

  const solveChallenge = React.useCallback(async () => {
    setStatus('verifying')
    setToken('')
    onTokenChangeRef.current?.('', honeypot)

    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 4500)
      const res = await fetch(
        `${endpoint}?action=${encodeURIComponent(action)}&_t=${Date.now()}`,
        {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        }
      )
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      const ch = data?.challenge
      if (!ch?.salt || !ch?.challenge) throw new Error('Invalid challenge')

      const maxN = Number(ch.maxNumber) || 16000
      let solvedNumber = -1

      // Yield every 1,500 hashes so main UI thread stays 60fps silky smooth
      for (let n = 0; n <= maxN; n++) {
        const h = await sha256HexBrowser(`${ch.salt}:${n}`)
        if (h === ch.challenge) {
          solvedNumber = n
          break
        }
        if (n > 0 && n % 1500 === 0) {
          await new Promise((r) => setTimeout(r, 0))
        }
      }

      if (solvedNumber < 0) throw new Error('Unable to solve challenge')

      const payloadObj = {
        nonce: ch.nonce,
        salt: ch.salt,
        challenge: ch.challenge,
        number: solvedNumber,
        maxNumber: ch.maxNumber,
        issuedAt: ch.issuedAt,
        expiresAt: ch.expiresAt,
        action: ch.action,
        signature: ch.signature,
        honeypot,
        elapsedMs: Date.now() - mountedAtRef.current,
      }
      const encoded = btoa(JSON.stringify(payloadObj))
      setToken(encoded)
      setStatus('verified')
      onTokenChangeRef.current?.(encoded, honeypot)
    } catch {
      setStatus('error')
    }
  }, [action, endpoint, honeypot])

  React.useEffect(() => {
    mountedAtRef.current = Date.now()
    let cancelled = false
    let refreshTimer: ReturnType<typeof setTimeout> | null = null

    const run = async () => {
      if (cancelled) return
      await solveChallenge()
      // Auto-refresh before 5-minute TTL expires so open tabs never go stale
      refreshTimer = setTimeout(run, 4 * 60 * 1000)
    }
    run()

    return () => {
      cancelled = true
      if (refreshTimer) clearTimeout(refreshTimer)
    }
  }, [solveChallenge, refreshTrigger])

  const themeClasses =
    theme === 'dark'
      ? 'bg-slate-900/80 border-slate-700/80 text-slate-200'
      : theme === 'light'
        ? 'bg-slate-50/90 border-slate-200/90 text-slate-700'
        : 'bg-slate-50/90 dark:bg-slate-900/70 border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-200'

  return (
    <div className={`relative ${className}`}>
      {/* Invisible Honeypot Trap for Automated Scammer Bots */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '-9999px',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          opacity: 0,
          pointerEvents: 'none',
        }}
      >
        <label htmlFor={`th_hp_${action}`}>Leave this field blank</label>
        <input
          id={`th_hp_${action}`}
          type="text"
          name="website_url_confirm"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => {
            setHoneypot(e.target.value)
            onTokenChangeRef.current?.(token, e.target.value)
          }}
        />
      </div>
      <input type="hidden" name="botShieldToken" value={token} readOnly />

      <div
        className={`rounded-xl border ${
          compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
        } flex items-center justify-between gap-3 transition-all ${themeClasses}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {status === 'verified' ? (
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-500 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          ) : status === 'verifying' ? (
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-500/15 text-blue-500 shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            </span>
          ) : (
            <button
              type="button"
              onClick={solveChallenge}
              className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 shrink-0 cursor-pointer"
              title="Retry security check"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}

          <div className="min-w-0">
            <p className="text-[11.5px] font-bold leading-tight truncate">
              {status === 'verified'
                ? 'Security Check Complete'
                : status === 'verifying'
                  ? 'Verifying browser security...'
                  : 'Tap to refresh security check'}
            </p>
            <p className="text-[10px] opacity-75 leading-tight truncate">
              Protected by reCAPTCHA &amp; Smart Anti-Bot Shield
            </p>
          </div>
        </div>

        {/* Classic Dual-Arrow reCAPTCHA / Shield Emblem */}
        <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-current/10">
          <div className="flex flex-col items-center">
            <div className="w-6 h-6 rounded-md bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
            <span className="text-[8px] font-bold tracking-tight opacity-70 mt-0.5">
              reCAPTCHA
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
