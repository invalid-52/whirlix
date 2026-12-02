import { useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { generateRandomNumbers, rollDice } from '../../utils/quickTools.js'
import { shuffleArray } from '../../utils/rng.js'
import { copyTextSafely, downloadBlob } from '../../utils/share.js'
import { escapeCsvCell, sanitizeText } from '../../utils/validation.js'
import { CoinFlipMode } from './CoinFlipMode.jsx'
import { QuickPickMode } from './QuickPickMode.jsx'

const PLAYGROUND_TOOLS = [
  { id: 'coin', label: 'Coin Flip', icon: 'coin' },
  { id: 'dice', label: 'Dice Roller', icon: 'dice' },
  { id: 'yesno', label: 'Yes / No', icon: 'zap' },
  { id: 'numbers', label: 'Random Number', icon: 'numbers' },
  { id: 'shuffle', label: 'List Shuffler', icon: 'shuffle' },
  { id: 'quickpick', label: 'Quick Pick', icon: 'zap' },
]

/**
 * Quick Playground: focused everyday random utilities sharing the validated Web Crypto RNG
 * and Kinetic Orbit instrumentation without gambling or wagering mechanics.
 */
export function QuickPlaygroundMode({
  enabledOptions,
  weightedMode,
  coinSides,
  onChangeCoinSides,
  reducedMotion,
  onRecordResult,
  onOpenShare,
}) {
  const [activeTool, setActiveTool] = useState('coin')

  // Dice state
  const [diceCount, setDiceCount] = useState(2)
  const [diceSides, setDiceSides] = useState(6)
  const [customDice, setCustomDice] = useState(false)
  const [diceResult, setDiceResult] = useState(null)

  // Yes/No state
  const [yesNoLabels, setYesNoLabels] = useState(['Yes', 'No'])
  const [yesNoResult, setYesNoResult] = useState(null)

  // Random Number state
  const [numMin, setNumMin] = useState('1')
  const [numMax, setNumMax] = useState('100')
  const [numCount, setNumCount] = useState(1)
  const [numUnique, setNumUnique] = useState(false)
  const [numResult, setNumResult] = useState(null)

  // List Shuffler state
  const [listInput, setListInput] = useState(() => enabledOptions.map((o) => o.text).join('\n'))
  const [listItems, setListItems] = useState([])
  const [listHistory, setListHistory] = useState([])
  const [copiedFlag, setCopiedFlag] = useState('')

  const handleRollDice = () => {
    const res = rollDice({ count: diceCount, sides: diceSides })
    setDiceResult(res)
    onRecordResult({
      mode: 'quick-playground',
      resultText: `${res.count}d${res.sides}: [${res.rolls.join(', ')}] = ${res.sum}`,
      probability: null,
      snapshot: [`${res.count}d${res.sides}`],
    })
  }

  const handleYesNo = () => {
    const pick = rollDice({ count: 1, sides: 2 }).rolls[0] - 1
    const label = yesNoLabels[pick] || (pick === 0 ? 'Yes' : 'No')
    setYesNoResult({ label, side: pick })
    onRecordResult({
      mode: 'quick-playground',
      resultText: `Yes/No: ${label}`,
      probability: 0.5,
      snapshot: yesNoLabels,
    })
  }

  const handleGenerateNumbers = () => {
    const res = generateRandomNumbers({
      min: numMin,
      max: numMax,
      count: numCount,
      unique: numUnique,
    })
    setNumResult(res)
    if (res.ok) {
      onRecordResult({
        mode: 'quick-playground',
        resultText: `Numbers [${numMin}..${numMax}]: ${res.values.slice(0, 6).join(', ')}${res.values.length > 6 ? '…' : ''}`,
        probability: null,
        snapshot: [`Range ${numMin}..${numMax} (${numUnique ? 'unique' : 'with replacement'})`],
      })
    }
  }

  const handleShuffleText = () => {
    const rawLines = listInput
      .split(/\r?\n/)
      .map((s) => sanitizeText(s, 80))
      .filter(Boolean)
    if (rawLines.length < 2) return
    const itemsWithIds = rawLines.map((text, i) => ({ id: `${i}_${text}`, text }))
    if (listItems.length > 0) setListHistory((prev) => [listItems, ...prev].slice(0, 10))
    const shuffled = shuffleArray(itemsWithIds)
    setListItems(shuffled)
    onRecordResult({
      mode: 'shuffle-rank',
      resultText: `1. ${shuffled[0].text} (+${shuffled.length - 1})`,
      probability: null,
      snapshot: shuffled.map((x) => x.text),
    })
  }

  const flashCopy = async (label, text) => {
    const res = await copyTextSafely(text)
    if (res.ok) {
      setCopiedFlag(label)
      setTimeout(() => setCopiedFlag(''), 1600)
    }
  }

  return (
    <section className="mode-stage-card" aria-label="Quick Playground utilities">
      <div className="mode-stage-header">
        <div>
          <span className="eyebrow-mono">05 / QUICK PLAYGROUND</span>
          <h2 className="mode-stage-title">Little tools. Big clarity.</h2>
          <p className="mode-disclaimer">
            Fast everyday draws sharing the cryptographic RNG engine. Utility instruments only — no wagers or stakes.
          </p>
        </div>
      </div>

      <div className="filter-pills" role="tablist" aria-label="Playground utility selector">
        {PLAYGROUND_TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTool === t.id}
            className={`filter-pill${activeTool === t.id ? ' is-active' : ''}`}
            onClick={() => setActiveTool(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTool === 'coin' && (
        <CoinFlipMode
          sides={coinSides}
          onChangeSides={onChangeCoinSides}
          reducedMotion={reducedMotion}
          onRecordResult={onRecordResult}
        />
      )}

      {activeTool === 'quickpick' && (
        <QuickPickMode
          enabledOptions={enabledOptions}
          weightedMode={weightedMode}
          onRecordResult={onRecordResult}
          onOpenShare={onOpenShare}
        />
      )}

      {activeTool === 'dice' && (
        <div className="stack-md">
          <div className="allocator-settings-row">
            <label className="field-stack">
              <span className="field-label">Dice count (1–50)</span>
              <input
                type="number"
                className="field-input"
                min={1}
                max={50}
                value={diceCount}
                onChange={(e) => setDiceCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
              />
            </label>
            <label className="field-stack">
              <span className="field-label">Die faces (d4–d20 or custom 2–1000)</span>
              <div className="add-choice-row">
                <select
                  className="field-select"
                  value={customDice ? 'custom' : diceSides}
                  onChange={(e) => {
                    setCustomDice(e.target.value === 'custom')
                    if (e.target.value !== 'custom') setDiceSides(Number(e.target.value))
                  }}
                >
                  {[4, 6, 8, 10, 12, 20].map((d) => (
                    <option key={d} value={d}>
                      d{d}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
                <input
                  type="number"
                  className="field-input"
                  style={{ maxWidth: 96 }}
                  min={2}
                  max={1000}
                  value={diceSides}
                  aria-label="Custom dice side count"
                  onChange={(e) => { setCustomDice(true); setDiceSides(Math.min(1000, Math.max(2, Math.floor(Number(e.target.value) || 6)))) }}
                />
              </div>
            </label>
          </div>

          <button type="button" className="btn-primary-lg" onClick={handleRollDice}>
            <IconSvg name="dice" size={18} />
            Roll {diceCount}d{diceSides}
          </button>

          {diceResult && (
            <div className="quick-pick-readout" aria-live="polite">
              <span className="readout-label">SUM TOTAL</span>
              <div className="readout-value mono-num">{diceResult.sum}</div>
              <div className="dice-faces-grid">
                {diceResult.rolls.map((val, i) => (
                  <span key={i} className="dice-face-chip mono-num">
                    {val}
                  </span>
                ))}
              </div>
              <span className="readout-meta">Average {diceResult.average} per die</span>
            </div>
          )}
        </div>
      )}

      {activeTool === 'yesno' && (
        <div className="stack-md">
          <div className="coin-sides-inputs">
            <label className="field-stack">
              <span className="field-label">Affirmative label</span>
              <input
                type="text"
                className="field-input"
                maxLength={32}
                value={yesNoLabels[0]}
                onChange={(e) => setYesNoLabels([e.target.value, yesNoLabels[1]])}
              />
            </label>
            <label className="field-stack">
              <span className="field-label">Negative label</span>
              <input
                type="text"
                className="field-input"
                maxLength={32}
                value={yesNoLabels[1]}
                onChange={(e) => setYesNoLabels([yesNoLabels[0], e.target.value])}
              />
            </label>
          </div>

          <button type="button" className="btn-primary-lg" onClick={handleYesNo}>
            <IconSvg name="zap" size={18} />
            Decide Yes / No (50 / 50)
          </button>

          {yesNoResult && (
            <div className="quick-pick-readout" aria-live="polite">
              <span className="readout-label">EQUAL-ODDS OUTCOME</span>
              <div className="readout-value">{yesNoResult.label}</div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'numbers' && (
        <div className="stack-md">
          <div className="allocator-settings-row">
            <label className="field-stack">
              <span className="field-label">Inclusive Min (supports negative)</span>
              <input
                type="text"
                inputMode="numeric"
                className="field-input mono-num"
                value={numMin}
                onChange={(e) => setNumMin(e.target.value)}
              />
            </label>
            <label className="field-stack">
              <span className="field-label">Inclusive Max</span>
              <input
                type="text"
                inputMode="numeric"
                className="field-input mono-num"
                value={numMax}
                onChange={(e) => setNumMax(e.target.value)}
              />
            </label>
          </div>

          <div className="allocator-settings-row">
            <label className="field-stack">
              <span className="field-label">Draw count (1–200)</span>
              <input
                type="number"
                className="field-input"
                min={1}
                max={200}
                value={numCount}
                onChange={(e) => setNumCount(Math.min(200, Math.max(1, Number(e.target.value) || 1)))}
              />
            </label>
            <div className="field-stack" style={{ justifyContent: 'flex-end' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={numUnique}
                  onChange={(e) => setNumUnique(e.target.checked)}
                />
                <span>Unique values only (no replacement)</span>
              </label>
            </div>
          </div>

          <button type="button" className="btn-primary-lg" onClick={handleGenerateNumbers}>
            <IconSvg name="numbers" size={18} />
            Generate Numbers
          </button>

          {numResult && !numResult.ok && (
            <p className="field-error" role="alert">
              {numResult.error}
            </p>
          )}

          {numResult?.ok && (
            <div className="quick-pick-readout" aria-live="polite">
              <span className="readout-label">GENERATED INTEGERS</span>
              <div className="dice-faces-grid">
                {numResult.values.map((v, i) => (
                  <span key={i} className="dice-face-chip mono-num">
                    {v}
                  </span>
                ))}
              </div>
              <div className="mode-stage-actions">
                <button
                  type="button"
                  className="btn-chip"
                  onClick={() => flashCopy('num', numResult.values.join(', '))}
                >
                  {copiedFlag === 'num' ? 'Copied' : 'Copy numbers'}
                </button>
                <button
                  type="button"
                  className="btn-chip"
                  onClick={() =>
                    downloadBlob(
                      'whirlix-numbers.csv',
                      ['Index,Value', ...numResult.values.map((v, i) => `${i + 1},${escapeCsvCell(v)}`)].join('\n'),
                      'text/csv;charset=utf-8',
                    )
                  }
                >
                  Export CSV
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'shuffle' && (
        <div className="stack-md">
          <label className="field-stack">
            <span className="field-label">Items to shuffle (one per line; preserves intentional duplicates)</span>
            <textarea
              className="field-textarea"
              rows={4}
              value={listInput}
              onChange={(e) => setListInput(e.target.value)}
            />
          </label>

          <div className="mode-stage-actions">
            <button type="button" className="btn-primary-lg" onClick={handleShuffleText}>
              <IconSvg name="shuffle" size={18} />
              Shuffle List
            </button>
            {listHistory.length > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  const [prev, ...rest] = listHistory
                  setListItems(prev)
                  setListHistory(rest)
                }}
              >
                <IconSvg name="undo" size={14} />
                Undo order
              </button>
            )}
            {listItems.length > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => flashCopy('list', listItems.map((x, i) => `${i + 1}. ${x.text}`).join('\n'))}
              >
                {copiedFlag === 'list' ? 'Copied' : 'Copy order'}
              </button>
            )}
          </div>

          {listItems.length > 0 && (
            <ol className="ranked-list" aria-live="polite">
              {listItems.map((item, idx) => (
                <li key={item.id} className="ranked-item">
                  <span className="rank-badge">#{idx + 1}</span>
                  <span className="rank-name">{item.text}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
