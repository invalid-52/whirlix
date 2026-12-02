import { useMemo, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { runProbabilitySimulation } from '../../utils/modes.js'

/**
 * Probability Lab: theoretical odds chart + isolated Monte Carlo simulation (100–10,000 draws).
 */
export function ProbabilityLab({ wedges, enabledOptions, weightedMode }) {
  const [drawCount, setDrawCount] = useState(1000)
  const [simResult, setSimResult] = useState(null)

  const canSimulate = enabledOptions.length >= 2

  const maxProb = useMemo(() => {
    if (wedges.length === 0) return 1
    return Math.max(...wedges.map((w) => w.probability), 0.01)
  }, [wedges])

  const handleRunSimulation = () => {
    if (!canSimulate) return
    const res = runProbabilitySimulation(enabledOptions, weightedMode, drawCount)
    setSimResult(res)
  }

  return (
    <section className="lab-card" aria-label="Probability Lab">
      <div className="lab-header">
        <div>
          <span className="eyebrow-mono">PROBABILITY LAB / INDEPENDENT ODDS</span>
          <h2 className="lab-title">Theoretical distribution & draw diagnostic</h2>
        </div>
        <span className="status-chip">{weightedMode ? 'Weighted model' : 'Uniform 1/N'}</span>
      </div>

      <p className="mode-disclaimer">
        Every spin is statistically independent: past outcomes never alter future probabilities.
        Simulations below run purely as diagnostics and are never written to your Decision Timeline.
      </p>

      {wedges.length === 0 ? (
        <div className="empty-state-box">
          <p className="empty-state-copy">Enable at least one choice to inspect theoretical probabilities.</p>
        </div>
      ) : (
        <div className="prob-bars-list">
          {wedges.map((w) => {
            const pct = w.probability * 100
            const barWidth = Math.max(3, (w.probability / maxProb) * 100)
            return (
              <div key={w.option.id} className="prob-bar-row">
                <div className="prob-bar-label">
                  <span className="choice-swatch" style={{ background: w.fill }} aria-hidden="true" />
                  <span className="prob-bar-name">{w.option.text}</span>
                </div>
                <div className="prob-bar-track" aria-hidden="true">
                  <div
                    className="prob-bar-fill"
                    style={{ width: `${barWidth}%`, background: w.fill }}
                  />
                </div>
                <span className="prob-bar-value">{pct.toFixed(1)}%</span>
              </div>
            )
          })}
        </div>
      )}

      <div className="sim-controls-row">
        <label className="field-inline">
          <span className="field-label">Simulation draws</span>
          <select
            className="field-select"
            value={drawCount}
            onChange={(e) => setDrawCount(Number(e.target.value))}
          >
            <option value={100}>100 draws</option>
            <option value={500}>500 draws</option>
            <option value={1000}>1,000 draws</option>
            <option value={5000}>5,000 draws</option>
            <option value={10000}>10,000 draws</option>
          </select>
        </label>

        <button
          type="button"
          className="btn-secondary"
          disabled={!canSimulate}
          onClick={handleRunSimulation}
        >
          <IconSvg name="chart" size={15} />
          Run Diagnostic Simulation
        </button>
      </div>

      {simResult && simResult.rows.length > 0 && (
        <div className="sim-results-wrap" aria-live="polite">
          <div className="sim-results-caption">
            Simulated {simResult.draws.toLocaleString()} independent draws (sampling variance is normal; larger draw counts converge toward theoretical odds).
          </div>
          <div className="matrix-table-wrap">
            <table className="matrix-table">
              <thead>
                <tr>
                  <th scope="col">Choice</th>
                  <th scope="col">Expected</th>
                  <th scope="col">Observed</th>
                  <th scope="col">Theoretical</th>
                  <th scope="col">Observed %</th>
                </tr>
              </thead>
              <tbody>
                {simResult.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.text}</td>
                    <td className="mono-num">{r.expectedCount.toFixed(1)}</td>
                    <td className="mono-num">{r.observedCount}</td>
                    <td className="mono-num">{r.theoreticalPct.toFixed(1)}%</td>
                    <td className="mono-num">
                      {r.observedPct.toFixed(1)}% ({r.deltaPct >= 0 ? '+' : ''}
                      {r.deltaPct.toFixed(1)}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
