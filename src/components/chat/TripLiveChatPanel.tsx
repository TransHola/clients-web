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
  Building2,
  UserCheck,
  Paperclip,
  Download,
  MapPin,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VoIPCallOverlay, CallState } from '@/components/chat/VoIPCallOverlay'

export interface VoipCallData {
  status: 'completed' | 'missed' | 'declined' | 'unanswered' | 'busy'
  duration: number
  direction: 'outgoing' | 'incoming'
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
  if (text.includes('Voice call • Completed') || text.includes('Voice Call • Completed') || text.includes('Voice Call (')) {
    const durMatch = text.match(/\((\d+)m\s*(\d+)s\)/) || text.match(/\((\d+)s\)/)
    const secs = durMatch
      ? durMatch[2]
        ? parseInt(durMatch[1], 10) * 60 + parseInt(durMatch[2], 10)
        : parseInt(durMatch[1], 10)
      : 45
    return { status: 'completed', duration: secs, direction: 'outgoing', type: 'voice' }
  }
  return null
}

export function formatCallDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0 sec'
  if (seconds < 60) return `${seconds} sec`
  const mins = Math.floor(seconds / 60)
  const rem = seconds % 60
  if (mins < 60) return rem > 0 ? `${mins} min, ${rem} sec` : `${mins} min`
  const hrs = Math.floor(mins / 60)
  const remMins = mins % 60
  return `${hrs} hr, ${remMins} min`
}

function WhatsAppCallCard({
  data,
  timestamp,
  onCallBack,
  disabled,
}: {
  data: VoipCallData
  timestamp: string
  onCallBack: () => void
  disabled?: boolean
}) {
  const isCompleted = data.status === 'completed'
  const durationText = formatCallDuration(data.duration)

  return (
    <div className="flex justify-center my-3 w-full animate-in fade-in zoom-in-95 duration-200">
      <div
        className={`p-3.5 rounded-2xl border max-w-sm w-full shadow-xs flex items-center justify-between gap-3 ${
          isCompleted
            ? 'bg-card border-border/80 text-foreground'
            : 'bg-rose-50/80 border-rose-200/90 text-rose-950 dark:bg-rose-950/25 dark:border-rose-900/50 dark:text-rose-200'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-2xs ${
              isCompleted
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
            }`}
          >
            {isCompleted ? <PhoneCall className="w-4 h-4" /> : <PhoneOff className="w-4 h-4" />}
          </div>

          <div className="min-w-0">
            <h4 className="text-xs font-bold truncate">
              {isCompleted ? 'Voice call' : 'Missed voice call'}
            </h4>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                  isCompleted ? 'text-muted-foreground' : 'text-rose-600 dark:text-rose-400 font-semibold'
                }`}
              >
                {data.direction === 'outgoing' ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : (
                  <ArrowDownLeft className="w-3 h-3" />
                )}
                {data.direction === 'outgoing' ? 'Outgoing' : isCompleted ? 'Incoming' : 'Missed'}
              </span>
              <span>•</span>
              <span className="font-mono text-[10px]">
                {new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
              {isCompleted && data.duration > 0 && (
                <>
                  <span>•</span>
                  <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {durationText}
                  </span>
                </>
              )}
              {!isCompleted && (
                <>
                  <span>•</span>
                  <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                    {data.reason === 'declined' ? 'Declined' : 'No answer'}
                  </span>
                </>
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
          className={`rounded-xl h-8 px-2.5 text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
            isCompleted
              ? 'border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 text-emerald-600 dark:border-emerald-800 dark:hover:bg-emerald-950/40'
              : 'border-rose-200 hover:bg-rose-100/70 hover:text-rose-800 text-rose-600 dark:border-rose-800 dark:hover:bg-rose-950/40'
          }`}
        >
          <PhoneCall className="w-3.5 h-3.5 mr-1" />
          <span>{isCompleted ? 'Call again' : 'Call back'}</span>
        </Button>
      </div>
    </div>
  )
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
  operatorName,
  driverName,
  clientName,
  compact = false,
  autoStartVoipSignal = 0,
  onContextResolved,
}: TripLiveChatPanelProps) {
  const [roomId, setRoomId] = useState<string>(bookingRef || bookingId)
  const [messages, setMessages] = useState<TripChatMessageItem[]>([])
  const [inputMessage, setInputMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isSocketConnected, setIsSocketConnected] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [otherUserTyping, setOtherUserTyping] = useState<string | null>(null)
  const [currentUser, setCurrentUser] = useState<{
    id: string
    name: string
    email?: string
    phone?: string
    company?: string
    role: string
    portal: 'client' | 'operator'
  }>({
    id: `${portal}_user`,
    name: portal === 'client' ? (clientName || 'Corporate Client') : (operatorName || 'Fleet Dispatch'),
    role: portal === 'client' ? 'Corporate Client' : 'Fleet Operator',
    portal,
  })
  const [tripMeta, setTripMeta] = useState<{
    bookingRef: string
    country: string
    countryFlag: string
    region: string
    pickup: string
    dropoff: string
    operatorName: string | null
    driverName: string | null
    driverRole: string
    clientName?: string | null
  }>({
    bookingRef: bookingRef || bookingId,
    country: 'United Arab Emirates',
    countryFlag: '🇦🇪',
    region: 'Abu Dhabi',
    pickup: pickupLocation || 'Scheduled Origin',
    dropoff: dropoffLocation || 'Scheduled Destination',
    operatorName: operatorName || null,
    driverName: driverName || null,
    driverRole: driverName ? 'Assigned Chauffeur' : operatorName ? 'Assigned Fleet Operator' : '24/7 Operations & Dispatch Desk',
    clientName: clientName || null,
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

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localAudioStreamRef = useRef<MediaStream | null>(null)
  const callStartTimeRef = useRef<number | null>(null)
  const callConnectedTimeRef = useRef<number | null>(null)
  const callDirectionRef = useRef<'outgoing' | 'incoming'>('outgoing')
  const wsRef = useRef<WebSocket | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAutoVoipRef = useRef<number>(0)

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages.length, otherUserTyping, scrollToBottom])

  const loadTripChat = useCallback(async () => {
    if (!bookingId) return
    try {
      const res = await fetch(`/api/trip-chat?bookingId=${encodeURIComponent(bookingId)}`, {
        credentials: 'include',
        cache: 'no-store',
      })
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
      if (Array.isArray(json?.messages)) {
        setMessages((prev) => {
          const serverMsgs: TripChatMessageItem[] = json.messages
          if (prev.length === 0) return serverMsgs
          const byId = new Map<string, TripChatMessageItem>()
          for (const m of serverMsgs) byId.set(m.id, m)
          // Preserve any brand-new optimistic messages (<5s old) not yet returned
          for (const p of prev) {
            if (!byId.has(p.id) && Date.now() - new Date(p.created_at).getTime() < 5000) {
              byId.set(p.id, p)
            }
          }
          return Array.from(byId.values()).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          )
        })
      }
      if (onContextResolved && json?.currentUser && json?.tripContext) {
        onContextResolved({
          currentUser: json.currentUser,
          tripContext: json.tripContext,
          unreadCount: 0,
        })
      }
    } catch {}
  }, [bookingId, onContextResolved])

  // Initial load + lightweight resilient sync
  useEffect(() => {
    loadTripChat()
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadTripChat()
      }
    }, 4500)
    return () => clearInterval(timer)
  }, [loadTripChat])

  // Cleanup WebRTC streams
  const cleanupCall = useCallback(() => {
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
    setIsCallMuted(false)
  }, [])

  const createPeerConnection = useCallback(
    (activeRoom: string, myUserId: string) => {
      if (pcRef.current) {
        try {
          pcRef.current.close()
        } catch {}
      }

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      })

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setRemoteStream(event.streams[0])
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'webrtc:signal',
              signalType: 'candidate',
              candidate: event.candidate,
              roomId: activeRoom,
              fromUserId: myUserId,
              fromPortal: portal,
            })
          )
        }
      }

      if (localAudioStreamRef.current) {
        localAudioStreamRef.current.getAudioTracks().forEach((track) => {
          pc.addTrack(track, localAudioStreamRef.current!)
        })
      }

      pcRef.current = pc
      return pc
    },
    [portal]
  )

  const persistAndSendMessage = useCallback(
    async (rawText: string, explicitId?: string) => {
      const text = rawText.trim()
      if (!text || !bookingId) return
      const msgId = explicitId || crypto.randomUUID()
      const nowIso = new Date().toISOString()

      const optimistic: TripChatMessageItem = {
        id: msgId,
        roomId,
        sender: currentUser.name,
        senderId: currentUser.id,
        senderPortal: portal,
        role: currentUser.role,
        message: text,
        isMe: true,
        status: 'sent',
        created_at: nowIso,
      }
      setMessages((prev) => (prev.some((m) => m.id === msgId) ? prev : [...prev, optimistic]))

      try {
        const res = await fetch('/api/trip-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            id: msgId,
            bookingId,
            message: text,
          }),
        })
        if (res.ok) {
          const json = await res.json()
          if (json?.roomId) setRoomId(json.roomId)
          if (json?.message) {
            setMessages((prev) =>
              prev.map((m) => (m.id === msgId ? { ...m, ...json.message, isMe: true } : m))
            )
          }
        }
      } catch {}
    },
    [bookingId, currentUser.id, currentUser.name, currentUser.role, portal, roomId]
  )

  const recordVoipCall = useCallback(
    async (overrideStatus?: 'completed' | 'missed' | 'declined') => {
      const isAnswered = callConnectedTimeRef.current !== null
      const duration = isAnswered
        ? Math.max(1, Math.round((Date.now() - callConnectedTimeRef.current!) / 1000))
        : 0

      const status = overrideStatus || (isAnswered ? 'completed' : 'missed')
      const direction = callDirectionRef.current
      const reason = status === 'completed' ? undefined : status === 'declined' ? 'declined' : 'no_answer'

      callStartTimeRef.current = null
      callConnectedTimeRef.current = null

      const voipPayload: VoipCallData = {
        status,
        duration,
        direction,
        type: 'voice',
        reason,
      }

      const durText = duration > 0 ? formatCallDuration(duration) : ''
      const plainText =
        status === 'completed'
          ? `📞 Voice call • Completed (${durText})`
          : `📵 Missed voice call • ${reason === 'declined' ? 'Declined' : 'No answer'}`

      const formattedMessage = `[VOIP_CALL]${JSON.stringify(voipPayload)}[/VOIP_CALL] ${plainText}`
      await persistAndSendMessage(formattedMessage)
    },
    [persistAndSendMessage]
  )

  // Connect to Real-Time Chat & VoIP Engine WebSocket (:4080 / wss://<host>/ws/chat)
  useEffect(() => {
    if (!roomId) return
    let isDisposed = false
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null

    const connectSocket = () => {
      if (isDisposed || typeof window === 'undefined') return
      const isLocal =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      const wsBase =
        process.env.NEXT_PUBLIC_CHAT_WS_URL ||
        (isLocal
          ? 'ws://localhost:4080'
          : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`)

      const wsUrl = `${wsBase}/ws/chat?roomId=${encodeURIComponent(
        roomId
      )}&userId=${encodeURIComponent(currentUser.id)}&name=${encodeURIComponent(
        currentUser.name
      )}&role=${encodeURIComponent(currentUser.role)}&portal=${portal}`

      try {
        const ws = new WebSocket(wsUrl)
        wsRef.current = ws

        ws.onopen = () => {
          if (!isDisposed) setIsSocketConnected(true)
        }

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data)

            if (data.type === 'chat_message' || data.type === 'chat:message' || data.type === 'message') {
              const incoming = data.data || data.message || data
              if (incoming.roomId && incoming.roomId !== roomId) return

              const incomingPortal = String(incoming.senderPortal || '').toLowerCase()
              const isSelf =
                incomingPortal === portal ||
                (incoming.senderId && incoming.senderId === currentUser.id)
              const incomingText = incoming.text || incoming.message || ''
              const incomingTime = incoming.timestamp || incoming.created_at || new Date().toISOString()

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
                    sender: incoming.senderName || incoming.sender || 'Operations Desk',
                    senderId: incoming.senderId || null,
                    senderPortal: incomingPortal || 'superadmin',
                    role: incoming.role || 'Super Administrator',
                    message: incomingText,
                    isMe: isSelf,
                    status: incoming.status || 'delivered',
                    created_at: incomingTime,
                  },
                ]
              })

              // Send immediate read ack for incoming peer message
              if (!isSelf && ws.readyState === WebSocket.OPEN && incoming.id) {
                ws.send(
                  JSON.stringify({
                    type: 'chat:ack',
                    roomId,
                    messageId: incoming.id,
                    messageIds: [incoming.id],
                    status: 'viewed',
                  })
                )
              }
            }

            if (data.type === 'chat:ack') {
              const ackIds: string[] = Array.isArray(data.messageIds)
                ? data.messageIds
                : data.messageId
                  ? [data.messageId]
                  : []
              setMessages((prev) =>
                prev.map((m) =>
                  m.isMe && (ackIds.length === 0 || ackIds.includes(m.id))
                    ? { ...m, status: 'viewed', viewed_at: data.timestamp || new Date().toISOString() }
                    : m
                )
              )
            }

            if (data.type === 'chat:typing') {
              if (data.portal !== portal && data.userId !== currentUser.id && data.isTyping) {
                setOtherUserTyping(data.name || 'Operations Desk')
                if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
                typingTimeoutRef.current = setTimeout(() => {
                  setOtherUserTyping(null)
                }, 3000)
              } else if (!data.isTyping) {
                setOtherUserTyping(null)
              }
            }

            // WebRTC VoIP Signaling
            if (data.type === 'call:initiate') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                callStartTimeRef.current = Date.now()
                callConnectedTimeRef.current = null
                callDirectionRef.current = 'incoming'
                setCallState('incoming_ringing')
                setCallRemoteParty({
                  name: data.callerName || data.fromUserName || 'TransHola Operations',
                  role: data.role || data.fromRole || 'Live Dispatch Desk',
                  subtitle: `Trip #${tripMeta.bookingRef}`,
                })
              }
            }

            if (data.type === 'call:accept') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                callConnectedTimeRef.current = Date.now()
                setCallState('connected')
                const pc = createPeerConnection(roomId, currentUser.id)
                pc.createOffer({ offerToReceiveAudio: true })
                  .then(async (offer) => {
                    await pc.setLocalDescription(offer)
                    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                      wsRef.current.send(
                        JSON.stringify({
                          type: 'webrtc:signal',
                          signalType: 'offer',
                          sdp: offer,
                          roomId,
                          fromUserId: currentUser.id,
                          fromPortal: portal,
                        })
                      )
                    }
                  })
                  .catch(() => {})
              }
            }

            if (data.type === 'call:reject') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                recordVoipCall('declined')
                cleanupCall()
                setCallState('ended')
                setTimeout(() => setCallState('idle'), 1200)
              }
            }

            if (data.type === 'call:end') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                recordVoipCall()
                cleanupCall()
                setCallState('ended')
                setTimeout(() => setCallState('idle'), 1200)
              }
            }

            if (data.type === 'webrtc:signal') {
              if (data.fromUserId !== currentUser.id && data.fromPortal !== portal) {
                if (data.signalType === 'offer') {
                  const pc = pcRef.current || createPeerConnection(roomId, currentUser.id)
                  pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
                    .then(() => pc.createAnswer())
                    .then(async (answer) => {
                      await pc.setLocalDescription(answer)
                      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                        wsRef.current.send(
                          JSON.stringify({
                            type: 'webrtc:signal',
                            signalType: 'answer',
                            sdp: answer,
                            roomId,
                            fromUserId: currentUser.id,
                            fromPortal: portal,
                          })
                        )
                      }
                    })
                    .catch(() => {})
                } else if (data.signalType === 'answer') {
                  if (pcRef.current) {
                    pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp)).catch(() => {})
                  }
                } else if (data.signalType === 'candidate') {
                  if (pcRef.current && data.candidate) {
                    pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {})
                  }
                }
              }
            }
          } catch {}
        }

        ws.onclose = () => {
          if (!isDisposed) {
            setIsSocketConnected(false)
            reconnectTimer = setTimeout(connectSocket, 2500)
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

    return () => {
      isDisposed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (wsRef.current) {
        try {
          wsRef.current.close()
        } catch {}
      }
      cleanupCall()
    }
  }, [roomId, currentUser.id, currentUser.name, currentUser.role, portal, tripMeta.bookingRef, createPeerConnection, cleanupCall, recordVoipCall])

  const acquireAudioStream = async () => {
    let stream = localAudioStreamRef.current
    if (!stream) {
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

  const headerTitle =
    portal === 'client'
      ? `${tripMeta.operatorName || 'Operations & Dispatch'} • Trip #${tripMeta.bookingRef}`
      : `${tripMeta.clientName || clientName || 'Client Principal'} • Trip #${tripMeta.bookingRef}`

  const headerContactName =
    portal === 'client'
      ? tripMeta.driverName || tripMeta.operatorName || 'TransHola Operations Desk'
      : tripMeta.clientName || clientName || 'Primary Passenger'

  const headerContactRole =
    portal === 'client'
      ? tripMeta.driverRole || '24/7 Operations & Dispatch Desk'
      : 'Corporate Client'

  const routeSummary = (() => {
    const p = (tripMeta.pickup || '').split(',')[0].trim()
    const d = (tripMeta.dropoff || '').split(',')[0].trim()
    return p && d ? `${p} ➔ ${d}` : ''
  })()

  const handleStartCall = useCallback(async () => {
    if (!roomId || callState !== 'idle') return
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

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'call:initiate',
            roomId,
            callerName: `${currentUser.name} (Trip #${tripMeta.bookingRef})`,
            role: currentUser.role,
            fromUserId: currentUser.id,
            fromPortal: portal,
          })
        )
      }
    } catch {
      recordVoipCall('missed')
      cleanupCall()
      setCallState('idle')
    }
  }, [roomId, callState, headerContactName, headerContactRole, tripMeta.bookingRef, routeSummary, currentUser.name, currentUser.role, currentUser.id, portal, recordVoipCall, cleanupCall])

  useEffect(() => {
    if (autoStartVoipSignal > 0 && autoStartVoipSignal !== lastAutoVoipRef.current) {
      lastAutoVoipRef.current = autoStartVoipSignal
      handleStartCall()
    }
  }, [autoStartVoipSignal, handleStartCall])

  const handleAcceptCall = async () => {
    callConnectedTimeRef.current = Date.now()
    callDirectionRef.current = 'incoming'
    try {
      await acquireAudioStream()
      createPeerConnection(roomId, currentUser.id)
      setCallState('connected')
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'call:accept',
            roomId,
            fromUserId: currentUser.id,
            fromPortal: portal,
          })
        )
      }
    } catch {
      recordVoipCall('missed')
      cleanupCall()
      setCallState('idle')
    }
  }

  const handleRejectCall = () => {
    recordVoipCall('declined')
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:reject',
          roomId,
          fromUserId: currentUser.id,
          fromPortal: portal,
        })
      )
    }
    cleanupCall()
    setCallState('idle')
  }

  const handleEndCall = () => {
    recordVoipCall()
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:end',
          roomId,
          fromUserId: currentUser.id,
          fromPortal: portal,
        })
      )
    }
    cleanupCall()
    setCallState('ended')
    setTimeout(() => setCallState('idle'), 1200)
  }

  const handleToggleMute = () => {
    if (localAudioStreamRef.current) {
      localAudioStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = isCallMuted
      })
      setIsCallMuted(!isCallMuted)
    }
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

  const handleSendSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const text = inputMessage.trim()
    if (!text || isSending) return
    setInputMessage('')
    setIsTyping(false)
    setIsSending(true)
    await persistAndSendMessage(text)
    setIsSending(false)
  }

  const handleSharePickupPin = async () => {
    const locNote = `📍 Trip #${tripMeta.bookingRef} Pickup Confirmation: ${tripMeta.pickup}`
    await persistAndSendMessage(locNote)
  }

  const handleDownloadTranscript = () => {
    const lines = [
      `TRANSHOLA ENCRYPTED TRIP COMMUNICATION TRANSCRIPT`,
      `Trip Reference: #${tripMeta.bookingRef}`,
      `Route: ${tripMeta.pickup} -> ${tripMeta.dropoff}`,
      `Exported At: ${new Date().toISOString()}`,
      `------------------------------------------------------------`,
      ...messages.map(
        (m) => `[${new Date(m.created_at).toISOString()}] ${m.sender} (${m.role}): ${m.message}`
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `TransHola-Trip-${tripMeta.bookingRef}-Chat.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const avatarCode = headerContactName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase() || 'TRN'

  return (
    <div
      className={`bg-card border border-border/70 rounded-3xl shadow-sm flex flex-col overflow-hidden ${
        compact ? 'h-[520px]' : 'h-[650px]'
      }`}
    >
      {/* ── SUPERADMIN-MATCHED CHANNEL TOP HEADER ─────────────────── */}
      <div className="p-3.5 sm:p-4 border-b border-border/60 bg-card flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold flex items-center justify-center text-xs shrink-0 relative">
            {avatarCode}
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-card absolute -bottom-0.5 -right-0.5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-foreground truncate">{headerTitle}</h2>

              {!compact && (
                <>
                  {/* Country Flag & Region Pill */}
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-2xs">
                    <span className="text-sm leading-none">{tripMeta.countryFlag || '🌐'}</span>
                    <span>{tripMeta.country}</span>
                    {tripMeta.region && (
                      <>
                        <span className="opacity-40">•</span>
                        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                          {tripMeta.region}
                        </span>
                      </>
                    )}
                  </span>

                  {/* Audience / Operations Pill */}
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-2xs bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800">
                    <Building2 className="w-3 h-3" />
                    <span>{portal === 'client' ? 'FLEET & OPS DESK' : 'TRIP CHANNEL'}</span>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground truncate mt-1">
              <span className="font-semibold text-foreground/90 flex items-center gap-1 shrink-0">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                {headerContactName}
              </span>
              <span className="text-muted-foreground/40">•</span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-muted text-muted-foreground border border-border/60 shrink-0">
                {headerContactRole}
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
            <span>
              {isSocketConnected
                ? compact
                  ? 'Online'
                  : 'Socket Engine Online (:4080)'
                : 'Live Sync'}
            </span>
          </div>

          {/* VoIP HD Voice Call Button */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleStartCall}
            disabled={callState !== 'idle'}
            title={`Start Secure VoIP HD Voice Call for Trip #${tripMeta.bookingRef}`}
            className="rounded-xl h-9 px-3 border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-all text-emerald-700 dark:text-emerald-400 font-bold text-xs gap-1.5 cursor-pointer disabled:opacity-40"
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
              title="Download Trip Transcript"
              className="rounded-xl w-9 h-9 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* ── MESSAGE FEED (IDENTICAL TO SUPERADMIN LIVE CHAT) ──────── */}
      <div className="flex-1 p-4 md:p-6 overflow-y-auto space-y-4 bg-muted/10">
        <div className="flex justify-center my-1">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted/80 border border-border/50 text-[11px] text-muted-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>
              Encrypted Direct Session • Real-Time PII Masking Active • Trip #{tripMeta.bookingRef}
            </span>
          </div>
        </div>

        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-60 text-center p-6 text-muted-foreground">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-3 text-emerald-600">
              <MessageSquare className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Dedicated Channel for Trip #{tripMeta.bookingRef}
            </p>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs leading-relaxed">
              Send a message or start a VoIP voice call to reach Operations Dispatch and your assigned chauffeur in real time.
            </p>
          </div>
        ) : (
          messages.map((m, idx) => {
            const voipData = parseVoipCall(m.message)
            if (voipData) {
              return (
                <WhatsAppCallCard
                  key={m.id || idx}
                  data={voipData}
                  timestamp={m.created_at}
                  onCallBack={handleStartCall}
                  disabled={callState !== 'idle'}
                />
              )
            }

            const isMe = m.isMe
            const hasRedaction =
              m.message.includes('[REDACTED_PHONE]') ||
              m.message.includes('[REDACTED_CARD]') ||
              m.message.includes('[REDACTED_EMAIL]')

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
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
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
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-tr-xs'
                      : 'bg-card border border-border text-foreground rounded-tl-xs'
                  }`}
                >
                  <p>{m.message}</p>

                  {hasRedaction && (
                    <div
                      className={`flex items-center gap-1 text-[10px] mt-1.5 pt-1.5 border-t ${
                        isMe
                          ? 'border-white/20 text-white/80'
                          : 'border-border text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>Sensitive information sanitized for compliance</span>
                    </div>
                  )}
                </div>

                {isMe && (
                  <div className="flex items-center gap-1 mt-1 text-[10px] text-muted-foreground px-1">
                    {m.status === 'viewed' || Boolean(m.viewed_at) ? (
                      <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-bold">
                        <CheckCheck className="w-3.5 h-3.5" /> Read
                      </span>
                    ) : m.status === 'delivered' || m.status === 'received' ? (
                      <span className="flex items-center gap-0.5 text-slate-400 dark:text-slate-500 font-medium">
                        <CheckCheck className="w-3.5 h-3.5" /> Delivered
                      </span>
                    ) : (
                      <span className="flex items-center gap-0.5 text-slate-400 dark:text-slate-500 font-medium">
                        <Check className="w-3.5 h-3.5" /> Sent
                      </span>
                    )}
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

      {/* ── COMPOSER BAR (IDENTICAL TO SUPERADMIN LIVE CHAT) ─────── */}
      <div className="p-3 md:p-4 bg-card border-t border-border/60">
        <form onSubmit={handleSendSubmit} className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleSharePickupPin}
            title="Share Pickup Pin & Trip Reference"
            className="rounded-xl w-9 h-9 shrink-0 text-muted-foreground hover:text-emerald-600 cursor-pointer"
          >
            <MapPin className="w-4 h-4" />
          </Button>

          <Input
            type="text"
            value={inputMessage}
            onChange={handleInputChange}
            placeholder={`Message ${headerContactName} • Trip #${tripMeta.bookingRef}...`}
            className="flex-1 text-xs rounded-xl bg-background border-border/70 h-10 px-3.5 focus-visible:ring-1 focus-visible:ring-emerald-500"
          />

          <Button
            type="submit"
            disabled={!inputMessage.trim() || isSending}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl h-10 px-4 font-semibold text-xs shrink-0 shadow-sm flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </Button>
        </form>
      </div>

      {/* ── WEBRTC VOIP HD VOICE OVERLAY ──────────────────────────── */}
      <VoIPCallOverlay
        callState={callState}
        remotePartyName={callRemoteParty.name}
        remotePartyRole={callRemoteParty.role}
        remotePartySubtitle={callRemoteParty.subtitle}
        isMuted={isCallMuted}
        isSpeakerOn={isCallSpeakerOn}
        remoteStream={remoteStream}
        onAcceptCall={handleAcceptCall}
        onRejectCall={handleRejectCall}
        onEndCall={handleEndCall}
        onToggleMute={handleToggleMute}
        onToggleSpeaker={() => setIsCallSpeakerOn((s) => !s)}
      />
    </div>
  )
}
