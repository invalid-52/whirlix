/**
 * Real-data Decision Analytics computed strictly from local journal records.
 * Never fabricates numbers; aggregates only compatible populations for Expected vs Observed odds.
 */

export function computeHistoryAnalytics(history, { modeFilter = 'all', configFilter = 'all' } = {}) {
  const records = Array.isArray(history) ? history : []
  const filtered = records.filter((rec) => {
    if (modeFilter !== 'all' && rec.mode !== modeFilter) return false
    return true
  })

  const totalDecisions = filtered.length
  const spinCount = filtered.filter((r) => r.mode === 'wheel').length
  const uniqueSessions = new Set(filtered.map((r) => r.sessionId || r.title || r.id)).size

  // Mode distribution
  const modeCountsMap = new Map()
  for (const r of filtered) {
    const key = r.mode || 'wheel'
    modeCountsMap.set(key, (modeCountsMap.get(key) || 0) + 1)
  }
  const modeDistribution = Array.from(modeCountsMap.entries())
    .map(([mode, count]) => ({
      mode,
      count,
      sharePct: totalDecisions > 0 ? (count / totalDecisions) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count)

  // Group compatible spin/pick records by configuration signature (title + sorted snapshot)
  // so Expected vs Observed never pools changing wheels under false equal-odds assumptions!
  const configGroups = new Map()
  for (const rec of filtered) {
    if (!Array.isArray(rec.optionOdds) || rec.optionOdds.length === 0) continue
    if (rec.isBatch) continue // Batch picks use conditional dependent draws; kept separate
    const odds = rec.optionOdds.map(({ id, text, probability }) => [id, text, probability])
    odds.sort((a, b) => a[0].localeCompare(b[0]))
    const signature = JSON.stringify([rec.mode, rec.title, odds])
    if (!configGroups.has(signature)) {
      configGroups.set(signature, {
        signature,
        title: rec.title || 'Wheel Configuration',
        draws: 0,
        options: new Map(),
      })
    }
    const group = configGroups.get(signature)
    group.draws += 1
    for (const opt of rec.optionOdds) {
      if (!group.options.has(opt.id)) {
        group.options.set(opt.id, {
          id: opt.id,
          label: opt.text,
          expectedCount: 0,
          observedCount: 0,
        })
      }
      const entry = group.options.get(opt.id)
      entry.expectedCount += opt.probability
      if (rec.resultId && rec.resultId === opt.id) {
        entry.observedCount += 1
      } else if (!rec.resultId && rec.resultText === opt.text) {
        entry.observedCount += 1
      }
    }
  }

  const compatibleConfigurations = Array.from(configGroups.values()).sort((a, b) => b.draws - a.draws)
  const selectedConfig =
    configFilter !== 'all'
      ? compatibleConfigurations.find((g) => g.signature === configFilter) || compatibleConfigurations[0] || null
      : compatibleConfigurations[0] || null

  const expectedVsObserved = selectedConfig
    ? Array.from(selectedConfig.options.values()).map((o) => ({
        ...o,
        expectedCount: Math.round(o.expectedCount * 100) / 100,
        delta: Math.round((o.observedCount - o.expectedCount) * 100) / 100,
      }))
    : []

  // Top outcome across compatible selected config or overall spin results (handling ties)
  const outcomeCounts = new Map()
  for (const rec of filtered) {
    if (rec.mode !== 'wheel' && rec.mode !== 'quick-pick' && rec.mode !== 'choice-cards') continue
    if (rec.isBatch) continue
    const key = `${rec.resultText}@@${rec.title}`
    if (!outcomeCounts.has(key)) {
      outcomeCounts.set(key, { label: rec.resultText, title: rec.title, count: 0 })
    }
    outcomeCounts.get(key).count += 1
  }
  const sortedOutcomes = Array.from(outcomeCounts.values()).sort((a, b) => b.count - a.count)
  const maxOutcomeCount = sortedOutcomes.length > 0 ? sortedOutcomes[0].count : 0
  const topOutcomes = sortedOutcomes.filter((o) => o.count === maxOutcomeCount && o.count > 0)

  const excludedBatchCount = filtered.filter((r) => r.isBatch).length

  return {
    totalDecisions,
    spinCount,
    uniqueSessions,
    modeDistribution,
    compatibleConfigurations,
    selectedConfig,
    expectedVsObserved,
    topOutcomes,
    maxOutcomeCount,
    excludedBatchCount,
  }
}
