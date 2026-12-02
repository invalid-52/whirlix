import { useMemo, useRef, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import {
  FONT_FAMILIES,
  FONT_SCALES,
  HUB_STYLES,
  PALETTES,
  POINTER_STYLES,
  RIM_STYLES,
  RIM_THICKNESSES,
  SPIN_SPEEDS,
  THEMES,
} from '../../data/themes.js'
import { getDefaultSettings } from '../../utils/storage.js'
import { downloadBlob } from '../../utils/share.js'
import { MAX_IMPORT_BYTES, createId, sanitizeHexColor, sanitizeText } from '../../utils/validation.js'
import { computeContrastRatio, computeWedges, getContrastInk } from '../../utils/wheelMath.js'
import { OrbitWheel } from '../wheel/OrbitWheel.jsx'

/**
 * Personalization Studio (Settings):
 * - Draft preview with Apply / Cancel so live preview never overwrites saved settings prematurely
 * - All 7 built-in themes + user Custom Themes (save, rename, duplicate, delete with confirmation, import/export)
 * - Optional system light/dark sync, typeface choices, rim thickness, hub styles, motion intensity, volume
 */
export function CustomizationStudio({
  title,
  onTitleChange,
  options,
  weightedMode,
  settings,
  onUpdateSettings,
  onRestoreDefaults,
  onRandomizeOrder,
  locked,
}) {
  const [draft, setDraft] = useState(() => ({ ...settings }))
  const [newThemeName, setNewThemeName] = useState('')
  const [deleteThemeConfirmId, setDeleteThemeConfirmId] = useState(null)
  const [themeFeedback, setThemeFeedback] = useState('')
  const importThemeRef = useRef(null)

  const hasPendingChanges = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings),
    [draft, settings],
  )

  const allThemes = useMemo(() => {
    const builtins = Object.values(THEMES).filter((t) => t.id !== 'custom')
    const customList = (draft.customThemes || []).map((ct) => ({
      ...ct,
      isCustomSaved: true,
      description: 'User custom theme',
      tokens: {
        ...ct.tokens,
        primaryInk: getContrastInk(ct.tokens.primary),
      },
    }))
    return [...builtins, ...customList, THEMES.custom]
  }, [draft.customThemes])

  const activeDraftTheme = useMemo(() => {
    if (draft.themeId === 'custom') {
      return {
        ...THEMES.custom,
        tokens: {
          ...draft.customPalette,
          primaryInk: getContrastInk(draft.customPalette.primary),
        },
      }
    }
    return allThemes.find((t) => t.id === draft.themeId) || THEMES['kinetic-orbit']
  }, [draft, allThemes])

  const contrastCheck = useMemo(() => {
    const t = activeDraftTheme.tokens
    const textRatio = computeContrastRatio(t.text, t.surface)
    const btnRatio = computeContrastRatio(t.primaryInk || getContrastInk(t.primary), t.primary)
    return {
      textRatio: textRatio.toFixed(1),
      btnRatio: btnRatio.toFixed(1),
      ok: textRatio >= 4.5 && btnRatio >= 4.5,
    }
  }, [activeDraftTheme])

  const activePalette = PALETTES.find((p) => p.id === draft.paletteId) || PALETTES[0]
  const previewOptions = options.filter((o) => o.enabled).slice(0, 8)
  const previewWedges = computeWedges(
    previewOptions.length >= 2
      ? previewOptions
      : [
          { id: 'p1', text: 'Pizza', enabled: true, weight: 1 },
          { id: 'p2', text: 'Sushi', enabled: true, weight: 1 },
          { id: 'p3', text: 'Tacos', enabled: true, weight: 1 },
          { id: 'p4', text: 'Ramen', enabled: true, weight: 1 },
        ],
    weightedMode,
    activePalette.colors,
  )

  const patchDraft = (patch) => setDraft((prev) => ({ ...prev, ...patch }))

  const setCustomColor = (key, value) => {
    const clean = sanitizeHexColor(value, null)
    if (!clean) return
    patchDraft({
      themeId: 'custom',
      customPalette: {
        ...draft.customPalette,
        [key]: clean,
      },
    })
  }

  const handleSaveAsCustomTheme = () => {
    const clean = sanitizeText(newThemeName || 'My Orbit Theme', 36)
    if (!clean) return
    const newTheme = {
      id: createId('theme'),
      name: clean,
      kind: 'dark',
      tokens: { ...activeDraftTheme.tokens },
    }
    patchDraft({
      themeId: newTheme.id,
      customThemes: [...(draft.customThemes || []), newTheme],
    })
    setNewThemeName('')
  }

  const handleExportThemes = () => {
    downloadBlob(
      'whirlix-themes.json',
      JSON.stringify(
        {
          brand: 'Whirlix',
          schemaVersion: 2,
          activeThemeId: draft.themeId,
          customPalette: draft.customPalette,
          customThemes: draft.customThemes || [],
        },
        null,
        2,
      ),
      'application/json',
    )
  }

  const handleImportThemes = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setThemeFeedback('Import files must be 512 KB or smaller.')
      return
    }
    try {
      const parsed = JSON.parse(await file.text())
      if (!parsed || !Array.isArray(parsed.customThemes)) {
        setThemeFeedback('Invalid theme JSON file.')
        return
      }
      const imported = parsed.customThemes
        .filter((t) => t && t.name && t.tokens)
        .map((t) => ({
          id: createId('theme'),
          name: sanitizeText(t.name, 36) || 'Imported Theme',
          kind: t.kind === 'light' ? 'light' : 'dark',
          tokens: {
            background: sanitizeHexColor(t.tokens.background, '#080F13'),
            surface: sanitizeHexColor(t.tokens.surface, '#111E20'),
            raised: sanitizeHexColor(t.tokens.raised, '#192C2B'),
            border: sanitizeHexColor(t.tokens.border, '#2D473E'),
            primary: sanitizeHexColor(t.tokens.primary, '#C4FF62'),
            secondary: sanitizeHexColor(t.tokens.secondary, '#68E3C1'),
            champagne: sanitizeHexColor(t.tokens.champagne, '#D6B585'),
            text: sanitizeHexColor(t.tokens.text, '#E8F3EF'),
            muted: sanitizeHexColor(t.tokens.muted, '#A3B9B1'),
          },
        }))
      if (imported.length === 0) {
        setThemeFeedback('No valid themes found in file.')
        return
      }
      patchDraft({ customThemes: [...(draft.customThemes || []), ...imported] })
      setThemeFeedback(`Imported ${imported.length} custom theme(s). Click Apply changes to save.`)
    } catch {
      setThemeFeedback('Could not read theme JSON file.')
    }
  }

  return (
    <div className="page-container">
      <div className="page-header-row">
        <div>
          <span className="eyebrow-mono">04 / PERSONALIZATION STUDIO</span>
          <h1 className="page-heading">Tune your instrument.</h1>
          <p className="page-subheading">
            Preview themes, wheel optics, typography, and sensory cadence safely before applying. Kinetic Orbit stays the default.
          </p>
        </div>

        <div className="page-header-actions">
          {hasPendingChanges && (
            <>
              <button type="button" className="btn-ghost" onClick={() => setDraft({ ...settings })}>
                Cancel draft
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => onUpdateSettings(draft)}
              >
                Apply changes
              </button>
            </>
          )}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              onRestoreDefaults()
              setDraft(getDefaultSettings())
            }}
          >
            Restore built-in defaults
          </button>
        </div>
      </div>

      {themeFeedback && (
        <div className="alert-banner is-info" role="status">
          <span>{themeFeedback}</span>
          <button type="button" className="btn-text-sm" onClick={() => setThemeFeedback('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="settings-layout">
        <div className="settings-controls-col">
          {/* Theme Library */}
          <section className="settings-card">
            <div className="mode-stage-header" style={{ marginBottom: 12 }}>
              <h2 className="section-title-sm" style={{ margin: 0 }}>
                Appearance & Theme Library
              </h2>
              <div className="editor-header-actions">
                <button type="button" className="btn-chip" onClick={() => importThemeRef.current?.click()}>
                  Import
                </button>
                <button type="button" className="btn-chip" onClick={handleExportThemes}>
                  Export
                </button>
                <input
                  ref={importThemeRef}
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={handleImportThemes}
                />
              </div>
            </div>

            <div className="theme-grid">
              {allThemes.map((theme) => {
                const isSelected = draft.themeId === theme.id
                return (
                  <div key={theme.id} className={`theme-tile${isSelected ? ' is-selected' : ''}`}>
                    <button
                      type="button"
                      className="theme-tile-select-btn"
                      onClick={() => patchDraft({ themeId: theme.id })}
                    >
                      <div className="theme-swatches" aria-hidden="true">
                        <span style={{ background: theme.tokens.background }} />
                        <span style={{ background: theme.tokens.surface }} />
                        <span style={{ background: theme.tokens.primary }} />
                        <span style={{ background: theme.tokens.secondary }} />
                      </div>
                      <div className="theme-tile-name">{theme.name}</div>
                      <div className="theme-tile-desc">{theme.description}</div>
                    </button>

                    {theme.isCustomSaved && (
                      <div className="theme-tile-actions">
                        {deleteThemeConfirmId === theme.id ? (
                          <>
                            <button
                              type="button"
                              className="btn-text-danger"
                              onClick={() => {
                                patchDraft({
                                  themeId: draft.themeId === theme.id ? 'kinetic-orbit' : draft.themeId,
                                  customThemes: (draft.customThemes || []).filter((t) => t.id !== theme.id),
                                })
                                setDeleteThemeConfirmId(null)
                              }}
                            >
                              Confirm delete
                            </button>
                            <button type="button" className="btn-text-sm" onClick={() => setDeleteThemeConfirmId(null)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn-text-sm danger"
                            onClick={() => setDeleteThemeConfirmId(theme.id)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Custom color pickers & save custom theme */}
            <div className="custom-palette-grid">
              {[
                ['background', 'Background'],
                ['surface', 'Surface'],
                ['raised', 'Raised Card'],
                ['border', 'Border'],
                ['primary', 'Primary Accent'],
                ['secondary', 'Secondary'],
                ['text', 'Ink Text'],
                ['muted', 'Muted Text'],
              ].map(([key, label]) => (
                <label key={key} className="color-field">
                  <span>{label}</span>
                  <input
                    type="color"
                    value={activeDraftTheme.tokens[key]}
                    onChange={(e) => setCustomColor(key, e.target.value)}
                  />
                </label>
              ))}
            </div>

            <div className="contrast-status-row">
              <span className="muted-mono">
                Contrast check — Body: {contrastCheck.textRatio}:1 · CTA Button: {contrastCheck.btnRatio}:1{' '}
                {contrastCheck.ok ? '(WCAG AA ✓)' : '(Low contrast warning)'}
              </span>
            </div>

            <div className="add-choice-row" style={{ marginTop: 12 }}>
              <input
                type="text"
                className="field-input"
                value={newThemeName}
                maxLength={36}
                onChange={(e) => setNewThemeName(e.target.value)}
                placeholder="Save current palette as custom theme..."
              />
              <button type="button" className="btn-secondary" onClick={handleSaveAsCustomTheme}>
                Save theme
              </button>
            </div>

            <label className="checkbox-row" style={{ marginTop: 12 }}>
              <input
                type="checkbox"
                checked={draft.systemThemeSync}
                onChange={(e) => patchDraft({ systemThemeSync: e.target.checked })}
              />
              <span>Sync automatically with OS light/dark mode (Paper / Kinetic Orbit)</span>
            </label>
          </section>

          {/* Wheel & Segment Styling */}
          <section className="settings-card">
            <h2 className="section-title-sm">Wheel Optics & Typography</h2>
            <div className="stack-md">
              <label className="field-stack">
                <span className="field-label">Active Wheel Title</span>
                <input
                  type="text"
                  className="field-input"
                  value={title}
                  maxLength={80}
                  disabled={locked}
                  onChange={(e) => onTitleChange(e.target.value)}
                />
              </label>

              <div>
                <span className="field-label">Segment Color Palette</span>
                <div className="palette-list">
                  {PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      className={`palette-row${draft.paletteId === pal.id ? ' is-selected' : ''}`}
                      onClick={() => patchDraft({ paletteId: pal.id })}
                    >
                      <span>{pal.name}</span>
                      <span className="palette-dots" aria-hidden="true">
                        {pal.colors.map((c, i) => (
                          <span key={i} style={{ background: c }} />
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-two-col">
                <label className="field-stack">
                  <span className="field-label">Rim Style</span>
                  <select className="field-select" value={draft.rimStyle} onChange={(e) => patchDraft({ rimStyle: e.target.value })}>
                    {RIM_STYLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-stack">
                  <span className="field-label">Rim Thickness</span>
                  <select className="field-select" value={draft.rimThickness} onChange={(e) => patchDraft({ rimThickness: e.target.value })}>
                    {RIM_THICKNESSES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-stack">
                  <span className="field-label">Pointer Variant</span>
                  <select className="field-select" value={draft.pointerStyle} onChange={(e) => patchDraft({ pointerStyle: e.target.value })}>
                    {POINTER_STYLES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-stack">
                  <span className="field-label">Center Hub Style</span>
                  <select className="field-select" value={draft.hubStyle} onChange={(e) => patchDraft({ hubStyle: e.target.value })}>
                    {HUB_STYLES.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-stack">
                  <span className="field-label">Display Typeface</span>
                  <select className="field-select" value={draft.fontFamily} onChange={(e) => patchDraft({ fontFamily: e.target.value })}>
                    {FONT_FAMILIES.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-stack">
                  <span className="field-label">Font Scale</span>
                  <select className="field-select" value={draft.fontScale} onChange={(e) => patchDraft({ fontScale: e.target.value })}>
                    {FONT_SCALES.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </section>

          {/* Cadence & Feedback */}
          <section className="settings-card">
            <h2 className="section-title-sm">Cadence, Motion & Audio</h2>
            <div className="stack-md">
              <div className="settings-two-col">
                <label className="field-stack">
                  <span className="field-label">Spin Cadence</span>
                  <select className="field-select" value={draft.spinSpeed} onChange={(e) => patchDraft({ spinSpeed: e.target.value, useCustomDuration: false })}>
                    {Object.values(SPIN_SPEEDS).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({s.durationMs === 0 ? '0s' : `${(s.durationMs / 1000).toFixed(1)}s`})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field-stack">
                  <span className="field-label">Reduced Motion</span>
                  <select className="field-select" value={draft.reducedMotionOverride} onChange={(e) => patchDraft({ reducedMotionOverride: e.target.value })}>
                    <option value="system">Follow system preference</option>
                    <option value="reduce">Always reduce motion</option>
                    <option value="full">Allow full animations</option>
                  </select>
                </label>
              </div>

              <label className="field-stack">
                <span className="field-label">
                  Custom spin duration: <strong className="mono-num">{(draft.customSpinDurationMs / 1000).toFixed(1)}s</strong>
                </span>
                <input
                  type="range"
                  min={500}
                  max={9000}
                  step={100}
                  value={draft.customSpinDurationMs}
                  onChange={(e) =>
                    patchDraft({
                      customSpinDurationMs: Number(e.target.value),
                      useCustomDuration: true,
                    })
                  }
                />
              </label>

              <div className="toggles-stack">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.showGridTexture}
                    onChange={(e) => patchDraft({ showGridTexture: e.target.checked })}
                  />
                  <span>Show subtle Kinetic Orbit background grid & orbit rings</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.soundEnabled}
                    onChange={(e) => patchDraft({ soundEnabled: e.target.checked })}
                  />
                  <span>Synthesized Web Audio ticks & reveal chime (mute by default)</span>
                </label>
                {draft.soundEnabled && (
                  <label className="field-stack">
                    <span className="field-label">Audio Volume ({Math.round((draft.soundVolume ?? 0.7) * 100)}%)</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={draft.soundVolume ?? 0.7}
                      onChange={(e) => patchDraft({ soundVolume: Number(e.target.value) })}
                    />
                  </label>
                )}
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.hapticsEnabled}
                    onChange={(e) => patchDraft({ hapticsEnabled: e.target.checked })}
                  />
                  <span>Haptic pulse on supported mobile devices</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.confettiEnabled}
                    onChange={(e) => patchDraft({ confettiEnabled: e.target.checked })}
                  />
                  <span>Restrained reveal confetti (auto-disabled under reduced motion)</span>
                </label>
              </div>

              <div className="settings-inline-actions">
                <button type="button" className="btn-ghost" disabled={locked || options.length < 2} onClick={onRandomizeOrder}>
                  <IconSvg name="shuffle" size={14} />
                  Randomize option order
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Live Draft Preview */}
        <aside className="settings-preview-col" aria-label="Live instrument draft preview">
          <div
            className="settings-card sticky-preview"
            style={{
              background: activeDraftTheme.tokens.surface,
              borderColor: activeDraftTheme.tokens.border,
              color: activeDraftTheme.tokens.text,
            }}
          >
            <span className="eyebrow-mono" style={{ color: activeDraftTheme.tokens.secondary }}>
              LIVE DRAFT PREVIEW · {activeDraftTheme.name.toUpperCase()}
            </span>
            <h3 className="preview-title">{title || 'Decision Studio'}</h3>
            <div className="preview-wheel-box">
              <OrbitWheel
                wedges={previewWedges}
                rotation={0}
                animateTransition={false}
                durationMs={0}
                spinState="idle"
                winningIndex={null}
                rimStyle={draft.rimStyle}
                rimThickness={draft.rimThickness}
                pointerStyle={draft.pointerStyle}
                hubStyle={draft.hubStyle}
              />
            </div>
            <p className="mode-disclaimer" style={{ marginTop: 10 }}>
              {hasPendingChanges
                ? 'Preview only — click Apply changes at the top to save.'
                : 'Matches your active saved configuration.'}
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
