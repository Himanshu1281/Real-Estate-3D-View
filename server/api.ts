import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, mkdirSync } from 'node:fs'
import { rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { buildings, nearby } from './world.ts'

const DATA = process.env.ASLI_GHAR_DATA || 'server/data'
const FILES = `${DATA}/media`
mkdirSync(FILES, { recursive: true })
const db = new DatabaseSync(`${DATA}/homes.db`)
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY, token TEXT NOT NULL, deal TEXT, type TEXT, bhk INTEGER, area INTEGER, floor INTEGER, floors INTEGER, price INTEGER, furnishing TEXT, title TEXT, about TEXT, address TEXT, lat REAL, lon REAL, owner TEXT, phone TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, home TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, room TEXT, kind TEXT, mime TEXT, pos INTEGER);
CREATE INDEX IF NOT EXISTS place ON homes(lat, lon);`)
// Preserve listings created before explicit publication was introduced.
if (!db.prepare('PRAGMA table_info(homes)').all().some(c => c.name === 'published')) {
  db.exec('ALTER TABLE homes ADD COLUMN published INTEGER NOT NULL DEFAULT 1')
}
const PUBLIC = 'id,deal,type,bhk,area,floor,floors,price,furnishing,title,about,address,lat,lon,owner,created'
const zip = promisify(gzip)
class Oops extends Error { code: number; constructor(code: number, message: string) { super(message); this.code = code } }

const hits = new Map<string, number[]>()
/** Slows down scraping of phone numbers and bulk posting. */
function limit(req: IncomingMessage, what: string, max: number, minutes: number) {
  const key = what + req.socket.remoteAddress, since = Date.now() - minutes * 6e4
  const list = (hits.get(key) ?? []).filter(t => t > since)
  if (list.length >= max) throw new Oops(429, 'Too many tries. Wait a few minutes and try again.')
  list.push(Date.now()); hits.set(key, list)
  if (hits.size > 5000) hits.clear()
}
function body(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => { size += c.length; if (size > max) { no(new Oops(413, `That file is over ${Math.round(max / 1e6)} MB.`)); req.pause() } else parts.push(c) })
    req.on('end', () => ok(Buffer.concat(parts))).on('error', no)
  })
}
const hash = (t: string) => createHash('sha256').update(t).digest('hex')
const owned = (req: IncomingMessage, id: string) => {
  const row = db.prepare('SELECT token FROM homes WHERE id=?').get(id) as { token: string } | undefined
  if (!row) throw new Oops(404, 'This home is no longer listed.')
  if (row.token !== hash(String(req.headers['x-owner-token'] ?? ''))) throw new Oops(403, 'Only the person who posted this home can change it.')
}
/** Trust the bytes, not the file name. */
function sniff(b: Buffer, kind: string): string | null {
  if (kind === 'scan') return b.subarray(0, 3).toString() === 'ply' ? 'ply' : b[0] === 0x1f && b[1] === 0x8b || b.subarray(0, 4).toString() === 'NGSP' ? 'spz' : b.subarray(0, 2).toString() === 'PK' ? 'sog' : null
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (b.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
  return null
}
const withMedia = (h: any) => ({ ...h, media: db.prepare('SELECT id,room,kind,mime FROM media WHERE home=? ORDER BY pos').all(h.id) })
const text = (v: unknown, max: number, name: string, need = true) => {
  const s = String(v ?? '').trim()
  if (need && !s) throw new Oops(400, `Add ${name}.`)
  return s.slice(0, max)
}
const num = (v: unknown, lo: number, hi: number, name: string) => {
  const n = Number(v)
  if (v === '' || v === null || v === undefined || !Number.isFinite(n) || n < lo || n > hi) throw new Oops(400, `Check ${name}. It should be between ${lo.toLocaleString('en-IN')} and ${hi.toLocaleString('en-IN')}.`)
  return n
}
const pick = (v: unknown, of: string[], name: string) => { if (!of.includes(String(v))) throw new Oops(400, `Choose ${name}.`); return String(v) }

async function route(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const p = url.pathname.slice(5).split('/'), q = url.searchParams, m = req.method ?? 'GET'
  const json = (v: unknown, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(v)); return true }
  const packed = async (data: Buffer, type: string, age: number) => { res.writeHead(200, { 'Content-Type': type, 'Content-Encoding': 'gzip', 'Cache-Control': `public, max-age=${age}` }).end(await zip(data)); return true }

  if (m === 'GET' && p[0] === 'buildings') {
    const x = Number(p[1]), y = Number(p[2])
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 22500 || x > 25300 || y < 12500 || y > 16000) throw new Oops(400, 'Outside India.')
    const { data, ready } = await buildings(x, y)
    res.setHeader('X-Heights', ready ? 'measured' : 'pending')
    return packed(data, 'application/octet-stream', ready ? 86400 : 0)
  }
  if (m === 'GET' && p[0] === 'nearby') return packed(await nearby(num(q.get('lat'), 6, 38, 'latitude'), num(q.get('lon'), 67, 98, 'longitude')), 'application/json', 3600)
  if (m === 'GET' && p[0] === 'media' && /^[\w-]{36}$/.test(p[1] ?? '')) {
    const f = db.prepare('SELECT mime,kind FROM media WHERE id=? AND home IN (SELECT id FROM homes WHERE published=1)').get(p[1]) as { mime: string; kind: string } | undefined
    if (!f) throw new Oops(404, 'File not found.')
    const path = `${FILES}/${p[1]}`
    res.writeHead(200, { 'Content-Type': f.kind === 'scan' ? 'application/octet-stream' : f.mime, 'Content-Length': (await stat(path)).size, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' })
    createReadStream(path).pipe(res)
    return true
  }
  if (p[0] !== 'homes') return false
  if (m === 'GET' && !p[1]) {
    const b = (q.get('bbox') ?? '').split(',').map(Number)
    if (b.length !== 4 || b.some(v => !Number.isFinite(v))) throw new Oops(400, 'Bad map area.')
    return json(db.prepare(`SELECT ${PUBLIC} FROM homes WHERE published=1 AND lon BETWEEN ? AND ? AND lat BETWEEN ? AND ? ORDER BY created DESC LIMIT 300`).all(b[0], b[2], b[1], b[3]).map(withMedia))
  }
  if (m === 'GET' && !p[2]) {
    const h = db.prepare(`SELECT ${PUBLIC} FROM homes WHERE published=1 AND id=?`).get(p[1])
    if (!h) throw new Oops(404, 'This home is no longer listed.')
    return json(withMedia(h))
  }
  if (m === 'GET' && p[2] === 'phone') {
    limit(req, 'phone', 15, 60)
    const h = db.prepare('SELECT phone FROM homes WHERE published=1 AND id=?').get(p[1])
    if (!h) throw new Oops(404, 'This home is no longer listed.')
    return json(h)
  }
  if (m === 'POST' && (!p[1] || p[2] === 'publish')) {
    if (p[1]) owned(req, p[1])
    else limit(req, 'post', 10, 60)
    let d: any
    try { d = JSON.parse((await body(req, 2e4)).toString()) } catch (e) { throw e instanceof Oops ? e : new Oops(400, 'The form could not be read.') }
    const phone = String(d.phone ?? '').replace(/[\s-]/g, '').replace(/^(\+91|0)/, '')
    if (!/^[6-9]\d{9}$/.test(phone)) throw new Oops(400, 'Enter a 10-digit Indian mobile number.')
    const floors = num(d.floors, 0, 120, 'floors in the building'), floor = num(d.floor, 0, 120, 'your floor')
    if (floor > floors) throw new Oops(400, 'Your floor is higher than the building.')
    const values = [pick(d.deal, ['rent', 'sale'], 'rent or sale'), pick(d.type, ['flat', 'house'], 'flat or house'),
      num(d.bhk, 0, 10, 'bedrooms'), num(d.area, 80, 50000, 'the area'), floor, floors, num(d.price, 500, 5e9, 'the price'), pick(d.furnishing, ['none', 'semi', 'full'], 'furnishing'),
      text(d.title, 90, 'a title'), text(d.about, 1500, '', false), text(d.address, 200, 'the address'), num(d.lat, 6, 38, 'the map pin'), num(d.lon, 67, 98, 'the map pin'), text(d.owner, 60, 'your name'), phone]
    if (!p[1]) {
      const id = randomUUID(), token = randomBytes(24).toString('base64url')
      db.prepare('INSERT INTO homes VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').run(id, hash(token), ...values, Date.now())
      return json({ id, token }, 201)
    }
    if (!db.prepare('SELECT 1 FROM media WHERE home=?').get(p[1])) throw new Oops(400, 'Add a photo or scan before publishing.')
    db.prepare(`UPDATE homes SET deal=?,type=?,bhk=?,area=?,floor=?,floors=?,price=?,furnishing=?,title=?,about=?,address=?,
      lat=?,lon=?,owner=?,phone=?,created=?,published=1 WHERE id=? AND published=0`).run(...values, Date.now(), p[1])
    return json(withMedia(db.prepare(`SELECT ${PUBLIC} FROM homes WHERE id=?`).get(p[1])))
  }
  if (m === 'PUT' && p[2] === 'media') {
    owned(req, p[1])
    const kind = pick(q.get('kind'), ['photo', 'pano', 'scan'], 'a file type')
    const n = (db.prepare('SELECT count(*) n FROM media WHERE home=?').get(p[1]) as { n: number }).n
    if (n >= 40) throw new Oops(400, 'A home can have up to 40 files.')
    const data = await body(req, kind === 'scan' ? 12e7 : 15e6), mime = sniff(data, kind)
    if (!mime) throw new Oops(415, kind === 'scan' ? 'Scans must be .ply, .spz or .sog files.' : 'Photos must be JPEG or WebP.')
    const id = randomUUID()
    const room = text(q.get('room'), 40, 'a room name')
    await writeFile(`${FILES}/${id}`, data)
    db.prepare('INSERT INTO media VALUES(?,?,?,?,?,?)').run(id, p[1], room, kind, mime, n)
    return json({ id }, 201)
  }
  if (m === 'DELETE' && p[1] && !p[2]) {
    owned(req, p[1])
    const files = db.prepare('SELECT id FROM media WHERE home=?').all(p[1]) as { id: string }[]
    db.prepare('DELETE FROM homes WHERE id=?').run(p[1])
    await Promise.all(files.map(f => rm(`${FILES}/${f.id}`, { force: true })))
    return json({ ok: true })
  }
  return false
}
export async function api(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!await route(req, res, new URL(req.url ?? '/', 'http://x'))) throw new Oops(404, 'Not found.')
  } catch (e) {
    const known = e instanceof Oops
    if (!known) console.error('[api]', req.url, e)
    if (!res.headersSent) res.writeHead(known ? e.code : 502, { 'Content-Type': 'application/json', ...(known && e.code === 413 ? { Connection: 'close' } : {}) })
    res.end(JSON.stringify({ error: known ? e.message : 'The data source did not answer. Try again.' }))
  }
}
