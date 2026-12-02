/**
 * Transparent Comparative Decision Matrix calculation engine.
 * Supports explicit 0–100 preference scoring and raw numeric min-max normalization
 * (benefit: higher-is-better, cost: lower-is-better).
 * Missing values are explicitly flagged and omitted from ranking rather than silently treated as 0.
 */

export function computeMatrixComparison(alternatives, criteria, cellValues) {
  if (!Array.isArray(alternatives) || alternatives.length === 0) {
    return {
      ok: false,
      error: 'Add at least 1 alternative to evaluate.',
      rows: [],
      incompleteRows: [],
      totalWeight: 0,
    }
  }

  if (!Array.isArray(criteria) || criteria.length === 0) {
    return {
      ok: false,
      error: 'Add at least 1 criterion.',
      rows: [],
      incompleteRows: [],
      totalWeight: 0,
    }
  }

  const safeCriteria = criteria.map((c) => {
    const rawW = Number(c.weight)
    return {
      ...c,
      scaleType: c.scaleType === 'raw' ? 'raw' : 'preference',
      direction: c.direction === 'cost' ? 'cost' : 'benefit',
      unit: c.unit ? String(c.unit).slice(0, 12) : '',
      weight: Number.isFinite(rawW) && rawW >= 0 ? Math.min(1000, rawW) : 0,
    }
  })

  const totalWeight = safeCriteria.reduce((acc, c) => acc + c.weight, 0)
  if (totalWeight <= 0) {
    return {
      ok: false,
      error: 'All criterion importance weights are zero. Set at least one positive weight to rank.',
      rows: [],
      incompleteRows: [],
      totalWeight: 0,
    }
  }

  const normalizedWeights = safeCriteria.map((c) => c.weight / totalWeight)

  // Compute min/max across valid numeric entries per raw criterion
  const rawBounds = safeCriteria.map((c) => {
    if (c.scaleType !== 'raw') return { min: 0, max: 100 }
    const nums = []
    for (const alt of alternatives) {
      const raw = cellValues?.[alt.id]?.[c.id]
      if (raw !== '' && raw !== null && raw !== undefined) {
        const num = Number(raw)
        if (Number.isFinite(num)) nums.push(num)
      }
    }
    if (nums.length === 0) return { min: 0, max: 0 }
    return { min: Math.min(...nums), max: Math.max(...nums) }
  })

  const completeRows = []
  const incompleteRows = []

  for (const alt of alternatives) {
    const altCells = cellValues?.[alt.id] || {}
    const missingCriteria = []
    const breakdown = []
    let weightedTotal = 0

    for (let idx = 0; idx < safeCriteria.length; idx += 1) {
      const crit = safeCriteria[idx]
      const raw = altCells[crit.id]
      const isMissing = raw === '' || raw === null || raw === undefined || !Number.isFinite(Number(raw))

      if (isMissing) {
        missingCriteria.push(crit.name)
        continue
      }

      const numVal = Number(raw)
      let normalized01 = 0

      if (crit.scaleType === 'preference') {
        const bounded = Math.min(100, Math.max(0, numVal))
        normalized01 = bounded / 100
      } else {
        const { min, max } = rawBounds[idx]
        if (max === min) {
          // Documented equal-value convention: identical values across alternatives receive full 1.0 parity
          normalized01 = 1
        } else if (crit.direction === 'cost') {
          normalized01 = (max - numVal) / (max - min)
        } else {
          normalized01 = (numVal - min) / (max - min)
        }
      }

      const normalizedScore100 = normalized01 * 100
      const contribution = normalizedScore100 * normalizedWeights[idx]
      weightedTotal += contribution

      breakdown.push({
        criterionId: crit.id,
        criterionName: crit.name,
        rawValue: numVal,
        unit: crit.unit,
        scaleType: crit.scaleType,
        direction: crit.direction,
        normalizedScore: normalizedScore100,
        normalizedWeight: normalizedWeights[idx],
        contribution,
      })
    }

    if (missingCriteria.length > 0) {
      incompleteRows.push({
        alternativeId: alt.id,
        text: alt.text,
        missingCriteria,
      })
      continue
    }

    // Factual strengths & trade-offs derived solely from normalized scores
    const sortedByNorm = [...breakdown].sort((a, b) => b.normalizedScore - a.normalizedScore)
    const strongest = sortedByNorm[0]
    const weakest = sortedByNorm[sortedByNorm.length - 1]
    const summaryNote =
      breakdown.length >= 2 && strongest.normalizedScore - weakest.normalizedScore >= 5
        ? `Strongest on ${strongest.criterionName} (${strongest.normalizedScore.toFixed(0)}/100); lowest on ${weakest.criterionName} (${weakest.normalizedScore.toFixed(0)}/100).`
        : `Balanced across ${breakdown.length} evaluated criteria.`

    completeRows.push({
      alternativeId: alt.id,
      text: alt.text,
      totalScore: Math.round(weightedTotal * 100) / 100,
      rawTotalPrecision: weightedTotal,
      breakdown,
      summaryNote,
    })
  }

  completeRows.sort((a, b) => b.rawTotalPrecision - a.rawTotalPrecision)

  const rankCounts = new Map()
  const ranked = completeRows.map((row, idx) => {
    let rank = 1
    if (idx > 0) {
      const prev = completeRows[idx - 1]
      rank = Math.abs(row.totalScore - prev.totalScore) < 1e-6 ? prev._rank : idx + 1
    }
    row._rank = rank
    rankCounts.set(rank, (rankCounts.get(rank) || 0) + 1)
    return row
  })

  const topScore = ranked.length > 0 ? ranked[0].totalScore : 0

  return {
    ok: true,
    error: null,
    totalWeight,
    rows: ranked.map(({ _rank, ...rest }) => ({
      ...rest,
      rank: _rank,
      isTie: (rankCounts.get(_rank) || 0) > 1,
      gapFromLeader: Math.round((topScore - rest.totalScore) * 100) / 100,
    })),
    incompleteRows,
  }
}
