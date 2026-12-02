import { useEffect, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { Modal } from '../../components/Modal.jsx'
import {
  chooseDuelWinner,
  createDuelBracket,
  getDuelProgress,
  getNextDuelMatch,
  getRoundLabel,
  undoDuelChoice,
} from '../../utils/duel.js'
import { downloadBlob } from '../../utils/share.js'

/**
 * Decision Duel: Head-to-head preference tournament with explicit power-of-2 byes,
 * undo across rounds, restart confirmation, duplicate-click lock, and bracket drawer on mobile.
 */
export function DecisionDuelMode({
  activeTitle,
  enabledOptions,
  savedDuelSession,
  onPersistDuelSession,
  onRecordResult,
  onOpenShare,
  reducedMotion,
}) {
  const [randomizeOrder, setRandomizeOrder] = useState(false)
  const [bracket, setBracket] = useState(() => savedDuelSession || null)
  const [restartConfirm, setRestartConfirm] = useState(false)
  const [mobileBracketOpen, setMobileBracketOpen] = useState(false)
  const [transitionActive, setTransitionActive] = useState(false)
  const clickLockRef = useRef(false)
  const transitionTimer = useRef(null)
  useEffect(() => () => clearTimeout(transitionTimer.current), [])
  const cardARef = useRef(null)

  const canStart = enabledOptions.length >= 2

  useEffect(() => {
    onPersistDuelSession(bracket)
  }, [bracket, onPersistDuelSession])

  const startTournament = (shuffledSeed = randomizeOrder) => {
    if (!canStart) return
    const next = createDuelBracket(enabledOptions, { randomizeOrder: shuffledSeed })
    setBracket(next)
    setRestartConfirm(false)
  }

  const currentMatch = bracket ? getNextDuelMatch(bracket) : null
  const progress = getDuelProgress(bracket)

  const handleChoose = (side) => {
    if (!bracket || !currentMatch || clickLockRef.current) return
    clickLockRef.current = true

    const updated = chooseDuelWinner(bracket, currentMatch.id, side)
    setBracket(updated)

    if (updated.winner) {
      onRecordResult({
        mode: 'decision-duel',
        sessionId: updated.id,
        resultId: updated.winner.id,
        resultText: updated.winner.emoji ? `${updated.winner.emoji} ${updated.winner.text}` : updated.winner.text,
        probability: null,
        snapshot: updated.entrants.map((e) => e.text),
      })
    }

    if (!reducedMotion) {
      setTransitionActive(true)
      transitionTimer.current = setTimeout(() => {
        setTransitionActive(false)
        clickLockRef.current = false
        cardARef.current?.focus?.()
      }, 160)
    } else {
      clickLockRef.current = false
      cardARef.current?.focus?.()
    }
  }

  const handleExportBracket = () => {
    if (!bracket) return
    downloadBlob(
      'whirlix-duel-bracket.json',
      JSON.stringify({ brand: 'Whirlix', title: activeTitle, ...bracket }, null, 2),
      'application/json',
    )
  }

  const renderBracketList = () => {
    if (!bracket) return null
    return (
      <div className="duel-bracket-rounds">
        {bracket.rounds.map((round, rIdx) => (
          <div key={rIdx} className="duel-round-col">
            <div className="eyebrow-mono">{getRoundLabel(rIdx, bracket.totalRounds)}</div>
            <div className="duel-round-matches">
              {round.map((match) => {
                const isActive = currentMatch?.id === match.id
                return (
                  <div
                    key={match.id}
                    className={`duel-bracket-match${isActive ? ' is-current' : ''}`}
                  >
                    <div
                      className={`duel-slot${match.winnerId && match.slotA?.id === match.winnerId ? ' is-advancing' : ''}`}
                    >
                      {match.slotA ? match.slotA.text : 'Pending'}
                    </div>
                    <div
                      className={`duel-slot${match.winnerId && match.slotB?.id === match.winnerId ? ' is-advancing' : ''}`}
                    >
                      {match.isBye ? 'BYE (Auto-advance)' : match.slotB ? match.slotB.text : 'Pending'}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <section className="duel-workspace" aria-label="Decision Duel tournament">
      <div className="mode-stage-card duel-arena-card">
        <div className="mode-stage-header">
          <div>
            <span className="eyebrow-mono">02 / DECISION DUEL</span>
            <h2 className="mode-stage-title">Find what wins.</h2>
            <p className="mode-disclaimer">
              Compare two alternatives at a time. Selection reflects your personal pairwise path, not random chance or objective optimality.
            </p>
          </div>

          <div className="duel-header-tools">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={randomizeOrder}
                onChange={(e) => setRandomizeOrder(e.target.checked)}
              />
              <span>Shuffle seed</span>
            </label>
            {bracket && (
              <button
                type="button"
                className="btn-ghost duel-mobile-bracket-btn"
                onClick={() => setMobileBracketOpen(true)}
              >
                View bracket
              </button>
            )}
          </div>
        </div>

        {!bracket ? (
          <div className="empty-state-box">
            <p className="empty-state-title">Ready to launch a {enabledOptions.length}-option bracket</p>
            <p className="empty-state-copy">
              {canStart
                ? 'Starts a single-elimination tournament from your active choices. Odd counts receive explicit automatic byes.'
                : 'Enable or add at least 2 active choices in the editor first.'}
            </p>
            <div className="mode-stage-actions" style={{ justifyContent: 'center', marginTop: 14 }}>
              <button type="button" className="btn-primary-lg" disabled={!canStart} onClick={() => startTournament(randomizeOrder)}>
                <IconSvg name="duel" size={18} />
                Start Decision Duel ({enabledOptions.length})
              </button>
            </div>
          </div>
        ) : bracket.winner ? (
          <div className="duel-winner-banner" role="status" aria-live="polite">
            <span className="eyebrow-lime">TOURNAMENT CHAMPION</span>
            <div className="duel-winner-title">
              {bracket.winner.emoji ? `${bracket.winner.emoji} ` : ''}
              {bracket.winner.text}
            </div>
            <p className="mode-disclaimer">
              Decided in {progress.completedUserMatches} preference matchups ({bracket.randomized ? 'randomized seed' : 'list order'}).
              A rematch with shuffled seeding may reveal different pairwise paths.
            </p>
            <div className="mode-stage-actions">
              <button type="button" className="btn-primary-sm" onClick={() => startTournament(true)}>
                <IconSvg name="shuffle" size={14} />
                Rematch (Shuffle Seed)
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setBracket((b) => undoDuelChoice(b))}
              >
                <IconSvg name="undo" size={14} />
                Undo final choice
              </button>
              <button type="button" className="btn-ghost" onClick={handleExportBracket}>
                <IconSvg name="download" size={14} />
                Export Bracket JSON
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() =>
                  onOpenShare({
                    winnerText: bracket.winner.text,
                    probabilityText: `Decision Duel Winner · ${progress.completedUserMatches} matchups`,
                    modeLabel: 'Decision Duel',
                    timestamp: Date.now(),
                  })
                }
              >
                <IconSvg name="share" size={14} />
                Share card
              </button>
            </div>
          </div>
        ) : currentMatch ? (
          <div className={`duel-arena-stage${transitionActive ? ' is-transitioning' : ''}`}>
            <div className="duel-progress-bar-row">
              <span className="eyebrow-mono">
                {getRoundLabel(currentMatch.roundIndex, bracket.totalRounds).toUpperCase()} · MATCH{' '}
                {progress.completedUserMatches + 1} OF {progress.totalUserMatches}
              </span>
              <span className="status-chip">
                {Math.round((progress.completedUserMatches / Math.max(1, progress.totalUserMatches)) * 100)}% complete
              </span>
            </div>

            <div className="duel-cards-grid">
              <button
                ref={cardARef}
                type="button"
                className="duel-choice-card is-left"
                onClick={() => handleChoose('A')}
              >
                <span className="duel-card-badge">CONTENDER A</span>
                <strong className="duel-card-name">
                  {currentMatch.slotA?.emoji ? `${currentMatch.slotA.emoji} ` : ''}
                  {currentMatch.slotA?.text}
                </strong>
                {currentMatch.slotA?.description && (
                  <span className="duel-card-desc">{currentMatch.slotA.description}</span>
                )}
                <span className="duel-card-cta">Choose this option</span>
              </button>

              <div className="duel-vs-pill" aria-hidden="true">
                VS
              </div>

              <button
                type="button"
                className="duel-choice-card is-right"
                onClick={() => handleChoose('B')}
              >
                <span className="duel-card-badge">CONTENDER B</span>
                <strong className="duel-card-name">
                  {currentMatch.slotB?.emoji ? `${currentMatch.slotB.emoji} ` : ''}
                  {currentMatch.slotB?.text}
                </strong>
                {currentMatch.slotB?.description && (
                  <span className="duel-card-desc">{currentMatch.slotB.description}</span>
                )}
                <span className="duel-card-cta">Choose this option</span>
              </button>
            </div>

            <div className="mode-stage-actions">
              <button
                type="button"
                className="btn-ghost"
                disabled={bracket.decisionLog.length === 0}
                onClick={() => setBracket((b) => undoDuelChoice(b))}
              >
                <IconSvg name="undo" size={14} />
                Undo choice
              </button>

              {restartConfirm ? (
                <div className="inline-confirm">
                  <span>Restart bracket?</span>
                  <button
                    type="button"
                    className="btn-text-danger"
                    onClick={() => startTournament(randomizeOrder)}
                  >
                    Confirm
                  </button>
                  <button type="button" className="btn-text-sm" onClick={() => setRestartConfirm(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className="btn-ghost" onClick={() => setRestartConfirm(true)}>
                  Restart
                </button>
              )}

              <button
                type="button"
                className="btn-text-sm"
                disabled={!canStart}
                onClick={() => startTournament(randomizeOrder)}
                title="Rebuild bracket from current editor choices"
              >
                Sync from editor ({enabledOptions.length})
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Desktop Bracket Panel */}
      {bracket && (
        <aside className="mode-stage-card duel-bracket-panel" aria-label="Tournament path">
          <div className="mode-stage-header">
            <div>
              <span className="eyebrow-mono">BRACKET / LIVE</span>
              <h3 className="lab-title">Tournament path</h3>
            </div>
            <span className="status-chip">{bracket.entrants.length} entrants</span>
          </div>
          {renderBracketList()}
        </aside>
      )}

      {/* Mobile Bracket Drawer */}
      <Modal
        open={mobileBracketOpen}
        onClose={() => setMobileBracketOpen(false)}
        title="Tournament Bracket"
        subtitle="Full round-by-round progression including automatic byes."
        width="lg"
      >
        {renderBracketList()}
      </Modal>
    </section>
  )
}
