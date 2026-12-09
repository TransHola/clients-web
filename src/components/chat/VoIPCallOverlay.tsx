'use client'

import * as React from 'react'
import { useState, useEffect, useRef } from 'react'
import {
  PhoneCall,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Radio,
  ShieldCheck,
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
  onAcceptCall,
  onRejectCall,
  onEndCall,
  onToggleMute,
  onToggleSpeaker,
}: VoIPCallOverlayProps) {
  const [callDuration, setCallDuration] = useState(0)
  const [isVoiceGreetingPlaying, setIsVoiceGreetingPlaying] = useState(false)
  const audioContextRef = useRef<AudioContext | null>(null)
  const masterBedGainRef = useRef<GainNode | null>(null)
  const chordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const greetingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reassureTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const greetingAudioRef = useRef<HTMLAudioElement | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream
      remoteAudioRef.current.muted = !isSpeakerOn
      remoteAudioRef.current.volume = isSpeakerOn ? 1.0 : 0.0
      remoteAudioRef.current.play().catch(() => {})
    }
  }, [remoteStream, isSpeakerOn])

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

  // Warm Executive Ambient Hold Bed + Studio Human Neural Voice Greeting (Zero Robotic TTS)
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

          // Warm low-pass-filtered executive lounge ambient chord progression
          const filter = ctx.createBiquadFilter()
          filter.type = 'lowpass'
          filter.frequency.setValueAtTime(540, ctx.currentTime)
          filter.Q.setValueAtTime(0.65, ctx.currentTime)

          const bedGain = ctx.createGain()
          bedGain.gain.setValueAtTime(0.055, ctx.currentTime)
          masterBedGainRef.current = bedGain

          filter.connect(bedGain)
          bedGain.connect(ctx.destination)

          // Warm Major-9th / Major-7th ambient lounge progression (Fmaj9 -> Cmaj9 -> Dm9 -> Bbmaj7)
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
              // Subtle warm analog detune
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

        // Play natural studio human neural voice greeting (AvaMultilingualNeural MP3)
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
      // Crisp incoming alert ring for Dispatch / SuperAdmin receiving a call
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        if (AudioCtx) {
          const ctx = new AudioCtx()
          audioContextRef.current = ctx
          const playIncomingChime = () => {
            if (!audioContextRef.current || audioContextRef.current.state === 'closed') return
            const now = ctx.currentTime
            const osc1 = ctx.createOscillator()
            const osc2 = ctx.createOscillator()
            const gain = ctx.createGain()
            osc1.type = 'sine'
            osc2.type = 'sine'
            osc1.frequency.setValueAtTime(523.25, now) // C5
            osc2.frequency.setValueAtTime(659.25, now) // E5
            gain.gain.setValueAtTime(0.001, now)
            gain.gain.exponentialRampToValueAtTime(0.075, now + 0.06)
            gain.gain.setValueAtTime(0.075, now + 0.85)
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
          chordIntervalRef.current = setInterval(playIncomingChime, 2600)
        }
      } catch {}
    } else {
      stopAllHoldAudio()
    }

    return () => {
      stopAllHoldAudio()
    }
  }, [callState, brandCode, isSpeakerOn])

  if (callState === 'idle') return null

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="relative w-full max-w-sm rounded-3xl bg-card border border-border/80 shadow-2xl overflow-hidden p-6 text-center flex flex-col items-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 mb-6">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>WebRTC P2P • OPUS HD 48kHz Voice</span>
        </div>

        <div className="relative my-4">
          {(callState === 'outgoing_ringing' || callState === 'incoming_ringing') && (
            <div className="absolute -inset-3 rounded-full bg-emerald-500/20 animate-ping duration-1000" />
          )}
          {callState === 'connected' && (
            <div className="absolute -inset-1.5 rounded-full bg-emerald-500/30 animate-pulse" />
          )}
          <div className="relative w-20 h-20 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center text-xl font-black shadow-lg">
            {remotePartyName.slice(0, 2).toUpperCase() || 'TH'}
          </div>
        </div>

        <h3 className="text-base font-bold text-foreground mt-2">{remotePartyName}</h3>
        <p className="text-xs text-muted-foreground">{remotePartyRole}</p>
        {remotePartySubtitle && (
          <p className="text-[11px] text-muted-foreground/80 mt-0.5 truncate max-w-xs">
            {remotePartySubtitle}
          </p>
        )}

        <div className="mt-4 mb-6 space-y-1.5">
          {callState === 'outgoing_ringing' && (
            <>
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold animate-pulse">
                <Radio className="w-3.5 h-3.5" />
                <span>
                  {isVoiceGreetingPlaying
                    ? 'Concierge Greeting • Connecting Representative...'
                    : 'On Hold • A Representative Will Be With You Shortly...'}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground max-w-[260px] mx-auto leading-snug">
                &ldquo;Thank you for calling — a dedicated representative will be with you shortly.&rdquo;
              </p>
            </>
          )}

          {callState === 'incoming_ringing' && (
            <div className="flex items-center justify-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-bold animate-pulse">
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Incoming Live VoIP Call...</span>
            </div>
          )}

          {callState === 'connected' && (
            <div className="space-y-1">
              <div className="text-xl font-mono font-black text-foreground tracking-wider">
                {formatTime(callDuration)}
              </div>
              <div className="flex items-center justify-center gap-1 text-[10px] text-emerald-600 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Call Active • Crystal HD Audio</span>
              </div>
            </div>
          )}

          {callState === 'ended' && (
            <div className="text-xs text-rose-500 font-semibold">Call Finished</div>
          )}
        </div>

        {callState === 'incoming_ringing' ? (
          <div className="flex items-center gap-6 w-full justify-center mt-2">
            <Button
              type="button"
              variant="destructive"
              size="icon"
              onClick={onRejectCall}
              className="w-12 h-12 rounded-full shadow-lg hover:scale-105 transition-all bg-rose-600 hover:bg-rose-700 cursor-pointer"
              title="Decline Call"
            >
              <PhoneOff className="w-5 h-5" />
            </Button>
            <Button
              type="button"
              size="icon"
              onClick={onAcceptCall}
              className="w-12 h-12 rounded-full shadow-lg hover:scale-105 transition-all bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              title="Answer Call"
            >
              <PhoneCall className="w-5 h-5" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-4 justify-center w-full mt-2">
            {(callState === 'connected' || callState === 'outgoing_ringing') && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onToggleSpeaker}
                className={`w-11 h-11 rounded-full transition-all cursor-pointer ${
                  !isSpeakerOn ? 'bg-muted text-muted-foreground' : 'text-foreground'
                }`}
                title={isSpeakerOn ? 'Speaker On' : 'Mute Hold Audio / Speaker'}
              >
                {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </Button>
            )}

            {callState === 'connected' && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onToggleMute}
                className={`w-11 h-11 rounded-full transition-all cursor-pointer ${
                  isMuted ? 'bg-amber-500/20 text-amber-600 border-amber-500/40' : 'text-foreground'
                }`}
                title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </Button>
            )}

            <Button
              type="button"
              variant="destructive"
              size="icon"
              onClick={onEndCall}
              className="w-12 h-12 rounded-full shadow-lg hover:scale-105 transition-all bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              title="Hang Up"
            >
              <PhoneOff className="w-5 h-5" />
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
