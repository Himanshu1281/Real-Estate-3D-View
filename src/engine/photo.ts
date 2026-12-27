import * as THREE from 'three'
import { aerial } from '../world/sources'

/** Real aerial photographs laid over the ground and the roofs, sharpest around the tower. */
interface Patch { x0: number; y0: number; x1: number; y1: number; z: number; t: { value: THREE.Texture }; on: { value: number }; box: { value: THREE.Vector4 } }
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true
const R = 6378137, rad = Math.PI / 180

export class Photo {
  patches: Patch[]
  uniforms: Record<string, THREE.IUniform> = {}
  constructor(private origin: { lat: number; lon: number }, b: { x0: number; y0: number; x1: number; y1: number }, private lite: boolean) {
    const p = (x0: number, y0: number, x1: number, y1: number, z: number): Patch => ({ x0, y0, x1, y1, z, t: { value: blank }, on: { value: 0 }, box: { value: new THREE.Vector4(x0, y0, x1, y1) } })
    this.patches = [p(-620, -620, 620, 620, 18), p(-2100, -2100, 2100, 2100, lite ? 16 : 17), p(b.x0, b.y0, b.x1, b.y1, 15)]
    this.patches.forEach((q, i) => Object.assign(this.uniforms, { [`tPh${i}`]: q.t, [`uPh${i}`]: q.box, [`uPhOn${i}`]: q.on }))
  }
  /** GLSL: photo(m) gives the ground colour at map metres m, with alpha 0 where no photo has loaded. */
  static glsl = `uniform sampler2D tPh0,tPh1,tPh2;uniform vec4 uPh0,uPh1,uPh2;uniform float uPhOn0,uPhOn1,uPhOn2;
vec4 phAdd(vec4 c,vec4 b,float on,vec2 m,sampler2D t){vec2 u=(m-b.xy)/(b.zw-b.xy);float e=max(abs(u.x-.5),abs(u.y-.5));float k=on*(1.-smoothstep(.46,.5,e));if(k<=0.)return c;return mix(c,vec4(texture2D(t,u).rgb,1.),k);}
vec4 photo(vec2 m){vec4 c=phAdd(vec4(0.),uPh2,uPhOn2,m,tPh2);c=phAdd(c,uPh1,uPhOn1,m,tPh1);return phAdd(c,uPh0,uPhOn0,m,tPh0);}`
  async load(alive: () => boolean) {
    for (const q of [this.patches[2], this.patches[1], this.patches[0]]) { if (!alive()) return; await this.patch(q, alive).catch(() => {}) }
  }
  private async patch(q: Patch, alive: () => boolean) {
    const { lat, lon } = this.origin, k = Math.cos(lat * rad), n = 2 ** q.z, X = (x: number) => ((lon + x / (R * k) / rad) + 180) / 360 * n
    const Y = (y: number) => { const f = (lat + y / 110650) * rad; return (1 - Math.asinh(Math.tan(f)) / Math.PI) / 2 * n }
    const tx0 = X(q.x0), tx1 = X(q.x1), ty0 = Y(q.y1), ty1 = Y(q.y0), s = Math.min(256, (this.lite ? 3072 : 4096) / Math.max(tx1 - tx0, ty1 - ty0))
    const cv = document.createElement('canvas'); cv.width = Math.round((tx1 - tx0) * s); cv.height = Math.round((ty1 - ty0) * s); const c = cv.getContext('2d')!
    const jobs: [number, number][] = []; for (let y = Math.floor(ty0); y < ty1; y++) for (let x = Math.floor(tx0); x < tx1; x++) jobs.push([x, y])
    let missing = 0; const total = jobs.length
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let j; (j = jobs.pop()) && alive();) { const img = new Image(); img.crossOrigin = 'anonymous'; img.src = aerial(q.z, j[0], j[1]); try { await img.decode(); c.drawImage(img, (j[0] - tx0) * s, (j[1] - ty0) * s, s + .6, s + .6) } catch { missing++ } }
    }))
    if (!alive() || missing > total * .04) return
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; q.t.value = t; q.on.value = 1
  }
}
