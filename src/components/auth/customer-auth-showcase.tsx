'use client'

import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  Zap,
  TicketCheck,
  MapPin,
  Route,
  Flag,
  Star,
  ShieldCheck,
  Headphones,
  CheckCircle2,
} from 'lucide-react'

export type CustomerAuthViewMode = 'login' | 'register' | 'reset'

interface FleetShowcaseSlide {
  id: string
  badge: string
  title: string
  shortLabel: string
  capacity: string
  image: string
  routeLabel: string
  metricPill: string
  perks: [string, string]
}

const FLEET_SLIDES: FleetShowcaseSlide[] = [
  {
    id: 'charter-bus',
    badge: 'GROUP CHARTER • BUSHOLA',
    title: 'Panoramic Touring Coach',
    shortLabel: 'Charter Bus',
    capacity: 'Up to 56 Pax',
    image: '/images/fleet/irizar-i6-3d.png',
    routeLabel: 'Grand Hotel → Convention Center → Marina',
    metricPill: '28 km • 3 Stops',
    perks: ['Guaranteed E-Ticket', 'Smart Boarding Wait'],
  },
  {
    id: 'vip-sprinter',
    badge: 'EXECUTIVE GROUP • SHUTTLE',
    title: 'VIP Executive Sprinter',
    shortLabel: 'VIP Sprinter',
    capacity: 'Up to 19 Pax',
    image: '/images/fleet/vip-sprinter.png',
    routeLabel: 'Airport VIP Terminal → Downtown HQ',
    metricPill: '19 km • Direct',
    perks: ['Licensed Chauffeur', 'Live GPS Tracking'],
  },
  {
    id: 'chauffeur-suv',
    badge: 'PRIVATE CHAUFFEUR • CARSHOLA',
    title: 'Full-Size Chauffeur SUV',
    shortLabel: 'Black SUV',
    capacity: 'Up to 6 Pax',
    image: '/images/fleet/vip-suv.png',
    routeLabel: 'Executive Residence → Financial District',
    metricPill: '14 km • 18 min',
    perks: ['Flight & Meet-Greet', '0% Broker Markup'],
  },
  {
    id: 'luxury-sedan',
    badge: 'FIRST CLASS • RIDESHOLA',
    title: 'Executive Black Sedan',
    shortLabel: 'Black Car',
    capacity: 'Up to 3 Pax',
    image: '/images/fleet/luxury-sedan.png',
    routeLabel: 'Business Bay → Marina Waterfront',
    metricPill: '11 km • 14 min',
    perks: ['Upfront Fixed Rate', '24/7 Trip Concierge'],
  },
]

const JOURNEY_STEPS = [
  { id: 'request', label: 'Request', sub: '< 30s Price', icon: Zap },
  { id: 'book', label: 'Booking', sub: 'E-Ticket Pass', icon: TicketCheck },
  { id: 'pickup', label: 'Pickup', sub: 'Curbside GPS', icon: MapPin },
  { id: 'stops', label: 'Stops', sub: 'Smart Wait', icon: Route },
  { id: 'dropoff', label: 'Drop-Off', sub: 'On-Time SLA', icon: Flag },
  { id: 'complete', label: '5.0 ★', sub: 'Rated Service', icon: Star },
]

function resolveBrandMeta(brandParam?: string | null): {
  label: string
  href: string
  defaultSlideIdx: number
} {
  const b = String(brandParam || '').trim().toLowerCase()
  if (b === 'bushola') {
    return { label: 'BusHola', href: 'https://bushola.com', defaultSlideIdx: 0 }
  }
  if (b === 'carshola') {
    return { label: 'CarsHola', href: 'https://carshola.com', defaultSlideIdx: 2 }
  }
  if (b === 'rideshola' || b === 'ridehola') {
    return { label: 'RidesHola', href: 'https://rideshola.com', defaultSlideIdx: 3 }
  }
  if (b === 'tourshola' || b === 'tourhola') {
    return { label: 'ToursHola', href: 'https://tourshola.com', defaultSlideIdx: 0 }
  }
  if (b === 'truckshola' || b === 'truckhola') {
    return { label: 'TrucksHola', href: 'https://truckshola.com', defaultSlideIdx: 1 }
  }
  return { label: 'TransHola', href: 'https://transhola.com', defaultSlideIdx: 0 }
}

function CustomerAuthShowcaseInner({
  mode,
  children,
}: {
  mode: CustomerAuthViewMode
  children: React.ReactNode
}) {
  const searchParams = useSearchParams()
  const brandParam = searchParams.get('brand')
  const redirectParam = searchParams.get('redirect')
  const brandMeta = React.useMemo(() => resolveBrandMeta(brandParam), [brandParam])

  const [activeSlideIdx, setActiveSlideIdx] = React.useState<number>(brandMeta.defaultSlideIdx)
  const [activeStepIdx, setActiveStepIdx] = React.useState<number>(2)
  const [isPaused, setIsPaused] = React.useState<boolean>(false)

  React.useEffect(() => {
    setActiveSlideIdx(brandMeta.defaultSlideIdx)
  }, [brandMeta.defaultSlideIdx])

  React.useEffect(() => {
    if (isPaused) return
    const slideTimer = setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % FLEET_SLIDES.length)
    }, 4600)
    return () => clearInterval(slideTimer)
  }, [isPaused])

  React.useEffect(() => {
    const stepTimer = setInterval(() => {
      setActiveStepIdx((prev) => (prev + 1) % JOURNEY_STEPS.length)
    }, 2200)
    return () => clearInterval(stepTimer)
  }, [])

  const activeSlide = FLEET_SLIDES[activeSlideIdx] || FLEET_SLIDES[0]

  const querySuffix = React.useMemo(() => {
    const qs = new URLSearchParams()
    if (brandParam) qs.set('brand', brandParam)
    if (redirectParam) qs.set('redirect', redirectParam)
    const str = qs.toString()
    return str ? `?${str}` : ''
  }, [brandParam, redirectParam])

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:max-h-[100dvh] w-full bg-slate-50 dark:bg-[#020817] flex flex-col lg:flex-row items-stretch relative overflow-x-hidden lg:overflow-hidden font-sans">
      {/* ── LEFT PANEL: VISUAL-FIRST 3D FLEET & LIVE-ROUTE JOURNEY INFOGRAPHIC ── */}
      <div className="hidden lg:block lg:w-[54%] xl:w-[56%] lg:h-full lg:overflow-y-auto overscroll-contain relative bg-gradient-to-br from-[#030917] via-[#061229] to-[#081a38] text-white border-r border-slate-800/70 select-none">
        {/* Ambient Studio Lighting */}
        <div
          className="absolute -top-28 -left-24 w-[440px] h-[440px] rounded-full pointer-events-none opacity-35 blur-[110px]"
          style={{ background: 'radial-gradient(circle, #2563eb 0%, transparent 70%)' }}
        />
        <div
          className="absolute -bottom-32 right-[-60px] w-[460px] h-[460px] rounded-full pointer-events-none opacity-25 blur-[120px]"
          style={{ background: 'radial-gradient(circle, #10b981 0%, transparent 70%)' }}
        />

        <div className="min-h-full flex flex-col justify-between p-6 xl:p-9 relative z-10">
          {/* 1. Top Official Brand Header */}
          <div className="relative z-10 flex items-center justify-between gap-3">
          <a href={brandMeta.href} className="flex items-center group">
            <div className="w-[44px] h-[44px] flex items-center justify-center shrink-0 -mr-1.5 -translate-y-0.5">
              <img
                src="/images/brand/transhola-t-tight-white.svg?v=master-dna-v1"
                alt="TransHola"
                width={44}
                height={44}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex flex-col leading-none">
              <div className="flex items-center gap-2">
                <span className="text-2xl font-black tracking-tight text-white">ransHola</span>
                <span className="text-[10px] uppercase font-extrabold tracking-wider px-2 py-0.5 rounded-full bg-blue-500/15 text-sky-300 border border-sky-400/25">
                  Customer Portal
                </span>
              </div>
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.16em] mt-1 -ml-1.5">
                ONE STOP FOR EVERY JOURNEY
              </span>
            </div>
          </a>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[11px] font-bold text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Instant Pricing &amp; Guaranteed Booking</span>
          </div>
        </div>

        {/* 2. Centerpiece Infographic Stage (Compact Headline + Large Interactive Visual Canvas) */}
        <div className="relative z-10 my-auto py-4 space-y-4">
          <div className="max-w-xl">
            <h1 className="text-3xl xl:text-[38px] font-black tracking-tight leading-[1.12] text-white">
              {mode === 'register' ? (
                <>
                  One Account for{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-300">
                    Every Ground Trip.
                  </span>
                </>
              ) : (
                <>
                  Every Ground Journey.{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-300">
                    Live in One Place.
                  </span>
                </>
              )}
            </h1>
            <p className="text-sm text-slate-300/85 mt-2 leading-relaxed">
              Get upfront pricing in under 30 seconds, lock guaranteed e-tickets with zero broker
              calls, and track every ride live from curbside pickup to 5-star arrival.
            </p>
          </div>

          {/* ── INTERACTIVE LIVE ROUTE & 3D VEHICLE SHOWCASE STAGE ── */}
          <div
            className="relative rounded-3xl border border-white/12 bg-[#061022]/90 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)] overflow-hidden p-3.5 xl:p-4"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
          >
            {/* Top Map HUD Pill */}
            <div className="flex items-center justify-between gap-2 mb-2.5 px-1">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-900/90 border border-white/10 text-[10px] font-extrabold uppercase tracking-wider text-slate-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                <span>Live Route &amp; Curbside GPS Telemetry</span>
              </div>
              <div className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-400/25 text-[10px] font-extrabold text-sky-300 uppercase tracking-wider">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                <span>100% Pre-Vetted Operators</span>
              </div>
            </div>

            {/* Map + Floating 3D Vehicle Card Grid */}
            <div className="relative grid grid-cols-12 gap-3 items-stretch">
              {/* Left 7 Cols: Animated Urban Route Map SVG */}
              <div className="col-span-7 relative rounded-2xl overflow-hidden border border-white/8 bg-[#07152b] min-h-[238px]">
                <svg
                  viewBox="0 0 420 250"
                  className="w-full h-full object-cover"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <linearGradient id="authRouteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="55%" stopColor="#22d3ee" />
                      <stop offset="100%" stopColor="#3b82f6" />
                    </linearGradient>
                    <radialGradient id="authPinGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="authDestGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                    </radialGradient>
                    <filter id="routeNeon" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.2" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  {/* Deep Navy Architectural City Blocks */}
                  <rect width="420" height="250" fill="#071327" />
                  {/* Water Canal */}
                  <path
                    d="M 0 212 Q 145 194 285 218 T 420 205 L 420 250 L 0 250 Z"
                    fill="#0a1d3b"
                    opacity="0.75"
                  />

                  {/* City Blocks Grid */}
                  {[
                    [16, 16, 68, 42],
                    [98, 16, 78, 42],
                    [190, 16, 74, 42],
                    [278, 16, 62, 42],
                    [354, 16, 50, 42],
                    [16, 72, 68, 52],
                    [98, 72, 78, 52],
                    [190, 72, 74, 52],
                    [278, 72, 62, 52],
                    [354, 72, 50, 52],
                    [16, 138, 68, 48],
                    [98, 138, 78, 48],
                    [190, 138, 74, 48],
                    [278, 138, 62, 48],
                    [354, 138, 50, 48],
                  ].map(([x, y, w, h], idx) => (
                    <rect
                      key={idx}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx="7"
                      fill={idx === 6 || idx === 8 ? '#0b2239' : '#0b1a34'}
                      stroke="#13294d"
                      strokeWidth="1"
                    />
                  ))}

                  {/* Subtle Park Accent */}
                  <rect
                    x="104"
                    y="78"
                    width="66"
                    height="40"
                    rx="5"
                    fill="#09292f"
                    opacity="0.65"
                  />

                  {/* Ambient Secondary Traffic Capsules */}
                  <rect x="180" y="54" width="11" height="5" rx="2.5" fill="#334155" />
                  <rect x="268" y="130" width="11" height="5" rx="2.5" fill="#334155" />

                  {/* Active Illuminated Route Path */}
                  <path
                    id="customerLiveRoutePath"
                    d="M 54 162 L 138 162 Q 148 162 148 152 L 148 76 Q 148 66 158 66 L 266 66 Q 276 66 276 76 L 276 152 Q 276 162 286 162 L 364 162"
                    fill="none"
                    stroke="url(#authRouteGrad)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    filter="url(#routeNeon)"
                  />
                  <path
                    d="M 54 162 L 138 162 Q 148 162 148 152 L 148 76 Q 148 66 158 66 L 266 66 Q 276 66 276 76 L 276 152 Q 276 162 286 162 L 364 162"
                    fill="none"
                    stroke="#e0f2fe"
                    strokeWidth="1.6"
                    strokeDasharray="5 7"
                    opacity="0.85"
                  />

                  {/* Waypoint 1: Pickup */}
                  <circle cx="54" cy="162" r="18" fill="url(#authPinGlow)" />
                  <circle cx="54" cy="162" r="6" fill="#10b981" stroke="#ffffff" strokeWidth="2" />
                  <g transform="translate(14, 182)">
                    <rect
                      width="106"
                      height="22"
                      rx="7"
                      fill="#040d1d"
                      stroke="#10b981"
                      strokeOpacity="0.45"
                    />
                    <circle cx="11" cy="11" r="3" fill="#10b981" />
                    <text
                      x="20"
                      y="14.5"
                      fill="#f8fafc"
                      fontSize="8.5"
                      fontWeight="800"
                      fontFamily="system-ui, sans-serif"
                    >
                      Pickup • Hotel Hub
                    </text>
                  </g>

                  {/* Waypoint 2: Intermediate Stop */}
                  <circle cx="212" cy="66" r="5.5" fill="#22d3ee" stroke="#ffffff" strokeWidth="2" />
                  <g transform="translate(154, 32)">
                    <rect
                      width="116"
                      height="22"
                      rx="7"
                      fill="#040d1d"
                      stroke="#38bdf8"
                      strokeOpacity="0.4"
                    />
                    <circle cx="11" cy="11" r="3" fill="#22d3ee" />
                    <text
                      x="20"
                      y="14.5"
                      fill="#f8fafc"
                      fontSize="8.5"
                      fontWeight="800"
                      fontFamily="system-ui, sans-serif"
                    >
                      Stop • Venue Center
                    </text>
                  </g>

                  {/* Waypoint 3: Drop-off */}
                  <circle cx="364" cy="162" r="18" fill="url(#authDestGlow)" />
                  <circle cx="364" cy="162" r="6" fill="#3b82f6" stroke="#ffffff" strokeWidth="2" />
                  <g transform="translate(292, 182)">
                    <rect
                      width="114"
                      height="22"
                      rx="7"
                      fill="#ffffff"
                    />
                    <circle cx="11" cy="11" r="3" fill="#2563eb" />
                    <text
                      x="20"
                      y="14.5"
                      fill="#0f172a"
                      fontSize="8.5"
                      fontWeight="800"
                      fontFamily="system-ui, sans-serif"
                    >
                      Arrival • 5★ On-Time
                    </text>
                  </g>

                  {/* Animated Live GPS Vehicle Capsule Gliding Along Route */}
                  <g>
                    <polygon points="12,-7 34,-14 34,14 12,7" fill="#34d399" opacity="0.22" />
                    <rect
                      x="-13"
                      y="-6.5"
                      width="26"
                      height="13"
                      rx="5"
                      fill="#ffffff"
                      stroke="#10b981"
                      strokeWidth="2"
                    />
                    <rect x="-7" y="-3.5" width="14" height="7" rx="2.5" fill="#0f172a" />
                    <animateMotion
                      dur="7.5s"
                      repeatCount="indefinite"
                      rotate="auto"
                    >
                      <mpath href="#customerLiveRoutePath" />
                    </animateMotion>
                  </g>
                </svg>
              </div>

              {/* Right 5 Cols: Photorealistic 3D Studio Vehicle & Digital E-Ticket Card */}
              <div className="col-span-5 rounded-2xl bg-white text-slate-900 p-3.5 shadow-xl flex flex-col justify-between border border-slate-100">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full truncate">
                    {activeSlide.badge}
                  </span>
                  <span className="text-[9px] font-extrabold text-white bg-slate-900 px-2 py-0.5 rounded-full shrink-0">
                    {activeSlide.metricPill}
                  </span>
                </div>

                {/* Photorealistic 3D Vehicle Render */}
                <div className="relative h-[104px] my-1.5 rounded-xl bg-gradient-to-b from-slate-50 to-slate-100/80 flex items-center justify-center p-2 overflow-hidden">
                  <img
                    key={activeSlide.id}
                    src={activeSlide.image}
                    alt={activeSlide.title}
                    className="max-h-[92px] w-auto object-contain drop-shadow-[0_10px_14px_rgba(15,23,42,0.22)] transition-all duration-300"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xs xl:text-[13px] font-black text-slate-900 leading-tight truncate">
                      {activeSlide.title}
                    </h3>
                    <span className="text-[10px] font-extrabold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-md shrink-0">
                      {activeSlide.capacity}
                    </span>
                  </div>
                  <p className="text-[10px] font-medium text-slate-500 truncate">
                    {activeSlide.routeLabel}
                  </p>
                  <div className="pt-1 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {activeSlide.perks.map((perk) => (
                      <span
                        key={perk}
                        className="inline-flex items-center gap-1 text-[9.5px] font-bold text-slate-700 bg-slate-100/90 px-2 py-0.5 rounded-md"
                      >
                        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                        {perk}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive 4-Class Fleet Switcher Dock */}
            <div className="grid grid-cols-4 gap-2 mt-3">
              {FLEET_SLIDES.map((slide, idx) => {
                const isSelected = idx === activeSlideIdx
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => {
                      setActiveSlideIdx(idx)
                      setIsPaused(true)
                    }}
                    className={`group rounded-xl p-2 transition-all text-center cursor-pointer border ${
                      isSelected
                        ? 'bg-white text-slate-900 border-emerald-400 shadow-lg ring-2 ring-emerald-400/35'
                        : 'bg-white/90 hover:bg-white text-slate-700 border-transparent opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="h-7 flex items-center justify-center mb-1">
                      <img
                        src={slide.image}
                        alt={slide.shortLabel}
                        className="max-h-6 w-auto object-contain"
                      />
                    </div>
                    <div className="text-[10.5px] font-extrabold leading-none text-slate-900 truncate">
                      {slide.shortLabel}
                    </div>
                    <div className="text-[9px] font-semibold text-slate-500 mt-0.5 truncate">
                      {slide.capacity}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* ── 6-STEP VISUAL JOURNEY LIFECYCLE INFOGRAPHIC (Request → Book → Pickup → Stops → Drop-Off → 5★) ── */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-md px-3.5 py-3">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-sky-300">
                End-to-End Automated Trip Lifecycle
              </span>
              <span className="text-[10px] font-bold text-emerald-300">
                Real-Time Status &amp; 1-on-1 Trip Chat
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5 relative">
              {JOURNEY_STEPS.map((step, idx) => {
                const Icon = step.icon
                const isDoneOrActive = idx <= activeStepIdx
                const isCurrent = idx === activeStepIdx
                return (
                  <div
                    key={step.id}
                    className={`rounded-xl px-2 py-2 border transition-all duration-300 flex flex-col items-center text-center ${
                      isCurrent
                        ? 'bg-gradient-to-b from-blue-500/25 to-emerald-500/15 border-cyan-400/50 shadow-sm'
                        : isDoneOrActive
                          ? 'bg-white/[0.05] border-white/12'
                          : 'bg-white/[0.02] border-white/6 opacity-70'
                    }`}
                  >
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center mb-1 transition-colors ${
                        isCurrent
                          ? 'bg-emerald-400 text-slate-950'
                          : isDoneOrActive
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-[10px] font-extrabold text-white leading-tight">
                      {step.label}
                    </span>
                    <span className="text-[8.5px] font-semibold text-slate-400 leading-tight mt-0.5">
                      {step.sub}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* 3. Compact Bottom Value & Copyright Footer */}
        <div className="relative z-10 flex items-center justify-between gap-4 pt-2 border-t border-white/10 text-xs text-slate-400">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              &lt; 30s Upfront Price
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              0% Broker Fees
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <Headphones className="w-3.5 h-3.5 text-sky-400" />
              24/7 Live Chat &amp; VoIP
            </span>
          </div>
            <span className="text-[11px] text-slate-500 shrink-0">
              &copy; {new Date().getFullYear()} TransHola
            </span>
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL: CRISP CUSTOMER LOGIN / REGISTRATION WORKSPACE ── */}
      <div className="flex-1 lg:h-full lg:overflow-y-auto overscroll-contain bg-slate-50/70 dark:bg-[#020817]">
        <div className="min-h-full w-full flex flex-col justify-between px-4 py-4 sm:px-7 sm:py-5 lg:px-8 lg:py-5 xl:px-10 xl:py-6">
          {/* Top Bar: Back to Website + Mode Switcher Pill */}
          <div className="w-full max-w-[490px] mx-auto flex items-center justify-between gap-3 mb-3">
            <a
              href={brandMeta.href}
              className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-white transition-all group px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-800 shadow-2xs"
            >
              <ArrowLeft
                size={15}
                className="transition-transform group-hover:-translate-x-0.5 text-slate-500 group-hover:text-blue-600 dark:group-hover:text-white"
              />
              <span>Back to {brandMeta.label}</span>
            </a>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/75 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <Link
                href={`/login${querySuffix}`}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign In
              </Link>
              <Link
                href={`/register${querySuffix}`}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Register
              </Link>
            </div>
          </div>

          {/* Mobile Compact Brand & Infographic Banner (Shown on < lg screens) */}
          <div className="lg:hidden w-full max-w-[490px] mx-auto mb-3 rounded-2xl bg-gradient-to-r from-[#040d21] via-[#071735] to-[#0a2146] text-white p-3.5 border border-slate-800 shadow-md">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center">
                <img
                  src="/images/brand/transhola-t-tight-white.svg?v=master-dna-v1"
                  alt="TransHola"
                  width={30}
                  height={30}
                  className="w-7 h-7 object-contain -mr-1"
                />
                <span className="text-base font-black tracking-tight">ransHola</span>
                <span className="ml-2 text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-sky-300 border border-sky-400/25">
                  Customer Portal
                </span>
              </div>
              <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                &lt; 30s Quote
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-[10px] font-bold">
              <div className="rounded-lg bg-white/8 px-2 py-1.5 text-center text-slate-200">
                ⚡ Guaranteed E-Ticket
              </div>
              <div className="rounded-lg bg-white/8 px-2 py-1.5 text-center text-slate-200">
                📍 Live Curbside GPS
              </div>
              <div className="rounded-lg bg-white/8 px-2 py-1.5 text-center text-slate-200">
                💬 24/7 Support Chat
              </div>
            </div>
          </div>

          {/* Form Container */}
          <div className="w-full max-w-[490px] mx-auto my-auto py-1">{children}</div>

          {/* Subtle Bottom Security Assurance */}
          <div className="w-full max-w-[490px] mx-auto pt-3 pb-1 text-center text-[11px] text-slate-400 font-medium">
            Protected by 256-bit TLS encryption &amp; verified cross-domain SSO
          </div>
        </div>
      </div>
    </div>
  )
}

export function CustomerAuthSplitLayout({
  mode,
  children,
}: {
  mode: CustomerAuthViewMode
  children: React.ReactNode
}) {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen w-full bg-slate-50 dark:bg-[#020817] flex items-center justify-center text-sm text-slate-500">
          Loading Customer Portal...
        </div>
      }
    >
      <CustomerAuthShowcaseInner mode={mode}>{children}</CustomerAuthShowcaseInner>
    </React.Suspense>
  )
}
