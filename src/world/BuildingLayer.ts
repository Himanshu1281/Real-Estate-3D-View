import earcut from 'earcut'
import type { CustomLayerInterface, CustomRenderMethodInput, Map } from 'maplibre-gl'
import { aerial } from './sources'
import type { Building, HeightSource } from './types'

const N = 32768, UNIT = 8192, SOURCES: HeightSource[] = ['guess', 'tagged', 'satellite']
const lonOf = (x: number) => x / N * 360 - 180, latOf = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI
export const tileX = (lon: number) => (lon + 180) / 360 * N
export const tileY = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N
interface Shape { h: number; g: number; src: number; name: string; r: number[]; box: [number, number, number, number] }
interface Chunk { x: number; y: number; shapes: Shape[]; vao: WebGLVertexArrayObject | null; buffers: WebGLBuffer[]; count: number; tex: WebGLTexture | null; dead: boolean }

const VERT = `#version 300 es
in vec3 p; in vec2 uv; in vec3 s; in float id; uniform mat4 m; uniform vec3 sun; uniform vec2 eye; uniform float unit; out vec2 t; out float k; out float wall; out float far; out vec2 w; flat out float seed;
void main(){ gl_Position=m*vec4(p,1.); t=uv; wall=s.x<8.?1.:0.; w=s.zy; seed=id;
 k=wall>.5?.6+.4*max(0.,dot(vec2(cos(s.x),sin(s.x)),sun.xy)):.7+.3*sun.z; far=distance(p.xy,eye)*unit; }`
// Roofs wear the aerial photo. Walls take the roof's colour, with a floor and window rhythm that melts away before it can shimmer.
const FRAG = `#version 300 es
precision highp float; in vec2 t; in float k; in float wall; in float far; in vec2 w; flat in float seed; uniform sampler2D photo; uniform vec3 light; uniform vec4 fog; uniform float ready; uniform float night; out vec4 o;
float h(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+34.5); return fract(p.x*p.y); }
void main(){ vec3 c=mix(vec3(.62,.59,.55),texture(photo,t).rgb,ready), glow=vec3(0.);
 if(wall>.5){
  c=mix(c,vec3(dot(c,vec3(.33)))*.6+.3,.45);
  float kind=h(vec2(seed,3.7)), bay=mix(2.7,4.6,h(vec2(seed,9.1))), side=kind>.72?.03:mix(.17,.28,h(vec2(seed,5.3))), sill=kind>.45?.34:.12;
  vec2 g=vec2(w.x/bay,w.y/3.1), q=fract(g), id=floor(g), d=fwidth(g); float detail=clamp(1.6-3.2*max(d.x,d.y),0.,1.);
  vec2 e=d*.75+.01; float pane=smoothstep(side-e.x,side+e.x,q.x)*smoothstep(1.-side+e.x,1.-side-e.x,q.x)*smoothstep(sill-e.y,sill+e.y,q.y)*smoothstep(.8+e.y,.8-e.y,q.y)*step(0.,w.y);
  float slab=smoothstep(.09+e.y,.09-e.y,q.y); c*=1.-slab*.16*detail;
  float r=h(id+seed*17.); c=mix(c,mix(vec3(.17,.21,.24),fog.rgb*.55,.35+.3*r),pane*.55*detail); c*=1.-.1*(1.-detail);
  float lit=step(.7,h(id*1.7+seed*31.)); glow=mix(vec3(1.,.72,.4),vec3(.86,.92,1.),step(.78,r))*mix(.11,pane*lit*(.3+.55*r)*mix(.55,1.,q.y),detail)*night;
  glow+=c*vec3(1.,.62,.3)*exp(-max(w.y,0.)/6.)*.75*night; c*=mix(.62,1.,smoothstep(-1.,7.,w.y));
 }
 c=c*k*light+glow; o=vec4(mix(c,fog.rgb,1.-exp(-pow(far/fog.a,1.6))),1.); }`
// The same shapes pressed flat along the sun's rays make the shadow on the ground.
const SHADE = `#version 300 es
in vec3 p; in vec2 uv; in vec3 s; in float b; uniform mat4 m; uniform vec2 slant; void main(){ float h=max(p.z-b,0.); gl_Position=m*vec4(p.xy+slant*h,b+.4,1.); }`
const DARK = `#version 300 es
precision mediump float; uniform float a; out vec4 o; void main(){ o=vec4(.03,.05,.09,1.)*a; }`

/** Real footprints at measured heights, wearing the aerial photo of their own roof. */
export class BuildingLayer implements CustomLayerInterface {
  id = 'real-buildings'; type = 'custom' as const; renderingMode = '3d' as const
  light: [number, number, number] = [1, 1, 1]; fog: [number, number, number, number] = [.8, .85, .9, 9000]; sun: [number, number, number] = [.5, -.4, .8]
  visible = true
  onBusy: (n: number) => void = () => {}
  onShapes: () => void = () => {}
  private map!: Map; private gl!: WebGL2RenderingContext; private prog!: WebGLProgram; private shade!: WebGLProgram; private u: Record<string, WebGLUniformLocation | null> = {}; private v: Record<string, WebGLUniformLocation | null> = {}
  /** 0 by day, 1 at night. */
  night = 0; shadow = .4
  private chunks = new globalThis.Map<string, Chunk>(); private queue: { x: number; y: number; d: number }[] = []; private busy = 0; private failed = new globalThis.Map<string, number>()
  private eye = { x: 0, y: 0 }

  onAdd(map: Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map; this.gl = gl as WebGL2RenderingContext
    const g = this.gl
    const make = (vert: string, frag: string, names: string[], into: Record<string, WebGLUniformLocation | null>) => {
      const prog = g.createProgram()
      for (const [t, src] of [[g.VERTEX_SHADER, vert], [g.FRAGMENT_SHADER, frag]] as const) { const o = g.createShader(t)!; g.shaderSource(o, src); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o) ?? 'shader'); g.attachShader(prog, o) }
      ;['p', 'uv', 's', 'b', 'id'].forEach((n, i) => g.bindAttribLocation(prog, i, n))
      g.linkProgram(prog)
      if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog) ?? 'shader')
      for (const n of names) into[n] = g.getUniformLocation(prog, n)
      return prog
    }
    this.prog = make(VERT, FRAG, ['m', 'sun', 'eye', 'unit', 'light', 'fog', 'ready', 'photo', 'night'], this.u)
    this.shade = make(SHADE, DARK, ['m', 'slant', 'a'], this.v)
  }
  /** Asks for the squares around a point; the nearest load first. */
  want(lon: number, lat: number, radius: number) {
    const cx = tileX(lon), cy = tileY(lat); this.eye = { x: cx, y: cy }
    this.queue = []
    for (let y = Math.floor(cy - radius); y <= Math.floor(cy + radius); y++) for (let x = Math.floor(cx - radius); x <= Math.floor(cx + radius); x++)
      if (!this.chunks.has(`${x}/${y}`) && (this.failed.get(`${x}/${y}`) ?? 0) < Date.now()) this.queue.push({ x, y, d: Math.hypot(x + .5 - cx, y + .5 - cy) })
    this.queue.sort((a, b) => a.d - b.d)
    if (this.chunks.size > 36) for (const [k, c] of [...this.chunks].sort((a, b) => Math.hypot(b[1].x + .5 - cx, b[1].y + .5 - cy) - Math.hypot(a[1].x + .5 - cx, a[1].y + .5 - cy)).slice(0, this.chunks.size - 30)) { this.free(c); this.chunks.delete(k) }
    this.pump()
  }
  private pump() {
    while (this.busy < 3 && this.queue.length) {
      const q = this.queue.shift()!, key = `${q.x}/${q.y}`
      if (this.chunks.has(key)) continue
      const c: Chunk = { x: q.x, y: q.y, shapes: [], vao: null, buffers: [], count: 0, tex: null, dead: false }
      this.chunks.set(key, c); this.busy++
      this.load(c, q.d < 1.2 ? 18 : 17).catch(() => { this.chunks.delete(key); this.failed.set(key, Date.now() + 30000) }).finally(() => { this.busy--; this.pump(); this.onBusy(this.busy + this.queue.length) })
    }
    this.onBusy(this.busy + this.queue.length)
  }
  /** Loads the shapes, and asks again later if their heights were still being measured. */
  private async shapes(c: Chunk, tries = 0) {
    const r = await fetch(`/api/buildings/${c.x}/${c.y}`)
    if (!r.ok) throw new Error(`${r.status}`)
    const waiting = r.headers.get('X-Heights') === 'pending'
    const u = new Uint16Array(await r.arrayBuffer())
    if (c.dead) return
    c.shapes = []
    for (let i = 1, k = 0; k < u[0]; k++) {
      const n = u[i + 3], m = u[i + 4], s: Shape = { h: u[i] / 10, g: u[i + 1] / 10, src: u[i + 2], name: String.fromCharCode(...u.subarray(i + 5, i + 5 + n)), r: [], box: [1e9, 1e9, -1e9, -1e9] }
      i += 5 + n
      for (let j = 0; j < m; j++, i += 2) { const x = u[i] - 4096, y = u[i + 1] - 4096; s.r.push(x, y); s.box = [Math.min(s.box[0], x), Math.min(s.box[1], y), Math.max(s.box[2], x), Math.max(s.box[3], y)] }
      c.shapes.push(s)
    }
    this.build(c); this.map.triggerRepaint(); this.onShapes()
    if (waiting && tries < 12) setTimeout(() => { if (!c.dead) this.shapes(c, tries + 1).catch(() => {}) }, 2500 + tries * 1000)
  }
  private async load(c: Chunk, zoom: number) {
    await this.shapes(c)
    if (c.dead) return
    const n = 2 ** (zoom - 15), canvas = new OffscreenCanvas(n * 256, n * 256), ctx = canvas.getContext('2d')!
    await Promise.all(Array.from({ length: n * n }, async (_, i) => {
      const a = i % n, b = i / n | 0
      try { const t = await fetch(aerial(zoom, c.x * n + a, c.y * n + b)); if (t.ok) ctx.drawImage(await createImageBitmap(await t.blob()), a * 256, b * 256) } catch { /* leave this square plain */ }
    }))
    if (c.dead) return
    const g = this.gl, tex = g.createTexture()
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, canvas); g.generateMipmap(g.TEXTURE_2D)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
    const sharp = g.getExtension('EXT_texture_filter_anisotropic'); if (sharp) g.texParameterf(g.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    g.bindTexture(g.TEXTURE_2D, null); c.tex = tex; this.map.triggerRepaint()
  }
  private build(c: Chunk) {
    const v: number[] = [], ix: number[] = [], mpu = 40075016.68 * Math.cos(latOf(c.y + .5) * Math.PI / 180) / N / UNIT
    let no = 0
    for (const s of c.shapes) {
      const id = (c.x * 7 + c.y * 13 + no++) % 997, { r } = s, m = r.length / 2, top = s.g + s.h, low = s.g - 4, cx = (s.box[0] + s.box[2]) / 2, cy = (s.box[1] + s.box[3]) / 2, at = v.length / 10
      for (let i = 0; i < r.length; i += 2) v.push(r[i], r[i + 1], top, r[i] / UNIT, r[i + 1] / UNIT, 9, s.h, 0, s.g, id)
      for (const t of earcut(r)) ix.push(at + t)
      let run = 0
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1], a = Math.atan2(ax - bx, by - ay), o = v.length / 10
        const end = run + Math.hypot(bx - ax, by - ay) * mpu
        for (const [x, y, z, w] of [[ax, ay, low, run], [bx, by, low, end], [bx, by, top, end], [ax, ay, top, run]]) v.push(x, y, z, (x + (cx - x) * .14) / UNIT, (y + (cy - y) * .14) / UNIT, a, z - s.g, w, s.g, id)
        ix.push(o, o + 1, o + 2, o, o + 2, o + 3); run = end
      }
    }
    for (const b of c.buffers) this.gl.deleteBuffer(b)
    if (c.vao) this.gl.deleteVertexArray(c.vao)
    const g = this.gl, vb = g.createBuffer(), ib = g.createBuffer()
    c.vao = g.createVertexArray(); c.buffers = [vb, ib]; c.count = ix.length
    g.bindVertexArray(c.vao); g.bindBuffer(g.ARRAY_BUFFER, vb); g.bufferData(g.ARRAY_BUFFER, new Float32Array(v), g.STATIC_DRAW)
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), g.STATIC_DRAW)
    ;[[3, 0], [2, 12], [3, 20], [1, 32], [1, 36]].forEach(([n, o], i) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 40, o) })
    g.bindVertexArray(null)
  }
  private free(c: Chunk) { c.dead = true; for (const b of c.buffers) this.gl.deleteBuffer(b); if (c.vao) this.gl.deleteVertexArray(c.vao); if (c.tex) this.gl.deleteTexture(c.tex) }

  render(gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.visible || this.map.getZoom() < 13.6 || !this.chunks.size) return
    const g = gl as WebGL2RenderingContext, M = args.defaultProjectionData.mainMatrix as ArrayLike<number>
    const seen: { c: Chunk; m: Float32Array; cos: number }[] = [], s = 1 / N / UNIT
    for (const c of this.chunks.values()) {
      if (!c.vao || !c.count) continue
      const cos = Math.cos(latOf(c.y + .5) * Math.PI / 180), z = 1 / (40075016.68 * cos), tx = c.x / N, ty = c.y / N, m = new Float32Array(16)
      for (let i = 0; i < 4; i++) { m[i] = M[i] * s; m[4 + i] = M[4 + i] * s; m[8 + i] = M[8 + i] * z; m[12 + i] = M[i] * tx + M[4 + i] * ty + M[12 + i] }
      if (this.offscreen(c, m)) continue
      seen.push({ c, m, cos })
    }
    g.disable(g.CULL_FACE)
    if (this.shadow > .02 && this.sun[2] > .06) {
      // Each patch of ground darkens once, however many shadows overlap there.
      g.useProgram(this.shade); g.disable(g.DEPTH_TEST); g.depthMask(false); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
      g.enable(g.STENCIL_TEST); g.stencilMask(255); g.clearStencil(0); g.clear(g.STENCIL_BUFFER_BIT); g.stencilFunc(g.EQUAL, 0, 255); g.stencilOp(g.KEEP, g.KEEP, g.INCR)
      g.uniform1f(this.v.a, this.shadow)
      const flat = Math.hypot(this.sun[0], this.sun[1]) || 1, reach = Math.min(5, Math.sqrt(1 - Math.min(1, this.sun[2]) ** 2) / this.sun[2])
      for (const { c, m, cos } of seen) {
        const k = reach / flat / (40075016.68 * cos * s)
        g.uniformMatrix4fv(this.v.m, false, m); g.uniform2f(this.v.slant, -this.sun[0] * k, -this.sun[1] * k); g.bindVertexArray(c.vao); g.drawElements(g.TRIANGLES, c.count, g.UNSIGNED_INT, 0)
      }
    }
    g.useProgram(this.prog); g.enable(g.DEPTH_TEST); g.depthMask(true); g.depthFunc(g.LEQUAL); g.disable(g.BLEND); g.disable(g.STENCIL_TEST)
    g.uniform3fv(this.u.light, this.light); g.uniform4fv(this.u.fog, this.fog); g.uniform3fv(this.u.sun, this.sun); g.uniform1f(this.u.night, this.night); g.uniform1i(this.u.photo, 0); g.activeTexture(g.TEXTURE0)
    for (const { c, m, cos } of seen) {
      g.uniformMatrix4fv(this.u.m, false, m); g.uniform2f(this.u.eye, (this.eye.x - c.x) * UNIT, (this.eye.y - c.y) * UNIT); g.uniform1f(this.u.unit, 40075016.68 * cos * s)
      g.uniform1f(this.u.ready, c.tex ? 1 : 0); g.bindTexture(g.TEXTURE_2D, c.tex); g.bindVertexArray(c.vao); g.drawElements(g.TRIANGLES, c.count, g.UNSIGNED_INT, 0)
    }
    g.bindVertexArray(null); g.bindTexture(g.TEXTURE_2D, null)
  }
  /** True when a whole square lies outside one side of the view, so the graphics card never sees it. */
  private offscreen(c: Chunk, m: Float32Array) {
    const top = c.shapes.reduce((a, b) => Math.max(a, b.g + b.h), 0), low = c.shapes.reduce((a, b) => Math.min(a, b.g), 1e9), out = [0, 0, 0, 0, 0]
    for (const x of [-600, 8800]) for (const y of [-600, 8800]) for (const z of [low, top]) {
      const [X, Y, W] = [0, 1, 3].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i])
      if (X < -W) out[0]++; if (X > W) out[1]++; if (Y < -W) out[2]++; if (Y > W) out[3]++; if (W < 0) out[4]++
    }
    return out.some(n => n === 8)
  }
  /** Metres of clear air from a point in a direction, up to 1800. */
  clear(lon: number, lat: number, height: number, yaw: number, skip?: string) {
    const a = yaw * Math.PI / 180, kx = 111320 * Math.cos(lat * Math.PI / 180)
    for (let d = 6; d < 1800; d += 6 + d * .04) { const b = this.at(lon + Math.sin(a) * d / kx, lat + Math.cos(a) * d / 111320, height); if (b && b.key !== skip) return d }
    return 1800
  }
  /** The building at a point that is at least `above` metres over sea level there. */
  at(lon: number, lat: number, above = -1e9): Building | null {
    const X = tileX(lon), Y = tileY(lat)
    let best: { c: Chunk; s: Shape; i: number } | null = null
    for (const c of this.chunks.values()) {
      const x = (X - c.x) * UNIT, y = (Y - c.y) * UNIT
      if (x < -4096 || y < -4096 || x > 12288 || y > 12288) continue
      c.shapes.forEach((s, i) => {
        if (x < s.box[0] || y < s.box[1] || x > s.box[2] || y > s.box[3] || s.g + s.h < above || best && best.s.h >= s.h) return
        let hit = false
        for (let a = 0, b = s.r.length - 2; a < s.r.length; b = a, a += 2) if (s.r[a + 1] > y !== s.r[b + 1] > y && x < (s.r[b] - s.r[a]) * (y - s.r[a + 1]) / (s.r[b + 1] - s.r[a + 1]) + s.r[a]) hit = !hit
        if (hit) best = { c, s, i }
      })
    }
    if (!best) return null
    const { c, s, i } = best as { c: Chunk; s: Shape; i: number }, ring: [number, number][] = []
    for (let a = 0; a < s.r.length; a += 2) ring.push([lonOf(c.x + s.r[a] / UNIT), latOf(c.y + s.r[a + 1] / UNIT)])
    return { key: `${c.x}/${c.y}/${i}`, name: s.name, height: s.h, source: SOURCES[s.src], ground: s.g, ring, lon: lonOf(c.x + (s.box[0] + s.box[2]) / 2 / UNIT), lat: latOf(c.y + (s.box[1] + s.box[3]) / 2 / UNIT) }
  }
}
