"use client"

import * as React from "react"
import { useRouter, usePathname } from "next/navigation"
import Link from "next/link"
import {
  Bell,
  User,
  Users,
  ChevronDown,
  Building2,
  FileText,
  CalendarCheck,
  CreditCard,
  Headphones,
  PlusCircle,
  LogOut,
  Coins,
  Check,
  Sparkles,
  PlayCircle,
} from "lucide-react"
import { openClientOnboardingGuide } from "@/components/onboarding/client-onboarding-guide"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuGroup,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  resolveEffectivePortalAccess,
  type PortalPermissionId,
} from "@/lib/corporate-rbac"
import { ClientNotificationsBell } from "@/components/layout/client-notifications-bell"
import {
  SUPPORTED_CURRENCY_LIST,
  clearCachedAccountPreferredCurrency,
  getCachedAccountPreferredCurrency,
  getCurrencyMeta,
  normalizePreferredCurrencyCode,
  setCachedAccountPreferredCurrency,
} from "@/lib/currency-preferences"

function decodeJwtPayloadBrowser(token: string): any | null {
  try {
    if (!token || token.includes("OY2hIsG9vbIZRg1bLu3fAYy")) return null
    const parts = token.split(".")
    if (parts.length !== 3) return null
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = b64 + "===".slice((b64.length + 3) % 4)
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const parsed = JSON.parse(new TextDecoder().decode(bytes))
    if (!parsed?.sub || !parsed?.email || parsed?.role === "anon" || parsed?.token_use === "refresh") return null
    if (typeof parsed.exp === "number" && parsed.exp * 1000 < Date.now()) return null
    const providers: string[] = Array.isArray(parsed?.app_metadata?.providers)
      ? parsed.app_metadata.providers
      : []
    if (!providers.includes("transhola_client") && parsed.iss !== "transhola-sso") return null
    return parsed
  } catch {
    return null
  }
}

function readInitialBrowserSession(): { user: any; profile: any } | null {
  if (typeof document === "undefined") return null
  try {
    const rawCookies = document.cookie.split(";")
    let claims: any = null
    // Inspect ALL cw_client_session entries (reverse order prefers .transhola.com over any stale host-only shadow cookie)
    for (let i = rawCookies.length - 1; i >= 0; i--) {
      const trimmed = rawCookies[i].trim()
      if (trimmed.startsWith("cw_client_session=")) {
        const val = decodeURIComponent(trimmed.slice("cw_client_session=".length))
        const decoded = decodeJwtPayloadBrowser(val)
        if (decoded) {
          claims = decoded
          break
        }
      }
    }

    if (!claims) return null

    const meta = claims.user_metadata || {}
    const user = {
      id: claims.sub,
      email: claims.email,
      user_metadata: meta,
    }
    const profile = {
      id: claims.sub,
      email: claims.email,
      full_name:
        meta.full_name ||
        [meta.first_name, meta.last_name].filter(Boolean).join(" ").trim() ||
        claims.email.split("@")[0],
      first_name: meta.first_name || "",
      last_name: meta.last_name || "",
      role: meta.role || "client",
      permissions: Array.isArray(meta.permissions) ? meta.permissions : [],
      preferences: {
        clientType: meta.client_type || (meta.company_name ? "Corporate" : "Individual"),
        companyName: meta.company_name || null,
        organizationId: meta.organization_id || claims.sub,
        corporateRole: meta.corporate_role || undefined,
        preferredCurrency: normalizePreferredCurrencyCode(
          meta.preferred_currency || meta.preferredCurrency || "AED",
          "AED"
        ),
      },
    }
    return { user, profile }
  } catch {
    return null
  }
}

const PORTAL_NAV_LINKS: {
  href: string
  label: string
  icon: any
  permission: PortalPermissionId
}[] = [
  { href: "/", label: "Book Service", icon: PlusCircle, permission: "portal.book_service" },
  { href: "/reservations/quotations", label: "Quotations", icon: FileText, permission: "portal.quotations.view" },
  { href: "/reservations/my-bookings", label: "My Bookings", icon: CalendarCheck, permission: "portal.bookings.manage" },
  { href: "/account/billing", label: "Billing", icon: CreditCard, permission: "portal.billing.view" },
  { href: "/concierge/support", label: "Support", icon: Headphones, permission: "portal.support.access" },
]

export function ClientHeader() {
  const router = useRouter()
  const pathname = usePathname()

  const [user, setUser] = React.useState<any>(() => readInitialBrowserSession()?.user ?? null)
  const [profile, setProfile] = React.useState<any>(() => readInitialBrowserSession()?.profile ?? null)
  const [authChecked, setAuthChecked] = React.useState<boolean>(() => Boolean(readInitialBrowserSession()?.user))
  const [preferredCurrency, setPreferredCurrency] = React.useState<string>(() => {
    const initialProfCurr = readInitialBrowserSession()?.profile?.preferences?.preferredCurrency
    return normalizePreferredCurrencyCode(
      initialProfCurr || getCachedAccountPreferredCurrency() || "AED",
      "AED"
    )
  })

  const refreshSession = React.useCallback(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2800)

    fetch("/api/auth/me", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated && data?.user) {
          setUser(data.user)
          if (data.profile) setProfile(data.profile)
          const acctCurrency = normalizePreferredCurrencyCode(
            data.preferredCurrency ||
              data.profile?.preferences?.preferredCurrency ||
              data.user?.user_metadata?.preferred_currency ||
              "AED",
            "AED"
          )
          setPreferredCurrency(acctCurrency)
          setCachedAccountPreferredCurrency(acctCurrency)
        } else if (data && data.authenticated === false) {
          setUser(null)
          setProfile(null)
        }
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer)
        setAuthChecked(true)
      })

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [])

  React.useEffect(() => {
    const initial = readInitialBrowserSession()
    if (initial?.user) {
      setUser(initial.user)
      setProfile((prev: any) => prev || initial.profile)
      setAuthChecked(true)
      const initCurr = initial.profile?.preferences?.preferredCurrency
      if (initCurr) {
        setPreferredCurrency(initCurr)
        setCachedAccountPreferredCurrency(initCurr, { silent: true })
      }
    }
    const cleanup = refreshSession()
    const onProfileUpdated = () => refreshSession()
    const onCurrencyChanged = (ev: Event) => {
      const next = (ev as CustomEvent)?.detail?.currency
      if (next) {
        setPreferredCurrency(normalizePreferredCurrencyCode(next, "AED"))
      }
    }
    window.addEventListener("th:profile-updated", onProfileUpdated)
    window.addEventListener("transhola:currency-changed", onCurrencyChanged)
    return () => {
      cleanup()
      window.removeEventListener("th:profile-updated", onProfileUpdated)
      window.removeEventListener("transhola:currency-changed", onCurrencyChanged)
    }
  }, [pathname, refreshSession])

  const handleQuickCurrencyUpdate = React.useCallback(async (nextCode: string) => {
    const normalized = normalizePreferredCurrencyCode(nextCode, "AED")
    setPreferredCurrency(normalized)
    setCachedAccountPreferredCurrency(normalized)
    setProfile((prev: any) =>
      prev
        ? {
            ...prev,
            preferences: { ...(prev.preferences || {}), preferredCurrency: normalized },
          }
        : prev
    )
    try {
      await fetch("/api/auth/me", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "update_preferred_currency",
          preferredCurrency: normalized,
        }),
      })
      window.dispatchEvent(new Event("th:profile-updated"))
    } catch {}
  }, [])

  const effectiveAccess = React.useMemo(
    () => resolveEffectivePortalAccess(profile, user),
    [profile, user]
  )

  const visibleNavLinks = React.useMemo(() => {
    if (!effectiveAccess.isCorporate || effectiveAccess.isOwner) {
      return PORTAL_NAV_LINKS
    }
    return PORTAL_NAV_LINKS.filter((l) => effectiveAccess.permissions.includes(l.permission))
  }, [effectiveAccess])

  const companyName = (
    profile?.preferences?.companyName ||
    user?.user_metadata?.company_name ||
    ""
  ).trim()

  const displayName = React.useMemo(() => {
    const full = profile?.full_name || user?.user_metadata?.full_name
    const firstLast = [
      profile?.preferences?.firstName || profile?.first_name || user?.user_metadata?.first_name,
      profile?.preferences?.lastName || profile?.last_name || user?.user_metadata?.last_name,
    ]
      .filter(Boolean)
      .join(" ")
      .trim()
    const emailFallback = (profile?.email || user?.email || "").split("@")[0]
    if (effectiveAccess.isCorporate && effectiveAccess.isOwner && companyName) {
      return companyName
    }
    return (firstLast || full || companyName || emailFallback || "Client Account").trim()
  }, [profile, user, effectiveAccess, companyName])

  const displayEmail = profile?.email || user?.email || ""
  const badgeSubtitle = React.useMemo(() => {
    if (!effectiveAccess.isCorporate) return "Individual"
    if (effectiveAccess.isOwner) return "Corporate • Owner"
    return effectiveAccess.roleLabel
  }, [effectiveAccess])

  const avatarInitials = React.useMemo(() => {
    const parts = displayName.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    }
    if (parts.length === 1 && parts[0].length >= 2) {
      return parts[0].slice(0, 2).toUpperCase()
    }
    return (displayEmail[0] || "C").toUpperCase()
  }, [displayName, displayEmail])

  const handleSignOut = async () => {
    try {
      localStorage.removeItem("transhola_auth_user")
      clearCachedAccountPreferredCurrency()
    } catch {}
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
      })
    } catch {}
    window.location.replace("/login")
  }

  return (
    <header className="sticky top-0 z-[1000] w-full border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="flex w-full h-16 items-center justify-between px-4 md:px-8">
        <div className="flex items-center gap-4 lg:gap-7">
          <Link href="/" className="flex items-center shrink-0">
            <div className="w-[42px] h-[42px] flex items-center justify-center shrink-0 -mr-1 -translate-y-0.5">
              <img
                src="/images/brand/transhola-t-tight-white.svg?v=master-dna-v1"
                alt=""
                width={42}
                height={42}
                className="w-full h-full object-contain hidden dark:block"
              />
              <img
                src="/images/brand/transhola-t-tight-black.svg?v=master-dna-v1"
                alt=""
                width={42}
                height={42}
                className="w-full h-full object-contain block dark:hidden"
              />
            </div>
            <div className="flex flex-col leading-none hidden sm:flex">
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight text-foreground">
                  ransHola
                </span>
                <span className="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  Client Portal
                </span>
              </div>
              <span className="text-[8px] font-bold text-muted-foreground leading-tight uppercase tracking-[0.14em] mt-1 -ml-2">
                ONE CLICK TO YOUR JOURNEY
              </span>
            </div>
          </Link>

          {user && visibleNavLinks.length > 0 && (
            <nav className="hidden md:flex items-center gap-1.5 text-sm font-semibold ml-2 bg-slate-100/80 dark:bg-slate-900/80 p-1 rounded-xl border border-slate-200/70 dark:border-slate-800">
              {visibleNavLinks.map((link) => {
                const Icon = link.icon
                const isActive =
                  link.href === "/"
                    ? pathname === "/"
                    : link.href === "/reservations/my-bookings"
                      ? pathname?.startsWith("/reservations/my-bookings") ||
                        pathname?.startsWith("/reservations/trips") ||
                        pathname?.startsWith("/bookings") ||
                        pathname?.startsWith("/trips")
                      : pathname?.startsWith(link.href)
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs lg:text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200/60 dark:border-slate-700"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{link.label}</span>
                  </Link>
                )
              })}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger
                  title="Account Preferred Currency"
                  data-tour-field="currency-switcher"
                  className="inline-flex h-9 px-2.5 items-center gap-1.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-none transition-colors cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{getCurrencyMeta(preferredCurrency).code}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 max-h-80 overflow-y-auto rounded-xl shadow-xl border-muted p-1.5">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Account Currency
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {SUPPORTED_CURRENCY_LIST.map((curr) => {
                      const active = curr.code === preferredCurrency
                      return (
                        <DropdownMenuItem
                          key={curr.code}
                          onClick={() => handleQuickCurrencyUpdate(curr.code)}
                          className={`flex items-center justify-between gap-2 cursor-pointer py-1.5 px-2.5 rounded-lg text-xs font-semibold ${
                            active ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : ""
                          }`}
                        >
                          <span>{curr.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <button
                type="button"
                onClick={() => openClientOnboardingGuide({ tab: "walkthrough" })}
                title="Interactive Module Guide & Action Replay"
                data-tour="client-guide-trigger"
                className="inline-flex h-9 px-2.5 items-center gap-1.5 bg-blue-50/90 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 border border-blue-200/80 dark:border-blue-800/70 rounded-xl text-xs font-extrabold text-blue-700 dark:text-blue-300 outline-none transition-colors cursor-pointer"
              >
                <PlayCircle className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="hidden sm:inline">Guide</span>
              </button>

              <ClientNotificationsBell />

              <div className="h-6 w-px bg-border mx-0.5 hidden sm:block"></div>

              <DropdownMenu>
                <DropdownMenuTrigger className="flex h-10 px-2.5 py-1.5 items-center gap-2.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl outline-none transition-colors cursor-pointer">
                  <Avatar className="h-8 w-8 border border-blue-500/20">
                    <AvatarFallback className="bg-blue-600 text-white text-xs font-bold">
                      {avatarInitials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="flex flex-col items-start hidden sm:flex text-left max-w-[195px]">
                    <span className="text-xs font-bold leading-none text-slate-900 dark:text-slate-100 truncate w-full">
                      {displayName}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider mt-1 truncate max-w-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                      {badgeSubtitle}
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground ml-0.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 rounded-xl shadow-xl border-muted p-1.5">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="font-normal px-2.5 py-2">
                      <div className="flex flex-col space-y-1">
                        <span className="text-sm font-bold leading-none text-foreground truncate">
                          {displayName}
                        </span>
                        {effectiveAccess.isCorporate && companyName && companyName !== displayName && (
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 truncate">
                            {companyName}
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground leading-none mt-0.5 truncate">
                          {displayEmail}
                        </span>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {effectiveAccess.permissions.includes("portal.book_service") && (
                      <DropdownMenuItem className="gap-2.5 cursor-pointer py-2 rounded-lg" onClick={() => router.push("/")}>
                        <PlusCircle className="w-4 h-4 text-blue-600" /> Book Service
                      </DropdownMenuItem>
                    )}
                    {effectiveAccess.permissions.includes("portal.quotations.view") && (
                      <DropdownMenuItem className="gap-2.5 cursor-pointer py-2 rounded-lg" onClick={() => router.push("/reservations/quotations")}>
                        <FileText className="w-4 h-4 text-muted-foreground" /> Quotations
                      </DropdownMenuItem>
                    )}
                    {effectiveAccess.permissions.includes("portal.bookings.manage") && (
                      <DropdownMenuItem className="gap-2.5 cursor-pointer py-2 rounded-lg" onClick={() => router.push("/reservations/my-bookings")}>
                        <CalendarCheck className="w-4 h-4 text-muted-foreground" /> My Bookings
                      </DropdownMenuItem>
                    )}
                    {effectiveAccess.permissions.includes("portal.billing.view") && (
                      <DropdownMenuItem className="gap-2.5 cursor-pointer py-2 rounded-lg" onClick={() => router.push("/account/billing")}>
                        <CreditCard className="w-4 h-4 text-muted-foreground" /> Billing & Invoices
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="gap-2.5 cursor-pointer py-2 rounded-lg" onClick={() => router.push("/account/notifications")}>
                      <Bell className="w-4 h-4 text-blue-600" /> Notification Center
                    </DropdownMenuItem>
                    <DropdownMenuItem className="gap-2.5 cursor-pointer py-2 rounded-lg" onClick={() => router.push("/account/profile")}>
                      {effectiveAccess.isCorporate ? (
                        <Building2 className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <User className="w-4 h-4 text-muted-foreground" />
                      )}
                      {effectiveAccess.isCorporate ? "Corporate & Personal Profile" : "My Profile & Settings"}
                    </DropdownMenuItem>
                    {effectiveAccess.isCorporate && (
                      <DropdownMenuItem
                        className="gap-2.5 cursor-pointer py-2 rounded-lg"
                        onClick={() => router.push("/account/profile?tab=team")}
                      >
                        <Users className="w-4 h-4 text-indigo-600" />
                        {effectiveAccess.canManageTeam ? "Team & Access Control" : "Team & My Permissions"}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className="gap-2.5 cursor-pointer py-2 rounded-lg text-blue-700 dark:text-blue-300 font-semibold"
                      onClick={() => openClientOnboardingGuide({ tab: "library" })}
                    >
                      <Sparkles className="w-4 h-4 text-blue-600" /> Interactive Guide & Replay
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="gap-2.5 cursor-pointer py-2 rounded-lg text-rose-600 focus:bg-rose-50 focus:text-rose-600"
                    onClick={handleSignOut}
                  >
                    <LogOut className="w-4 h-4" /> Log out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : authChecked ? (
            <Link href="/login">
              <Button variant="default" className="font-bold rounded-xl bg-brand-blue hover:bg-blue-700">
                Login
              </Button>
            </Link>
          ) : (
            <div className="h-9 w-28 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          )}
        </div>
      </div>

      {/* Mobile Authenticated Navigation Bar */}
      {user && visibleNavLinks.length > 0 && (
        <div className="flex md:hidden items-center gap-1 overflow-x-auto px-3 py-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/90 dark:bg-slate-900/80 no-scrollbar">
          {visibleNavLinks.map((link) => {
            const Icon = link.icon
            const isActive =
              link.href === "/"
                ? pathname === "/"
                : link.href === "/reservations/my-bookings"
                  ? pathname?.startsWith("/reservations/my-bookings") ||
                    pathname?.startsWith("/reservations/trips") ||
                    pathname?.startsWith("/bookings") ||
                    pathname?.startsWith("/trips")
                  : pathname?.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  isActive
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{link.label}</span>
              </Link>
            )
          })}
        </div>
      )}
    </header>
  )
}
