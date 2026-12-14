/**
 * Unbreakable Dual-Path VoIP Audio Engine (WebRTC P2P + ITU G.711 μ-law 16kHz WebSocket Voice Relay).
 */

export const PRODUCTION_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  {
    urls: [
      "turn:openrelay.metered.ca:80",
      "turn:openrelay.metered.ca:443",
      "turn:openrelay.metered.ca:443?transport=tcp",
    ],
    username: "openrelayproject",
    credential: "openrelayproject",
  },
]

const MULAW_BIAS = 0x84
const MULAW_CLIP = 32635

function linear16ToMuLaw(sample: number): number {
  let sign = (sample >> 8) & 0x80
  if (sign !== 0) sample = -sample
  if (sample > MULAW_CLIP) sample = MULAW_CLIP
  sample = sample + MULAW_BIAS

  let exponent = 7
  for (let expMask = 0x4000; (sample & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {}
  const mantissa = (sample >> (exponent + 3)) & 0x0f
  const mulawByte = ~(sign | (exponent << 4) | mantissa) & 0xff
  return mulawByte
}

const MULAW_DECODE_TABLE = new Float32Array(256)
;(function initMuLawTable() {
  for (let i = 0; i < 256; i++) {
    const inv = ~i & 0xff
    const sign = inv & 0x80
    const exponent = (inv >> 4) & 0x07
    const mantissa = inv & 0x0f
    let sample = ((mantissa << 3) + MULAW_BIAS) << exponent
    sample -= MULAW_BIAS
    const signed = sign !== 0 ? -sample : sample
    MULAW_DECODE_TABLE[i] = Math.max(-1, Math.min(1, signed / 32768))
  }
})()

function encodeFloat32ToMuLawBase64(input: Float32Array, inputSampleRate: number, targetRate = 16000): string {
  const ratio = inputSampleRate / targetRate
  const outLen = Math.max(1, Math.floor(input.length / ratio))
  let binary = ""
  for (let i = 0; i < outLen; i++) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio))
    const clamped = Math.max(-1, Math.min(1, input[srcIdx]))
    const pcm16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767)
    const b = linear16ToMuLaw(pcm16)
    binary += String.fromCharCode(b)
  }
  return typeof btoa === "function" ? btoa(binary) : ""
}

function decodeMuLawBase64ToFloat32(b64: string): Float32Array | null {
  if (!b64 || typeof atob !== "function") return null
  try {
    const bin = atob(b64)
    const len = bin.length
    if (len === 0) return null
    const out = new Float32Array(len)
    for (let i = 0; i < len; i++) {
      out[i] = MULAW_DECODE_TABLE[bin.charCodeAt(i) & 0xff]
    }
    return out
  } catch {
    return null
  }
}

export interface WsVoiceRelayController {
  feedIncomingPacket: (base64MuLaw: string, sampleRate?: number) => void
  setMuted: (muted: boolean) => void
  setSpeakerOn: (speakerOn: boolean) => void
  stop: () => void
}

export function startDualPathVoiceBridge(opts: {
  localStream: MediaStream | null
  getPeerConnection: () => RTCPeerConnection | null
  sendWsAudioFrame: (base64MuLaw: string, sampleRate: number) => void
  onAudioLevels?: (levels: { mic: number; remote: number; transport: "webrtc" | "ws-relay" }) => void
  initialMuted?: boolean
  initialSpeakerOn?: boolean
}): WsVoiceRelayController {
  let disposed = false
  let isMuted = Boolean(opts.initialMuted)
  let isSpeakerOn = opts.initialSpeakerOn !== false
  let webrtcInboundActive = false
  let lastBytesReceived = 0
  let lastBytesAdvanceAt = 0

  const AudioCtx =
    typeof window !== "undefined"
      ? window.AudioContext || (window as any).webkitAudioContext
      : null

  let ctx: AudioContext | null = null
  let sourceNode: MediaStreamAudioSourceNode | null = null
  let processorNode: ScriptProcessorNode | null = null
  let silentZeroGain: GainNode | null = null
  let playbackGain: GainNode | null = null
  let nextPlayTime = 0
  let latestMicRms = 0
  let latestRemoteRms = 0

  if (AudioCtx) {
    try {
      ctx = new AudioCtx({ sampleRate: 16000 })
    } catch {
      try {
        ctx = new AudioCtx()
      } catch {}
    }
  }

  if (ctx) {
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {})
    }
    playbackGain = ctx.createGain()
    playbackGain.gain.value = isSpeakerOn ? 1.0 : 0.0
    playbackGain.connect(ctx.destination)

    if (opts.localStream && opts.localStream.getAudioTracks().length > 0) {
      try {
        sourceNode = ctx.createMediaStreamSource(opts.localStream)
        const bufSize = ctx.sampleRate > 24000 ? 2048 : 1024
        processorNode = ctx.createScriptProcessor(bufSize, 1, 1)
        silentZeroGain = ctx.createGain()
        silentZeroGain.gain.value = 0

        processorNode.onaudioprocess = (ev) => {
          if (disposed || !ctx) return
          const input = ev.inputBuffer.getChannelData(0)
          let sumSq = 0
          for (let i = 0; i < input.length; i += 4) {
            sumSq += input[i] * input[i]
          }
          latestMicRms = isMuted ? 0 : Math.min(100, Math.round(Math.sqrt(sumSq / (input.length / 4)) * 340))
          if (isMuted) return
          const b64 = encodeFloat32ToMuLawBase64(input, ctx.sampleRate, 16000)
          if (b64) {
            opts.sendWsAudioFrame(b64, 16000)
          }
        }

        sourceNode.connect(processorNode)
        processorNode.connect(silentZeroGain)
        silentZeroGain.connect(ctx.destination)
      } catch {}
    }
  }

  const statsTimer = setInterval(async () => {
    if (disposed) return
    const pc = opts.getPeerConnection()
    if (pc && (pc.connectionState === "connected" || pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed")) {
      try {
        const stats = await pc.getStats()
        let currentBytes = 0
        let audioLevel = 0
        stats.forEach((report: any) => {
          if (report.type === "inbound-rtp" && (report.kind === "audio" || report.mediaType === "audio")) {
            currentBytes += Number(report.bytesReceived || 0)
            if (typeof report.audioLevel === "number") {
              audioLevel = Math.max(audioLevel, report.audioLevel)
            }
          }
        })
        if (currentBytes > lastBytesReceived + 350) {
          lastBytesReceived = currentBytes
          lastBytesAdvanceAt = Date.now()
          webrtcInboundActive = true
          if (audioLevel > 0) {
            latestRemoteRms = Math.min(100, Math.round(audioLevel * 220))
          }
        } else if (Date.now() - lastBytesAdvanceAt > 1400) {
          webrtcInboundActive = false
        }
      } catch {
        webrtcInboundActive = false
      }
    } else {
      webrtcInboundActive = false
    }

    opts.onAudioLevels?.({
      mic: latestMicRms,
      remote: latestRemoteRms,
      transport: webrtcInboundActive ? "webrtc" : "ws-relay",
    })
    latestRemoteRms = Math.max(0, Math.round(latestRemoteRms * 0.55))
  }, 500)

  return {
    feedIncomingPacket(base64MuLaw: string, sampleRate = 16000) {
      if (disposed || !ctx || !playbackGain) return
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {})
      }
      const samples = decodeMuLawBase64ToFloat32(base64MuLaw)
      if (!samples || samples.length === 0) return

      let sumSq = 0
      for (let i = 0; i < samples.length; i += 4) {
        sumSq += samples[i] * samples[i]
      }
      latestRemoteRms = Math.min(100, Math.round(Math.sqrt(sumSq / (samples.length / 4)) * 340))

      if (webrtcInboundActive) return
      if (!isSpeakerOn) return

      try {
        const audioBuf = ctx.createBuffer(1, samples.length, sampleRate)
        audioBuf.getChannelData(0).set(samples)
        const src = ctx.createBufferSource()
        src.buffer = audioBuf
        src.connect(playbackGain)

        const now = ctx.currentTime
        if (nextPlayTime < now || nextPlayTime > now + 0.35) {
          nextPlayTime = now + 0.045
        }
        src.start(nextPlayTime)
        nextPlayTime += audioBuf.duration
      } catch {}
    },

    setMuted(muted: boolean) {
      isMuted = muted
    },

    setSpeakerOn(speakerOn: boolean) {
      isSpeakerOn = speakerOn
      if (playbackGain && ctx) {
        playbackGain.gain.setValueAtTime(speakerOn ? 1.0 : 0.0, ctx.currentTime)
      }
    },

    stop() {
      disposed = true
      clearInterval(statsTimer)
      try {
        processorNode?.disconnect()
        sourceNode?.disconnect()
        silentZeroGain?.disconnect()
        playbackGain?.disconnect()
      } catch {}
      if (ctx && ctx.state !== "closed") {
        ctx.close().catch(() => {})
      }
      ctx = null
    },
  }
}
