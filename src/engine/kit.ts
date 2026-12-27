import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export interface Opening { a: number; b: number; sill: number; head: number }
/** Maps texture coordinates to metres, choosing the plane each face looks along. */
export function metreUV(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src, p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const t = i - (i % 3); let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += Math.abs(n.getX(t + k)); y += Math.abs(n.getY(t + k)); z += Math.abs(n.getZ(t + k)) }
    const [u, v] = y >= x && y >= z ? [p.getX(i), p.getZ(i)] : x > z ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[i * 2] = u; uv[i * 2 + 1] = v
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', p); o.setAttribute('normal', n); o.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return o
}
/** Collects simple solids by material slot, then merges each slot into one mesh. */
export class Kit<S extends string> {
  private bins = new Map<S, THREE.BufferGeometry[]>()
  private m = new THREE.Matrix4()
  add(slot: S, g: THREE.BufferGeometry) { const b = this.bins.get(slot); const q = metreUV(g); if (b) b.push(q); else this.bins.set(slot, [q]); return this }
  /** Axis-aligned box from two corners. */
  box(slot: S, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { if (x1 - x0 < .001 || y1 - y0 < .001 || z1 - z0 < .001) return this; const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(slot, g) }
  /** Soft box by centre, size and turn, for upholstery and joinery. */
  soft(slot: S, x: number, y: number, z: number, w: number, h: number, d: number, r = .04, ry = 0, rx = 0) { const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); return this.add(slot, g) }
  cyl(slot: S, x: number, y: number, z: number, r: number, h: number, r2 = r, seg = 24) { const g = new THREE.CylinderGeometry(r2, r, h, seg); g.translate(x, y + h / 2, z); return this.add(slot, g) }
  /** Wall along x or z with rectangular openings. at/t set its inner face and thickness. */
  wall(slot: S, axis: 'x' | 'z', at: number, t: number, from: number, to: number, h: number, open: Opening[] = [], y = 0) {
    const put = (a: number, b: number, lo: number, hi: number) => axis === 'x' ? this.box(slot, a, y + lo, Math.min(at, at + t), b, y + hi, Math.max(at, at + t)) : this.box(slot, Math.min(at, at + t), y + lo, a, Math.max(at, at + t), y + hi, b)
    let c = from; for (const o of [...open].sort((p, q) => p.a - q.a)) { put(c, o.a, 0, h); put(o.a, o.b, 0, o.sill); put(o.a, o.b, o.head, h); c = o.b } put(c, to, 0, h); return this
  }
  build(mats: Record<S, THREE.Material>, shadows = true) {
    const g = new THREE.Group()
    for (const [s, list] of this.bins) { const m = new THREE.Mesh(mergeGeometries(list), mats[s]); m.name = s; m.castShadow = shadows; m.receiveShadow = true; g.add(m) }
    return g
  }
  get(slot: S) { const l = this.bins.get(slot); return l ? mergeGeometries(l) : null }
  slots() { return [...this.bins.keys()] }
  transform(g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) { return g.applyMatrix4(this.m.makeRotationY(ry).setPosition(x, y, z)) }
}
