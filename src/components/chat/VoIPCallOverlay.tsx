'use client'

import * as React from 'react'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  PhoneCall,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Radio,
  ShieldCheck,
  Minimize2,
  Maximize2,
  ArrowLeftRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

export type CallState =
  | 'idle'
  | 'outgoing_ringing'
  | 'incoming_ringing'
  | 'connected'
  | 'ended'

export interface VoIPCallOverlayProps {
  callState: CallState
  remotePartyName: string
  remotePartyRole: string
  remotePartySubtitle?: string
  brandCode?: 'transhola' | 'bushola' | 'tourshola'
  isMuted: boolean
  isSpeakerOn: boolean
  remoteStream: MediaStream | null
  audioLevels?: { mic: number; remote: number; transport?: 'webrtc' | 'ws-relay' }
  onAcceptCall: () => void
  onRejectCall: () => void
  onEndCall: () => void
  onToggleMute: () => void
  onToggleSpeaker: () => void
}

function resolveGreetingAudioSrc(brandCode?: string): string {
  if (brandCode === 'bushola') return '/audio/voip-hold-bushola.mp3'
  if (brandCode === 'tourshola') return '/audio/voip-hold-tourshola.mp3'
  if (typeof window !== 'undefined') {
    const h = window.location.hostname.toLowerCase()
    if (h.includes('bushola')) return '/audio/voip-hold-bushola.mp3'
    if (h.includes('tourshola') || h.includes('tourhola')) return '/audio/voip-hold-tourshola.mp3'
  }
  return '/audio/voip-hold-transhola.mp3'
}

export function VoIPCallOverlay({
  callState,
  remotePartyName,
  remotePartyRole,
  remotePartySubtitle,
  brandCode,
  isMuted,
  isSpeakerOn,
  remoteStream,
  audioLevels,
  onAcceptCall,
  onRejectCall,
  onEndCall,
  onToggleMute,
  onToggleSpeaker,
}: VoIPCallOverlayProps) {
  const [callDuration, setCallDuration] = useState(0)
  const [isVoiceGreetingPlaying, setIsVoiceGreetingPlaying] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const [dockSide, setDockSide] = useState<'right' | 'left'>('right')

  const audioContextRef = useRef<AudioContext | null>(null)
  const masterBedGainRef = useRef<GainNode | null>(null)
  const chordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const greetingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reassureTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const greetingAudioRef = useRef<HTMLAudioElement | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const el = remoteAudioRef.current
    if (!el) return
    if (remoteStream) {
      if (el.srcObject !== remoteStream) {
        el.srcObject = remoteStream
      }
      el.muted = !isSpeakerOn
      el.volume = isSpeakerOn ? 1.0 : 0.0
      const tryPlay = () => {
        el.play().catch(() => {})
      }
      tryPlay()
      el.onloadedmetadata = tryPlay
      remoteStream.getAudioTracks().forEach((track) => {
        track.enabled = true
        track.onunmute = tryPlay
      })
    } else {
      el.srcObject = null
    }
  }, [remoteStream, isSpeakerOn, callState])

  useEffect(() => {
    if (callState === 'incoming_ringing') {
      setIsMinimized(false)
    }
  }, [callState])

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    if (callState === 'connected') {
      setCallDuration(0)
      timer = setInterval(() => {
        setCallDuration((prev) => prev + 1)
      }, 1000)
    } else {
      setCallDuration(0)
    }
    return () => {
      if (timer) clearInterval(timer)
    }
  }, [callState])

  useEffect(() => {
    const stopAllHoldAudio = () => {
      setIsVoiceGreetingPlaying(false)
      if (chordIntervalRef.current) {
        clearInterval(chordIntervalRef.current)
        chordIntervalRef.current = null
      }
      if (greetingTimeoutRef.current) {
        clearTimeout(greetingTimeoutRef.current)
        greetingTimeoutRef.current = null
      }
      if (reassureTimeoutRef.current) {
        clearTimeout(reassureTimeoutRef.current)
        reassureTimeoutRef.current = null
      }
      if (greetingAudioRef.current) {
        try {
          greetingAudioRef.current.pause()
          greetingAudioRef.current.src = ''
        } catch {}
        greetingAudioRef.current = null
      }
      masterBedGainRef.current = null
      try {
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
          audioContextRef.current.close().catch(() => {})
          audioContextRef.current = null
        }
      } catch {}
    }

    if (callState === 'outgoing_ringing') {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        if (AudioCtx) {
          const ctx: AudioContext = new AudioCtx()
          audioContextRef.current = ctx
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {})
          }

          const filter = ctx.createBiquadFilter()
          filter.type = 'lowpass'
          filter.frequency.setValueAtTime(540, ctx.currentTime)
          filter.Q.setValueAtTime(0.65, ctx.currentTime)

          const bedGain = ctx.createGain()
          bedGain.gain.setValueAtTime(0.055, ctx.currentTime)
          masterBedGainRef.current = bedGain

          filter.connect(bedGain)
          bedGain.connect(ctx.destination)

          const chords = [
            [174.61, 220.0, 261.63, 329.63, 392.0],
            [130.81, 196.0, 246.94, 293.66, 392.0],
            [146.83, 220.0, 261.63, 329.63, 440.0],
            [116.54, 174.61, 220.0, 293.66, 349.23],
          ]
          let chordIdx = 0

          const playWarmPadChord = () => {
            if (!audioContextRef.current || audioContextRef.current.state === 'closed') return
            const now = ctx.currentTime
            const notes = chords[chordIdx % chords.length]
            chordIdx++

            notes.forEach((freq, i) => {
              const osc = ctx.createOscillator()
              const noteGain = ctx.createGain()
              osc.type = i === 0 ? 'sine' : 'triangle'
              osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 3.5, now)
              osc.frequency.setValueAtTime(freq, now)

              const peak = i === 0 ? 0.24 : 0.14
              noteGain.gain.setValueAtTime(0.0001, now)
              noteGain.gain.linearRampToValueAtTime(peak, now + 1.35)
              noteGain.gain.setValueAtTime(peak, now + 3.4)
              noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.1)

              osc.connect(noteGain)
              noteGain.connect(filter)
              osc.start(now)
              osc.stop(now + 5.2)
            })
          }

          playWarmPadChord()
          chordIntervalRef.current = setInterval(playWarmPadChord, 4700)
        }

        const playHumanNeuralClip = (src: string) => {
          try {
            if (greetingAudioRef.current) {
              greetingAudioRef.current.pause()
            }
            const audio = new Audio(src)
            audio.volume = isSpeakerOn ? 0.96 : 0.0
            greetingAudioRef.current = audio

            audio.onplay = () => {
              setIsVoiceGreetingPlaying(true)
              if (masterBedGainRef.current && audioContextRef.current) {
                masterBedGainRef.current.gain.setTargetAtTime(
                  0.028,
                  audioContextRef.current.currentTime,
                  0.25
                )
              }
            }
            audio.onended = () => {
              setIsVoiceGreetingPlaying(false)
              if (masterBedGainRef.current && audioContextRef.current) {
                masterBedGainRef.current.gain.setTargetAtTime(
                  0.06,
                  audioContextRef.current.currentTime,
                  0.4
                )
              }
            }
            audio.play().catch(() => {})
          } catch {}
        }

        greetingTimeoutRef.current = setTimeout(() => {
          playHumanNeuralClip(resolveGreetingAudioSrc(brandCode))
        }, 850)

        reassureTimeoutRef.current = setTimeout(() => {
          playHumanNeuralClip('/audio/voip-hold-reassure.mp3')
        }, 21000)
      } catch {}
    } else if (callState === 'incoming_ringing') {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        if (AudioCtx) {
          const ctx = new AudioCtx()
          audioContextRef.current = ctx
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {})
          }
          const playIncomingChime = () => {
            if (!audioContextRef.current || audioContextRef.current.state === 'closed') return
            const now = ctx.currentTime
            const osc1 = ctx.createOscillator()
            const osc2 = ctx.createOscillator()
            const gain = ctx.createGain()
            osc1.type = 'sine'
            osc2.type = 'sine'
            osc1.frequency.setValueAtTime(523.25, now)
            osc2.frequency.setValueAtTime(659.25, now)
            gain.gain.setValueAtTime(0.001, now)
            gain.gain.exponentialRampToValueAtTime(0.095, now + 0.06)
            gain.gain.setValueAtTime(0.095, now + 0.85)
            gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15)
            osc1.connect(gain)
            osc2.connect(gain)
            gain.connect(ctx.destination)
            osc1.start(now)
            osc2.start(now)
            osc1.stop(now + 1.2)
            osc2.stop(now + 1.2)
          }
          playIncomingChime()
          chordIntervalRef.current = setInterval(playIncomingChime, 2400)
        }
      } catch {}
    } else {
      stopAllHoldAudio()
    }

    return () => {
      stopAllHoldAudio()
    }
  }, [callState, brandCode, isSpeakerOn])

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  const combinedEnergy = Math.max(audioLevels?.mic || 0, audioLevels?.remote || 0)

  if (callState === 'idle') {
    return <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
  }

  const positionClasses =
    dockSide === 'right' ? 'bottom-5 right-5' : 'bottom-5 left-5'

  const wrapBodyPortal = (node: React.ReactNode) =>
    typeof document !== 'undefined' ? createPortal(node, document.body) : node

  if (isMinimized) {
    return wrapBodyPortal(
      <div className={`fixed ${positionClasses} z-[10050] pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-200`}>
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-full bg-slate-900/95 text-white border border-emerald-500/40 shadow-2xl backdrop-blur-md">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>

          <div className="min-w-0 max-w-[140px]">
            <p className="text-xs font-bold truncate leading-tight">{remotePartyName}</p>
            <p className="text-[10px] font-mono text-emerald-400 leading-tight">
              {callState === 'connected' ? formatTime(callDuration) : 'Ringing...'}
            </p>
          </div>

          {callState === 'connected' && (
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isMuted ? 'bg-rose-500 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              remoteAudioRef.current?.play().catch(() => {})
              onEndCall()
            }}
            title="End Call"
            className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <PhoneOff className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            title="Expand Call Controls"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )
  }

  return wrapBodyPortal(
    <div
      className={`fixed ${positionClasses} z-[10050] w-[330px] max-w-[calc(100vw-24px)] pointer-events-auto animate-in fade-in slide-in-from-bottom-4 duration-200`}
    >
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="relative w-full rounded-3xl bg-card/98 backdrop-blur-xl border-2 border-emerald-500/35 shadow-[0_20px_60px_rgba(15,23,42,0.32)] overflow-hidden p-4 text-center flex flex-col items-center">
        <div className="w-full flex items-center justify-between gap-2 mb-2">
          <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <ShieldCheck className="w-3 h-3" />
            <span>HD Live Voice • Page Active</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDockSide((s) => (s === 'right' ? 'left' : 'right'))}
              title="Move Call Pod Left / Right"
              className="w-7 h-7 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title="Minimize to Compact Bar"
              className="w-7 h-7 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full text-left mt-1 px-1">
          <div className="relative shrink-0">
            {(callState === 'outgoing_ringing' || callState === 'incoming_ringing') && (
              <div className="absolute -inset-1.5 rounded-full bg-emerald-500/25 animate-ping" />
            )}
            <div className="relative w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center text-sm font-black shadow-md">
              {remotePartyName.slice(0, 2).toUpperCase() || 'TH'}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-foreground truncate">{remotePartyName}</h3>
            <p className="text-[11px] text-muted-foreground truncate">{remotePartyRole}</p>
            {remotePartySubtitle && (
              <p className="text-[10px] text-muted-foreground/80 truncate">
                {remotePartySubtitle}
              </p>
            )}
          </div>
        </div>

        <div className="w-full mt-3 mb-3.5 py-2 px-3 rounded-2xl bg-muted/40 border border-border/60">
          {callState === 'outgoing_ringing' && (
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold animate-pulse">
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isVoiceGreetingPlaying
                    ? 'Concierge Greeting • Connecting...'
                    : 'Ringing Representative...'}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground leading-snug">
                You can keep browsing &amp; editing this page during the call.
              </p>
            </div>
          )}

          {callState === 'incoming_ringing' && (
            <div className="flex items-center justify-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-bold animate-pulse py-0.5">
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Incoming Live VoIP Call...</span>
            </div>
          )}

          {callState === 'connected' && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-sm font-mono font-black text-foreground">
                  {formatTime(callDuration)}
                </span>
              </div>

              <div className="flex items-end gap-0.5 h-4" title="Live Voice Audio Activity">
                {[0.45, 0.75, 1.0, 0.65, 0.9, 0.55, 0.8].map((mult, idx) => {
                  const barPct = Math.max(22, Math.min(100, Math.round((combinedEnergy || 18) * mult)))
                  return (
                    <span
                      key={idx}
                      className={`w-1 rounded-full transition-all duration-150 ${
                        isMuted && (audioLevels?.remote || 0) < 5
                          ? 'bg-slate-400/50'
                          : 'bg-emerald-500'
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  )
                })}
              </div>

              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                {isMuted ? 'Mic Muted' : 'Voice Live'}
              </span>
            </div>
          )}

          {callState === 'ended' && (
            <div className="text-xs font-semibold text-rose-500 py-0.5">Call Ended</div>
          )}
        </div>

        <div className="flex items-center justify-center gap-3 w-full">
          {callState === 'incoming_ringing' ? (
            <>
              <Button
                type="button"
                onClick={onRejectCall}
                className="flex-1 h-10 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs gap-1.5 shadow-md cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Decline</span>
              </Button>
              <Button
                type="button"
                onClick={() => {
                  remoteAudioRef.current?.play().catch(() => {})
                  onAcceptCall()
                }}
                className="flex-1 h-10 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 shadow-md animate-bounce cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Answer</span>
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onToggleMute}
                disabled={callState !== 'connected'}
                className={`w-10 h-10 rounded-2xl border transition-all cursor-pointer ${
                  isMuted
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-600'
                    : 'bg-background hover:bg-muted text-foreground'
                }`}
                title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </Button>

              <Button
                type="button"
                onClick={onEndCall}
                className="px-5 h-10 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white shadow-md font-bold text-xs gap-1.5 transition-transform hover:scale-[1.02] cursor-pointer"
                title="End VoIP Call"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End Call</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onToggleSpeaker}
                className={`w-10 h-10 rounded-2xl border transition-all cursor-pointer ${
                  !isSpeakerOn
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-600'
                    : 'bg-background hover:bg-muted text-foreground'
                }`}
                title={isSpeakerOn ? 'Mute Speaker' : 'Unmute Speaker'}
              >
                {isSpeakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
