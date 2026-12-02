import { buildDiscreteWeights, getEligibleOptions } from './rng.js'

/**
 * Geometry constants aligned with whirlix-kit/assets/orbit-chassis.svg (640x640).
 */
export const CHASSIS_VIEWBOX = 640
export const CHASSIS_CENTER = 320
export const ROTOR_RADIUS = 228
export const HUB_RADIUS = 60

/**
 * Convert polar coordinates (0° = 12 o'clock, increasing clockwise) to SVG cartesian.
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number} angleDeg
 */
export function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180
  return {
    x: cx + r * Math.sin(rad),
    y: cy - r * Math.cos(rad),
  }
}

/**
 * Create an SVG wedge path from startAngle to endAngle.
 */
export function segmentPath(cx, cy, r, startAngle, endAngle) {
  const span = endAngle - startAngle
  if (span >= 359.999) {
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`
  }
  const start = polarToCartesian(cx, cy, r, startAngle)
  const end = polarToCartesian(cx, cy, r, endAngle)
  const largeArc = span > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${start.x.toFixed(3)} ${start.y.toFixed(3)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)} Z`
}

/**
 * Normalize any rotation angle into [0, 360).
 * @param {number} angleDeg
 */
export function normalizeAngle(angleDeg) {
  return ((angleDeg % 360) + 360) % 360
}

/**
 * Unicode-safe truncation using code-point array so grapheme/surrogate pairs are never split mid-point.
 * @param {string} text
 * @param {number} maxLength
 */
export function truncateLabel(text, maxLength) {
  const chars = Array.from(String(text || ''))
  if (chars.length <= maxLength) return chars.join('')
  if (maxLength <= 1) return '…'
  return chars.slice(0, maxLength - 1).join('').trimEnd() + '…'
}

/**
 * Compute readable text ink (#080F13 vs #E8F3EF) against a hex fill via WCAG relative luminance.
 * @param {string} hex
 */
export function getContrastInk(hex) {
  if (typeof hex !== 'string') return '#E8F3EF'
  const clean = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#E8F3EF'
  return computeContrastRatio(hex, '#080F13') >= computeContrastRatio(hex, '#E8F3EF') ? '#080F13' : '#E8F3EF'
}

/**
 * Compute WCAG 2.2 contrast ratio between two 6-digit hex colors.
 * @param {string} hexA
 * @param {string} hexB
 */
export function computeContrastRatio(hexA, hexB) {
  const lum = (hex) => {
    const clean = String(hex || '').replace('#', '')
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0
    const r = parseInt(clean.slice(0, 2), 16) / 255
    const g = parseInt(clean.slice(2, 4), 16) / 255
    const b = parseInt(clean.slice(4, 6), 16) / 255
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  }
  const l1 = lum(hexA)
  const l2 = lum(hexB)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Compute deterministic wheel wedges from the exact eligible cumulative weight distribution.
 * Zero-weight options in weighted mode and disabled options are excluded cleanly.
 * @param {Array} options
 * @param {boolean} weightedMode
 * @param {string[]} palette
 */
export function computeWedges(options, weightedMode, palette) {
  const eligible = getEligibleOptions(options, weightedMode)
  if (eligible.length === 0) return []

  const { units, totalUnits } = buildDiscreteWeights(eligible, weightedMode)
  if (totalUnits <= 0) return []

  const safePalette = Array.isArray(palette) && palette.length > 0 ? palette : ['#C4FF62', '#356B62']
  let cursor = 0

  return eligible.map((option, index) => {
    const weightUnits = units[index]
    const probability = weightUnits / totalUnits
    const spanAngle = probability * 360
    const startAngle = cursor
    const endAngle = index === eligible.length - 1 ? 360 : cursor + spanAngle
    cursor = endAngle
    const midAngle = startAngle + (endAngle - startAngle) / 2
    const fill = option.color || safePalette[index % safePalette.length]

    return {
      index,
      option,
      weightUnits,
      probability,
      startAngle,
      endAngle,
      spanAngle: endAngle - startAngle,
      midAngle,
      fill,
      textColor: getContrastInk(fill),
      path: segmentPath(CHASSIS_CENTER, CHASSIS_CENTER, ROTOR_RADIUS, startAngle, endAngle),
    }
  })
}

/**
 * Compute the final clockwise CSS rotation angle so the winning wedge interior lands under 0° (top pointer).
 * @param {{ currentRotation: number, wedges: Array, winningIndex: number, extraTurns?: number, interiorRatio?: number }} params
 */
export function computeSpinTarget({
  currentRotation,
  wedges,
  winningIndex,
  extraTurns = 6,
  interiorRatio = 0.5,
}) {
  const wedge = wedges[winningIndex]
  if (!wedge) {
    throw new RangeError(`Winning index ${winningIndex} out of bounds for ${wedges.length} wedges.`)
  }

  const margin = Math.min(wedge.spanAngle * 0.18, 4)
  const usableSpan = Math.max(0, wedge.spanAngle - margin * 2)
  const clampedRatio = Math.min(0.9, Math.max(0.1, interiorRatio))
  const targetPointerAngle = wedge.startAngle + margin + usableSpan * clampedRatio

  const desiredMod = normalizeAngle(360 - targetPointerAngle)
  const currentMod = normalizeAngle(currentRotation)
  const deltaMod = normalizeAngle(desiredMod - currentMod)

  return currentRotation + extraTurns * 360 + deltaMod
}

/**
 * Given a wheel rotation angle in degrees, resolve which wedge sits under the fixed 0° top pointer.
 * @param {Array} wedges
 * @param {number} rotationDeg
 */
export function resolveWedgeAtRotation(wedges, rotationDeg) {
  if (!Array.isArray(wedges) || wedges.length === 0) return null
  const pointerAngle = normalizeAngle(360 - normalizeAngle(rotationDeg))
  for (let i = 0; i < wedges.length; i += 1) {
    const w = wedges[i]
    if (pointerAngle >= w.startAngle && pointerAngle < w.endAngle) {
      return w
    }
  }
  return wedges[wedges.length - 1]
}
