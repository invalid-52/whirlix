import { defaultRandomUint32, randomBigInt, randomInt } from './rng.js'

export const MAX_DICE_COUNT = 50
export const MIN_DICE_SIDES = 2
export const MAX_DICE_SIDES = 1000
export const MAX_RANDOM_NUMBER_COUNT = 200
export const MIN_BIGINT_BOUND = -1000000000000n
export const MAX_BIGINT_BOUND = 1000000000000n

/**
 * Roll `count` fair dice with `sides` faces each using unbiased rejection sampling.
 */
export function rollDice({ count = 1, sides = 6 }, nextUint32 = defaultRandomUint32) {
  const safeCount = Math.min(MAX_DICE_COUNT, Math.max(1, Math.floor(Number(count) || 1)))
  const safeSides = Math.min(MAX_DICE_SIDES, Math.max(MIN_DICE_SIDES, Math.floor(Number(sides) || 6)))

  const rolls = []
  let sum = 0
  for (let i = 0; i < safeCount; i += 1) {
    const face = randomInt(safeSides, nextUint32) + 1
    rolls.push(face)
    sum += face
  }

  return {
    count: safeCount,
    sides: safeSides,
    rolls,
    sum,
    average: Math.round((sum / safeCount) * 100) / 100,
  }
}

/**
 * Generate inclusive integer draws in [min, max] using BigInt arithmetic.
 * When `unique` is true, uses memory-bounded sparse Fisher-Yates (Map-based) so
 * drawing near full population or from huge ranges completes in O(count) with zero rejection loops.
 */
export function generateRandomNumbers(
  { min = 1, max = 100, count = 1, unique = false },
  nextUint32 = defaultRandomUint32,
) {
  let minBig
  let maxBig
  try {
    minBig = BigInt(String(min).trim())
    maxBig = BigInt(String(max).trim())
  } catch {
    return { ok: false, error: 'Minimum and maximum must be valid integers.', values: [] }
  }

  if (minBig < MIN_BIGINT_BOUND || maxBig > MAX_BIGINT_BOUND) {
    return {
      ok: false,
      error: `Supported integer bounds are ${MIN_BIGINT_BOUND.toString()} to ${MAX_BIGINT_BOUND.toString()}.`,
      values: [],
    }
  }

  if (minBig > maxBig) {
    return { ok: false, error: 'Minimum cannot exceed maximum.', values: [] }
  }

  const safeCount = Math.floor(Number(count) || 1)
  if (safeCount < 1 || safeCount > MAX_RANDOM_NUMBER_COUNT) {
    return {
      ok: false,
      error: `Count must be between 1 and ${MAX_RANDOM_NUMBER_COUNT}.`,
      values: [],
    }
  }

  const rangeSize = maxBig - minBig + 1n
  if (unique && BigInt(safeCount) > rangeSize) {
    return {
      ok: false,
      error: `Cannot draw ${safeCount} unique integers from a range of size ${rangeSize.toString()}.`,
      values: [],
    }
  }

  if (!unique) {
    const values = []
    for (let i = 0; i < safeCount; i += 1) {
      const offset = randomBigInt(rangeSize, nextUint32)
      values.push((minBig + offset).toString())
    }
    return { ok: true, error: null, values, rangeSize: rangeSize.toString() }
  }

  // Sparse partial Fisher-Yates using Map<bigint, bigint>
  const swaps = new Map()
  const values = []
  for (let i = 0; i < safeCount; i += 1) {
    const iBig = BigInt(i)
    const remaining = rangeSize - iBig
    const jBig = iBig + randomBigInt(remaining, nextUint32)

    const valAtJ = swaps.has(jBig) ? swaps.get(jBig) : jBig
    const valAtI = swaps.has(iBig) ? swaps.get(iBig) : iBig
    swaps.set(jBig, valAtI)
    values.push((minBig + valAtJ).toString())
  }

  return { ok: true, error: null, values, rangeSize: rangeSize.toString() }
}
