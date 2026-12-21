'use client'

import { cn } from "@/lib/utils"
import {
  login,
  verifyClientLoginOtp,
  resendClientLoginOtp,
} from "@/app/actions/auth"
import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import {
  Mail,
  Lock,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Fingerprint,
} from "lucide-react"
import { useSearchParams } from "next/navigation"

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { loginSchema, type LoginFormData } from '@transhola/ui'
import {
  BotShieldBadge,
  ensureFreshBotShieldToken,
} from "@/components/security/bot-shield-badge"
import {
  sanitizeClientRedirect,
  isTrustedExternalBrandRedirect,
} from "@/lib/security/url-taxonomy"

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)
  const [botShieldToken, setBotShieldToken] = useState("")
  const [botHoneypot, setBotHoneypot] = useState("")
  const [shieldRefresh, setShieldRefresh] = useState(0)

  // 7-Digit Email Verification Challenge State
  const [challengeStep, setChallengeStep] = useState(false)
  const [challengeToken, setChallengeToken] = useState("")
  const [challengeEmail, setChallengeEmail] = useState("")
  const [attemptMeta, setAttemptMeta] = useState<{ timeUtc?: string; ipAddress?: string }>({})
  const [otpCode, setOtpCode] = useState("")
  const [resendCooldown, setResendCooldown] = useState(0)
  const otpInputRef = useRef<HTMLInputElement | null>(null)
  const [liveAuthPolicy, setLiveAuthPolicy] = useState<{
    requiresEveryLogin: boolean
    checkboxLabel: string
    passkeyEnabled: boolean
  }>({
    requiresEveryLogin: false,
    checkboxLabel: "Trust this device for 30 days before requiring OTP",
    passkeyEnabled: true,
  })

  const searchParams = useSearchParams()
  const redirectTarget = searchParams.get('redirect')
  const brandParam = searchParams.get('brand')
  const authQuerySuffix = (() => {
    const qs = new URLSearchParams()
    if (brandParam) qs.set('brand', brandParam)
    if (redirectTarget) qs.set('redirect', redirectTarget)
    const str = qs.toString()
    return str ? `?${str}` : ''
  })()

  const {
      register,
      handleSubmit,
      setValue,
      formState: { errors }
  } = useForm<LoginFormData>({
      resolver: zodResolver(loginSchema) as any,
      defaultValues: {
          email: "",
          password: "",
          rememberMe: true
      }
  })

  useEffect(() => {
      const stored = localStorage.getItem("cw_remembered_email")
      if (stored) {
          setValue("email", stored)
          setValue("rememberMe", true)
      }
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 2500)
      const qs = stored ? `?email=${encodeURIComponent(stored)}` : ""
      fetch(`/api/auth/policy${qs}`, { signal: ctrl.signal, cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
              if (d?.policy) {
                  setLiveAuthPolicy({
                      requiresEveryLogin: Boolean(d.policy.webRequiresOtpEveryLogin),
                      checkboxLabel:
                          d.policy.webCheckboxLabel ||
                          "Trust this device for 30 days before requiring OTP",
                      passkeyEnabled: Boolean(d.policy.webBiometricPasskeyEnabled),
                  })
              }
          })
          .catch(() => {})
          .finally(() => clearTimeout(timer))
  }, [setValue])

  // Seamless Cross-Brand SSO Continuity: if user already has an active Client Portal session and arrived with an external brand redirect (e.g. BusHola), hand off immediately without asking to sign in again
  useEffect(() => {
      if (!redirectTarget || !isTrustedExternalBrandRedirect(redirectTarget)) return
      let cancelled = false
      fetch("/api/auth/me", { credentials: "include", cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
              if (!cancelled && d?.authenticated && d?.user?.id) {
                  window.location.replace(`/api/auth/sso-handoff?target=${encodeURIComponent(redirectTarget)}`)
              }
          })
          .catch(() => {})
      return () => {
          cancelled = true
      }
  }, [redirectTarget])

  useEffect(() => {
      if (resendCooldown <= 0) return
      const timer = setInterval(() => setResendCooldown((c) => (c > 0 ? c - 1 : 0)), 1000)
      return () => clearInterval(timer)
  }, [resendCooldown])

  useEffect(() => {
      if (challengeStep) {
          setTimeout(() => otpInputRef.current?.focus(), 60)
      }
  }, [challengeStep])

  const purgeHostShadowSessionCookies = () => {
      if (typeof document === "undefined") return
      const host = window.location.hostname.toLowerCase()
      if (host === "transhola.com" || host.endsWith(".transhola.com")) {
          // Delete any host-only shadow copies (without Domain) so only canonical .transhola.com cookies exist
          for (const name of [
              "cw_client_session",
              "sb-client-session",
              "sb-client-session.0",
              "sb-client-session.1",
              "sb-client-session.2",
          ]) {
              document.cookie = `${name}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;`
          }
      }
  }

  const onSubmit = async (data: LoginFormData) => {
      setLoading(true)
      setAuthError(null)
      setInfoMsg(null)

      if (data.rememberMe) {
          localStorage.setItem("cw_remembered_email", data.email)
      } else {
          localStorage.removeItem("cw_remembered_email")
      }

      try {
          purgeHostShadowSessionCookies()

          const activeShieldToken = await ensureFreshBotShieldToken({
              currentToken: botShieldToken,
              action: "login",
              honeypot: botHoneypot,
          })
          if (activeShieldToken) {
              setBotShieldToken(activeShieldToken)
          }

          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 10000)

          const res = await fetch("/api/auth/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              cache: "no-store",
              body: JSON.stringify({
                  email: data.email,
                  password: data.password,
                  rememberMe: Boolean(data.rememberMe),
                  botShieldToken: activeShieldToken,
                  honeypot: botHoneypot,
              }),
              signal: controller.signal,
          })
          clearTimeout(timer)

          const result = await res.json().catch(() => ({}))

          if (result?.requiresVerification && result?.challengeToken) {
              setChallengeToken(result.challengeToken)
              setChallengeEmail(result.email || data.email)
              setAttemptMeta({
                  timeUtc: result.attemptTimeUtc,
                  ipAddress: result.ipAddress,
              })
              setOtpCode("")
              setResendCooldown(25)
              setChallengeStep(true)
              setInfoMsg("A 7-digit verification code has been sent to your registered email.")
              return
          }

          if (!res.ok || result?.error) {
              setAuthError(result?.error || "Invalid email or password.")
              setBotShieldToken("")
              setShieldRefresh((n) => n + 1)
              return
          }

          if (result?.success) {
              const target = sanitizeClientRedirect(redirectTarget || result.redirectTo, '/')
              window.location.assign(target)
              return
          }

          setAuthError("Authentication response was incomplete. Please try signing in again.")
      } catch (err: any) {
          if (err?.name === "AbortError") {
              setAuthError("Authentication timed out. Please check your connection and try again.")
          } else {
              setAuthError(err?.message || "An unexpected error occurred while signing in.")
          }
      } finally {
          setLoading(false)
      }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
      e.preventDefault()
      const clean = otpCode.replace(/\D/g, "").slice(0, 7)
      if (clean.length !== 7) {
          setAuthError("Please enter the 7-digit verification code sent to your email.")
          return
      }
      setLoading(true)
      setAuthError(null)
      setInfoMsg(null)

      try {
          purgeHostShadowSessionCookies()

          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 10000)

          const res = await fetch("/api/auth/verify-otp", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              cache: "no-store",
              body: JSON.stringify({ action: "verify", challengeToken, otpCode: clean }),
              signal: controller.signal,
          })
          clearTimeout(timer)

          const result = await res.json().catch(() => ({}))

          if (!res.ok || result?.error) {
              setAuthError(result?.error || "Invalid verification code.")
              return
          }

          if (result?.success) {
              const target = sanitizeClientRedirect(redirectTarget || result.redirectTo, "/")
              window.location.assign(target)
              return
          }
          setAuthError("Verification failed. Please check your 7-digit code.")
      } catch (err: any) {
          setAuthError(err?.message || "Failed to verify security code.")
      } finally {
          setLoading(false)
      }
  }

  const handleResendOtp = async () => {
      if (resendCooldown > 0 || loading) return
      setLoading(true)
      setAuthError(null)
      setInfoMsg(null)

      try {
          const res = await fetch("/api/auth/verify-otp", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              cache: "no-store",
              body: JSON.stringify({ action: "resend", challengeToken }),
          })
          const result = await res.json().catch(() => ({}))

          if (!res.ok || result?.error) {
              setAuthError(result?.error || "Unable to resend verification code.")
          } else if (result?.challengeToken) {
              setChallengeToken(result.challengeToken)
              setOtpCode("")
              setResendCooldown(25)
              setInfoMsg("A fresh 7-digit verification code has been sent to your email.")
          }
      } catch (err: any) {
          setAuthError(err?.message || "Unable to resend verification code.")
      } finally {
          setLoading(false)
      }
  }

  if (challengeStep) {
      return (
          <div className={cn("w-full", className)} {...props}>
              <form
                  onSubmit={handleVerifyOtp}
                  className="p-6 space-y-5 bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 border-t-4 border-t-orange-500 rounded-2xl shadow-xl"
              >
                  <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-extrabold text-lg">
                          <ShieldCheck className="text-orange-500 shrink-0" size={20} />
                          <span>A login attempt requires verification</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          A new login attempt was made to the account for{" "}
                          <strong className="text-orange-600 dark:text-orange-400 font-bold">
                              {challengeEmail}
                          </strong>
                          . Enter this 7-digit code on the challenge page to continue:
                      </p>
                  </div>

                  {authError && (
                      <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-xl text-xs text-red-600 dark:text-red-400 font-medium">
                          {authError}
                      </div>
                  )}
                  {infoMsg && !authError && (
                      <div className="p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                          {infoMsg}
                      </div>
                  )}

                  <div className="space-y-2">
                      <label
                          htmlFor="cwOtpCode"
                          className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                      >
                          <span className="flex items-center gap-1.5">
                              <KeyRound size={14} className="text-orange-500" />
                              7-Digit Security Code
                          </span>
                          <span className="flex items-center gap-2">
                              <button
                                  type="button"
                                  onClick={async () => {
                                      try {
                                          const clip = await navigator.clipboard.readText()
                                          const digits = (clip || "").replace(/\D/g, "").slice(0, 7)
                                          if (digits) setOtpCode(digits)
                                      } catch {}
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/25 text-[10px] font-extrabold tracking-normal normal-case transition-colors cursor-pointer"
                              >
                                  Paste code
                              </button>
                              <span className="text-[10px] text-slate-400">Valid 10 min</span>
                          </span>
                      </label>
                      <input
                          ref={otpInputRef}
                          id="cwOtpCode"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={14}
                          placeholder="8789707"
                          value={otpCode}
                          onPaste={(e) => {
                              const pasted = e.clipboardData?.getData("text") || ""
                              const digits = pasted.replace(/\D/g, "").slice(0, 7)
                              if (digits) {
                                  e.preventDefault()
                                  setOtpCode(digits)
                              }
                          }}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 7))}
                          className="w-full h-14 text-center font-mono text-2xl font-extrabold tracking-[0.28em] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-500/10"
                      />
                  </div>

                  {(attemptMeta.timeUtc || attemptMeta.ipAddress) && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                          <div className="font-bold text-slate-800 dark:text-slate-200">Login attempt details</div>
                          {attemptMeta.timeUtc && <div>• Time: {attemptMeta.timeUtc}</div>}
                          {attemptMeta.ipAddress && <div>• IP address: {attemptMeta.ipAddress}</div>}
                      </div>
                  )}

                  <button
                      type="submit"
                      disabled={loading || otpCode.replace(/\D/g, "").length !== 7}
                      className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-sm py-3 px-4 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                      {loading ? (
                          <>
                              <Loader2 size={16} className="animate-spin" />
                              Verifying Code...
                          </>
                      ) : (
                          "Verify & Continue"
                      )}
                  </button>

                  <div className="flex items-center justify-between pt-2 text-xs">
                      <button
                          type="button"
                          onClick={() => {
                              setChallengeStep(false)
                              setChallengeToken("")
                              setOtpCode("")
                              setAuthError(null)
                              setInfoMsg(null)
                          }}
                          className="text-slate-500 hover:text-slate-900 dark:hover:text-white font-semibold transition-colors"
                      >
                          ← Back to sign in
                      </button>
                      <button
                          type="button"
                          onClick={handleResendOtp}
                          disabled={resendCooldown > 0 || loading}
                          className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:text-blue-500 disabled:text-slate-400 font-semibold transition-colors"
                      >
                          <RefreshCw size={13} />
                          {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
                      </button>
                  </div>
              </form>
          </div>
      )
  }

  return (
    <div
      className={cn(
        "w-full rounded-3xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-200/60 dark:shadow-none p-6 sm:p-8",
        className
      )}
      {...props}
    >
      <div className="mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200/60 dark:border-blue-800/60 text-[11px] font-bold tracking-wider text-blue-600 dark:text-blue-400 uppercase mb-3">
              <ShieldCheck size={13} className="text-emerald-500" />
              Customer Portal Access
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">Welcome Back</h2>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1.5 leading-relaxed">
              Sign in to access your instant quotes, guaranteed e-tickets, and live GPS trip tracking.
          </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-4">
        {authError && (
            <div className="p-3.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-xl flex items-center gap-3 text-sm text-red-600 dark:text-red-400 font-medium animate-in fade-in slide-in-from-top-2">
                <ShieldCheck size={16} className="text-red-500 dark:text-red-400 shrink-0" />
                <span>{authError}</span>
            </div>
        )}

        <div className="space-y-1.5">
            <label htmlFor="email" className="text-sm font-medium text-slate-700 dark:text-slate-300 ml-1">Email Address</label>
            <div className="relative flex items-center">
                <Mail size={18} className="absolute left-3.5 text-slate-400 dark:text-slate-500 pointer-events-none" />
                <input
                    id="email"
                    type="email"
                    placeholder="name@example.com"
                    {...register("email")}
                    className={`w-full bg-white dark:bg-slate-900/50 border text-slate-900 dark:text-slate-200 text-sm rounded-xl py-3 pl-10 pr-4 outline-none transition-all focus:ring-4 placeholder:text-slate-400 dark:placeholder:text-slate-600 shadow-sm dark:shadow-none ${
                        errors.email ? "border-red-500/50 focus:border-red-500 focus:ring-red-500/10" : "border-slate-200 dark:border-slate-800 focus:border-blue-500 focus:ring-blue-500/10 dark:focus:border-blue-500/50"
                    }`}
                    autoComplete="email"
                />
            </div>
            {errors.email && (
                <p className="text-red-500 dark:text-red-400 text-xs ml-1 font-medium">{errors.email.message}</p>
            )}
        </div>

        <div className="space-y-1.5">
            <div className="flex items-center justify-between ml-1">
                <label htmlFor="password" className="text-sm font-medium text-slate-700 dark:text-slate-300">Password</label>
                <Link href={`/reset-password${authQuerySuffix}`} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-500 dark:hover:text-blue-300 transition-colors">
                    Forgot password?
                </Link>
            </div>
            <div className="relative flex items-center">
                <Lock size={18} className="absolute left-3.5 text-slate-400 dark:text-slate-500 pointer-events-none" />
                <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••••••"
                    {...register("password")}
                    className={`w-full bg-white dark:bg-slate-900/50 border text-slate-900 dark:text-slate-200 text-sm rounded-xl py-3 pl-10 pr-10 outline-none transition-all focus:ring-4 placeholder:text-slate-400 dark:placeholder:text-slate-600 shadow-sm dark:shadow-none ${
                        errors.password ? "border-red-500/50 focus:border-red-500 focus:ring-red-500/10" : "border-slate-200 dark:border-slate-800 focus:border-blue-500 focus:ring-blue-500/10 dark:focus:border-blue-500/50"
                    }`}
                    autoComplete="current-password"
                />
                <button
                    type="button"
                    className="absolute right-3.5 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
                    onClick={() => setShowPassword(v => !v)}
                    tabIndex={-1}
                >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
            </div>
            {errors.password && (
                <p className="text-red-500 dark:text-red-400 text-xs ml-1 font-medium">{errors.password.message}</p>
            )}
        </div>

        {liveAuthPolicy.requiresEveryLogin ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <span className="inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    {liveAuthPolicy.checkboxLabel}
                </span>
                {liveAuthPolicy.passkeyEnabled && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <Fingerprint className="w-3.5 h-3.5" />
                        Passkey
                    </span>
                )}
            </div>
        ) : (
            <div className="flex items-center justify-between gap-2 pt-1 pb-1 ml-1">
                <div className="flex items-center space-x-2">
                    <input
                        type="checkbox"
                        id="rememberMe"
                        {...register("rememberMe")}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-blue-600 focus:ring-blue-500/50"
                    />
                    <label
                        htmlFor="rememberMe"
                        className="text-sm font-medium text-slate-600 dark:text-slate-400 select-none cursor-pointer"
                    >
                        {liveAuthPolicy.checkboxLabel}
                    </label>
                </div>
                {liveAuthPolicy.passkeyEnabled && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <Fingerprint className="w-3.5 h-3.5" />
                        Passkey
                    </span>
                )}
            </div>
        )}

        <BotShieldBadge
            action="login"
            refreshTrigger={shieldRefresh}
            onTokenChange={(tok, hp) => {
                setBotShieldToken(tok)
                setBotHoneypot(hp)
            }}
        />

        <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-medium text-sm py-3 px-4 rounded-xl shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30 transition-all flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed group"
        >
            {loading ? (
                <>
                    <Loader2 size={18} className="animate-spin" />
                    Authenticating...
                </>
            ) : (
                <>
                    Sign In
                    <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
                </>
            )}
        </button>
      </form>

      <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-center text-sm text-slate-500 dark:text-slate-400">
          Don&apos;t have an account?{" "}
          <Link href={`/register${authQuerySuffix}`} className="font-bold text-blue-600 dark:text-blue-400 hover:text-blue-500 hover:underline underline-offset-4 transition-colors">
              Create an account
          </Link>
      </div>
    </div>
  )
}
