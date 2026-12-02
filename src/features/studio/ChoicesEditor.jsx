import { useMemo, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { Modal } from '../../components/Modal.jsx'
import { parseOptionsCsv } from '../../utils/csv.js'
import { MAX_WEIGHT, MIN_WEIGHT, isOptionEligible } from '../../utils/rng.js'
import {
  MAX_CATEGORY_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_OPTIONS,
  parseBulkInput,
} from '../../utils/validation.js'

/**
 * Spin Studio Pro configuration panel (up to 64 choices):
 * search & category display filters, CSV/TXT import with row-level diagnostics,
 * zero-weight eligibility repair, duplicate/auto-colors, undo/redo, and no-repeat/batch session controls.
 */
export function ChoicesEditor({
  title,
  onTitleChange,
  options,
  wedges,
  weightedMode,
  onToggleWeighted,
  eliminationMode,
  onToggleElimination,
  noRepeatMode,
  onToggleNoRepeat,
  noRepeatUsedIds,
  onResetNoRepeatPool,
  batchCount,
  onChangeBatchCount,
  onRunBatchPick,
  allZeroWeights,
  onRepairZeroWeights,
  locked,
  winnerOptionId,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onAddOption,
  onBulkAddStructured,
  onReplaceAllOptions,
  onUpdateOption,
  onDuplicateOption,
  onRemoveOption,
  onMoveOption,
  onReorderByIndex,
  onEqualizeWeights,
  onAutoColors,
  onRandomizeOrder,
  onClearAll,
  onOpenSettings,
  onSaveCollection,
  showProbabilities,
  paletteColors,
}) {
  const [draft, setDraft] = useState('')
  const [draftError, setDraftError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkMode, setBulkMode] = useState('append') // 'append' | 'replace'
  const [bulkText, setBulkText] = useState('')
  const [bulkDedupe, setBulkDedupe] = useState(false)
  const [clearConfirm, setClearConfirm] = useState(false)
  const [dragIndex, setDragIndex] = useState(null)
  const [expandedId, setExpandedId] = useState(null)
  const [batchDrawerOpen, setBatchDrawerOpen] = useState(false)
  const [uploadedCsv, setUploadedCsv] = useState(false)
  const csvFileRef = useRef(null)

  const eligibleCount = useMemo(
    () =>
      options.filter((o) => {
        if (!isOptionEligible(o, weightedMode)) return false
        if (noRepeatMode && noRepeatUsedIds.includes(o.id)) return false
        return true
      }).length,
    [options, weightedMode, noRepeatMode, noRepeatUsedIds],
  )

  const categories = useMemo(() => {
    const set = new Set()
    for (const o of options) {
      if (o.category) set.add(o.category)
    }
    return Array.from(set)
  }, [options])

  const displayedOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return options
      .map((opt, idx) => ({ opt, idx }))
      .filter(({ opt }) => {
        if (categoryFilter !== 'all' && opt.category !== categoryFilter) return false
        if (!q) return true
        return (
          opt.text.toLowerCase().includes(q) ||
          (opt.category && opt.category.toLowerCase().includes(q))
        )
      })
  }, [options, searchQuery, categoryFilter])

  const wedgeById = useMemo(() => {
    const map = new Map()
    for (const w of wedges) {
      map.set(w.option.id, w)
    }
    return map
  }, [wedges])

  const isCsvLike = useMemo(() => uploadedCsv || bulkText.includes('"') || /\b(weight|category|emoji)\b/i.test(bulkText.split(/\r?\n/)[0] || ''), [uploadedCsv, bulkText])

  const importPreview = useMemo(() => {
    if (!bulkText.trim()) {
      return { items: [], errors: [], duplicateMatches: 0, skippedDuplicates: 0, truncated: 0 }
    }
    if (isCsvLike) {
      const parsed = parseOptionsCsv(bulkText, {
        maxRows: bulkMode === 'replace' ? MAX_OPTIONS : Math.max(0, MAX_OPTIONS - options.length),
      })
      return {
        items: parsed.items,
        errors: parsed.errors,
        duplicateMatches: 0,
        skippedDuplicates: 0,
        truncated: 0,
      }
    }
    const baseExisting = bulkMode === 'replace' ? [] : options
    const plain = parseBulkInput(bulkText, {
      existingOptions: baseExisting,
      dedupe: bulkDedupe,
      maxTotal: MAX_OPTIONS,
    })
    return {
      items: plain.items.map((text) => ({ text, weight: 1, category: '', emoji: '', enabled: true })),
      errors: [],
      duplicateMatches: plain.duplicateMatches,
      skippedDuplicates: plain.skippedDuplicates,
      truncated: plain.truncated,
    }
  }, [bulkText, isCsvLike, bulkMode, options, bulkDedupe])

  const handleAdd = (e) => {
    e?.preventDefault()
    if (locked) return
    const result = onAddOption(draft)
    if (result?.ok) {
      setDraft('')
      setDraftError('')
    } else if (result?.error) {
      setDraftError(result.error)
    }
  }

  const handleApplyBulk = () => {
    if (locked || importPreview.items.length === 0) return
    if (bulkMode === 'replace') {
      onReplaceAllOptions(importPreview.items)
    } else {
      onBulkAddStructured(importPreview.items)
    }
    setUploadedCsv(false)
    setBulkText('')
    setBulkOpen(false)
  }

  const handleCsvFileUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 512 * 1024) {
      setDraftError('Import file exceeds 512 KB limit.')
      return
    }
    try {
      const text = await file.text()
      setUploadedCsv(/\.csv$/i.test(file.name))
      setBulkText(text)
      setBulkOpen(true)
    } catch {
      setDraftError('The selected file could not be read.')
    }
  }

  return (
    <aside className="editor-panel" aria-label="Decision choices configuration">
      <div className="editor-header">
        <div className="editor-eyebrow-row">
          <span className="eyebrow-mono">
            CONFIGURATION / {String(eligibleCount).padStart(2, '0')} ELIGIBLE ({options.length}/{MAX_OPTIONS})
          </span>
          <div className="editor-header-actions">
            <button
              type="button"
              className="btn-chip"
              onClick={onUndo}
              disabled={locked || !canUndo}
              title="Undo last edit"
              aria-label="Undo last option change"
            >
              <IconSvg name="undo" size={13} />
            </button>
            <button
              type="button"
              className="btn-chip"
              onClick={onRedo}
              disabled={locked || !canRedo}
              title="Redo edit"
              aria-label="Redo option change"
            >
              <IconSvg name="redo" size={13} />
            </button>
            <button
              type="button"
              className="btn-chip"
              onClick={() => setBulkOpen(true)}
              disabled={locked}
            >
              Import / Bulk
            </button>
          </div>
        </div>

        <label htmlFor="wheel-title-input" className="sr-only">
          Decision title
        </label>
        <input
          id="wheel-title-input"
          type="text"
          className="decision-title-input"
          value={title}
          maxLength={80}
          disabled={locked}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="What are we deciding?"
        />
      </div>

      {/* Add single option */}
      <form className="add-choice-form" onSubmit={handleAdd}>
        <div className="add-choice-row">
          <label htmlFor="add-choice-input" className="sr-only">
            Add a choice
          </label>
          <input
            id="add-choice-input"
            type="text"
            className="field-input"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (draftError) setDraftError('')
            }}
            maxLength={MAX_LABEL_LENGTH}
            disabled={locked || options.length >= MAX_OPTIONS}
            placeholder={
              options.length >= MAX_OPTIONS
                ? `Limit of ${MAX_OPTIONS} choices reached`
                : '+ Add a choice (Enter)'
            }
          />
          <button
            type="submit"
            className="btn-secondary"
            disabled={locked || !draft.trim() || options.length >= MAX_OPTIONS}
          >
            <IconSvg name="plus" size={15} />
            Add
          </button>
        </div>
        {draftError && (
          <p className="field-error" role="alert">
            {draftError}
          </p>
        )}
      </form>

      {/* Mode & session utility bar */}
      <div className="editor-toolbar">
        <button
          type="button"
          role="switch"
          aria-checked={weightedMode}
          className={`toggle-pill${weightedMode ? ' is-on' : ''}`}
          disabled={locked}
          onClick={onToggleWeighted}
        >
          <span className="toggle-dot" aria-hidden="true" />
          Weighted odds
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={noRepeatMode}
          className={`toggle-pill${noRepeatMode ? ' is-on' : ''}`}
          disabled={locked}
          onClick={onToggleNoRepeat}
          title="Keep base list intact while tracking remaining choices in this session"
        >
          <span className="toggle-dot" aria-hidden="true" />
          No-repeat pool
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={eliminationMode}
          className={`toggle-pill${eliminationMode ? ' is-on' : ''}`}
          disabled={locked}
          onClick={onToggleElimination}
          title="Remove winner from base list after each spin"
        >
          <span className="toggle-dot" aria-hidden="true" />
          Eliminate
        </button>

        <button
          type="button"
          aria-expanded={batchDrawerOpen}
          className={`toggle-pill${batchDrawerOpen ? ' is-on' : ''}`}
          disabled={locked || eligibleCount < 1}
          onClick={() => setBatchDrawerOpen((v) => !v)}
          title="Draw multiple unique choices without replacement"
        >
          Batch
        </button>
      </div>

      {/* Zero-weight repair banner */}
      {allZeroWeights && weightedMode && (
        <div className="alert-banner is-warn" role="alert">
          <span>All active options have weight 0 in Weighted mode.</span>
          <button type="button" className="btn-chip" disabled={locked} onClick={onRepairZeroWeights}>
            Set all weights to 1
          </button>
        </div>
      )}

      {/* Contextual No-Repeat Pool & Batch Pick Strip (only shown when active) */}
      {(noRepeatMode || batchDrawerOpen) && (
        <div className="contextual-session-bar">
          {noRepeatMode && (
            <div className="session-pool-info">
              <span className="muted-mono">
                Pool: {eligibleCount} left / {noRepeatUsedIds.length} picked
              </span>
              {noRepeatUsedIds.length > 0 && (
                <button type="button" className="btn-text-sm" disabled={locked} onClick={onResetNoRepeatPool}>
                  Reset pool
                </button>
              )}
            </div>
          )}

          {batchDrawerOpen && (
            <div className="batch-pick-row">
              <label className="mini-field">
                <span>Batch draw</span>
                <input
                  type="number"
                  className="mini-input weight-input"
                  min={1}
                  max={Math.max(1, eligibleCount)}
                  disabled={locked || eligibleCount < 1}
                  value={batchCount}
                  onChange={(e) => onChangeBatchCount(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Unique batch pick count"
                />
              </label>
              <button
                type="button"
                className="btn-chip"
                disabled={locked || eligibleCount < 1 || batchCount > eligibleCount}
                onClick={onRunBatchPick}
              >
                Draw {Math.min(batchCount, Math.max(1, eligibleCount))} unique
              </button>
            </div>
          )}
        </div>
      )}

      {/* Search & Display Category Filter (clearly marked display-only) */}
      {options.length > 6 && (
        <div className="editor-filter-bar">
          <input
            type="search"
            className="mini-input"
            style={{ flex: 1 }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter displayed rows (does not alter spin pool)..."
            aria-label="Filter displayed options"
          />
          {categories.length > 0 && (
            <select
              className="mini-input"
              aria-label="Filter by category (display only)"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Options list */}
      <div className="choices-list" role="list" aria-label="Current choices">
        {options.length === 0 ? (
          <div className="empty-state-box">
            <p className="empty-state-title">No choices configured</p>
            <p className="empty-state-copy">
              Type a choice above, import CSV/TXT, or pick a template below.
            </p>
          </div>
        ) : displayedOptions.length === 0 ? (
          <div className="empty-state-box">
            <p className="empty-state-copy">No rows match the current display filter.</p>
          </div>
        ) : (
          displayedOptions.map(({ opt, idx }) => {
            const wedge = wedgeById.get(opt.id)
            const swatchColor = wedge?.fill || opt.color || paletteColors[idx % paletteColors.length]
            const isWinner = winnerOptionId === opt.id
            const isExpanded = expandedId === opt.id
            const isUsedInSession = noRepeatMode && noRepeatUsedIds.includes(opt.id)
            const isZeroWeighted = weightedMode && Number(opt.weight) === 0
            const pctText = !opt.enabled
              ? 'Off'
              : isUsedInSession
              ? 'Picked'
              : isZeroWeighted
              ? '0% (Excl)'
              : wedge
              ? `${(wedge.probability * 100).toFixed(1)}%`
              : '0%'

            return (
              <div
                key={opt.id}
                role="listitem"
                draggable={!locked && !searchQuery && categoryFilter === 'all'}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  if (!locked) e.preventDefault()
                }}
                onDrop={() => {
                  if (!locked && dragIndex !== null && dragIndex !== idx) {
                    onReorderByIndex(dragIndex, idx)
                  }
                  setDragIndex(null)
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`choice-row${isWinner ? ' is-winner' : ''}${
                  !opt.enabled || isUsedInSession || isZeroWeighted ? ' is-disabled' : ''
                }${dragIndex === idx ? ' is-dragging' : ''}`}
              >
                <div className="choice-row-main">
                  <button
                    type="button"
                    className="choice-toggle-btn"
                    disabled={locked}
                    onClick={() => onUpdateOption(opt.id, { enabled: !opt.enabled })}
                    aria-label={`${opt.enabled ? 'Disable' : 'Enable'} ${opt.text}`}
                    title={opt.enabled ? 'Enabled (click to disable)' : 'Disabled (click to enable)'}
                  >
                    <span
                      className="choice-swatch"
                      style={{ background: opt.enabled ? swatchColor : 'transparent', borderColor: swatchColor }}
                    />
                  </button>

                  <input
                    type="text"
                    dir="auto"
                    className="choice-label-input"
                    value={opt.text}
                    maxLength={MAX_LABEL_LENGTH}
                    disabled={locked}
                    aria-label={`Choice ${idx + 1} label`}
                    onChange={(e) => onUpdateOption(opt.id, { text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.altKey && e.key === 'ArrowUp') {
                        e.preventDefault()
                        onMoveOption(idx, -1)
                      } else if (e.altKey && e.key === 'ArrowDown') {
                        e.preventDefault()
                        onMoveOption(idx, 1)
                      }
                    }}
                    onBlur={(e) => {
                      if (!e.target.value.trim()) {
                        onUpdateOption(opt.id, { text: `Choice ${idx + 1}` })
                      }
                    }}
                  />

                  {showProbabilities && (
                    <span className="choice-prob-badge" title={weightedMode ? 'Effective probability' : 'Equal share'}>
                      {weightedMode ? `${opt.weight}× · ${pctText}` : pctText}
                    </span>
                  )}

                  <div className="choice-row-controls">
                    <button
                      type="button"
                      className="btn-icon-sm"
                      disabled={locked}
                      onClick={() => setExpandedId(isExpanded ? null : opt.id)}
                      aria-expanded={isExpanded}
                      aria-label={`Customize ${opt.text} details`}
                      title="Weight, emoji, category, color, duplicate"
                    >
                      <IconSvg name="sliders" size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon-sm"
                      disabled={locked || idx === 0}
                      onClick={() => onMoveOption(idx, -1)}
                      aria-label={`Move ${opt.text} up`}
                    >
                      <IconSvg name="up" size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon-sm"
                      disabled={locked || idx === options.length - 1}
                      onClick={() => onMoveOption(idx, 1)}
                      aria-label={`Move ${opt.text} down`}
                    >
                      <IconSvg name="down" size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon-sm danger"
                      disabled={locked}
                      onClick={() => onRemoveOption(opt.id)}
                      aria-label={`Remove ${opt.text}`}
                    >
                      <IconSvg name="close" size={13} />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="choice-row-drawer">
                    <label className="mini-field">
                      <span>Emoji</span>
                      <input
                        type="text"
                        className="mini-input emoji-input"
                        value={opt.emoji || ''}
                        maxLength={8}
                        disabled={locked}
                        placeholder="✨"
                        onChange={(e) => onUpdateOption(opt.id, { emoji: e.target.value })}
                      />
                    </label>
                    <label className="mini-field">
                      <span>Weight</span>
                      <input
                        type="number"
                        className="mini-input weight-input"
                        min={MIN_WEIGHT}
                        max={MAX_WEIGHT}
                        step="0.5"
                        disabled={locked}
                        value={opt.weight}
                        onChange={(e) => {
                          const val = Number(e.target.value)
                          if (Number.isFinite(val) && val >= 0) {
                            onUpdateOption(opt.id, { weight: Math.min(MAX_WEIGHT, val) })
                          }
                        }}
                      />
                    </label>
                    <label className="mini-field">
                      <span>Category</span>
                      <input
                        type="text"
                        className="mini-input"
                        style={{ width: 96 }}
                        value={opt.category || ''}
                        maxLength={MAX_CATEGORY_LENGTH}
                        disabled={locked}
                        placeholder="Tag"
                        onChange={(e) => onUpdateOption(opt.id, { category: e.target.value })}
                      />
                    </label>
                    <label className="mini-field">
                      <span>Color</span>
                      <input
                        type="color"
                        className="color-picker-chip"
                        disabled={locked}
                        value={opt.color || swatchColor}
                        onChange={(e) => onUpdateOption(opt.id, { color: e.target.value.toUpperCase() })}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-text-sm"
                      disabled={locked || options.length >= MAX_OPTIONS}
                      onClick={() => onDuplicateOption(opt.id)}
                    >
                      Duplicate
                    </button>
                    {opt.color && (
                      <button
                        type="button"
                        className="btn-text-sm"
                        disabled={locked}
                        onClick={() => onUpdateOption(opt.id, { color: null })}
                      >
                        Auto color
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Footer note & utility actions */}
      <div className="editor-footer">
        <div className="editor-toolbar">
          {weightedMode && (
            <button type="button" className="btn-text-sm" disabled={locked || options.length === 0} onClick={onEqualizeWeights}>
              Equalize weights
            </button>
          )}
          <button type="button" className="btn-text-sm" disabled={locked || options.length === 0} onClick={onAutoColors}>
            Auto colors
          </button>
          <button type="button" className="btn-text-sm" disabled={locked || options.length < 2} onClick={onRandomizeOrder}>
            Shuffle order
          </button>
        </div>

        <p className="probability-caption">
          {weightedMode
            ? 'Weighted mode: 0-weight or disabled choices are excluded; probabilities reflect remaining positive weights.'
            : 'Equal probability: ignores weight numbers and gives each eligible active choice identical odds.'}
        </p>

        <div className="editor-footer-links">
          <div className="editor-footer-left">
            <button type="button" className="btn-text-sm" onClick={onOpenSettings}>
              Spin settings
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" className="btn-text-sm" disabled={options.length === 0} onClick={onSaveCollection}>
              Save collection
            </button>
          </div>

          {options.length > 0 &&
            (clearConfirm ? (
              <div className="inline-confirm">
                <span>Clear all?</span>
                <button
                  type="button"
                  className="btn-text-danger"
                  disabled={locked}
                  onClick={() => {
                    onClearAll()
                    setClearConfirm(false)
                  }}
                >
                  Confirm
                </button>
                <button type="button" className="btn-text-sm" onClick={() => setClearConfirm(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="btn-text-sm danger" disabled={locked} onClick={() => setClearConfirm(true)}>
                Clear list
              </button>
            ))}
        </div>
      </div>

      {/* Bulk Paste & CSV/TXT Import Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Editor & CSV/TXT Import"
        subtitle={`Supports multiline, comma-separated, or RFC-4180 CSV (with optional text,weight,category,emoji headers). Max ${MAX_OPTIONS} options.`}
      >
        <div className="stack-md">
          <div className="editor-toolbar">
            <div className="filter-pills">
              <button
                type="button"
                className={`filter-pill${bulkMode === 'append' ? ' is-active' : ''}`}
                onClick={() => setBulkMode('append')}
              >
                Append to list
              </button>
              <button
                type="button"
                className={`filter-pill${bulkMode === 'replace' ? ' is-active' : ''}`}
                onClick={() => setBulkMode('replace')}
              >
                Replace entire list
              </button>
            </div>
            <button type="button" className="btn-chip" onClick={() => csvFileRef.current?.click()}>
              <IconSvg name="upload" size={13} />
              Upload .CSV / .TXT
            </button>
            <input
              ref={csvFileRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="sr-only"
              onChange={handleCsvFileUpload}
            />
          </div>

          <textarea
            id="bulk-paste-textarea"
            className="field-textarea"
            rows={6}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'text,weight,category\n"Pizza, Margherita",2,dinner\nSushi,1,dinner'}
          />

          {!isCsvLike && (
            <label className="checkbox-row">
              <input type="checkbox" checked={bulkDedupe} onChange={(e) => setBulkDedupe(e.target.checked)} />
              <span>Skip duplicate labels (uncheck to preserve intentional duplicates)</span>
            </label>
          )}

          <div className="bulk-preview-box">
            <div className="bulk-preview-meta">
              <span>Valid rows: {importPreview.items.length}</span>
              {importPreview.duplicateMatches > 0 && !bulkDedupe && (
                <span>Duplicates kept: {importPreview.duplicateMatches}</span>
              )}
              {importPreview.skippedDuplicates > 0 && (
                <span>Skipped duplicates: {importPreview.skippedDuplicates}</span>
              )}
              {importPreview.truncated > 0 && <span>Over {MAX_OPTIONS} limit: {importPreview.truncated}</span>}
            </div>
            {importPreview.errors.length > 0 && (
              <p className="field-error">{importPreview.errors.slice(0, 3).join(' ')}</p>
            )}
            {importPreview.items.length > 0 && (
              <div className="bulk-preview-chips">
                {importPreview.items.slice(0, 14).map((item, i) => (
                  <span key={`${item.text}-${i}`} className="preview-chip">
                    {item.text}
                    {item.weight !== 1 ? ` (${item.weight}×)` : ''}
                  </span>
                ))}
                {importPreview.items.length > 14 && (
                  <span className="preview-chip">+{importPreview.items.length - 14} more</span>
                )}
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={() => setBulkOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary-sm"
              disabled={importPreview.items.length === 0}
              onClick={handleApplyBulk}
            >
              {bulkMode === 'replace' ? 'Replace with' : 'Add'} {importPreview.items.length} choices
            </button>
          </div>
        </div>
      </Modal>
    </aside>
  )
}
