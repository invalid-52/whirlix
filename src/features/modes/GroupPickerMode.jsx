import { useMemo, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { parseOptionsCsv } from '../../utils/csv.js'
import { allocateTeams } from '../../utils/modes.js'
import { selectBatchWithoutReplacement } from '../../utils/rng.js'
import { copyTextSafely, downloadBlob } from '../../utils/share.js'
import { createId, escapeCsvCell, sanitizeText } from '../../utils/validation.js'

/**
 * Group Picker: unified roster supporting multiline/CSV import with duplicate warnings
 * (without merging distinct people), no-repeat participant selection, and count-balanced team generation.
 */
export function GroupPickerMode({ enabledOptions, onRecordResult }) {
  const [subMode, setSubMode] = useState('teams') // 'teams' | 'picker'
  const [roster, setRoster] = useState(() =>
    enabledOptions.map((o) => ({ id: createId('p'), name: o.text })),
  )
  const [newName, setNewName] = useState('')
  const [search, setSearch] = useState('')
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [importNotes, setImportNotes] = useState([])

  // Team generator state
  const [splitMode, setSplitMode] = useState('count')
  const [targetValue, setTargetValue] = useState(2)
  const [teams, setTeams] = useState([])
  const [hasExported, setHasExported] = useState(false)
  const [reshuffleConfirm, setReshuffleConfirm] = useState(false)
  const [allowManualMove, setAllowManualMove] = useState(false)
  const [manualAdjusted, setManualAdjusted] = useState(false)

  // No-repeat participant picker state
  const [drawCount, setDrawCount] = useState(1)
  const [noRepeatPool, setNoRepeatPool] = useState(true)
  const [pickedIds, setPickedIds] = useState([])
  const [drawHistory, setDrawHistory] = useState([]) // stack of batches for undo
  const [copiedMsg, setCopiedMsg] = useState('')

  // Detect duplicate participant names without merging distinct IDs
  const duplicateNames = useMemo(() => {
    const counts = new Map()
    for (const p of roster) {
      const k = p.name.toLocaleLowerCase()
      counts.set(k, (counts.get(k) || 0) + 1)
    }
    return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k))
  }, [roster])

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return roster
    return roster.filter((p) => p.name.toLowerCase().includes(q))
  }, [roster, search])

  const availablePool = useMemo(() => {
    if (!noRepeatPool) return roster
    const used = new Set(pickedIds)
    return roster.filter((p) => !used.has(p.id))
  }, [roster, noRepeatPool, pickedIds])

  const handleAddParticipant = (e) => {
    e.preventDefault()
    const clean = sanitizeText(newName, 48)
    if (!clean || roster.length >= 64) return
    setRoster((prev) => [...prev, { id: createId('p'), name: clean }])
    setNewName('')
  }

  const handleBulkImport = () => {
    const isCsv = bulkText.includes(',') || bulkText.includes('"')
    let parsedNames = []
    const notes = []
    if (isCsv) {
      const csv = parseOptionsCsv(bulkText, { maxRows: 64 })
      parsedNames = csv.items.map((x) => sanitizeText(x.text, 48)).filter(Boolean)
      notes.push(...csv.errors)
    } else {
      parsedNames = bulkText
        .split(/\r?\n/)
        .map((line) => sanitizeText(line, 48))
        .filter(Boolean)
    }
    const remaining = Math.max(0, 64 - roster.length)
    const added = parsedNames.slice(0, remaining).map((name) => ({ id: createId('p'), name }))
    if (parsedNames.length > remaining) {
      notes.push(`Skipped ${parsedNames.length - remaining} entries beyond 64-participant limit.`)
    }
    setRoster((prev) => [...prev, ...added])
    setImportNotes(notes)
    setBulkText('')
    setBulkOpen(false)
  }

  const runAllocateTeams = () => {
    if (roster.length < 1) return
    if (hasExported && !reshuffleConfirm && teams.length > 0) {
      setReshuffleConfirm(true)
      return
    }
    const names = roster.map((p) => p.name)
    const allocated = allocateTeams(names, { mode: splitMode, value: targetValue })
    setTeams(allocated)
    setReshuffleConfirm(false)
    setManualAdjusted(false)
    setHasExported(false)

    onRecordResult({
      mode: 'team-allocator',
      resultText: allocated.map((t) => `${t.label} (${t.members.length})`).join(' · '),
      probability: null,
      snapshot: names,
    })
  }

  const handleDrawParticipants = () => {
    if (availablePool.length === 0) return
    const safeCount = Math.min(availablePool.length, Math.max(1, Math.floor(Number(drawCount) || 1)))
    const poolForDraw = availablePool.map((p) => ({ ...p, enabled: true, weight: 1, text: p.name }))
    const batch = selectBatchWithoutReplacement(poolForDraw, false, safeCount)
    const chosen = batch.map((b) => ({ id: b.option.id, name: b.option.name }))

    if (noRepeatPool) {
      setPickedIds((prev) => [...prev, ...chosen.map((c) => c.id)])
    }
    setDrawHistory((prev) => [chosen, ...prev])

    onRecordResult({
      mode: 'group-picker',
      resultText: chosen.map((c) => c.name).join(', '),
      probability: chosen.length === 1 ? 1 / availablePool.length : null,
      isBatch: chosen.length > 1,
      snapshot: availablePool.map((p) => p.name),
    })
  }

  const handleUndoDraw = () => {
    if (drawHistory.length === 0) return
    const [latest, ...rest] = drawHistory
    const latestIds = new Set(latest.map((x) => x.id))
    setPickedIds((prev) => prev.filter((id) => !latestIds.has(id)))
    setDrawHistory(rest)
  }

  const handleManualMove = (fromTeamIdx, memberIdx, toTeamIdx) => {
    if (!allowManualMove || fromTeamIdx === toTeamIdx) return
    setTeams((prev) => {
      const next = prev.map((t) => ({ ...t, members: [...t.members] }))
      const [moved] = next[fromTeamIdx].members.splice(memberIdx, 1)
      if (moved) next[toTeamIdx].members.push(moved)
      return next
    })
    setManualAdjusted(true)
  }

  const handleCopyOutput = async (text) => {
    const res = await copyTextSafely(text)
    if (res.ok) {
      setHasExported(true)
      setCopiedMsg('Copied to clipboard (check before sharing participant names externally).')
      setTimeout(() => setCopiedMsg(''), 2500)
    }
  }

  const handleExportTeamsCsv = () => {
    if (teams.length === 0) return
    const rows = ['Team,Member']
    for (const t of teams) {
      for (const m of t.members) {
        rows.push(`${escapeCsvCell(t.label)},${escapeCsvCell(m)}`)
      }
    }
    setHasExported(true)
    downloadBlob('whirlix-groups.csv', rows.join('\n'), 'text/csv;charset=utf-8')
  }

  return (
    <section className="mode-stage-card" aria-label="Group Picker and Team Generator">
      <div className="mode-stage-header">
        <div>
          <span className="eyebrow-mono">04 / GROUP PICKER</span>
          <h2 className="mode-stage-title">Better groups. Less effort.</h2>
          <p className="mode-disclaimer">
            Count-balanced random distribution and no-repeat participant selection. Participant names stay local unless explicitly exported.
          </p>
        </div>

        <div className="filter-pills" role="tablist" aria-label="Group picker mode">
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'teams'}
            className={`filter-pill${subMode === 'teams' ? ' is-active' : ''}`}
            onClick={() => setSubMode('teams')}
          >
            Team Generator
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'picker'}
            className={`filter-pill${subMode === 'picker' ? ' is-active' : ''}`}
            onClick={() => setSubMode('picker')}
          >
            Name Picker
          </button>
        </div>
      </div>

      {/* Roster Editor */}
      <div className="roster-box">
        <div className="allocator-label-row">
          <span className="eyebrow-mono">PARTICIPANTS / {roster.length} TOTAL</span>
          <div className="editor-header-actions">
            <button
              type="button"
              className="btn-text-sm"
              onClick={() => {
                setRoster(enabledOptions.map((o) => ({ id: createId('p'), name: o.text })))
                setPickedIds([])
                setDrawHistory([])
              }}
            >
              Sync from Studio ({enabledOptions.length})
            </button>
            <button type="button" className="btn-chip" onClick={() => setBulkOpen((v) => !v)}>
              {bulkOpen ? 'Close import' : 'Import CSV / List'}
            </button>
          </div>
        </div>

        {duplicateNames.size > 0 && (
          <p className="field-error" role="status">
            Duplicate label detected ({Array.from(duplicateNames).join(', ')}). Distinct participant IDs are preserved without merging.
          </p>
        )}

        {importNotes.length > 0 && (
          <p className="muted-caption">{importNotes.join(' ')}</p>
        )}

        {bulkOpen && (
          <div className="stack-md" style={{ marginBottom: 10 }}>
            <textarea
              className="field-textarea"
              rows={3}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="Paste names separated by lines or CSV..."
            />
            <div className="mode-stage-actions">
              <button type="button" className="btn-primary-sm" disabled={!bulkText.trim()} onClick={handleBulkImport}>
                Append to roster
              </button>
            </div>
          </div>
        )}

        <div className="add-choice-row">
          <form className="add-choice-row" style={{ flex: 1 }} onSubmit={handleAddParticipant}>
            <input
              type="text"
              className="field-input"
              value={newName}
              maxLength={48}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="+ Add participant name"
              aria-label="Add participant name"
            />
            <button type="submit" className="btn-secondary" disabled={!newName.trim() || roster.length >= 64}>
              Add
            </button>
          </form>
          <input
            type="search"
            className="field-input"
            style={{ maxWidth: 190 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter roster..."
            aria-label="Filter participants"
          />
        </div>

        <div className="roster-chips-grid">
          {filteredRoster.map((p) => {
            const isPicked = noRepeatPool && pickedIds.includes(p.id)
            const isDup = duplicateNames.has(p.name.toLocaleLowerCase())
            return (
              <span key={p.id} className={`roster-chip${isPicked ? ' is-used' : ''}${isDup ? ' is-dup' : ''}`}>
                <span>{p.name}</span>
                <button
                  type="button"
                  className="btn-icon-sm danger"
                  onClick={() => setRoster((prev) => prev.filter((item) => item.id !== p.id))}
                  aria-label={`Remove ${p.name}`}
                >
                  <IconSvg name="close" size={11} />
                </button>
              </span>
            )
          })}
        </div>
      </div>

      {subMode === 'teams' ? (
        <>
          <div className="allocator-settings-row">
            <label className="field-stack">
              <span className="field-label">Distribution method</span>
              <select className="field-select" value={splitMode} onChange={(e) => setSplitMode(e.target.value)}>
                <option value="count">Exact team count (1..{Math.max(1, roster.length)})</option>
                <option value="size">Approximate team size</option>
              </select>
            </label>
            <label className="field-stack">
              <span className="field-label">{splitMode === 'count' ? 'Team count' : 'Approx. members per team'}</span>
              <input
                type="number"
                className="field-input"
                min={1}
                max={Math.max(1, roster.length)}
                value={targetValue}
                onChange={(e) => setTargetValue(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
          </div>

          <div className="mode-stage-actions">
            <button type="button" className="btn-primary-lg" disabled={roster.length < 1} onClick={runAllocateTeams}>
              <IconSvg name="teams" size={18} />
              {teams.length > 0 ? 'Reshuffle Teams' : 'Generate Teams'}
            </button>

            {reshuffleConfirm && (
              <div className="inline-confirm">
                <span>Teams already exported — reshuffle?</span>
                <button type="button" className="btn-text-danger" onClick={runAllocateTeams}>
                  Confirm
                </button>
                <button type="button" className="btn-text-sm" onClick={() => setReshuffleConfirm(false)}>
                  Cancel
                </button>
              </div>
            )}

            {teams.length > 0 && (
              <>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() =>
                    handleCopyOutput(
                      teams.map((t) => `${t.label}:\n${t.members.map((m) => `- ${m}`).join('\n')}`).join('\n\n'),
                    )
                  }
                >
                  <IconSvg name="copy" size={15} />
                  Copy teams
                </button>
                <button type="button" className="btn-ghost" onClick={handleExportTeamsCsv}>
                  <IconSvg name="download" size={15} />
                  Export CSV
                </button>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={allowManualMove}
                    onChange={(e) => setAllowManualMove(e.target.checked)}
                  />
                  <span>Allow manual member adjustment</span>
                </label>
              </>
            )}
          </div>

          {manualAdjusted && (
            <p className="muted-caption">
              Note: Team assignments include manual adjustments after random generation.
            </p>
          )}

          {teams.length > 0 && (
            <div className="teams-grid" aria-live="polite">
              {teams.map((team, tIdx) => (
                <div key={team.id} className="team-card">
                  <div className="team-card-head">
                    <input
                      type="text"
                      className="team-title-input"
                      value={team.label}
                      maxLength={32}
                      aria-label="Edit team label"
                      onChange={(e) =>
                        setTeams((prev) =>
                          prev.map((x) => (x.id === team.id ? { ...x, label: e.target.value } : x)),
                        )
                      }
                    />
                    <span className="status-chip">{team.members.length}</span>
                  </div>
                  <ul className="team-member-list">
                    {team.members.map((member, mIdx) => (
                      <li key={`${member}-${mIdx}`} className="team-member-item">
                        <span>{member}</span>
                        {allowManualMove && teams.length > 1 && (
                          <select
                            className="mini-input"
                            aria-label={`Move ${member} to another team`}
                            value={tIdx}
                            onChange={(e) => handleManualMove(tIdx, mIdx, Number(e.target.value))}
                          >
                            {teams.map((dest, dIdx) => (
                              <option key={dest.id} value={dIdx}>
                                {dest.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="allocator-settings-row">
            <label className="field-stack">
              <span className="field-label">Pick count (1..{Math.max(1, availablePool.length)})</span>
              <input
                type="number"
                className="field-input"
                min={1}
                max={Math.max(1, availablePool.length)}
                value={drawCount}
                onChange={(e) => setDrawCount(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
            <div className="field-stack" style={{ justifyContent: 'flex-end' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={noRepeatPool}
                  onChange={(e) => setNoRepeatPool(e.target.checked)}
                />
                <span>No-repeat pool ({availablePool.length} remaining / {roster.length} total)</span>
              </label>
            </div>
          </div>

          <div className="mode-stage-actions">
            <button
              type="button"
              className="btn-primary-lg"
              disabled={availablePool.length === 0}
              onClick={handleDrawParticipants}
            >
              <IconSvg name="zap" size={18} />
              {availablePool.length === 0 ? 'Pool Exhausted' : `Pick ${Math.min(drawCount, availablePool.length)} Participant(s)`}
            </button>
            <button type="button" className="btn-ghost" disabled={drawHistory.length === 0} onClick={handleUndoDraw}>
              <IconSvg name="undo" size={14} />
              Undo last pick
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={pickedIds.length === 0}
              onClick={() => {
                setPickedIds([])
                setDrawHistory([])
              }}
            >
              Reset pool
            </button>
          </div>

          {drawHistory.length > 0 && (
            <div className="inline-result-strip" aria-live="polite">
              <div>
                <span className="eyebrow-mono">LATEST PICK</span>
                <strong className="inline-result-name">
                  {drawHistory[0].map((c) => c.name).join(' · ')}
                </strong>
              </div>
              <button
                type="button"
                className="btn-chip"
                onClick={() => handleCopyOutput(drawHistory[0].map((c) => c.name).join('\n'))}
              >
                Copy
              </button>
            </div>
          )}
        </>
      )}

      {copiedMsg && (
        <p className="muted-caption" role="status">
          {copiedMsg}
        </p>
      )}
    </section>
  )
}
