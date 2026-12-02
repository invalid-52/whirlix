import { MAX_WEIGHT } from './rng.js'

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, quoted commas,
 * escaped double-quotes (""), and embedded newlines inside quotes.
 * @param {string} rawInput
 */
export function parseCsvText(rawInput) {
  if (typeof rawInput !== 'string') {
    return { rows: [], errors: ['Input must be text.'] }
  }

  // Strip UTF-8 BOM if present
  const input = rawInput.charCodeAt(0) === 0xfeff ? rawInput.slice(1) : rawInput
  const rows = []
  const errors = []

  let currentRow = []
  let field = ''
  let inQuotes = false
  let fieldStarted = false
  let rowNumber = 1

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]

    if (inQuotes) {
      if (ch === '"') {
        const next = input[i + 1]
        if (next === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        if (ch === '\n') rowNumber += 1
        field += ch
      }
      continue
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true
      fieldStarted = true
      continue
    }

    if (ch === ',') {
      currentRow.push(field)
      field = ''
      fieldStarted = false
      continue
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') {
        i += 1
      }
      currentRow.push(field)
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push({ rowNumber, cells: currentRow })
      }
      currentRow = []
      field = ''
      fieldStarted = false
      rowNumber += 1
      continue
    }

    field += ch
    fieldStarted = true
  }

  if (inQuotes) {
    errors.push(`Row ${rowNumber}: unclosed quoted field.`)
  }

  currentRow.push(field)
  if (currentRow.some((cell) => cell.trim() !== '')) {
    rows.push({ rowNumber, cells: currentRow })
  }

  return { rows, errors }
}

/**
 * Extract structured choice rows from CSV text with row-level validation.
 * Supports optional header row (`text`/`option`/`name`/`label`, `weight`, `category`, `emoji`, `enabled`).
 * @param {string} rawCsv
 * @param {{ maxRows?: number }} [opts]
 */
export function parseOptionsCsv(rawCsv, { maxRows = 64 } = {}) {
  const { rows, errors } = parseCsvText(rawCsv)
  const items = []
  const rowErrors = [...errors]

  if (rows.length === 0) {
    return { items, errors: rowErrors }
  }

  // Detect optional header row
  const firstCells = rows[0].cells.map((c) => c.trim().toLowerCase())
  const headerMatches = firstCells.some((c) =>
    ['text', 'option', 'name', 'label', 'choice', 'title'].includes(c),
  )

  let startIdx = 0
  let colMap = { text: 0, weight: -1, category: -1, emoji: -1, enabled: -1 }
  if (headerMatches) {
    startIdx = 1
    colMap = {
      text: firstCells.findIndex((c) => ['text', 'option', 'name', 'label', 'choice', 'title'].includes(c)),
      weight: firstCells.indexOf('weight'),
      category: firstCells.indexOf('category'),
      emoji: firstCells.indexOf('emoji'),
      enabled: firstCells.indexOf('enabled'),
    }
    if (colMap.text === -1) colMap.text = 0
  }

  for (let i = startIdx; i < rows.length; i += 1) {
    const { rowNumber, cells } = rows[i]
    const rawText = String(cells[colMap.text] ?? '').trim()
    if (!rawText) {
      rowErrors.push(`Row ${rowNumber}: empty choice label skipped.`)
      continue
    }

    let weight = 1
    if (colMap.weight >= 0 && cells[colMap.weight] !== undefined && cells[colMap.weight].trim() !== '') {
      const parsedW = Number(cells[colMap.weight].trim())
      if (!Number.isFinite(parsedW) || parsedW < 0 || parsedW > MAX_WEIGHT) {
        rowErrors.push(`Row ${rowNumber}: invalid weight "${cells[colMap.weight]}", defaulted to 1.`)
      } else {
        weight = Math.round(parsedW * 100) / 100
      }
    }

    const category =
      colMap.category >= 0 && cells[colMap.category] ? cells[colMap.category].trim().slice(0, 24) : ''
    const emoji = colMap.emoji >= 0 && cells[colMap.emoji] ? cells[colMap.emoji].trim().slice(0, 8) : ''
    const enabledRaw = colMap.enabled >= 0 ? String(cells[colMap.enabled] ?? '').trim().toLowerCase() : 'true'
    const enabled = !['false', '0', 'no', 'off'].includes(enabledRaw)

    if (items.length >= maxRows) {
      rowErrors.push(`Row ${rowNumber}: exceeds ${maxRows}-choice limit and was skipped.`)
      continue
    }

    items.push({ text: rawText, weight, category, emoji, enabled })
  }

  return { items, errors: rowErrors }
}
