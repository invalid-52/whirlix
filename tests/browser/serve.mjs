import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const root = resolve('dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = resolve(root, path.slice('/whirlix/'.length) || 'index.html')
  if (!path.startsWith('/whirlix/') || !file.startsWith(root + sep)) {
    res.writeHead(404).end()
    return
  }
  try {
    const bytes = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(bytes)
  } catch {
    res.writeHead(404).end()
  }
}).listen(Number(process.env.WHIRLIX_TEST_PORT || 4189), '127.0.0.1')
