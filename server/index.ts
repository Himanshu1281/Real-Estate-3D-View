// Production server: the built site and its API from one process.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { api } from './api.ts'

const ROOT = normalize('dist'), PORT = Number(process.env.PORT ?? 8080)
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.gltf': 'model/gltf+json' }
createServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) return api(req, res)
  try {
    let path = normalize(join(ROOT, decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)))
    if (path !== ROOT && !path.startsWith(ROOT + sep)) throw 0
    let info = await stat(path).catch(() => null)
    if (!info?.isFile()) { if (extname(path)) throw 0; path = join(ROOT, 'index.html'); info = await stat(path) }
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': info.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': path.includes('assets') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    createReadStream(path).pipe(res)
  } catch { res.writeHead(404).end('Not found') }
}).listen(PORT, () => console.log(`Running on http://localhost:${PORT}`))
