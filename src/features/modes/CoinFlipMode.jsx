import { useEffect, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { randomInt } from '../../utils/rng.js'
import { sanitizeText } from '../../utils/validation.js'

/**
 * Fair binary choice coin flip with editable sides and reduced-motion support.
 * No wagering or gambling mechanics.
 */
export function CoinFlipMode({ sides, onChangeSides, reducedMotion, onRecordResult }) {
  const [flipping, setFlipping] = useState(false)
  const [resultIdx, setResultIdx] = useState(null)
  const [spinCount, setSpinCount] = useState(0)
  const timerRef = useRef(null)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const sideA = sides[0] || 'Heads'
  const sideB = sides[1] || 'Tails'

  const handleFlip = () => {
    if (flipping) return
    const chosen = randomInt(2)

    if (reducedMotion) {
      setResultIdx(chosen)
      setSpinCount((c) => c + 1)
      onRecordResult({
        mode: 'coin-flip',
        resultText: chosen === 0 ? sideA : sideB,
        probability: 0.5,
        snapshot: [sideA, sideB],
      })
      return
    }

    setFlipping(true)
    setResultIdx(null)
    setSpinCount((c) => c + 1)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setFlipping(false)
      setResultIdx(chosen)
      onRecordResult({
        mode: 'coin-flip',
        resultText: chosen === 0 ? sideA : sideB,
        probability: 0.5,
        snapshot: [sideA, sideB],
      })
    }, 900)
  }

  const activeLabel = resultIdx === null ? (flipping ? 'Flipping…' : sideA) : resultIdx === 0 ? sideA : sideB

  return (
    <section className="mode-stage-card" aria-label="Coin Flip binary selector">
      <div className="mode-stage-header">
        <div>
          <span className="eyebrow-mono">COIN FLIP / 50–50 BINARY</span>
          <h2 className="mode-stage-title">Fair two-sided tiebreaker</h2>
        </div>
        <span className="status-chip">50.0% / 50.0%</span>
      </div>

      <div className="coin-sides-inputs">
        <label className="field-stack">
          <span className="field-label">Side A</span>
          <input
            type="text"
            className="field-input"
            value={sides[0]}
            maxLength={32}
            disabled={flipping}
            onChange={(e) => onChangeSides([e.target.value, sides[1]])}
            onBlur={(e) => {
              const clean = sanitizeText(e.target.value, 32)
              if (!clean) onChangeSides(['Heads', sides[1]])
            }}
          />
        </label>
        <label className="field-stack">
          <span className="field-label">Side B</span>
          <input
            type="text"
            className="field-input"
            value={sides[1]}
            maxLength={32}
            disabled={flipping}
            onChange={(e) => onChangeSides([sides[0], e.target.value])}
            onBlur={(e) => {
              const clean = sanitizeText(e.target.value, 32)
              if (!clean) onChangeSides([sides[0], 'Tails'])
            }}
          />
        </label>
      </div>

      <div className="coin-stage">
        <div
          key={spinCount}
          className={`coin-disc${flipping ? ' is-flipping' : ''}${resultIdx !== null ? ' is-settled' : ''}`}
          aria-live="polite"
          role="status"
        >
          <span className="coin-disc-tag">{resultIdx === null ? 'READY' : resultIdx === 0 ? 'SIDE A' : 'SIDE B'}</span>
          <span className="coin-disc-label">{activeLabel}</span>
        </div>
      </div>

      <div className="mode-stage-actions">
        <button type="button" className="btn-primary-lg" disabled={flipping} onClick={handleFlip}>
          <IconSvg name="coin" size={18} />
          {flipping ? 'Flipping…' : 'Flip Coin'}
        </button>
      </div>
    </section>
  )
}
