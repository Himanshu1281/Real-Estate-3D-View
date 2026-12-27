import * as THREE from 'three'
import { TOWER, floorY } from '../config'
import { Kit, type Opening } from './kit'

type S = 'wall' | 'slab' | 'bronze' | 'glass' | 'rail' | 'timber' | 'stone' | 'green' | 'pool' | 'white' | 'cushion'
/** Window and door openings in the outer walls, shared by the outside shell and the rooms inside. */
export const OUTER: Record<'left' | 'right' | 'front', Opening[]> = {
  left: [{ a: 1, b: 3.2, sill: 1.05, head: 2.4 }, { a: 5.9, b: 10.3, sill: .12, head: 2.7 }],
  right: [{ a: 1, b: 4, sill: .8, head: 2.6 }, { a: 7.2, b: 10.2, sill: .5, head: 2.6 }],
  front: [{ a: .5, b: 6.6, sill: 0, head: 2.7 }, { a: 7.7, b: 10.9, sill: 0, head: 2.7 }, { a: 12, b: 16.5, sill: .3, head: 2.7 }],
}
const H = TOWER.floorHeight, N = TOWER.floors

export class Tower {
  group = new THREE.Group()
  shells: THREE.InstancedMesh[] = []
  glass!: THREE.InstancedMesh
  cap: THREE.Group
  band: THREE.Mesh
  hit: THREE.Mesh
  roof: THREE.Group
  night = { value: 0 }
  constructor(baseY: number) {
    this.group.position.y = baseY; this.group.rotation.y = TOWER.rotation
    const M: Record<S, THREE.MeshStandardMaterial> = {
      wall: new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: .85 }), slab: new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: .8 }), bronze: new THREE.MeshStandardMaterial({ color: 0x5b4634, roughness: .42, metalness: .65 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: .06, metalness: .55 }), rail: new THREE.MeshStandardMaterial({ color: 0xa9c4c4, roughness: .12, envMapIntensity: .35, transparent: true, opacity: .09, depthWrite: false }),
      timber: new THREE.MeshStandardMaterial({ color: 0x8a5d3b, roughness: .7 }), stone: new THREE.MeshStandardMaterial({ color: 0xb9aa94, roughness: .85 }), green: new THREE.MeshStandardMaterial({ color: 0x46622f, roughness: 1 }),
      pool: new THREE.MeshStandardMaterial({ color: 0x2c98a8, roughness: .04, metalness: .1 }), white: new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: .8 }), cushion: new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 1 }),
    }
    M.glass.onBeforeCompile = s => {
      s.uniforms.uNight = this.night
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vI;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvI=vec4(position,instanceMatrix[3].y*.294+instanceMatrix[0].x*31.);')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vI;uniform float uNight;float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}')
        .replace('#include <emissivemap_fragment>', 'float room=vI.x<7.1?1.:vI.x<11.6?2.:3.;float k=hs(vec2(floor(vI.w+.5)*1.37,room));float cu=.75+.25*sin(vI.x*38.);totalEmissiveRadiance+=mix(vec3(1.,.68,.38),vec3(1.,.86,.68),hs(vec2(k,2.)))*step(.45,k)*uNight*(.25+.5*k)*cu*mix(.7,1.2,vI.y/2.7);')
    }
    // ---- one flat's outer shell, repeated on both sides of every floor
    const k = new Kit<S>(), T = .22
    k.box('slab', -.3, -.32, 0, 17.3, 0, 11.3).box('slab', -.3, -.32, 11.3, 11.8, -.03, 13.3)
    k.wall('wall', 'z', 0, -T, 0, 11, H - .32, OUTER.left).wall('wall', 'z', 17, T, 0, 11, H - .32, OUTER.right).wall('wall', 'x', 11, T, -T, 17 + T, H - .32, OUTER.front)
    k.box('wall', 1.2, -.32, -3, 15.8, H - .32, -.0)
    for (let i = 0; i < 9; i++) for (const x of [1.02, 15.8]) k.box('bronze', x, 0, -2.85 + i * .33, x + .18, H - .32, -2.77 + i * .33)
    const pane = (axis: 'x' | 'z', at: number, o: Opening) => { const f = .05, n = Math.max(2, Math.round((o.b - o.a) / 1.5)); for (let i = 0; i <= n; i++) { const c = o.a + (o.b - o.a) * i / n; axis === 'x' ? k.box('bronze', c - f / 2, o.sill, at, c + f / 2, o.head, at + .07) : k.box('bronze', at, o.sill, c - f / 2, at + .07, o.head, c + f / 2) }
      for (const y of [o.sill, o.head - f]) axis === 'x' ? k.box('bronze', o.a, y, at, o.b, y + f, at + .07) : k.box('bronze', at, y, o.a, at + .07, y + f, o.b)
      axis === 'x' ? k.box('glass', o.a, o.sill, at + .025, o.b, o.head, at + .045) : k.box('glass', at + .025, o.sill, o.a, at + .045, o.head, o.b) }
    OUTER.front.forEach(o => pane('x', 11.08, o)); OUTER.left.forEach(o => pane('z', -.15, o)); OUTER.right.forEach(o => pane('z', 17.08, o))
    // balcony: glass balustrade, bronze handrail, timber screen between flat and corner room
    k.box('rail', -.2, .06, 13.14, 11.7, 1.08, 13.16).box('rail', -.22, .06, 11.25, -.2, 1.08, 13.16); k.box('bronze', -.25, 1.08, 13.12, 11.75, 1.13, 13.19).box('bronze', -.25, 1.08, 11.22, -.18, 1.13, 13.19)
    for (let i = 0; i <= 8; i++) k.box('bronze', -.2 + i * 1.485, 0, 13.12, -.17 + i * 1.485, 1.08, 13.18)
    for (let i = 0; i < 12; i++) k.box('timber', 11.6, 0, 11.3 + i * .16, 11.72, H - .32, 11.38 + i * .16)
    const mtx = new THREE.Matrix4(), turn = new THREE.Matrix4().makeRotationY(Math.PI)
    for (const s of k.slots()) {
      const im = new THREE.InstancedMesh(k.get(s)!, M[s], N * 2); im.castShadow = s !== 'rail'; im.receiveShadow = true; im.frustumCulled = false
      for (let f = 0; f < N; f++) for (let b = 0; b < 2; b++) { mtx.makeTranslation(-8.5, floorY(f + 1), 3); im.setMatrixAt(f * 2 + b, b ? turn.clone().multiply(mtx) : mtx) }
      if (s === 'glass') this.glass = im; this.shells.push(im); this.group.add(im)
    }
    // ---- podium with garden deck
    const p = new Kit<S>(), top = TOWER.podium - .35
    p.box('stone', -20, -6, -26, 20, top, 26); for (const y of [4.1, 8.2]) p.box('bronze', -20.15, y, -26.15, 20.15, y + .35, 26.15)
    for (let i = 0; i < 34; i++) for (const x of [-20.2, 20]) p.box('bronze', x, .4, -25 + i * 1.5, x + .2, top - .5, -24.9 + i * 1.5)
    p.box('white', -20.2, top, -26.2, 20.2, top + .15, 26.2).box('rail', -20, top, 25.9, 20, top + 1.15, 25.95).box('rail', -20, top, -25.95, 20, top + 1.15, -25.9)
    for (const s of [-1, 1]) { p.box('green', s > 0 ? 10.5 : -19.4, top, -25, s > 0 ? 19.4 : -10.5, top + .4, -8); p.box('timber', s > 0 ? 10.5 : -19.4, top + .1, -7, s > 0 ? 19.4 : -10.5, top + .25, 12) }
    p.box('pool', 12, top + .2, -5, 17.5, top + .3, 10); p.box('green', -19.4, top, 13, 19.4, top + .4, 17.5)
    this.group.add(p.build(M)); this.trees(top)
    // ---- sky deck
    const r = new Kit<S>(), y = floorY(N + 1)
    r.box('slab', -8.8, y - .32, -14.3, 8.8, y, 14.3).box('timber', -8.4, y, 3.4, 8.4, y + .06, 14).box('stone', -8.4, y, -14, 8.4, y + .04, 3.4)
    r.box('wall', -7, y, -3, 7, y + 3.6, 2.4).box('white', -7.3, y + 3.6, -3.3, 7.3, y + 3.9, 2.7).box('wall', -4, y + 3.9, -2.4, 4, y + 6.5, 1.8)
    for (const s of [-1, 1]) { r.box('rail', -8.7, y, s * 14.2 - .01, 8.7, y + 1.2, s * 14.2 + .01).box('rail', s * 8.7 - .01, y, -14.2, s * 8.7 + .01, y + 1.2, 14.2); r.box('bronze', -8.75, y + 1.2, s * 14.2 - .03, 8.75, y + 1.25, s * 14.2 + .03).box('bronze', s * 8.7 - .03, y + 1.2, -14.2, s * 8.7 + .03, y + 1.25, 14.2) }
    r.box('white', -7.9, y, 9.6, -2.6, y + .62, 13.5).box('pool', -7.6, y + .5, 9.9, -2.9, y + .64, 13.2); r.box('timber', -7.9, y, 9.1, -2.6, y + .32, 9.6)
    for (const x of [2.2, 4.2, 6.2]) { r.soft('timber', x, y + .22, 11.2, .75, .1, 2).soft('cushion', x, y + .33, 11.2, .7, .12, 1.95).soft('cushion', x, y + .5, 10.35, .7, .12, .7, .04, 0, .7) }
    for (const x of [-7.9, 7.3]) r.box('stone', x, y, 4, x + .7, y + .6, 7.4).soft('green', x + .35, y + .85, 5.7, .9, .7, 3.3, .25)
    for (const x of [-2, 7]) for (const z of [3.6, 7.6]) r.box('bronze', x, y, z, x + .12, y + 2.8, z + .12)
    for (let i = 0; i < 19; i++) r.box('timber', -2.2, y + 2.8, 3.4 + i * .24, 7.4, y + 2.92, 3.48 + i * .24)
    r.soft('cushion', 2.5, y + .36, 4.1, 4.6, .5, .95, .1).soft('cushion', 2.5, y + .7, 3.75, 4.6, .55, .25, .1).soft('timber', 2.5, y + .3, 5.9, 1.3, .08, .8)
    this.roof = r.build(M); this.group.add(this.roof)
    // ---- lids used when the tower is opened from above
    const c = new Kit<S>(); c.box('stone', -8.7, 2.98, -14.2, 8.7, 3.04, -2.7).box('stone', -7.3, 2.98, -3, 7.3, 3.04, 3); this.cap = c.build(M); this.cap.visible = false; this.group.add(this.cap)
    this.band = new THREE.Mesh(new THREE.BoxGeometry(18.6, H, 34.2), new THREE.MeshBasicMaterial({ color: 0xffa64d, transparent: true, opacity: .34, depthWrite: false })); this.group.add(this.band)
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(17.6, N * H, 33), new THREE.MeshBasicMaterial({ visible: false })); this.hit.position.y = floorY(1) + N * H / 2; this.group.add(this.hit)
    this.setFloor(28)
  }
  private trees(top: number) {
    const g = new THREE.IcosahedronGeometry(1.5, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = .85 + .3 * Math.abs(Math.sin(p.getX(i) * 7 + p.getY(i) * 5 + p.getZ(i) * 9)); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f) } g.computeVertexNormals()
    const spots: [number, number][] = []; for (let i = 0; i < 9; i++) { spots.push([-17.5 + (i % 3) * 3, -23.5 + i * 1.7], [12.5 + (i % 3) * 3, -23.5 + i * 1.7], [-17 + i * 4.2, 15.2]) }
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x4b6b32, roughness: 1 }), spots.length), t = new THREE.InstancedMesh(new THREE.CylinderGeometry(.1, .16, 2.6), new THREE.MeshStandardMaterial({ color: 0x59442f }), spots.length), M = new THREE.Matrix4()
    spots.forEach(([x, z], i) => { const s = .8 + (i * 37 % 10) / 14; m.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, top + 3 + s, z)); t.setMatrixAt(i, M.makeTranslation(x, top + 1.7, z)) }); m.castShadow = true; this.group.add(m, t)
  }
  /** Moves the highlight and opens up the chosen flat's windows so its interior can be seen. */
  setFloor(f: number) { this.band.position.y = floorY(f) + H / 2 - .32; this.cap.position.y = floorY(f) }
  hollow(floor: number, side: number, open: boolean) { this.open = { floor, side, open }; this.arrange() }
  private open = { floor: 1, side: 0, open: false }
  private near = false
  /** From inside a flat only the storeys next to it can be seen, so only those are drawn. */
  setNear(on: boolean) { if (on !== this.near) { this.near = on; this.arrange() } }
  private arrange() {
    const { floor, side, open } = this.open, m = new THREE.Matrix4(), t = new THREE.Matrix4().makeRotationY(Math.PI), order = Array.from({ length: N }, (_, i) => i)
    if (this.near) order.sort((a, b) => Math.abs(a + 1 - floor) - Math.abs(b + 1 - floor))
    order.forEach((f, i) => { for (let b = 0; b < 2; b++) { m.makeTranslation(-8.5, floorY(f + 1), 3); const q = b ? t.clone().multiply(m) : m.clone(); for (const s of this.shells) s.setMatrixAt(i * 2 + b, s === this.glass && open && f + 1 === floor && b === side ? q.clone().scale(new THREE.Vector3(0, 0, 0)) : q) } })
    for (const s of this.shells) s.instanceMatrix.needsUpdate = true
  }
  /** How many floors are drawn. Lets the tower peel open down to one level. */
  setCount(levels: number) { const n = Math.max(1, Math.min(N, Math.round(levels))); for (const s of this.shells) s.count = (this.near ? Math.min(n, 7) : n) * 2; this.roof.visible = n >= N }
}
