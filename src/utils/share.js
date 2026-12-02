import {
  MAX_HASH_LENGTH,
  MAX_OPTIONS,
  MAX_TITLE_LENGTH,
  sanitizeOptionList,
  sanitizeText,
} from './validation.js'

/**
 * Escape XML special entities safely so arbitrary Unicode / HTML characters never break or inject into SVG.
 */
export function escapeXml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Encode a compact, validated configuration into a URL fragment (#cfg=...).
 * Contains only title, weightedMode, and options (never history, notes, or personal settings).
 */
export function encodeShareFragment({ title, weightedMode, options }) {
  const compact = {
    v: 1,
    t: sanitizeText(title || 'Whirlix Wheel', MAX_TITLE_LENGTH),
    w: Boolean(weightedMode),
    o: (options || []).slice(0, MAX_OPTIONS).map((opt) => ({
      t: sanitizeText(opt.text, 80),
      e: opt.emoji ? sanitizeText(opt.emoji, 8) : undefined,
      c: opt.color || undefined,
      en: opt.enabled === false ? false : undefined,
      w: opt.weight !== 1 ? opt.weight : undefined,
    })),
  }

  const json = JSON.stringify(compact)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const fragment = `#cfg=${base64url}`
  if (fragment.length > MAX_HASH_LENGTH) {
    return {
      ok: false,
      error: 'Configuration exceeds URL length limit. Download the JSON configuration file instead.',
      fragment: '',
    }
  }
  return { ok: true, error: null, fragment }
}

/**
 * Parse and validate `#cfg=...` URL fragment safely.
 * @param {string} hash
 */
export function decodeShareFragment(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#cfg=')) {
    return { found: false, ok: false, config: null, error: null }
  }
  if (hash.length > MAX_HASH_LENGTH) {
    return { found: true, ok: false, config: null, error: 'Shared URL configuration exceeds length limit.' }
  }

  try {
    const encoded = hash.slice(5)
    if (!/^[A-Za-z0-9\-_]+$/.test(encoded)) {
      return { found: true, ok: false, config: null, error: 'Malformed share link encoding.' }
    }
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    const json = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(json)
    if (!parsed || typeof parsed !== 'object' || Number(parsed.v) !== 1 || !Array.isArray(parsed.o)) {
      return { found: true, ok: false, config: null, error: 'Unsupported shared configuration format.' }
    }

    const mapped = parsed.o.map((item) => ({
      text: item?.t ?? '',
      emoji: item?.e ?? '',
      color: item?.c ?? null,
      enabled: item?.en !== false,
      weight: item?.w ?? 1,
    }))
    const options = sanitizeOptionList(mapped, { dedupe: false, maxOptions: MAX_OPTIONS })
    if (options.length === 0) {
      return { found: true, ok: false, config: null, error: 'Shared link contains no valid choices.' }
    }

    return {
      found: true,
      ok: true,
      error: null,
      config: {
        title: sanitizeText(parsed.t ?? 'Shared Wheel', MAX_TITLE_LENGTH) || 'Shared Wheel',
        weightedMode: Boolean(parsed.w),
        options,
      },
    }
  } catch {
    return { found: true, ok: false, config: null, error: 'Could not decode shared URL configuration.' }
  }
}

/**
 * Safe clipboard write with manual fallback support.
 * @param {string} text
 */
export async function copyTextSafely(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text)
      return { ok: true }
    }
  } catch {
    // Fall through
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(area)
    return { ok: copied }
  } catch {
    return { ok: false }
  }
}

/**
 * Trigger a browser download of text or Blob locally.
 */
export function downloadBlob(filename, content, mimeType = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Generate a self-contained SVG result card string with zero external resources or scripts.
 */
export function renderResultCardSvg({
  title,
  winnerText,
  probabilityText,
  modeLabel,
  timestamp,
  tokens,
}) {
  const bg = tokens.background || '#080F13'
  const surface = tokens.surface || '#111E20'
  const border = tokens.border || '#2D473E'
  const primary = tokens.primary || '#C4FF62'
  const secondary = tokens.secondary || '#68E3C1'
  const text = tokens.text || '#E8F3EF'
  const muted = tokens.muted || '#A3B9B1'

  const safeTitle = escapeXml(sanitizeText(title || 'Decision Studio', 70))
  const safeWinner = escapeXml(sanitizeText(winnerText || 'Decision', 70))
  const safeProb = escapeXml(sanitizeText(probabilityText || 'Equal probability', 70))
  const safeMode = escapeXml(sanitizeText((modeLabel || 'ORBIT WHEEL').toUpperCase(), 40))
  const safeDate = escapeXml(new Date(timestamp || Date.now()).toLocaleString())

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${escapeXml(bg)}" />
  <circle cx="960" cy="315" r="240" fill="none" stroke="${escapeXml(secondary)}" stroke-opacity="0.16" stroke-dasharray="4 10" />
  <circle cx="960" cy="315" r="170" fill="none" stroke="${escapeXml(secondary)}" stroke-opacity="0.16" stroke-dasharray="4 10" />
  <rect x="56" y="56" width="1088" height="518" rx="22" fill="${escapeXml(surface)}" stroke="${escapeXml(border)}" stroke-width="2" />
  <g transform="translate(104 104)">
    <path d="M4 10 L14 34 L24 17 L34 34 L44 10" fill="none" stroke="${escapeXml(primary)}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="24" cy="5" r="3" fill="${escapeXml(secondary)}" />
  </g>
  <text x="166" y="134" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="32" font-weight="700" fill="${escapeXml(text)}">whirlix.</text>
  <text x="104" y="210" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="600" letter-spacing="2" fill="${escapeXml(secondary)}">${safeMode}</text>
  <text x="104" y="250" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="500" fill="${escapeXml(muted)}">${safeTitle}</text>
  <text x="104" y="346" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="56" font-weight="700" fill="${escapeXml(primary)}">${safeWinner}</text>
  <text x="104" y="476" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20" font-weight="500" fill="${escapeXml(text)}">${safeProb}</text>
  <text x="104" y="524" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="16" font-weight="500" fill="${escapeXml(muted)}">${safeDate}  •  Less thinking. More living.  •  Crafted by RHLIVERSE</text>
</svg>`
}

/**
 * Render a local high-DPI PNG result card on an offscreen HTML5 Canvas using active theme tokens.
 */
export async function renderResultCardPng({
  title,
  winnerText,
  probabilityText,
  modeLabel,
  timestamp,
  tokens,
}) {
  const width = 1200
  const height = 630
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')

  const bg = tokens.background || '#080F13'
  const surface = tokens.surface || '#111E20'
  const border = tokens.border || '#2D473E'
  const primary = tokens.primary || '#C4FF62'
  const secondary = tokens.secondary || '#68E3C1'
  const text = tokens.text || '#E8F3EF'
  const muted = tokens.muted || '#A3B9B1'

  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const glow = ctx.createRadialGradient(920, 315, 40, 920, 315, 460)
  glow.addColorStop(0, `${secondary}26`)
  glow.addColorStop(1, 'transparent')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = `${secondary}12`
  ctx.lineWidth = 1
  for (let x = 0; x <= width; x += 60) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = 0; y <= height; y += 60) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  ctx.strokeStyle = `${secondary}24`
  ctx.setLineDash([4, 10])
  ;[150, 210, 270].forEach((r) => {
    ctx.beginPath()
    ctx.arc(980, 315, r, 0, Math.PI * 2)
    ctx.stroke()
  })
  ctx.setLineDash([])

  ctx.fillStyle = surface
  ctx.strokeStyle = border
  ctx.lineWidth = 2
  roundRect(ctx, 56, 56, width - 112, height - 112, 22)
  ctx.fill()
  ctx.stroke()

  ctx.save()
  ctx.translate(104, 104)
  ctx.strokeStyle = primary
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(4, 10)
  ctx.lineTo(14, 34)
  ctx.lineTo(24, 17)
  ctx.lineTo(34, 34)
  ctx.lineTo(44, 10)
  ctx.stroke()
  ctx.fillStyle = secondary
  ctx.beginPath()
  ctx.arc(24, 5, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = text
  ctx.font = '700 32px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText('whirlix.', 166, 134)

  ctx.fillStyle = secondary
  ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText((modeLabel || 'ORBIT WHEEL').toUpperCase(), 104, 210)

  ctx.fillStyle = muted
  ctx.font = '500 22px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText(sanitizeText(title || 'Decision Studio', 60), 104, 250)

  ctx.fillStyle = primary
  ctx.font = '700 62px system-ui, -apple-system, Segoe UI, sans-serif'
  const lines = wrapTextLines(ctx, winnerText || 'Decision', 900).slice(0, 2)
  lines.forEach((line, idx) => {
    ctx.fillText(line, 104, 342 + idx * 74)
  })

  ctx.fillStyle = text
  ctx.font = '500 20px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(probabilityText || 'Equal probability', 104, 496)

  ctx.fillStyle = muted
  ctx.font = '500 16px system-ui, -apple-system, Segoe UI, sans-serif'
  const dateLabel = new Date(timestamp || Date.now()).toLocaleString()
  ctx.fillText(`${dateLabel}  •  Less thinking. More living.  •  Crafted by RHLIVERSE`, 104, 536)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Failed to generate PNG card'))
    }, 'image/png')
  })
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapTextLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/)
  const lines = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines.length > 0 ? lines : ['']
}
