import { Platform } from 'react-native'

/** @type {any} */
let audioMod = null
/** @type {any} */
let fsMod = null
if (Platform.OS !== 'web') {
  try { audioMod = require('expo-audio') } catch {}
  try { fsMod = require('expo-file-system') } catch {}
}

const SAMPLE_RATE = 22050
const playerCache = new Map()
const writePromises = new Map()

function buildToneWav(segments) {
  let totalSamples = 0
  for (const seg of segments) totalSamples += Math.max(1, Math.floor((seg.ms / 1000) * SAMPLE_RATE))
  const dataSize = totalSamples * 2
  const buf = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buf)
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)

  let cursor = 0
  for (const seg of segments) {
    const count = Math.max(1, Math.floor((seg.ms / 1000) * SAMPLE_RATE))
    const attack = Math.min(count * 0.2, Math.floor(0.008 * SAMPLE_RATE))
    const release = Math.min(count * 0.45, Math.floor(0.028 * SAMPLE_RATE))
    const gain = seg.gain ?? 0.32
    for (let i = 0; i < count; i++) {
      let env = 1
      if (i < attack) env = i / Math.max(1, attack)
      else if (i > count - release) env = Math.max(0, (count - i) / Math.max(1, release))
      const t = i / SAMPLE_RATE
      const sample = seg.freq > 0
        ? (Math.sin(2 * Math.PI * seg.freq * t) + 0.18 * Math.sin(4 * Math.PI * seg.freq * t)) * env * gain
        : 0
      const clamped = Math.max(-1, Math.min(1, sample))
      view.setInt16(44 + cursor * 2, Math.round(clamped * 32767), true)
      cursor += 1
    }
  }
  return new Uint8Array(buf)
}

const SOUND_SPECS = {
  scan: [
    { freq: 1046.5, ms: 62, gain: 0.32 },
    { freq: 0, ms: 16 },
    { freq: 1318.5, ms: 96, gain: 0.36 },
  ],
  collected: [
    { freq: 783.99, ms: 65, gain: 0.30 },
    { freq: 0, ms: 14 },
    { freq: 987.77, ms: 65, gain: 0.32 },
    { freq: 0, ms: 14 },
    { freq: 1318.51, ms: 135, gain: 0.38 },
  ],
  error: [
    { freq: 311.13, ms: 85, gain: 0.32 },
    { freq: 0, ms: 20 },
    { freq: 233.08, ms: 130, gain: 0.34 },
  ],
}

function playWebSound(name) {
  try {
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || /** @type {any} */ (window).webkitAudioContext)
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    let time = ctx.currentTime
    for (const seg of SOUND_SPECS[name] || []) {
      const dur = seg.ms / 1000
      if (seg.freq > 0) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(seg.freq, time)
        gain.gain.setValueAtTime(0.001, time)
        gain.gain.exponentialRampToValueAtTime((seg.gain ?? 0.3) * 0.6, time + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.001, time + dur)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(time)
        osc.stop(time + dur)
      }
      time += dur
    }
    setTimeout(() => { void ctx.close().catch(() => {}) }, 600)
  } catch {}
}

async function getNativePlayer(name) {
  if (playerCache.has(name)) return playerCache.get(name)
  if (!audioMod?.createAudioPlayer || !fsMod?.File || !fsMod?.Paths?.cache) return null
  if (!writePromises.has(name)) {
    writePromises.set(name, (async () => {
      try {
        if (typeof audioMod.setAudioModeAsync === 'function') {
          await audioMod.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false })
        }
        const file = new fsMod.File(fsMod.Paths.cache, `lastcart-${name}-v1.wav`)
        await file.write(buildToneWav(SOUND_SPECS[name]))
        const player = audioMod.createAudioPlayer(file.uri)
        playerCache.set(name, player)
        return player
      } catch {
        return null
      }
    })())
  }
  return writePromises.get(name)
}

async function playTone(name) {
  if (Platform.OS === 'web') {
    playWebSound(name)
    return
  }
  try {
    const player = await getNativePlayer(name)
    if (!player) return
    if (typeof player.seekTo === 'function') {
      try { await player.seekTo(0) } catch {}
    }
    player.play()
  } catch {}
}

export function playScanBeep() {
  void playTone('scan')
}

export function playCollectedChime() {
  void playTone('collected')
}

export function playErrorBuzz() {
  void playTone('error')
}
