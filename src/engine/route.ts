import * as THREE from 'three'
import { ROOM, ROOMS, type RoomId } from '../config'

/** Places a person can walk between in the flat, joined through its real doorways. Metres on the plan. */
const N: Record<string, [number, number]> = {
  j: [5.7, 5.5], k1: [3.95, 4.7], k2: [3.6, 3.7], d1: [6.68, 4.2], d2: [6.6, 1.9], l1: [4.7, 6.7], l2: [4.4, 8.9], l3: [3.6, 9.9], b1: [3.5, 11.2],
  h0: [7, 4.85], h1: [7.85, 4.85], h2: [8.75, 4.85], h3: [11.75, 4.85], h4: [12.1, 4.85], bd: [8.72, 4.1], ed: [11.87, 4.1], m1: [12.08, 5.6], m2: [12.4, 7.2], t1: [7.75, 5.6], u1: [12.7, 4.83],
}
const LINKS = 'j-k1 k1-k2 k2-kitchen j-d1 d1-d2 d2-dining j-living j-l1 l1-living l1-l2 l2-l3 l3-b1 b1-balcony j-h0 living-h0 h0-h1 h1-h2 h2-h3 h3-h4 h2-bd bd-bath h3-ed ed-ensuite h4-m1 m1-m2 m2-master h1-t1 t1-bed2 h4-u1 u1-bed3'
const at = (k: string): [number, number] => N[k] ?? ROOM[k as RoomId].eye
const near = new Map<string, string[]>()
for (const l of LINKS.split(' ')) { const [a, b] = l.split('-'); near.set(a, [...near.get(a) ?? [], b]); near.set(b, [...near.get(b) ?? [], a]) }

export const roomAt = (x: number, z: number) => ROOMS.find(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)
/** Shortest way on foot to a room's viewpoint. `clear` tells whether a straight line across the floor is free. */
export function way(x: number, z: number, to: RoomId, clear: (x: number, z: number) => boolean): [number, number][] {
  const best = new Map<string, number>(), prev = new Map<string, string>(), open = new Set<string>(), all = [...near.keys()].map(k => ({ k, d: Math.hypot(at(k)[0] - x, at(k)[1] - z) })).sort((a, b) => a.d - b.d)
  const seen = all.filter(q => clear(...at(q.k))); for (const { k, d } of seen.length ? seen : all.slice(0, 1)) { best.set(k, d); open.add(k) }
  while (open.size) {
    const c = [...open].sort((a, b) => best.get(a)! - best.get(b)!)[0]; open.delete(c); if (c === to) break
    for (const n of near.get(c)!) { const d = best.get(c)! + Math.hypot(at(n)[0] - at(c)[0], at(n)[1] - at(c)[1]); if (d < (best.get(n) ?? 1e9)) { best.set(n, d); prev.set(n, c); open.add(n) } }
  }
  const out: [number, number][] = []; for (let c: string | undefined = to; c; c = prev.get(c)) out.unshift(at(c))
  if (Math.hypot(out[0][0] - x, out[0][1] - z) < .2) out[0] = [x, z]; else out.unshift([x, z])
  return out.length > 1 ? out : [[x, z], [x + .01, z]]
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const soft = (t: number) => t * t * t * (t * (6 * t - 15) + 10)

export interface Pose { x: number; z: number; yaw: number; pitch: number }
/** A walk along a path: eases in and out, looks where it is going, then turns to the view. */
export class Walk {
  private curve: THREE.CatmullRomCurve3; private t = 0; readonly time: number; private bob = 0
  constructor(p: [number, number][], private from: Pose, private to: { yaw: number; pitch: number }) {
    this.curve = new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); this.curve.arcLengthDivisions = 300
    this.time = Math.max(1.3, .9 + this.curve.getLength() / 2.1)
  }
  /** Moves on by dt and writes the pose. Returns true once it has arrived. */
  step(dt: number, w: Pose): boolean {
    this.t = Math.min(1, this.t + dt / this.time); const s = soft(this.t), L = this.curve.getLength(), p = this.curve.getPointAt(s), q = this.curve.getPointAt(Math.min(1, s + .9 / Math.max(L, .9)))
    const ahead = q.distanceTo(p) > .15 && L > 1.2 ? Math.atan2(-(q.x - p.x), q.z - p.z) : this.to.yaw, k = L > 1.2 ? THREE.MathUtils.smoothstep(this.t, .55, .97) : soft(this.t), aim = ahead + wrap(this.to.yaw - ahead) * k
    const turn = 1 - Math.exp(-dt * (2.2 + 9 * Math.max(0, this.t - .55))); w.yaw += wrap(aim - w.yaw) * turn; w.pitch += (THREE.MathUtils.lerp(-.04, this.to.pitch, k) - w.pitch) * turn
    w.x = p.x; w.z = p.z; if (this.t >= 1 && Math.abs(wrap(this.to.yaw - w.yaw)) < .02) return true
    this.bob += dt; return this.t >= 1 && this.bob > this.time + 1.2
  }
  get start() { return this.from }
}
