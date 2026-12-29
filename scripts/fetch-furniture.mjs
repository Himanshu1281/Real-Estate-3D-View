// Downloads real furniture models from Amazon Berkeley Objects (CC BY 4.0) and shrinks them for the web.
// Run: node scripts/fetch-furniture.mjs   Existing files are kept.
import { mkdirSync, existsSync, writeFileSync, rmSync, statSync } from 'fs'; import { tmpdir } from 'os'; import { join } from 'path'; import { execFile } from 'child_process'; import { promisify } from 'util'
const ITEMS = { // name: [product id, texture size]
  sofa: ['B07BWJCPPP', 2048], bed_velvet: ['B075QGD5HS', 2048], bed_wood: ['B07B4W81YX', 1024], bed_channel: ['B07B4YXNR3', 1024],
  nightstand_wood: ['B075Z8GZ9X', 1024], nightstand_walnut: ['B07VB7Q6W7', 1024], lamp_marble: ['B0825CP3NS', 512], lamp_globe: ['B082XLFFCG', 512],
  floor_lamp: ['B07374SBFN', 512], dining_table: ['B07QGWMTDY', 1024], desk: ['B07JXXR83F', 1024], bench: ['B075QDV39B', 1024], rug_floral: ['B0735TZD8F', 2048], rug_plain: ['B071ZJ6CK3', 1024], cushion_mustard: ['B07JLSSWLN', 512], cushion_rust: ['B07MF1RKS9', 512], cushion_ink: ['B074VMBGCR', 512],
  fry_pans: ['B07BG61THW', 512], soap_pump: ['B07FFSKHK4', 512], vanity_light: ['B07QD5RGPB', 512], baskets: ['B07HSJX4TG', 512],
}
const run = promisify(execFile), tmp = join(tmpdir(), 'abo-models'); mkdirSync(tmp, { recursive: true })
const todo = Object.entries(ITEMS).filter(([n]) => !existsSync(`public/models/abo/${n}.glb`)); mkdirSync('public/models/abo', { recursive: true })
await Promise.all(Array.from({ length: 4 }, async () => { for (let t; t = todo.shift();) { const [n, [id, size]] = t, raw = join(tmp, `${id}.glb`)
  try {
    if (!existsSync(raw)) { const r = await fetch(`https://amazon-berkeley-objects.s3.amazonaws.com/3dmodels/original/${id.at(-1)}/${id}.glb`); if (!r.ok) throw Error(r.status); writeFileSync(raw, Buffer.from(await r.arrayBuffer())) }
    await run('npx', ['--yes', '@gltf-transform/cli@4', 'optimize', raw, `public/models/abo/${n}.glb`, '--compress', 'quantize', '--texture-compress', 'webp', '--texture-size', String(size), '--simplify-error', '0.0005'], { shell: true })
    console.log(n, (statSync(raw).size / 1e6).toFixed(0), 'MB ->', (statSync(`public/models/abo/${n}.glb`).size / 1e6).toFixed(2), 'MB')
  } catch (e) { console.log('FAILED', n, String(e.stderr || e).slice(0, 300)) } } }))
