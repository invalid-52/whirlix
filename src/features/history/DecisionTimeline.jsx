import { useMemo, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { Modal } from '../../components/Modal.jsx'
import { computeHistoryAnalytics } from '../../utils/analytics.js'
import { copyTextSafely, downloadBlob } from '../../utils/share.js'
import { sanitizeHistoryRecord } from '../../utils/storage.js'
import { MAX_IMPORT_BYTES, escapeCsvCell } from '../../utils/validation.js'
import { ProbabilityLab } from '../analytics/ProbabilityLab.jsx'

/**
 * History Hub hosting both Decision Journal (notes, favorites, date filters, restore, delete undo,
 * scoped clear, export/import) and Real-Data Decision Analytics (compatible expected vs observed).
 */
export function DecisionTimeline({
  history,
  historyEnabled,
  onToggleHistoryEnabled,
  onUpdateRecord,
  onDeleteEntry,
  onRestoreUndoDeleted,
  canUndoDelete,
  onImportHistoryRecords,
  onRestoreSessionFromRecord,
  onClearHistoryScope,
  onOpenPresentation,
  liveWedges,
  enabledOptions,
  weightedMode,
  studioDirty,
}) {
  const [subTab, setSubTab] = useState('journal') // 'journal' | 'analytics'
  const [query, setQuery] = useState('')
  const [modeFilter, setModeFilter] = useState('all')
  const [dateRange, setDateRange] = useState('all') // 'all' | 'today' | '7d'
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [selectedId, setSelectedId] = useState(() => history[0]?.id || null)
  const [clearModalOpen, setClearModalOpen] = useState(false)
  const [restoreCandidate, setRestoreCandidate] = useState(null)
  const [copiedId, setCopiedId] = useState(null)
  const [importFeedback, setImportFeedback] = useState('')
  const [selectedConfigSig, setSelectedConfigSig] = useState('all')
  const importFileRef = useRef(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const now = Date.now()
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)

    return history.filter((item) => {
      if (onlyFavorites && !item.favorite) return false
      if (modeFilter !== 'all' && item.mode !== modeFilter) return false
      if (dateRange === 'today' && item.timestamp < startOfToday.getTime()) return false
      if (dateRange === '7d' && item.timestamp < now - 7 * 86400 * 1000) return false
      if (!q) return true
      return (
        item.resultText.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.mode.toLowerCase().includes(q) ||
        (item.notes && item.notes.toLowerCase().includes(q))
      )
    })
  }, [history, query, modeFilter, dateRange, onlyFavorites])

  const selectedRecord = useMemo(
    () => filtered.find((r) => r.id === selectedId) || filtered[0] || null,
    [filtered, selectedId],
  )

  const analytics = useMemo(
    () => computeHistoryAnalytics(history, { modeFilter, configFilter: selectedConfigSig }),
    [history, modeFilter, selectedConfigSig],
  )

  const handleExportCsv = () => {
    const header = ['Timestamp ISO', 'Mode', 'Title', 'Selected Output', 'Probability', 'Snapshot', 'Notes'].join(',')
    const rows = filtered.map((item) =>
      [
        escapeCsvCell(item.isoTime || new Date(item.timestamp).toISOString()),
        escapeCsvCell(item.mode),
        escapeCsvCell(item.title),
        escapeCsvCell(item.resultText),
        escapeCsvCell(item.probability != null ? `${(item.probability * 100).toFixed(2)}%` : 'N/A'),
        escapeCsvCell((item.snapshot || []).join(' | ')),
        escapeCsvCell(item.notes || ''),
      ].join(','),
    )
    downloadBlob('whirlix-decision-journal.csv', [header, ...rows].join('\n'), 'text/csv;charset=utf-8')
  }

  const handleExportJson = () => {
    downloadBlob(
      'whirlix-decision-journal.json',
      JSON.stringify({ brand: 'Whirlix', schemaVersion: 2, history: filtered }, null, 2),
      'application/json',
    )
  }

  const handleImportJson = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setImportFeedback('Import files must be 512 KB or smaller.')
      return
    }
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.history) ? parsed.history : null
      if (!list) {
        setImportFeedback('Invalid journal JSON: expected a history array.')
        return
      }
      const valid = list.map(sanitizeHistoryRecord).filter(Boolean)
      if (valid.length === 0) {
        setImportFeedback('No valid journal entries found in file.')
        return
      }
      onImportHistoryRecords(valid)
      setImportFeedback(`Imported ${valid.length} journal record(s).`)
    } catch {
      setImportFeedback('Failed to parse JSON journal file.')
    }
  }

  const handleCopyItem = async (item) => {
    const text = `${item.title} — ${item.resultText} (${new Date(item.timestamp).toLocaleString()})`
    const res = await copyTextSafely(text)
    if (res.ok) {
      setCopiedId(item.id)
      setTimeout(() => setCopiedId(null), 1500)
    }
  }

  return (
    <div className="page-container">
      <div className="page-header-row">
        <div>
          <span className="eyebrow-mono">03 / JOURNAL & ANALYTICS</span>
          <h1 className="page-heading">
            {subTab === 'journal' ? 'Remember the moment.' : 'Understand the outcomes.'}
          </h1>
          <p className="page-subheading">
            {subTab === 'journal'
              ? 'Local-first decision records with notes, favorites, session restore, and portable exports.'
              : 'Real counts computed strictly from your recorded local history — zero synthetic metrics.'}
          </p>
        </div>

        <div className="page-header-actions">
          <div className="filter-pills" role="tablist" aria-label="History workspace tabs">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'journal'}
              className={`filter-pill${subTab === 'journal' ? ' is-active' : ''}`}
              onClick={() => setSubTab('journal')}
            >
              Decision Journal ({history.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'analytics'}
              className={`filter-pill${subTab === 'analytics' ? ' is-active' : ''}`}
              onClick={() => setSubTab('analytics')}
            >
              Decision Analytics
            </button>
          </div>
        </div>
      </div>

      {subTab === 'journal' ? (
        <>
          <div className="page-header-actions">
            <button
              type="button"
              role="switch"
              aria-checked={historyEnabled}
              className={`toggle-pill${historyEnabled ? ' is-on' : ''}`}
              onClick={onToggleHistoryEnabled}
            >
              <span className="toggle-dot" aria-hidden="true" />
              {historyEnabled ? 'Logging On' : 'Logging Paused'}
            </button>

            {canUndoDelete && (
              <button type="button" className="btn-ghost" onClick={onRestoreUndoDeleted}>
                <IconSvg name="undo" size={14} />
                Undo delete
              </button>
            )}

            <button type="button" className="btn-ghost" onClick={() => importFileRef.current?.click()}>
              <IconSvg name="upload" size={15} />
              Import JSON
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={handleImportJson}
            />

            {history.length > 0 && (
              <>
                <button type="button" className="btn-ghost" onClick={handleExportCsv}>
                  <IconSvg name="download" size={15} />
                  Export CSV
                </button>
                <button type="button" className="btn-ghost" onClick={handleExportJson}>
                  <IconSvg name="download" size={15} />
                  Export JSON
                </button>
                <button type="button" className="btn-ghost danger" onClick={() => setClearModalOpen(true)}>
                  <IconSvg name="trash" size={15} />
                  Clear data…
                </button>
              </>
            )}
          </div>

          {importFeedback && (
            <div className="alert-banner is-info" role="status">
              <span>{importFeedback}</span>
              <button type="button" className="btn-text-sm" onClick={() => setImportFeedback('')}>
                Dismiss
              </button>
            </div>
          )}

          <div className="filter-bar">
            <div className="add-choice-row">
              <label htmlFor="history-search" className="sr-only">
                Search journal records
              </label>
              <input
                id="history-search"
                type="search"
                className="field-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search results, titles, or notes..."
              />
              <select
                className="field-select"
                style={{ maxWidth: 160 }}
                aria-label="Date range filter"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value)}
              >
                <option value="all">All time</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
              </select>
              <button
                type="button"
                className={`filter-pill${onlyFavorites ? ' is-active' : ''}`}
                onClick={() => setOnlyFavorites((v) => !v)}
              >
                ★ Favorites
              </button>
            </div>

            <div className="filter-pills" role="group" aria-label="Filter history by mode">
              {[
                ['all', 'All'],
                ['wheel', 'Wheel'],
                ['decision-duel', 'Duel'],
                ['decision-matrix', 'Matrix'],
                ['group-picker', 'Groups'],
                ['team-allocator', 'Teams'],
                ['quick-playground', 'Playground'],
                ['choice-cards', 'Cards'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-pill${modeFilter === key ? ' is-active' : ''}`}
                  onClick={() => setModeFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="empty-state-box">
              <p className="empty-state-title">
                {history.length === 0 ? 'No decisions logged yet' : 'No matching journal records'}
              </p>
              <p className="empty-state-copy">
                {historyEnabled
                  ? 'Run any spin, duel, matrix comparison, or playground utility in Studio to log records locally.'
                  : 'Journal logging is currently paused.'}
              </p>
            </div>
          ) : (
            <div className="journal-split-layout">
              <div className="timeline-list">
                {filtered.map((item) => {
                  const isSel = selectedRecord?.id === item.id
                  return (
                    <article
                      key={item.id}
                      className={`timeline-card${isSel ? ' is-selected' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <div className="timeline-meta">
                        <span className="status-chip">{item.mode}</span>
                        <time className="muted-mono" dateTime={item.isoTime || new Date(item.timestamp).toISOString()}>
                          {new Date(item.timestamp).toLocaleString()}
                        </time>
                      </div>
                      <div className="timeline-body">
                        <div>
                          <div className="timeline-title">{item.title}</div>
                          <div className="timeline-result">{item.resultText}</div>
                        </div>
                        {item.favorite && <span aria-label="Favorite">★</span>}
                      </div>
                    </article>
                  )
                })}
              </div>

              {selectedRecord && (
                <aside className="mode-stage-card journal-detail-pane" aria-label="Record details">
                  <div className="mode-stage-header">
                    <div>
                      <span className="eyebrow-mono">RECORD DETAIL</span>
                      <h2 className="mode-stage-title">{selectedRecord.resultText}</h2>
                      <p className="muted-mono">
                        {selectedRecord.title} · {selectedRecord.mode} ·{' '}
                        {new Date(selectedRecord.timestamp).toLocaleString(undefined, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </p>
                    </div>
                  </div>

                  {selectedRecord.probability != null && (
                    <div className="detail-prob-box">
                      <span className="eyebrow-mono">RECORDED PROBABILITY</span>
                      <div className="detail-prob-num mono-num">
                        {(selectedRecord.probability * 100).toFixed(1)}%
                      </div>
                    </div>
                  )}

                  {selectedRecord.snapshot && selectedRecord.snapshot.length > 0 && (
                    <div>
                      <span className="field-label">Input snapshot ({selectedRecord.snapshot.length})</span>
                      <div className="vault-chips-preview" style={{ marginTop: 6 }}>
                        {selectedRecord.snapshot.map((s, i) => (
                          <span key={i} className="preview-chip">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="field-stack">
                    <span className="field-label">Optional personal note (excluded from public shares by default)</span>
                    <textarea
                      className="field-textarea"
                      rows={3}
                      maxLength={500}
                      value={selectedRecord.notes || ''}
                      onChange={(e) => onUpdateRecord(selectedRecord.id, { notes: e.target.value })}
                      placeholder="Add context or reflection to this decision..."
                    />
                  </label>

                  <div className="mode-stage-actions">
                    {selectedRecord.snapshot && selectedRecord.snapshot.length >= 2 && (
                      <button
                        type="button"
                        className="btn-primary-sm"
                        onClick={() => {
                          if (studioDirty) setRestoreCandidate(selectedRecord)
                          else onRestoreSessionFromRecord(selectedRecord)
                        }}
                      >
                        {selectedRecord.drawOptions?.length ? "Restore draw" : "Load labels into wheel"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => onUpdateRecord(selectedRecord.id, { favorite: !selectedRecord.favorite })}
                    >
                      {selectedRecord.favorite ? '★ Favorited' : '☆ Favorite'}
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => handleCopyItem(selectedRecord)}>
                      {copiedId === selectedRecord.id ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() =>
                        onOpenPresentation({
                          winnerText: selectedRecord.resultText,
                          probabilityText:
                            selectedRecord.probability != null
                              ? `${(selectedRecord.probability * 100).toFixed(1)}% probability`
                              : selectedRecord.mode,
                          modeLabel: selectedRecord.mode,
                          timestamp: selectedRecord.timestamp,
                          titleOverride: selectedRecord.title,
                        })
                      }
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      className="btn-ghost danger"
                      onClick={() => onDeleteEntry(selectedRecord.id)}
                    >
                      Delete
                    </button>
                  </div>
                </aside>
              )}
            </div>
          )}
        </>
      ) : (
        /* Real-Data Decision Analytics */
        <div className="stack-lg">
          <div className="analytics-kpi-grid">
            <div className="kpi-card">
              <span className="field-label">Completed decisions</span>
              <strong className="kpi-value mono-num">{analytics.totalDecisions}</strong>
              <span className="muted-mono">Recorded locally</span>
            </div>
            <div className="kpi-card">
              <span className="field-label">Recorded spins</span>
              <strong className="kpi-value mono-num">{analytics.spinCount}</strong>
              <span className="muted-mono">Spin Studio</span>
            </div>
            <div className="kpi-card">
              <span className="field-label">Distinct sessions</span>
              <strong className="kpi-value mono-num">{analytics.uniqueSessions}</strong>
              <span className="muted-mono">Configurations</span>
            </div>
            <div className="kpi-card">
              <span className="field-label">Most frequent outcome</span>
              <strong className="kpi-value">
                {analytics.topOutcomes.length === 0
                  ? '—'
                  : analytics.topOutcomes.length > 1
                  ? `${analytics.topOutcomes[0].label} (+${analytics.topOutcomes.length - 1} tied)`
                  : analytics.topOutcomes[0].label}
              </strong>
              <span className="muted-mono">
                {analytics.maxOutcomeCount > 0 ? `${analytics.maxOutcomeCount} hits` : 'No wheel draws yet'}
              </span>
            </div>
          </div>

          <div className="below-fold-two-col">
            <section className="lab-card" aria-label="Expected vs observed outcomes">
              <div className="lab-header">
                <div>
                  <span className="eyebrow-mono">EXPECTED VS OBSERVED (COMPATIBLE DRAWS ONLY)</span>
                  <h2 className="lab-title">
                    {analytics.selectedConfig ? analytics.selectedConfig.title : 'No compatible spin pool yet'}
                  </h2>
                </div>
                {analytics.compatibleConfigurations.length > 1 && (
                  <select
                    className="mini-input"
                    aria-label="Filter compatible configuration"
                    value={analytics.selectedConfig?.signature || 'all'}
                    onChange={(e) => setSelectedConfigSig(e.target.value)}
                  >
                    {analytics.compatibleConfigurations.map((g) => (
                      <option key={g.signature} value={g.signature}>
                        {g.title} ({g.draws} draws)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <p className="mode-disclaimer">
                Expected count sums the exact recorded probability p(i) across draws sharing the same wheel configuration. Past independent draws never affect future odds.
                {analytics.excludedBatchCount > 0
                  ? ` (${analytics.excludedBatchCount} conditional batch record(s) excluded from independent pooling.)`
                  : ''}
              </p>

              {analytics.expectedVsObserved.length === 0 ? (
                <div className="empty-state-box">
                  <p className="empty-state-copy">
                    Spin the Orbit Wheel to collect real draws with captured per-option weights.
                  </p>
                </div>
              ) : (
                <div className="stack-md">
                  {analytics.expectedVsObserved.map((row) => {
                    const maxScale = Math.max(row.expectedCount, row.observedCount, 1)
                    return (
                      <div key={row.id} className="analytics-compare-row">
                        <div className="analytics-row-head">
                          <strong>{row.label}</strong>
                          <span className="muted-mono">
                            Exp {row.expectedCount} / Obs {row.observedCount} ({row.delta >= 0 ? '+' : ''}
                            {row.delta})
                          </span>
                        </div>
                        <div className="dual-bar-stack" aria-hidden="true">
                          <div
                            className="dual-bar is-expected"
                            style={{ width: `${Math.max(4, (row.expectedCount / maxScale) * 100)}%` }}
                          />
                          <div
                            className="dual-bar is-observed"
                            style={{ width: `${Math.max(4, (row.observedCount / maxScale) * 100)}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="lab-card" aria-label="Activity breakdown by mode">
              <span className="eyebrow-mono">DECISION TYPES</span>
              <h2 className="lab-title">Activity breakdown</h2>
              {analytics.modeDistribution.length === 0 ? (
                <div className="empty-state-box">
                  <p className="empty-state-copy">No recorded activity yet.</p>
                </div>
              ) : (
                <div className="prob-bars-list">
                  {analytics.modeDistribution.map((m) => (
                    <div key={m.mode} className="prob-bar-row">
                      <span className="prob-bar-name">{m.mode}</span>
                      <div className="prob-bar-track" aria-hidden="true">
                        <div
                          className="prob-bar-fill"
                          style={{ width: `${Math.max(4, m.sharePct)}%`, background: 'var(--accent-secondary)' }}
                        />
                      </div>
                      <span className="prob-bar-value mono-num">{m.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <ProbabilityLab wedges={liveWedges} enabledOptions={enabledOptions} weightedMode={weightedMode} />
        </div>
      )}

      {/* Explicit Scoped Clear Confirmation Modal */}
      <Modal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        title="Clear Local Data"
        subtitle="Choose whether to clear only the Decision Journal or reset all local Whirlix preferences and collections."
      >
        <div className="stack-md">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              onClearHistoryScope('history')
              setClearModalOpen(false)
            }}
          >
            Clear Decision Journal only (keep collections & themes)
          </button>
          <button
            type="button"
            className="btn-ghost danger"
            onClick={() => {
              onClearHistoryScope('all')
              setClearModalOpen(false)
            }}
          >
            Reset all Whirlix local data to factory defaults
          </button>
          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={() => setClearModalOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      {/* Restore Session Dirty Guard Modal */}
      <Modal
        open={Boolean(restoreCandidate)}
        onClose={() => setRestoreCandidate(null)}
        title="Restore Recorded Session?"
        subtitle="Restoring replaces your current active Studio list with this saved snapshot."
      >
        {restoreCandidate && (
          <div className="stack-md">
            <div className="vault-chips-preview">
              {restoreCandidate.snapshot.map((s, i) => (
                <span key={i} className="preview-chip">
                  {s}
                </span>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={() => setRestoreCandidate(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => {
                  onRestoreSessionFromRecord(restoreCandidate)
                  setRestoreCandidate(null)
                }}
              >
                Restore into Studio
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
