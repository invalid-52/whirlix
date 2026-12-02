import { useMemo, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { Modal } from '../../components/Modal.jsx'
import { BUILTIN_PRESETS, instantiatePresetCollection } from '../../data/presets.js'
import { downloadBlob } from '../../utils/share.js'
import { MAX_IMPORT_BYTES, sanitizeText, validateImportedPayload } from '../../utils/validation.js'

/**
 * Templates & Decision Vault: search/filter by category, tags, and favorites;
 * preview template contents and target mode; duplicate & customize without mutating built-ins.
 */
export function CollectionsVault({
  collections,
  favoritePresetIds,
  onTogglePresetFavorite,
  onToggleCollectionFavorite,
  activeCollectionId,
  locked,
  onLoadCollection,
  onSaveCurrentAsCollection,
  onDuplicateCollection,
  onRenameCollection,
  onDeleteCollection,
  onImportCollections,
}) {
  const [search, setSearch] = useState('')
  const [scopeTab, setScopeTab] = useState('all') // 'all' | 'saved' | 'favorites'
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [editingId, setEditingId] = useState(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)
  const [previewTarget, setPreviewTarget] = useState(null)
  const [importError, setImportError] = useState('')
  const [importSuccess, setImportSuccess] = useState('')
  const fileInputRef = useRef(null)

  const filteredSaved = useMemo(() => {
    if (scopeTab === 'templates') return []
    const q = search.trim().toLowerCase()
    return collections.filter((col) => {
      if (scopeTab === 'favorites' && !col.favorite) return false
      if (categoryFilter !== 'all' && col.category !== categoryFilter) return false
      if (!q) return true
      return (
        col.title.toLowerCase().includes(q) ||
        (col.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        col.options.some((o) => o.text.toLowerCase().includes(q))
      )
    })
  }, [collections, scopeTab, search, categoryFilter])

  const filteredTemplates = useMemo(() => {
    if (scopeTab === 'saved') return []
    const q = search.trim().toLowerCase()
    return BUILTIN_PRESETS.filter((preset) => {
      const isFav = favoritePresetIds.includes(preset.id)
      if (scopeTab === 'favorites' && !isFav) return false
      if (categoryFilter !== 'all' && preset.category !== categoryFilter) return false
      if (!q) return true
      return (
        preset.title.toLowerCase().includes(q) ||
        preset.description.toLowerCase().includes(q) ||
        (preset.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        preset.options.some((o) => o.text.toLowerCase().includes(q))
      )
    })
  }, [scopeTab, search, categoryFilter, favoritePresetIds])

  const handleExportAll = () => {
    const bundle = {
      brand: 'Whirlix',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      collections,
    }
    downloadBlob('whirlix-collections-v2.json', JSON.stringify(bundle, null, 2), 'application/json')
  }

  const handleFileImport = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setImportError('Import files must be 512 KB or smaller.')
      return
    }
    setImportError('')
    setImportSuccess('')
    try {
      const text = await file.text()
      const validated = validateImportedPayload(text)
      if (!validated.ok) {
        setImportError(validated.error)
        return
      }
      onImportCollections(validated.collections)
      setImportSuccess(
        `Imported ${validated.collections.length} ${validated.collections.length === 1 ? 'collection' : 'collections'}.`,
      )
    } catch {
      setImportError('Failed to read the selected file.')
    }
  }

  const renderTemplateIcon = (icon) => {
    if (icon === 'workout-svg') return <IconSvg name="workout" size={24} />
    if (icon === 'matrix-svg') return <IconSvg name="matrix" size={24} />
    if (icon === 'shuffle-svg') return <IconSvg name="shuffle" size={24} />
    if (icon === 'palette-svg') return <IconSvg name="palette" size={24} />
    return <img src={icon} alt="" className="preset-card-icon" width="48" height="48" />
  }

  return (
    <div className="page-container">
      <div className="page-header-row">
        <div>
          <span className="eyebrow-mono">02 / TEMPLATE DISCOVERY & VAULT</span>
          <h1 className="page-heading">Start with an idea.</h1>
          <p className="page-subheading">
            Discover curated templates, customize saved wheels locally, and open any set into Studio without mutating built-ins.
          </p>
        </div>
        <div className="page-header-actions">
          <button type="button" className="btn-primary-sm" disabled={locked} onClick={onSaveCurrentAsCollection}>
            <IconSvg name="save" size={15} />
            Save active wheel
          </button>
          <button type="button" className="btn-ghost" disabled={locked} onClick={() => fileInputRef.current?.click()}>
            <IconSvg name="upload" size={15} />
            Import JSON
          </button>
          <button type="button" className="btn-ghost" onClick={handleExportAll}>
            <IconSvg name="download" size={15} />
            Export Vault
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Import collections JSON file"
            onChange={handleFileImport}
          />
        </div>
      </div>

      {importError && (
        <div className="alert-banner is-error" role="alert">
          <span>{importError}</span>
          <button type="button" className="btn-text-sm" onClick={() => setImportError('')}>
            Dismiss
          </button>
        </div>
      )}
      {importSuccess && (
        <div className="alert-banner is-success" role="status">
          <span>{importSuccess}</span>
          <button type="button" className="btn-text-sm" onClick={() => setImportSuccess('')}>
            Dismiss
          </button>
        </div>
      )}

      {/* Search, Scope Tabs & Category Filters */}
      <div className="filter-bar">
        <div className="add-choice-row">
          <label htmlFor="vault-search" className="sr-only">
            Search templates and saved collections
          </label>
          <input
            id="vault-search"
            type="search"
            className="field-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates, tags, or choices..."
          />
          <div className="filter-pills" role="group" aria-label="Filter scope">
            {[
              ['all', 'All'],
              ['saved', 'Saved'],
              ['favorites', 'Favorites'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`filter-pill${scopeTab === id ? ' is-active' : ''}`}
                onClick={() => setScopeTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-pills" role="group" aria-label="Filter by category">
          {[
            ['all', 'All categories'],
            ['food', 'Food'],
            ['education', 'Education'],
            ['entertainment', 'Entertainment'],
            ['productivity', 'Productivity'],
            ['travel', 'Travel'],
            ['teams', 'Teams'],
            ['brainstorming', 'Brainstorming'],
            ['everyday', 'Everyday'],
            ['creative', 'Creative'],
            ['custom', 'Custom'],
          ].map(([cat, label]) => (
            <button
              key={cat}
              type="button"
              className={`filter-pill${categoryFilter === cat ? ' is-active' : ''}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Saved Vault Cards */}
      {scopeTab !== 'templates' && (
        <section aria-label="Your saved collections" className="vault-section">
          <h2 className="section-title-sm">Your Saved Collections ({filteredSaved.length})</h2>
          {filteredSaved.length === 0 ? (
            <div className="empty-state-box">
              <p className="empty-state-title">No matching saved collections</p>
              <p className="empty-state-copy">
                Clear filters or save your active Studio list into the vault.
              </p>
            </div>
          ) : (
            <div className="vault-grid">
              {filteredSaved.map((col) => {
                const isActive = col.id === activeCollectionId
                const isRenaming = editingId === col.id
                const confirmingDelete = deleteConfirmId === col.id

                return (
                  <article key={col.id} className={`vault-card${isActive ? ' is-active' : ''}`}>
                    <div className="vault-card-top">
                      <span className="status-chip">{col.category}</span>
                      <div className="editor-header-actions">
                        <span className="muted-mono">{col.options.length} choices</span>
                        <button
                          type="button"
                          className={`btn-icon-sm${col.favorite ? ' is-fav' : ''}`}
                          onClick={() => onToggleCollectionFavorite(col.id)}
                          aria-label={col.favorite ? `Unfavorite ${col.title}` : `Favorite ${col.title}`}
                        >
                          <IconSvg name="star" size={13} />
                        </button>
                      </div>
                    </div>

                    {isRenaming ? (
                      <form
                        className="inline-rename-form"
                        onSubmit={(e) => {
                          e.preventDefault()
                          const clean = sanitizeText(editingTitle, 80)
                          if (clean) onRenameCollection(col.id, clean)
                          setEditingId(null)
                        }}
                      >
                        <input
                          type="text"
                          className="field-input"
                          value={editingTitle}
                          maxLength={80}
                          autoFocus
                          onChange={(e) => setEditingTitle(e.target.value)}
                        />
                        <button type="submit" className="btn-chip">
                          Save
                        </button>
                      </form>
                    ) : (
                      <h3 className="vault-card-title">{col.title}</h3>
                    )}

                    <div className="vault-chips-preview">
                      {col.options.slice(0, 5).map((opt) => (
                        <span key={opt.id} className="preview-chip">
                          {opt.emoji ? `${opt.emoji} ` : ''}
                          {opt.text}
                        </span>
                      ))}
                      {col.options.length > 5 && <span className="preview-chip">+{col.options.length - 5}</span>}
                    </div>

                    <div className="vault-card-footer">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={locked}
                        onClick={() => onLoadCollection(col, col.mode || 'wheel')}
                      >
                        {isActive ? 'Loaded' : 'Use in Studio'}
                      </button>

                      <div className="vault-card-actions">
                        <button
                          type="button"
                          className="btn-text-sm"
                          onClick={() => setPreviewTarget({ kind: 'saved', data: col })}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          className="btn-text-sm"
                          onClick={() => {
                            setEditingId(col.id)
                            setEditingTitle(col.title)
                          }}
                        >
                          Rename
                        </button>
                        <button type="button" className="btn-text-sm" onClick={() => onDuplicateCollection(col.id)}>
                          Duplicate
                        </button>
                        {confirmingDelete ? (
                          <>
                            <button
                              type="button"
                              className="btn-text-danger"
                              onClick={() => {
                                onDeleteCollection(col.id)
                                setDeleteConfirmId(null)
                              }}
                            >
                              Confirm
                            </button>
                            <button type="button" className="btn-text-sm" onClick={() => setDeleteConfirmId(null)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn-text-sm danger" onClick={() => setDeleteConfirmId(col.id)}>
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Curated Template Library */}
      {scopeTab !== 'saved' && (
        <section aria-label="Curated Whirlix templates" className="vault-section">
          <h2 className="section-title-sm">Template Discovery Library ({filteredTemplates.length})</h2>
          {filteredTemplates.length === 0 ? (
            <div className="empty-state-box">
              <p className="empty-state-copy">No built-in templates match this filter.</p>
            </div>
          ) : (
            <div className="presets-grid-lg">
              {filteredTemplates.map((preset) => {
                const isFav = favoritePresetIds.includes(preset.id)
                return (
                  <article key={preset.id} className="preset-card-lg">
                    <div className="preset-workout-box">{renderTemplateIcon(preset.icon)}</div>
                    <div className="preset-card-body" style={{ flex: 1 }}>
                      <div className="vault-card-top">
                        <span className="eyebrow-mono">{preset.category}</span>
                        <button
                          type="button"
                          className={`btn-icon-sm${isFav ? ' is-fav' : ''}`}
                          onClick={() => onTogglePresetFavorite(preset.id)}
                          aria-label={isFav ? `Unfavorite ${preset.title}` : `Favorite ${preset.title}`}
                        >
                          <IconSvg name="star" size={13} />
                        </button>
                      </div>
                      <h3 className="preset-card-title">{preset.title}</h3>
                      <p className="preset-card-desc">{preset.description}</p>
                      <div className="preset-card-actions">
                        <button
                          type="button"
                          className="btn-chip"
                          onClick={() => setPreviewTarget({ kind: 'template', data: preset })}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          className="btn-primary-sm"
                          disabled={locked}
                          onClick={() => onLoadCollection(instantiatePresetCollection(preset), preset.mode || 'wheel')}
                        >
                          Use template
                        </button>
                        <button
                          type="button"
                          className="btn-text-sm"
                          onClick={() => onImportCollections([instantiatePresetCollection(preset)])}
                        >
                          Save copy
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        title={previewTarget?.data.title || 'Template Preview'}
        subtitle={`Recommended mode: ${previewTarget?.data.mode || 'wheel'} · ${previewTarget?.data.options.length || 0} items`}
      >
        {previewTarget && (
          <div className="stack-md">
            <div className="vault-chips-preview">
              {previewTarget.data.options.map((o) => (
                <span key={o.id} className="preview-chip">
                  {o.emoji ? `${o.emoji} ` : ''}
                  {o.text}
                </span>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={() => setPreviewTarget(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                disabled={locked}
                onClick={() => {
                  const col =
                    previewTarget.kind === 'template'
                      ? instantiatePresetCollection(previewTarget.data)
                      : previewTarget.data
                  onLoadCollection(col, previewTarget.data.mode || 'wheel')
                  setPreviewTarget(null)
                }}
              >
                Open independent session in Studio
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
