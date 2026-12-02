/**
 * Synthesized precision audio & optional haptic feedback.
 * Web Audio initializes strictly after a user gesture and only when opted in.
 */

let audioCtx = null
let lastTickMs = 0

function getAudioContext() {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined)
  }
  return audioCtx
}

/**
 * Play a subtle mechanical tick when a wedge boundary passes the pointer (bounded frequency).
 */
export function playPrecisionTick(enabled, volume = 0.7) {
  if (!enabled || volume <= 0) return
  const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (nowPerf - lastTickMs < 28) return
  lastTickMs = nowPerf

  try {
    const ctx = getAudioContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const safeVol = Math.min(1, Math.max(0.05, Number(volume) || 0.7))

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(920, now)
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.025)

    gain.gain.setValueAtTime(0.055 * safeVol, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.03)
  } catch {
    // Ignore audio errors silently
  }
}

/**
 * Play a warm, restrained two-note confirmation chime on decision reveal.
 */
export function playRevealChime(enabled, volume = 0.7) {
  if (!enabled || volume <= 0) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    const now = ctx.currentTime
    const safeVol = Math.min(1, Math.max(0.05, Number(volume) || 0.7))
    const notes = [523.25, 659.25]

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.09
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, start)

      gain.gain.setValueAtTime(0.001, start)
      gain.gain.linearRampToValueAtTime(0.075 * safeVol, start + 0.018)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.36)
    })
  } catch {
    // Ignore audio errors silently
  }
}

/**
 * Trigger light haptic pulse when supported and explicitly opted in.
 */
export function triggerHaptic(enabled, pattern = 14) {
  if (!enabled) return
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // Ignore
  }
}
