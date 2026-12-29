import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { FLOORS, type Own, type Style } from '../config'
import { gi, litByGrid } from './gi'
import { Kit } from './kit'
import { OUTER } from './tower'

type S = 'floor' | 'wall' | 'accent' | 'ceiling' | 'trim' | 'wood' | 'dark' | 'sofa' | 'cushA' | 'cushB' | 'rug' | 'curtain' | 'sheer' | 'linen' | 'throw' | 'counter' | 'cabinet' | 'metal' | 'black' | 'tile' | 'splash' | 'wet' | 'towel' | 'screen' | 'deck' | 'glass' | 'mirror' | 'glow' | 'white' | 'art1' | 'art2' | 'art3' | 'steel'
interface Look { c: number; t?: string; k?: number; r?: number; m?: number; n?: number }
type Palette = Partial<Record<S, Look>>
/** c: tint, t: texture, k: texture repeat per metre, r: roughness, m: metalness, n: bump strength. */
const BASE: Record<Exclude<S, 'art1' | 'art2' | 'art3'>, Look> = {
  floor: { c: 0xf0e8dc, t: 'marble_01', k: .42, r: .16, n: .06 }, wall: { c: 0xf3efe8, t: 'white_plaster_02', k: .5, r: .95, n: .12 }, accent: { c: 0xffffff, t: 'walnut_veneer', k: .7, r: .55 }, ceiling: { c: 0xf8f5ef, r: 1 }, trim: { c: 0xf3eee4, r: .6 },
  wood: { c: 0xffffff, t: 'walnut_veneer', k: .9, r: .5 }, dark: { c: 0x3a2a20, r: .55 }, sofa: { c: 0xd9d2c6, t: 'rough_linen', k: 2.6, r: 1, n: .8 }, cushA: { c: 0xa8663f, t: 'rough_linen', k: 3, r: 1 }, cushB: { c: 0x3f5a52, t: 'rough_linen', k: 3, r: 1 },
  rug: { c: 0xd8c9b0, t: 'poly_wool_herringbone', k: 1.6, r: 1 }, curtain: { c: 0xe9dfcd, t: 'rough_linen', k: 1.4, r: 1 }, sheer: { c: 0xffffff, r: 1 }, linen: { c: 0xf7f2e8, t: 'rough_linen', k: 1.6, r: 1 }, throw: { c: 0x9c7a5c, t: 'poly_wool_herringbone', k: 2, r: 1 },
  counter: { c: 0xf1ece4, t: 'slab#1x1', k: .42, r: .14, n: .03 }, cabinet: { c: 0xe9e1d2, r: .42 }, metal: { c: 0xb08a4f, r: .28, m: 1 }, black: { c: 0x101112, r: .18 }, tile: { c: 0xf6f1e8, t: 'slab#4x2', k: 1 / 2.4, r: .16, n: .5 }, splash: { c: 0xf4f0e6, t: 'glaze#24x8', k: 1 / 1.68, r: .12, n: .9 }, wet: { c: 0x8f867a, t: 'slab#4x4', k: 1 / 2.4, r: .34, n: .5 }, towel: { c: 0xf2ede3, t: 'terry_cloth', k: 3, r: 1, n: 1 }, deck: { c: 0xa9794f, t: 'wood_floor_deck', k: .5, r: .8 },
  glass: { c: 0xdfeeee, r: .03 }, screen: { c: 0xcfe2dd, r: .04 }, mirror: { c: 0xdfe4e4, r: .02, m: 1 }, glow: { c: 0xffffff, r: 1 }, white: { c: 0xf7f6f2, r: .16 }, steel: { c: 0xb9bcbd, r: .28, m: .95 },
}
const LOOKS: Record<Style, Palette> = {
  empty: { floor: { c: 0xe9ddc8, t: 'marble_01', k: .42, r: .35, n: .12 }, wall: { c: 0xefe8db, t: 'white_plaster_02', k: .5, r: .95, n: .2 }, accent: { c: 0xefe8db, t: 'white_plaster_02', k: .5, r: .95, n: .2 } },
  warm: {},
  mono: { floor: { c: 0xe8e8e8, t: 'large_grey_tiles', k: .45, r: .4, n: .3 }, wall: { c: 0xf1f1ef, t: 'white_plaster_02', k: .5, r: .95, n: .2 }, accent: { c: 0x8f9294, t: 'white_plaster_02', k: .5, r: .9 }, wood: { c: 0x6a6766, t: 'black_oak_veneer', k: .9, r: .5 }, sofa: { c: 0x2b2c2e, t: 'brown_leather', k: 1.4, r: .5 }, cushA: { c: 0xf2f2f0, t: 'rough_linen', k: 3, r: 1 }, cushB: { c: 0x8b8d8f, t: 'rough_linen', k: 3, r: 1 }, rug: { c: 0xb9babb, t: 'poly_wool_herringbone', k: 1.6, r: 1 }, curtain: { c: 0xdededc, t: 'rough_linen', k: 1.4, r: 1 }, throw: { c: 0x4a4c4f, t: 'poly_wool_herringbone', k: 2, r: 1 }, cabinet: { c: 0x36383a, r: .4 }, counter: { c: 0xe9e9e7, t: 'slab#1x1', k: .42, r: .16, n: .03 }, wet: { c: 0x55585a, t: 'slab#4x4', k: 1 / 2.4, r: .4, n: .5 }, metal: { c: 0x18191a, r: .35, m: .8 } },
  dark: { floor: { c: 0x9c8b7c, t: 'laminate_floor_02', k: .5, r: .45, n: .5 }, wall: { c: 0x55534f, t: 'white_plaster_02', k: .5, r: .92, n: .3 }, accent: { c: 0x8a7a6c, t: 'black_oak_veneer', k: .7, r: .5 }, ceiling: { c: 0xb9b4ab, r: 1 }, wood: { c: 0xb09a86, t: 'walnut_veneer', k: .9, r: .5 }, sofa: { c: 0x4d4a48, t: 'rough_linen', k: 2.6, r: 1, n: .8 }, cushA: { c: 0xd9561f, t: 'rough_linen', k: 3, r: 1 }, cushB: { c: 0xc8c0b4, t: 'rough_linen', k: 3, r: 1 }, rug: { c: 0xc24d1c, t: 'poly_wool_herringbone', k: 1.6, r: 1 }, curtain: { c: 0x6b655d, t: 'rough_linen', k: 1.4, r: 1 }, linen: { c: 0xcfc8bc, t: 'rough_linen', k: 1.6, r: 1 }, throw: { c: 0xb04a1d, t: 'poly_wool_herringbone', k: 2, r: 1 }, cabinet: { c: 0x2a2826, r: .4 }, counter: { c: 0x4b4744, t: 'slab#1x1', k: .42, r: .18, n: .03 }, tile: { c: 0x8c8780, t: 'slab#4x2', k: 1 / 2.4, r: .2, n: .5 }, splash: { c: 0x5d6a63, t: 'glaze#24x8', k: 1 / 1.68, r: .14, n: .9 }, wet: { c: 0x4a4642, t: 'slab#4x4', k: 1 / 2.4, r: .4, n: .5 } },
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
  /** Fitted kitchen and bathroom pieces, kept in every style, even an empty flat. */
  fixtures = new THREE.Group()
  private mirrors: { m: Reflector; x0: number; x1: number }[] = []
  materials = new Set<THREE.MeshStandardMaterial>()
  solids: Solid[] = []
  fans: THREE.Object3D[] = []
  /** Rain running down the panes. */
  rain = { uRain: { value: 0 }, uTime: { value: 0 }, uDay: { value: 1 } }
  spots: { x: number; y: number; z: number; power: number; angle: number }[] = []
  private mats = {} as Record<S, THREE.MeshStandardMaterial>
  private sofa?: { m: THREE.MeshStandardMaterial; mean: THREE.Color }
  private bulbs?: THREE.MeshStandardMaterial
  private dye?: number
  private tex = new Map<string, THREE.Texture>()
  private loader = new THREE.TextureLoader()

  constructor(private maxAniso: number) {
    for (const s of [...Object.keys(BASE), 'art1', 'art2', 'art3'] as S[]) { const m = this.mats[s] = new THREE.MeshStandardMaterial(); this.materials.add(m) }
    const M = this.mats
    Object.assign(M.glass, { transparent: true, opacity: .07, depthWrite: false }); Object.assign(M.screen, { transparent: true, opacity: .17, depthWrite: false }); Object.assign(M.sheer, { transparent: true, opacity: .42, side: THREE.DoubleSide, depthWrite: false }); M.curtain.side = THREE.DoubleSide
    M.glow.emissive.set(0xffdcb0); [1, 2, 3].forEach(i => { const m = M[`art${i}` as S]; m.map = art(i); m.roughness = .8 })
    this.shell(); this.fixed(); this.rooms(); this.group.add(this.ceiling, this.furniture, this.fixtures); this.setStyle('warm')
  }

  // ---------------------------------------------------------------- structure
  private shell() {
    const k = new Kit<S>(), h = 3.06, d = (a: number, b: number) => ({ a, b, sill: 0, head: 2.25 }), t = .12, w = t / 2
    k.box('floor', 0, 0, 0, 17, .012, 11).box('wet', 7.06, .012, 0, 12.54, .02, 4.14).box('deck', -.2, -.03, 11.25, 11.6, .004, 13.12)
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
    for (const [x, z] of [[.32, 5.6], [.32, 9.6], [6.6, 6.4], [6.6, 8.2], [6.6, 10], [1.2, 1.4], [2.6, 1.4], [1.2, 3.2], [2.6, 3.2], [7.75, 2.2], [9.09, .75], [8.35, 3.3], [10.45, 2.2], [11.99, .75], [11.05, 3.3], [8, 4.85], [10, 4.85], [11.8, 4.85]]) c.cyl('glow', x, (z < 4.4 && (x < 3.6 || x > 7)) || (z > 4.2 && z < 5.4 && x > 7) ? CEIL - .012 : CEIL - .172, z, .045, .012)
    this.ceiling.add(c.build(this.mats))
    const spot = (x: number, z: number, power: number, angle = 1.15, y = 2.72) => { this.spots.push({ x, y, z, power, angle }) }
    spot(2.4, 8, 26); spot(5, 8, 20); spot(5.3, 2.8, 20); spot(1.9, 2.2, 22); spot(14.2, 8.3, 28); spot(9.2, 8.3, 24); spot(14.8, 2.7, 24); for (const [x, z] of [[7.75, 2.2], [9.09, .75], [8.35, 3.3], [10.45, 2.2], [11.99, .75], [11.05, 3.3]]) spot(x, z, 13, 1.2); spot(9.6, 4.85, 8, .9); spot(4, 12.1, 9, 1.1, 2.9)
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
    const k = new Kit<S>(), F = .6
    /** A cabinet front with a thin shadow gap. ax: the way it runs. bar: 'v' upright handle, 'h' level handle. */
    const front = (slot: S, ax: 'x' | 'z', a: number, b: number, y0: number, y1: number, face: number, bar?: 'l' | 'r' | 'h', shaker = false) => {
      const g = .002, put = (s: S, u0: number, v0: number, u1: number, v1: number, d0: number, d1: number) => ax === 'x' ? k.box(s, u0, v0, face + d0, u1, v1, face + d1) : k.box(s, face + d0, v0, u0, face + d1, v1, u1)
      a += g; b -= g; y0 += g; y1 -= g
      if (shaker) { const w = .06; put(slot, a, y0, b, y1, -.02, -.007); put(slot, a, y0, a + w, y1, -.007, 0); put(slot, b - w, y0, b, y1, -.007, 0); put(slot, a + w, y0, b - w, y0 + w, -.007, 0); put(slot, a + w, y1 - w, b - w, y1, -.007, 0) } else put(slot, a, y0, b, y1, -.02, 0)
      if (!bar) return
      if (bar === 'h') { const m = (a + b) / 2, l = Math.min(.13, (b - a) / 2 - .06), y = y1 - .045; put('metal', m - l, y - .005, m + l, y + .005, .024, .034); for (const q of [m - l + .015, m + l - .023]) put('metal', q, y - .004, q + .008, y + .004, 0, .026) }
      else { const u = bar === 'l' ? a + .035 : b - .045, top = y0 > 1 ? y0 + .28 : y1 - .05; put('metal', u, top - .22, u + .01, top, .024, .034); for (const v of [top - .205, top - .023]) put('metal', u + .001, v, u + .009, v + .008, 0, .026) }
    }
    // kitchen: walnut lower units, stone worktop with a cut-out for the sink, glazed tile, framed wall units
    k.box('black', .02, 0, .02, 2.75, .1, .54).box('black', .02, 0, .54, .54, .1, 4.3)
    k.box('dark', .02, .1, .02, 2.73, .86, F - .021).box('dark', .02, .1, F - .021, F - .021, .86, 1.62).box('dark', .02, .1, 1.62, F - .021, .5, 2.58).box('dark', .02, .1, 2.58, F - .021, .86, 4.3).box('wood', 2.73, .1, .02, 2.75, .86, F)
    for (const [y0, y1] of [[.1, .38], [.38, .66], [.66, .86]]) { front('wood', 'x', .622, 1.2, y0, y1, F, 'h'); front('wood', 'z', 3.12, 3.7, y0, y1, F, 'h'); front('wood', 'z', 3.7, 4.3, y0, y1, F, 'h') }
    front('wood', 'x', 1.2, 1.8, .1, .15, F); front('wood', 'x', 1.2, 1.8, .745, .86, F); front('wood', 'x', 1.8, 2.265, .1, .86, F, 'r'); front('wood', 'x', 2.265, 2.73, .1, .86, F, 'l')
    front('wood', 'z', .622, 1.14, .1, .86, F, 'r'); front('wood', 'z', 1.14, 1.66, .1, .86, F, 'l'); front('wood', 'z', 1.66, 2.1, .1, .86, F, 'r'); front('wood', 'z', 2.1, 2.54, .1, .86, F, 'l'); front('steel', 'z', 2.54, 3.12, .1, .86, F, 'h')
    k.box('counter', .02, .86, .02, 2.77, .9, .64).box('counter', .02, .86, .64, .64, .9, 1.72).box('counter', .02, .86, 1.72, .085, .9, 2.48).box('counter', .585, .86, 1.72, .64, .9, 2.48).box('counter', .02, .86, 2.48, .64, .9, 4.33)
    k.box('splash', .02, .9, .02, 3.54, 1.5, .032).box('splash', 1.05, 1.5, .02, 1.95, 2.96, .032).box('splash', .02, .9, .032, .032, 1.02, 4.33)
    const upper = (x0: number, x1: number, y0: number, y1: number, d: number, n: number) => { k.box('cabinet', x0, y0, .02, x1, y1, d - .021); for (let i = 0; i < n; i++) front('cabinet', 'x', x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n, y0, y1, d, i % 2 ? 'l' : 'r', true) }
    upper(.02, 1.05, 1.5, 2.6, .37, 2); upper(1.95, 2.75, 1.5, 2.6, .37, 2); upper(2.77, 3.54, 1.84, 2.6, .6, 2); k.box('cabinet', 2.75, 0, .02, 2.77, 2.6, .6)
    k.box('glow', .1, 1.49, .3, 1, 1.498, .315).box('glow', 2, 1.49, .3, 2.7, 1.498, .315)
    // gas hob: glass top, brass burners, cast-iron grates and knobs
    k.soft('black', 1.5, .906, .33, .74, .014, .5, .006)
    for (const [x, z, r] of [[1.29, .22, .036], [1.7, .22, .045], [1.29, .42, .045], [1.7, .42, .036]]) { k.cyl('steel', x, .913, z, r + .018, .006).cyl('metal', x, .919, z, r, .014).cyl('dark', x, .933, z, r * .86, .007); for (let i = 0; i < 4; i++) { const c = i % 2, d = i < 2 ? -1 : 1, m = d * .068; c ? k.box('black', x + m - .034, .944, z - .004, x + m + .034, .954, z + .004) : k.box('black', x - .004, .944, z + m - .034, x + .004, .954, z + m + .034) } }
    for (const x of [1.29, 1.7]) { k.box('black', x - .13, .944, .125, x + .13, .954, .133).box('black', x - .13, .944, .507, x + .13, .954, .515).box('black', x - .13, .944, .133, x - .122, .954, .507).box('black', x + .122, .944, .133, x + .13, .954, .507).box('black', x - .13, .944, .316, x + .13, .954, .324); for (const [i, j] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) k.box('black', x + i * .126 - .005, .912, j ? .505 : .125, x + i * .126 + .005, .946, j ? .515 : .135) }
    for (const z of [.2, .285, .37, .455]) k.cyl('steel', 1.495, .913, z, .017, .018, .015).box('black', 1.4935, .931, z - .014, 1.4965, .9325, z + .002)
    // chimney hood: a slim canopy that tapers into the duct
    const hood = new THREE.BoxGeometry(.88, .24, .46).toNonIndexed(), hp = hood.attributes.position; for (let i = 0; i < hp.count; i++) if (hp.getY(i) > 0) hp.setXYZ(i, hp.getX(i) * .34, hp.getY(i), (hp.getZ(i) + .23) * .56 - .23)
    hood.computeVertexNormals(); hood.translate(1.5, 1.82, .265); k.add('steel', hood).box('steel', 1.055, 1.645, .032, 1.945, 1.7, .5).box('steel', 1.35, 1.94, .032, 1.65, 2.98, .292).box('black', 1.4, 1.66, .5, 1.6, 1.685, .502).box('black', 1.1, 1.64, .07, 1.9, 1.646, .46); for (const x of [1.22, 1.78]) k.cyl('glow', x, 1.634, .44, .025, .006)
    this.solids.push({ x0: 0, x1: 3.6, z0: 0, z1: .7 }, { x0: 0, x1: .66, z0: 0, z1: 4.4 })
    // bathrooms: large marble tiles with real joints, a glazed shower wall and a glass enclosure
    for (const [x0, x1, second] of [[7.06, 9.64, 0], [9.76, 12.54, 1]] as const) {
      const s0 = x1 - 1.1, sz = 1.45
      k.box('tile', x0, 0, .02, s0, 2.98, .04).box('splash', s0, 0, .02, x1, 2.98, .04).box('tile', x0, 0, .04, x0 + .015, 2.98, 4.13).box('tile', x1 - .015, 0, .04, x1, 2.98, 4.13)
      k.box('counter', s0 - .03, .02, .04, s0 + .03, .07, sz + .03).box('counter', s0 + .03, .02, sz - .03, x1 - .015, .07, sz + .03).box('steel', s0 + .2, .02, .1, x1 - .2, .024, .16)
      k.box('screen', s0 - .004, .07, .04, s0 + .004, 2.1, sz).box('screen', s0 + .02, .08, sz - .004, x1 - .03, 2.1, sz + .004)
      k.box('steel', s0 - .012, 2.1, .04, s0 + .012, 2.125, sz + .012).box('steel', s0, 2.1, sz - .012, x1 - .015, 2.125, sz + .012).box('steel', s0 - .01, .07, sz - .01, s0 + .01, 2.1, sz + .01).box('steel', s0 - .01, .07, .04, s0 + .01, 2.1, .055)
      for (const y of [.4, 1.8]) k.box('steel', x1 - .075, y, sz - .012, x1 - .015, y + .08, sz + .012); k.cyl('steel', s0 + .1, .95, sz + .045, .008, .3); for (const y of [.97, 1.22]) k.box('steel', s0 + .094, y, sz, s0 + .106, y + .01, sz + .045)
      // stone shelf in the shower with bottles
      k.box('counter', x1 - .13, 1.12, .3, x1 - .015, 1.14, .85); for (const [z, h, c] of [[.42, .17, 'white'], [.53, .2, 'dark'], [.63, .14, 'wood']] as [number, number, S][]) k.cyl(c, x1 - .07, 1.14, z, .027, h).cyl('black', x1 - .07, 1.14 + h, z, .012, .03).box('black', x1 - .11, 1.165 + h, z - .005, x1 - .06, 1.175 + h, z + .005)
      // shelf above the toilet, towel rail with a towel over it
      k.box('wood', x0 + .4, 1.4, .04, x0 + 1.12, 1.43, .24)
      if (!second) { const x = x1 - .085, y = 1.32; const rail = new THREE.CylinderGeometry(.008, .008, .66, 12); rail.rotateX(Math.PI / 2); rail.translate(x, y, 2.35); k.add('steel', rail); for (const z of [2.04, 2.66]) k.box('steel', x, y - .008, z - .008, x1 - .014, y + .008, z + .008)
        k.soft('towel', x - .016, y - .29, 2.33, .016, .6, .42, .008).soft('towel', x + .016, y - .22, 2.33, .016, .46, .42, .008); const top = new THREE.CylinderGeometry(.024, .024, .414, 14, 1, false, 0, Math.PI); top.rotateZ(Math.PI / 2); top.rotateY(Math.PI / 2); top.translate(x, y, 2.33); k.add('towel', top) }
      else for (const z of [2.2, 2.45]) k.box('steel', x1 - .05, 1.72, z - .012, x1 - .014, 1.735, z + .012).box('steel', x1 - .055, 1.72, z - .012, x1 - .045, 1.76, z + .012)
      // mirror: a true reflection while someone is in the room, a cheaper polished surface otherwise
      const w = second ? .92 : .84, h = second ? .92 : .84, y = 1.64, mz = 2.2, r = second ? .459 : .05, disc = (o: number, d: number) => { const e = r + o, W = w / 2 + o, H = h / 2 + o, p = new THREE.Shape(); p.moveTo(-W + e, -H); p.lineTo(W - e, -H); p.absarc(W - e, -H + e, e, -Math.PI / 2, 0); p.lineTo(W, H - e); p.absarc(W - e, H - e, e, 0, Math.PI / 2); p.lineTo(-W + e, H); p.absarc(-W + e, H - e, e, Math.PI / 2, Math.PI); p.lineTo(-W, -H + e); p.absarc(-W + e, -H + e, e, Math.PI, Math.PI * 1.5); const g = d ? new THREE.ExtrudeGeometry(p, { depth: d, bevelEnabled: false, curveSegments: 24 }) : new THREE.ShapeGeometry(p, 24); g.rotateY(Math.PI / 2); return g }
      const at = x0 + .015, lay = (s: S, g: THREE.BufferGeometry, x: number) => { g.translate(at + x, y, mz); k.add(s, g) }
      if (second) lay('glow', disc(-.02, .012), .002); lay('metal', disc(.012, .018), .014); lay('mirror', disc(0, .002), .0325)
      const m = new Reflector(disc(0, 0).rotateY(-Math.PI / 2), { textureWidth: 640, textureHeight: 640, multisample: 0, clipBias: .003 }); m.position.set(at + .036, y, mz); m.rotation.y = Math.PI / 2; m.visible = false; this.mirrors.push({ m, x0, x1 }); this.group.add(m)
    }
    this.solids.push(...[[7.06, 9.64], [9.76, 12.54]].flatMap(([a, b]) => [{ x0: a, x1: a + .55, z0: 1.65, z1: 2.75 }, { x0: a + .5, x1: a + 1, z0: 0, z1: .8 }, { x0: b - 1.1, x1: b, z0: 0, z1: 1.46 }]))
    this.group.add(k.build(this.mats))
  }

  // ---------------------------------------------------------------- furniture
  private rooms() {
    const k = new Kit<S>(), solid = (x0: number, z0: number, x1: number, z1: number) => this.solids.push({ x0, x1, z0, z1 })
    const drape = (s: S, axis: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, amp = .045) => { const n = Math.ceil((b - a) * 34), g = new THREE.PlaneGeometry(1, 1, n, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = a + (p.getX(i) + .5) * (b - a), v = y0 + (p.getY(i) + .5) * (y1 - y0), o = at + Math.sin(u * 47) * amp + Math.sin(u * 21) * amp * .5; axis === 'x' ? p.setXYZ(i, u, v, o) : p.setXYZ(i, o, v, u) } g.computeVertexNormals(); k.add(s, g) }
    // living: the sofa, beds, tables and rugs are real products, placed in loadModels
    solid(.85, 6.2, 1.9, 9.5); solid(1.9, 8.4, 2.45, 9.5)
    k.box('accent', 6.86, .02, 6.1, 6.935, 2.8, 10.4).box('black', 6.79, 1, 7.35, 6.85, 1.98, 9.1).box('glow', 6.85, .98, 7.4, 6.858, .995, 9.05); for (let z = 6.2; z < 10.4; z += .14) if (z < 7.2 || z > 9.25) k.box('wood', 6.82, .02, z, 6.87, 2.8, z + .06)
    solid(6.4, 7, 7, 9.5); solid(2.7, 7.4, 3.9, 8.5)
    drape('curtain', 'x', 10.86, .08, .75, .03, 2.8); drape('curtain', 'x', 10.86, 6.2, 6.85, .03, 2.8); drape('sheer', 'x', 10.79, .75, 1.7, .03, 2.8, .03); drape('curtain', 'z', .13, 5.55, 6.05, .03, 2.8); drape('curtain', 'z', .13, 10.1, 10.6, .03, 2.8)
    this.pic(k, 'art1', 'x', 4.47, .95, 2.75, 1.05, 2.15, 1)
    // dining, with a small brass-and-wood pooja shelf beside the entrance
    solid(4.4, 2, 6.35, 3.9)
    for (const z of [2.4, 2.95, 3.5]) k.cyl('metal', 5.35, 1.78, z, .1, .16, .035).cyl('black', 5.35, 1.94, z, .003, 1.04, .003, 6).cyl('glow', 5.35, 1.77, z, .07, .012)
    k.box('wood', 6.55, .55, .35, 6.93, .6, 1.35).box('wood', 6.9, .6, .35, 6.93, 1.9, 1.35).box('wood', 6.55, 1.88, .35, 6.93, 1.92, 1.35).box('metal', 6.885, .85, .6, 6.9, 1.65, 1.1).box('glow', 6.6, 1.865, .4, 6.63, 1.878, 1.3); solid(6.5, .3, 7, 1.4)
    this.pic(k, 'art2', 'z', 3.67, .75, 1.75, 1.05, 2.05, 1)
    // bedrooms
    solid(13.1, 5.5, 16.1, 7.8);
    const robe = (x0: number, z0: number, x1: number, z1: number, ax: 'x' | 'z', face: number) => { k.box('cabinet', x0, 0, z0, x1, 2.6, z1); const n = Math.round((ax === 'x' ? x1 - x0 : z1 - z0) / .6); for (let i = 1; i < n; i++) { const c = (ax === 'x' ? x0 + (x1 - x0) * i / n : z0 + (z1 - z0) * i / n); ax === 'x' ? k.box('dark', c, .06, face - .002, c + .006, 2.56, face + .002).box('metal', c - .05, .95, face - .012, c - .035, 1.4, face + .012) : k.box('dark', face - .002, .06, c, face + .002, 2.56, c + .006).box('metal', face - .012, .95, c - .05, face + .012, 1.4, c - .035) } solid(x0, z0, x1, z1) }
    robe(11.57, 7.9, 12.15, 10.6, 'z', 12.15); drape('curtain', 'x', 10.86, 11.65, 12.2, .03, 2.8); drape('curtain', 'x', 10.86, 16.3, 16.9, .03, 2.8); this.pic(k, 'art3', 'z', 16.93, 5.9, 6.9, 1.1, 2, -1)
    solid(9.1, 7.2, 11.5, 9.5); robe(8.9, 5.57, 11.4, 6.15, 'x', 6.15); solid(7, 8.7, 7.7, 10.1);
    drape('curtain', 'x', 10.86, 7.1, 7.75, .03, 2.8); drape('curtain', 'x', 10.86, 10.85, 11.4, .03, 2.8); this.pic(k, 'art2', 'z', 7.07, 9, 9.8, 1.2, 2, 1)
    solid(13.4, 0, 16.1, 2.3); robe(14.1, 4.86, 16.9, 5.43, 'x', 4.86); drape('curtain', 'z', 16.88, .5, 1.02, .03, 2.75); drape('curtain', 'z', 16.88, 4, 4.5, .03, 2.75); this.pic(k, 'art1', 'z', 12.67, 1.4, 2.6, 1.1, 1.95, 1)
    this.furniture.add(k.build(this.mats))
  }
  private pic(k: Kit<S>, s: S, axis: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, dir: number) {
    const t = .025 * dir; axis === 'x' ? k.box('black', a - .03, y0 - .03, Math.min(at, at + t), b + .03, y1 + .03, Math.max(at, at + t)) : k.box('black', Math.min(at, at + t), y0 - .03, a - .03, Math.max(at, at + t), y1 + .03, b + .03)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, y1 - y0), this.mats[s]); axis === 'x' ? m.position.set((a + b) / 2, (y0 + y1) / 2, at + t * 1.15) : m.position.set(at + t * 1.15, (y0 + y1) / 2, (a + b) / 2); m.rotation.y = axis === 'x' ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2; this.furniture.add(m)
  }

  /** Poly Haven models (CC0) for the pieces that benefit most from real scans. */
  async loadModels(get = (id: string): Promise<THREE.Object3D> => new GLTFLoader().loadAsync(/^(abo|fixtures)\//.test(id) ? `/models/${id}.glb` : `/models/${id}/${id}.gltf`).then(g => g.scene)) {
    const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s = 1, lean = 0, to = this.furniture) => { const c = o.clone(); c.rotation.order = 'YXZ'; c.rotation.x = lean; c.position.set(x, y, z); c.rotation.y = ry; c.scale.setScalar(s); c.userData.zone = zone(x, z); to.add(c); return c }
    /** Fitted piece: scaled to size, centred over the floor point, standing at y. */
    const fit = (o: THREE.Object3D, x: number, y: number, z: number, ry: number, s: number | [number, number, number]) => { const q = o.clone(); q.scale.multiply(typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)); q.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(q), c = b.getCenter(new THREE.Vector3()); q.position.sub(new THREE.Vector3(c.x, b.min.y, c.z)); const g = new THREE.Group(); g.add(q); return put(g, x, y, z, ry, 1, 0, this.fixtures) }
    const finish = (o: THREE.Object3D, which: RegExp, c: number, r: number, m = 0) => o.traverse(q => { const t = (q as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (t && which.test(t.name)) { t.color.set(c); t.roughness = r; t.metalness = m } })
    const Q = Math.PI / 2, items: [string, (o: THREE.Object3D) => void][] = [
      // real products from Amazon Berkeley Objects (CC BY 4.0), at their true size
      ['abo/sofa', o => { put(o, 1.64, 0, 7.85, Q); o.traverse(q => { const m = (q as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.map) { this.sofa = { m, mean: average(m.map) }; this.tintSofa() } }) }],
      ['abo/cushion_mustard', o => { put(o, 1.36, .44, 6.62, Q + .1, .95, -.3); for (const s of [-1, 1]) put(o, 14.6 + s * .45, .56, 5.92, 0, 1.1, -.3) }], ['abo/cushion_ink', o => { put(o, 1.42, .66, 7.08, Q - .12, 1, -.3); put(o, 14.6, .76, 6.1, 0, .95, -.4); for (const s of [-1, 1]) put(o, 14.75 + s * .38, .82, .24, 0, 1.15, -.12) }], ['abo/cushion_rust', o => { put(o, 1.36, .68, 8.95, Q - .1, .85, -.3); for (const s of [-1, 1]) put(o, 11.3, .84, 8.35 + s * .36, -Q, 1.1, -.12) }],
      ['abo/rug_floral', o => { put(o, 3.15, .002, 7.85, Q) }], ['abo/rug_plain', o => { put(o, 14.6, .002, 7.75) }], ['abo/floor_lamp', o => { put(o, .5, 0, 5.4) }], ['abo/dining_table', o => { put(o, 5.35, 0, 2.95, Q) }], ['abo/desk', o => { put(o, 7.36, 0, 9.4, Q) }],
      ['abo/bed_velvet', o => { put(o, 14.6, 0, 6.74) }], ['abo/bed_wood', o => { put(o, 10.33, 0, 8.35, -Q) }], ['abo/bed_channel', o => { put(o, 14.75, 0, 1.2) }], ['abo/bench', o => { put(o, 14.6, .02, 8.24) }],
      ['abo/nightstand_wood', o => { for (const s of [-1, 1]) { put(o, 14.6 + s * 1.38, 0, 5.8); put(o, 11.24, 0, 8.35 + s * 1.14, -Q) } }], ['abo/nightstand_walnut', o => { for (const s of [-1, 1]) put(o, 14.75 + s * 1.17, 0, .3) }],
      ['abo/lamp_marble', o => { for (const s of [-1, 1]) { put(o, 14.6 + s * 1.38, .61, 5.78); put(o, 11.27, .61, 8.35 + s * 1.14, -Q) } }], ['abo/lamp_globe', o => { for (const s of [-1, 1]) put(o, 14.75 + s * 1.17, .5, .3) }],
      // kitchen and bathroom fittings, by the artists listed in scripts/fixtures.json (CC BY 4.0)
      ['fixtures/sink', o => { fit(o, .335, .598, 2.1, 0, 1) }], ['fixtures/oven', o => { fit(o, 1.5, .152, .325, -Q, .001) }], ['fixtures/fridge', o => { fit(o, 3.155, .01, .375, 0, [.188, .222, .195]) }], ['fixtures/toaster', o => { this.furniture.add(fit(o, .28, .9, 3.35, 0, .00085)) }],
      ['fixtures/vanity_round', o => { finish(o, /^material$/, 0xf6f5f1, .1); fit(o, 7.302, .25, 2.2, 0, .01) }], ['fixtures/vanity_oval', o => { finish(o, /KERAMIKA/, 0xf6f5f1, .1); finish(o, /APPMat9/, 0xc9ccce, .16, 1); fit(o, 10.026, .3, 2.2, 0, .01) }],
      ['fixtures/toilet', o => { finish(o, /^material$/, 0xf6f5f1, .1); fit(o, 7.82, .02, .42, 0, .85) }], ['fixtures/toilet_square', o => { finish(o, /04/, 0xf6f5f1, .1); finish(o, /05/, 0xc9ccce, .2, 1); fit(o, 10.52, .02, .375, -Q, .025) }],
      ['fixtures/shower', o => { finish(o, /Steel/, 0xc9ccce, .16, 1); for (const x of [9.09, 11.99]) fit(o, x, .62, .312, 0, 1) }], ['fixtures/paper_holder', o => { for (const x of [7.13, 9.83]) fit(o, x, .66, .95, Q, 1) }],
      ['fixtures/towel_folded', o => { for (const x of [7.68, 10.38]) for (const i of [0, 1]) this.furniture.add(fit(o, x, 1.43 + i * .066, .145, i * .03, .00072)) }], ['fixtures/towel_hanging', o => { const c = fit(o, 12.44, .9, 2.2, -Q, .082); this.furniture.add(c) }],
      ['abo/vanity_light', o => { put(o, 7.19, 2.13, 2.2, Q, 1, 0, this.fixtures); o.traverse(q => { const m = (q as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.map) { m.emissive.set(0xffdcb0); m.emissiveMap = m.map; this.bulbs = m } }) }], ['abo/soap_pump', o => { put(o, 7.22, .85, 1.88, Q); put(o, 9.9, .85, 2.62, Q); put(o, .16, .9, 2.62, Q) }], ['abo/baskets', o => { put(o, 9.42, .02, 3.05); put(o, 12.3, .02, 2.9) }],
      ['abo/fry_pans', o => { put(o, 1.7, .955, .42, -.9, .9) }], ['brass_pot_02', o => { put(o, 1.29, .955, .4, .3, .7) }], ['jug_01', o => { put(o, 2.05, .9, .28, .4) }], ['lemon', o => { for (const [x, z, r] of [[.27, 1.3, 1], [.36, 1.22, 2.4]]) { const c = put(o, x, .955, z, r, .9); c.rotation.x = 1.4 } }], ['food_apple_01', o => { put(o, .25, .925, 1.19, 0, .85); put(o, .34, .925, 1.32, 2, .85); put(o, .3, .985, 1.25, 1, .8) }], ['wooden_spoon', o => { put(o, 2.35, .932, .34, 1.2) }], ['ceramic_vase_04', o => { put(o, .26, .9, .32, .5, .9); put(o, 8.02, 1.43, .14, 0, .5); put(o, 10.72, 1.43, .14, 0, .5) }],
      ['modern_wooden_cabinet', o => { put(o, 6.62, 0, 8.22, -Math.PI / 2, .82) }], ['coffee_table_round_01', o => { put(o, 3.3, .03, 7.75, 0, .8) }], ['mid_century_lounge_chair', o => { put(o, 4.7, .02, 10.1, -2.5, .82); this.solids.push({ x0: 4.3, x1: 5.1, z0: 9.7, z1: 10.5 }) }],
      ['modern_arm_chair_01', o => { put(o, 15.9, .02, 9.9, -2.3, .85) }], ['potted_plant_01', o => { put(o, 6.35, 0, 10.3, .4, 1) }], ['potted_plant_02', o => { put(o, .3, .1, 12.7, .3, .85) }],
      ['potted_plant_04', o => { put(o, 10.9, 0, 12.7, 2, 2.6); put(o, 16.5, 0, 6.3, .4, 2.6); put(o, .55, 0, 10.6, 1, 2.8); put(o, .3, .9, 3.9, 1) }], ['ceramic_vase_01', o => { put(o, 6.6, .56, 7.55, 0, .8); put(o, 5.35, .765, 2.75, 0, .75) }], ['brass_vase_01', o => { put(o, 6.72, .6, .5, 0, .5) }], ['brass_diya_lantern', o => { put(o, 6.72, 1.42, 1.15, 0, 1) }], ['brass_pot_01', o => { put(o, 1.7, .955, .22, 0, .62) }],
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
    this.solids.push({ x0: 12.6, x1: 13.1, z0: 3, z1: 4.1 }); for (const m of this.materials) if (m !== this.mats.glow && m !== this.mats.glass && m !== this.mats.screen && m !== this.mats.mirror) litByGrid(m)
  }

  /** Dyes the real sofa: its own colour in the warm style, otherwise the chosen one. */
  private tintSofa() { if (!this.sofa) return; const { m, mean } = this.sofa; if (this.dye === undefined) m.color.set(0xffffff); else { m.color.set(this.dye); m.color.setRGB(m.color.r / mean.r, m.color.g / mean.g, m.color.b / mean.b) } }

  /** Keeps a scan's grain but levels its brightness, so each style's tint decides the colour. */
  private levelled(name: string, t: THREE.Texture) {
    new THREE.ImageLoader().load(`/tex/${name}.jpg`, img => {
      const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 1024, 1024); const d = g.getImageData(0, 0, 1024, 1024), p = d.data; let sum = 0
      for (let i = 0; i < p.length; i += 4) sum += p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11
      const mean = sum / (p.length / 4), gain = /plaster/.test(name) ? .22 : Math.min(1.1, 46 / Math.max(20, mean) + .35)
      for (let i = 0; i < p.length; i += 4) { const v = 222 + ((p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11) - mean) * gain; p[i] = p[i + 1] = p[i + 2] = v } g.putImageData(d, 0, 0); t.image = c; t.needsUpdate = true
    })
  }
  /** A slab of white marble with grey veins that repeats without a seam. */
  private slab() {
    if (this.stone) return this.stone
    const c = this.stone = document.createElement('canvas'), N = c.width = c.height = 1024, g = c.getContext('2d')!; let seed = 90210; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    g.fillStyle = '#efeeeb'; g.fillRect(0, 0, N, N)
    // each kind of vein is drawn sharp on its own sheet, wrapped at the edges, then softened once as it is laid down
    const veins = (count: number, len: number, width: number, blur: number, ink: string, strength: number, wobble: number) => {
      const l = document.createElement('canvas'); l.width = l.height = N * 1.25; const q = l.getContext('2d')!, off = N * .125; q.strokeStyle = ink; q.lineCap = 'round'
      for (let n = 0; n < count; n++) { let x = rnd() * N, y = rnd() * N, a = .75 + (rnd() - .5) * .9; for (let i = 0; i < len; i++) { a += (rnd() - .5) * wobble; a += (.75 - a) * .06; const X = x + Math.cos(a) * 14, Y = y + Math.sin(a) * 14; q.lineWidth = Math.max(.4, width * (.35 + rnd() * .9) * Math.sin(Math.PI * (i + .5) / len)); q.beginPath(); for (const u of [-N, 0, N]) for (const v of [-N, 0, N]) { q.moveTo(x + u + off, y + v + off); q.lineTo(X + u + off, Y + v + off) } q.stroke(); x = (X + N) % N; y = (Y + N) % N } }
      g.globalAlpha = strength; g.filter = `blur(${blur}px)`; g.drawImage(l, -off, -off); g.filter = 'none'; g.globalAlpha = 1
    }
    veins(9, 46, 70, 30, '#96989c', .3, .5); veins(12, 50, 11, 5, '#787a7e', .3, .7); veins(22, 40, 2.2, .6, '#696868', .36, 1); return c
  }
  private stone?: HTMLCanvasElement
  /** Cuts the slab, or plain glaze, into separate tiles with joints. part: c for colour, n for relief. */
  private tiled(name: string, cols: number, rows: number, part: string, t: THREE.Texture) {
    const c = document.createElement('canvas'), N = c.width = c.height = 1024, g = c.getContext('2d')!, w = N / cols, h = N / rows, glaze = name === 'glaze', one = cols * rows === 1, gap = one ? 0 : glaze ? 3 : 1.6; let seed = cols * 3100 + rows; const rnd = () => { seed = (seed * 16807 + 7) % 2147483647; return seed / 2147483647 }; rnd(); rnd()
    g.fillStyle = part === 'n' ? '#8080ff' : glaze ? '#d8d4cb' : '#bcb8b0'; g.fillRect(0, 0, N, N); const slab = !glaze && part === 'c' ? this.slab() : null
    if (one) { if (slab) g.drawImage(slab, 0, 0) } else for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = i * w + gap / 2, y = j * h + gap / 2, W = w - gap, H = h - gap
      if (slab) g.drawImage(slab, rnd() * (N - W), rnd() * (N - H), W, H, x, y, W, H)
      else if (part === 'c') { const v = 238 + rnd() * 17 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, W, H) }
      else { const a = glaze ? 7 : 1, e = glaze ? 4 : 2, r = 128 + (rnd() - .5) * a * 2, u = 128 + (rnd() - .5) * a * 2, f = (p: number, q: number, X: number, Y: number, A: number, B: number) => { g.fillStyle = `rgb(${p | 0},${q | 0},250)`; g.fillRect(X, Y, A, B) }; f(r, u, x, y, W, H); f(80, 128, x, y, e, H); f(176, 128, x + W - e, y, e, H); f(128, 176, x, y, W, e); f(128, 80, x, y + H - e, W, e) }
    }
    t.image = c; t.needsUpdate = true
  }
  private texture(name: string, k: number, srgb: boolean) {
    const key = `${name}@${k}`; let t = this.tex.get(key)
    if (!t) { const cut = /^(.+)#(\d+)x(\d+)_(.)$/.exec(name); if (cut) { t = new THREE.Texture(); this.tiled(cut[1], +cut[2], +cut[3], cut[4], t) } else if (srgb && !/veneer|laminate|parquet|terrazzo/.test(name)) { t = new THREE.Texture(); this.levelled(name, t) } else t = this.loader.load(`/tex/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(k); t.anisotropy = this.maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; this.tex.set(key, t) } return t
  }
  setStyle(style: Style, own: Own = {}) {
    const mine: Palette = { ...(own.wall && { wall: { c: own.wall, t: 'white_plaster_02', k: .5, r: .95, n: .12 } }), ...(own.floor && { floor: FLOORS[own.floor].look }), ...(own.sofa && { sofa: { c: own.sofa, t: 'rough_linen', k: 2.6, r: 1, n: .8 } }), ...(own.curtain && { curtain: { c: own.curtain, t: 'rough_linen', k: 1.4, r: 1 } }) }
    for (const [s, base] of Object.entries(BASE) as [keyof typeof BASE, Look][]) {
      const l = mine[s] ?? LOOKS[style][s] ?? base, m = this.mats[s], had = !!m.map
      m.color.set(l.c); m.roughness = l.r ?? 1; m.metalness = l.m ?? 0; m.map = l.t ? this.texture(`${l.t}_c`, l.k!, true) : null; m.normalMap = l.t ? this.texture(`${l.t}_n`, l.k!, false) : null; m.normalScale.setScalar(l.n ?? .7); if (had !== !!m.map) m.needsUpdate = true
    }
    this.dye = own.sofa ?? (style === 'warm' || style === 'empty' ? undefined : LOOKS[style].sofa?.c); this.tintSofa(); this.furniture.visible = style !== 'empty'
  }
  /** on: 0 to 1, how far the lamps are turned up. */
  setLamps(on: number, cool = 0) { gi.uGiLamp.value.set(1, .8 + cool * .1, .58 + cool * .2).multiplyScalar(on * 1.25); this.mats.glow.emissiveIntensity = .2 + on * 2.2; if (this.bulbs) this.bulbs.emissiveIntensity = on * 1.6 }
  boost(k: number) { for (const m of this.materials) m.envMapIntensity = k }
  /** Shows only the pieces that can be seen from where the visitor stands. Pass null for everything. */
  cull(x: number, z: number, all: boolean) {
    const seen = (id: string) => all || SIGHT[zone(x, z)].includes(id)
    for (const o of [...this.furniture.children, ...this.fixtures.children, ...this.fans.map(f => { let p = f; while (p.parent && p.parent !== this.ceiling) p = p.parent; return p })]) if (o.userData.zone) o.visible = seen(o.userData.zone)
    for (const q of this.mirrors) q.m.visible = !all && z < 4.3 && x > q.x0 && x < q.x1
  }
  setProbe(env: THREE.Texture, k: number) { for (const m of this.materials) { if (!m.envMap) m.needsUpdate = true; m.envMap = env; m.envMapIntensity = k } }
}

/** Mean colour of a picture, in linear light. */
function average(t: THREE.Texture) {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d')!; g.drawImage(t.image as CanvasImageSource, 0, 0, 16, 16)
  const d = g.getImageData(0, 0, 16, 16).data, k = new THREE.Color(0, 0, 0), q = new THREE.Color(); for (let i = 0; i < d.length; i += 4) k.add(q.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace)); return k.multiplyScalar(4 / d.length)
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
