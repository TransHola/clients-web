'use client'

import * as React from 'react'
import {
  PhoneCall,
  PhoneOff,
  PhoneMissed,
  PhoneIncoming,
  PhoneOutgoing,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRight,
  Check,
  CheckCheck,
  Clock,
  Loader2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

export type VoipCallStatus =
  | 'answered'
  | 'completed'
  | 'missed'
  | 'no_answer'
  | 'declined'
  | 'unanswered'
  | 'busy'
  | 'failed'

export interface VoipCallData {
  callId?: string
  status: VoipCallStatus
  duration: number
  ringDuration?: number
  direction?: 'outgoing' | 'incoming'
  callerPortal?: 'operator' | 'client' | 'superadmin' | string
  callerName?: string
  callerRole?: string
  calleePortal?: 'operator' | 'client' | 'superadmin' | string
  calleeName?: string
  calleeRole?: string
  startedAt?: string
  answeredAt?: string | null
  endedAt?: string
  type?: 'voice' | 'video'
  reason?: string
}

export function parseVoipCall(text: string): VoipCallData | null {
  if (!text) return null
  const match = text.match(/\[VOIP_CALL\]([\s\S]*?)\[\/VOIP_CALL\]/)
  if (match && match[1]) {
    try {
      return JSON.parse(match[1])
    } catch {}
  }
  if (text.includes('Missed voice call') || text.includes('Missed Voice Call')) {
    const isDeclined = text.toLowerCase().includes('declined')
    return {
      status: isDeclined ? 'declined' : 'missed',
      duration: 0,
      direction: 'incoming',
      type: 'voice',
      reason: isDeclined ? 'declined' : 'no_answer',
    }
  }
  if (
    text.includes('Voice call • Completed') ||
    text.includes('Voice Call • Completed') ||
    text.includes('Voice call • Answered') ||
    text.includes('Voice Call (')
  ) {
    const durMatch = text.match(/\((\d+)m\s*(\d+)s\)/) || text.match(/\((\d+)s\)/)
    const secs = durMatch
      ? durMatch[2]
        ? parseInt(durMatch[1], 10) * 60 + parseInt(durMatch[2], 10)
        : parseInt(durMatch[1], 10)
      : 45
    return { status: 'answered', duration: secs, direction: 'outgoing', type: 'voice' }
  }
  return null
}

export function formatCallDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s'
  if (seconds < 60) return `${seconds}s`
  const mins = Math.floor(seconds / 60)
  const rem = seconds % 60
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`
  const hrs = Math.floor(mins / 60)
  const remMins = mins % 60
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`
}

function formatClockTime(isoOrMs: string | number | null | undefined): string {
  if (!isoOrMs) return ''
  const d = new Date(isoOrMs)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function normalizePortalSide(rawPortal?: string | null, rawRole?: string | null): 'operator' | 'client' | 'superadmin' {
  const p = String(rawPortal || '').toLowerCase()
  if (p === 'operator') return 'operator'
  if (p === 'client') return 'client'
  if (p === 'superadmin') return 'superadmin'
  const r = String(rawRole || '').toLowerCase()
  if (r.includes('operator') || r.includes('dispatch') || r.includes('chauffeur') || r.includes('driver') || r.includes('fleet')) {
    return 'operator'
  }
  if (r.includes('super') || r.includes('admin') || r.includes('concierge') || r.includes('support')) {
    return 'superadmin'
  }
  return 'client'
}

function formatSideBadgeLabel(side: 'operator' | 'client' | 'superadmin', viewerPortal: 'operator' | 'client' | 'superadmin'): string {
  if (side === 'operator') return viewerPortal === 'client' ? 'Trip Dispatch' : 'Operator Side'
  if (side === 'superadmin') return 'Support Desk'
  return 'Client Side'
}

export function dedupeAndEnrichVoipMessages<T>(
  list: T[],
  adapter: {
    getText: (item: T) => string
    getCreatedAt: (item: T) => string
    getSender: (item: T) => string
    getRole: (item: T) => string
    getSenderPortal: (item: T) => string | null | undefined
    setText: (item: T, nextText: string) => T
  }
): T[] {
  const out: T[] = []
  const seenCallIds = new Map<string, number>()

  for (const item of list) {
    const rawText = adapter.getText(item)
    const voip = parseVoipCall(rawText)
    if (!voip) {
      out.push(item)
      continue
    }

    const msgSide = normalizePortalSide(adapter.getSenderPortal(item), adapter.getRole(item))
    const msgSender = adapter.getSender(item)
    const msgRole = adapter.getRole(item)
    const msgTsMs = new Date(adapter.getCreatedAt(item)).getTime() || Date.now()

    let enriched: VoipCallData = { ...voip }
    if (!enriched.callerPortal) {
      if (enriched.direction === 'outgoing') {
        enriched.callerPortal = msgSide
        enriched.callerName = enriched.callerName || msgSender
        enriched.callerRole = enriched.callerRole || msgRole
      } else if (enriched.direction === 'incoming') {
        enriched.calleePortal = enriched.calleePortal || msgSide
        enriched.calleeName = enriched.calleeName || msgSender
        enriched.calleeRole = enriched.calleeRole || msgRole
        enriched.callerPortal = msgSide === 'client' ? 'operator' : 'client'
      }
    }

    let mergeIdx = -1
    if (enriched.callId && seenCallIds.has(enriched.callId)) {
      mergeIdx = seenCallIds.get(enriched.callId)!
    } else if (out.length > 0) {
      const prevItem = out[out.length - 1]
      const prevVoip = parseVoipCall(adapter.getText(prevItem))
      if (prevVoip) {
        const prevTsMs = new Date(adapter.getCreatedAt(prevItem)).getTime() || 0
        const timeGapSec = Math.abs(msgTsMs - prevTsMs) / 1000
        const durGapSec = Math.abs((prevVoip.duration || 0) - (enriched.duration || 0))
        if (timeGapSec <= 12 && durGapSec <= 5) {
          mergeIdx = out.length - 1
        }
      }
    }

    if (mergeIdx >= 0) {
      const existingItem = out[mergeIdx]
      const existingVoip = parseVoipCall(adapter.getText(existingItem))!
      const existingSide = normalizePortalSide(
        adapter.getSenderPortal(existingItem),
        adapter.getRole(existingItem)
      )

      const currentIsOutgoingRow = voip.direction === 'outgoing'
      const existingIsOutgoingRow = existingVoip.direction === 'outgoing'

      const mergedCallerPortal =
        (currentIsOutgoingRow ? msgSide : existingIsOutgoingRow ? existingSide : undefined) ||
        existingVoip.callerPortal ||
        enriched.callerPortal ||
        existingSide
      const mergedCallerName =
        (currentIsOutgoingRow
          ? msgSender
          : existingIsOutgoingRow
            ? adapter.getSender(existingItem)
            : undefined) ||
        existingVoip.callerName ||
        enriched.callerName
      const mergedCallerRole =
        (currentIsOutgoingRow
          ? msgRole
          : existingIsOutgoingRow
            ? adapter.getRole(existingItem)
            : undefined) ||
        existingVoip.callerRole ||
        enriched.callerRole

      const mergedCalleePortal =
        (!currentIsOutgoingRow ? msgSide : !existingIsOutgoingRow ? existingSide : undefined) ||
        existingVoip.calleePortal ||
        enriched.calleePortal
      const mergedCalleeName =
        (!currentIsOutgoingRow
          ? msgSender
          : !existingIsOutgoingRow
            ? adapter.getSender(existingItem)
            : undefined) ||
        existingVoip.calleeName ||
        enriched.calleeName
      const mergedCalleeRole =
        (!currentIsOutgoingRow
          ? msgRole
          : !existingIsOutgoingRow
            ? adapter.getRole(existingItem)
            : undefined) ||
        existingVoip.calleeRole ||
        enriched.calleeRole

      const bestDuration = Math.max(existingVoip.duration || 0, enriched.duration || 0)
      const mergedPayload: VoipCallData = {
        ...existingVoip,
        ...enriched,
        duration: bestDuration,
        status:
          bestDuration > 0
            ? 'answered'
            : enriched.status === 'declined' || existingVoip.status === 'declined'
              ? 'declined'
              : enriched.status || existingVoip.status,
        callerPortal: mergedCallerPortal,
        callerName: mergedCallerName,
        callerRole: mergedCallerRole,
        calleePortal: mergedCalleePortal,
        calleeName: mergedCalleeName,
        calleeRole: mergedCalleeRole,
      }

      const baseItem = currentIsOutgoingRow ? item : existingItem
      const updatedText = `[VOIP_CALL]${JSON.stringify(mergedPayload)}[/VOIP_CALL]`
      out[mergeIdx] = adapter.setText(baseItem, updatedText)
      if (mergedPayload.callId) {
        seenCallIds.set(mergedPayload.callId, mergeIdx)
      }
      continue
    }

    const serialized = `[VOIP_CALL]${JSON.stringify(enriched)}[/VOIP_CALL]`
    const nextIdx = out.length
    out.push(adapter.setText(item, serialized))
    if (enriched.callId) {
      seenCallIds.set(enriched.callId, nextIdx)
    }
  }

  return out
}

export interface EnterpriseCallCardProps {
  data: VoipCallData
  timestamp: string
  viewerPortal: 'operator' | 'client' | 'superadmin'
  messageSender?: string
  messageRole?: string
  messageSenderPortal?: string | null
  counterpartyFallbackName?: string
  onCallBack: () => void
  disabled?: boolean
}

export function EnterpriseCallHistoryCard({
  data,
  timestamp,
  viewerPortal,
  messageSender,
  messageRole,
  messageSenderPortal,
  counterpartyFallbackName,
  onCallBack,
  disabled,
}: EnterpriseCallCardProps) {
  const callerSide = normalizePortalSide(
    data.callerPortal || (data.direction === 'outgoing' ? messageSenderPortal : null),
    data.callerRole || (data.direction === 'outgoing' ? messageRole : null)
  )

  const calleeSide: 'operator' | 'client' | 'superadmin' = data.calleePortal
    ? normalizePortalSide(data.calleePortal, data.calleeRole)
    : callerSide === 'client'
      ? viewerPortal === 'superadmin'
        ? 'superadmin'
        : 'operator'
      : 'client'

  const isAlignedRight =
    viewerPortal === 'superadmin'
      ? callerSide === 'superadmin' || callerSide === 'operator'
      : callerSide === viewerPortal

  const isOutgoingPerspective =
    viewerPortal === 'superadmin'
      ? callerSide === 'superadmin'
      : callerSide === viewerPortal

  const rawCallerName =
    data.callerName ||
    (data.direction === 'outgoing' ? messageSender : counterpartyFallbackName) ||
    formatSideBadgeLabel(callerSide, viewerPortal)

  const displayCallerName =
    viewerPortal === 'client'
      ? callerSide === 'client'
        ? 'You'
        : callerSide === 'superadmin'
          ? 'TransHola Concierge Support'
          : 'Trip Dispatch'
      : rawCallerName

  const displayCalleeName = (() => {
    const raw = data.calleeName || counterpartyFallbackName
    if (viewerPortal === 'client') {
      if (calleeSide === 'client') return 'You'
      return calleeSide === 'superadmin' ? 'TransHola Support' : 'Trip Dispatch'
    }
    return raw || formatSideBadgeLabel(calleeSide, viewerPortal)
  })()

  const callerSideLabel = formatSideBadgeLabel(callerSide, viewerPortal)
  const calleeSideLabel = formatSideBadgeLabel(calleeSide, viewerPortal)

  const isAnswered =
    (data.status === 'completed' || data.status === 'answered') && (data.duration || 0) > 0

  const statusMeta = (() => {
    if (isAnswered) {
      return {
        label: 'Answered',
        tone: 'emerald' as const,
        pillClass:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        cardClass:
          'bg-card border-emerald-500/25 dark:border-emerald-500/30 shadow-xs',
        iconCircleClass:
          'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        btnClass:
          'border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 text-emerald-600 dark:border-emerald-800 dark:hover:bg-emerald-950/40',
      }
    }
    if (data.status === 'declined' || data.reason === 'declined') {
      return {
        label: 'Declined',
        tone: 'rose' as const,
        pillClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        cardClass:
          'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200/90 dark:border-rose-900/50 shadow-xs',
        iconCircleClass:
          'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
        btnClass:
          'border-rose-200 hover:bg-rose-100/70 hover:text-rose-800 text-rose-600 dark:border-rose-800 dark:hover:bg-rose-950/40',
      }
    }
    if (data.status === 'busy' || data.reason === 'busy') {
      return {
        label: 'Line Busy',
        tone: 'amber' as const,
        pillClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        cardClass:
          'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/90 dark:border-amber-900/50 shadow-xs',
        iconCircleClass:
          'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
        btnClass:
          'border-amber-200 hover:bg-amber-100/70 hover:text-amber-800 text-amber-700 dark:border-amber-800 dark:hover:bg-amber-950/40',
      }
    }
    if (isOutgoingPerspective || data.status === 'no_answer') {
      return {
        label: 'No Answer',
        tone: 'amber' as const,
        pillClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        cardClass:
          'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/85 dark:border-amber-900/50 shadow-xs',
        iconCircleClass:
          'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
        btnClass:
          'border-amber-200 hover:bg-amber-100/70 hover:text-amber-800 text-amber-700 dark:border-amber-800 dark:hover:bg-amber-950/40',
      }
    }
    return {
      label: 'Missed Call',
      tone: 'rose' as const,
      pillClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      cardClass:
        'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200/90 dark:border-rose-900/55 shadow-xs',
      iconCircleClass:
        'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
      btnClass:
        'border-rose-200 hover:bg-rose-100/70 hover:text-rose-800 text-rose-600 dark:border-rose-800 dark:hover:bg-rose-950/40',
    }
  })()

  const endMs = data.endedAt
    ? new Date(data.endedAt).getTime()
    : new Date(timestamp).getTime()
  const startMs = data.startedAt
    ? new Date(data.startedAt).getTime()
    : isAnswered && Number.isFinite(endMs)
      ? endMs - data.duration * 1000
      : endMs

  const startClock = formatClockTime(startMs) || formatClockTime(timestamp)
  const endClock = formatClockTime(endMs)
  const timeRangeLabel =
    isAnswered && startClock && endClock && startClock !== endClock
      ? `${startClock} – ${endClock}`
      : startClock || endClock

  const durationLabel = formatCallDuration(data.duration)

  return (
    <div
      className={`flex flex-col my-2.5 w-full animate-in fade-in zoom-in-95 duration-200 ${
        isAlignedRight ? 'items-end' : 'items-start'
      }`}
    >
      <div
        className={`flex items-center gap-1.5 mb-1 px-1 text-[11px] text-muted-foreground ${
          isAlignedRight ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <span className="font-semibold text-foreground/90">{displayCallerName}</span>
        <span
          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold border ${
            callerSide === 'operator'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
              : callerSide === 'superadmin'
                ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20'
                : 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20'
          }`}
        >
          {callerSideLabel}
        </span>
        <span>•</span>
        <span className="font-mono text-[10px]">{startClock}</span>
      </div>

      <div
        className={`p-3.5 rounded-2xl border max-w-[92%] sm:max-w-[410px] w-full flex items-center justify-between gap-3 transition-all ${
          isAlignedRight ? 'rounded-tr-xs' : 'rounded-tl-xs'
        } ${statusMeta.cardClass}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border ${statusMeta.iconCircleClass}`}
          >
            {isAnswered ? (
              isOutgoingPerspective ? (
                <PhoneOutgoing className="w-4 h-4" />
              ) : (
                <PhoneIncoming className="w-4 h-4" />
              )
            ) : statusMeta.tone === 'rose' ? (
              <PhoneMissed className="w-4 h-4" />
            ) : (
              <PhoneOff className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-foreground inline-flex items-center gap-1">
                {isOutgoingPerspective ? (
                  <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
                {isOutgoingPerspective ? 'Outgoing Voice Call' : 'Incoming Voice Call'}
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.pillClass}`}
              >
                {statusMeta.label}
              </span>
            </div>

            <div className="flex items-center gap-1 text-[10.5px] text-muted-foreground truncate">
              <span className="font-medium text-foreground/85 truncate max-w-[115px]">
                {displayCallerName}
              </span>
              <ArrowRight className="w-2.5 h-2.5 shrink-0 opacity-65" />
              <span className="font-medium text-foreground/85 truncate max-w-[115px]">
                {displayCalleeName}
              </span>
              <span className="text-[9.5px] opacity-70 shrink-0">({calleeSideLabel})</span>
            </div>

            <div className="flex items-center gap-2 text-[10.5px] flex-wrap pt-0.5">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded-md border border-border/50">
                <Clock className="w-2.5 h-2.5 shrink-0" />
                {timeRangeLabel}
              </span>

              {isAnswered ? (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded-md border border-emerald-500/25">
                  Duration: {durationLabel}
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-muted-foreground">
                  {data.ringDuration && data.ringDuration > 0
                    ? `Rang ${data.ringDuration}s • Unanswered`
                    : '0s • Not connected'}
                </span>
              )}
            </div>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onCallBack}
          disabled={disabled}
          className={`rounded-xl h-8 px-2.5 text-[11px] font-bold shrink-0 transition-all cursor-pointer ${statusMeta.btnClass}`}
        >
          <PhoneCall className="w-3.5 h-3.5 mr-1" />
          <span>{isAnswered ? 'Call again' : 'Call back'}</span>
        </Button>
      </div>
    </div>
  )
}

export interface RealtimeMessageStatusPillProps {
  status?: string | null
  receivedAt?: string | null
  viewedAt?: string | null
  onRetry?: () => void
}

export function RealtimeMessageStatusPill({
  status,
  receivedAt,
  viewedAt,
  onRetry,
}: RealtimeMessageStatusPillProps) {
  const norm = String(status || 'sent').toLowerCase()
  const isViewed = norm === 'viewed' || norm === 'read' || Boolean(viewedAt)
  const isUndelivered = norm === 'undelivered' || norm === 'failed' || norm === 'error'
  const isSending = norm === 'sending' || norm === 'pending'
  const isDelivered =
    !isViewed &&
    !isUndelivered &&
    !isSending &&
    (norm === 'delivered' || norm === 'received' || Boolean(receivedAt))

  if (isSending) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground font-medium">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>Sending...</span>
      </span>
    )
  }

  if (isUndelivered) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[10px] text-rose-600 dark:text-rose-400 font-bold">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>Undelivered</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[9.5px] font-extrabold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            Retry
          </button>
        )}
      </span>
    )
  }

  if (isViewed) {
    const readClock = formatClockTime(viewedAt)
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold"
        title={viewedAt ? `Viewed at ${new Date(viewedAt).toLocaleString()}` : 'Viewed by recipient'}
      >
        <CheckCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Viewed{readClock ? ` • ${readClock}` : ''}</span>
      </span>
    )
  }

  if (isDelivered) {
    const delivClock = formatClockTime(receivedAt)
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] text-sky-600 dark:text-sky-400 font-semibold"
        title={
          receivedAt
            ? `Delivered to recipient device at ${new Date(receivedAt).toLocaleString()}`
            : 'Delivered to recipient device'
        }
      >
        <CheckCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Delivered{delivClock ? ` • ${delivClock}` : ''}</span>
      </span>
    )
  }

  return (
    <span
      className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 dark:text-slate-500 font-medium"
      title="Sent to TransHola server — awaiting recipient online"
    >
      <Check className="w-3.5 h-3.5 shrink-0" />
      <span>Sent</span>
    </span>
  )
}
