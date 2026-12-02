import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function offlineBuild() {
  return {
    name: 'whirlix-offline',
    apply: 'build',
    writeBundle({ dir }) {
      const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
        .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).replaceAll('\\', '/'))
        .sort()
      const hash = createHash('sha256')
      for (const path of paths) hash.update(path).update(readFileSync(join(dir, path)))
      const worker = readFileSync('public/sw.js', 'utf8')
      writeFileSync(join(dir, 'sw.js'), worker.replace("'BUILD_ID'", JSON.stringify(hash.digest('hex')))
        .replace('/* BUILD_FILES */', paths.map((path) => JSON.stringify(path)).join(', ')))
    },
  }
}

export default defineConfig({ base: './', plugins: [react(), offlineBuild()] })
