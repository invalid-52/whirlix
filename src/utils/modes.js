import { defaultRandomUint32, selectWeightedIndex, shuffleArray } from './rng.js'

/**
 * Allocate shuffled names into balanced-size teams where sizes differ by at most 1.
 * @param {string[]} names
 * @param {{ mode: 'count' | 'size', value: number }} config
 * @param {() => number} [nextUint32]
 */
export function allocateTeams(names, config, nextUint32 = defaultRandomUint32) {
  const cleanNames = names.map((n) => String(n).trim()).filter(Boolean)
  if (cleanNames.length === 0) {
    return []
  }

  const shuffled = shuffleArray(cleanNames, nextUint32)
  const rawVal = Math.max(1, Math.floor(Number(config?.value) || 2))
  let teamCount = 2
  if (config?.mode === 'size') {
    teamCount = Math.max(1, Math.round(shuffled.length / rawVal))
    teamCount = Math.min(shuffled.length, teamCount)
  } else {
    teamCount = Math.min(shuffled.length, rawVal)
  }

  const teams = Array.from({ length: teamCount }, (_, i) => ({
    id: `team_${i + 1}`,
    label: `Team ${i + 1}`,
    members: [],
  }))

  for (let i = 0; i < shuffled.length; i += 1) {
    teams[i % teamCount].members.push(shuffled[i])
  }

  return teams
}

/**
 * Deterministic weighted scoring matrix calculation with transparent breakdown and tie handling.
 * Not random and not AI-generated.
 * @param {Array<{ id: string, text: string }>} options
 * @param {Array<{ id: string, name: string, weight: number }>} criteria
 * @param {Record<string, Record<string, number>>} scores
 */
export function computeMatrixRanking(options, criteria, scores) {
  if (!Array.isArray(options) || options.length === 0 || !Array.isArray(criteria) || criteria.length === 0) {
    return { rows: [], totalWeight: 0, usedEqualFallback: false }
  }

  const safeCriteria = criteria.map((c) => ({
    ...c,
    weight: Number.isFinite(Number(c.weight)) && Number(c.weight) >= 0 ? Math.min(100, Number(c.weight)) : 0,
  }))

  const rawTotalWeight = safeCriteria.reduce((acc, c) => acc + c.weight, 0)
  const usedEqualFallback = rawTotalWeight === 0
  const effectiveWeights = safeCriteria.map((c) =>
    usedEqualFallback ? 1 / safeCriteria.length : c.weight / rawTotalWeight,
  )

  const computed = options.map((opt) => {
    const optScores = scores?.[opt.id] || {}
    let weightedSum = 0
    const breakdown = safeCriteria.map((crit, idx) => {
      const rawScore = Number(optScores[crit.id])
      const boundedScore = Number.isFinite(rawScore) ? Math.min(10, Math.max(0, rawScore)) : 5
      const normalizedWeight = effectiveWeights[idx]
      const contribution = (boundedScore / 10) * 100 * normalizedWeight
      weightedSum += contribution
      return {
        criterionId: crit.id,
        criterionName: crit.name,
        rawScore: boundedScore,
        normalizedWeight,
        contribution,
      }
    })

    return {
      optionId: opt.id,
      text: opt.text,
      emoji: opt.emoji || '',
      totalScore: Math.round(weightedSum * 100) / 100,
      breakdown,
    }
  })

  computed.sort((a, b) => b.totalScore - a.totalScore)

  // Assign ranks with explicit tie detection
  const rows = computed.map((row, idx) => {
    let rank = 1
    if (idx > 0) {
      const prev = computed[idx - 1]
      rank = Math.abs(row.totalScore - prev.totalScore) < 1e-6 ? prev._rank : idx + 1
    }
    row._rank = rank
    return row
  })

  const rankCounts = new Map()
  for (const row of rows) {
    rankCounts.set(row._rank, (rankCounts.get(row._rank) || 0) + 1)
  }

  return {
    rows: rows.map(({ _rank, ...rest }) => ({
      ...rest,
      rank: _rank,
      isTie: (rankCounts.get(_rank) || 0) > 1,
    })),
    totalWeight: rawTotalWeight,
    usedEqualFallback,
  }
}

/**
 * Run an on-demand diagnostic Monte Carlo simulation without touching decision history.
 */
export function runProbabilitySimulation(options, weightedMode, rawDraws, nextUint32 = defaultRandomUint32) {
  const draws = Math.min(10000, Math.max(100, Math.floor(Number(rawDraws) || 1000)))
  if (!Array.isArray(options) || options.length < 2) {
    return { draws, rows: [] }
  }

  const counts = new Array(options.length).fill(0)
  let expectedProbs = []
  for (let d = 0; d < draws; d += 1) {
    const res = selectWeightedIndex(options, weightedMode, nextUint32)
    counts[res.index] += 1
  }

  // Compute theoretical probabilities cleanly
  const totalWeight = weightedMode
    ? options.reduce((acc, o) => acc + (Number.isFinite(Number(o.weight)) && Number(o.weight) > 0 ? Number(o.weight) : 1), 0)
    : options.length
  expectedProbs = options.map((o) =>
    weightedMode
      ? (Number.isFinite(Number(o.weight)) && Number(o.weight) > 0 ? Number(o.weight) : 1) / totalWeight
      : 1 / options.length,
  )

  const rows = options.map((opt, idx) => {
    const theoreticalPct = expectedProbs[idx] * 100
    const expectedCount = expectedProbs[idx] * draws
    const observedCount = counts[idx]
    const observedPct = (observedCount / draws) * 100
    return {
      id: opt.id,
      text: opt.text,
      theoreticalPct,
      expectedCount,
      observedCount,
      observedPct,
      deltaPct: observedPct - theoreticalPct,
    }
  })

  return { draws, rows }
}
