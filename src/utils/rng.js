/**
 * Cryptographically strong, unbiased random sampling utilities.
 * Supports injectable 32-bit unsigned integer RNG for deterministic testing.
 */

export const UINT32_RANGE = 0x100000000
export const WEIGHT_SCALE = 100
export const MIN_WEIGHT = 0
export const MAX_WEIGHT = 1000

/**
 * Default CSPRNG producing an unsigned 32-bit integer using Web Crypto.
 * @returns {number}
 */
export function defaultRandomUint32() {
  const cryptoObj = globalThis.crypto
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure Web Crypto getRandomValues is unavailable in this environment.')
  }
  const buf = new Uint32Array(1)
  cryptoObj.getRandomValues(buf)
  return buf[0] >>> 0
}

/**
 * Unbiased integer in [0, max) using rejection sampling over 2^32.
 * Eliminates modulo bias completely.
 * @param {number} max
 * @param {() => number} [nextUint32]
 * @returns {number}
 */
export function randomInt(max, nextUint32 = defaultRandomUint32) {
  if (!Number.isInteger(max) || max < 1 || max > UINT32_RANGE) {
    throw new RangeError(`randomInt max must be an integer between 1 and ${UINT32_RANGE}. Received: ${max}`)
  }
  if (max === 1) return 0

  const limit = Math.floor(UINT32_RANGE / max) * max
  for (let attempt = 0; attempt < 2048; attempt += 1) {
    const value = nextUint32() >>> 0
    if (value < limit) {
      return value % max
    }
  }
  throw new Error('Rejection sampling exceeded maximum retry threshold.')
}

/**
 * Unbiased BigInt in [0n, maxExclusive) using multi-word rejection sampling.
 * Prevents IEEE-754 overflow on large or negative-spanning inclusive integer ranges.
 * @param {bigint} maxExclusive
 * @param {() => number} [nextUint32]
 * @returns {bigint}
 */
export function randomBigInt(maxExclusive, nextUint32 = defaultRandomUint32) {
  if (typeof maxExclusive !== 'bigint' || maxExclusive < 1n) {
    throw new RangeError('randomBigInt maxExclusive must be a BigInt >= 1n')
  }
  if (maxExclusive === 1n) return 0n

  const bitLen = maxExclusive.toString(2).length
  const words = Math.max(1, Math.ceil(bitLen / 32))
  const totalSpace = 1n << BigInt(words * 32)
  const limit = (totalSpace / maxExclusive) * maxExclusive

  for (let attempt = 0; attempt < 2048; attempt += 1) {
    let candidate = 0n
    for (let w = 0; w < words; w += 1) {
      candidate = (candidate << 32n) | BigInt(nextUint32() >>> 0)
    }
    if (candidate < limit) {
      return candidate % maxExclusive
    }
  }
  throw new Error('BigInt rejection sampling exceeded maximum retry threshold.')
}

/**
 * Uniform float in [0, 1) derived from a 32-bit unsigned integer.
 * @param {() => number} [nextUint32]
 * @returns {number}
 */
export function randomFloat(nextUint32 = defaultRandomUint32) {
  return (nextUint32() >>> 0) / UINT32_RANGE
}

/**
 * Clamp and quantize an option weight to fixed 0.01 precision.
 * Zero is preserved explicitly as an ineligible weight in weighted mode.
 * @param {unknown} rawWeight
 * @returns {number}
 */
export function normalizeWeight(rawWeight) {
  if (rawWeight === '' || rawWeight === null || rawWeight === undefined) return 1
  const num = Number(rawWeight)
  if (!Number.isFinite(num) || num < 0) return 1
  if (num === 0) return 0
  const clamped = Math.min(MAX_WEIGHT, Math.max(0, num))
  return Math.round(clamped * WEIGHT_SCALE) / WEIGHT_SCALE
}

/**
 * Determine whether an option is eligible for selection in the active mode.
 * Disabled options are always excluded; zero-weight options are excluded in weighted mode.
 * @param {{ enabled?: boolean, weight?: number }} opt
 * @param {boolean} weightedMode
 */
export function isOptionEligible(opt, weightedMode) {
  if (!opt || opt.enabled === false) return false
  if (!weightedMode) return true
  return normalizeWeight(opt.weight) > 0
}

/**
 * Filter an option list down to eligible items for the given mode.
 * @template T
 * @param {T[]} options
 * @param {boolean} weightedMode
 * @returns {T[]}
 */
export function getEligibleOptions(options, weightedMode) {
  if (!Array.isArray(options)) return []
  return options.filter((opt) => isOptionEligible(opt, weightedMode))
}

/**
 * Convert options into bounded discrete integer weights and cumulative sums.
 * Used identically by both the RNG sampler and the wheel wedge geometry builder.
 * @param {Array<{ enabled?: boolean, weight?: number }>} options
 * @param {boolean} weightedMode
 */
export function buildDiscreteWeights(options, weightedMode) {
  if (!Array.isArray(options) || options.length === 0) {
    return { units: [], cumulative: [], totalUnits: 0 }
  }

  const units = options.map((opt) => {
    if (opt?.enabled === false) return 0
    if (!weightedMode) return 1
    const normalized = normalizeWeight(opt?.weight)
    return Math.round(normalized * WEIGHT_SCALE)
  })

  const cumulative = []
  let running = 0
  for (let i = 0; i < units.length; i += 1) {
    running += units[i]
    cumulative.push(running)
  }

  return { units, cumulative, totalUnits: running }
}

/**
 * Select an eligible option index cleanly via unbiased sampling over discrete cumulative weights.
 * @param {Array<{ enabled?: boolean, weight?: number }>} options
 * @param {boolean} weightedMode
 * @param {() => number} [nextUint32]
 * @returns {{ index: number, ticket: number, totalUnits: number, probability: number }}
 */
export function selectWeightedIndex(options, weightedMode, nextUint32 = defaultRandomUint32) {
  const { units, cumulative, totalUnits } = buildDiscreteWeights(options, weightedMode)
  if (totalUnits <= 0 || units.length === 0) {
    throw new Error('Cannot select: no eligible options with positive weight.')
  }

  const ticket = randomInt(totalUnits, nextUint32)
  // Binary search for first cumulative[i] > ticket (naturally skips 0-unit entries!)
  let low = 0
  let high = cumulative.length - 1
  while (low < high) {
    const mid = (low + high) >>> 1
    if (ticket < cumulative[mid]) {
      high = mid
    } else {
      low = mid + 1
    }
  }

  return {
    index: low,
    ticket,
    totalUnits,
    probability: units[low] / totalUnits,
  }
}

/**
 * Draw `count` unique picks without replacement, recomputing conditional probabilities after each draw.
 * @template T
 * @param {T[]} eligibleOptions
 * @param {boolean} weightedMode
 * @param {number} count
 * @param {() => number} [nextUint32]
 */
export function selectBatchWithoutReplacement(
  eligibleOptions,
  weightedMode,
  count,
  nextUint32 = defaultRandomUint32,
) {
  if (!Array.isArray(eligibleOptions) || !Number.isInteger(count) || count < 1 || count > eligibleOptions.length) {
    throw new RangeError(`Requested batch count (${count}) exceeds eligible pool (${eligibleOptions?.length ?? 0}).`)
  }

  const remaining = [...eligibleOptions]
  const picks = []
  for (let step = 0; step < count; step += 1) {
    const res = selectWeightedIndex(remaining, weightedMode, nextUint32)
    const [picked] = remaining.splice(res.index, 1)
    picks.push({
      step: step + 1,
      option: picked,
      conditionalProbability: res.probability,
      remainingBeforeDraw: remaining.length + 1,
    })
  }
  return picks
}

/**
 * Unbiased Fisher-Yates shuffle using randomInt.
 * Returns a new shuffled array without mutating the input.
 * @template T
 * @param {readonly T[]} items
 * @param {() => number} [nextUint32]
 * @returns {T[]}
 */
export function shuffleArray(items, nextUint32 = defaultRandomUint32) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1, nextUint32)
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy
}
