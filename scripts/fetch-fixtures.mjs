// Downloads the kitchen and bathroom models listed in fixtures.json (Objaverse, CC BY 4.0, credits in that file) and shrinks them.
// Run: node scripts/fetch-fixtures.mjs   Existing files are kept.
import { mkdirSync, existsSync, writeFileSync, readFileSync, statSync } from 'fs'; import { tmpdir } from 'os'; import { join } from 'path'; import { execFile } from 'child_process'; import { promisify } from 'util'
const run = promisify(execFile), tmp = join(tmpdir(), 'objaverse-models'); mkdirSync(tmp, { recursive: true }); mkdirSync('public/models/fixtures', { recursive: true })
const todo = Object.entries(JSON.parse(readFileSync('scripts/fixtures.json'))).filter(([n]) => !existsSync(`public/models/fixtures/${n}.glb`))
await Promise.all(Array.from({ length: 5 }, async () => { for (let t; t = todo.shift();) { const [n, o] = t, raw = join(tmp, `${o.uid}.glb`), out = `public/models/fixtures/${n}.glb`
  try {
    if (!existsSync(raw)) { const r = await fetch(`https://huggingface.co/datasets/allenai/objaverse/resolve/main/${o.path}`); if (!r.ok) throw Error(r.status); writeFileSync(raw, Buffer.from(await r.arrayBuffer())) }
    await run('npx', ['--yes', '@gltf-transform/cli@4', 'optimize', raw, out, '--compress', 'quantize', '--texture-compress', 'webp', '--texture-size', String(o.tex), '--simplify-error', '0.0008'], { shell: true })
    console.log(n, (statSync(raw).size / 1e6).toFixed(1), 'MB ->', (statSync(out).size / 1e6).toFixed(2), 'MB')
  } catch (e) { console.log('FAILED', n, String(e.stderr || e).slice(0, 300)) } } }))
