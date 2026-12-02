import { useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { selectWeightedIndex } from '../../utils/rng.js'

/**
 * Instant uniform/weighted selection using the shared unbiased RNG engine.
 */
export function QuickPickMode({ enabledOptions, weightedMode, onRecordResult, onOpenShare }) {
  const [picked, setPicked] = useState(null)

  const canPick = enabledOptions.length >= 2

  const handlePick = () => {
    if (!canPick) return
    const res = selectWeightedIndex(enabledOptions, weightedMode)
    const option = enabledOptions[res.index]
    const payload = {
      option,
      probability: res.probability,
      timestamp: Date.now(),
    }
    setPicked(payload)
    onRecordResult({
      mode: 'quick-pick',
      resultText: option.emoji ? `${option.emoji} ${option.text}` : option.text,
      probability: res.probability,
      snapshot: enabledOptions.map((o) => o.text),
    })
  }

  return (
    <section className="mode-stage-card" aria-label="Quick Pick instrument">
      <div className="mode-stage-header">
        <div>
          <span className="eyebrow-mono">QUICK PICK / INSTANT SAMPLE</span>
          <h2 className="mode-stage-title">Immediate unbiased draw</h2>
        </div>
        <span className="status-chip">{weightedMode ? 'Weighted' : 'Equal odds'}</span>
      </div>

      <div className="quick-pick-readout" role="status" aria-live="polite">
        {picked ? (
          <>
            <span className="readout-label">SELECTED CHOICE</span>
            <div className="readout-value">
              {picked.option.emoji && <span className="readout-emoji">{picked.option.emoji}</span>}
              <span>{picked.option.text}</span>
            </div>
            <span className="readout-meta">
              Probability {(picked.probability * 100).toFixed(1)}% · Drawn from {enabledOptions.length} active options
            </span>
          </>
        ) : (
          <>
            <span className="readout-label">STANDBY</span>
            <div className="readout-placeholder">
              {canPick ? 'Trigger an instant draw from your active choices.' : 'Enable at least 2 choices on the right.'}
            </div>
          </>
        )}
      </div>

      <div className="mode-stage-actions">
        <button type="button" className="btn-primary-lg" disabled={!canPick} onClick={handlePick}>
          <IconSvg name="zap" size={18} />
          Pick Now
        </button>
        {picked && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() =>
              onOpenShare({
                winnerText: picked.option.text,
                probabilityText: `Quick Pick · ${(picked.probability * 100).toFixed(1)}% chance`,
                modeLabel: 'Quick Pick',
                timestamp: picked.timestamp,
              })
            }
          >
            <IconSvg name="share" size={15} />
            Share card
          </button>
        )}
      </div>
    </section>
  )
}
