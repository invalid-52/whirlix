import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOTS = ['src', 'tests', 'public']
const ALLOWED_EXT = new Set(['.js', '.jsx', '.mjs', '.css', '.html'])
const ISSUES = []

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      walk(full)
    } else {
      const dot = entry.lastIndexOf('.')
      const ext = dot >= 0 ? entry.slice(dot) : ''
      if (!ALLOWED_EXT.has(ext)) continue
      const content = readFileSync(full, 'utf8')
      if (/\bdangerouslySetInnerHTML\b/.test(content)) {
        ISSUES.push(`${full}: disallowed dangerouslySetInnerHTML usage`)
      }
      if (/\beval\s*\(/.test(content)) {
        ISSUES.push(`${full}: disallowed eval() usage`)
      }
      if (/\bconsole\.log\s*\(/.test(content)) {
        ISSUES.push(`${full}: leftover console.log()`)
      }
    }
  }
}

for (const r of ROOTS) {
  walk(r)
}

if (ISSUES.length > 0) {
  console.error('Lint check failed:\n' + ISSUES.join('\n'))
  process.exit(1)
}
console.log('Static lint check passed cleanly across src/, tests/, and public/.')
