// Prepares the building squares around the places featured on the opening screen, so they open without waiting.
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { buildings } from '../server/world.ts'
const PLACES = [[19.0121, 72.8202], [28.4445, 77.0985], [17.4412, 78.3622], [18.9432, 72.8237], [22.5806, 88.4605], [13.0418, 77.5958]]
mkdirSync('server/seed', { recursive: true })
const jobs = PLACES.flatMap(([lat, lon]) => {
  const x = (lon + 180) / 360 * 32768, y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 32768, out: [number, number, number][] = []
  for (let a = Math.floor(x - 2.3); a <= Math.floor(x + 2.3); a++) for (let b = Math.floor(y - 2.3); b <= Math.floor(y + 2.3); b++) out.push([a, b, Math.hypot(a + .5 - x, b + .5 - y)])
  return out
}).sort((a, b) => a[2] - b[2])
let done = 0
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [x, y] = j
    try { let r = await buildings(x, y); while (!r.ready) { await new Promise(ok => setTimeout(ok, 1500)); r = await buildings(x, y) } writeFileSync(`server/seed/b3-${x}-${y}.bin.gz`, gzipSync(r.data, { level: 9 })); done++ } catch (e) { console.log('failed', x, y, (e as Error).message) }
  }
}))
console.log(done, 'squares ready'); process.exit()
