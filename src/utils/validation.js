import { MAX_WEIGHT, MIN_WEIGHT, normalizeWeight } from './rng.js'

export const MAX_OPTIONS = 64
export const MIN_SPIN_OPTIONS = 2
export const MAX_LABEL_LENGTH = 80
export const MAX_TITLE_LENGTH = 80
export const MAX_CATEGORY_LENGTH = 24
export const MAX_EMOJI_LENGTH = 8
export const MAX_IMPORT_BYTES = 512 * 1024
export const MAX_HASH_LENGTH = 8192
export const MAX_HISTORY_ITEMS = 400

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

/**
 * Create a collision-resistant local unique ID.
 * @param {string} [prefix]
 */
export function createId(prefix = 'opt') {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 12)}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Strip control chars and collapse whitespace cleanly, preserving Unicode letters, RTL, and emojis.
 * @param {unknown} raw
 * @param {number} maxLen
 */
export function sanitizeText(raw, maxLen = MAX_LABEL_LENGTH) {
  if (typeof raw !== 'string') return ''
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(cleaned).slice(0, maxLen).join('').trim()
}

/**
 * Strict hex color allowlist validator (#RRGGBB). Rejects arbitrary CSS/URLs.
 * @param {unknown} raw
 * @param {string | null} fallback
 */
export function sanitizeHexColor(raw, fallback = null) {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : fallback
}

/**
 * Validate and normalize an option item from any source (editor, legacy migration, import, URL hash).
 * Preserves 0 weight explicitly when provided.
 * @param {unknown} item
 * @param {number} [index]
 */
export function sanitizeOption(item, index = 0) {
  if (typeof item === 'string') {
    const text = sanitizeText(item, MAX_LABEL_LENGTH)
    if (!text) return null
    return {
      id: createId('opt'),
      text,
      description: '',
      category: '',
      emoji: '',
      color: null,
      enabled: true,
      weight: 1,
    }
  }

  if (!item || typeof item !== 'object') return null

  const text = sanitizeText(item.text ?? item.label ?? item.title ?? '', MAX_LABEL_LENGTH)
  if (!text) return null

  const rawId =
    typeof item.id === 'string' && item.id.trim()
      ? item.id.trim().slice(0, 48)
      : `opt_${index}_${createId('i')}`
  const description = sanitizeText(item.description ?? '', 140)
  const category = sanitizeText(item.category ?? '', MAX_CATEGORY_LENGTH)
  const emoji = sanitizeText(item.emoji ?? '', MAX_EMOJI_LENGTH)
  const color = sanitizeHexColor(item.color, null)
  const enabled = typeof item.enabled === 'boolean' ? item.enabled : true

  let weight = 1
  if (item.weight !== undefined && item.weight !== null && item.weight !== '') {
    const rawWeight = Number(item.weight)
    if (Number.isFinite(rawWeight) && rawWeight >= MIN_WEIGHT) {
      weight = Math.min(MAX_WEIGHT, normalizeWeight(rawWeight))
    }
  }

  return {
    id: rawId,
    text,
    description,
    category,
    emoji,
    color,
    enabled,
    weight,
  }
}

/**
 * Sanitize an array of options, enforcing MAX_OPTIONS and optionally deduplicating (case-insensitive).
 * @param {unknown[]} rawList
 * @param {{ dedupe?: boolean, maxOptions?: number }} [opts]
 */
export function sanitizeOptionList(rawList, { dedupe = false, maxOptions = MAX_OPTIONS } = {}) {
  if (!Array.isArray(rawList)) return []
  const seen = new Set()
  const usedIds = new Set()
  const result = []

  for (let i = 0; i < rawList.length; i += 1) {
    if (result.length >= maxOptions) break
    const opt = sanitizeOption(rawList[i], i)
    if (!opt) continue
    const key = opt.text.toLocaleLowerCase()
    if (dedupe && seen.has(key)) continue
    seen.add(key)

    let id = opt.id
    while (usedIds.has(id)) {
      id = createId('opt')
    }
    usedIds.add(id)
    result.push({ ...opt, id })
  }

  return result
}

/**
 * Parse bulk pasted text separated by newlines or commas.
 * @param {string} rawInput
 * @param {{ existingOptions?: Array<{ text: string }>, dedupe?: boolean, maxTotal?: number }} [opts]
 */
export function parseBulkInput(
  rawInput,
  { existingOptions = [], dedupe = false, maxTotal = MAX_OPTIONS } = {},
) {
  if (typeof rawInput !== 'string') {
    return { items: [], duplicateMatches: 0, skippedDuplicates: 0, truncated: 0 }
  }

  const lines = rawInput.split(/\r?\n/)
  const tokens = []
  for (const line of lines) {
    if (line.includes(',')) {
      tokens.push(...line.split(','))
    } else {
      tokens.push(line)
    }
  }

  const existingKeys = new Set(existingOptions.map((o) => o.text.toLocaleLowerCase()))
  const batchKeys = new Set()
  const items = []
  let duplicateMatches = 0
  let skippedDuplicates = 0
  let truncated = 0
  const remainingCapacity = Math.max(0, maxTotal - existingOptions.length)

  for (const rawToken of tokens) {
    const clean = sanitizeText(rawToken, MAX_LABEL_LENGTH)
    if (!clean) continue
    const key = clean.toLocaleLowerCase()
    const isDup = existingKeys.has(key) || batchKeys.has(key)
    if (isDup) {
      duplicateMatches += 1
      if (dedupe) {
        skippedDuplicates += 1
        continue
      }
    }
    if (items.length >= remainingCapacity) {
      truncated += 1
      continue
    }
    batchKeys.add(key)
    items.push(clean)
  }

  return { items, duplicateMatches, skippedDuplicates, truncated }
}

/**
 * Validate imported collection / config JSON payload.
 * @param {string} jsonString
 */
export function validateImportedPayload(jsonString) {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return { ok: false, error: 'Import file is empty.' }
  }
  if (jsonString.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'Import payload exceeds maximum allowed size (512 KB).' }
  }

  let parsed
  try {
    parsed = JSON.parse(jsonString)
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please check the file contents.' }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Import root must be a JSON object or array.' }
  }

  if (Array.isArray(parsed)) {
    const options = sanitizeOptionList(parsed, { dedupe: false, maxOptions: MAX_OPTIONS })
    if (options.length === 0) {
      return { ok: false, error: 'No valid options found in imported list.' }
    }
    return {
      ok: true,
      kind: 'single',
      collections: [
        {
          id: createId('col'),
          title: 'Imported Decisions',
          category: 'custom',
          mode: 'wheel',
          tags: ['imported'],
          favorite: false,
          isBuiltin: false,
          weightedMode: false,
          options,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
    }
  }

  if (Array.isArray(parsed.collections)) {
    const validCollections = []
    for (const col of parsed.collections.slice(0, 60)) {
      if (!col || typeof col !== 'object') continue
      const options = sanitizeOptionList(col.options, { dedupe: false, maxOptions: MAX_OPTIONS })
      if (options.length === 0) continue
      validCollections.push({
        id: createId('col'),
        title: sanitizeText(col.title ?? 'Imported Collection', MAX_TITLE_LENGTH) || 'Imported Collection',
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
        updatedAt: Date.now(),
      })
    }
    if (validCollections.length === 0) {
      return { ok: false, error: 'No valid collections found inside the JSON bundle.' }
    }
    return { ok: true, kind: 'bundle', collections: validCollections }
  }

  if (Array.isArray(parsed.options)) {
    const options = sanitizeOptionList(parsed.options, { dedupe: false, maxOptions: MAX_OPTIONS })
    if (options.length === 0) {
      return { ok: false, error: 'No valid options found in configuration.' }
    }
    return {
      ok: true,
      kind: 'single',
      collections: [
        {
          id: createId('col'),
          title: sanitizeText(parsed.title ?? 'Imported Wheel', MAX_TITLE_LENGTH) || 'Imported Wheel',
          category: sanitizeText(parsed.category ?? 'custom', 24) || 'custom',
          mode: sanitizeText(parsed.mode ?? 'wheel', 24) || 'wheel',
          tags: [],
          favorite: false,
          isBuiltin: false,
          weightedMode: Boolean(parsed.weightedMode),
          options,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
    }
  }

  return { ok: false, error: 'Unrecognized JSON structure. Expected options or collections.' }
}

/**
 * Neutralize spreadsheet CSV formula injection (=, +, -, @, tab, CR) and quote safely.
 * @param {unknown} cell
 */
export function escapeCsvCell(cell) {
  let str = String(cell ?? '')
  if (/^(?:[\t\r\n]|\s*[=+\-@])/.test(str)) {
    str = `'${str}`
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}
