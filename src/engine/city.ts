import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Photo } from './photo'
import { SKY_GLSL, type Atmosphere } from './atmosphere'

/* Frame: x is metres east of the tower, y (map) is metres north, so three.js z = -y. */
interface Grid { x0: number; y0: number; step: number; w: number; h: number; g: number[] }
interface Road { c: string; n: string; l: number; b: number; t: number; y: number; o: number; p: number[] }
export interface Place { n: string; x: number; y: number; k: string; h?: number }
export interface Site {
  origin: { lat: number; lon: number }; box: { x0: number; x1: number; y0: number; y1: number }; osm: string; count: number
  stats: { total: number; tagged: number; levels: number; measured: number; estimated: number }
  roads: Road[]; rails: { b: number; p: number[] }[]; areas: { k: string; p: number[] }[]; trees: number[]; places: Place[]; tall: Place[]
  terrain: Grid; far: Grid; plot: number[]
}
interface MaskInfo { x0: number; y0: number; res: number; w: number; h: number }

THREE.ShaderChunk.fog_fragment = /* glsl */`#ifdef USE_FOG
  float fogFactor = 1.0 - exp(-fogDensity * vFogDepth);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const WIDTH: Record<string, number> = { motorway: 14.5, trunk: 14, primary: 13, secondary: 11, tertiary: 8.5, residential: 6, unclassified: 6, living_street: 4.5, motorway_link: 8, trunk_link: 7, primary_link: 7, secondary_link: 7 }
const MAJOR = /motorway|trunk|primary|secondary/
const NEAR = 760 // half size of the detailed ground patch

export class City {
  group = new THREE.Group()
  night = { value: 0 }; awake = { value: .4 }; wet = { value: 0 }; time = { value: 0 }; wave = { value: .7 }
  private skyline = { w: 0, h: 0, g: new Float32Array(0) }
  private dist = { w: 0, h: 0, d: new Float32Array(0) }
  private cars!: { mesh: THREE.InstancedMesh; lights: THREE.Points; list: { path: Path; s: number; v: number; lane: number }[] }
  private lampMats: THREE.ShaderMaterial[] = []
  photo!: Photo
  private constructor(public site: Site, private near: MaskInfo, private land: Uint8Array, private farInfo: MaskInfo, private landFar: Uint8Array, private atmo: Atmosphere, private lite: boolean) {}

  static async load(atmo: Atmosphere, lite: boolean, progress: (s: string) => void): Promise<City> {
    const bin = (f: string) => fetch(`/data/${f}`).then(r => { if (!r.ok) throw new Error(`Could not load ${f}`); return r.arrayBuffer() })
    const img = (f: string) => new THREE.ImageLoader().loadAsync(`/data/${f}`)
    progress('Loading the map')
    const [site, masks, land, landFar, buildings, s2, s2far] = await Promise.all([
      fetch('/data/site.json').then(r => r.json()) as Promise<Site>, fetch('/data/masks.json').then(r => r.json()), bin('land.bin'), bin('land-far.bin'), bin('buildings.bin'), img('s2-near.jpg'), img('s2-far.jpg'),
    ])
    const c = new City(site, masks.near, new Uint8Array(land), masks.far, new Uint8Array(landFar), atmo, lite)
    c.photo = new Photo(site.origin, site.box, lite)
    const breathe = () => new Promise(r => setTimeout(r, 0))
    c.buildDistance(); progress('Laying out streets and shoreline'); await breathe()
    c.buildGround(s2, s2far); await breathe()
    progress(`Raising ${site.count.toLocaleString('en-IN')} real buildings`); await breathe()
    c.buildBuildings(new Int16Array(buildings)); await breathe()
    progress('Building the Sea Link'); await breathe()
    const paths = c.buildBridges(); c.buildSeaLinkTowers(); c.buildLamps(paths); await breathe()
    progress('Planting trees'); await breathe()
    c.buildTrees(s2); c.buildTraffic(paths); c.buildWater()
    return c
  }

  // ------------------------------------------------------------------ height and land queries
  isLand(x: number, y: number) { const m = this.near, i = ((x - m.x0) / m.res) | 0, j = ((y - m.y0) / m.res) | 0; return i >= 0 && j >= 0 && i < m.w && j < m.h && this.land[j * m.w + i] > 0 }
  private grid(t: Grid, x: number, y: number) {
    const fx = Math.min(t.w - 1.001, Math.max(0, (x - t.x0) / t.step)), fy = Math.min(t.h - 1.001, Math.max(0, (y - t.y0) / t.step)), i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, k = j * t.w + i
    return (t.g[k] * (1 - a) + t.g[k + 1] * a) * (1 - b) + (t.g[k + t.w] * (1 - a) + t.g[k + t.w + 1] * a) * b
  }
  ground(x: number, y: number) { return 2.6 + Math.max(0, this.grid(this.site.terrain, x, y) - 2) }
  /** Metres to the nearest land, 0 on land. */
  offshore(x: number, y: number) { const b = this.site.box, i = Math.floor((x - b.x0) / 40), j = Math.floor((y - b.y0) / 40); return i < 0 || j < 0 || i >= this.dist.w || j >= this.dist.h ? 0 : this.dist.d[j * this.dist.w + i] * 40 }
  private buildDistance() {
    const b = this.site.box, w = Math.ceil((b.x1 - b.x0) / 40), h = Math.ceil((b.y1 - b.y0) / 40), d = new Float32Array(w * h).fill(1e6)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (this.isLand(b.x0 + i * 40 + 20, b.y0 + j * 40 + 20)) d[j * w + i] = 0
    const rel = (k: number, n: number, c: number) => { if (d[n] + c < d[k]) d[k] = d[n] + c }
    for (let j = 1; j < h; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; rel(k, k - 1, 1); rel(k, k - w, 1); rel(k, k - w - 1, 1.41); rel(k, k - w + 1, 1.41) }
    for (let j = h - 2; j >= 0; j--) for (let i = w - 2; i > 0; i--) { const k = j * w + i; rel(k, k + 1, 1); rel(k, k + w, 1); rel(k, k + w + 1, 1.41); rel(k, k + w - 1, 1.41) }
    this.dist = { w, h, d }
  }

  /** True when nothing on the skyline map blocks the straight line between two points. */
  sees(ex: number, ey: number, ez: number, tx: number, ty: number, tz: number) {
    const b = this.site.box, D = Math.hypot(tx - ex, ty - ey), n = Math.ceil(D / 10), s = this.skyline
    for (let i = 5; i < n - 7; i++) {
      const t = i / n, x = ex + (tx - ex) * t, y = ey + (ty - ey) * t, gi = ((x - b.x0) / 10) | 0, gj = ((y - b.y0) / 10) | 0
      if (gi >= 0 && gj >= 0 && gi < s.w && gj < s.h && s.g[gj * s.w + gi] > ez + (tz - ez) * t) return false
    }
    return true
  }

  // ------------------------------------------------------------------ ground
  private maskTexture(info: MaskInfo, src: Uint8Array) {
    // one blur pass turns the stepped 5 m mask into a smooth shoreline once it is thresholded
    const { w, h } = info, a = new Uint8Array(w * h)
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; a[k] = (src[k] * 4 + (src[k - 1] + src[k + 1] + src[k - w] + src[k + w]) * 2 + src[k - w - 1] + src[k - w + 1] + src[k + w - 1] + src[k + w + 1]) / 16 }
    const t = new THREE.DataTexture(a, w, h, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t
  }
  private maskNear!: THREE.DataTexture
  private maskFar!: THREE.DataTexture
  private paint(x0: number, y0: number, x1: number, y1: number, scale: number, detail: boolean, s2: HTMLImageElement) {
    const cv = document.createElement('canvas'); cv.width = Math.round((x1 - x0) * scale); cv.height = Math.round((y1 - y0) * scale)
    const c = cv.getContext('2d')!, b = this.site.box, iw = s2.width / (b.x1 - b.x0), ih = s2.height / (b.y1 - b.y0)
    c.filter = 'brightness(1.75) saturate(.85) contrast(.9)'
    c.drawImage(s2, (x0 - b.x0) * iw, (b.y1 - y1) * ih, (x1 - x0) * iw, (y1 - y0) * ih, 0, 0, cv.width, cv.height); c.filter = 'none'
    c.setTransform(scale, 0, 0, -scale, -x0 * scale, y1 * scale); c.lineJoin = c.lineCap = 'round'
    const trace = (p: number[], close: boolean) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); if (close) c.closePath() }
    const hits = (p: number[]) => { let a = 1e9, d = -1e9, e = 1e9, f = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); d = Math.max(d, p[i]); e = Math.min(e, p[i + 1]); f = Math.max(f, p[i + 1]) } return d > x0 && a < x1 && f > y0 && e < y1 }
    const FILL: Record<string, string> = { park: 'rgba(98,124,66,.8)', wood: 'rgba(62,88,44,.9)', sand: '#cdb68f', pitch: 'rgba(150,132,86,.85)', dirt: 'rgba(160,136,104,.7)', pier: '#a19b90', rail: 'rgba(112,102,92,.8)', water: '#40585a' }
    for (const a of this.site.areas) if (hits(a.p)) { trace(a.p, true); c.fillStyle = FILL[a.k]; c.fill() }
    if (detail) { const r = rng(5); for (let i = 0; i < 26000; i++) { c.fillStyle = r() > .5 ? 'rgba(255,246,225,.05)' : 'rgba(40,34,26,.06)'; const s = .4 + r() * 3; c.fillRect(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), s, s) } }
    for (const r of this.site.rails) if (!r.b && hits(r.p)) { trace(r.p, false); c.strokeStyle = '#6d6258'; c.lineWidth = 3.6; c.stroke(); c.strokeStyle = '#a5a09a'; c.lineWidth = .5; c.stroke() }
    const roads = this.site.roads.filter(r => !r.b && !r.t && hits(r.p)); const wd = (r: Road) => Math.max(WIDTH[r.c] ?? 6, r.l * 3.3)
    if (detail) for (const r of roads) { trace(r.p, false); c.strokeStyle = '#a9a297'; c.lineWidth = wd(r) + 4; c.stroke(); c.strokeStyle = '#8b857b'; c.lineWidth = wd(r) + .6; c.stroke() }
    for (const r of roads) { trace(r.p, false); c.strokeStyle = MAJOR.test(r.c) ? '#4d4e51' : '#5b5a59'; c.lineWidth = wd(r); c.stroke() }
    if (detail) { c.lineCap = 'butt'; for (const r of roads) if (/primary|secondary|tertiary|motorway|trunk/.test(r.c)) { trace(r.p, false); c.strokeStyle = 'rgba(240,238,228,.8)'; c.lineWidth = .22; c.setLineDash([3, 5]); c.stroke(); c.setLineDash([]) } }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t
  }
  private glowTexture() {
    const b = this.site.box, s = .25, cv = document.createElement('canvas'); cv.width = (b.x1 - b.x0) * s; cv.height = (b.y1 - b.y0) * s
    const c = cv.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.setTransform(s, 0, 0, -s, -b.x0 * s, b.y1 * s); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'
    for (const r of this.site.roads) if (!r.t) { const m = MAJOR.test(r.c); c.beginPath(); for (let i = 0; i < r.p.length; i += 2) c.lineTo(r.p[i], r.p[i + 1]); for (const [w, a] of m ? [[52, .1], [30, .16], [14, .24]] : [[24, .07], [12, .14]]) { c.lineWidth = w; c.strokeStyle = `rgba(255,${m ? 186 : 170},${m ? 112 : 92},${a})`; c.stroke() } }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t
  }
  private buildGround(s2: HTMLImageElement, s2far: HTMLImageElement) {
    const b = this.site.box; this.maskNear = this.maskTexture(this.near, this.land); this.maskFar = this.maskTexture(this.farInfo, this.landFar)
    const wide = this.paint(b.x0, b.y0, b.x1, b.y1, .4, false, s2), close = this.paint(-NEAR, -NEAR, NEAR, NEAR, 4096 / (NEAR * 2), true, s2), glow = this.glowTexture()
    const mat = new THREE.MeshStandardMaterial({ roughness: .95, envMapIntensity: .8 })
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tWide: { value: wide }, tClose: { value: close }, tGlow: { value: glow }, tMask: { value: this.maskNear }, uBox: { value: new THREE.Vector4(b.x0, b.y0, b.x1, b.y1) }, uNight: this.night, uWet: this.wet }, this.photo.uniforms)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=vec2(position.x,-position.z);')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vM;uniform sampler2D tWide,tClose,tGlow,tMask;uniform vec4 uBox;uniform float uNight,uWet;float shore;${Photo.glsl}`)
        .replace('#include <map_fragment>', `vec2 uv0=(vM-uBox.xy)/(uBox.zw-uBox.xy);shore=texture2D(tMask,uv0).r;if(shore<.5)discard;
vec3 g=texture2D(tWide,uv0).rgb;vec2 q=vM/${(NEAR * 2).toFixed(1)}+.5;float e=max(abs(q.x-.5),abs(q.y-.5));if(e<.5)g=mix(texture2D(tClose,q).rgb,g,smoothstep(.44,.5,e));
vec4 ph=photo(vM);g=mix(g,ph.rgb*1.2,ph.a);g=mix(vec3(.16,.14,.12),g,smoothstep(.5,.85,shore));diffuseColor.rgb=g*mix(1.,.58,uWet);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.28,uWet*.85);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=texture2D(tGlow,uv0).rgb*(g*1.6+.05)*uNight*1.1*(1.+uWet*.5);')
    }
    const st = this.lite ? 50 : 25, w = Math.round((b.x1 - b.x0) / st), h = Math.round((b.y1 - b.y0) / st), geo = new THREE.PlaneGeometry(b.x1 - b.x0, b.y1 - b.y0, w, h); geo.rotateX(-Math.PI / 2); geo.translate((b.x0 + b.x1) / 2, 0, -(b.y0 + b.y1) / 2)
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.ground(p.getX(i), -p.getZ(i))); geo.computeVertexNormals()
    const g = new THREE.Mesh(geo, mat); g.receiveShadow = true; this.group.add(g)

    // everything beyond the detailed map: real relief and imagery out to the hills behind Thane
    const F = this.site.far, fx1 = F.x0 + (F.w - 1) * F.step, fy1 = F.y0 + (F.h - 1) * F.step, fg = new THREE.PlaneGeometry(fx1 - F.x0, fy1 - F.y0, F.w - 1, F.h - 1); fg.rotateX(-Math.PI / 2); fg.translate((F.x0 + fx1) / 2, 0, -(F.y0 + fy1) / 2)
    const q = fg.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, 3 + this.grid(F, q.getX(i), -q.getZ(i))); fg.computeVertexNormals()
    const tf = new THREE.Texture(s2far); tf.colorSpace = THREE.SRGBColorSpace; tf.needsUpdate = true
    const fm = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .8 })
    fm.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tFar: { value: tf }, tMask: { value: this.maskFar }, uBox: { value: new THREE.Vector4(b.x0, b.y0, b.x1, b.y1) }, uFar: { value: new THREE.Vector4(-14000, -19000, 28000, 33000) } })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=vec2(position.x,-position.z);')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vM;uniform sampler2D tFar,tMask;uniform vec4 uBox,uFar;')
        .replace('#include <map_fragment>', 'if(vM.x>uBox.x&&vM.x<uBox.z&&vM.y>uBox.y&&vM.y<uBox.w)discard;vec2 u=(vM-uFar.xy)/(uFar.zw-uFar.xy);if(texture2D(tMask,u).r<.5)discard;diffuseColor.rgb=texture2D(tFar,u).rgb*1.9;')
    }
    this.group.add(new THREE.Mesh(fg, fm))
  }

  // ------------------------------------------------------------------ buildings
  private buildBuildings(d: Int16Array) {
    const n = this.site.count, b = this.site.box, CELL = 1400, chunks = new Map<string, { p: number[]; n: number[]; f: number[]; i: number[] }>()
    const s = this.skyline = { w: Math.ceil((b.x1 - b.x0) / 10), h: Math.ceil((b.y1 - b.y0) / 10), g: new Float32Array(0) }; s.g = new Float32Array(s.w * s.h)
    const tanks: number[] = [], beacons: number[] = [], rand = rng(11); let o = n * 4
    for (let k = 0; k < n; k++) {
      const cnt = d[k * 4], h = d[k * 4 + 1] / 10, kind = d[k * 4 + 3], ring: THREE.Vector2[] = []; let cx = 0, cy = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
      for (let i = 0; i < cnt; i++, o += 2) { const x = d[o] / 4, y = d[o + 1] / 4; ring.push(new THREE.Vector2(x, y)); cx += x / cnt; cy += y / cnt; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
      const base = this.ground(cx, cy), top = base + h, seed = rand(), key = `${Math.floor(cx / CELL)},${Math.floor(cy / CELL)}`
      let c = chunks.get(key); if (!c) chunks.set(key, c = { p: [], n: [], f: [], i: [] })
      const extrude = (r: THREE.Vector2[], lo: number, hi: number, kd: number) => {
        let u = 0
        for (let i = 0; i < r.length; i++) {
          const A = r[i], B = r[(i + 1) % r.length], L = A.distanceTo(B); if (L < .05) continue
          const nx = (B.y - A.y) / L, ny = -(B.x - A.x) / L, v = c.p.length / 3
          c.p.push(A.x, lo, -A.y, B.x, lo, -B.y, B.x, hi, -B.y, A.x, hi, -A.y); for (let q = 0; q < 4; q++) c.n.push(nx, 0, -ny)
          c.f.push(u, lo - base, seed + kd, h, u + L, lo - base, seed + kd, h, u + L, hi - base, seed + kd, h, u, hi - base, seed + kd, h); c.i.push(v, v + 1, v + 2, v, v + 2, v + 3); u += L
        }
        const v = c.p.length / 3; for (const q of r) { c.p.push(q.x, hi, -q.y); c.n.push(0, 1, 0); c.f.push(q.x, q.y, seed + kd, h) }
        for (const t of THREE.ShapeUtils.triangulateShape(r, [])) c.i.push(v + t[0], v + t[1], v + t[2])
      }
      extrude(ring, base - 5, top, kind)
      const area = Math.abs(THREE.ShapeUtils.area(ring)), near = Math.hypot(cx, cy) < 2600
      if (h > 22 && area > 120) extrude(ring.map(q => new THREE.Vector2(cx + (q.x - cx) * .38, cy + (q.y - cy) * .38)), top, top + (h > 90 ? 9 : 3.6), kind)
      if (near && area > 90 && h > 8 && h < 90) for (let i = 0, m = area > 350 ? 3 : 1; i < m; i++) tanks.push(cx + (rand() - .5) * (x1 - x0) * .4, top, cy + (rand() - .5) * (y1 - y0) * .4)
      if (h > 95) beacons.push(cx, top + 10, -cy)
      for (let y = Math.floor((y0 - b.y0) / 10); y <= (y1 - b.y0) / 10; y++) for (let x = Math.floor((x0 - b.x0) / 10); x <= (x1 - b.x0) / 10; x++) {
        if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue
        const px = b.x0 + x * 10 + 5, py = b.y0 + y * 10 + 5; let ins = false
        for (let i = 0, j = cnt - 1; i < cnt; j = i++) if ((ring[i].y > py) !== (ring[j].y > py) && px < (ring[j].x - ring[i].x) * (py - ring[i].y) / (ring[j].y - ring[i].y) + ring[i].x) ins = !ins
        if (ins) s.g[y * s.w + x] = Math.max(s.g[y * s.w + x], top)
      }
    }
    const mat = this.facade()
    for (const c of chunks.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('normal', new THREE.Int8BufferAttribute(new Int8Array(c.n.map(v => Math.round(v * 127))), 3, true)); g.setAttribute('aF', new THREE.Float32BufferAttribute(c.f, 4)); g.setIndex(c.i)
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.group.add(m)
    }
    // rooftop water tanks, on nearly every Mumbai building
    const tg = new THREE.CylinderGeometry(.95, 1, 1.9, this.lite ? 5 : 10); tg.translate(0, 1.5, 0); const tm = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ roughness: .7 }), tanks.length / 3), M = new THREE.Matrix4(), col = new THREE.Color()
    for (let i = 0; i < tanks.length / 3; i++) { tm.setMatrixAt(i, M.makeTranslation(tanks[i * 3], tanks[i * 3 + 1], -tanks[i * 3 + 2])); tm.setColorAt(i, col.set(i % 4 === 0 ? 0xd8d4c8 : 0x1c1c1e)) }
    this.group.add(tm)
    this.points(beacons, i => [1, .08, .04, 9 + (i % 3)], true)
  }
  private facade() {
    const m = new THREE.MeshStandardMaterial({ roughness: .85, envMapIntensity: .85 })
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uNight: this.night, uWet: this.wet, uAwake: this.awake }, this.photo.uniforms)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aF;varying vec4 vF;varying float vUp;varying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aF;vUp=normal.y;vM=vec2(position.x,-position.z);')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vF;varying float vUp;varying vec2 vM;uniform float uNight,uWet,uAwake;float gWin,gLit;${Photo.glsl}
float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float nn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float band(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}`)
        .replace('#include <map_fragment>', `
float kind=floor(vF.z+.0001),sd=fract(vF.z),H=vF.w;gWin=0.;gLit=0.;vec3 wall;
float a=hh(vec2(sd*91.7,3.1)),bb=hh(vec2(sd*17.3,8.2));
wall=a<.3?vec3(.72,.66,.55):a<.5?vec3(.74,.72,.67):a<.62?vec3(.66,.56,.42):a<.72?vec3(.62,.47,.40):a<.82?vec3(.52,.57,.58):a<.92?vec3(.70,.62,.44):vec3(.50,.44,.38);
if(H>45.)wall=mix(wall,vec3(.74,.73,.71),.72);wall*=.72+.28*bb;
if(vUp>.5){
  float r=hh(vec2(sd*53.,1.7));vec3 roof=mix(vec3(.42,.40,.37),vec3(.56,.53,.48),r);
  if(H<9.5&&kind<1.5)roof=r<.12?vec3(.12,.25,.38):r<.5?vec3(.40,.39,.37):r<.75?vec3(.34,.22,.16):vec3(.48,.46,.43);
  roof*=.75+.35*nn(vF.xy*.35);vec4 ph=photo(vM);diffuseColor.rgb=mix(roof,ph.rgb*1.25,ph.a)*mix(1.,.6,uWet);
}else{
  bool glass=kind>2.5||(H>70.&&bb>.62);float fh=3.3,bw=glass?1.6:2.6+1.6*a;
  vec2 g=vec2(vF.x/bw,vF.y/fh),c=floor(g),f=fract(g),w=fwidth(g)*.75;float far=smoothstep(.35,.9,max(w.x,w.y));
  float win=glass?band(f.x,.05,.95,w.x)*band(f.y,.16,.96,w.y):band(f.x,.2,.8,w.x)*band(f.y,.3,.8,w.y);
  float mean=glass?.7:.3;win=mix(win,mean,far);if(vF.y>H-1.1||kind==1.)win*=.0;
  float slab=(1.-band(f.y,.07,1.2,w.y))*(1.-far);
  float stain=nn(vec2(vF.x*.7,vF.y*.09+sd*40.))*.5+nn(vec2(vF.x*2.3,vF.y*.3))*.25;
  vec3 col=wall*(1.-.42*stain*(H<60.?1.:.35));col*=1.-.16*slab;
  if(!glass&&bb<.45)col=mix(col,col*.62,band(fract(g.x*.25),.0,.26,w.x)*(1.-far));
  vec3 pane=glass?vec3(.055,.085,.10):vec3(.045,.05,.055);
  if(!glass){float inset=win*(1.-far);pane=mix(pane,vec3(.012),inset*max(smoothstep(.66,.8,f.y),smoothstep(.3,.2,f.x)));pane+=vec3(.05,.07,.08)*inset*smoothstep(.62,.3,f.y);
    float ledge=band(f.x,.14,.86,w.x)*band(f.y,.80,.87,w.y)*(1.-far);col=mix(col,wall*1.12,ledge);col*=1.-.38*band(f.x,.14,.86,w.x)*band(f.y,.2,.29,w.y)*(1.-far);
    float ac=step(.66,hh(c+sd*13.))*band(f.x,.32,.66,w.x)*band(f.y,.08,.24,w.y)*(1.-far)*step(1.,c.y);col=mix(col,vec3(.62,.61,.58)*(.8+.2*step(.5,fract(f.x*22.))),ac);}
  diffuseColor.rgb=mix(col,pane,win)*mix(1.,.72,uWet*(1.-win));gWin=win;
  float id=hh(c+sd*77.),on=step(id,uAwake);gLit=mix(win*on,mean*uAwake*.62,far)*(.45+.9*hh(c*1.7+sd*9.));
  vec3 lamp=mix(vec3(1.,.66,.34),vec3(.86,.93,1.),step(.68,hh(c+sd*31.)));
  totalEmissiveRadiance+=lamp*gLit*uNight*.95;
  totalEmissiveRadiance+=vec3(1.,.62,.3)*col*uNight*.22*exp(-max(vF.y,0.)/7.);
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(roughness,.45,uWet*.6),.16,gWin);')
    }
    return m
  }

  // ------------------------------------------------------------------ points of light
  private points(pos: number[], look: (i: number) => [number, number, number, number], blink = false) {
    const n = pos.length / 3, c = new Float32Array(n * 4); for (let i = 0; i < n; i++) c.set(look(i), i * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 4))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: this.night, uTime: this.time, uFog: { value: .0001 }, uPx: { value: 900 }, uBlink: { value: blink ? 1 : 0 } },
      vertexShader: `attribute vec4 aC;varying vec4 vC;uniform float uNight,uTime,uFog,uPx,uBlink;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;float d=-p.z,s=aC.w*uPx/d;float k=clamp(s/1.6,0.,1.);gl_PointSize=clamp(s,1.6,46.);
        vC=vec4(aC.rgb,uNight*k*exp(-uFog*d)*mix(1.,smoothstep(.0,.3,sin(uTime*2.4+position.x)),uBlink));if(uNight<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
      fragmentShader: 'varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*7.)*1.5+exp(-r*2.6)*.22*(1.-r);if(r>1.)discard;gl_FragColor=vec4(vC.rgb*vC.a*max(a,0.),1.);}',
    })
    this.lampMats.push(m); const p = new THREE.Points(g, m); p.frustumCulled = false; this.group.add(p); return p
  }
  private buildLamps(paths: Path[]) {
    const pos: number[] = [], cool: boolean[] = [], add = (p: Path, step: number, off: number, h: number, c: boolean) => { for (let s = step / 2; s < p.len; s += step) { const q = p.at(s, off); if (!this.near || Math.abs(q.x) > 6000) continue; pos.push(q.x, q.h + h, -q.y); cool.push(c) } }
    for (const p of paths) add(p, MAJOR.test(p.kind) ? 34 : 48, (p.width / 2) * (p.id % 2 ? 1 : -1), 8, p.bridge || p.id % 3 === 0)
    this.points(pos, i => cool[i] ? [.95, .92, .82, 1.5] : [1, .64, .3, 1.5])
    // glow of the wider city, thrown at random on real land beyond the detailed map
    const r = rng(77), f: number[] = [], b = this.site.box, I = this.farInfo
    while (f.length < 9000 * 3) { const x = -9000 + r() * 34000, y = -11000 + r() * 36000; if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) continue; if (!this.landFar[(((y - I.y0) / I.res) | 0) * I.w + (((x - I.x0) / I.res) | 0)] || this.grid(this.site.far, x, y) > 70) continue; f.push(x, 8 + r() * r() * 90, -y) }
    this.points(f, i => i % 4 ? [1, .7, .4, 5] : [.85, .92, 1, 5])
  }

  // ------------------------------------------------------------------ roads as paths, bridges as solids
  private buildBridges(): Path[] {
    const key = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`, ends = new Map<string, number>()
    for (const r of this.site.roads) if (r.b) for (const i of [0, r.p.length - 2]) { const k = key(r.p[i], r.p[i + 1]); ends.set(k, (ends.get(k) ?? 0) + 1) }
    const paths: Path[] = [], P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], piers: number[] = []
    this.site.roads.forEach((r, id) => {
      if (r.t) return; const width = Math.max(WIDTH[r.c] ?? 6, r.l * 3.3)
      const lift = r.b ? [ends.get(key(r.p[0], r.p[1]))! > 1, ends.get(key(r.p[r.p.length - 2], r.p[r.p.length - 1]))! > 1] : null
      const path = new Path(id, r.c, width, r.p, !!r.b, r.o, (x, y, s, len) => {
        const g = this.ground(x, y); if (!lift) return g + .05
        const off = this.offshore(x, y), over = off > 0 ? 9 + 13 * sm(20, 420, off) : g + 5.5 + Math.max(0, r.y - 1) * 5
        const ramp = Math.min(lift[0] ? 1 : sm(0, 110, s), lift[1] ? 1 : sm(0, 110, len - s)); return g * (1 - ramp) + Math.max(over, g + .3) * ramp
      })
      paths.push(path); if (!r.b) return
      let first = true; const step = 12, n = Math.max(1, Math.ceil(path.len / step)), hw = width / 2 + .6
      for (let k = 0; k <= n; k++) {
        const s = path.len * k / n, L = path.at(s, -hw), R = path.at(s, hw), v = P.length / 3, h = L.h, nx = (R.x - L.x) / (hw * 2), ny = (R.y - L.y) / (hw * 2)
        const put = (q: { x: number; y: number }, y: number, a: number, b: number, c: number, u: number) => { P.push(q.x, y, -q.y); N.push(a, b, c); U.push(u, s) }
        put(L, h, 0, 1, 0, -hw); put(R, h, 0, 1, 0, hw); put(L, h + 1, -nx, 0, ny, 99); put(L, h - 2, -nx, 0, ny, 99); put(R, h + 1, nx, 0, -ny, 99); put(R, h - 2, nx, 0, -ny, 99); put(L, h - 2, 0, -1, 0, 99); put(R, h - 2, 0, -1, 0, 99)
        if (!first) { const a = v - 8; I.push(a, a + 1, v + 1, a, v + 1, v, a + 2, v + 2, v + 3, a + 2, v + 3, a + 3, a + 4, a + 5, v + 5, a + 4, v + 5, v + 4, a + 6, v + 6, v + 7, a + 6, v + 7, a + 7) } first = false
      }
      for (let s = 22; s < path.len - 10; s += 46) { const q = path.at(s, 0), g = this.offshore(q.x, q.y) > 0 ? -2 : this.ground(q.x, q.y); if (q.h - g > 4) piers.push(q.x, g, q.y, q.h - g - 1.9, q.a, Math.min(width * .55, 7)) }
    })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
    const m = new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide })
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uNight: this.night, uWet: this.wet })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aU;varying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=aU;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;uniform float uNight,uWet;')
        .replace('#include <map_fragment>', `vec3 c=vec3(.60,.585,.55);if(vU.x<50.){float l=abs(fract(vU.x/3.5+.5)-.5)*3.5,w=fwidth(vU.x);c=mix(vec3(.105,.105,.11),vec3(.8),(1.-smoothstep(.08,.08+w,l))*step(.55,fract(vU.y/9.))*clamp(.2/w,0.,1.));}diffuseColor.rgb=c*mix(1.,.65,uWet);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.3,uWet);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.78,.5)*c*uNight*.5*(.55+.45*cos(vU.y*.185));')
    }
    const deck = new THREE.Mesh(g, m); deck.castShadow = deck.receiveShadow = true; this.group.add(deck)
    const pg = new THREE.BoxGeometry(1, 1, 1); pg.translate(0, .5, 0); const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0xa8a297, roughness: .9 }), piers.length / 6), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0)
    for (let i = 0; i < piers.length; i += 6) pm.setMatrixAt(i / 6, M.compose(new THREE.Vector3(piers[i], piers[i + 1], -piers[i + 2]), Q.setFromAxisAngle(Y, piers[i + 4]), new THREE.Vector3(2.4, piers[i + 3], piers[i + 5])))
    this.group.add(pm); return paths
  }
  /** Bandra-Worli Sea Link pylons. Positions were read off the Sentinel-2 image, where the cabled spans show clearly. */
  private buildSeaLinkTowers() {
    const conc = new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: .7 }), geos: THREE.BufferGeometry[] = [], cable: number[] = [], up = new THREE.Vector3(0, 1, 0)
    conc.onBeforeCompile = s => { s.uniforms.uNight = this.night; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(.95,.85,.7)*uNight*.32;') }
    const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, w2: number) => { const L = a.distanceTo(b), g = new THREE.CylinderGeometry(w2, w, L, 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); geos.push(g) }
    const deckY = 22, make = (x: number, y: number, dx: number, dy: number, H: number, reach: number, n: number) => {
      for (const side of [-1, 1]) {
        // each carriageway hangs from its own pylon, whose legs lean together above the road
        const cx = x + dy * side * 13, cy = y - dx * side * 13, V = (o: number, h: number, s = 0) => new THREE.Vector3(cx + dy * o + dx * s, h, -(cy - dx * o + dy * s))
        beam(V(-13, -2), V(-3, H * .62), 3, 2.2); beam(V(13, -2), V(3, H * .62), 3, 2.2); beam(V(-3, H * .6), V(-1.4, H), 2.2, 1.3); beam(V(3, H * .6), V(1.4, H), 2.2, 1.3); beam(V(-9.6, deckY - 3), V(9.6, deckY - 3), 1.6, 1.6)
        for (let i = 1; i <= n; i++) for (const d of [-1, 1]) for (const e of [-1, 1]) { const a = V(0, H * (.64 + .33 * i / n)), b = V(e * 7.6, deckY + .5, d * reach * i / n); cable.push(a.x, a.y, a.z, b.x, b.y, b.z) }
      }
    }
    const u = (x0: number, y0: number, x1: number, y1: number) => { const L = Math.hypot(x1 - x0, y1 - y0); return [(x1 - x0) / L, (y1 - y0) / L] as const }
    const [ax, ay] = u(-94, 1500, 88, 2250); make(25, 2005, ax, ay, 126, 235, 16)
    const [bx, by] = u(-275, 774, -95, 1500); make(-155, 1258, bx, by, 57, 68, 8); make(-119, 1408, bx, by, 57, 68, 8)
    const m = new THREE.Mesh(mergeGeometries(geos), conc); m.castShadow = true; this.group.add(m)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3)); this.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb9b6ad, transparent: true, opacity: .55 })))
  }

  // ------------------------------------------------------------------ trees: mapped ones, parks, and green satellite pixels
  private buildTrees(s2: HTMLImageElement) {
    const b = this.site.box, r = rng(3), spots: number[] = [], s = this.skyline
    const free = (x: number, y: number) => { const i = ((x - b.x0) / 10) | 0, j = ((y - b.y0) / 10) | 0; return i >= 0 && j >= 0 && i < s.w && j < s.h && s.g[j * s.w + i] === 0 && Math.hypot(x, y) > 66 && this.isLand(x, y) }
    const road = new Set<string>(); for (const q of this.site.roads) if (!q.t) for (let i = 2; i < q.p.length; i += 2) { const L = Math.hypot(q.p[i] - q.p[i - 2], q.p[i + 1] - q.p[i - 1]); for (let t = 0; t <= L; t += 4) road.add(`${Math.round((q.p[i - 2] + (q.p[i] - q.p[i - 2]) * t / L) / 6)},${Math.round((q.p[i - 1] + (q.p[i + 1] - q.p[i - 1]) * t / L) / 6)}`) }
    for (let i = 0; i < this.site.trees.length; i += 2) { const x = this.site.trees[i], y = this.site.trees[i + 1]; if (Math.hypot(x, y) > 66) spots.push(x, y) }
    const cv = document.createElement('canvas'); cv.width = s2.width; cv.height = s2.height; const c = cv.getContext('2d', { willReadFrequently: true })!; c.drawImage(s2, 0, 0); const d = c.getImageData(0, 0, cv.width, cv.height).data, px = (b.x1 - b.x0) / cv.width, py = (b.y1 - b.y0) / cv.height
    for (let j = 0; j < cv.height; j += 2) for (let i = 0; i < cv.width; i += 2) {
      const k = (j * cv.width + i) * 4, R = d[k], G = d[k + 1], B = d[k + 2], green = (G - R) / (G + R + 1) + (G - B) / (G + B + 1) * .5; if (green < .045 || G > 118) continue
      const x = b.x0 + (i + r() * 2) * px, y = b.y1 - (j + r() * 2) * py, D = Math.hypot(x, y); if (this.lite && D > 2600 && (i + j) % 3) continue; if (r() > Math.min(1, green * 7) * (D < 1500 ? 1 : D < 3000 ? .55 : .28)) continue
      if (free(x, y) && !road.has(`${Math.round(x / 6)},${Math.round(y / 6)}`)) spots.push(x, y)
    }
    const crown = (detail: number, blobs: number[][]) => mergeGeometries(blobs.map(([x, y, z, q]) => { let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(q, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = .8 + r() * .42; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .82, p.getZ(i) * f) } g.translate(x, y, z); g.computeVertexNormals(); return g }))
    const rich = crown(this.lite ? 0 : 1, [[0, 6.6, 0, 2.7], [1.9, 5.6, .7, 2], [-1.6, 5.8, 1.2, 2.1], [.3, 5.4, -1.9, 2]]), plain = crown(this.lite ? 0 : 1, [[0, 6, 0, 3.4]]), trunk = new THREE.CylinderGeometry(.16, .3, 5, 6); trunk.translate(0, 2.5, 0)
    const leaf = new THREE.MeshStandardMaterial({ roughness: .9, envMapIntensity: .7 }); leaf.onBeforeCompile = q => {
      Object.assign(q.uniforms, { uTime: this.time, uNight: this.night })
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;uniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;transformed.x+=sin(uTime*1.7+instanceMatrix[3].x)*.012*position.y;')
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;uniform float uNight;float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}').replace('#include <map_fragment>', 'float lf=h3(floor(vL*3.2));diffuseColor.rgb*=(.55+.75*lf)*mix(.5,1.15,smoothstep(3.6,8.6,vL.y));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.7,.4)*uNight*.10;')
    }
    const nearT: number[] = [], farT: number[] = []; for (let i = 0; i < spots.length; i += 2) (Math.hypot(spots[i], spots[i + 1]) < 900 ? nearT : farT).push(spots[i], spots[i + 1])
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), col = new THREE.Color()
    const put = (g: THREE.BufferGeometry, m: THREE.Material, l: number[], leafy: boolean) => { const q = new THREE.InstancedMesh(g, m, l.length / 2), z = rng(9); for (let i = 0; i < l.length; i += 2) { const k = .75 + z() * .8, a = z(); q.setMatrixAt(i / 2, M.compose(new THREE.Vector3(l[i], this.ground(l[i], l[i + 1]) - .1, -l[i + 1]), Q.setFromAxisAngle(Y, a * 6.3), S.set(k, k * (.85 + a * .4), k))); if (leafy) q.setColorAt(i / 2, col.setHSL(.23 + a * .07, .38 + z() * .14, .15 + z() * .07)) } q.castShadow = leafy; this.group.add(q) }
    put(rich, leaf, nearT, true); put(trunk, new THREE.MeshStandardMaterial({ color: 0x4d3b2a, roughness: 1 }), nearT, false); put(plain, leaf, farT, true)
  }

  // ------------------------------------------------------------------ traffic (illustrative, on the real road lines)
  private buildTraffic(paths: Path[]) {
    const r = rng(21), pool = paths.filter(p => MAJOR.test(p.kind) && p.len > 120 && Math.hypot(p.pts[0], p.pts[1]) < 3600), total = pool.reduce((s, p) => s + p.len, 0), list: City['cars']['list'] = [], N = this.lite ? 520 : 900
    for (const p of pool) for (let i = 0, n = Math.round(p.len / total * N + r() * .6); i < n; i++) list.push({ path: p, s: r() * p.len, v: (/motorway/.test(p.kind) ? 17 : 8) * (.75 + r() * .5), lane: r() })
    const body = new THREE.BoxGeometry(1.75, .75, 4); body.translate(0, .7, 0); const cab = new THREE.BoxGeometry(1.5, .6, 2.1); cab.translate(0, 1.35, -.15)
    const mesh = new THREE.InstancedMesh(mergeGeometries([body, cab]), new THREE.MeshStandardMaterial({ roughness: .3, metalness: .3 }), list.length), col = new THREE.Color(), hues = [0xe8e8e6, 0xf2f1ee, 0x9a9c9f, 0x232427, 0x7a1f1c, 0x1f3557, 0xd8a21b]
    list.forEach((_, i) => mesh.setColorAt(i, col.set(hues[(r() * hues.length) | 0]))); mesh.frustumCulled = false; this.group.add(mesh)
    const lights = this.points(new Array(list.length * 6).fill(0), i => i % 2 ? [1, .07, .04, 1.1] : [1, .95, .82, 1.9]); this.cars = { mesh, lights, list }
  }
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private Y = new THREE.Vector3(0, 1, 0); private V = new THREE.Vector3(); private S = new THREE.Vector3()
  update(dt: number, time: number) {
    this.night.value = this.atmo.night; this.time.value = time; this.wet.value = this.atmo.air.rain > .05 ? Math.min(1, .5 + this.atmo.air.rain) : Math.max(0, this.wet.value - dt * .1); this.wave.value = this.atmo.air.wave
    for (const m of this.lampMats) m.uniforms.uFog.value = this.atmo.fogDensity * .8
    const { mesh, lights, list } = this.cars, L = lights.geometry.attributes.position as THREE.BufferAttribute, slow = 1 - this.atmo.air.rain * .35
    list.forEach((c, i) => {
      c.s += c.v * slow * dt; if (c.s > c.path.len) c.s -= c.path.len
      // India drives on the left
      const w = c.path.width / 2 - 1.4, back = !c.path.oneway && i % 2 === 1, s = back ? c.path.len - c.s : c.s, off = c.path.oneway ? (c.lane * 2 - 1) * w : -(1.2 + c.lane * (w - 1)) * (back ? -1 : 1), q = c.path.at(s, off), a = q.a + (back ? 0 : Math.PI)
      const k = Math.min(1, c.s / 12, (c.path.len - c.s) / 12); mesh.setMatrixAt(i, this.M.compose(this.V.set(q.x, q.h, -q.y), this.Q.setFromAxisAngle(this.Y, a), this.S.setScalar(Math.max(.01, k))))
      const fx = Math.sin(a), fz = Math.cos(a); L.setXYZ(i * 2, q.x + fx * 2.1, q.h + .8, -q.y + fz * 2.1); L.setXYZ(i * 2 + 1, q.x - fx * 2.1, q.h + .9, -q.y - fz * 2.1)
    }); mesh.instanceMatrix.needsUpdate = true; L.needsUpdate = true
  }

  // ------------------------------------------------------------------ sea
  private buildWater() {
    const b = this.site.box, m = new THREE.ShaderMaterial({
      uniforms: { ...this.atmo.uniforms, uWave: this.wave, uLamp: this.night, uFogC: { value: this.atmo.fogColor }, uFogD: { value: 0 }, uSunC: { value: this.atmo.sunColor }, tMask: { value: this.maskNear }, tFar: { value: this.maskFar }, uBox: { value: new THREE.Vector4(b.x0, b.y0, b.x1, b.y1) }, uFar: { value: new THREE.Vector4(-14000, -19000, 28000, 33000) } },
      vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `${SKY_GLSL}
varying vec3 vW;uniform float uWave,uFogD,uLamp;uniform vec3 uFogC,uSunC;uniform sampler2D tMask,tFar;uniform vec4 uBox,uFar;
vec2 slope(vec2 p,float t){float e=.35;float a=vn(p+vec2(t,.3*t)),b=vn(p+vec2(e+t,.3*t)),c=vn(p+vec2(t,e+.3*t));return vec2(a-b,a-c)/e;}
void main(){vec2 m=vec2(vW.x,-vW.z);vec3 V=cameraPosition-vW;float d=length(V);V/=d;
  float k=.35+uWave*.42,t=uTime*.6;vec2 s=slope(m*.028,t*.2)*.05*k*exp(-d/2600.);s+=slope(m*vec2(.07,.13)+9.,t*.5)*.10*k*exp(-d/1500.);if(d<1500.)s+=slope(m*vec2(.4,.62)+3.,t*1.1)*.13*k*exp(-d/420.);if(d<400.)s+=slope(m*2.1,t*2.2)*.09*exp(-d/120.);
  vec3 N=normalize(vec3(s.x,1.,s.y));float rough=clamp(d/3500.,0.,1.)*.20*k;
  float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);F=mix(F,F*.62,rough*3.);
  vec3 R=reflect(-V,N);R.y=abs(R.y)+rough;R=normalize(R);vec3 sky=skyBase(R);sky=mix(sky,uCloudDark,uCloud*.35);
  float lum=dot(uHor,vec3(.33));vec3 deep=vec3(.06,.135,.135)*(lum*.8+.004);
  vec3 c=mix(deep,sky,F);vec3 H=normalize(V+uSun);float g=pow(max(dot(N,H),0.),420.)*2.4+pow(max(dot(N,H),0.),70.)*.10;c+=uSunC*g*step(0.,uSun.y+.02);
  vec3 HM=normalize(V+uMoon);c+=vec3(.5,.52,.5)*pow(max(dot(N,HM),0.),300.)*uNight*.25*(1.-uCloud)*step(0.,uMoon.y);
  vec2 q=(m-uBox.xy)/(uBox.zw-uBox.xy);float sh=0.,wide=0.;if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){sh=texture2D(tMask,q).r;}wide=textureLod(tFar,(m-uFar.xy)/(uFar.zw-uFar.xy),0.).r;
  float foam=smoothstep(.04,.42,sh+(vn(m*.22+uTime*.35)-.5)*.32)*smoothstep(.35,.75,vn(m*.6-uTime*.2)+sh*.5);
  float caps=smoothstep(.80,.93,vn(m*vec2(.05,.11)+uTime*.12)*.6+vn(m*.33+uTime*.3)*.4)*clamp((uWave-1.1)*.7,0.,1.)*exp(-d/2600.);
  c=mix(c,vec3(.78,.8,.78)*(lum*.95+.01),clamp(foam*.75+caps*.8,0.,1.));
  c+=vec3(1.,.62,.3)*uLamp*F*.11*smoothstep(.0,.5,max(wide,sh))*(.6+.8*vn(vec2(m.x*.12,m.y*.12)));
  c=mix(c,uFogC,1.-exp(-uFogD*d));gl_FragColor=vec4(c+uFlash*.05,1.);}`,
    })
    const w = new THREE.Mesh(new THREE.PlaneGeometry(120000, 120000).rotateX(-Math.PI / 2), m); w.frustumCulled = false; w.renderOrder = 2; w.onBeforeRender = () => { m.uniforms.uFogD.value = this.atmo.fogDensity }; this.group.add(w)
  }
}

/** A road centreline that can be sampled by distance. */
class Path {
  len = 0; private cum: number[] = [0]
  constructor(public id: number, public kind: string, public width: number, public pts: number[], public bridge: boolean, public oneway: number, private height: (x: number, y: number, s: number, len: number) => number) {
    for (let i = 2; i < pts.length; i += 2) { this.len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); this.cum.push(this.len) }
  }
  at(s: number, off: number) {
    s = Math.min(this.len, Math.max(0, s)); let lo = 0, hi = this.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m }
    const i = lo * 2, L = this.cum[hi] - this.cum[lo] || 1, t = (s - this.cum[lo]) / L, dx = (this.pts[i + 2] - this.pts[i]) / L, dy = (this.pts[i + 3] - this.pts[i + 1]) / L, x = this.pts[i] + dx * L * t, y = this.pts[i + 1] + dy * L * t
    return { x: x + dy * off, y: y - dx * off, h: this.height(x, y, s, this.len), a: Math.atan2(-dx, dy) }
  }
}
