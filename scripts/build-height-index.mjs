// Lists which satellite height file covers which part of India, so the server never downloads the full world list.
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const TOKENS = { 42: ['39', '3b', '3f'], 43: ['39', '3b'], 44: ['39', '3b'], 45: ['39', '3b'], 46: ['31', '37'], 47: ['31', '37'] }
mkdirSync('server/index', { recursive: true })
const only = process.argv.slice(2)
for (const [zone, tokens] of Object.entries(TOKENS)) {
  if (only.length && !only.includes(zone)) continue
  const all = []
  await Promise.all(tokens.map(async t => {
    const r = await fetch(`https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/${t}_EPSG_326${zone}_2023_06_30.json`)
    if (!r.ok) return console.log(zone, t, r.status)
    const m = await r.json()
    for (const q of m.tilesets[0].sources) { const { translateX: x, translateY: y } = q.affineTransform; if (y > 7e5 && y < 4.14e6) all.push([m.uriPrefix.split('/geotiffs/')[1] + q.uris[0], x, y]) }
  }))
  const z = gzipSync(JSON.stringify(all), { level: 9 })
  writeFileSync(`server/index/heights-${zone}.json.gz`, z); console.log(zone, all.length, z.length)
}
