// Real buildings for any place in India: outlines from Overture, heights measured by satellite in Google Open Buildings 2.5D.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import { fromUrl } from 'geotiff'
import * as PbfModule from 'pbf'
import { PMTiles } from 'pmtiles'
import { PNG } from 'pngjs'

const Pbf: any = (PbfModule as any).default ?? (PbfModule as any).PbfReader
const CACHE = 'server/data/world'
const UA = { 'User-Agent': 'asli-ghar/0.2' }
const HEIGHTS = 'https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs'
let outlines: Promise<PMTiles> | null = null
const jobs = new Map<string, Promise<Buffer>>()

/** Runs a job once, keeps the result on disk, and shares it between people asking at the same time. */
export function cached(name: string, days: number, make: () => Promise<Buffer>): Promise<Buffer> {
  const running = jobs.get(name)
  if (running) return running
  const job = (async () => {
    const path = `${CACHE}/${name}`
    try {
      const { mtimeMs } = await (await import('node:fs/promises')).stat(path)
      if (Date.now() - mtimeMs < days * 864e5) return await readFile(path)
    } catch { /* not cached yet */ }
    const ready = await readFile(`server/seed/${name}.gz`).catch(() => null)
    if (ready) return gunzipSync(ready)
    const data = await make()
    await mkdir(CACHE, { recursive: true })
    await writeFile(path, data)
    return data
  })().finally(() => jobs.delete(name))
  jobs.set(name, job)
  return job
}
const get = async (url: string, ms = 25000) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) })
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`)
  return Buffer.from(await r.arrayBuffer())
}

/** The outline file is replaced every month, so ask which release is current. */
const openOutlines = () => outlines ??= get('https://stac.overturemaps.org/catalog.json')
  .then(b => new PMTiles(`https://tiles.overturemaps.org/${JSON.parse(b.toString()).latest}/buildings.pmtiles`))
  .catch(e => { outlines = null; throw e })

function utm(lon: number, lat: number, zone: number): [number, number] {
  const a = 6378137, f = 1 / 298.257223563, k = .9996, e2 = f * (2 - f), ep = e2 / (1 - e2), r = Math.PI / 180, p = lat * r, l = (lon - (zone * 6 - 183)) * r
  const N = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = ep * Math.cos(p) ** 2, A = l * Math.cos(p)
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p))
  return [k * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5 / 120) + 5e5,
    k * (M + N * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6 / 720))]
}
export const lonOf = (x: number, z: number) => x / 2 ** z * 360 - 180
export const latOf = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI

type Sheet = [url: string, x: number, y: number]
const zones = new Map<number, Promise<Sheet[]>>()
/** Which height file covers which area. Made by scripts/build-height-index.mjs. */
function sheets(zone: number) {
  let s = zones.get(zone)
  if (!s) zones.set(zone, s = readFile(`server/index/heights-${zone}.json.gz`).then(b => (JSON.parse(gunzipSync(b).toString()) as Sheet[]).map(([p, x, y]) => [`${HEIGHTS}/${p}`, x, y])))
  return s
}
/** Keeps the last few results in memory, for downloads that neighbouring squares share. */
function recent<T>(size: number, make: (key: string) => Promise<T>) {
  const kept = new Map<string, Promise<T>>()
  return (key: string) => {
    let v = kept.get(key)
    if (!v) { v = make(key); v.catch(() => kept.delete(key)); kept.set(key, v); if (kept.size > size) kept.delete(kept.keys().next().value!) }
    return v
  }
}
/** The 4 m version inside each height file, which is as fine as the measurements really are. */
const sheet = recent(40, async url => {
  const t = await fromUrl(url), count = await t.getImageCount()
  for (let i = count - 1; i >= 0; i--) { const im = await t.getImage(i); if (im.getWidth() === 3125) return im }
  return null
})
const outline = recent(24, async key => { const [x, y] = key.split('/').map(Number); return (await openOutlines()).getZxy(14, x, y) })
const hills = recent(24, async key => PNG.sync.read(await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/${key}.png`)))
/** Satellite-measured heights for an area on a 4 m grid. */
async function heightField(w: number, s: number, e: number, n: number) {
  const zone = Math.floor((w + 180) / 6) + 1
  const c = [utm(w, s, zone), utm(w, n, zone), utm(e, s, zone), utm(e, n, zone)]
  const x0 = Math.floor(Math.min(...c.map(p => p[0])) / 4) * 4, x1 = Math.ceil(Math.max(...c.map(p => p[0])) / 4) * 4
  const y0 = Math.floor(Math.min(...c.map(p => p[1])) / 4) * 4, y1 = Math.ceil(Math.max(...c.map(p => p[1])) / 4) * 4
  const W = (x1 - x0) / 4, H = (y1 - y0) / 4, grid = new Float32Array(W * H)
  const hit = (await sheets(zone)).filter(([, X, Y]) => X < x1 && X + 12500 > x0 && Y > y0 && Y - 12500 < y1)
  await Promise.all(hit.map(async ([url, X, Y]) => {
    const ax = Math.max(X, x0), bx = Math.min(X + 12500, x1), by = Math.min(Y, y1), ay = Math.max(Y - 12500, y0)
    const im = await sheet(url)
    if (!im) return
    const win = [(ax - X) / 4, (Y - by) / 4, (bx - X) / 4, (Y - ay) / 4].map(Math.round), ww = win[2] - win[0], hh = win[3] - win[1]
    if (ww < 1 || hh < 1) return
    const [d] = await im.readRasters({ window: win, samples: [1] }) as unknown as [ArrayLike<number>]
    const ox = Math.round((ax - x0) / 4), oy = Math.round((y1 - by) / 4)
    for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) { const v = d[j * ww + i]; if (v > 0 && v < 300 && i + ox < W && j + oy < H) grid[(j + oy) * W + i + ox] = v }
  }))
  return (lon: number, lat: number) => { const [x, y] = utm(lon, lat, zone), i = (x - x0) / 4 | 0, j = (y1 - y) / 4 | 0; return i < 0 || j < 0 || i >= W || j >= H ? 0 : grid[j * W + i] }
}
async function ground(x: number, y: number) {
  const png = await hills(`${x >> 2}/${y >> 2}`)
  return (u: number, v: number) => {
    const i = Math.min(255, ((x & 3) + u) * 64 | 0), j = Math.min(255, ((y & 3) + v) * 64 | 0), k = (j * 256 + i) * 4
    return Math.max(0, png.data[k] * 256 + png.data[k + 1] + png.data[k + 2] / 256 - 32768)
  }
}
const inside = (r: number[], x: number, y: number) => {
  let c = false
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c
  return c
}
/**
 * One zoom-15 square of buildings as little-endian 16-bit numbers:
 * count, then for each: height dm, ground dm, source (0 guess, 1 tagged, 2 satellite), name length, corner count, name, corners (0-8192).
 */
async function square(x: number, y: number, measured: boolean) {
  const w = lonOf(x, 15), e = lonOf(x + 1, 15), n = latOf(y, 15), s = latOf(y + 1, 15)
  const [tile, heightAt, groundAt] = await Promise.all([
    outline(`${x >> 1}/${y >> 1}`),
    measured ? heightField(w, s, e, n) : () => 0,
    ground(x, y).catch(() => () => 0),
  ])
  const out: number[] = [0]
  const layer = tile && new VectorTile(new Pbf(new Uint8Array(tile.data))).layers.building
  if (layer) for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i), q = f.properties as Record<string, any>, k = 16384 / layer.extent
    if (f.type !== 3 || q.is_underground) continue
    for (const ring of f.loadGeometry()) {
      const r: number[] = []
      let area = 0, cx = 0, cy = 0
      for (const p of ring) r.push(p.x * k - (x & 1) * 8192, p.y * k - (y & 1) * 8192)
      r.length -= 2
      const m = r.length / 2
      if (m < 3 || m > 400) continue
      for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) { area += r[b] * r[a + 1] - r[a] * r[b + 1]; cx += r[a] / m; cy += r[a + 1] / m }
      // Overture tiles repeat edge buildings in neighbours, and holes wind the other way.
      if (area <= 0 || cx < 0 || cy < 0 || cx >= 8192 || cy >= 8192) continue
      const metres = area / 2 * (1223 * Math.cos(n * Math.PI / 180) / 8192) ** 2
      const xs = r.filter((_, a) => a % 2 === 0), ys = r.filter((_, a) => a % 2 === 1)
      const ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys), seen: number[] = []
      for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) {
        const px = ax + (bx - ax) * (a + .5) / 9, py = ay + (by - ay) * (b + .5) / 9
        if (inside(r, px, py)) { const h = heightAt(w + (e - w) * px / 8192, n + (s - n) * py / 8192); if (h > 1) seen.push(h) }
      }
      seen.sort((a, b) => a - b)
      const sat = seen.length > 1 ? seen[seen.length * .75 | 0] : 0
      let h = q.height || (q.num_floors ? q.num_floors * 3.2 : 0), src = h ? 1 : 0
      if (h > 60 && metres > 4000 && (sat || !measured)) h = 0 // a whole complex tagged with its tallest tower
      if (!h) { h = sat || (measured ? 4 : 6); src = sat ? 2 : 0 }
      const name = Buffer.from(String(q['@name'] ?? '').slice(0, 80), 'utf16le')
      out.push(Math.round(Math.min(h, 400) * 10), Math.round(groundAt(cx / 8192, cy / 8192) * 10) & 65535, src, name.length / 2, m)
      for (let a = 0; a < name.length; a += 2) out.push(name.readUInt16LE(a))
      for (const v of r) out.push(Math.round(v + 4096) & 65535)
      out[0]++
    }
  }
  return Buffer.from(new Uint16Array(out).buffer)
}
/** Measured buildings if they are ready soon, or the same shapes at a low placeholder height while the measurements arrive. */
export async function buildings(x: number, y: number): Promise<{ data: Buffer; ready: boolean }> {
  const full = cached(`b3-${x}-${y}.bin`, 90, () => square(x, y, true)).then(data => ({ data, ready: true }))
  full.catch(() => {})
  const soon = new Promise<null>(ok => setTimeout(ok, 1200, null))
  const plain = async () => ({ data: await square(x, y, false), ready: false })
  return await Promise.race([full.catch(plain), soon.then(plain)])
}

/** Named housing societies and daily needs around a point, from OpenStreetMap. */
export function nearby(lat: number, lon: number) {
  const la = lat.toFixed(2), lo = lon.toFixed(2)
  return cached(`near2-${la}-${lo}.json`, 14, async () => {
    const at = `(around:2600,${la},${lo})`
    const q = `[out:json][timeout:20];(nwr["building"~"^(apartments|residential)$"]["name"]${at};way["landuse"="residential"]["name"]${at};nwr["amenity"~"^(school|college|hospital|clinic|bank|pharmacy|bus_station)$"]["name"]${at};nwr["railway"~"^(station|halt)$"]["name"]${at};nwr["shop"~"^(supermarket|mall)$"]["name"]${at};nwr["leisure"="park"]["name"]${at};);out center tags 900;`
    const hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
    let last: unknown
    for (const h of hosts) try {
      const r = await fetch(h, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(22000) })
      if (!r.ok) throw new Error(`${r.status}`)
      const j = await r.json() as { elements: any[]; remark?: string }
      if (j.remark && !j.elements.length) throw new Error(j.remark)
      const kind = (t: any) => t.building || t.landuse ? 'home' : t.railway ? 'station' : t.shop ? 'shop' : t.leisure ? 'park' : t.amenity === 'college' ? 'school' : t.amenity === 'clinic' ? 'hospital' : t.amenity
      const seen = new Set<string>()
      return Buffer.from(JSON.stringify(j.elements.flatMap(e => {
        const p = e.center ?? e, name = e.tags['name:en'] || e.tags.name, k = kind(e.tags), id = k + name
        if (!p.lat || seen.has(id) || k === 'home' && /school|college|workshop|mall|hospital|office|bank|temple|mandir|masjid|church|hotel|police|station/i.test(name)) return []
        seen.add(id)
        return [{ kind: k, name, lat: p.lat, lon: p.lon, floors: Number(e.tags['building:levels']) || null }]
      })))
    } catch (e) { last = e }
    throw last
  })
}
