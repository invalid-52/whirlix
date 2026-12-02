import { BUILTIN_PRESETS } from '../data/presets.js'
import { DEFAULT_CUSTOM_PALETTE, THEMES } from '../data/themes.js'
import {
  MAX_HISTORY_ITEMS,
  MAX_OPTIONS,
  MAX_TITLE_LENGTH,
  createId,
  sanitizeHexColor,
  sanitizeOptionList,
  sanitizeText,
} from './validation.js'

export const LEGACY_STORAGE_KEY = 'decision-maker:options-v1'
export const WHIRLIX_STORAGE_KEY = 'whirlix:studio-v1'
export const SCHEMA_VERSION = 2

export function getDefaultSettings() {
  return {
    themeId: 'kinetic-orbit',
    paletteId: 'kinetic-orbit',
    customPalette: { ...DEFAULT_CUSTOM_PALETTE },
    customThemes: [],
    systemThemeSync: false,
    syncLightThemeId: 'paper',
    syncDarkThemeId: 'kinetic-orbit',
    fontScale: 'standard',
    fontFamily: 'geometric',
    showGridTexture: true,
    spinSpeed: 'standard',
    customSpinDurationMs: 4200,
    useCustomDuration: false,
    soundEnabled: false,
    soundVolume: 0.7,
    hapticsEnabled: false,
    confettiEnabled: true,
    reducedMotionOverride: 'system', // 'system' | 'reduce' | 'full'
    motionIntensity: 'standard', // 'standard' | 'subtle'
    rimStyle: 'precision',
    rimThickness: 'standard',
    pointerStyle: 'orbit',
    hubStyle: 'original',
    historyEnabled: true,
    showProbabilities: true,
  }
}

export function getDefaultCollections() {
  const now = Date.now()
  return BUILTIN_PRESETS.slice(0, 4).map((preset, idx) => ({
    id: `starter_${preset.id}`,
    title: preset.title,
    category: preset.category,
    mode: preset.mode || 'wheel',
    tags: preset.tags || [],
    favorite: false,
    isBuiltin: false,
    weightedMode: false,
    options: preset.options.map((o) => ({ ...o })),
    createdAt: now - idx * 1000,
    updatedAt: now - idx * 1000,
  }))
}

export function createInitialStudioState() {
  const defaultFood = BUILTIN_PRESETS[0]
  return {
    schemaVersion: SCHEMA_VERSION,
    activeTitle: defaultFood.title,
    activeCollectionId: 'starter_preset_food',
    options: defaultFood.options.map((o) => ({ ...o })),
    weightedMode: false,
    eliminationMode: false,
    noRepeatMode: false,
    coinSides: ['Heads', 'Tails'],
    coinColors: ['#D6B585', '#68E3C1'],
    collections: getDefaultCollections(),
    favoritePresetIds: [],
    history: [],
    duelSession: null,
    settings: getDefaultSettings(),
    migratedFromLegacy: false,
  }
}

function getSafeStorage(explicitStorage) {
  if (explicitStorage !== undefined) return explicitStorage
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    return null
  }
  return null
}

function sanitizeCustomThemes(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object' || !item.tokens) continue
    const name = sanitizeText(item.name ?? 'Custom Theme', 40)
    if (!name) continue
    out.push({
      id: typeof item.id === 'string' && item.id ? item.id.slice(0, 48) : createId('theme'),
      name,
      kind: item.kind === 'light' ? 'light' : 'dark',
      tokens: {
        background: sanitizeHexColor(item.tokens.background, DEFAULT_CUSTOM_PALETTE.background),
        surface: sanitizeHexColor(item.tokens.surface, DEFAULT_CUSTOM_PALETTE.surface),
        raised: sanitizeHexColor(item.tokens.raised, DEFAULT_CUSTOM_PALETTE.raised),
        border: sanitizeHexColor(item.tokens.border, DEFAULT_CUSTOM_PALETTE.border),
        primary: sanitizeHexColor(item.tokens.primary, DEFAULT_CUSTOM_PALETTE.primary),
        secondary: sanitizeHexColor(item.tokens.secondary, DEFAULT_CUSTOM_PALETTE.secondary),
        champagne: sanitizeHexColor(item.tokens.champagne, DEFAULT_CUSTOM_PALETTE.champagne),
        text: sanitizeHexColor(item.tokens.text, DEFAULT_CUSTOM_PALETTE.text),
        muted: sanitizeHexColor(item.tokens.muted, DEFAULT_CUSTOM_PALETTE.muted),
      },
    })
  }
  return out
}

function sanitizeSettings(raw) {
  const defaults = getDefaultSettings()
  if (!raw || typeof raw !== 'object') return defaults

  const customThemes = sanitizeCustomThemes(raw.customThemes)
  const builtinThemeIds = new Set(Object.keys(THEMES))
  const customThemeIds = new Set(customThemes.map((t) => t.id))

  const validSpeeds = new Set(['instant', 'quick', 'standard', 'dramatic'])
  const validScales = new Set(['compact', 'standard', 'relaxed'])
  const validFonts = new Set(['geometric', 'editorial', 'mono'])
  const validMotion = new Set(['system', 'reduce', 'full'])
  const validRims = new Set(['precision', 'minimal', 'champagne'])
  const validThickness = new Set(['thin', 'standard', 'bold'])
  const validPointers = new Set(['orbit', 'needle', 'beacon'])
  const validHubs = new Set(['original', 'minimal', 'champagne'])

  const rawCustom = raw.customPalette && typeof raw.customPalette === 'object' ? raw.customPalette : {}
  const customPalette = {
    background: sanitizeHexColor(rawCustom.background, defaults.customPalette.background),
    surface: sanitizeHexColor(rawCustom.surface, defaults.customPalette.surface),
    raised: sanitizeHexColor(rawCustom.raised, defaults.customPalette.raised),
    border: sanitizeHexColor(rawCustom.border, defaults.customPalette.border),
    primary: sanitizeHexColor(rawCustom.primary, defaults.customPalette.primary),
    secondary: sanitizeHexColor(rawCustom.secondary, defaults.customPalette.secondary),
    champagne: sanitizeHexColor(rawCustom.champagne, defaults.customPalette.champagne),
    text: sanitizeHexColor(rawCustom.text, defaults.customPalette.text),
    muted: sanitizeHexColor(rawCustom.muted, defaults.customPalette.muted),
  }

  const themeId =
    builtinThemeIds.has(raw.themeId) || customThemeIds.has(raw.themeId)
      ? raw.themeId
      : defaults.themeId

  return {
    themeId,
    paletteId: typeof raw.paletteId === 'string' ? raw.paletteId : defaults.paletteId,
    customPalette,
    customThemes,
    systemThemeSync: Boolean(raw.systemThemeSync),
    syncLightThemeId: builtinThemeIds.has(raw.syncLightThemeId) ? raw.syncLightThemeId : 'paper',
    syncDarkThemeId: builtinThemeIds.has(raw.syncDarkThemeId) ? raw.syncDarkThemeId : 'kinetic-orbit',
    fontScale: validScales.has(raw.fontScale) ? raw.fontScale : defaults.fontScale,
    fontFamily: validFonts.has(raw.fontFamily) ? raw.fontFamily : defaults.fontFamily,
    showGridTexture: typeof raw.showGridTexture === 'boolean' ? raw.showGridTexture : defaults.showGridTexture,
    spinSpeed: validSpeeds.has(raw.spinSpeed) ? raw.spinSpeed : defaults.spinSpeed,
    customSpinDurationMs: Number.isFinite(Number(raw.customSpinDurationMs))
      ? Math.min(10000, Math.max(0, Number(raw.customSpinDurationMs)))
      : defaults.customSpinDurationMs,
    useCustomDuration: Boolean(raw.useCustomDuration),
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : defaults.soundEnabled,
    soundVolume: Number.isFinite(Number(raw.soundVolume))
      ? Math.min(1, Math.max(0, Number(raw.soundVolume)))
      : defaults.soundVolume,
    hapticsEnabled: typeof raw.hapticsEnabled === 'boolean' ? raw.hapticsEnabled : defaults.hapticsEnabled,
    confettiEnabled: typeof raw.confettiEnabled === 'boolean' ? raw.confettiEnabled : defaults.confettiEnabled,
    reducedMotionOverride: validMotion.has(raw.reducedMotionOverride)
      ? raw.reducedMotionOverride
      : defaults.reducedMotionOverride,
    motionIntensity: raw.motionIntensity === 'subtle' ? 'subtle' : 'standard',
    rimStyle: validRims.has(raw.rimStyle) ? raw.rimStyle : defaults.rimStyle,
    rimThickness: validThickness.has(raw.rimThickness) ? raw.rimThickness : defaults.rimThickness,
    pointerStyle: validPointers.has(raw.pointerStyle) ? raw.pointerStyle : defaults.pointerStyle,
    hubStyle: validHubs.has(raw.hubStyle) ? raw.hubStyle : defaults.hubStyle,
    historyEnabled: typeof raw.historyEnabled === 'boolean' ? raw.historyEnabled : defaults.historyEnabled,
    showProbabilities:
      typeof raw.showProbabilities === 'boolean' ? raw.showProbabilities : defaults.showProbabilities,
  }
}

export function sanitizeHistoryRecord(item) {
  if (!item || typeof item !== 'object') return null
  const resultText = sanitizeText(item.resultText ?? '', 240)
  if (!resultText) return null
  const ts = Number(item.timestamp)
  const validTs = Number.isFinite(new Date(ts).getTime()) && ts > 0 ? ts : Date.now()
  return {
    id: typeof item.id === 'string' && item.id ? item.id.slice(0, 48) : createId('hist'),
    schemaVersion: SCHEMA_VERSION,
    timestamp: validTs,
    isoTime: new Date(validTs).toISOString(),
    mode: sanitizeText(item.mode ?? 'wheel', 32) || 'wheel',
    title: sanitizeText(item.title ?? 'Decision', MAX_TITLE_LENGTH) || 'Decision',
    sessionId: typeof item.sessionId === 'string' && item.sessionId ? item.sessionId.slice(0, 48) : null,
    resultId: typeof item.resultId === 'string' && item.resultId ? item.resultId.slice(0, 48) : null,
    resultText,
    probability:
      item.probability === null || item.probability === undefined
        ? null
        : Number.isFinite(Number(item.probability))
        ? Number(item.probability)
        : null,
    snapshot: Array.isArray(item.snapshot)
      ? item.snapshot.slice(0, MAX_OPTIONS).map((s) => sanitizeText(String(s), 80)).filter(Boolean)
      : [],
    optionOdds: Array.isArray(item.optionOdds)
      ? item.optionOdds
          .slice(0, MAX_OPTIONS)
          .map((o) => ({
            id: typeof o?.id === 'string' ? o.id.slice(0, 48) : '',
            text: sanitizeText(o?.text ?? '', 80),
            probability: Number.isFinite(Number(o?.probability)) ? Number(o.probability) : 0,
          }))
          .filter((o) => o.id && o.text)
      : [],
    drawOptions: Array.isArray(item.drawOptions) ? sanitizeOptionList(item.drawOptions) : undefined,
    isBatch: Boolean(item.isBatch),
    batchResults: Array.isArray(item.batchResults) ? item.batchResults.slice(0, MAX_OPTIONS) : undefined,
    notes: sanitizeText(item.notes ?? '', 500),
    favorite: Boolean(item.favorite),
    weightedMode: Boolean(item.weightedMode),
  }
}

function sanitizeHistoryList(raw) {
  if (!Array.isArray(raw)) return []
  const cleaned = []
  for (const item of raw.slice(0, MAX_HISTORY_ITEMS)) {
    const rec = sanitizeHistoryRecord(item)
    if (rec) cleaned.push(rec)
  }
  return cleaned
}

function sanitizeCollectionsList(raw) {
  if (!Array.isArray(raw)) return getDefaultCollections()
  const out = []
  for (const col of raw.slice(0, 80)) {
    if (!col || typeof col !== 'object') continue
    const options = sanitizeOptionList(col.options, { dedupe: false, maxOptions: MAX_OPTIONS })
    if (options.length === 0) continue
    out.push({
      id: typeof col.id === 'string' && col.id ? col.id.slice(0, 48) : createId('col'),
      title: sanitizeText(col.title ?? 'Untitled Collection', MAX_TITLE_LENGTH) || 'Untitled Collection',
      category: sanitizeText(col.category ?? 'custom', 24) || 'custom',
      mode: sanitizeText(col.mode ?? 'wheel', 24) || 'wheel',
      tags: Array.isArray(col.tags)
        ? col.tags.slice(0, 8).map((t) => sanitizeText(String(t), 24)).filter(Boolean)
        : [],
      favorite: Boolean(col.favorite),
      isBuiltin: false,
      weightedMode: Boolean(col.weightedMode),
      options,
      createdAt: Number.isFinite(Number(col.createdAt)) ? Number(col.createdAt) : Date.now(),
      updatedAt: Number.isFinite(Number(col.updatedAt)) ? Number(col.updatedAt) : Date.now(),
    })
  }
  return out.length > 0 ? out : getDefaultCollections()
}

/**
 * Load Whirlix state, migrating v1 -> v2 and legacy `decision-maker:options-v1` non-destructively.
 * Never destroys existing data on failure; falls back gracefully on corrupt JSON or unavailable storage.
 * @param {Storage | null} [explicitStorage]
 */
export function loadStudioState(explicitStorage) {
  const storage = getSafeStorage(explicitStorage)
  const fallback = createInitialStudioState()

  if (!storage) {
    return {
      state: fallback,
      storageAvailable: false,
      migrated: false,
      warning: 'Local storage is unavailable in this context.',
    }
  }

  // 1. Try reading Whirlix state (schemaVersion 1 or 2)
  try {
    const raw = storage.getItem(WHIRLIX_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && [1, 2].includes(Number(parsed.schemaVersion))) {
        const options = sanitizeOptionList(parsed.options, { dedupe: false, maxOptions: MAX_OPTIONS })
        const coinSides =
          Array.isArray(parsed.coinSides) && parsed.coinSides.length === 2
            ? [
                sanitizeText(parsed.coinSides[0], 32) || 'Heads',
                sanitizeText(parsed.coinSides[1], 32) || 'Tails',
              ]
            : ['Heads', 'Tails']
        const coinColors =
          Array.isArray(parsed.coinColors) && parsed.coinColors.length === 2
            ? [
                sanitizeHexColor(parsed.coinColors[0], '#D6B585'),
                sanitizeHexColor(parsed.coinColors[1], '#68E3C1'),
              ]
            : ['#D6B585', '#68E3C1']

        return {
          state: {
            schemaVersion: SCHEMA_VERSION,
            activeTitle: sanitizeText(parsed.activeTitle ?? 'Decision Studio', MAX_TITLE_LENGTH) || 'Decision Studio',
            activeCollectionId: typeof parsed.activeCollectionId === 'string' ? parsed.activeCollectionId : null,
            options,
            weightedMode: Boolean(parsed.weightedMode),
            eliminationMode: Boolean(parsed.eliminationMode),
            noRepeatMode: Boolean(parsed.noRepeatMode),
            coinSides,
            coinColors,
            collections: sanitizeCollectionsList(parsed.collections),
            favoritePresetIds: Array.isArray(parsed.favoritePresetIds)
              ? parsed.favoritePresetIds.map(String).slice(0, 60)
              : [],
            history: sanitizeHistoryList(parsed.history),
            duelSession:
              parsed.duelSession && typeof parsed.duelSession === 'object' && Array.isArray(parsed.duelSession.rounds)
                ? parsed.duelSession
                : null,
            settings: sanitizeSettings(parsed.settings),
            migratedFromLegacy: Boolean(parsed.migratedFromLegacy),
          },
          storageAvailable: true,
          migrated: Number(parsed.schemaVersion) === 1,
          warning: null,
        }
      }
    }
  } catch {
    return {
      state: fallback,
      storageAvailable: true,
      migrated: false,
      warning: 'Saved Whirlix data appeared corrupted; preserved raw storage and loaded clean defaults.',
    }
  }

  // 2. Non-destructive migration from legacy decision-maker:options-v1
  try {
    const legacyRaw = storage.getItem(LEGACY_STORAGE_KEY)
    if (legacyRaw) {
      const parsedLegacy = JSON.parse(legacyRaw)
      if (Array.isArray(parsedLegacy)) {
        const migratedOptions = sanitizeOptionList(parsedLegacy, { dedupe: true, maxOptions: MAX_OPTIONS })
        if (migratedOptions.length > 0) {
          return {
            state: {
              ...fallback,
              activeTitle: 'Migrated Decision Wheel',
              activeCollectionId: null,
              options: migratedOptions,
              migratedFromLegacy: true,
            },
            storageAvailable: true,
            migrated: true,
            warning: null,
          }
        }
      }
    }
  } catch {
    return {
      state: fallback,
      storageAvailable: true,
      migrated: false,
      warning: 'Legacy Decision Maker data could not be parsed; preserved untouched and loaded defaults.',
    }
  }

  return { state: fallback, storageAvailable: true, migrated: false, warning: null }
}

/**
 * Persist Whirlix state safely, handling quota and privacy-mode storage errors.
 * @param {object} state
 * @param {Storage | null} [explicitStorage]
 */
export function saveStudioState(state, explicitStorage) {
  const storage = getSafeStorage(explicitStorage)
  if (!storage) return { ok: false, error: 'Storage unavailable' }

  try {
    const payload = JSON.stringify({
      ...state,
      schemaVersion: SCHEMA_VERSION,
      history: Array.isArray(state.history) ? state.history.slice(0, MAX_HISTORY_ITEMS) : [],
    })
    storage.setItem(WHIRLIX_STORAGE_KEY, payload)
    return { ok: true, error: null }
  } catch (err) {
    return {
      ok: false,
      error:
        err?.name === 'QuotaExceededError'
          ? 'Local storage quota exceeded. Export and trim history to free space.'
          : 'Failed to save locally.',
    }
  }
}

/**
 * Clear local storage with explicit scope (`history` vs `all` studio data).
 * Never removes legacy `decision-maker:options-v1` unless explicitly requested.
 */
export function clearStoredScope(scope, currentState, explicitStorage) {
  if (scope === 'history') {
    const next = { ...currentState, history: [] }
    saveStudioState(next, explicitStorage)
    return next
  }
  const fresh = createInitialStudioState()
  const storage = getSafeStorage(explicitStorage)
  if (storage) {
    try {
      storage.removeItem(WHIRLIX_STORAGE_KEY)
    } catch {}
  }
  saveStudioState(fresh, explicitStorage)
  return fresh
}
