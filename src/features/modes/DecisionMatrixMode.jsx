import { useEffect, useMemo, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { computeMatrixComparison } from '../../utils/matrix.js'
import { downloadBlob } from '../../utils/share.js'
import { createId, escapeCsvCell, sanitizeText } from '../../utils/validation.js'

const DEFAULT_CRITERIA = [
  { id: 'crit_impact', name: 'Impact / Fit', weight: 40, scaleType: 'preference', direction: 'benefit', unit: '' },
  { id: 'crit_cost', name: 'Effort / Cost', weight: 35, scaleType: 'preference', direction: 'benefit', unit: '' },
  { id: 'crit_speed', name: 'Speed', weight: 25, scaleType: 'preference', direction: 'benefit', unit: '' },
]

/**
 * Transparent Comparative Decision Matrix with 0–100 preference and raw numeric min-max criteria,
 * sensitivity comparison without mutating baseline until applied, incomplete-row handling, and safe export.
 */
export function DecisionMatrixMode({ activeTitle, enabledOptions, initialCriteria, onRecordResult }) {
  const [baselineCriteria, setBaselineCriteria] = useState(() =>
    Array.isArray(initialCriteria) && initialCriteria.length > 0 ? initialCriteria : DEFAULT_CRITERIA,
  )
  const [sensitivityCriteria, setSensitivityCriteria] = useState(null)
  const [newCritName, setNewCritName] = useState('')
  const [cells, setCells] = useState({})
  const [expandedAltId, setExpandedAltId] = useState(null)

  // Initialize default preference 50 only for fresh rows when needed; keep user blank edits explicit
  useEffect(() => {
    setCells((prev) => {
      const next = { ...prev }
      for (const opt of enabledOptions) {
        if (!next[opt.id]) {
          const row = {}
          for (const c of baselineCriteria) {
            row[c.id] = c.scaleType === 'preference' ? 50 : ''
          }
          next[opt.id] = row
        }
      }
      return next
    })
  }, [enabledOptions, baselineCriteria])

  const activeCriteria = sensitivityCriteria || baselineCriteria
  const isComparingSensitivity = Boolean(sensitivityCriteria)

  const baselineResult = useMemo(
    () => computeMatrixComparison(enabledOptions, baselineCriteria, cells),
    [enabledOptions, baselineCriteria, cells],
  )
  const activeResult = useMemo(
    () => computeMatrixComparison(enabledOptions, activeCriteria, cells),
    [enabledOptions, activeCriteria, cells],
  )

  const updateCriterion = (critId, patch) => {
    const updater = (list) => list.map((c) => (c.id === critId ? { ...c, ...patch } : c))
    if (sensitivityCriteria) {
      setSensitivityCriteria((prev) => updater(prev))
    } else {
      setBaselineCriteria((prev) => updater(prev))
    }
  }

  const handleCellChange = (altId, critId, rawValue) => {
    setCells((prev) => ({
      ...prev,
      [altId]: {
        ...(prev[altId] || {}),
        [critId]: rawValue,
      },
    }))
  }

  const handleAddCriterion = (e) => {
    e.preventDefault()
    const clean = sanitizeText(newCritName, 32)
    if (!clean || baselineCriteria.length >= 8) return
    const nextCrit = {
      id: createId('crit'),
      name: clean,
      weight: 25,
      scaleType: 'preference',
      direction: 'benefit',
      unit: '',
    }
    setBaselineCriteria((prev) => [...prev, nextCrit])
    setSensitivityCriteria(null)
    setNewCritName('')
  }

  const applyWeightPreset = (preset) => {
    const target = [...baselineCriteria]
    if (target.length === 0) return
    const next = target.map((c, idx) => {
      if (preset === 'equal') return { ...c, weight: 25 }
      if (preset === 'first-heavy') return { ...c, weight: idx === 0 ? 60 : 20 }
      return { ...c, weight: idx === target.length - 1 ? 50 : 25 }
    })
    setSensitivityCriteria(next)
  }

  const handleExportCsv = () => {
    if (!activeResult.ok) return
    const header = [
      'Rank',
      'Alternative',
      ...activeCriteria.map((c) => `${c.name} (${c.scaleType === 'raw' ? c.direction : '0-100'})`),
      'Weighted Score /100',
    ].map(escapeCsvCell).join(',')
    const rows = activeResult.rows.map((r) =>
      [
        r.rank,
        escapeCsvCell(r.text),
        ...activeCriteria.map((c) => escapeCsvCell(cells?.[r.alternativeId]?.[c.id] ?? '')),
        r.totalScore.toFixed(2),
      ].join(','),
    )
    downloadBlob('whirlix-decision-matrix.csv', [header, ...rows].join('\n'), 'text/csv;charset=utf-8')
  }

  const handleExportJson = () => {
    downloadBlob(
      'whirlix-decision-matrix.json',
      JSON.stringify(
        { brand: 'Whirlix', title: activeTitle, criteria: activeCriteria, cells, ranking: activeResult.rows },
        null,
        2,
      ),
      'application/json',
    )
  }

  const handleLogComparison = () => {
    if (!activeResult.ok || activeResult.rows.length === 0) return
    const leader = activeResult.rows[0]
    onRecordResult({
      mode: 'decision-matrix',
      resultId: leader.alternativeId,
      resultText: `${leader.text} (${leader.totalScore.toFixed(1)}/100${leader.isTie ? ' · Tied' : ''})`,
      probability: null,
      snapshot: activeResult.rows.map((r) => `${r.text}: ${r.totalScore.toFixed(1)}`),
    })
  }

  return (
    <section className="mode-stage-card" aria-label="Decision Matrix comparative workspace">
      <div className="mode-stage-header">
        <div>
          <span className="eyebrow-mono">03 / DECISION MATRIX</span>
          <h2 className="mode-stage-title">Make trade-offs visible.</h2>
          <p className="mode-disclaimer">
            Transparent weighted scoring based strictly on your entries — not random chance, AI advice, or medical/legal/financial guidance.
          </p>
        </div>
        <span className="status-chip">
          {isComparingSensitivity ? 'Sensitivity Draft Active' : 'Baseline Active'}
        </span>
      </div>

      {/* Criteria Configuration */}
      <div className="matrix-criteria-grid">
        {activeCriteria.map((c) => (
          <div key={c.id} className="criterion-card">
            <div className="criterion-card-top">
              <input
                type="text"
                className="criterion-name-input"
                value={c.name}
                maxLength={32}
                aria-label="Criterion label"
                onChange={(e) => updateCriterion(c.id, { name: e.target.value })}
              />
              {baselineCriteria.length > 1 && !sensitivityCriteria && (
                <button
                  type="button"
                  className="btn-icon-sm danger"
                  onClick={() => setBaselineCriteria((prev) => prev.filter((x) => x.id !== c.id))}
                  aria-label={`Remove criterion ${c.name}`}
                >
                  <IconSvg name="close" size={12} />
                </button>
              )}
            </div>

            <div className="criterion-controls-row">
              <label className="mini-field">
                <span>Weight</span>
                <input
                  type="number"
                  className="mini-input weight-input"
                  min={0}
                  max={1000}
                  step={5}
                  value={c.weight}
                  aria-label={`${c.name} importance weight`}
                  onChange={(e) => updateCriterion(c.id, { weight: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>

              <select
                className="mini-input"
                aria-label={`${c.name} scale type`}
                value={c.scaleType}
                onChange={(e) => updateCriterion(c.id, { scaleType: e.target.value })}
              >
                <option value="preference">0–100 score</option>
                <option value="raw">Raw numeric</option>
              </select>

              {c.scaleType === 'raw' && (
                <>
                  <select
                    className="mini-input"
                    aria-label={`${c.name} optimization direction`}
                    value={c.direction}
                    onChange={(e) => updateCriterion(c.id, { direction: e.target.value })}
                  >
                    <option value="benefit">Higher is better</option>
                    <option value="cost">Lower is better</option>
                  </select>
                  <input
                    type="text"
                    className="mini-input"
                    style={{ width: 64 }}
                    value={c.unit || ''}
                    maxLength={12}
                    placeholder="Unit"
                    aria-label={`${c.name} unit`}
                    onChange={(e) => updateCriterion(c.id, { unit: e.target.value })}
                  />
                </>
              )}
            </div>
          </div>
        ))}

        {baselineCriteria.length < 8 && !sensitivityCriteria && (
          <form className="criterion-add-form" onSubmit={handleAddCriterion}>
            <input
              type="text"
              className="mini-input"
              value={newCritName}
              maxLength={32}
              onChange={(e) => setNewCritName(e.target.value)}
              placeholder="+ Add criterion"
              aria-label="New criterion name"
            />
            <button type="submit" className="btn-chip" disabled={!newCritName.trim()}>
              Add
            </button>
          </form>
        )}
      </div>

      {/* Sensitivity Sliders & Weight Presets */}
      <div className="matrix-sensitivity-bar">
        <div className="sensitivity-head">
          <span className="eyebrow-mono">WHAT-IF SENSITIVITY SLIDERS</span>
          <div className="sensitivity-presets">
            <button type="button" className="btn-text-sm" onClick={() => applyWeightPreset('equal')}>
              Equal weights
            </button>
            <button type="button" className="btn-text-sm" onClick={() => applyWeightPreset('first-heavy')}>
              Prioritize #1
            </button>
            {isComparingSensitivity && (
              <>
                <button
                  type="button"
                  className="btn-chip"
                  onClick={() => {
                    setBaselineCriteria(sensitivityCriteria)
                    setSensitivityCriteria(null)
                  }}
                >
                  Apply to baseline
                </button>
                <button type="button" className="btn-text-sm danger" onClick={() => setSensitivityCriteria(null)}>
                  Discard draft
                </button>
              </>
            )}
          </div>
        </div>
        <div className="sensitivity-sliders-grid">
          {activeCriteria.map((c) => (
            <label key={c.id} className="sensitivity-slider-item">
              <span>
                {c.name}: <strong className="mono-num">{c.weight}</strong>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.min(100, c.weight)}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  const base = sensitivityCriteria || baselineCriteria.map((x) => ({ ...x }))
                  setSensitivityCriteria(base.map((x) => (x.id === c.id ? { ...x, weight: val } : x)))
                }}
              />
            </label>
          ))}
        </div>
      </div>

      {!activeResult.ok && (
        <div className="alert-banner is-error" role="alert">
          <span>{activeResult.error}</span>
        </div>
      )}

      {enabledOptions.length > 0 && (
        <div className="matrix-table-wrap">
          <table className="matrix-table">
            <thead>
              <tr>
                <th scope="col">Alternative</th>
                {activeCriteria.map((c) => {
                  const normPct = activeResult.totalWeight > 0 ? ((c.weight / activeResult.totalWeight) * 100).toFixed(0) : '0'
                  return (
                    <th key={c.id} scope="col">
                      {c.name} <span className="muted-mono">({normPct}%)</span>
                      <div className="muted-mono">
                        {c.scaleType === 'raw' ? `${c.direction === 'cost' ? '↓ cost' : '↑ benefit'} ${c.unit || ''}` : '0–100'}
                      </div>
                    </th>
                  )
                })}
                <th scope="col">Weighted /100</th>
              </tr>
            </thead>
            <tbody>
              {enabledOptions.map((opt) => {
                const rankedRow = activeResult.rows.find((r) => r.alternativeId === opt.id)
                const incomplete = activeResult.incompleteRows.find((r) => r.alternativeId === opt.id)
                return (
                  <tr key={opt.id}>
                    <td className="matrix-choice-cell">{opt.text}</td>
                    {activeCriteria.map((c) => {
                      const val = cells?.[opt.id]?.[c.id] ?? ''
                      return (
                        <td key={c.id}>
                          <input
                            type="number"
                            className="matrix-score-input"
                            min={c.scaleType === 'preference' ? 0 : undefined}
                            max={c.scaleType === 'preference' ? 100 : undefined}
                            step="any"
                            placeholder={c.scaleType === 'raw' ? '—' : '50'}
                            aria-label={`${opt.text} value for ${c.name}`}
                            value={val}
                            onChange={(e) => handleCellChange(opt.id, c.id, e.target.value)}
                          />
                        </td>
                      )
                    })}
                    <td className="matrix-total-cell">
                      {rankedRow ? (
                        <strong>{rankedRow.totalScore.toFixed(1)}</strong>
                      ) : (
                        <span className="muted-mono" title={`Missing: ${incomplete?.missingCriteria.join(', ')}`}>
                          Incomplete
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeResult.incompleteRows.length > 0 && (
        <div className="alert-banner is-warn" role="status">
          <span>
            Incomplete rows omitted from ranking (not treated as zero):{' '}
            {activeResult.incompleteRows
              .map((r) => `${r.text} (missing ${r.missingCriteria.join(', ')})`)
              .join('; ')}
          </span>
        </div>
      )}

      {/* Ranked Results with Before/After Delta & Contribution Breakdown */}
      {activeResult.rows.length > 0 && (
        <div className="matrix-ranking-list" aria-live="polite">
          {activeResult.rows.map((row) => {
            const baseRow = baselineResult.rows.find((b) => b.alternativeId === row.alternativeId)
            const rankDelta = baseRow ? baseRow.rank - row.rank : 0
            return (
              <div key={row.alternativeId} className={`matrix-rank-row${row.rank === 1 ? ' is-leader' : ''}`}>
                <button
                  type="button"
                  className="matrix-rank-trigger"
                  onClick={() => setExpandedAltId(expandedAltId === row.alternativeId ? null : row.alternativeId)}
                  aria-expanded={expandedAltId === row.alternativeId}
                >
                  <span className="rank-badge">
                    #{row.rank}
                    {row.isTie ? ' TIE' : ''}
                  </span>
                  <span className="rank-name">{row.text}</span>
                  {isComparingSensitivity && rankDelta !== 0 && (
                    <span className="status-chip">
                      {rankDelta > 0 ? `↑ +${rankDelta}` : `↓ ${rankDelta}`} vs baseline
                    </span>
                  )}
                  <span className="matrix-score-pill">{row.totalScore.toFixed(1)} / 100</span>
                </button>

                <div className="matrix-bar-track" aria-hidden="true">
                  <div
                    className="matrix-bar-fill"
                    style={{ width: `${Math.max(2, row.totalScore)}%` }}
                  />
                </div>

                {expandedAltId === row.alternativeId && (
                  <div className="matrix-breakdown-box">
                    <p className="mode-disclaimer">{row.summaryNote}</p>
                    <div className="matrix-breakdown">
                      {row.breakdown.map((b) => (
                        <span key={b.criterionId} className="breakdown-chip">
                          {b.criterionName}: {b.rawValue}
                          {b.unit ? ` ${b.unit}` : ''} → {b.normalizedScore.toFixed(1)}/100 ×{' '}
                          {(b.normalizedWeight * 100).toFixed(0)}% = {b.contribution.toFixed(1)} pts
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <div className="mode-stage-actions">
        <button
          type="button"
          className="btn-primary-lg"
          disabled={!activeResult.ok || activeResult.rows.length === 0}
          onClick={handleLogComparison}
        >
          <IconSvg name="save" size={17} />
          Save Comparison to Journal
        </button>
        <button type="button" className="btn-ghost" disabled={!activeResult.ok} onClick={handleExportCsv}>
          <IconSvg name="download" size={15} />
          Export CSV
        </button>
        <button type="button" className="btn-ghost" disabled={!activeResult.ok} onClick={handleExportJson}>
          <IconSvg name="download" size={15} />
          Export JSON
        </button>
      </div>
    </section>
  )
}
