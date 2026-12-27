import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { FLOORS, type Own, type Style } from '../config'
import { gi, litByGrid } from './gi'
import { Kit } from './kit'
import { OUTER } from './tower'

type S = 'floor' | 'wall' | 'accent' | 'ceiling' | 'trim' | 'wood' | 'dark' | 'sofa' | 'cushA' | 'cushB' | 'rug' | 'curtain' | 'sheer' | 'linen' | 'throw' | 'counter' | 'cabinet' | 'metal' | 'black' | 'tile' | 'deck' | 'glass' | 'mirror' | 'glow' | 'white' | 'art1' | 'art2' | 'art3' | 'steel'
interface Look { c: number; t?: string; k?: number; r?: number; m?: number; n?: number }
type Palette = Partial<Record<S, Look>>
/** c: tint, t: texture, k: texture repeat per metre, r: roughness, m: metalness, n: bump strength. */
const BASE: Record<Exclude<S, 'art1' | 'art2' | 'art3'>, Look> = {
  floor: { c: 0xf0e8dc, t: 'marble_01', k: .42, r: .16, n: .06 }, wall: { c: 0xf3efe8, t: 'white_plaster_02', k: .5, r: .95, n: .12 }, accent: { c: 0xffffff, t: 'walnut_veneer', k: .7, r: .55 }, ceiling: { c: 0xf8f5ef, r: 1 }, trim: { c: 0xf3eee4, r: .6 },
  wood: { c: 0xffffff, t: 'walnut_veneer', k: .9, r: .5 }, dark: { c: 0x3a2a20, r: .55 }, sofa: { c: 0xd9d2c6, t: 'rough_linen', k: 2.6, r: 1, n: .8 }, cushA: { c: 0xa8663f, t: 'rough_linen', k: 3, r: 1 }, cushB: { c: 0x3f5a52, t: 'rough_linen', k: 3, r: 1 },
  rug: { c: 0xd8c9b0, t: 'poly_wool_herringbone', k: 1.6, r: 1 }, curtain: { c: 0xe9dfcd, t: 'rough_linen', k: 1.4, r: 1 }, sheer: { c: 0xffffff, r: 1 }, linen: { c: 0xf7f2e8, t: 'rough_linen', k: 1.6, r: 1 }, throw: { c: 0x9c7a5c, t: 'poly_wool_herringbone', k: 2, r: 1 },
  counter: { c: 0x3b3836, r: .22 }, cabinet: { c: 0xe9e1d2, r: .42 }, metal: { c: 0xb08a4f, r: .28, m: 1 }, black: { c: 0x101112, r: .18 }, tile: { c: 0xe8e1d5, t: 'marble_01', k: .55, r: .22 }, deck: { c: 0xa9794f, t: 'wood_floor_deck', k: .5, r: .8 },
  glass: { c: 0xdfeeee, r: .03 }, mirror: { c: 0xdfe4e4, r: .02, m: 1 }, glow: { c: 0xffffff, r: 1 }, white: { c: 0xf7f6f2, r: .16 }, steel: { c: 0xb9bcbd, r: .28, m: .95 },
}
const LOOKS: Record<Style, Palette> = {
  empty: { floor: { c: 0xe9ddc8, t: 'marble_01', k: .42, r: .35, n: .12 }, wall: { c: 0xefe8db, t: 'white_plaster_02', k: .5, r: .95, n: .2 }, accent: { c: 0xefe8db, t: 'white_plaster_02', k: .5, r: .95, n: .2 } },
  warm: {},
  mono: { floor: { c: 0xe8e8e8, t: 'large_grey_tiles', k: .45, r: .4, n: .3 }, wall: { c: 0xf1f1ef, t: 'white_plaster_02', k: .5, r: .95, n: .2 }, accent: { c: 0x8f9294, t: 'white_plaster_02', k: .5, r: .9 }, wood: { c: 0x6a6766, t: 'black_oak_veneer', k: .9, r: .5 }, sofa: { c: 0x2b2c2e, t: 'brown_leather', k: 1.4, r: .5 }, cushA: { c: 0xf2f2f0, t: 'rough_linen', k: 3, r: 1 }, cushB: { c: 0x8b8d8f, t: 'rough_linen', k: 3, r: 1 }, rug: { c: 0xb9babb, t: 'poly_wool_herringbone', k: 1.6, r: 1 }, curtain: { c: 0xdededc, t: 'rough_linen', k: 1.4, r: 1 }, throw: { c: 0x4a4c4f, t: 'poly_wool_herringbone', k: 2, r: 1 }, cabinet: { c: 0x36383a, r: .4 }, counter: { c: 0xe9e9e7, r: .2 }, metal: { c: 0x18191a, r: .35, m: .8 } },
  dark: { floor: { c: 0x9c8b7c, t: 'laminate_floor_02', k: .5, r: .45, n: .5 }, wall: { c: 0x55534f, t: 'white_plaster_02', k: .5, r: .92, n: .3 }, accent: { c: 0x8a7a6c, t: 'black_oak_veneer', k: .7, r: .5 }, ceiling: { c: 0xb9b4ab, r: 1 }, wood: { c: 0xb09a86, t: 'walnut_veneer', k: .9, r: .5 }, sofa: { c: 0x4d4a48, t: 'rough_linen', k: 2.6, r: 1, n: .8 }, cushA: { c: 0xd9561f, t: 'rough_linen', k: 3, r: 1 }, cushB: { c: 0xc8c0b4, t: 'rough_linen', k: 3, r: 1 }, rug: { c: 0xc24d1c, t: 'poly_wool_herringbone', k: 1.6, r: 1 }, curtain: { c: 0x6b655d, t: 'rough_linen', k: 1.4, r: 1 }, linen: { c: 0xcfc8bc, t: 'rough_linen', k: 1.6, r: 1 }, throw: { c: 0xb04a1d, t: 'poly_wool_herringbone', k: 2, r: 1 }, cabinet: { c: 0x2a2826, r: .4 }, counter: { c: 0x8d8378, r: .25 }, tile: { c: 0x8c8780, t: 'marble_01', k: .55, r: .25 } },
}
export interface Solid { x0: number; x1: number; z0: number; z1: number }
const CEIL = 2.98
const zone = (x: number, z: number) => z > 11 ? 'out' : x < 7 ? 'main' : z > 5.5 ? (x < 11.5 ? 'bed2' : 'master') : x > 12.6 ? 'bed3' : z < 4.2 ? 'bath' : 'hall'
/** Which parts of the flat can be seen from each part, through doors and glass. */
const SIGHT: Record<string, string[]> = { out: ['out', 'main', 'bed2'], main: ['main', 'out', 'hall', 'bed2', 'bed3'], hall: ['hall', 'main', 'out', 'bed2', 'master', 'bed3', 'bath'], bed2: ['bed2', 'out', 'hall', 'main'], master: ['master', 'hall'], bed3: ['bed3', 'hall', 'main'], bath: ['bath', 'hall', 'bed2'] }

export class Flat {
  group = new THREE.Group()
  ceiling = new THREE.Group()
  furniture = new THREE.Group()
  materials = new Set<THREE.MeshStandardMaterial>()
  solids: Solid[] = []
  fans: THREE.Object3D[] = []
  /** Rain running down the panes. */
  rain = { uRain: { value: 0 }, uTime: { value: 0 }, uDay: { value: 1 } }
  spots: { x: number; y: number; z: number; power: number; angle: number }[] = []
  private mats = {} as Record<S, THREE.MeshStandardMaterial>
  private tex = new Map<string, THREE.Texture>()
  private loader = new THREE.TextureLoader()

  constructor(private maxAniso: number) {
    for (const s of [...Object.keys(BASE), 'art1', 'art2', 'art3'] as S[]) { const m = this.mats[s] = new THREE.MeshStandardMaterial(); this.materials.add(m) }
    const M = this.mats
    Object.assign(M.glass, { transparent: true, opacity: .07, depthWrite: false }); Object.assign(M.sheer, { transparent: true, opacity: .42, side: THREE.DoubleSide, depthWrite: false }); M.curtain.side = THREE.DoubleSide
    M.glow.emissive.set(0xffdcb0); [1, 2, 3].forEach(i => { const m = M[`art${i}` as S]; m.map = art(i); m.roughness = .8 })
    this.shell(); this.fixed(); this.rooms(); this.group.add(this.ceiling, this.furniture); this.setStyle('warm')
  }

  // ---------------------------------------------------------------- structure
  private shell() {
    const k = new Kit<S>(), h = 3.06, d = (a: number, b: number) => ({ a, b, sill: 0, head: 2.25 }), t = .12, w = t / 2
    k.box('floor', 0, 0, 0, 17, .012, 11).box('tile', 7.06, .012, 0, 12.54, .02, 4.14).box('deck', -.2, -.03, 11.25, 11.6, .004, 13.12)
    // linings to the outer walls, with the same openings as the shell
    k.wall('wall', 'z', 0, .02, 0, 11, h, OUTER.left).wall('wall', 'z', 17, -.02, 0, 11, h, OUTER.right).wall('wall', 'x', 11, -.02, 0, 17, h, OUTER.front).wall('wall', 'x', 0, .02, 0, 17, h)
    const inner: [axis: 'x' | 'z', at: number, from: number, to: number, open: { a: number; b: number; sill: number; head: number }[]][] = [
      ['z', 3.6, 0, 4.4, [{ a: 3, b: 4.3, sill: 0, head: 2.45 }]], ['x', 4.4, 0, 3.66, []], ['z', 7, 0, 11, [{ a: 4.3, b: 5.4, sill: 0, head: 2.45 }]], ['x', 4.2, 7, 12.6, [d(8.3, 9.15), d(11.45, 12.3)]],
      ['z', 9.7, 0, 4.2, []], ['z', 12.6, 0, 5.5, [d(4.38, 5.28)]], ['x', 5.5, 7, 17, [d(7.3, 8.2), d(11.65, 12.5)]], ['z', 11.5, 5.5, 11, []],
    ]
    for (const [axis, at, a, b, o] of inner) {
      k.wall('wall', axis, at - w, t, a, b, h, o); let c = a
      for (const q of [...o, { a: b, b }]) { // skirting and collision, both broken at doorways
        if (axis === 'x') { k.box('trim', c, 0, at - w - .012, q.a, .09, at + w + .012); this.solids.push({ x0: c, x1: q.a, z0: at - w, z1: at + w }) } else { k.box('trim', at - w - .012, 0, c, at + w + .012, .09, q.a); this.solids.push({ x0: at - w, x1: at + w, z0: c, z1: q.a }) } c = q.b
      }
      for (const q of o) for (const e of [q.a, q.b]) { const g = e === q.a ? 0 : -.04; axis === 'x' ? k.box('wood', e + g, 0, at - w - .02, e + g + .04, q.head, at + w + .02) : k.box('wood', at - w - .02, 0, e + g, at + w + .02, q.head, e + g + .04) }
    }
    // doors stand open against the wall; the front door is shut
    k.box('wood', 4.2, 0, .02, 5.2, 2.2, .07).box('metal', 5.05, 1, .07, 5.09, 1.25, .12).box('wood', 8.2, 0, 5.56, 8.24, 2.2, 6.42).box('wood', 12.5, 0, 5.56, 12.54, 2.2, 6.4).box('wood', 12.66, 0, 5.3, 13.5, 2.2, 5.34).box('wood', 9.15, 0, 3.32, 9.19, 2.2, 4.14).box('wood', 12.3, 0, 3.32, 12.34, 2.2, 4.14)
    // window reveals and clear glass
    for (const o of OUTER.front) { k.box('glass', o.a, o.sill, 11.1, o.b, o.head, 11.115); if (o.sill) k.box('trim', o.a, o.sill - .03, 10.93, o.b, o.sill, 11.08) }
    for (const o of OUTER.left) k.box('glass', -.13, o.sill, o.a, -.115, o.head, o.b).box('trim', -.1, o.sill - .03, o.a, .07, o.sill, o.b)
    for (const o of OUTER.right) k.box('glass', 17.115, o.sill, o.a, 17.13, o.head, o.b).box('trim', 16.93, o.sill - .03, o.a, 17.1, o.sill, o.b)
    this.group.add(k.build(this.mats)); this.panes()

    const c = new Kit<S>(); c.box('ceiling', 0, CEIL, 0, 17, 3.06, 11)
    const cove = (x0: number, z0: number, x1: number, z1: number, e: number) => { const y = CEIL - .16; c.box('ceiling', x0, y, z0, x1, CEIL, z0 + e).box('ceiling', x0, y, z1 - e, x1, CEIL, z1).box('ceiling', x0, y, z0 + e, x0 + e, CEIL, z1 - e).box('ceiling', x1 - e, y, z0 + e, x1, CEIL, z1 - e)
      const g = .035, a = y + .07; c.box('glow', x0 + e, a, z0 + e, x1 - e, a + .03, z0 + e + g).box('glow', x0 + e, a, z1 - e - g, x1 - e, a + .03, z1 - e).box('glow', x0 + e, a, z0 + e, x0 + e + g, a + .03, z1 - e).box('glow', x1 - e - g, a, z0 + e, x1 - e, a + .03, z1 - e) }
    cove(.02, 4.46, 6.94, 10.98, .6); cove(3.66, .02, 6.94, 4.4, .45); cove(11.56, 5.56, 16.98, 10.98, .5); cove(7.06, 5.56, 11.44, 10.98, .45); cove(12.66, .02, 16.98, 5.44, .45)
    for (const [x, z] of [[.32, 5.6], [.32, 9.6], [6.6, 6.4], [6.6, 8.2], [6.6, 10], [1.2, 1.4], [2.6, 1.4], [1.2, 3.2], [2.6, 3.2], [8.3, 1.2], [8.3, 3], [11.1, 1.2], [11.1, 3], [8, 4.85], [10, 4.85], [11.8, 4.85]]) c.cyl('glow', x, (z < 4.4 && (x < 3.6 || x > 7)) || (z > 4.2 && z < 5.4 && x > 7) ? CEIL - .012 : CEIL - .172, z, .045, .012)
    this.ceiling.add(c.build(this.mats))
    const spot = (x: number, z: number, power: number, angle = 1.15, y = 2.72) => { this.spots.push({ x, y, z, power, angle }) }
    spot(2.4, 8, 26); spot(5, 8, 20); spot(5.3, 2.8, 20); spot(1.9, 2.2, 22); spot(14.2, 8.3, 28); spot(9.2, 8.3, 24); spot(14.8, 2.7, 24); spot(8.3, 2, 14, 1); spot(11.1, 2, 14, 1); spot(9.6, 4.85, 8, .9); spot(4, 12.1, 9, 1.1, 2.9)
  }
  private panes() {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.rain, vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vU;uniform float uRain,uTime,uDay;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){if(uRain<.02)discard;float a=0.,hi=0.;for(int L=0;L<3;L++){float s=L==0?11.:L==1?22.:38.;vec2 p=vU*vec2(s,s*.32);float c=floor(p.x),r=h(vec2(c,float(L)));if(L<2)p.y+=uTime*(.12+r*.35)*(L==0?1.:.6);vec2 g=floor(p),f=fract(p)-.5;float k=h(g+float(L)*7.);if(k>uRain*.62)continue;f.x+=(h(g+3.)-.5)*.5;f.y*=L==2?.5:1.;float R=.10+.12*h(g+9.);vec2 q=f*vec2(1.,3.1);float dr=smoothstep(R,R*.6,length(q));float tr=L<2?smoothstep(.05,.0,abs(f.x))*smoothstep(-.05,.45,f.y)*smoothstep(.5,.4,f.y)*.28:0.;a=max(a,max(dr*.55,tr));hi=max(hi,dr*smoothstep(.1,-.12,q.x+q.y*.8));}
gl_FragColor=vec4(vec3(.35+.65*hi)*(.06+.62*uDay),a*(.35+.5*hi));}` })
    const g: THREE.BufferGeometry[] = [], k = new Kit<S>()
    for (const o of OUTER.front.slice(2)) k.box('glass', o.a, o.sill, 11.13, o.b, o.head, 11.132); for (const o of OUTER.left) k.box('glass', -.14, o.sill, o.a, -.138, o.head, o.b); for (const o of OUTER.right) k.box('glass', 17.138, o.sill, o.a, 17.14, o.head, o.b)
    for (const o of OUTER.front.slice(0, 2)) k.box('glass', o.a, o.sill, 11.13, o.b, o.head, 11.132)
    g.push(k.get('glass')!); const q = new THREE.Mesh(g[0], m); q.renderOrder = 5; this.group.add(q)
  }

  // ---------------------------------------------------------------- built-in kitchen and bathrooms (present in every style)
  private fixed() {
    const k = new Kit<S>()
    // kitchen: L of cabinets, stone counter, hob and chimney, sink under the window
    k.box('dark', .02, 0, .02, 3.5, .1, .55).box('cabinet', .02, .1, .02, 2.75, .86, .6).box('cabinet', .02, .1, .6, .6, .86, 4.3).box('counter', .02, .86, .02, 2.78, .9, .64).box('counter', .02, .86, .64, .64, .9, 4.32).box('tile', .02, .9, .02, 3.54, 1.45, .035)
    k.box('cabinet', .02, 1.5, .02, 1.05, 2.35, .36).box('cabinet', 1.95, 1.5, .02, 2.75, 2.35, .36).box('glow', .1, 1.485, .1, 1, 1.495, .13).box('glow', 2, 1.485, .1, 2.7, 1.495, .13)
    for (let x = .62; x < 2.7; x += .53) k.box('dark', x, .12, .6, x + .006, .84, .603).box('metal', x + .16, .78, .6, x + .38, .795, .62); for (let z = 1.1; z < 4.2; z += .53) k.box('dark', .6, .12, z, .603, .84, z + .006).box('metal', .6, .78, z + .16, .62, .795, z + .38)
    k.box('steel', 2.8, 0, .04, 3.52, 1.85, .7).box('black', 2.8, 1.18, .7, 3.52, 1.19, .705).box('metal', 2.88, .75, .7, 2.9, 1.1, .74).box('metal', 2.88, 1.28, .7, 2.9, 1.62, .74)
    k.box('black', 1.15, .9, .12, 1.87, .915, .54).box('steel', 1.2, 1.62, .03, 1.82, 1.7, .5).box('steel', 1.38, 1.7, .03, 1.64, 2.45, .28); for (const [x, z] of [[1.33, .24], [1.68, .24], [1.33, .43], [1.68, .43]]) k.cyl('dark', x, .915, z, .065, .018)
    k.box('steel', .12, .9, 1.75, .52, .908, 2.45).cyl('steel', .1, .9, 2.1, .014, .3).box('steel', .1, 1.19, 2.09, .3, 1.205, 2.11)
    this.solids.push({ x0: 0, x1: 3.6, z0: 0, z1: .7 }, { x0: 0, x1: .66, z0: 0, z1: 4.4 })
    // bathrooms
    for (const [x0, x1, flip] of [[7.06, 9.64, 0], [9.76, 12.54, 1]] as const) {
      k.box('tile', x0, 0, .02, x1, 2.98, .04).box('tile', x0, 0, .04, x0 + .015, 2.2, 4.1).box('tile', x1 - .015, 0, .04, x1, 2.2, 3.2)
      const v = flip ? x0 + .02 : x0 + .02; k.box('wood', v, .45, 1.55, v + .5, .78, 2.85).box('counter', v, .78, 1.52, v + .54, .82, 2.88).soft('white', v + .28, .88, 2.2, .38, .13, .55, .06).box('mirror', v, 1.1, 1.6, v + .02, 2.05, 2.8).box('glow', v, 2.06, 1.6, v + .04, 2.09, 2.8).cyl('metal', v + .08, .82, 2.2, .013, .24)
      const cx = x0 + 1.75; k.soft('white', cx, .2, .52, .36, .4, .52, .1).soft('white', cx, .42, .55, .38, .05, .5, .02).box('white', cx - .2, .4, .04, cx + .2, .85, .2)
      k.box('glass', x1 - .95, 0, 1.45, x1, 2.05, 1.46).box('metal', x1 - .95, 2.05, 1.44, x1, 2.08, 1.47).cyl('metal', x1 - .5, 2.1, .4, .11, .02).box('metal', x1 - .51, 1, .05, x1 - .49, 2.1, .07).box('metal', x1 - .51, 2.09, .05, x1 - .49, 2.11, .4)
    }
    this.group.add(k.build(this.mats))
  }

  // ---------------------------------------------------------------- furniture
  private rooms() {
    const k = new Kit<S>(), solid = (x0: number, z0: number, x1: number, z1: number) => this.solids.push({ x0, x1, z0, z1 })
    const cushion = (s: S, x: number, y: number, z: number, ry: number, rx = -.28, q = .46) => { const g = new THREE.SphereGeometry(.5, 20, 14), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i) * 2, b = p.getY(i) * 2, c = p.getZ(i) * 2, sq = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), .42); p.setXYZ(i, sq(a) * q / 2 * (1 - .06 * b * b), sq(b) * q / 2 * (1 - .06 * a * a), c * .085) } g.computeVertexNormals(); g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z); k.add(s, g) }
    const drape = (s: S, axis: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, amp = .045) => { const n = Math.ceil((b - a) * 34), g = new THREE.PlaneGeometry(1, 1, n, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = a + (p.getX(i) + .5) * (b - a), v = y0 + (p.getY(i) + .5) * (y1 - y0), o = at + Math.sin(u * 47) * amp + Math.sin(u * 21) * amp * .5; axis === 'x' ? p.setXYZ(i, u, v, o) : p.setXYZ(i, o, v, u) } g.computeVertexNormals(); k.add(s, g) }
    const bed = (x: number, z: number, ry: number, w = 1.85) => {
      const f = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z), t = new Kit<S>(), P = (s: S, ...a: [number, number, number, number, number, number, number?, number?, number?]) => t.soft(s, ...a)
      P('accent', 0, .62, .05, w + 1.3, 1.24, .09, .02); P('wood', 0, .2, 1.12, w + .08, .2, 2.12, .03); P('linen', 0, .42, 1.13, w, .26, 2.05, .09); P('linen', 0, .555, 1.42, w + .1, .07, 1.5, .035); P('throw', 0, .585, 1.82, w + .12, .06, .55, .03)
      for (const s of [-1, 1]) { P('linen', s * w * .24, .66, .42, w * .42, .16, .46, .08, 0, -.35); P('cushB', s * w * .2, .7, .62, .46, .13, .4, .06, 0, -.7); P('wood', s * (w / 2 + .36), .26, .3, .48, .42, .4, .02); P('metal', s * (w / 2 + .36), .3, .505, .16, .015, .02, .005); t.cyl('metal', s * (w / 2 + .36), .47, .28, .05, .02).cyl('metal', s * (w / 2 + .36), .47, .28, .011, .3).cyl('curtain', s * (w / 2 + .36), .72, .28, .14, .22, .1) }
      for (const s of t.slots()) k.add(s, t.get(s)!.applyMatrix4(f))
    }
    // living: L-shaped sofa facing the TV wall, view to the left
    k.soft('rug', 3.35, .022, 7.95, 3.1, .02, 3.5, .01)
    k.soft('dark', 1.35, .1, 7.85, .85, .08, 3.1, .02).soft('sofa', 1.4, .27, 7.85, .98, .26, 3.3, .07).soft('sofa', 1, .58, 7.85, .26, .5, 3.3, .1).soft('sofa', 1.42, .43, 6.27, .98, .4, .2, .08).soft('sofa', 1.42, .43, 9.43, .98, .4, .2, .08)
    for (let i = 0; i < 3; i++) k.soft('sofa', 1.5, .46, 6.87 + i * .98, .78, .18, .95, .07).soft('sofa', 1.2, .68, 6.87 + i * .98, .2, .42, .92, .09, 0, 0)
    k.soft('sofa', 2.3, .27, 9.0, .98, .26, 1.02, .07).soft('sofa', 2.25, .46, 9.0, .95, .18, .95, .07)
    cushion('cushA', 1.42, .77, 6.6, Math.PI / 2); cushion('cushB', 1.46, .76, 7.05, Math.PI / 2 + .25); cushion('cushA', 1.42, .77, 9.05, Math.PI / 2 - .2); cushion('cushB', 1.44, .75, 8.6, Math.PI / 2); solid(.85, 6.15, 2, 9.6); solid(2, 8.5, 2.8, 9.55)
    k.soft('throw', 2.5, .57, 9.02, .5, .03, 1.03, .014)
    k.box('accent', 6.86, .02, 6.1, 6.935, 2.8, 10.4).box('black', 6.79, 1, 7.35, 6.85, 1.98, 9.1).box('glow', 6.85, .98, 7.4, 6.858, .995, 9.05); for (let z = 6.2; z < 10.4; z += .14) if (z < 7.2 || z > 9.25) k.box('wood', 6.82, .02, z, 6.87, 2.8, z + .06)
    solid(6.4, 7, 7, 9.5); solid(2.7, 7.4, 3.9, 8.5)
    k.cyl('metal', .55, .02, 5.35, .17, .025).cyl('metal', .55, .04, 5.35, .012, 1.5).cyl('curtain', .55, 1.42, 5.35, .24, .32, .18)
    drape('curtain', 'x', 10.86, .08, .75, .03, 2.8); drape('curtain', 'x', 10.86, 6.2, 6.85, .03, 2.8); drape('sheer', 'x', 10.79, .75, 1.7, .03, 2.8, .03); drape('curtain', 'z', .13, 5.55, 6.05, .03, 2.8); drape('curtain', 'z', .13, 10.1, 10.6, .03, 2.8)
    this.pic(k, 'art1', 'x', 4.47, .95, 2.75, 1.05, 2.15, 1)
    // dining, with a small brass-and-wood pooja shelf beside the entrance
    k.soft('wood', 5.35, .74, 2.95, .98, .045, 1.9, .02); for (const z of [2.35, 3.55]) k.soft('dark', 5.35, .37, z, .55, .72, .07, .02)
    solid(4.4, 2, 6.35, 3.9)
    for (const z of [2.4, 2.95, 3.5]) k.cyl('metal', 5.35, 1.78, z, .1, .16, .035).cyl('black', 5.35, 1.94, z, .003, 1.04, .003, 6).cyl('glow', 5.35, 1.77, z, .07, .012)
    k.box('wood', 6.55, .55, .35, 6.93, .6, 1.35).box('wood', 6.9, .6, .35, 6.93, 1.9, 1.35).box('wood', 6.55, 1.88, .35, 6.93, 1.92, 1.35).box('metal', 6.885, .85, .6, 6.9, 1.65, 1.1).box('glow', 6.6, 1.865, .4, 6.63, 1.878, 1.3); solid(6.5, .3, 7, 1.4)
    this.pic(k, 'art2', 'z', 3.67, .75, 1.75, 1.05, 2.05, 1)
    // bedrooms
    bed(14.6, 5.6, 0); solid(13.1, 5.5, 16.1, 7.8); k.soft('rug', 14.6, .022, 8, 3, .02, 1.6, .01).soft('sofa', 14.6, .24, 8.25, 1.35, .4, .42, .06)
    const robe = (x0: number, z0: number, x1: number, z1: number, ax: 'x' | 'z', face: number) => { k.box('cabinet', x0, 0, z0, x1, 2.6, z1); const n = Math.round((ax === 'x' ? x1 - x0 : z1 - z0) / .6); for (let i = 1; i < n; i++) { const c = (ax === 'x' ? x0 + (x1 - x0) * i / n : z0 + (z1 - z0) * i / n); ax === 'x' ? k.box('dark', c, .06, face - .002, c + .006, 2.56, face + .002).box('metal', c - .05, .95, face - .012, c - .035, 1.4, face + .012) : k.box('dark', face - .002, .06, c, face + .002, 2.56, c + .006).box('metal', face - .012, .95, c - .05, face + .012, 1.4, c - .035) } solid(x0, z0, x1, z1) }
    robe(11.57, 7.9, 12.15, 10.6, 'z', 12.15); drape('curtain', 'x', 10.86, 11.65, 12.2, .03, 2.8); drape('curtain', 'x', 10.86, 16.3, 16.9, .03, 2.8); this.pic(k, 'art3', 'z', 16.93, 5.9, 6.9, 1.1, 2, -1)
    bed(11.43, 8.35, -Math.PI / 2, 1.6); solid(9.1, 7.2, 11.5, 9.5); robe(8.9, 5.57, 11.4, 6.15, 'x', 6.15); k.soft('wood', 7.36, .75, 9.4, .58, .04, 1.4, .01); for (const z of [8.75, 10.05]) k.box('dark', 7.1, 0, z, 7.62, .73, z + .03); solid(7, 8.7, 7.7, 10.1);
    drape('curtain', 'x', 10.86, 7.1, 7.75, .03, 2.8); drape('curtain', 'x', 10.86, 10.85, 11.4, .03, 2.8); this.pic(k, 'art2', 'z', 7.07, 9, 9.8, 1.2, 2, 1)
    bed(14.75, .1, 0, 1.6); solid(13.4, 0, 16.1, 2.3); robe(14.1, 4.86, 16.9, 5.43, 'x', 4.86); drape('curtain', 'z', 16.88, .5, 1.02, .03, 2.75); drape('curtain', 'z', 16.88, 4, 4.5, .03, 2.75); this.pic(k, 'art1', 'z', 12.67, 1.4, 2.6, 1.1, 1.95, 1)
    this.furniture.add(k.build(this.mats))
  }
  private pic(k: Kit<S>, s: S, axis: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, dir: number) {
    const t = .025 * dir; axis === 'x' ? k.box('black', a - .03, y0 - .03, Math.min(at, at + t), b + .03, y1 + .03, Math.max(at, at + t)) : k.box('black', Math.min(at, at + t), y0 - .03, a - .03, Math.max(at, at + t), y1 + .03, b + .03)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, y1 - y0), this.mats[s]); axis === 'x' ? m.position.set((a + b) / 2, (y0 + y1) / 2, at + t * 1.15) : m.position.set(at + t * 1.15, (y0 + y1) / 2, (a + b) / 2); m.rotation.y = axis === 'x' ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2; this.furniture.add(m)
  }

  /** Poly Haven models (CC0) for the pieces that benefit most from real scans. */
  async loadModels(get = (id: string): Promise<THREE.Object3D> => new GLTFLoader().loadAsync(`/models/${id}/${id}.gltf`).then(g => g.scene)) {
    const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s = 1) => { const c = o.clone(); c.position.set(x, y, z); c.rotation.y = ry; c.scale.setScalar(s); c.userData.zone = zone(x, z); this.furniture.add(c); return c }
    const items: [string, (o: THREE.Object3D) => void][] = [
      ['modern_wooden_cabinet', o => { put(o, 6.62, 0, 8.22, -Math.PI / 2, .82) }], ['coffee_table_round_01', o => { put(o, 3.3, .03, 7.75, 0, .8) }], ['mid_century_lounge_chair', o => { put(o, 4.7, .02, 10.1, -2.5, .82); this.solids.push({ x0: 4.3, x1: 5.1, z0: 9.7, z1: 10.5 }) }],
      ['modern_arm_chair_01', o => { put(o, 15.9, .02, 9.9, -2.3, .85) }], ['potted_plant_01', o => { put(o, 6.35, 0, 10.3, .4, 1) }], ['potted_plant_02', o => { put(o, .3, .1, 12.7, .3, .85) }],
      ['potted_plant_04', o => { put(o, 10.9, 0, 12.7, 2, 2.6); put(o, 16.5, 0, 6.3, .4, 2.6); put(o, .55, 0, 10.6, 1, 2.8); put(o, .3, .9, 3.9, 1) }], ['ceramic_vase_01', o => { put(o, 6.6, .56, 7.55, 0, .8); put(o, 5.35, .765, 2.75, 0, .75) }], ['brass_vase_01', o => { put(o, 6.72, .6, .5, 0, .5) }], ['brass_diya_lantern', o => { put(o, 6.72, 1.42, 1.15, 0, 1) }], ['brass_pot_01', o => { put(o, 1.68, .933, .26, 0, .62) }],
      ['dining_chair_02', o => { for (const z of [2.3, 2.95, 3.6]) { put(o, 4.66, 0, z, Math.PI / 2); put(o, 6.04, 0, z, -Math.PI / 2) } put(o, 7.98, 0, 9.4, -Math.PI / 2) }], ['side_table_01', o => { put(o, 5.42, 0, 10.42, .2); put(o, .42, 0, 10.1, Math.PI / 2, .9) }],
      ['wall_clock', o => { put(o, 3.665, 1.85, 2.4, Math.PI / 2, 1.15) }], ['tea_set_01', o => { put(o, 5.35, .765, 3.45, Math.PI / 2, .8) }], ['wooden_bowl_01', o => { put(o, 3.05, .42, 8.02, .4, .9); put(o, .3, .9, 1.25, 0, 1) }], ['wooden_cutting_board', o => { put(o, 2.35, .9, .34, .1, 1) }],
      ['calathea_orbifolia_01', o => { const c = o.getObjectByName('calathea_orbifolia_01_a'); if (c) { const p = new THREE.Group(); c.position.set(0, 0, 0); p.add(c); put(p, 5.42, .55, 10.42, .6, .75) } }], ['wooden_display_shelves_01', o => { put(o, 12.88, 0, 3.55, 0, 1) }], ['ceramic_vase_03', o => { put(o, 12.88, 1.2, 3.55); put(o, 7.32, .77, 8.55, 0, .6) }],
      ['carved_wooden_elephant', o => { put(o, 3.45, .42, 7.6, .8, 1.6); put(o, 6.72, .6, .85, -Math.PI / 2, 2.2) }], ['desk_lamp_arm_01', o => { put(o, 7.3, .85, 9.85, 1.2, .7) }], ['standing_picture_frame_01', o => { put(o, 6.6, .56, 9, Math.PI, 1) }], ['outdoor_table_chair_set_01', o => { put(o, 7.6, 0, 12.2, Math.PI / 2, 1) }],
      ['ceiling_fan', o => { for (const [x, z] of [[3.5, 7.9], [14.2, 8.4], [9.2, 8.3], [14.8, 2.8]]) { const f = put(o, x, 2.98, z); f.getObjectByName('ceiling_fan_blades') && this.fans.push(f.getObjectByName('ceiling_fan_blades')!); this.furniture.remove(f); this.ceiling.add(f) } }],
    ]
    await Promise.all(items.map(async ([id, fn]) => {
      try { const o = await get(id); o.traverse(q => { const m = q as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; for (const t of Array.isArray(m.material) ? m.material : [m.material]) this.materials.add(t as THREE.MeshStandardMaterial) } }); fn(o) }
      catch (e) { console.warn(`Model ${id} did not load`, e) }
    }))
    this.solids.push({ x0: 12.6, x1: 13.1, z0: 3, z1: 4.1 }); for (const m of this.materials) if (m !== this.mats.glow && m !== this.mats.glass && m !== this.mats.mirror) litByGrid(m)
  }

  /** Keeps a scan's grain but levels its brightness, so each style's tint decides the colour. */
  private levelled(name: string, t: THREE.Texture) {
    new THREE.ImageLoader().load(`/tex/${name}.jpg`, img => {
      const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 1024, 1024); const d = g.getImageData(0, 0, 1024, 1024), p = d.data; let sum = 0
      for (let i = 0; i < p.length; i += 4) sum += p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11
      const mean = sum / (p.length / 4), gain = /plaster/.test(name) ? .22 : Math.min(1.1, 46 / Math.max(20, mean) + .35)
      for (let i = 0; i < p.length; i += 4) { const v = 222 + ((p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11) - mean) * gain; p[i] = p[i + 1] = p[i + 2] = v } g.putImageData(d, 0, 0); t.image = c; t.needsUpdate = true
    })
  }
  private texture(name: string, k: number, srgb: boolean) {
    const key = `${name}@${k}`; let t = this.tex.get(key)
    if (!t) { if (srgb && !/veneer|laminate|parquet|terrazzo/.test(name)) { t = new THREE.Texture(); this.levelled(name, t) } else t = this.loader.load(`/tex/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(k); t.anisotropy = this.maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; this.tex.set(key, t) } return t
  }
  setStyle(style: Style, own: Own = {}) {
    const mine: Palette = { ...(own.wall && { wall: { c: own.wall, t: 'white_plaster_02', k: .5, r: .95, n: .12 } }), ...(own.floor && { floor: FLOORS[own.floor].look }), ...(own.sofa && { sofa: { c: own.sofa, t: 'rough_linen', k: 2.6, r: 1, n: .8 } }), ...(own.curtain && { curtain: { c: own.curtain, t: 'rough_linen', k: 1.4, r: 1 } }) }
    for (const [s, base] of Object.entries(BASE) as [keyof typeof BASE, Look][]) {
      const l = mine[s] ?? LOOKS[style][s] ?? base, m = this.mats[s], had = !!m.map
      m.color.set(l.c); m.roughness = l.r ?? 1; m.metalness = l.m ?? 0; m.map = l.t ? this.texture(`${l.t}_c`, l.k!, true) : null; m.normalMap = l.t ? this.texture(`${l.t}_n`, l.k!, false) : null; m.normalScale.setScalar(l.n ?? .7); if (had !== !!m.map) m.needsUpdate = true
    }
    this.furniture.visible = style !== 'empty'
  }
  /** on: 0 to 1, how far the lamps are turned up. */
  setLamps(on: number) { gi.uGiLamp.value.set(1, .8, .58).multiplyScalar(on * 1.25); this.mats.glow.emissiveIntensity = .2 + on * 2.2 }
  boost(k: number) { for (const m of this.materials) m.envMapIntensity = k }
  /** Shows only the pieces that can be seen from where the visitor stands. Pass null for everything. */
  cull(x: number, z: number, all: boolean) {
    const seen = (id: string) => all || SIGHT[zone(x, z)].includes(id)
    for (const o of [...this.furniture.children, ...this.fans.map(f => { let p = f; while (p.parent && p.parent !== this.ceiling) p = p.parent; return p })]) if (o.userData.zone) o.visible = seen(o.userData.zone)
  }
  setProbe(env: THREE.Texture, k: number) { for (const m of this.materials) { if (!m.envMap) m.needsUpdate = true; m.envMap = env; m.envMapIntensity = k } }
}

/** Three original prints, drawn in code. */
function art(n: number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d')!; g.fillStyle = '#efe6d6'; g.fillRect(0, 0, 512, 320)
  if (n === 1) { // sun over the bay
    g.fillStyle = '#d8743a'; g.beginPath(); g.arc(340, 150, 70, 0, 7); g.fill(); for (let i = 0; i < 9; i++) { g.fillStyle = ['#2d4a52', '#466a6c', '#c99a62', '#7d4a2c'][i % 4]; g.globalAlpha = .82; g.beginPath(); g.moveTo(0, 320); for (let x = 0; x <= 512; x += 8) g.lineTo(x, 190 + i * 15 + Math.sin(x / 52 + i * 1.3) * 11); g.lineTo(512, 320); g.fill() } g.globalAlpha = 1
  } else if (n === 2) { // arches
    for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) { g.strokeStyle = ['#7a3b22', '#2f4b46', '#b98a4a', '#1f2324'][(i + k) % 4]; g.lineWidth = 6; const r = 44 - k * 11; g.beginPath(); g.moveTo(56 + i * 100 - r, 290); g.lineTo(56 + i * 100 - r, 130 + (i % 2) * 34); g.arc(56 + i * 100, 130 + (i % 2) * 34, r, Math.PI, 0); g.lineTo(56 + i * 100 + r, 290); g.stroke() }
  } else { g.fillStyle = '#26383a'; g.fillRect(0, 0, 512, 320); for (let i = 0; i < 44; i++) { const a = i * 2.4, r = 9 * Math.sqrt(i) * 2.1; g.fillStyle = i % 3 ? '#d9b36c' : '#e9ddc4'; g.beginPath(); g.ellipse(256 + Math.cos(a) * r, 160 + Math.sin(a) * r, 15, 6, a, 0, 7); g.fill() } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
