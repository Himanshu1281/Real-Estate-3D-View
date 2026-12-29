// Works out how daylight and lamps bounce around the flat, and writes public/data/light.bin. Run: npm run light
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'

const RAYS = 112, PASSES = 4
if (isMainThread) {
  const none = () => {}, ctx = new Proxy({}, { get: (_, k) => k === 'getImageData' ? () => ({ data: [] }) : none, set: () => true })
  globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 0, height: 0 }), createElementNS: () => ({ addEventListener: none, removeEventListener: none }) }
  globalThis.ProgressEvent ??= class {}
  const { createServer } = await import('vite'), vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
  const { Flat } = await vite.ssrLoadModule('/src/engine/flat.ts'), { GRID } = await vite.ssrLoadModule('/src/engine/gi.ts'), { GLTFLoader } = await vite.ssrLoadModule('three/examples/jsm/loaders/GLTFLoader.js')
  const flat = new Flat(1, true)
  const SMALL = /plant|calathea|vase|elephant|tea_set|clock|lantern|pot_|bowl|frame|lamp|cushion|jug|lemon|apple|spoon|pump|pans|towel|paper|toaster|shower|vanity_light/ // too small to change the light in a room
  await flat.loadModels(async id => {
    if (SMALL.test(id)) return new THREE.Group()
    const abo = /^(abo|fixtures)\//.test(id), glb = abo && readFileSync(`public/models/${id}.glb`), end = abo && 20 + glb.readUInt32LE(12)
    const dir = `public/models/${id}/`, j = JSON.parse(abo ? glb.subarray(20, end) : readFileSync(`${dir}${id}.gltf`)); delete j.images; delete j.textures; delete j.materials; delete j.samplers; delete j.extensionsUsed; delete j.extensionsRequired
    for (const m of j.meshes) for (const p of m.primitives) delete p.material
    for (const b of j.buffers) b.uri = 'data:application/octet-stream;base64,' + (abo ? glb.subarray(end + 8) : readFileSync(dir + decodeURI(b.uri))).toString('base64')
    const { scene } = await new GLTFLoader().parseAsync(JSON.stringify(j), ''); if (abo) scene.traverse(o => { o.name = id }); return scene
  })
  const ALBEDO = { floor: .58, wall: .74, accent: .3, ceiling: .84, trim: .8, wood: .25, dark: .06, sofa: .6, cushA: .25, cushB: .12, rug: .5, curtain: .66, linen: .78, throw: .22, counter: .75, cabinet: .72, metal: .4, black: .03, tile: .68, splash: .72, wet: .24, towel: .8, deck: .28, mirror: .7, white: .82, art1: .4, art2: .4, art3: .2, steel: .5, 'fixtures/toilet': .82, 'fixtures/toilet_square': .82, 'fixtures/vanity_round': .5, 'fixtures/vanity_oval': .6, 'fixtures/fridge': .12, 'fixtures/oven': .4, 'fixtures/sink': .5, 'abo/sofa': .45, 'abo/bed_velvet': .35, 'abo/bed_wood': .5, 'abo/bed_channel': .6, 'abo/rug_floral': .4, 'abo/rug_plain': .55, 'abo/dining_table': .4 }
  const pos = [], alb = [], add = (g, m, a) => { const p = g.attributes.position, ix = g.index, v = new THREE.Vector3(), n = ix ? ix.count : p.count; for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m); pos.push(v.x, v.y, v.z); if (i % 3 === 0) alb.push(a) } }
  flat.group.updateMatrixWorld(true)
  flat.group.traverse(o => { if (!o.isMesh || /^(glass|screen|sheer)$/.test(o.name) || o.material.isShaderMaterial) return; add(o.geometry, o.matrixWorld, o.name === 'glow' ? -1 : ALBEDO[o.name] ?? .3) })
  const box = (x0, y0, z0, x1, y1, z1, a) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); add(g, new THREE.Matrix4(), a) }
  // the building around the flat: slabs above and below, the balcony overhead, and everything behind the lobby wall
  box(-.3, 3.07, -14, 17.3, 3.4, 11.3, .7); box(-.3, 3.07, 11.3, 11.8, 3.37, 13.3, .7); box(-.3, -.33, -14, 17.3, -.02, 11.3, .6); box(-.3, -.33, 11.3, 11.8, -.035, 13.3, .6); box(-.2, -.3, -14, 17.2, 3.3, -.04, .7)
  await vite.close()
  const P = new Float32Array(pos), A = new Float32Array(alb), count = GRID.n[0] * GRID.n[1] * GRID.n[2], sh = n => new Float32Array(new SharedArrayBuffer(n * 4))
  const now = sh(count * 8), next = sh(count * 8), bad = new Uint8Array(new SharedArrayBuffer(count)), shut = new Uint8Array(new SharedArrayBuffer(count)), jobs = Math.max(2, cpus().length - 2)
  console.log(`${A.length} triangles, ${count} points, ${jobs} workers`)
  const ws = Array.from({ length: jobs }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { P, A, now, next, bad, shut, G: GRID, spots: flat.spots } }))
  const step = cmd => Promise.all(ws.map((w, i) => new Promise((ok, no) => { w.once('message', ok); w.once('error', no); w.postMessage({ ...cmd, i, jobs }) })))
  const smooth3 = (src, dst, gone) => { // averages neighbours that can see each other, so light never seeps through a wall
    const [a, b, c] = GRID.n, D = [1, a, a * b]
    for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { const k = (z * b + y) * a + x, p = [x, y, z]; let n = 2; const s = new Float32Array(8); for (let i = 0; i < 8; i++) s[i] = src[k * 8 + i] * 2
      for (let d = 0; d < 3; d++) { if (p[d] + 1 < GRID.n[d] && !(shut[k] & 1 << d) && !gone[k + D[d]]) { for (let i = 0; i < 8; i++) s[i] += src[(k + D[d]) * 8 + i]; n++ } if (p[d] > 0 && !(shut[k - D[d]] & 1 << d) && !gone[k - D[d]]) { for (let i = 0; i < 8; i++) s[i] += src[(k - D[d]) * 8 + i]; n++ } }
      for (let i = 0; i < 8; i++) dst[k * 8 + i] = s[i] / n }
  }
  const fill = (smoothed) => { // points buried in walls or furniture borrow from open neighbours
    const [a, b, c] = GRID.n, gone = new Uint8Array(bad)
    for (let r = 0; r < 3; r++) { const src = new Uint8Array(gone); for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { const k = (z * b + y) * a + x; if (!src[k]) continue; const s = new Float32Array(8); let n = 0
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = x + dx, Y = y + dy, Z = z + dz; if (dx + dy + dz > 0 ? shut[k] & (dx ? 1 : dy ? 2 : 4) : 0) continue; if (X < 0 || Y < 0 || Z < 0 || X >= a || Y >= b || Z >= c) continue; const q = (Z * b + Y) * a + X; if (src[q] || (dx + dy + dz < 0 && shut[q] & (dx ? 1 : dy ? 2 : 4))) continue; for (let i = 0; i < 8; i++) s[i] += next[q * 8 + i]; n++ }
      if (n) { for (let i = 0; i < 8; i++) next[k * 8 + i] = s[i] / n; gone[k] = 0 } } }
    if (!smoothed) return void now.set(next)
    for (let r = 0; r < 4; r++) { smooth3(next, now, gone); next.set(now) }
  }
  for (let p = 0; p < PASSES; p++) { const t = Date.now(); await step({ pass: p }); fill(true); console.log(`bounce ${p + 1} of ${PASSES}: ${((Date.now() - t) / 1000).toFixed(1)} s`) }
  ws.forEach(w => w.terminate())
  const half = THREE.DataUtils.toHalfFloat, out = new Uint16Array(count * 8)
  for (let k = 0; k < count; k++) for (let i = 0; i < 4; i++) { out[k * 4 + i] = half(now[k * 8 + i]); out[(count + k) * 4 + i] = half(now[k * 8 + 4 + i]) }
  writeFileSync('public/data/light.bin', out)
  const at = (x, y, z) => { const i = [x, y, z].map((v, a) => Math.round((v - GRID.min[a]) / GRID.step)), k = (i[2] * GRID.n[1] + i[1]) * GRID.n[0] + i[0]; return [now[k * 8], now[k * 8 + 4]].map(v => v.toFixed(3)).join(' / ') }
  console.log('sky / lamps. by window', at(3.5, 1.5, 10.2), '| mid living', at(3.5, 1.5, 7), '| dining', at(5, 1.5, 2), '| hall', at(9.5, 1.5, 4.85), '| bath', at(8.6, 1.5, 2)); process.exit(0)
} else {
  const { P, A, now, next, bad, shut, G, spots } = workerData, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); const bvh = new MeshBVH(geo, { indirect: true })
  const [nx, ny, nz] = G.n, ray = new THREE.Ray(), D = [], S = G.step
  for (let i = 0; i < RAYS; i++) { const y = 1 - (i + .5) * 2 / RAYS, r = Math.sqrt(1 - y * y), a = i * 2.399963; D.push([Math.cos(a) * r, y, Math.sin(a) * r]) }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }, E = new Float32Array(2), s = new Float32Array(8)
  const lit = (x, y, z, n) => { // brightness of a surface point, read from the grid as it stood after the last bounce
    const f = [(x + n.x * .13 - G.min[0]) / S, (y + n.y * .13 - G.min[1]) / S, (z + n.z * .13 - G.min[2]) / S], b = f.map((v, i) => Math.max(0, Math.min(G.n[i] - 2, Math.floor(v)))), t = f.map((v, i) => Math.max(0, Math.min(1, v - b[i]))); s.fill(0)
    for (let c = 0; c < 8; c++) { const i = c & 1, j = c >> 1 & 1, k = c >> 2, w = (i ? t[0] : 1 - t[0]) * (j ? t[1] : 1 - t[1]) * (k ? t[2] : 1 - t[2]), q = (((b[2] + k) * ny + b[1] + j) * nx + b[0] + i) * 8; if (w) for (let m = 0; m < 8; m++) s[m] += now[q + m] * w }
    for (let h = 0; h < 2; h++) { const o = h * 4, R = Math.max(s[o], 1e-6), l = Math.hypot(s[o + 1], s[o + 2], s[o + 3]), r = Math.min(.98, l / R), q = .5 + .5 * (n.x * s[o + 1] + n.y * s[o + 2] + n.z * s[o + 3]) / Math.max(l, 1e-7), a = (1 - r) / (1 + r), p = 1 + 2 * r; E[h] = R * (a + (1 - a) * (p + 1) * Math.pow(Math.max(0, q), p)) }
  }
  const keep = new Float32Array(Math.ceil(nz / 2) * ny * nx * 4), T = [], F = [] // where each ray landed, kept for the later bounces
  parentPort.on('message', ({ pass, i: me, jobs }) => {
    const n = new THREE.Vector3(), at = new THREE.Vector3(), b2 = new THREE.Vector3(), c2 = new THREE.Vector3(); let g = 0
    for (let z = me; z < nz; z += jobs) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = (z * ny + y) * nx + x, slot = g++; if (pass && bad[k]) continue
      if (!pass) { T[slot] = new Float32Array(RAYS); F[slot] = new Int32Array(RAYS) }
      let i = -1
      const px = G.min[0] + x * S, py = G.min[1] + y * S, pz = G.min[2] + z * S, o = new Float32Array(8); let back = 0
      const turn = ((x * 73856093 ^ y * 19349663 ^ z * 83492791) >>> 0) % 6283 / 1000, ct = Math.cos(turn), st = Math.sin(turn)
      for (const [a, dy, c] of D) {
        const dx = a * ct - c * st, dz = a * st + c * ct; i++; let sky = 0, lamp = 0
        if (!pass) { ray.origin.set(px, py, pz); ray.direction.set(dx, dy, dz); const q = bvh.raycastFirst(ray, THREE.DoubleSide); T[slot][i] = q ? q.distance : 0; F[slot][i] = q ? q.faceIndex : -1 }
        const face = F[slot][i], dist = T[slot][i]
        if (face < 0) sky = dy > 0 ? 1.15 - .3 * dy : .34
        else { const al = A[face], e = face * 9; at.fromArray(P, e); b2.fromArray(P, e + 3).sub(at); c2.fromArray(P, e + 6).sub(at); n.crossVectors(b2, c2).normalize(); const facing = n.x * dx + n.y * dy + n.z * dz > 0; if (facing) { if (dist < .6 || dy > .3) back++; n.negate() } if (al < 0) lamp = facing ? 0 : 5; else if (pass) { lit(px + dx * dist, py + dy * dist, pz + dz * dist, n); sky = al * E[0]; lamp = al * E[1] } }
        o[0] += sky; o[1] += sky * dx; o[2] += sky * dy; o[3] += sky * dz; o[4] += lamp; o[5] += lamp * dx; o[6] += lamp * dy; o[7] += lamp * dz
      }
      for (let m = 0; m < 8; m++) o[m] /= RAYS
      if (!pass) { if (back > RAYS * .22) bad[k] = 1; ray.origin.set(px, py, pz); for (let d = 0; d < 3; d++) { ray.direction.set(+(d === 0), +(d === 1), +(d === 2)); const q = bvh.raycastFirst(ray, THREE.DoubleSide); if (q && q.distance < S) shut[k] |= 1 << d } }
      if (pass) for (let m = 0; m < 4; m++) o[4 + m] += keep[slot * 4 + m]
      else { const was = o.slice(4); for (const l of spots) { const lx = l.x - px, ly = l.y - py, lz = l.z - pz, d = Math.hypot(lx, ly, lz); if (d > 7 || ly < .02 || d < .05) continue; const cone = smooth(Math.cos(l.angle), Math.cos(l.angle * .25), ly / d); if (cone <= 0) continue
        ray.origin.set(px, py, pz); ray.direction.set(lx / d, ly / d, lz / d); const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (h && h.distance < d - .03) continue; const v = l.power * .42 * cone / Math.max(.25, d * d) / (4 * Math.PI); o[4] += v; o[5] += v * lx / d; o[6] += v * ly / d; o[7] += v * lz / d } for (let m = 0; m < 4; m++) keep[slot * 4 + m] = o[4 + m] - was[m] }
      next.set(o, k * 8)
    }
    parentPort.postMessage(1)
  })
}
