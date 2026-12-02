import { useEffect, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { selectWeightedIndex } from '../../utils/rng.js'

/**
 * Animated deck of active choices drawing one winner via the shared random engine.
 */
export function ChoiceCardsMode({
  enabledOptions,
  weightedMode,
  reducedMotion,
  paletteColors,
  onRecordResult,
  onOpenShare,
}) {
  const [drawing, setDrawing] = useState(false)
  const [drawn, setDrawn] = useState(null)
  const timerRef = useRef(null)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const canDraw = enabledOptions.length >= 2

  const handleDraw = () => {
    if (!canDraw || drawing) return
    const res = selectWeightedIndex(enabledOptions, weightedMode)
    const chosen = enabledOptions[res.index]

    const finish = () => {
      setDrawing(false)
      const payload = {
        index: res.index,
        option: chosen,
        probability: res.probability,
        timestamp: Date.now(),
      }
      setDrawn(payload)
      onRecordResult({
        mode: 'choice-cards',
        resultText: chosen.emoji ? `${chosen.emoji} ${chosen.text}` : chosen.text,
        probability: res.probability,
        snapshot: enabledOptions.map((o) => o.text),
      })
    }

    if (reducedMotion) {
      finish()
      return
    }

    setDrawing(true)
    setDrawn(null)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(finish, 620)
  }

  return (
    <section className="mode-stage-card" aria-label="Choice Cards deck">
      <div className="mode-stage-header">
        <div>
          <span className="eyebrow-mono">CHOICE CARDS / DECK DRAW</span>
          <h2 className="mode-stage-title">Draw from the live deck</h2>
        </div>
        <span className="status-chip">{enabledOptions.length} cards</span>
      </div>

      <div className="cards-deck-grid" role="status" aria-live="polite">
        {enabledOptions.slice(0, 12).map((opt, idx) => {
          const isWinner = !drawing && drawn?.option.id === opt.id
          const color = opt.color || paletteColors[idx % paletteColors.length]
          return (
            <div
              key={opt.id}
              className={`deck-card${drawing ? ' is-shuffling' : ''}${isWinner ? ' is-selected' : ''}`}
              style={{ '--card-accent': color, '--stagger': `${idx * 30}ms` }}
            >
              <span className="deck-card-index">#{String(idx + 1).padStart(2, '0')}</span>
              <span className="deck-card-title">
                {opt.emoji ? `${opt.emoji} ` : ''}
                {opt.text}
              </span>
            </div>
          )
        })}
        {enabledOptions.length > 12 && (
          <div className="deck-card-more">+{enabledOptions.length - 12} more in deck</div>
        )}
      </div>

      {drawn && !drawing && (
        <div className="inline-result-strip" role="status">
          <div>
            <span className="eyebrow-mono">DRAWN CARD</span>
            <strong className="inline-result-name">
              {drawn.option.emoji ? `${drawn.option.emoji} ` : ''}
              {drawn.option.text}
            </strong>
          </div>
          <span className="status-chip">{(drawn.probability * 100).toFixed(1)}% chance</span>
        </div>
      )}

      <div className="mode-stage-actions">
        <button type="button" className="btn-primary-lg" disabled={!canDraw || drawing} onClick={handleDraw}>
          <IconSvg name="cards" size={18} />
          {drawing ? 'Shuffling Deck…' : 'Draw a Card'}
        </button>
        {drawn && !drawing && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() =>
              onOpenShare({
                winnerText: drawn.option.text,
                probabilityText: `Choice Cards · ${(drawn.probability * 100).toFixed(1)}% chance`,
                modeLabel: 'Choice Cards',
                timestamp: drawn.timestamp,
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
