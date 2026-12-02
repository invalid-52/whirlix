import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CommandPalette } from './components/CommandPalette.jsx'
import { IconSvg, WhirlixMark } from './components/Icons.jsx'
import { Modal } from './components/Modal.jsx'
import { BUILTIN_PRESETS, instantiatePresetCollection } from './data/presets.js'
import { FONT_FAMILIES, FONT_SCALES, PALETTES, SPIN_SPEEDS, THEMES } from './data/themes.js'
import { ProbabilityLab } from './features/analytics/ProbabilityLab.jsx'
import { ChoiceCardsMode } from './features/modes/ChoiceCardsMode.jsx'
import { ChoicesEditor } from './features/studio/ChoicesEditor.jsx'
import { ConfettiBurst } from './features/wheel/ConfettiBurst.jsx'
import { OrbitWheel } from './features/wheel/OrbitWheel.jsx'
import { playPrecisionTick, playRevealChime, triggerHaptic } from './utils/audio.js'
import {
  getEligibleOptions,
  isOptionEligible,
  randomFloat,
  selectBatchWithoutReplacement,
  selectWeightedIndex,
  shuffleArray,
} from './utils/rng.js'
import { copyTextSafely, decodeShareFragment } from './utils/share.js'
import {
  clearStoredScope,
  getDefaultSettings,
  loadStudioState,
  saveStudioState,
} from './utils/storage.js'
import {
  MAX_HISTORY_ITEMS,
  MAX_LABEL_LENGTH,
  MAX_OPTIONS,
  MAX_TITLE_LENGTH,
  MIN_SPIN_OPTIONS,
  createId,
  sanitizeOptionList,
  sanitizeText,
} from './utils/validation.js'
import {
  computeSpinTarget,
  computeWedges,
  getContrastInk,
  normalizeAngle,
  resolveWedgeAtRotation,
} from './utils/wheelMath.js'

const CollectionsVault = lazy(() =>
  import('./features/collections/CollectionsVault.jsx').then((m) => ({ default: m.CollectionsVault })),
)
const DecisionTimeline = lazy(() =>
  import('./features/history/DecisionTimeline.jsx').then((m) => ({ default: m.DecisionTimeline })),
)
const CustomizationStudio = lazy(() =>
  import('./features/settings/CustomizationStudio.jsx').then((m) => ({ default: m.CustomizationStudio })),
)
const DecisionDuelMode = lazy(() =>
  import('./features/modes/DecisionDuelMode.jsx').then((m) => ({ default: m.DecisionDuelMode })),
)
const DecisionMatrixMode = lazy(() =>
  import('./features/modes/DecisionMatrixMode.jsx').then((m) => ({ default: m.DecisionMatrixMode })),
)
const GroupPickerMode = lazy(() =>
  import('./features/modes/GroupPickerMode.jsx').then((m) => ({ default: m.GroupPickerMode })),
)
const QuickPlaygroundMode = lazy(() =>
  import('./features/modes/QuickPlaygroundMode.jsx').then((m) => ({ default: m.QuickPlaygroundMode })),
)
const ShareStudioModal = lazy(() =>
  import('./features/share/ShareStudioModal.jsx').then((m) => ({ default: m.ShareStudioModal })),
)

const NAV_ITEMS = [
  { id: 'studio', label: 'Studio' },
  { id: 'collections', label: 'Collections' },
  { id: 'history', label: 'History' },
  { id: 'settings', label: 'Settings' },
]

const STUDIO_MODES = [
  { id: 'wheel', label: 'Spin Studio', icon: 'wheel' },
  { id: 'decision-duel', label: 'Decision Duel', icon: 'duel' },
  { id: 'decision-matrix', label: 'Decision Matrix', icon: 'matrix' },
  { id: 'group-picker', label: 'Group Picker', icon: 'teams' },
  { id: 'choice-cards', label: 'Choice Cards', icon: 'cards' },
  { id: 'quick-playground', label: 'Quick Playground', icon: 'dice' },
]

function isEditableElement(el) {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  return false
}

export default function App() {
  const initialLoad = useMemo(() => loadStudioState(), [])
  const [studio, setStudio] = useState(initialLoad.state)
  const [storageNotice, setStorageNotice] = useState(initialLoad.warning || '')
  const [activeNav, setActiveNav] = useState('studio')
  const [activeMode, setActiveMode] = useState('wheel')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [mobileEditorOpen, setMobileEditorOpen] = useState(true)
  const [matrixSeedCriteria, setMatrixSeedCriteria] = useState(null)

  // Undo / Redo stacks (bounded 30 steps)
  const [undoStack, setUndoStack] = useState([])
  const [redoStack, setRedoStack] = useState([])
  const [eliminatedUndo, setEliminatedUndo] = useState(null)
  const [deletedHistoryUndo, setDeletedHistoryUndo] = useState(null)

  // No-repeat session pool & batch picks
  const [noRepeatUsedIds, setNoRepeatUsedIds] = useState([])
  const [noRepeatUndoStack, setNoRepeatUndoStack] = useState([])
  const [batchCount, setBatchCount] = useState(3)

  // Spin state machine: 'idle' | 'spinning' | 'revealing' | 'settled'
  const [spinState, setSpinState] = useState('idle')
  const [rotation, setRotation] = useState(0)
  const [animateTransition, setAnimateTransition] = useState(false)
  const [frozenWedges, setFrozenWedges] = useState(null)
  const [winningIndex, setWinningIndex] = useState(null)
  const [settledResult, setSettledResult] = useState(null)
  const [confettiKey, setConfettiKey] = useState(0)
  const [pointerTickActive, setPointerTickActive] = useState(false)
  const [resultCopied, setResultCopied] = useState(false)

  // Overlays & Modals
  const [focusMode, setFocusMode] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [sharePayload, setSharePayload] = useState(null)
  const [pendingSharedConfig, setPendingSharedConfig] = useState(null)
  const [sharedLinkError, setSharedLinkError] = useState('')
  const [studioDirty, setStudioDirty] = useState(false)
  const [toastMessage, setToastMessage] = useState('')

  const [systemPrefersReducedMotion, setSystemPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  const [systemPrefersLight, setSystemPrefersLight] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: light)').matches
      : false,
  )

  const rotorRef = useRef(null)
  const spinSessionRef = useRef(null)
  const spinLockRef = useRef(false)
  const timersRef = useRef({ settle: null, reveal: null, raf: null, saveDebounce: null, tickVisual: null })
  const focusContainerRef = useRef(null)
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  )

  const persistDuelSession = useCallback((duelSession) => {
    setStudio((prev) => prev.duelSession === duelSession ? prev : { ...prev, duelSession })
  }, [])

  const showToast = useCallback((msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage((cur) => (cur === msg ? '' : cur)), 2800)
  }, [])

  // Listen to OS preferences & visibility
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const mqLight = window.matchMedia('(prefers-color-scheme: light)')
    const onMotion = (e) => setSystemPrefersReducedMotion(e.matches)
    const onLight = (e) => setSystemPrefersLight(e.matches)
    mqMotion.addEventListener('change', onMotion)
    mqLight.addEventListener('change', onLight)
    return () => {
      mqMotion.removeEventListener('change', onMotion)
      mqLight.removeEventListener('change', onLight)
    }
  }, [])

  useEffect(() => {
    const onVis = () => setIsPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Check URL #cfg=... shared configuration on load
  useEffect(() => {
    if (typeof window === 'undefined') return
    const decoded = decodeShareFragment(window.location.hash)
    if (decoded.found) {
      if (decoded.ok) setPendingSharedConfig(decoded.config)
      else if (decoded.error) setSharedLinkError(decoded.error)
    }
  }, [])

  // Debounced auto-save so valid edits never overwhelm storage
  useEffect(() => {
    clearTimeout(timersRef.current.saveDebounce)
    const save = () => {
      const res = saveStudioState(studio)
      if (!res.ok && res.error && initialLoad.storageAvailable) {
        setStorageNotice(res.error)
      }
    }
    timersRef.current.saveDebounce = setTimeout(save, 120)
    window.addEventListener("pagehide", save)
    return () => {
      window.removeEventListener("pagehide", save)
      clearTimeout(timersRef.current.saveDebounce)
    }
  }, [studio, initialLoad.storageAvailable])

  // Resolve effective theme tokens (preserving Kinetic Orbit default + optional themes + system sync)
  const effectiveThemeId = useMemo(() => {
    if (studio.settings.systemThemeSync) {
      return systemPrefersLight
        ? studio.settings.syncLightThemeId || 'paper'
        : studio.settings.syncDarkThemeId || 'kinetic-orbit'
    }
    return studio.settings.themeId
  }, [studio.settings, systemPrefersLight])

  const effectiveTheme = useMemo(() => {
    if (effectiveThemeId === 'custom') {
      return {
        id: 'custom',
        kind: 'dark',
        tokens: {
          ...studio.settings.customPalette,
          primaryInk: getContrastInk(studio.settings.customPalette.primary),
        },
      }
    }
    const savedCustom = (studio.settings.customThemes || []).find((t) => t.id === effectiveThemeId)
    if (savedCustom) {
      return {
        ...savedCustom,
        tokens: {
          ...savedCustom.tokens,
          primaryInk: getContrastInk(savedCustom.tokens.primary),
        },
      }
    }
    return THEMES[effectiveThemeId] || THEMES['kinetic-orbit']
  }, [effectiveThemeId, studio.settings.customPalette, studio.settings.customThemes])

  const effectiveThemeTokens = effectiveTheme.tokens

  const reducedMotion = useMemo(() => {
    if (studio.settings.reducedMotionOverride === 'reduce') return true
    if (studio.settings.reducedMotionOverride === 'full') return false
    return systemPrefersReducedMotion
  }, [studio.settings.reducedMotionOverride, systemPrefersReducedMotion])

  useEffect(() => {
    const root = document.documentElement
    const t = effectiveThemeTokens
    root.style.setProperty('--bg-base', t.background)
    root.style.setProperty('--bg-surface', t.surface)
    root.style.setProperty('--bg-raised', t.raised)
    root.style.setProperty('--border-default', t.border)
    root.style.setProperty('--accent-primary', t.primary)
    root.style.setProperty('--accent-primary-ink', t.primaryInk || getContrastInk(t.primary))
    root.style.setProperty('--accent-secondary', t.secondary)
    root.style.setProperty('--accent-champagne', t.champagne)
    root.style.setProperty('--text-primary', t.text)
    root.style.setProperty('--text-muted', t.muted)

    const scaleObj = FONT_SCALES.find((f) => f.id === studio.settings.fontScale) || FONT_SCALES[1]
    root.style.setProperty('--font-scale', String(scaleObj.value))

    const familyObj = FONT_FAMILIES.find((f) => f.id === studio.settings.fontFamily) || FONT_FAMILIES[0]
    root.style.setProperty('--font-display', familyObj.display)
    root.style.setProperty('--font-sans', familyObj.sans)

    root.setAttribute('data-theme', effectiveTheme.id)
    root.setAttribute('data-theme-kind', effectiveTheme.kind || 'dark')
    root.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false')
  }, [effectiveTheme, effectiveThemeTokens, studio.settings.fontScale, studio.settings.fontFamily, reducedMotion])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      clearTimeout(timers.settle)
      clearTimeout(timers.reveal)
      clearTimeout(timers.saveDebounce)
      clearTimeout(timers.tickVisual)
      if (timers.raf) cancelAnimationFrame(timers.raf)
    }
  }, [])

  const activePalette = useMemo(
    () => PALETTES.find((p) => p.id === studio.settings.paletteId) || PALETTES[0],
    [studio.settings.paletteId],
  )

  const enabledOptions = useMemo(() => studio.options.filter((o) => o.enabled), [studio.options])

  // Eligible options for Spin Studio (excludes disabled, 0-weight in weighted mode, and no-repeat picked IDs)
  const spinEligibleOptions = useMemo(() => {
    const baseEligible = getEligibleOptions(studio.options, studio.weightedMode)
    if (!studio.noRepeatMode) return baseEligible
    const usedSet = new Set(noRepeatUsedIds)
    return baseEligible.filter((o) => !usedSet.has(o.id))
  }, [studio.options, studio.weightedMode, studio.noRepeatMode, noRepeatUsedIds])

  const allZeroWeights = useMemo(
    () =>
      studio.weightedMode &&
      enabledOptions.length >= 2 &&
      enabledOptions.every((o) => Number(o.weight) === 0),
    [studio.weightedMode, enabledOptions],
  )

  const liveWedges = useMemo(
    () => computeWedges(spinEligibleOptions, studio.weightedMode, activePalette.colors),
    [spinEligibleOptions, studio.weightedMode, activePalette.colors],
  )

  const displayedWedges = frozenWedges && (spinState === "spinning" || (settledResult && !settledResult.isBatch)) ? frozenWedges : liveWedges
  const isLocked = spinState === 'spinning' || spinState === 'revealing'
  const speedConfig = SPIN_SPEEDS[studio.settings.spinSpeed] || SPIN_SPEEDS.standard
  const effectiveDurationMs = reducedMotion
    ? 0
    : studio.settings.useCustomDuration
    ? studio.settings.customSpinDurationMs
    : speedConfig.durationMs

  const recordHistoryEntry = useCallback((entry) => {
    setStudio((prev) => {
      if (!prev.settings.historyEnabled) return prev
      const previous = entry.mode === 'decision-duel'
        ? prev.history.find((record) => record.mode === entry.mode && record.sessionId === entry.sessionId)
        : null
      const ts = Date.now()
      const nextEntry = {
        id: previous?.id || createId('hist'),
        schemaVersion: 2,
        timestamp: ts,
        isoTime: new Date(ts).toISOString(),
        title: prev.activeTitle || 'Decision Studio',
        sessionId: prev.activeCollectionId || prev.activeTitle || 'studio',
        notes: previous?.notes || '',
        favorite: previous?.favorite || false,
        weightedMode: prev.weightedMode,
        ...entry,
      }
      return {
        ...prev,
        history: [nextEntry, ...prev.history.filter((record) => record.id !== nextEntry.id)].slice(0, MAX_HISTORY_ITEMS),
      }
    })
  }, [])

  const pushUndoSnapshot = useCallback((opts) => {
    setUndoStack((prev) => [opts.map((o) => ({ ...o })), ...prev].slice(0, 30))
    setRedoStack([])
  }, [])

  const mutateOptions = useCallback(
    (updater, { clearResult = true } = {}) => {
      if (isLocked) return
      setStudioDirty(true)
      setStudio((prev) => {
        pushUndoSnapshot(prev.options)
        return { ...prev, options: updater(prev.options) }
      })
      if (clearResult) {
        setWinningIndex(null)
        setSettledResult(null)
        if (spinState === 'settled') setSpinState('idle')
      }
    },
    [isLocked, pushUndoSnapshot, spinState],
  )

  const handleUndo = useCallback(() => {
    if (isLocked || undoStack.length === 0) return
    const [latest, ...rest] = undoStack
    setUndoStack(rest)
    setRedoStack((r) => [studio.options.map((o) => ({ ...o })), ...r].slice(0, 30))
    setStudio((prev) => ({ ...prev, options: latest }))
    setWinningIndex(null)
    setSettledResult(null)
    setSpinState('idle')
  }, [isLocked, undoStack, studio.options])

  const handleRedo = useCallback(() => {
    if (isLocked || redoStack.length === 0) return
    const [nextOpts, ...rest] = redoStack
    setRedoStack(rest)
    setUndoStack((u) => [studio.options.map((o) => ({ ...o })), ...u].slice(0, 30))
    setStudio((prev) => ({ ...prev, options: nextOpts }))
    setWinningIndex(null)
    setSettledResult(null)
    setSpinState('idle')
  }, [isLocked, redoStack, studio.options])

  const handleAddOption = useCallback(
    (rawText) => {
      if (isLocked) return { ok: false, error: 'Wait for the current spin to finish.' }
      const text = sanitizeText(rawText, MAX_LABEL_LENGTH)
      if (!text) return { ok: false, error: 'Please enter a non-empty option.' }
      if (studio.options.length >= MAX_OPTIONS) {
        return { ok: false, error: `Maximum of ${MAX_OPTIONS} options reached.` }
      }
      mutateOptions((opts) => [
        ...opts,
        { id: createId('opt'), text, description: '', category: '', emoji: '', color: null, enabled: true, weight: 1 },
      ])
      return { ok: true }
    },
    [isLocked, studio.options.length, mutateOptions],
  )

  const handleBulkAddStructured = useCallback(
    (items) => {
      if (!Array.isArray(items) || items.length === 0) return
      mutateOptions((opts) => {
        const cap = Math.max(0, MAX_OPTIONS - opts.length)
        const next = items.slice(0, cap).map((item) => ({
          id: createId('opt'),
          text: sanitizeText(item.text, MAX_LABEL_LENGTH),
          description: '',
          category: sanitizeText(item.category || '', 24),
          emoji: sanitizeText(item.emoji || '', 8),
          color: null,
          enabled: item.enabled !== false,
          weight: Number.isFinite(Number(item.weight)) && Number(item.weight) >= 0 ? Number(item.weight) : 1,
        }))
        return [...opts, ...next.filter((x) => x.text)]
      })
    },
    [mutateOptions],
  )

  const handleReplaceAllOptions = useCallback(
    (items) => {
      if (!Array.isArray(items) || items.length === 0) return
      const sanitized = sanitizeOptionList(items, { dedupe: false, maxOptions: MAX_OPTIONS })
      if (sanitized.length === 0) return
      mutateOptions(() => sanitized)
      setNoRepeatUsedIds([])
    },
    [mutateOptions],
  )

  const handleUpdateOption = useCallback(
    (id, patch) => {
      mutateOptions(
        (opts) =>
          opts.map((o) => {
            if (o.id !== id) return o
            const nextText = patch.text !== undefined ? patch.text.slice(0, MAX_LABEL_LENGTH) : o.text
            return { ...o, ...patch, text: nextText }
          }),
        { clearResult: true },
      )
    },
    [mutateOptions],
  )

  const handleDuplicateOption = useCallback(
    (id) => {
      mutateOptions((opts) => {
        if (opts.length >= MAX_OPTIONS) return opts
        const idx = opts.findIndex((o) => o.id === id)
        if (idx === -1) return opts
        const copy = { ...opts[idx], id: createId('opt') }
        const next = [...opts]
        next.splice(idx + 1, 0, copy)
        return next
      })
    },
    [mutateOptions],
  )

  const handleRemoveOption = useCallback(
    (id) => {
      mutateOptions((opts) => opts.filter((o) => o.id !== id))
      setNoRepeatUsedIds((prev) => prev.filter((x) => x !== id))
    },
    [mutateOptions],
  )

  const handleMoveOption = useCallback(
    (idx, delta) => {
      mutateOptions((opts) => {
        const target = idx + delta
        if (target < 0 || target >= opts.length) return opts
        const copy = [...opts]
        const [moved] = copy.splice(idx, 1)
        copy.splice(target, 0, moved)
        return copy
      })
    },
    [mutateOptions],
  )

  const handleReorderByIndex = useCallback(
    (fromIdx, toIdx) => {
      mutateOptions((opts) => {
        if (fromIdx < 0 || toIdx < 0 || fromIdx >= opts.length || toIdx >= opts.length) return opts
        const copy = [...opts]
        const [moved] = copy.splice(fromIdx, 1)
        copy.splice(toIdx, 0, moved)
        return copy
      })
    },
    [mutateOptions],
  )

  const handleEqualizeWeights = useCallback(() => {
    mutateOptions((opts) => opts.map((o) => ({ ...o, weight: 1 })))
  }, [mutateOptions])

  const handleAutoColors = useCallback(() => {
    mutateOptions((opts) => opts.map((o) => ({ ...o, color: null })))
  }, [mutateOptions])

  const handleRandomizeOrder = useCallback(() => {
    mutateOptions((opts) => shuffleArray(opts))
  }, [mutateOptions])

  const handleClearAll = useCallback(() => {
    mutateOptions(() => [])
    setNoRepeatUsedIds([])
  }, [mutateOptions])

  const finalizeSpin = useCallback(() => {
    const session = spinSessionRef.current
    if (!session || session.completed) return
    session.completed = true

    clearTimeout(timersRef.current.settle)
    if (timersRef.current.raf) {
      cancelAnimationFrame(timersRef.current.raf)
      timersRef.current.raf = null
    }
    setPointerTickActive(false)

    const { wedges, winningIdx, finalRotation, eliminationActive, noRepeatActive, snapshotTexts, optionOdds } = session
    const winningWedge = wedges[winningIdx]

    setSpinState('revealing')
    setWinningIndex(winningIdx)
    playRevealChime(studio.settings.soundEnabled, studio.settings.soundVolume)
    triggerHaptic(studio.settings.hapticsEnabled, [18, 30, 14])

    if (studio.settings.confettiEnabled && !reducedMotion) {
      setConfettiKey((k) => k + 1)
    }

    const resultObj = {
      option: winningWedge.option,
      probability: winningWedge.probability,
      timestamp: Date.now(),
      remainingCount: snapshotTexts.length,
      isBatch: false,
    }
    setSettledResult(resultObj)

    recordHistoryEntry({
      mode: 'wheel',
      resultId: winningWedge.option.id,
      resultText: winningWedge.option.emoji
        ? `${winningWedge.option.emoji} ${winningWedge.option.text}`
        : winningWedge.option.text,
      probability: winningWedge.probability,
      snapshot: snapshotTexts,
      optionOdds,
      drawOptions: wedges.map((w) => w.option),
      isBatch: false,
    })

    const normalized = normalizeAngle(finalRotation)
    requestAnimationFrame(() => {
      setAnimateTransition(false)
      setRotation(normalized)
    })

    clearTimeout(timersRef.current.reveal)
    timersRef.current.reveal = setTimeout(() => {
      spinLockRef.current = false
      setSpinState('settled')


      if (noRepeatActive) {
        setNoRepeatUsedIds((prev) =>
          prev.includes(winningWedge.option.id) ? prev : [...prev, winningWedge.option.id],
        )
        setNoRepeatUndoStack((prev) => [winningWedge.option.id, ...prev].slice(0, 30))
      } else if (eliminationActive) {
        setStudio((prev) => {
          const targetIdx = prev.options.findIndex((o) => o.id === winningWedge.option.id)
          if (targetIdx === -1) return prev
          const removed = prev.options[targetIdx]
          setEliminatedUndo({ option: { ...removed }, index: targetIdx })
          return {
            ...prev,
            options: prev.options.filter((o) => o.id !== winningWedge.option.id),
          }
        })
      }
    }, reducedMotion ? 20 : 240)
  }, [
    reducedMotion,
    recordHistoryEntry,
    studio.settings.confettiEnabled,
    studio.settings.hapticsEnabled,
    studio.settings.soundEnabled,
    studio.settings.soundVolume,
  ])

  const triggerSpin = useCallback(() => {
    if (spinLockRef.current || isLocked || spinEligibleOptions.length < MIN_SPIN_OPTIONS) return
    spinLockRef.current = true

    const snapshotWedges = computeWedges(spinEligibleOptions, studio.weightedMode, activePalette.colors)
    if (snapshotWedges.length < MIN_SPIN_OPTIONS) {
      spinLockRef.current = false
      return
    }

    const selection = selectWeightedIndex(spinEligibleOptions, studio.weightedMode)
    const interiorRatio = 0.22 + randomFloat() * 0.56
    const extraTurns = effectiveDurationMs === 0 ? 0 : speedConfig.extraTurns
    const finalRotation = computeSpinTarget({
      currentRotation: rotation,
      wedges: snapshotWedges,
      winningIndex: selection.index,
      extraTurns,
      interiorRatio,
    })

    setEliminatedUndo(null)
    setSettledResult(null)
    setWinningIndex(null)
    setFrozenWedges(snapshotWedges)

    spinSessionRef.current = {
      completed: false,
      wedges: snapshotWedges,
      winningIdx: selection.index,
      finalRotation,
      eliminationActive: studio.eliminationMode && !studio.noRepeatMode,
      noRepeatActive: studio.noRepeatMode,
      snapshotTexts: spinEligibleOptions.map((o) => o.text),
      optionOdds: snapshotWedges.map((w) => ({
        id: w.option.id,
        text: w.option.text,
        probability: w.probability,
      })),
    }

    if (effectiveDurationMs === 0) {
      setAnimateTransition(false)
      setRotation(normalizeAngle(finalRotation))
      finalizeSpin()
      return
    }

    setSpinState('spinning')
    setAnimateTransition(true)
    setRotation(finalRotation)

    // Synchronized pointer boundary crossing ticks (drives visual kick + optional bounded Web Audio)
    let lastWedgeIdx = -1
    const trackTicks = () => {
      const session = spinSessionRef.current
      if (!session || session.completed || document.hidden) return
      const el = rotorRef.current
      if (el) {
        const matrix = getComputedStyle(el).transform
        if (matrix && matrix !== 'none') {
          const match = matrix.match(/matrix\(([^)]+)\)/)
          if (match) {
            const [a, b] = match[1].split(',').map(Number)
            const deg = normalizeAngle((Math.atan2(b, a) * 180) / Math.PI)
            const currentWedge = resolveWedgeAtRotation(session.wedges, deg)
            if (currentWedge && currentWedge.index !== lastWedgeIdx) {
              if (lastWedgeIdx !== -1) {
                playPrecisionTick(studio.settings.soundEnabled, studio.settings.soundVolume)
                if (!reducedMotion) {
                  setPointerTickActive(true)
                  clearTimeout(timersRef.current.tickVisual)
                  timersRef.current.tickVisual = setTimeout(() => setPointerTickActive(false), 65)
                }
              }
              lastWedgeIdx = currentWedge.index
            }
          }
        }
      }
      timersRef.current.raf = requestAnimationFrame(trackTicks)
    }
    timersRef.current.raf = requestAnimationFrame(trackTicks)

    clearTimeout(timersRef.current.settle)
    timersRef.current.settle = setTimeout(() => {
      finalizeSpin()
    }, effectiveDurationMs + 140)
  }, [
    isLocked,
    spinEligibleOptions,
    studio.weightedMode,
    studio.eliminationMode,
    studio.noRepeatMode,
    studio.settings.soundEnabled,
    studio.settings.soundVolume,
    activePalette.colors,
    effectiveDurationMs,
    speedConfig.extraTurns,
    rotation,
    reducedMotion,
    finalizeSpin,
  ])

  const handleRotorTransitionEnd = useCallback(
    (e) => {
      if (e.propertyName === 'transform' && spinState === 'spinning') {
        finalizeSpin()
      }
    },
    [spinState, finalizeSpin],
  )

  const handleRunBatchPick = useCallback(() => {
    if (isLocked || spinEligibleOptions.length === 0) return
    const safeCount = Math.min(spinEligibleOptions.length, Math.max(1, Math.floor(batchCount)))
    const picks = selectBatchWithoutReplacement(spinEligibleOptions, studio.weightedMode, safeCount)
    const pickedIds = picks.map((p) => p.option.id)

    if (studio.noRepeatMode) {
      setNoRepeatUsedIds((prev) => [...prev, ...pickedIds])
      setNoRepeatUndoStack((prev) => [...pickedIds.reverse(), ...prev].slice(0, 30))
    }

    setSettledResult({
      option: picks[0].option,
      probability: picks[0].conditionalProbability,
      timestamp: Date.now(),
      remainingCount: spinEligibleOptions.length,
      isBatch: true,
      batchPicks: picks,
    })

    recordHistoryEntry({
      mode: 'wheel',
      resultId: picks[0].option.id,
      resultText: `Batch (${picks.length}): ${picks.map((p) => p.option.text).join(', ')}`,
      probability: null,
      snapshot: spinEligibleOptions.map((o) => o.text),
      isBatch: true,
      drawOptions: spinEligibleOptions,
      batchResults: picks.map((p) => ({
        id: p.option.id,
        text: p.option.text,
        conditionalProbability: p.conditionalProbability,
      })),
    })
  }, [isLocked, spinEligibleOptions, batchCount, studio.weightedMode, studio.noRepeatMode, recordHistoryEntry])

  const handleUndoEliminationOrNoRepeat = useCallback(() => {
    if (isLocked) return
    if (studio.noRepeatMode && noRepeatUndoStack.length > 0) {
      const [idToRestore, ...rest] = noRepeatUndoStack
      setNoRepeatUndoStack(rest)
      setNoRepeatUsedIds((prev) => prev.filter((id) => id !== idToRestore))
      return
    }
    if (eliminatedUndo) {
      setStudio((prev) => {
        if (prev.options.some((o) => o.id === eliminatedUndo.option.id)) return prev
        const next = [...prev.options]
        next.splice(Math.min(eliminatedUndo.index, next.length), 0, eliminatedUndo.option)
        return { ...prev, options: next }
      })
      setEliminatedUndo(null)
    }
  }, [isLocked, studio.noRepeatMode, noRepeatUndoStack, eliminatedUndo])

  const handleRemoveWinnerManual = useCallback(() => {
    if (isLocked || !settledResult) return
    mutateOptions((opts) => opts.filter((o) => o.id !== settledResult.option.id))
  }, [isLocked, settledResult, mutateOptions])

  const toggleFocusMode = useCallback(() => {
    setFocusMode((prev) => {
      const next = !prev
      if (next && focusContainerRef.current?.requestFullscreen) {
        focusContainerRef.current.requestFullscreen().catch(() => undefined)
      } else if (!next && document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined)
      }
      return next
    })
  }, [])

  // Global keyboard shortcuts (Ctrl/Cmd+K palette, Space-to-spin outside interactive/editable fields, F focus, Ctrl/Cmd+Z undo)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.repeat || (!commandPaletteOpen && document.querySelector('[aria-modal="true"]'))) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandPaletteOpen((v) => !v)
        return
      }

      if (e.key === 'Escape') {
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false)
          return
        }
        if (focusMode) {
          setFocusMode(false)
          if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
          return
        }
        if (mobileMenuOpen) setMobileMenuOpen(false)
        return
      }

      if (commandPaletteOpen || shortcutsOpen || shareOpen || isEditableElement(document.activeElement)) return

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (activeNav === 'studio' && !isLocked) {
          e.preventDefault()
          if (e.shiftKey) handleRedo()
          else handleUndo()
        }
        return
      }

      const activeTag = document.activeElement?.tagName
      const isFocusedButtonOrLink = activeTag === 'BUTTON' || activeTag === 'A'
      if (e.code === 'Space' && !isFocusedButtonOrLink && activeNav === 'studio' && activeMode === 'wheel') {
        e.preventDefault()
        triggerSpin()
      } else if ((e.key === 'f' || e.key === 'F') && activeNav === 'studio' && activeMode === 'wheel') {
        e.preventDefault()
        toggleFocusMode()
      } else if (e.key === '?') {
        e.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeNav,
    activeMode,
    focusMode,
    mobileMenuOpen,
    shortcutsOpen,
    shareOpen,
    commandPaletteOpen,
    isLocked,
    toggleFocusMode,
    triggerSpin,
    handleUndo,
    handleRedo,
  ])

  const handleSaveCurrentAsCollection = useCallback(() => {
    if (studio.options.length === 0) return
    const now = Date.now()
    const newCol = {
      id: createId('col'),
      title: sanitizeText(studio.activeTitle || 'Saved Wheel', MAX_TITLE_LENGTH) || 'Saved Wheel',
      category: 'custom',
      mode: activeMode,
      tags: ['saved'],
      favorite: false,
      isBuiltin: false,
      weightedMode: studio.weightedMode,
      options: studio.options.map((o) => ({ ...o })),
      createdAt: now,
      updatedAt: now,
    }
    setStudio((prev) => ({
      ...prev,
      activeCollectionId: newCol.id,
      collections: [newCol, ...prev.collections],
    }))
    showToast(`Saved "${newCol.title}" to Collections`)
  }, [studio.activeTitle, studio.options, studio.weightedMode, activeMode, showToast])

  const handleLoadCollection = useCallback(
    (col, targetMode = 'wheel') => {
      if (isLocked) return
      pushUndoSnapshot(studio.options)
      setStudio((prev) => ({
        ...prev,
        activeTitle: col.title,
        activeCollectionId: col.id,
        duelSession: null,
        weightedMode: Boolean(col.weightedMode),
        options: col.options.map((o) => ({ ...o, id: createId('opt') })),
      }))
      setMatrixSeedCriteria(col.matrixCriteria || null)
      setEliminatedUndo(null)
      setNoRepeatUndoStack([])
      setNoRepeatUsedIds([])
      setWinningIndex(null)
      setSettledResult(null)
      setSpinState('idle')
      setStudioDirty(false)
      setActiveNav('studio')
      setActiveMode(targetMode)
    },
    [isLocked, pushUndoSnapshot, studio.options],
  )

  const handleRestoreSessionFromRecord = useCallback(
    (rec) => {
      if (isLocked || !rec?.snapshot?.length) return
      const options = rec.drawOptions?.length ? rec.drawOptions : rec.snapshot.map((text) => ({
        text, weight: 1, enabled: true,
      }))
      handleLoadCollection({ id: null, title: rec.title, options, weightedMode: Boolean(rec.drawOptions?.length && rec.weightedMode) })
      showToast(`Restored session "${rec.title}"`)
    },
    [isLocked, handleLoadCollection, showToast],
  )

  const commandList = useMemo(() => {
    const items = [
      ...NAV_ITEMS.map((n) => ({
        id: `nav_${n.id}`,
        group: 'Navigate',
        label: `Open ${n.label}`,
        keywords: n.id,
        action: () => setActiveNav(n.id),
      })),
      ...STUDIO_MODES.map((m) => ({
        id: `mode_${m.id}`,
        group: 'Studio Mode',
        label: `Switch to ${m.label}`,
        keywords: m.id,
        action: () => {
          setActiveNav('studio')
          setActiveMode(m.id)
        },
      })),
      {
        id: 'act_focus',
        group: 'Action',
        label: focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode',
        shortcut: 'F',
        action: () => {
          setActiveNav('studio')
          setActiveMode('wheel')
          toggleFocusMode()
        },
      },
      {
        id: 'act_present',
        group: 'Action',
        label: 'Open Presentation & Share Studio',
        action: () => {
          setSharePayload(
            settledResult
              ? {
                  winnerText: settledResult.option.text,
                  probabilityText: `${(settledResult.probability * 100).toFixed(1)}% probability`,
                  modeLabel: 'Orbit Wheel',
                  timestamp: settledResult.timestamp,
                }
              : null,
          )
          setShareOpen(true)
        },
      },
      {
        id: 'act_copy_res',
        group: 'Action',
        label: 'Copy Latest Spin Result',
        action: () => {
          if (settledResult) {
            copyTextSafely(settledResult.option.text)
            showToast(`Copied "${settledResult.option.text}"`)
          } else {
            showToast('No settled spin result yet.')
          }
        },
      },
      ...Object.values(THEMES)
        .filter((t) => t.id !== 'custom')
        .map((t) => ({
          id: `theme_${t.id}`,
          group: 'Theme',
          label: `Theme: ${t.name}`,
          keywords: t.description,
          action: () =>
            setStudio((prev) => ({
              ...prev,
              settings: { ...prev.settings, themeId: t.id, systemThemeSync: false },
            })),
        })),
    ]
    return items
  }, [focusMode, settledResult, toggleFocusMode, showToast])

  const statusLabel =
    spinState === 'spinning'
      ? 'IN MOTION'
      : spinState === 'revealing'
      ? 'LOCKING RESULT'
      : allZeroWeights
      ? 'ALL WEIGHTS ZERO'
      : spinEligibleOptions.length < MIN_SPIN_OPTIONS
      ? 'NEEDS 2+ ELIGIBLE'
      : studio.noRepeatMode
      ? `NO-REPEAT (${spinEligibleOptions.length} LEFT)`
      : studio.eliminationMode
      ? 'ELIMINATION READY'
      : studio.weightedMode
      ? 'WEIGHTED READY'
      : 'CALIBRATED · READY'

  return (
    <div
      ref={focusContainerRef}
      className={`whirlix-app${focusMode ? ' is-focus-mode' : ''}${isPageVisible ? '' : ' is-bg-paused'}`}
    >
      {/* Ambient studio kinetic orbit backdrop */}
      {studio.settings.showGridTexture !== false && (
        <div className="ambient-backdrop" aria-hidden="true">
          <div className="ambient-grid" />
          <div className="ambient-glow" />
          <div className="ambient-orbit-rings" />
        </div>
      )}
      {!focusMode && (
        <header className="app-header">
          <div className="header-inner">
            <a
              href="#studio"
              className="brand-lockup"
              onClick={(e) => {
                e.preventDefault()
                setActiveNav('studio')
              }}
            >
              <WhirlixMark size={30} />
              <div className="brand-wording">
                <span className="brand-name">whirlix.</span>
                <span className="brand-sub">DECISION STUDIO</span>
              </div>
            </a>

            <nav className="desktop-nav" aria-label="Primary navigation">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-link${activeNav === item.id ? ' is-active' : ''}`}
                  aria-current={activeNav === item.id ? 'page' : undefined}
                  onClick={() => setActiveNav(item.id)}
                >
                  {item.label}
                  {item.id === 'history' && studio.history.length > 0 && (
                    <span className="nav-count">{studio.history.length}</span>
                  )}
                </button>
              ))}
            </nav>

            <div className="header-tools">
              <button
                type="button"
                className="btn-icon"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Open Command Palette (Ctrl+K)"
                title="Command Palette (Ctrl/Cmd + K)"
              >
                <IconSvg name="command" size={16} />
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
              >
                <IconSvg name="keyboard" size={16} />
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={() => {
                  setSharePayload(
                    settledResult
                      ? {
                          winnerText: settledResult.option.text,
                          probabilityText: `${(settledResult.probability * 100).toFixed(1)}% probability`,
                          modeLabel: 'Orbit Wheel',
                          timestamp: settledResult.timestamp,
                        }
                      : null,
                  )
                  setShareOpen(true)
                }}
                aria-label="Open Presentation & Share Studio"
                title="Present or share configuration"
              >
                <IconSvg name="share" size={16} />
              </button>
              <button
                type="button"
                className="btn-icon mobile-menu-btn"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-expanded={mobileMenuOpen}
                aria-label="Toggle navigation menu"
              >
                <IconSvg name={mobileMenuOpen ? 'close' : 'menu'} size={18} />
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav className="mobile-nav-drawer" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mobile-nav-link${activeNav === item.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setActiveNav(item.id)
                    setMobileMenuOpen(false)
                  }}
                >
                  <span>{item.label}</span>
                  {item.id === 'history' && <span className="status-chip">{studio.history.length}</span>}
                </button>
              ))}
            </nav>
          )}
        </header>
      )}

      {/* Alerts & Toast */}
      {(pendingSharedConfig || sharedLinkError || storageNotice || toastMessage) && !focusMode && (
        <div className="top-banners-wrap">
          {toastMessage && (
            <div className="alert-banner is-success" role="status" aria-live="polite">
              <span>{toastMessage}</span>
            </div>
          )}

          {pendingSharedConfig && (
            <div className="alert-banner is-info" role="region" aria-label="Shared configuration preview">
              <div>
                <strong>Shared wheel detected:</strong> “{pendingSharedConfig.title}” (
                {pendingSharedConfig.options.length} choices)
              </div>
              <div className="banner-actions">
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={isLocked}
                  onClick={() => {
                    handleLoadCollection({
                      id: null,
                      title: pendingSharedConfig.title,
                      weightedMode: pendingSharedConfig.weightedMode,
                      options: pendingSharedConfig.options,
                    })
                    setPendingSharedConfig(null)
                    window.history.replaceState(null, '', window.location.pathname)
                  }}
                >
                  Load wheel
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setPendingSharedConfig(null)
                    window.history.replaceState(null, '', window.location.pathname)
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {sharedLinkError && (
            <div className="alert-banner is-error" role="alert">
              <span>{sharedLinkError}</span>
              <button
                type="button"
                className="btn-text-sm"
                onClick={() => {
                  setSharedLinkError('')
                  window.history.replaceState(null, '', window.location.pathname)
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {storageNotice && (
            <div className="alert-banner is-warn" role="status">
              <span>{storageNotice}</span>
              <button type="button" className="btn-text-sm" onClick={() => setStorageNotice('')}>
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Content */}
      <main className="app-main">
        <Suspense fallback={<div className="empty-state-box">Loading workspace…</div>}>
          {activeNav === 'studio' && (
            <div className={`studio-shell${focusMode ? ' is-focus' : ''}`}>
              {!focusMode && (
                <div className="studio-top-bar">
                  <div className="studio-editorial-head">
                    <span className="eyebrow-lime">01 / KINETIC DECISION STUDIO</span>
                    <h1 className="editorial-heading">Make the call.</h1>
                    <p className="editorial-sub">Less thinking. More living.</p>
                  </div>

                  <div className="studio-status-cluster">
                    <span className="instrument-status" role="status">
                      <span className={`status-led${spinState === 'spinning' ? ' is-pulsing' : ''}`} aria-hidden="true" />
                      {statusLabel}
                    </span>
                    {activeMode === 'wheel' && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={toggleFocusMode}
                        title="Enter distraction-free Focus Mode (F)"
                      >
                        <IconSvg name="expand" size={14} />
                        Focus Mode
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Studio Mode Selector */}
              {!focusMode && (
                <div className="mode-selector" role="tablist" aria-label="Decision workspaces">
                  {STUDIO_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={activeMode === m.id}
                      disabled={isLocked}
                      className={`mode-tab${activeMode === m.id ? ' is-active' : ''}`}
                      onClick={() => setActiveMode(m.id)}
                    >
                      <IconSvg name={m.icon} size={15} />
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {focusMode && (
                <div className="focus-topbar">
                  <div className="focus-title-group">
                    <WhirlixMark size={24} />
                    <span className="focus-title-text">{studio.activeTitle || 'Orbit Wheel'}</span>
                  </div>
                  <button type="button" className="btn-ghost" onClick={toggleFocusMode}>
                    <IconSvg name="close" size={15} />
                    Exit Focus (Esc)
                  </button>
                </div>
              )}

              {/* Primary Workspace: Spin Studio & Choice Cards use wheel+editor split; Duel/Matrix/Group/Playground use dedicated workspace layout */}
              {activeMode === 'wheel' || activeMode === 'choice-cards' ? (
                <div className={`studio-workspace${focusMode ? ' is-focus' : ''}`}>
                  <div className="studio-instrument-col">
                    {activeMode === 'wheel' ? (
                      <section className="wheel-instrument-panel" aria-label="Orbit Wheel">
                        <div className="wheel-stage-wrapper">
                          <ConfettiBurst
                            key={confettiKey}
                            active={confettiKey > 0 && (spinState === 'revealing' || spinState === 'settled')}
                            reducedMotion={reducedMotion}
                          />
                          <OrbitWheel
                            ref={rotorRef}
                            wedges={displayedWedges}
                            rotation={rotation}
                            animateTransition={animateTransition}
                            durationMs={effectiveDurationMs}
                            spinState={spinState}
                            winningIndex={winningIndex}
                            rimStyle={studio.settings.rimStyle}
                            rimThickness={studio.settings.rimThickness}
                            pointerStyle={studio.settings.pointerStyle}
                            hubStyle={studio.settings.hubStyle}
                            pointerTickActive={pointerTickActive}
                            isEmpty={displayedWedges.length === 0}
                            singleOption={displayedWedges.length === 1}
                            allZeroWeights={allZeroWeights}
                            onRotorTransitionEnd={handleRotorTransitionEnd}
                          />
                        </div>

                        <div className="spin-cta-row">
                          <button
                            type="button"
                            className="btn-spin-primary"
                            disabled={isLocked || spinEligibleOptions.length < MIN_SPIN_OPTIONS}
                            onClick={triggerSpin}
                          >
                            {spinState === 'spinning'
                              ? 'ORBITING…'
                              : allZeroWeights
                              ? 'REPAIR WEIGHTS TO SPIN'
                              : spinEligibleOptions.length === 1
                              ? 'ADD 1 MORE CHOICE'
                              : 'INITIATE SPIN'}
                          </button>
                        </div>

                        <div className="result-strip-region" aria-live="polite" role="status">
                          {settledResult ? (
                            <div className="result-spotlight-card">
                              <div className="result-spotlight-main">
                                <span className="eyebrow-lime">
                                  {settledResult.isBatch ? 'BATCH UNIQUE OUTCOMES' : 'SELECTED OUTCOME'}
                                </span>
                                {settledResult.isBatch ? (
                                  <div className="vault-chips-preview" style={{ marginTop: 8 }}>
                                    {settledResult.batchPicks.map((p) => (
                                      <span key={p.step} className="preview-chip">
                                        #{p.step} {p.option.text} ({(p.conditionalProbability * 100).toFixed(1)}% cond.)
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <>
                                    <div className="result-spotlight-value" dir="auto">
                                      {settledResult.option.emoji && (
                                        <span aria-hidden="true">{settledResult.option.emoji} </span>
                                      )}
                                      {settledResult.option.text}
                                    </div>
                                    <span className="result-spotlight-meta">
                                      Probability {(settledResult.probability * 100).toFixed(1)}% · Selected from{' '}
                                      {settledResult.remainingCount} choices
                                      {studio.noRepeatMode
                                        ? ` · ${spinEligibleOptions.length} left in pool`
                                        : studio.eliminationMode &&
                                          (spinEligibleOptions.length === 1
                                            ? ' · Final choice remaining!'
                                            : spinEligibleOptions.length === 0
                                            ? ' · Pool complete'
                                            : ` · ${spinEligibleOptions.length} left`)}
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="result-spotlight-actions">
                                <button
                                  type="button"
                                  className="btn-chip"
                                  disabled={isLocked || spinEligibleOptions.length < MIN_SPIN_OPTIONS}
                                  onClick={triggerSpin}
                                >
                                  Spin again
                                </button>
                                <button
                                  type="button"
                                  className="btn-chip"
                                  onClick={async () => {
                                    const copyVal = settledResult.isBatch
                                      ? settledResult.batchPicks.map((p) => p.option.text).join(', ')
                                      : settledResult.option.text
                                    const res = await copyTextSafely(copyVal)
                                    if (res.ok) {
                                      setResultCopied(true)
                                      setTimeout(() => setResultCopied(false), 1600)
                                    }
                                  }}
                                >
                                  {resultCopied ? 'Copied' : 'Copy'}
                                </button>
                                {!studio.eliminationMode && !studio.noRepeatMode && !settledResult.isBatch && (
                                  <button
                                    type="button"
                                    className="btn-chip"
                                    disabled={isLocked}
                                    onClick={handleRemoveWinnerManual}
                                  >
                                    Remove winner
                                  </button>
                                )}
                                {(eliminatedUndo || (studio.noRepeatMode && noRepeatUndoStack.length > 0)) && (
                                  <button
                                    type="button"
                                    className="btn-chip"
                                    disabled={isLocked}
                                    onClick={handleUndoEliminationOrNoRepeat}
                                  >
                                    Undo pick
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn-chip"
                                  onClick={() => {
                                    setSharePayload({
                                      winnerText: settledResult.isBatch
                                        ? settledResult.batchPicks.map((p) => p.option.text).join(', ')
                                        : settledResult.option.text,
                                      probabilityText: settledResult.isBatch
                                        ? `Batch draw (${settledResult.batchPicks.length} unique)`
                                        : `${(settledResult.probability * 100).toFixed(1)}% probability`,
                                      modeLabel: 'Orbit Wheel',
                                      timestamp: settledResult.timestamp,
                                    })
                                    setShareOpen(true)
                                  }}
                                >
                                  Present / Share
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="result-standby-bar">
                              {allZeroWeights
                                ? 'All enabled choices have weight 0 — repair weights or switch to Equal mode.'
                                : spinEligibleOptions.length === 0
                                ? studio.noRepeatMode && noRepeatUsedIds.length > 0
                                  ? 'No-repeat pool exhausted — click Reset pool to spin again.'
                                  : 'Add or enable at least two choices to run the wheel.'
                                : spinEligibleOptions.length === 1
                                ? `Only "${spinEligibleOptions[0].text}" is eligible — add one more option or reset pool.`
                                : spinState === 'spinning'
                                ? 'Spinning rotor… choices locked until settlement.'
                                : 'Press Space or Initiate Spin to draw an unbiased outcome.'}
                            </div>
                          )}
                        </div>
                      </section>
                    ) : (
                      <ChoiceCardsMode
                        enabledOptions={spinEligibleOptions}
                        weightedMode={studio.weightedMode}
                        reducedMotion={reducedMotion}
                        paletteColors={activePalette.colors}
                        onRecordResult={recordHistoryEntry}
                        onOpenShare={(payload) => {
                          setSharePayload(payload)
                          setShareOpen(true)
                        }}
                      />
                    )}
                  </div>

                  {!focusMode && (
                    <div className="studio-editor-col">
                      <button
                        type="button"
                        className="mobile-editor-toggle"
                        aria-expanded={mobileEditorOpen}
                        onClick={() => setMobileEditorOpen((v) => !v)}
                      >
                        <span>
                          Your Choices ({spinEligibleOptions.length} eligible / {studio.options.length} total)
                        </span>
                        <IconSvg name={mobileEditorOpen ? 'up' : 'down'} size={16} />
                      </button>

                      <div className={`editor-collapse-wrap${mobileEditorOpen ? ' is-open' : ''}`}>
                        <ChoicesEditor
                          title={studio.activeTitle}
                          onTitleChange={(t) => setStudio((prev) => ({ ...prev, activeTitle: t }))}
                          options={studio.options}
                          wedges={liveWedges}
                          weightedMode={studio.weightedMode}
                          onToggleWeighted={() =>
                            setStudio((prev) => ({ ...prev, weightedMode: !prev.weightedMode }))
                          }
                          eliminationMode={studio.eliminationMode}
                          onToggleElimination={() =>
                            setStudio((prev) => ({ ...prev, eliminationMode: !prev.eliminationMode }))
                          }
                          noRepeatMode={studio.noRepeatMode}
                          onToggleNoRepeat={() =>
                            setStudio((prev) => ({ ...prev, noRepeatMode: !prev.noRepeatMode }))
                          }
                          noRepeatUsedIds={noRepeatUsedIds}
                          onResetNoRepeatPool={() => {
                            setNoRepeatUsedIds([])
                            setNoRepeatUndoStack([])
                          }}
                          batchCount={batchCount}
                          onChangeBatchCount={setBatchCount}
                          onRunBatchPick={handleRunBatchPick}
                          allZeroWeights={allZeroWeights}
                          onRepairZeroWeights={handleEqualizeWeights}
                          locked={isLocked}
                          winnerOptionId={settledResult?.option?.id || null}
                          canUndo={undoStack.length > 0}
                          canRedo={redoStack.length > 0}
                          onUndo={handleUndo}
                          onRedo={handleRedo}
                          onAddOption={handleAddOption}
                          onBulkAddStructured={handleBulkAddStructured}
                          onReplaceAllOptions={handleReplaceAllOptions}
                          onUpdateOption={handleUpdateOption}
                          onDuplicateOption={handleDuplicateOption}
                          onRemoveOption={handleRemoveOption}
                          onMoveOption={handleMoveOption}
                          onReorderByIndex={handleReorderByIndex}
                          onEqualizeWeights={handleEqualizeWeights}
                          onAutoColors={handleAutoColors}
                          onRandomizeOrder={handleRandomizeOrder}
                          onClearAll={handleClearAll}
                          onOpenSettings={() => setActiveNav('settings')}
                          onSaveCollection={handleSaveCurrentAsCollection}
                          showProbabilities={studio.settings.showProbabilities}
                          paletteColors={activePalette.colors}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="dedicated-mode-wrap">
                  {activeMode === 'decision-duel' && (
                    <DecisionDuelMode
                      activeTitle={studio.activeTitle}
                      enabledOptions={enabledOptions}
                      savedDuelSession={studio.duelSession}
                      onPersistDuelSession={persistDuelSession}
                      onRecordResult={recordHistoryEntry}
                      onOpenShare={(payload) => {
                        setSharePayload(payload)
                        setShareOpen(true)
                      }}
                      reducedMotion={reducedMotion}
                    />
                  )}
                  {activeMode === 'decision-matrix' && (
                    <DecisionMatrixMode
                      activeTitle={studio.activeTitle}
                      enabledOptions={enabledOptions}
                      initialCriteria={matrixSeedCriteria}
                      onRecordResult={recordHistoryEntry}
                    />
                  )}
                  {activeMode === 'group-picker' && (
                    <GroupPickerMode
                      enabledOptions={enabledOptions}
                      onRecordResult={recordHistoryEntry}
                    />
                  )}
                  {activeMode === 'quick-playground' && (
                    <QuickPlaygroundMode
                      enabledOptions={enabledOptions}
                      weightedMode={studio.weightedMode}
                      coinSides={studio.coinSides}
                      onChangeCoinSides={(coinSides) =>
                        setStudio((prev) => ({ ...prev, coinSides }))
                      }
                      reducedMotion={reducedMotion}
                      onRecordResult={recordHistoryEntry}
                      onOpenShare={(payload) => {
                        setSharePayload(payload)
                        setShareOpen(true)
                      }}
                    />
                  )}
                </div>
              )}

              {/* Below-fold Presets & Probability Lab / Recent History */}
              {!focusMode && (activeMode === 'wheel' || activeMode === 'choice-cards') && (
                <div className="below-fold-stack">
                  <section className="below-fold-section" aria-label="Quick presets">
                    <div className="section-head-row">
                      <div>
                        <span className="eyebrow-mono">QUICK STARTERS</span>
                        <h2 className="section-heading">Load a preset deck</h2>
                      </div>
                      <button type="button" className="btn-text-sm" onClick={() => setActiveNav('collections')}>
                        Explore Templates →
                      </button>
                    </div>
                    <div className="quick-presets-strip">
                      {BUILTIN_PRESETS.slice(0, 7).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className="preset-pill-card"
                          disabled={isLocked}
                          onClick={() => handleLoadCollection(instantiatePresetCollection(preset), preset.mode || 'wheel')}
                        >
                          {preset.icon === 'workout-svg' ? (
                            <span className="preset-mini-icon">
                              <IconSvg name="workout" size={20} />
                            </span>
                          ) : (
                            <img src={preset.icon} alt="" width="28" height="28" className="preset-mini-img" />
                          )}
                          <div className="preset-pill-text">
                            <strong>{preset.title}</strong>
                            <span>{preset.options.length} choices</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>

                  <div className="below-fold-two-col">
                    <ProbabilityLab
                      wedges={liveWedges}
                      enabledOptions={spinEligibleOptions}
                      weightedMode={studio.weightedMode}
                    />

                    <section className="lab-card" aria-label="Recent decisions">
                      <div className="lab-header">
                        <div>
                          <span className="eyebrow-mono">RECENT TIMELINE</span>
                          <h2 className="lab-title">Latest local calls</h2>
                        </div>
                        <button type="button" className="btn-text-sm" onClick={() => setActiveNav('history')}>
                          Journal & Analytics ({studio.history.length}) →
                        </button>
                      </div>
                      {studio.history.length === 0 ? (
                        <div className="empty-state-box">
                          <p className="empty-state-title">No recent calls</p>
                          <p className="empty-state-copy">
                            Your latest wheel spins and workspace decisions will appear here automatically.
                          </p>
                        </div>
                      ) : (
                        <div className="recent-history-list">
                          {studio.history.slice(0, 5).map((item) => (
                            <div key={item.id} className="recent-history-row">
                              <div>
                                <div className="recent-result">{item.resultText}</div>
                                <div className="recent-meta">
                                  {item.mode} · {new Date(item.timestamp).toLocaleTimeString()}
                                </div>
                              </div>
                              {item.probability != null && (
                                <span className="choice-prob-badge">{(item.probability * 100).toFixed(1)}%</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeNav === 'collections' && (
            <CollectionsVault
              collections={studio.collections}
              favoritePresetIds={studio.favoritePresetIds || []}
              onTogglePresetFavorite={(presetId) =>
                setStudio((prev) => {
                  const list = prev.favoritePresetIds || []
                  return {
                    ...prev,
                    favoritePresetIds: list.includes(presetId)
                      ? list.filter((x) => x !== presetId)
                      : [...list, presetId],
                  }
                })
              }
              onToggleCollectionFavorite={(colId) =>
                setStudio((prev) => ({
                  ...prev,
                  collections: prev.collections.map((c) =>
                    c.id === colId ? { ...c, favorite: !c.favorite } : c,
                  ),
                }))
              }
              activeCollectionId={studio.activeCollectionId}
              locked={isLocked}
              onLoadCollection={handleLoadCollection}
              onSaveCurrentAsCollection={handleSaveCurrentAsCollection}
              onDuplicateCollection={(id) => {
                setStudio((prev) => {
                  const target = prev.collections.find((c) => c.id === id)
                  if (!target) return prev
                  const copy = {
                    ...target,
                    id: createId('col'),
                    title: `${target.title} (Copy)`,
                    options: target.options.map((o) => ({ ...o, id: createId('opt') })),
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  }
                  return { ...prev, collections: [copy, ...prev.collections] }
                })
              }}
              onRenameCollection={(id, title) => {
                setStudio((prev) => ({
                  ...prev,
                  collections: prev.collections.map((c) =>
                    c.id === id ? { ...c, title, updatedAt: Date.now() } : c,
                  ),
                }))
              }}
              onDeleteCollection={(id) => {
                setStudio((prev) => ({
                  ...prev,
                  activeCollectionId: prev.activeCollectionId === id ? null : prev.activeCollectionId,
                  collections: prev.collections.filter((c) => c.id !== id),
                }))
              }}
              onImportCollections={(importedList) => {
                setStudio((prev) => ({
                  ...prev,
                  collections: [...importedList, ...prev.collections],
                }))
              }}
            />
          )}

          {activeNav === 'history' && (
            <DecisionTimeline
              history={studio.history}
              historyEnabled={studio.settings.historyEnabled}
              onToggleHistoryEnabled={() =>
                setStudio((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, historyEnabled: !prev.settings.historyEnabled },
                }))
              }
              onUpdateRecord={(id, patch) =>
                setStudio((prev) => ({
                  ...prev,
                  history: prev.history.map((h) => (h.id === id ? { ...h, ...patch } : h)),
                }))
              }
              onDeleteEntry={(id) => {
                setStudio((prev) => {
                  const targetIdx = prev.history.findIndex((h) => h.id === id)
                  if (targetIdx === -1) return prev
                  setDeletedHistoryUndo({ record: prev.history[targetIdx], index: targetIdx })
                  return {
                    ...prev,
                    history: prev.history.filter((h) => h.id !== id),
                  }
                })
              }}
              canUndoDelete={Boolean(deletedHistoryUndo)}
              onRestoreUndoDeleted={() => {
                if (!deletedHistoryUndo) return
                setStudio((prev) => {
                  const next = [...prev.history]
                  next.splice(Math.min(deletedHistoryUndo.index, next.length), 0, deletedHistoryUndo.record)
                  return { ...prev, history: next }
                })
                setDeletedHistoryUndo(null)
              }}
              onImportHistoryRecords={(records) =>
                setStudio((prev) => {
                  const existingIds = new Set(prev.history.map((h) => h.id))
                  const uniqueNew = records.filter((r) => {
                    if (existingIds.has(r.id)) return false
                    existingIds.add(r.id)
                    return true
                  })
                  return {
                    ...prev,
                    history: [...uniqueNew, ...prev.history].slice(0, MAX_HISTORY_ITEMS),
                  }
                })
              }
              onRestoreSessionFromRecord={handleRestoreSessionFromRecord}
              onClearHistoryScope={(scope) => {
                const next = clearStoredScope(scope, studio)
                setDeletedHistoryUndo(null)
                setStudio(next)
                showToast(scope === 'history' ? 'Decision Journal cleared.' : 'All local data reset.')
              }}
              onOpenPresentation={(payload) => {
                setSharePayload(payload)
                setShareOpen(true)
              }}
              liveWedges={liveWedges}
              enabledOptions={spinEligibleOptions}
              weightedMode={studio.weightedMode}
              studioDirty={studioDirty}
            />
          )}

          {activeNav === 'settings' && (
            <CustomizationStudio
              title={studio.activeTitle}
              onTitleChange={(t) => setStudio((prev) => ({ ...prev, activeTitle: t }))}
              options={studio.options}
              weightedMode={studio.weightedMode}
              settings={studio.settings}
              onUpdateSettings={(nextSettings) => {
                setStudio((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, ...nextSettings },
                }))
                showToast('Personalization settings applied.')
              }}
              onRestoreDefaults={() =>
                setStudio((prev) => ({
                  ...prev,
                  settings: getDefaultSettings(),
                }))
              }
              onRandomizeOrder={handleRandomizeOrder}
              locked={isLocked}
            />
          )}
        </Suspense>
      </main>

      {/* Footer */}
      {!focusMode && (
        <footer className="app-footer">
          <div className="footer-inner">
            <span className="footer-brand">Crafted by RHLIVERSE</span>
            <span className="footer-meta">Whirlix · Less thinking. More living. · 100% Local Browser Engine</span>
          </div>
        </footer>
      )}

      {/* Presentation & Share Studio Modal */}
      <Suspense fallback={null}>
        <ShareStudioModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          sharePayload={sharePayload}
          activeTitle={studio.activeTitle}
          weightedMode={studio.weightedMode}
          options={studio.options}
          tokens={effectiveThemeTokens}
          onEnterFocusFullscreen={() => {
            setActiveNav('studio')
            setActiveMode('wheel')
            toggleFocusMode()
          }}
        />
      </Suspense>

      {/* Global Command Palette (Ctrl/Cmd+K) */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={commandList}
      />

      {/* Keyboard Shortcuts Modal */}
      <Modal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard Shortcuts"
        subtitle="Shortcuts pause automatically while typing in inputs. Every shortcut also has a visible UI control."
      >
        <div className="shortcuts-list">
          <div className="shortcut-row">
            <kbd>Ctrl / Cmd + K</kbd>
            <span>Open Global Command Palette</span>
          </div>
          <div className="shortcut-row">
            <kbd>Space</kbd>
            <span>Initiate Spin Studio wheel (when outside buttons/inputs)</span>
          </div>
          <div className="shortcut-row">
            <kbd>Ctrl / Cmd + Z</kbd>
            <span>Undo option edit (+ Shift to Redo)</span>
          </div>
          <div className="shortcut-row">
            <kbd>F</kbd>
            <span>Toggle Focus Mode</span>
          </div>
          <div className="shortcut-row">
            <kbd>Alt + ↑ / ↓</kbd>
            <span>Reorder focused option row up or down</span>
          </div>
          <div className="shortcut-row">
            <kbd>Esc</kbd>
            <span>Close dialog or exit Focus Mode</span>
          </div>
          <div className="shortcut-row">
            <kbd>?</kbd>
            <span>Open this shortcuts reference</span>
          </div>
        </div>
      </Modal>
    </div>
  )
}
