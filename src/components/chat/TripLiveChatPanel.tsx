'use client'

import * as React from 'react'
import { useState, useEffect, useRef, useCallback } from 'react'
import {
  MessageSquare,
  Send,
  ShieldCheck,
  CheckCheck,
  Check,
  PhoneCall,
  PhoneOff,
  ArrowUpRight,
  ArrowDownLeft,
  UserCheck,
  Paperclip,
  Download,
  MapPin,
  Headset,
  CarFront,
  Lock,
  FileText,
  X,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VoIPCallOverlay, CallState } from '@/components/chat/VoIPCallOverlay'
import {
  PRODUCTION_ICE_SERVERS,
  startDualPathVoiceBridge,
  type WsVoiceRelayController,
} from '@/lib/voip-audio-bridge'
import {
  CHAT_FILE_ACCEPT,
  encodeChatAttachmentMessage,
  formatAttachmentSize,
  parseChatAttachment,
  prepareChatAttachmentFile,
  type ChatAttachmentPayload,
} from '@/lib/chat-attachments'
import {
  ChatEmojiPicker,
  insertEmojiAtInputCursor,
} from '@/components/chat/chat-emoji-picker'
import {
  initBackgroundSoundEngine,
  playBackgroundSound,
} from '@/lib/background-sound-engine'
import {
  type VoipCallData,
  parseVoipCall,
  formatCallDuration,
  dedupeAndEnrichVoipMessages,
  EnterpriseCallHistoryCard,
  RealtimeMessageStatusPill,
} from '@/components/chat/chat-call-and-status'

export type TripChannelMode = 'dispatch' | 'support'
export { type VoipCallData, parseVoipCall, formatCallDuration }

function renderSnippetText(msg: string, fallback: string) {
  if (!msg) return fallback
  const voip = parseVoipCall(msg)
  if (voip) {
    const isAns = (voip.status === 'completed' || voip.status === 'answered') && voip.duration > 0
    return isAns
      ? `Voice call • Answered (${formatCallDuration(voip.duration)})`
      : voip.status === 'declined'
        ? 'Voice call • Declined'
        : voip.status === 'no_answer'
          ? 'Voice call • No answer'
          : 'Missed voice call'
  }
  const parsedAtt = parseChatAttachment(msg)
  if (parsedAtt.attachment) {
    return parsedAtt.cleanText
      ? `📎 ${parsedAtt.attachment.name} — ${parsedAtt.cleanText}`
      : `📎 ${parsedAtt.attachment.name}`
  }
  return msg
}

export interface TripChatMessageItem {
  id: string
  roomId: string
  sender: string
  senderId?: string | null
  senderPortal?: string | null
  role: string
  message: string
  isMe: boolean
  status: string
  received_at?: string | null
  viewed_at?: string | null
  created_at: string
}

interface ChannelSummary {
  roomId: string
  lastMessage: string
  lastMessageTime: string | null
  unreadCount: number
  totalMessages: number
}

export interface TripLiveChatPanelProps {
  bookingId: string
  bookingRef?: string
  portal: 'client' | 'operator'
  pickupLocation?: string
  dropoffLocation?: string
  operatorName?: string | null
  driverName?: string | null
  clientName?: string | null
  countryCode?: string | null
  compact?: boolean
  defaultChannel?: TripChannelMode
  autoStartVoipSignal?: number
  onContextResolved?: (data: {
    currentUser: any
    tripContext: any
    unreadCount: number
  }) => void
}

export function TripLiveChatPanel({
  bookingId,
  bookingRef,
  portal,
  pickupLocation,
  dropoffLocation,
  driverName,
  clientName,
  compact = false,
  defaultChannel = 'dispatch',
  autoStartVoipSignal = 0,
  onContextResolved,
}: TripLiveChatPanelProps) {
  const baseRef = bookingRef || bookingId
  const [activeChannel, setActiveChannel] = useState<TripChannelMode>(defaultChannel)
  const [roomId, setRoomId] = useState<string>(
    defaultChannel === 'support' ? `${baseRef}-SUPPORT` : baseRef
  )
  const [messages, setMessages] = useState<TripChatMessageItem[]>([])
  const [channelSummaries, setChannelSummaries] = useState<{
    dispatch: ChannelSummary
    support: ChannelSummary
  }>({
    dispatch: {
      roomId: baseRef,
      lastMessage: '',
      lastMessageTime: null,
      unreadCount: 0,
      totalMessages: 0,
    },
    support: {
      roomId: `${baseRef}-SUPPORT`,
      lastMessage: '',
      lastMessageTime: null,
      unreadCount: 0,
      totalMessages: 0,
    },
  })
  const [inputMessage, setInputMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [pendingAttachment, setPendingAttachment] = useState<ChatAttachmentPayload | null>(null)
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [lightboxAttachment, setLightboxAttachment] = useState<ChatAttachmentPayload | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const composerInputRef = useRef<HTMLInputElement | null>(null)
  const activeCallIdRef = useRef<string>('')
  const recordedCallIdsRef = useRef<Set<string>>(new Set())
  const callCallerMetaRef = useRef<{ portal: string; name: string; role: string } | null>(null)
  const callCalleeMetaRef = useRef<{ portal: string; name: string; role: string } | null>(null)
  const messagesRef = useRef<TripChatMessageItem[]>([])
  messagesRef.current = messages

  useEffect(() => {
    initBackgroundSoundEngine()
  }, [])
  const [isSocketConnected, setIsSocketConnected] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [otherUserTyping, setOtherUserTyping] = useState<string | null>(null)
  const [currentUser, setCurrentUser] = useState<{
    id: string
    name: string
    role: string
    portal: 'client' | 'operator'
  }>({
    id: `${portal}_user`,
    name: portal === 'client' ? (clientName || 'Client') : 'Trip Dispatch',
    role: portal === 'client' ? 'Primary Passenger' : 'Verified Fleet Dispatch',
    portal,
  })
  const [tripMeta, setTripMeta] = useState<{
    bookingRef: string
    country: string
    countryFlag: string
    region: string
    pickup: string
    dropoff: string
    driverFirstName: string | null
  }>({
    bookingRef: baseRef,
    country: 'United Arab Emirates',
    countryFlag: '🇦🇪',
    region: 'Abu Dhabi',
    pickup: pickupLocation || 'Scheduled Origin',
    dropoff: dropoffLocation || 'Scheduled Destination',
    driverFirstName: driverName ? driverName.split(/\s+/)[0] : null,
  })

  // WebRTC VoIP State
  const [callState, setCallState] = useState<CallState>('idle')
  const [callRemoteParty, setCallRemoteParty] = useState({
    name: '',
    role: '',
    subtitle: '',
  })
  const [isCallMuted, setIsCallMuted] = useState(false)
  const [isCallSpeakerOn, setIsCallSpeakerOn] = useState(true)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [audioLevels, setAudioLevels] = useState<{ mic: number; remote: number; transport?: 'webrtc' | 'ws-relay' }>({
    mic: 0,
    remote: 0,
    transport: 'webrtc',
  })

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const voiceBridgeRef = useRef<WsVoiceRelayController | null>(null)
  const onContextResolvedRef = useRef(onContextResolved)
  useEffect(() => {
    onContextResolvedRef.current = onContextResolved
  }, [onContextResolved])
  const localAudioStreamRef = useRef<MediaStream | null>(null)
  const callStartTimeRef = useRef<number | null>(null)
  const callConnectedTimeRef = useRef<number | null>(null)
  const callDirectionRef = useRef<'outgoing' | 'incoming'>('outgoing')
  const activeCallRoomIdRef = useRef<string>('')
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([])
  const pendingOutboundWsFramesRef = useRef<string[]>([])
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const callStateRef = useRef<CallState>('idle')
  const isSocketConnectedRef = useRef<boolean>(false)
  const wsRef = useRef<WebSocket | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAutoVoipRef = useRef<number>(0)

  useEffect(() => {
    callStateRef.current = callState
  }, [callState])

  useEffect(() => {
    isSocketConnectedRef.current = isSocketConnected
  }, [isSocketConnected])

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages.length, otherUserTyping, activeChannel, scrollToBottom])

  const loadTripChat = useCallback(
    async (channelToLoad: TripChannelMode = activeChannel) => {
      if (!bookingId) return
      try {
        const res = await fetch(
          `/api/trip-chat?bookingId=${encodeURIComponent(bookingId)}&channel=${channelToLoad}`,
          {
            credentials: 'include',
            cache: 'no-store',
          }
        )
        if (!res.ok) return
        const json = await res.json()
        if (json?.roomId) setRoomId(json.roomId)
        if (json?.currentUser) setCurrentUser(json.currentUser)
        if (json?.tripContext) {
          setTripMeta((prev) => ({
            ...prev,
            ...json.tripContext,
          }))
        }
        if (json?.channels) {
          setChannelSummaries(json.channels)
        }
        if (Array.isArray(json?.messages)) {
          setMessages((prev) => {
            const serverMsgs: TripChatMessageItem[] = json.messages
            const byId = new Map<string, TripChatMessageItem>()
            for (const m of serverMsgs) byId.set(m.id, m)
            for (const p of prev) {
              if (
                p.roomId === json.roomId &&
                !byId.has(p.id) &&
                Date.now() - new Date(p.created_at).getTime() < 5000
              ) {
                byId.set(p.id, p)
              }
            }
            return Array.from(byId.values()).sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            )
          })
        }
        if (onContextResolvedRef.current && json?.currentUser && json?.tripContext) {
          const totalUnread =
            (json?.channels?.dispatch?.unreadCount || 0) +
            (json?.channels?.support?.unreadCount || 0)
          onContextResolvedRef.current({
            currentUser: json.currentUser,
            tripContext: json.tripContext,
            unreadCount: totalUnread,
          })
        }
      } catch {}
    },
    [bookingId, activeChannel]
  )

  const handleSelectChannel = (nextChannel: TripChannelMode) => {
    if (nextChannel === activeChannel) return
    setOtherUserTyping(null)
    setMessages([])
    setActiveChannel(nextChannel)
    const nextRoom =
      nextChannel === 'support'
        ? channelSummaries.support.roomId || `${tripMeta.bookingRef}-SUPPORT`
        : channelSummaries.dispatch.roomId || tripMeta.bookingRef
    setRoomId(nextRoom)
    setChannelSummaries((prev) => ({
      ...prev,
      [nextChannel]: { ...prev[nextChannel], unreadCount: 0 },
    }))
  }

  // Initial load + offline-only fallback sync (ZERO background DB polling while WebSocket is connected!)
  useEffect(() => {
    loadTripChat(activeChannel)
    const timer = setInterval(() => {
      if (
        !isSocketConnectedRef.current &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        loadTripChat(activeChannel)
      }
    }, 30000)
    return () => clearInterval(timer)
  }, [activeChannel, loadTripChat])

  const flushPendingIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription || pendingIceCandidatesRef.current.length === 0) return
    const queued = [...pendingIceCandidatesRef.current]
    pendingIceCandidatesRef.current = []
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand))
      } catch {}
    }
  }, [])

  const sendOrQueueWs = useCallback((payloadObj: Record<string, any>) => {
    const raw = JSON.stringify(payloadObj)
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(raw)
    } else {
      pendingOutboundWsFramesRef.current.push(raw)
    }
  }, [])

  const cleanupCall = useCallback(() => {
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current)
      ringTimeoutRef.current = null
    }
    if (voiceBridgeRef.current) {
      voiceBridgeRef.current.stop()
      voiceBridgeRef.current = null
    }
    pendingIceCandidatesRef.current = []
    activeCallRoomIdRef.current = ''
    if (localAudioStreamRef.current) {
      localAudioStreamRef.current.getTracks().forEach((track) => track.stop())
      localAudioStreamRef.current = null
    }
    if (pcRef.current) {
      try {
        pcRef.current.close()
      } catch {}
      pcRef.current = null
    }
    setRemoteStream(null)
    setAudioLevels({ mic: 0, remote: 0 })
    setIsCallMuted(false)
  }, [])

  // Cleanup active call ONLY on true component unmount (never on WS room switch / metadata refresh!)
  const cleanupCallUnmountRef = useRef(cleanupCall)
  cleanupCallUnmountRef.current = cleanupCall
  useEffect(() => {
    return () => {
      cleanupCallUnmountRef.current()
    }
  }, [])

  const launchVoiceRelayForRoom = useCallback(
    (activeRoom: string) => {
      if (voiceBridgeRef.current) {
        voiceBridgeRef.current.stop()
      }
      voiceBridgeRef.current = startDualPathVoiceBridge({
        localStream: localAudioStreamRef.current,
        getPeerConnection: () => pcRef.current,
        sendWsAudioFrame: (b64, sr) => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: 'call:audio',
                roomId: activeRoom,
                fromUserId: currentUser.id,
                fromPortal: portal,
                sr,
                pcm: b64,
              })
            )
          }
        },
        onAudioLevels: (lv) => setAudioLevels(lv),
        initialMuted: isCallMuted,
        initialSpeakerOn: isCallSpeakerOn,
      })
    },
    [currentUser.id, portal, isCallMuted, isCallSpeakerOn]
  )

  const createPeerConnection = useCallback(
    (activeRoom: string, myUserId: string) => {
      if (pcRef.current) {
        try {
          pcRef.current.close()
        } catch {}
      }

      const pc = new RTCPeerConnection({
        iceServers: PRODUCTION_ICE_SERVERS,
        iceCandidatePoolSize: 6,
      })

      pc.ontrack = (event) => {
        if (event.track) {
          event.track.enabled = true
        }
        if (event.streams && event.streams[0] && event.streams[0].getAudioTracks().length > 0) {
          setRemoteStream(event.streams[0])
        } else if (event.track) {
          setRemoteStream(new MediaStream([event.track]))
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendOrQueueWs({
            type: 'webrtc:signal',
            signalType: 'candidate',
            candidate: event.candidate,
            roomId: activeRoom,
            fromUserId: myUserId,
            fromPortal: portal,
          })
        }
      }

      if (localAudioStreamRef.current) {
        localAudioStreamRef.current.getAudioTracks().forEach((track) => {
          pc.addTrack(track, localAudioStreamRef.current!)
        })
      } else {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' })
        } catch {}
      }

      pcRef.current = pc
      return pc
    },
    [portal, sendOrQueueWs]
  )

  const statusRank = (s?: string | null) => {
    const v = String(s || '').toLowerCase()
    if (v === 'viewed' || v === 'read') return 4
    if (v === 'delivered' || v === 'received') return 3
    if (v === 'sent') return 2
    if (v === 'sending' || v === 'pending') return 1
    return 0
  }

  const persistAndSendMessage = useCallback(
    async (rawText: string, explicitId?: string) => {
      const text = rawText.trim()
      if (!text || !bookingId) return
      const msgId = explicitId || crypto.randomUUID()
      const nowIso = new Date().toISOString()

      const optimistic: TripChatMessageItem = {
        id: msgId,
        roomId,
        sender: 'You',
        senderId: currentUser.id,
        senderPortal: portal,
        role: currentUser.role,
        message: text,
        isMe: true,
        status: 'sending',
        created_at: nowIso,
      }
      setMessages((prev) =>
        prev.some((m) => m.id === msgId)
          ? prev.map((m) => (m.id === msgId ? { ...m, status: 'sending' } : m))
          : [...prev, optimistic]
      )
      setChannelSummaries((prev) => ({
        ...prev,
        [activeChannel]: {
          ...prev[activeChannel],
          lastMessage: text,
          lastMessageTime: nowIso,
        },
      }))

      try {
        const res = await fetch('/api/trip-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            id: msgId,
            bookingId,
            channel: activeChannel,
            message: text,
          }),
        })
        if (res.ok) {
          const json = await res.json()
          if (json?.roomId) setRoomId(json.roomId)
          const serverMsg = json?.message
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== msgId) return m
              const nextSt =
                statusRank(m.status) > statusRank(serverMsg?.status || 'sent')
                  ? m.status
                  : serverMsg?.status || 'sent'
              return {
                ...m,
                ...(serverMsg || {}),
                isMe: true,
                status: nextSt,
              }
            })
          )
        } else {
          setMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, status: 'undelivered' } : m))
          )
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: 'undelivered' } : m))
        )
      }
    },
    [bookingId, activeChannel, currentUser.id, currentUser.role, portal, roomId]
  )

  const recordVoipCall = useCallback(
    async (overrideStatus?: 'answered' | 'completed' | 'missed' | 'no_answer' | 'declined') => {
      const callId =
        activeCallIdRef.current || `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      if (recordedCallIdsRef.current.has(callId)) return
      recordedCallIdsRef.current.add(callId)

      const nowMs = Date.now()
      const startedMs = callStartTimeRef.current || nowMs
      const connectedMs = callConnectedTimeRef.current
      const isAnswered = connectedMs !== null
      const duration = isAnswered ? Math.max(1, Math.round((nowMs - connectedMs!) / 1000)) : 0
      const ringDuration = isAnswered
        ? Math.max(1, Math.round((connectedMs! - startedMs) / 1000))
        : Math.max(1, Math.round((nowMs - startedMs) / 1000))

      const direction = callDirectionRef.current
      const resolvedStatus = isAnswered
        ? 'answered'
        : overrideStatus === 'declined'
          ? 'declined'
          : direction === 'outgoing'
            ? 'no_answer'
            : 'missed'
      const reason =
        resolvedStatus === 'answered'
          ? undefined
          : resolvedStatus === 'declined'
            ? 'declined'
            : 'no_answer'

      const peerDefault =
        activeChannel === 'support'
          ? { portal: 'superadmin', name: 'TransHola Support', role: '1-on-1 Private Support' }
          : { portal: 'operator', name: 'Trip Dispatch', role: 'Platform-Mediated Dispatch' }

      const callerMeta =
        callCallerMetaRef.current ||
        (direction === 'outgoing'
          ? { portal, name: currentUser.name, role: currentUser.role }
          : peerDefault)
      const calleeMeta =
        callCalleeMetaRef.current ||
        (direction === 'outgoing'
          ? peerDefault
          : { portal, name: currentUser.name, role: currentUser.role })

      callStartTimeRef.current = null
      callConnectedTimeRef.current = null
      activeCallIdRef.current = ''

      const voipPayload: VoipCallData = {
        callId,
        status: resolvedStatus,
        duration,
        ringDuration,
        direction,
        callerPortal: callerMeta.portal,
        callerName: callerMeta.name,
        callerRole: callerMeta.role,
        calleePortal: calleeMeta.portal,
        calleeName: calleeMeta.name,
        calleeRole: calleeMeta.role,
        startedAt: new Date(startedMs).toISOString(),
        answeredAt: connectedMs ? new Date(connectedMs).toISOString() : null,
        endedAt: new Date(nowMs).toISOString(),
        type: 'voice',
        reason,
      }

      const durText = duration > 0 ? formatCallDuration(duration) : ''
      const plainText =
        resolvedStatus === 'answered'
          ? `📞 Voice call • Answered (${durText})`
          : resolvedStatus === 'declined'
            ? `📵 Voice call • Declined`
            : `📵 Voice call • ${resolvedStatus === 'no_answer' ? 'No answer' : 'Missed'}`

      const formattedMessage = `[VOIP_CALL]${JSON.stringify(voipPayload)}[/VOIP_CALL] ${plainText}`
      await persistAndSendMessage(formattedMessage)
    },
    [activeChannel, currentUser.name, currentUser.role, persistAndSendMessage, portal]
  )

  // Connect to Real-Time Chat & VoIP Engine WebSocket (:4080 / wss://<host>/ws/chat)
  useEffect(() => {
    if (!roomId) return
    let isDisposed = false
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let pingInterval: ReturnType<typeof setInterval> | null = null
    let reconnectDelay = 1500

    const siblingRoom =
      portal === 'client'
        ? activeChannel === 'support'
          ? channelSummaries.dispatch.roomId || tripMeta.bookingRef
          : channelSummaries.support.roomId || `${tripMeta.bookingRef}-SUPPORT`
        : ''

    const connectSocket = () => {
      if (isDisposed || typeof window === 'undefined') return
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      const isLocal =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      const wsBase =
        process.env.NEXT_PUBLIC_CHAT_WS_URL ||
        (isLocal
          ? 'ws://localhost:4080'
          : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`)

      const alsoWatchParam =
        siblingRoom && siblingRoom !== roomId
          ? `&alsoWatch=${encodeURIComponent(siblingRoom)}`
          : ''

      const wsUrl = `${wsBase}/ws/chat?roomId=${encodeURIComponent(
        roomId
      )}${alsoWatchParam}&userId=${encodeURIComponent(currentUser.id)}&name=${encodeURIComponent(
        currentUser.name
      )}&role=${encodeURIComponent(currentUser.role)}&portal=${portal}`

      try {
        const ws = new WebSocket(wsUrl)
        wsRef.current = ws

        ws.onopen = () => {
          if (isDisposed) return
          reconnectDelay = 1500
          setIsSocketConnected(true)
          if (pendingOutboundWsFramesRef.current.length > 0) {
            const frames = [...pendingOutboundWsFramesRef.current]
            pendingOutboundWsFramesRef.current = []
            frames.forEach((f) => {
              try { ws.send(f) } catch {}
            })
          }
          if (pingInterval) clearInterval(pingInterval)
          pingInterval = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'chat:ping' }))
            }
          }, 25000)
        }

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data)
            if (data.type === 'chat:pong') return

            if (data.type === 'chat:init' && data.activeCall && callStateRef.current === 'idle') {
              const ac = data.activeCall
              if (ac.fromUserId !== currentUser.id && ac.fromPortal !== portal) {
                const callRoom = ac.roomId || roomId
                const isCallSupport = String(callRoom).endsWith('-SUPPORT')
                activeCallRoomIdRef.current = callRoom
                pendingIceCandidatesRef.current = []
                callStartTimeRef.current = Date.now()
                callConnectedTimeRef.current = null
                callDirectionRef.current = 'incoming'
                setCallState('incoming_ringing')
                setCallRemoteParty({
                  name: isCallSupport ? 'TransHola 1-on-1 Support' : 'Trip Dispatch & Chauffeur',
                  role: isCallSupport ? 'Private Concierge Desk' : 'Verified Fleet Dispatch',
                  subtitle: `Trip #${tripMeta.bookingRef}`,
                })
              }
            }

            if (data.type === 'chat_message' || data.type === 'chat:message' || data.type === 'message') {
              const incoming = data.data || data.message || data
              const msgRoom = incoming.roomId || data.roomId || roomId
              const incomingPortal = String(incoming.senderPortal || '').toLowerCase()
              const isSelf =
                incomingPortal === portal ||
                (incoming.senderId && incoming.senderId === currentUser.id)
              const incomingText = incoming.text || incoming.message || ''
              const incomingTime = incoming.timestamp || incoming.created_at || new Date().toISOString()

              if (!isSelf && !String(incomingText).includes('[VOIP_CALL]')) {
                const cleanBody = String(incomingText).includes('[ATTACHMENT]')
                  ? '📎 Sent a file / screenshot attachment'
                  : String(incomingText).slice(0, 120)
                const isSupportMsg =
                  String(msgRoom).endsWith('-SUPPORT') || incomingPortal === 'superadmin'
                const senderTitle = isSupportMsg
                  ? 'TransHola Trip Support'
                  : 'Trip Dispatch Desk'
                playBackgroundSound('chat', {
                  dedupeKey: `chat:${incoming.id || `${msgRoom}:${String(incomingText).slice(0, 24)}`}`,
                  flashTitle: `New Message • Trip #${tripMeta.bookingRef || bookingId}`,
                  desktopNotification: {
                    title: `💬 ${senderTitle} • Trip #${tripMeta.bookingRef || bookingId}`,
                    body: cleanBody,
                    url: typeof window !== 'undefined' ? window.location.pathname : undefined,
                    tag: `cl-trip-chat-${msgRoom}`,
                  },
                })
              }

              // Update sibling channel summary & unread badge in 0ms without HTTP polling!
              if (msgRoom !== roomId) {
                if (siblingRoom && msgRoom === siblingRoom) {
                  const sibKey: TripChannelMode = activeChannel === 'support' ? 'dispatch' : 'support'
                  setChannelSummaries((prev) => ({
                    ...prev,
                    [sibKey]: {
                      ...prev[sibKey],
                      lastMessage: incomingText,
                      lastMessageTime: incomingTime,
                      unreadCount: isSelf ? prev[sibKey].unreadCount : (prev[sibKey].unreadCount || 0) + 1,
                    },
                  }))
                }
                return
              }

              const peerLabel =
                activeChannel === 'support' || incomingPortal === 'superadmin'
                  ? { sender: 'TransHola Trip Support', role: '1-on-1 Concierge Support' }
                  : { sender: 'Trip Dispatch Desk', role: 'Verified Fleet Dispatch' }

              setMessages((prev) => {
                if (prev.some((p) => p.id === incoming.id)) {
                  return prev.map((p) =>
                    p.id === incoming.id ? { ...p, status: incoming.status || p.status } : p
                  )
                }

                if (isSelf) {
                  const tsMs = new Date(incomingTime).getTime()
                  const matchIdx = prev.findIndex(
                    (p) =>
                      p.isMe &&
                      p.message === incomingText &&
                      Math.abs(new Date(p.created_at).getTime() - tsMs) < 5000
                  )
                  if (matchIdx !== -1) {
                    const next = [...prev]
                    next[matchIdx] = {
                      ...next[matchIdx],
                      id: incoming.id || next[matchIdx].id,
                      status: incoming.status || 'delivered',
                    }
                    return next
                  }
                }

                return [
                  ...prev,
                  {
                    id: incoming.id || `msg_${Date.now()}`,
                    roomId,
                    sender: isSelf ? 'You' : peerLabel.sender,
                    senderId: isSelf ? currentUser.id : null,
                    senderPortal: incomingPortal || 'superadmin',
                    role: isSelf ? currentUser.role : peerLabel.role,
                    message: incomingText,
                    isMe: isSelf,
                    status: incoming.status || 'delivered',
                    created_at: incomingTime,
                  },
                ]
              })

              setChannelSummaries((prev) => ({
                ...prev,
                [activeChannel]: {
                  ...prev[activeChannel],
                  lastMessage: incomingText,
                  lastMessageTime: incomingTime,
                  unreadCount: 0,
                },
              }))

              if (!isSelf && ws.readyState === WebSocket.OPEN && incoming.id) {
                const isTabVisible =
                  typeof document !== 'undefined' && !document.hidden && document.hasFocus()
                ws.send(
                  JSON.stringify({
                    type: 'chat:ack',
                    roomId,
                    messageId: incoming.id,
                    messageIds: [incoming.id],
                    status: isTabVisible ? 'viewed' : 'delivered',
                  })
                )
              }
            }

            if (data.type === 'chat:ack') {
              if (data.roomId && data.roomId !== roomId) return
              const ackIds: string[] = Array.isArray(data.messageIds)
                ? data.messageIds
                : data.messageId
                  ? [data.messageId]
                  : []
              const ackStatus = data.status === 'delivered' ? 'delivered' : 'viewed'
              const ackTs = data.timestamp || new Date().toISOString()
              setMessages((prev) =>
                prev.map((m) => {
                  if (!m.isMe) return m
                  if (ackIds.length > 0 && !ackIds.includes(m.id)) return m
                  if (ackStatus === 'delivered') {
                    if (m.status === 'viewed' || Boolean(m.viewed_at)) return m
                    return { ...m, status: 'delivered', received_at: m.received_at || ackTs }
                  }
                  return {
                    ...m,
                    status: 'viewed',
                    received_at: m.received_at || ackTs,
                    viewed_at: m.viewed_at || ackTs,
                  }
                })
              )
            }

            if (data.type === 'chat:typing') {
              if (data.roomId && data.roomId !== roomId) return
              if (data.portal !== portal && data.userId !== currentUser.id && data.isTyping) {
                setOtherUserTyping(
                  activeChannel === 'support' ? 'TransHola Support' : 'Trip Dispatch'
                )
                if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
                typingTimeoutRef.current = setTimeout(() => {
                  setOtherUserTyping(null)
                }, 3000)
              } else if (!data.isTyping) {
                setOtherUserTyping(null)
              }
            }

            if (data.type === 'call:initiate') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal && callStateRef.current === 'idle') {
                const callRoom = data.roomId || roomId
                const isCallSupport = String(callRoom).endsWith('-SUPPORT')
                activeCallRoomIdRef.current = callRoom
                activeCallIdRef.current = String(data.callId || `call_${Date.now()}`)
                callCallerMetaRef.current = {
                  portal: isCallSupport ? 'superadmin' : String(data.fromPortal || 'operator'),
                  name: isCallSupport ? 'TransHola Support' : 'Trip Dispatch',
                  role: isCallSupport ? 'Private Concierge Desk' : 'Verified Fleet Dispatch',
                }
                callCalleeMetaRef.current = {
                  portal,
                  name: currentUser.name,
                  role: currentUser.role,
                }
                pendingIceCandidatesRef.current = []
                callStartTimeRef.current = Date.now()
                callConnectedTimeRef.current = null
                callDirectionRef.current = 'incoming'
                setCallState('incoming_ringing')
                setCallRemoteParty({
                  name: isCallSupport
                    ? 'TransHola 1-on-1 Support'
                    : 'Trip Dispatch & Chauffeur',
                  role: isCallSupport
                    ? 'Private Concierge Desk'
                    : 'Verified Fleet Dispatch',
                  subtitle: `Trip #${tripMeta.bookingRef}`,
                })
                if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
                ringTimeoutRef.current = setTimeout(() => {
                  if (callStateRef.current === 'incoming_ringing') {
                    cleanupCall()
                    setCallState('idle')
                  }
                }, 48000)
              }
            }

            if (data.type === 'call:audio' && data.pcm) {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                voiceBridgeRef.current?.feedIncomingPacket(data.pcm, data.sr || 16000)
              }
              return
            }

            if (data.type === 'call:accept') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                const callRoom = data.roomId || activeCallRoomIdRef.current || roomId
                activeCallRoomIdRef.current = callRoom
                if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
                callConnectedTimeRef.current = Date.now()
                setCallState('connected')
                void (async () => {
                  await acquireAudioStream()
                  const pc = createPeerConnection(callRoom, currentUser.id)
                  launchVoiceRelayForRoom(callRoom)
                  try {
                    const offer = await pc.createOffer({ offerToReceiveAudio: true })
                    await pc.setLocalDescription(offer)
                    sendOrQueueWs({
                      type: 'webrtc:signal',
                      signalType: 'offer',
                      sdp: offer,
                      roomId: callRoom,
                      fromUserId: currentUser.id,
                      fromPortal: portal,
                    })
                  } catch {}
                })()
              }
            }

            if (data.type === 'call:reject') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
                if (data.callId) recordedCallIdsRef.current.add(String(data.callId))
                if (!data.callRecorded) {
                  recordVoipCall('declined')
                } else {
                  callStartTimeRef.current = null
                  callConnectedTimeRef.current = null
                  activeCallIdRef.current = ''
                }
                cleanupCall()
                setCallState('ended')
                setTimeout(() => setCallState('idle'), 1200)
              }
            }

            if (data.type === 'call:end') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
                if (data.callId) recordedCallIdsRef.current.add(String(data.callId))
                if (!data.callRecorded) {
                  recordVoipCall()
                } else {
                  callStartTimeRef.current = null
                  callConnectedTimeRef.current = null
                  activeCallIdRef.current = ''
                }
                cleanupCall()
                setCallState('ended')
                setTimeout(() => setCallState('idle'), 1200)
              }
            }

            if (data.type === 'webrtc:signal') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                const callRoom = data.roomId || activeCallRoomIdRef.current || roomId
                if (data.signalType === 'offer') {
                  void (async () => {
                    await acquireAudioStream()
                    const pc = pcRef.current || createPeerConnection(callRoom, currentUser.id)
                    if (!voiceBridgeRef.current) {
                      launchVoiceRelayForRoom(callRoom)
                    }
                    try {
                      await pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
                      await flushPendingIceCandidates(pc)
                      const answer = await pc.createAnswer()
                      await pc.setLocalDescription(answer)
                      sendOrQueueWs({
                        type: 'webrtc:signal',
                        signalType: 'answer',
                        sdp: answer,
                        roomId: callRoom,
                        fromUserId: currentUser.id,
                        fromPortal: portal,
                      })
                    } catch {}
                  })()
                } else if (data.signalType === 'answer') {
                  if (pcRef.current) {
                    const pc = pcRef.current
                    pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
                      .then(() => flushPendingIceCandidates(pc))
                      .catch(() => {})
                  }
                } else if (data.signalType === 'candidate' && data.candidate) {
                  if (pcRef.current && pcRef.current.remoteDescription) {
                    pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {})
                  } else {
                    pendingIceCandidatesRef.current.push(data.candidate)
                  }
                }
              }
            }
          } catch {}
        }

        ws.onclose = () => {
          if (pingInterval) {
            clearInterval(pingInterval)
            pingInterval = null
          }
          if (!isDisposed) {
            setIsSocketConnected(false)
            reconnectTimer = setTimeout(connectSocket, reconnectDelay)
            reconnectDelay = Math.min(15000, Math.round(reconnectDelay * 1.8))
          }
        }

        ws.onerror = () => {
          if (!isDisposed) setIsSocketConnected(false)
        }
      } catch {
        setIsSocketConnected(false)
      }
    }

    connectSocket()

    const handleWake = () => {
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        reconnectDelay = 1000
        connectSocket()
      } else if (
        wsRef.current.readyState === WebSocket.OPEN &&
        typeof document !== 'undefined' &&
        !document.hidden
      ) {
        const unreadPeerIds = messagesRef.current
          .filter((m) => !m.isMe && m.status !== 'viewed' && !m.viewed_at)
          .map((m) => m.id)
        if (unreadPeerIds.length > 0) {
          wsRef.current.send(
            JSON.stringify({
              type: 'chat:ack',
              roomId,
              messageIds: unreadPeerIds,
              status: 'viewed',
            })
          )
        }
      }
    }
    window.addEventListener('online', handleWake)
    window.addEventListener('focus', handleWake)
    document.addEventListener('visibilitychange', handleWake)

    return () => {
      isDisposed = true
      window.removeEventListener('online', handleWake)
      window.removeEventListener('focus', handleWake)
      document.removeEventListener('visibilitychange', handleWake)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (pingInterval) clearInterval(pingInterval)
      if (wsRef.current) {
        try {
          wsRef.current.close()
        } catch {}
      }
    }
  }, [
    roomId,
    activeChannel,
    channelSummaries.dispatch.roomId,
    channelSummaries.support.roomId,
    currentUser.id,
    currentUser.name,
    currentUser.role,
    portal,
    tripMeta.bookingRef,
    createPeerConnection,
    cleanupCall,
    recordVoipCall,
    flushPendingIceCandidates,
    sendOrQueueWs,
    launchVoiceRelayForRoom,
  ])

  const acquireAudioStream = async () => {
    let stream = localAudioStreamRef.current
    const hasLiveTrack = Boolean(
      stream && stream.getAudioTracks().some((t) => t.readyState === 'live')
    )
    if (!stream || !hasLiveTrack) {
      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          })
        }
      } catch {
        try {
          const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
          if (AudioContextClass) {
            const ctx = new AudioContextClass()
            const osc = ctx.createOscillator()
            const dst = ctx.createMediaStreamDestination()
            const gain = ctx.createGain()
            gain.gain.value = 0.001
            osc.connect(gain)
            gain.connect(dst)
            osc.start()
            stream = dst.stream
          }
        } catch {}
      }
      localAudioStreamRef.current = stream
    }
    return stream
  }

  const isSupportMode = portal === 'client' && activeChannel === 'support'

  const headerTitle = isSupportMode
    ? `TransHola Trip Support • Trip #${tripMeta.bookingRef}`
    : `Trip Dispatch & Chauffeur • Trip #${tripMeta.bookingRef}`

  const headerContactName = isSupportMode
    ? 'TransHola Concierge Desk'
    : tripMeta.driverFirstName
      ? `${tripMeta.driverFirstName} & Trip Dispatch`
      : 'Assigned Chauffeur & Dispatch'

  const headerContactRole = isSupportMode
    ? '1-on-1 Private Support'
    : 'Platform-Mediated Dispatch'

  const routeSummary = (() => {
    const p = (tripMeta.pickup || '').split(',')[0].trim()
    const d = (tripMeta.dropoff || '').split(',')[0].trim()
    return p && d ? `${p} ➔ ${d}` : ''
  })()

  const handleStartCall = useCallback(async () => {
    if (!roomId || callStateRef.current !== 'idle') return
    const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    activeCallIdRef.current = callId
    activeCallRoomIdRef.current = roomId
    callCallerMetaRef.current = {
      portal,
      name: currentUser.name,
      role: currentUser.role,
    }
    callCalleeMetaRef.current = {
      portal: isSupportMode ? 'superadmin' : 'operator',
      name: headerContactName,
      role: headerContactRole,
    }
    pendingIceCandidatesRef.current = []
    callStartTimeRef.current = Date.now()
    callConnectedTimeRef.current = null
    callDirectionRef.current = 'outgoing'

    try {
      await acquireAudioStream()
      setCallState('outgoing_ringing')
      setCallRemoteParty({
        name: headerContactName,
        role: headerContactRole,
        subtitle: `Trip #${tripMeta.bookingRef}${routeSummary ? ` • ${routeSummary}` : ''}`,
      })

      sendOrQueueWs({
        type: 'call:initiate',
        callId,
        roomId,
        callerName: `${currentUser.name} (Trip #${tripMeta.bookingRef})`,
        role: currentUser.role,
        fromUserId: currentUser.id,
        fromPortal: portal,
      })

      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
      ringTimeoutRef.current = setTimeout(() => {
        if (callStateRef.current === 'outgoing_ringing') {
          recordVoipCall('no_answer')
          sendOrQueueWs({
            type: 'call:end',
            callId,
            callRecorded: true,
            roomId,
            fromUserId: currentUser.id,
            fromPortal: portal,
          })
          cleanupCall()
          setCallState('idle')
        }
      }, 45000)
    } catch {
      recordVoipCall('no_answer')
      cleanupCall()
      setCallState('idle')
    }
  }, [
    roomId,
    isSupportMode,
    headerContactName,
    headerContactRole,
    tripMeta.bookingRef,
    routeSummary,
    currentUser.name,
    currentUser.role,
    currentUser.id,
    portal,
    recordVoipCall,
    cleanupCall,
    sendOrQueueWs,
  ])

  useEffect(() => {
    if (autoStartVoipSignal > 0 && autoStartVoipSignal !== lastAutoVoipRef.current) {
      lastAutoVoipRef.current = autoStartVoipSignal
      handleStartCall()
    }
  }, [autoStartVoipSignal, handleStartCall])

  const handleAcceptCall = async () => {
    const targetRoom = activeCallRoomIdRef.current || roomId
    activeCallRoomIdRef.current = targetRoom
    if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
    callConnectedTimeRef.current = Date.now()
    callDirectionRef.current = 'incoming'
    try {
      await acquireAudioStream()
      createPeerConnection(targetRoom, currentUser.id)
      launchVoiceRelayForRoom(targetRoom)
      setCallState('connected')
      sendOrQueueWs({
        type: 'call:accept',
        roomId: targetRoom,
        fromUserId: currentUser.id,
        fromPortal: portal,
      })
    } catch {
      recordVoipCall('missed')
      cleanupCall()
      setCallState('idle')
    }
  }

  const handleRejectCall = () => {
    const targetRoom = activeCallRoomIdRef.current || roomId
    const callId = activeCallIdRef.current
    recordVoipCall('declined')
    sendOrQueueWs({
      type: 'call:reject',
      callId,
      callRecorded: true,
      roomId: targetRoom,
      fromUserId: currentUser.id,
      fromPortal: portal,
    })
    cleanupCall()
    setCallState('idle')
  }

  const handleEndCall = () => {
    const targetRoom = activeCallRoomIdRef.current || roomId
    const callId = activeCallIdRef.current
    recordVoipCall()
    sendOrQueueWs({
      type: 'call:end',
      callId,
      callRecorded: true,
      roomId: targetRoom,
      fromUserId: currentUser.id,
      fromPortal: portal,
    })
    cleanupCall()
    setCallState('ended')
    setTimeout(() => setCallState('idle'), 1200)
  }

  const handleToggleMute = () => {
    const nextMuted = !isCallMuted
    if (localAudioStreamRef.current) {
      localAudioStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted
      })
    }
    voiceBridgeRef.current?.setMuted(nextMuted)
    setIsCallMuted(nextMuted)
  }

  const handleToggleSpeaker = () => {
    const nextSpeaker = !isCallSpeakerOn
    voiceBridgeRef.current?.setSpeakerOn(nextSpeaker)
    setIsCallSpeakerOn(nextSpeaker)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputMessage(e.target.value)
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      if (!isTyping) {
        setIsTyping(true)
        wsRef.current.send(
          JSON.stringify({
            type: 'chat:typing',
            roomId,
            name: currentUser.name,
            isTyping: true,
          })
        )
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => {
        setIsTyping(false)
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'chat:typing',
              roomId,
              name: currentUser.name,
              isTyping: false,
            })
          )
        }
      }, 1500)
    }
  }

  const attachFileObject = useCallback(async (file?: File | null) => {
    if (!file) return
    setAttachmentError(null)
    setIsPreparingAttachment(true)
    const { attachment, error } = await prepareChatAttachmentFile(file)
    setIsPreparingAttachment(false)
    if (error || !attachment) {
      setAttachmentError(error || 'Unable to attach file.')
      return
    }
    setPendingAttachment(attachment)
  }, [])

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    await attachFileObject(file)
  }

  const handleComposerPaste = async (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (item.kind === 'file') {
        const file = item.getAsFile()
        if (file) {
          e.preventDefault()
          await attachFileObject(file)
          return
        }
      }
    }
  }

  const handleSendSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const text = inputMessage.trim()
    if ((!text && !pendingAttachment) || isSending || isPreparingAttachment) return
    const outbound = encodeChatAttachmentMessage(pendingAttachment, text)
    setInputMessage('')
    setPendingAttachment(null)
    setAttachmentError(null)
    setIsTyping(false)
    setIsSending(true)
    await persistAndSendMessage(outbound)
    setIsSending(false)
  }

  const handleSharePickupPin = async () => {
    const locNote = `📍 Trip #${tripMeta.bookingRef} Pickup Point: ${tripMeta.pickup}`
    await persistAndSendMessage(locNote)
  }

  const handleDownloadTranscript = () => {
    const lines = [
      `TRANSHOLA PLATFORM-MEDIATED TRIP TRANSCRIPT`,
      `Trip Reference: #${tripMeta.bookingRef}`,
      `Channel: ${isSupportMode ? '1-on-1 TransHola Trip Support' : 'Trip Dispatch & Chauffeur'}`,
      `Route: ${tripMeta.pickup} -> ${tripMeta.dropoff}`,
      `Exported At: ${new Date().toISOString()}`,
      `------------------------------------------------------------`,
      ...messages.map((m) => {
        const parsed = parseChatAttachment(m.message)
        const body = parsed.attachment
          ? `[Attachment: ${parsed.attachment.name}] ${parsed.cleanText}`.trim()
          : m.message
        return `[${new Date(m.created_at).toISOString()}] ${m.sender} (${m.role}): ${body}`
      }),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `TransHola-Trip-${tripMeta.bookingRef}-${activeChannel}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        if (!isDraggingFile) setIsDraggingFile(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setIsDraggingFile(false)
        const file = e.dataTransfer?.files?.[0]
        if (file) void attachFileObject(file)
      }}
      className={`bg-card border rounded-3xl shadow-sm flex overflow-hidden relative ${
        isDraggingFile ? 'border-emerald-500 ring-2 ring-emerald-500/25' : 'border-border/70'
      } ${compact ? 'flex-col h-[540px]' : 'flex-col lg:flex-row lg:h-[670px]'}`}
    >
      {/* ── LEFT PANE: CLEAR 2-CHANNEL SELECTOR ON THE SAME PAGE (CLIENT FULL VIEW) ── */}
      {portal === 'client' && !compact && (
        <aside className="w-full lg:w-80 xl:w-88 border-b lg:border-b-0 lg:border-r border-border/60 bg-muted/20 flex flex-col shrink-0">
          <div className="p-4 border-b border-border/60 bg-card">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-foreground">
                Trip Channels
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/60">
                #{tripMeta.bookingRef}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Choose who you want to message or call for this booking:
            </p>
          </div>

          <div className="p-3 space-y-2.5 flex-1">
            {/* CHANNEL 1: TRIP DISPATCH & CHAUFFEUR */}
            <button
              type="button"
              onClick={() => handleSelectChannel('dispatch')}
              className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                activeChannel === 'dispatch'
                  ? 'bg-emerald-500/10 border-emerald-500/40 shadow-xs ring-1 ring-emerald-500/20'
                  : 'bg-card hover:bg-muted/50 border-border/60'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 relative ${
                  activeChannel === 'dispatch'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                }`}
              >
                <CarFront className="w-4.5 h-4.5" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-card absolute -bottom-0.5 -right-0.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-foreground truncate">
                    Chauffeur &amp; Dispatch
                  </span>
                  {channelSummaries.dispatch.unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black leading-none">
                      {channelSummaries.dispatch.unreadCount}
                    </span>
                  )}
                </div>
                <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Trip Dispatch
                </span>
                <p className="text-[11px] text-muted-foreground mt-1.5 line-clamp-2 leading-snug">
                  {renderSnippetText(
                    channelSummaries.dispatch.lastMessage,
                    'Coordinate pickup, stops, luggage & arrival'
                  )}
                </p>
              </div>
            </button>

            {/* CHANNEL 2: 1-ON-1 TRANSHOLA TRIP SUPPORT */}
            <button
              type="button"
              onClick={() => handleSelectChannel('support')}
              className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                activeChannel === 'support'
                  ? 'bg-blue-500/10 border-blue-500/40 shadow-xs ring-1 ring-blue-500/20'
                  : 'bg-card hover:bg-muted/50 border-border/60'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 relative ${
                  activeChannel === 'support'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20'
                }`}
              >
                <Headset className="w-4.5 h-4.5" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-card absolute -bottom-0.5 -right-0.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-foreground truncate">
                    TransHola Support
                  </span>
                  {channelSummaries.support.unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black leading-none">
                      {channelSummaries.support.unreadCount}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-700 dark:text-blue-300">
                  <Lock className="w-2.5 h-2.5" />
                  1-on-1 Private Support
                </span>
                <p className="text-[11px] text-muted-foreground mt-1.5 line-clamp-2 leading-snug">
                  {renderSnippetText(
                    channelSummaries.support.lastMessage,
                    'Direct 1-to-1 help with TransHola (hidden from operator)'
                  )}
                </p>
              </div>
            </button>
          </div>

          {/* Privacy Protection Note (Replaces Contracting Entity / PII Exposure) */}
          <div className="p-3.5 m-3 mt-0 rounded-2xl bg-card border border-border/70 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-foreground">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Protected Platform Connection</span>
            </div>
            <p className="text-[10.5px] text-muted-foreground leading-relaxed">
              Your personal phone, email, and billing details stay completely hidden. Connect anytime via encrypted chat or HD VoIP call.
            </p>
          </div>
        </aside>
      )}

      {/* ── RIGHT PANE: ACTIVE CONVERSATION & WEBRTC VOIP STAGE ── */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Compact 2-Channel Segmented Switcher (Floating Widget Mode) */}
        {portal === 'client' && compact && (
          <div className="p-2 bg-muted/40 border-b border-border/60 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectChannel('dispatch')}
              className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeChannel === 'dispatch'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <CarFront className="w-3.5 h-3.5" />
              <span>Trip Dispatch</span>
              {channelSummaries.dispatch.unreadCount > 0 && (
                <span className="px-1.5 rounded-full bg-white/25 text-[10px]">
                  {channelSummaries.dispatch.unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleSelectChannel('support')}
              className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeChannel === 'support'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Headset className="w-3.5 h-3.5" />
              <span>1-on-1 Support</span>
              {channelSummaries.support.unreadCount > 0 && (
                <span className="px-1.5 rounded-full bg-white/25 text-[10px]">
                  {channelSummaries.support.unreadCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Channel Top Header */}
        <div className="p-3.5 sm:p-4 border-b border-border/60 bg-card flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className={`w-10 h-10 rounded-xl font-bold flex items-center justify-center text-xs shrink-0 relative border ${
                isSupportMode
                  ? 'bg-blue-500/10 border-blue-500/25 text-blue-700 dark:text-blue-400'
                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {isSupportMode ? <Headset className="w-4.5 h-4.5" /> : <CarFront className="w-4.5 h-4.5" />}
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-card absolute -bottom-0.5 -right-0.5" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-foreground truncate">{headerTitle}</h2>

                {!compact && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-2xs ${
                      isSupportMode
                        ? 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    }`}
                  >
                    {isSupportMode ? <Lock className="w-2.5 h-2.5" /> : <ShieldCheck className="w-3 h-3" />}
                    <span>{isSupportMode ? '1-ON-1 PRIVATE SUPPORT' : 'TRIP DISPATCH'}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground truncate mt-1">
                <span className="font-semibold text-foreground/90 flex items-center gap-1 shrink-0">
                  <UserCheck className={`w-3.5 h-3.5 ${isSupportMode ? 'text-blue-600' : 'text-emerald-600'}`} />
                  {headerContactName}
                </span>
                {!compact && routeSummary && (
                  <>
                    <span className="text-muted-foreground/40">•</span>
                    <span className="truncate">{routeSummary}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Status & VoIP Call Cluster */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                isSocketConnected
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isSocketConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              <span>{isSocketConnected ? 'Live Connected' : 'Syncing'}</span>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleStartCall}
              disabled={callState !== 'idle'}
              title={`Start Secure VoIP Voice Call (${headerContactName})`}
              className={`rounded-xl h-9 px-3 transition-all font-bold text-xs gap-1.5 cursor-pointer disabled:opacity-40 ${
                isSupportMode
                  ? 'border-blue-500/40 bg-blue-500/10 hover:bg-blue-600 hover:text-white hover:border-blue-600 text-blue-700 dark:text-blue-400'
                  : 'border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-emerald-700 dark:text-emerald-400'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>VoIP Call</span>
            </Button>

            {!compact && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={handleDownloadTranscript}
                title="Download Channel Transcript"
                className="rounded-xl w-9 h-9 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Download className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Message Feed */}
        <div className="flex-1 p-4 md:p-6 overflow-y-auto space-y-4 bg-muted/10">
          <div className="flex justify-center my-1">
            <div
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-medium ${
                isSupportMode
                  ? 'bg-blue-50/80 border-blue-200/80 text-blue-800 dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-300'
                  : 'bg-muted/80 border-border/50 text-muted-foreground'
              }`}
            >
              {isSupportMode ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>
                    Private 1-on-1 Support with TransHola Concierge • Not visible to fleet operator
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    TransHola Platform Connection • Personal contact details hidden for your privacy
                  </span>
                </>
              )}
            </div>
          </div>

          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-60 text-center p-6 text-muted-foreground">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-3 ${
                  isSupportMode
                    ? 'bg-blue-500/10 border-blue-500/20 text-blue-600'
                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                }`}
              >
                {isSupportMode ? <Headset className="w-6 h-6" /> : <MessageSquare className="w-6 h-6" />}
              </div>
              <p className="text-sm font-semibold text-foreground">
                {isSupportMode
                  ? `1-on-1 TransHola Support for Trip #${tripMeta.bookingRef}`
                  : `Chauffeur & Dispatch Channel for Trip #${tripMeta.bookingRef}`}
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm leading-relaxed">
                {isSupportMode
                  ? 'Need billing, itinerary changes, or private concierge assistance? Message or VoIP call TransHola Support directly here.'
                  : 'Coordinate pickup timing, terminal gates, luggage, or stops directly with your assigned trip dispatch without sharing your phone number.'}
              </p>
            </div>
          ) : (
            dedupeAndEnrichVoipMessages(messages, {
              getText: (item) => item.message,
              getCreatedAt: (item) => item.created_at,
              getSender: (item) => item.sender,
              getRole: (item) => item.role,
              getSenderPortal: (item) => item.senderPortal,
              setText: (item, nextText) => ({ ...item, message: nextText }),
            }).map((m, idx) => {
              const voipData = parseVoipCall(m.message)
              if (voipData) {
                return (
                  <EnterpriseCallHistoryCard
                    key={m.id || idx}
                    data={voipData}
                    timestamp={m.created_at}
                    viewerPortal={portal}
                    messageSender={m.sender}
                    messageRole={m.role}
                    messageSenderPortal={m.senderPortal}
                    counterpartyFallbackName={headerContactName}
                    onCallBack={handleStartCall}
                    disabled={callState !== 'idle'}
                  />
                )
              }

              const isMe = m.isMe
              const { attachment: parsedAttachment, cleanText: displayMessage } = parseChatAttachment(m.message)
              const hasRedaction =
                displayMessage.includes('[REDACTED_PHONE]') ||
                displayMessage.includes('[REDACTED_CARD]') ||
                displayMessage.includes('[REDACTED_EMAIL]')

              return (
                <div
                  key={m.id || idx}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`flex items-center gap-1.5 mb-1 px-1 text-[11px] text-muted-foreground ${
                      isMe ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    <span className="font-semibold text-foreground/90">{m.sender}</span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                        isMe
                          ? isSupportMode
                            ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                          : 'bg-primary/10 text-primary border-primary/20'
                      }`}
                    >
                      {m.role}
                    </span>
                    <span>•</span>
                    <span className="font-mono text-[10px]">
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div
                    className={`p-3.5 rounded-2xl max-w-[85%] md:max-w-[72%] text-xs leading-relaxed shadow-sm break-words ${
                      isMe
                        ? isSupportMode
                          ? 'bg-gradient-to-r from-blue-600 to-indigo-700 text-white rounded-tr-xs'
                          : 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-tr-xs'
                        : 'bg-card border border-border text-foreground rounded-tl-xs'
                    }`}
                  >
                    {parsedAttachment?.dataUrl && (
                      parsedAttachment.isImage ? (
                        <div className="mb-2">
                          <button
                            type="button"
                            onClick={() => setLightboxAttachment(parsedAttachment)}
                            className="block text-left group cursor-pointer"
                          >
                            <img
                              src={parsedAttachment.dataUrl}
                              alt={parsedAttachment.name}
                              className="max-w-[260px] max-h-[190px] rounded-xl object-cover border border-white/20 shadow-xs group-hover:opacity-95 transition-opacity"
                            />
                          </button>
                          <div className="flex items-center justify-between gap-2 mt-1 text-[10px] opacity-85">
                            <span className="truncate max-w-[180px]">{parsedAttachment.name}</span>
                            <a
                              href={parsedAttachment.dataUrl}
                              download={parsedAttachment.name || 'image.jpg'}
                              className="underline font-semibold shrink-0"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      ) : (
                        <a
                          href={parsedAttachment.dataUrl}
                          download={parsedAttachment.name || 'attachment'}
                          className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl mb-2 border text-[11px] font-semibold transition-colors ${
                            isMe
                              ? 'bg-white/15 hover:bg-white/25 border-white/25 text-white'
                              : 'bg-muted/70 hover:bg-muted border-border text-foreground'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 shrink-0" />
                            <div className="min-w-0">
                              <p className="truncate">{parsedAttachment.name}</p>
                              {parsedAttachment.size ? (
                                <p className="text-[9px] opacity-75 font-mono">
                                  {formatAttachmentSize(parsedAttachment.size)}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          <Download className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        </a>
                      )
                    )}
                    {displayMessage ? <p>{displayMessage}</p> : null}

                    {hasRedaction && (
                      <div
                        className={`flex items-center gap-1 text-[10px] mt-1.5 pt-1.5 border-t ${
                          isMe
                            ? 'border-white/20 text-white/80'
                            : 'border-border text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>Direct contact info automatically hidden by platform protection</span>
                      </div>
                    )}
                  </div>

                  {!isMe && Array.isArray((m as any).metadata?.quickReplies) && (m as any).metadata.quickReplies.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 px-1">
                      {(m as any).metadata.quickReplies.map((qr: any, qIdx: number) => (
                        <button
                          key={qIdx}
                          type="button"
                          disabled={isSending}
                          onClick={() => persistAndSendMessage(String(qr.replyText || qr.label))}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer shadow-2xs ${
                            qr.tone === 'amber'
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700'
                              : 'bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700'
                          }`}
                        >
                          {qr.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {isMe && (
                    <div className="flex items-center gap-1 mt-1 text-[10px] text-muted-foreground px-1">
                      <RealtimeMessageStatusPill
                        status={m.status}
                        receivedAt={m.received_at}
                        viewedAt={m.viewed_at}
                        onRetry={() => persistAndSendMessage(m.message, m.id)}
                      />
                    </div>
                  )}
                </div>
              )
            })
          )}

          {otherUserTyping && (
            <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-card border border-border/70 w-fit text-xs text-muted-foreground shadow-sm animate-pulse">
              <span className="font-medium text-foreground">{otherUserTyping}</span> is typing
              <span className="flex gap-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.4s]" />
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Composer Bar */}
        <div className="p-3 md:p-4 bg-card border-t border-border/60 space-y-2">
          {attachmentError && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-600 dark:text-rose-400 font-medium">
              <span>{attachmentError}</span>
              <button
                type="button"
                onClick={() => setAttachmentError(null)}
                className="hover:opacity-75 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {pendingAttachment && (
            <div
              className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border ${
                isSupportMode
                  ? 'bg-blue-500/10 border-blue-500/30'
                  : 'bg-emerald-500/10 border-emerald-500/30'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {pendingAttachment.isImage ? (
                  <img
                    src={pendingAttachment.dataUrl}
                    alt={pendingAttachment.name}
                    className="w-10 h-10 rounded-lg object-cover border border-border shrink-0"
                  />
                ) : (
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isSupportMode
                        ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300'
                        : 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground truncate">{pendingAttachment.name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {pendingAttachment.isImage ? 'Image ready to send' : 'Document ready to send'}
                    {pendingAttachment.size ? ` • ${formatAttachmentSize(pendingAttachment.size)}` : ''}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setPendingAttachment(null)}
                className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                title="Remove attachment"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}

          <form onSubmit={handleSendSubmit} className="flex items-center gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={CHAT_FILE_ACCEPT}
              onChange={handleFileInputChange}
              className="hidden"
            />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={isPreparingAttachment || isSending}
              title="Attach Image, Screenshot, PDF, or Document"
              className="rounded-xl w-9 h-9 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {isPreparingAttachment ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleSharePickupPin}
              title="Send Pickup Location Note"
              className="rounded-xl w-9 h-9 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <MapPin className="w-4 h-4" />
            </Button>

            <ChatEmojiPicker
              accent={isSupportMode ? 'blue' : 'emerald'}
              onSelectEmoji={(emoji) =>
                insertEmojiAtInputCursor(
                  composerInputRef.current,
                  inputMessage,
                  emoji,
                  setInputMessage
                )
              }
            />

            <Input
              ref={composerInputRef}
              type="text"
              value={inputMessage}
              onChange={handleInputChange}
              onPaste={handleComposerPaste}
              placeholder={
                pendingAttachment
                  ? 'Add an optional caption or press Send...'
                  : isSupportMode
                  ? `Message TransHola 1-on-1 Support • Emoji, attach, or paste files...`
                  : `Message Chauffeur & Trip Dispatch • Emoji, attach, or paste files...`
              }
              className="flex-1 text-xs rounded-xl bg-background border-border/70 h-10 px-3.5"
            />

            <Button
              type="submit"
              disabled={(!inputMessage.trim() && !pendingAttachment) || isSending || isPreparingAttachment}
              className={`text-white rounded-xl h-10 px-4 font-semibold text-xs shrink-0 shadow-sm flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer ${
                isSupportMode
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </Button>
          </form>
        </div>

        {/* Fullscreen Image Attachment Lightbox */}
        {lightboxAttachment && (
          <div
            onClick={() => setLightboxAttachment(null)}
            className="fixed inset-0 z-[2000] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] bg-card rounded-2xl border border-border p-3 shadow-2xl flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-4 px-1">
                <span className="text-xs font-bold text-foreground truncate">
                  {lightboxAttachment.name}
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={lightboxAttachment.dataUrl}
                    download={lightboxAttachment.name || 'attachment.jpg'}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setLightboxAttachment(null)}
                    className="h-7 w-7 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <img
                src={lightboxAttachment.dataUrl}
                alt={lightboxAttachment.name}
                className="max-h-[80vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        )}
      </div>

      {/* WebRTC VoIP HD Voice Overlay */}
      <VoIPCallOverlay
        callState={callState}
        remotePartyName={callRemoteParty.name}
        remotePartyRole={callRemoteParty.role}
        remotePartySubtitle={callRemoteParty.subtitle}
        isMuted={isCallMuted}
        isSpeakerOn={isCallSpeakerOn}
        remoteStream={remoteStream}
        audioLevels={audioLevels}
        onAcceptCall={handleAcceptCall}
        onRejectCall={handleRejectCall}
        onEndCall={handleEndCall}
        onToggleMute={handleToggleMute}
        onToggleSpeaker={handleToggleSpeaker}
      />
    </div>
  )
}
