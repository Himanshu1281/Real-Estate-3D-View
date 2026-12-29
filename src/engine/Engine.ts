import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { N8AOPass } from 'n8ao'
import { ROOM, ROOMS, TOWER, floorY, type RoomId } from '../config'
import { shownDate, useStore, type SeenPlace } from '../store'
import { Atmosphere, airFor } from './atmosphere'
import { City } from './city'
import { Flat, type Solid } from './flat'
import { gi, loadLight } from './gi'
import { Walk, roomAt, way } from './route'
import { Ambience } from './sound'
import { Tower } from './tower'

const MASK = 2 // walls, floors and ceilings that hide the city from inside
const LOCAL = 1 // layer for the tower and flat, drawn after the city with a much closer near plane
const EYE = 1.62
/** Rooms are exposed for the inside, the way an interiors photographer would. */
const GAIN = 3.4
/** Eyes open up in rooms with little or no window. */
const ADAPT: Partial<Record<RoomId, number>> = { bath: 2, ensuite: 2, kitchen: 1.15, dining: 1.2 }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const clamp = THREE.MathUtils.clamp
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

// AgX keeps bright windows natural but looks pale on its own, so add back contrast and colour
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('color = agxDefaultContrastApprox( color );', 'color = agxDefaultContrastApprox( color );\n\tcolor = pow( color, vec3( 1.22 ) ); color = mix( vec3( dot( color, vec3( .2126, .7152, .0722 ) ) ), color, 1.24 );')

/** The order of the guided walk. */
const TOUR: RoomId[] = ['living', 'dining', 'kitchen', 'bed2', 'bath', 'master', 'bed3', 'balcony']

/** Landmarks worth naming: [name in OpenStreetMap, label, height to aim at]. */
const LANDMARKS: [string, string, number][] = [
  ['Worli Fort', 'Worli Fort', 14], ['Bandra Fort', 'Bandra Fort', 16], ['Mount Mary Church', 'Mount Mary Church', 34], ['Haji Ali Dargah', 'Haji Ali Dargah', 22], ['Mahalaxmi Racecourse', 'Mahalaxmi Racecourse', 8], ['Shivaji Park', 'Shivaji Park', 8], ['Chaitya Bhumi', 'Chaitya Bhumi', 16], ['Mahalaxmi Mandir', 'Mahalaxmi Temple', 20],
]
const TALL = ['World One', 'Palais Royale', 'Rustomjee Crown', 'Lodha Trump Tower', 'One Avighna Park', 'Indiabulls Sky', 'Planet Godrej', 'Rang Mahal', '25 South', 'four seasons private residences', 'One ICC']

export class Engine {
  static pins = new Map<string, HTMLElement>()
  static roomTags = new Map<RoomId, HTMLElement>()
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(45, 1, 4, 90000)
  private atmo = new Atmosphere(19.0176, 72.8168)
  private sun = new THREE.DirectionalLight(0xffffff, 0)
  /** Warm light bounced off nearby walls and the city, for the tower and rooms only. */
  private bounce = new THREE.HemisphereLight(0xfff8ef, 0xe6dace, 0)
  private composer!: EffectComposer
  private ao!: N8AOPass
  private bloom!: UnrealBloomPass
  private plain!: TexturePass
  /** Integrated and mobile graphics get fewer samples, not fewer features. */
  private lite: boolean
  private pmrem: THREE.PMREMGenerator
  private city!: City
  private tower!: Tower
  private flat!: Flat
  private side = new THREE.Group()
  private sound = new Ambience()
  private skyRT?: THREE.WebGLRenderTarget
  private probeRT?: THREE.WebGLRenderTarget
  private cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  private cube = new THREE.CubeCamera(.08, 60000, this.cubeRT)
  private rainFx!: THREE.LineSegments
  private raf = 0; private last = 0; private time = 0; private disposed = false; private unsub = () => {}
  private base = 0; private levels: number = TOWER.floors; private levelsTo: number = TOWER.floors
  // cameras: each mode keeps its own pose so returning to it feels continuous
  private orbit = { yaw: .5, pitch: .2, dist: 330, y: 84 }
  private plan = { yaw: 0, pitch: 1.12, dist: 21 }
  private walk = { x: 0, z: 0, yaw: 0, pitch: 0, fov: 68 }
  private from = { pos: V(), dir: V(), fov: 45 }; private blend = 1; private blendTime = 1.6
  private pos = V(); private dir = V(0, 0, -1)
  private stride = new THREE.Vector2(); private vel = { yaw: 0, pitch: 0 }; private keys = new Set<string>(); private drag: { x: number; y: number; moved: number; id: number } | null = null; private pinch = 0; private touches = new Map<number, { x: number; y: number }>(); private idle = 0
  private envStamp = ''; private envAt = 0; private probeLeft = 0; private probeAt = 0; private shadowStamp = ''; private seenAt = 0
  private cool = 0
  private lamps = 0
  private blind = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
  private route: Walk | null = null; private onFoot = false; private rest = 0
  /** The way in from outside: over the balcony rail and through the open doors. */
  private flight: { path: THREE.CatmullRomCurve3; look: THREE.Vector3[]; t: number; time: number } | null = null
  private slow = 0; private ratio = Math.min(devicePixelRatio, 1.75); private ray = new THREE.Raycaster()

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    const r = this.renderer; r.toneMapping = THREE.AgXToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.autoClear = false; r.info.autoReset = false
    const info = r.getContext().getExtension('WEBGL_debug_renderer_info'), gpu = info ? String(r.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    this.lite = /Intel|UHD|Iris|Adreno|Mali|PowerVR|SwiftShader|llvmpipe/i.test(gpu) || matchMedia('(pointer: coarse)').matches; if (this.lite) this.ratio = Math.min(devicePixelRatio, 1)
    this.pmrem = new THREE.PMREMGenerator(r); this.scene.fog = new THREE.FogExp2(0xffffff, .0001)
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(this.lite ? 2048 : 4096); this.sun.layers.enableAll(); this.scene.add(this.sun, this.sun.target, this.atmo.dome); this.cube.layers.enableAll(); this.cube.children.forEach(c => c.layers.enableAll()); this.scene.add(this.cube, this.bounce); this.bounce.layers.enableAll()
    this.atmo.onThunder = () => this.sound.thunder()
  }

  async start() {
    const progress = (s: string) => useStore.getState().set({ progress: s })
    this.city = await City.load(this.atmo, this.lite, progress); if (this.disposed) return
    this.scene.add(this.city.group); this.base = this.city.ground(0, 0)
    progress('Furnishing the flat'); await new Promise(r => setTimeout(r, 0))
    this.tower = new Tower(this.base); this.flat = new Flat(this.lite ? 4 : this.renderer.capabilities.getMaxAnisotropy()); this.tower.group.add(this.side); this.side.add(this.flat.group)
    await Promise.all([this.flat.loadModels(), loadLight()]); if (this.disposed) return
    this.buildRain(); this.scene.add(this.tower.group); this.tower.group.traverse(o => { o.layers.set(LOCAL) }); this.tower.hit.layers.enableAll(); this.flat.group.traverse(o => { if (/^(wall|floor|ceiling|tile|splash|wet)$/.test(o.name)) o.layers.enable(MASK) })
    this.pipeline(); this.listen(); this.resize()
    this.unsub = useStore.subscribe((s, p) => this.sync(s, p))
    const s = useStore.getState(); this.place(); this.flat.setStyle(s.style, s.own); this.enter(s.room); this.pose(1)
    // build every shader up front, so stepping inside or nightfall never stalls
    progress('Preparing the view'); this.atmo.update(shownDate(s), airFor(s.weather, s.live), 0, 0); this.scene.environment = (this.skyRT = this.pmrem.fromScene(this.atmo.envScene, 0, .1, 100)).texture; this.flat.setProbe(this.skyRT.texture, .35); this.camera.layers.enableAll(); this.renderer.setRenderTarget(this.ao.beautyRenderTarget)
    for (const on of [1, 0]) { this.flat.setLamps(on); await this.renderer.compileAsync(this.scene, this.camera) } if (this.disposed) return
    this.last = performance.now(); this.frame(this.last); useStore.getState().set({ ready: true }); void this.city.photo.load(() => !this.disposed)
  }
  dispose() { this.disposed = true; cancelAnimationFrame(this.raf); this.unsub(); this.off.forEach(f => f()); this.sound.set(false); this.composer?.dispose(); this.renderer.dispose() }

  // ------------------------------------------------------------------ rendering
  private pipeline() {
    const w = this.canvas.clientWidth || 2, h = this.canvas.clientHeight || 2; this.composer = new EffectComposer(this.renderer)
    this.ao = new N8AOPass(this.scene, this.camera, w, h); this.ao.configuration.autoRenderBeauty = false; this.ao.configuration.gammaCorrection = false; this.ao.configuration.halfRes = true; this.ao.setQualityMode(this.lite ? 'Performance' : 'Medium'); this.ao.beautyRenderTarget.samples = this.lite ? 2 : 4; this.plain = new TexturePass(this.ao.beautyRenderTarget.texture)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), .2, .5, 1); this.composer.addPass(this.ao); this.composer.addPass(this.plain); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass())
  }
  private get inside() { const m = useStore.getState().mode; return m === 'room' || m === 'roof' }
  private lens(near: number, far: number) { this.camera.near = near; this.camera.far = far; this.camera.updateProjectionMatrix() }
  private draw() {
    const r = this.renderer, close = this.inside && (this.flight ? this.flight.t > .66 : this.blend > .55); r.info.reset(); r.setRenderTarget(this.ao.beautyRenderTarget); r.setClearColor(0, 1); r.clear()
    this.shadows(close)
    if (close) { const gl = r.getContext(); if (useStore.getState().mode === 'room') { const n = r.shadowMap.needsUpdate, lit = this.atmo.dome.visible; r.shadowMap.needsUpdate = false; this.camera.layers.set(MASK); this.lens(.05, 60); this.scene.overrideMaterial = this.blind; gl.depthRange(0, 0); r.render(this.scene, this.camera); gl.depthRange(0, 1); this.scene.overrideMaterial = null; r.shadowMap.needsUpdate = n; this.atmo.dome.visible = lit }
      this.camera.layers.set(0); this.lens(3, 90000); const need = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false; r.render(this.scene, this.camera); r.shadowMap.needsUpdate = need; r.clearDepth(); this.camera.layers.set(LOCAL); this.lens(.05, 900); r.render(this.scene, this.camera) }
    else { this.camera.layers.enableAll(); this.lens(2.5, 90000); r.render(this.scene, this.camera) }
    const m = useStore.getState().mode, c = this.ao.configuration; c.aoRadius = close ? .85 : useStore.getState().mode === 'plan' ? 1.4 : 9; c.distanceFalloff = close ? .6 : 1; c.intensity = close ? 1.1 : 2.2
    this.ao.enabled = !this.lite || m === 'plan'; this.plain.enabled = !this.ao.enabled; this.composer.render()
  }
  private shadows(close: boolean) {
    const m = useStore.getState().mode, local = close || m === 'plan', d = this.atmo.sun, s = useStore.getState(), stamp = `${local}${s.floor}${s.side}${s.style}${m === 'plan'}${Math.round(this.levels)}${d.x.toFixed(3)}${d.y.toFixed(3)}`
    this.sun.color.copy(this.atmo.sunColor); this.sun.intensity = 1; const lit = this.atmo.sunColor.r > .01
    if (!lit) { this.sun.color.set(.10, .12, .17).multiplyScalar(this.atmo.night * (1 - this.atmo.air.cloud * .7) * Math.max(0, this.atmo.moon.y)); }
    if (stamp === this.shadowStamp) return; this.shadowStamp = stamp
    const k = local ? 24 : 620, c = this.sun.shadow.camera, t = local ? this.side.localToWorld(V(0, floorY(s.floor) + 1, 6)) : V(0, 20, 0), from = lit ? d : this.atmo.moon.y > 0 ? this.atmo.moon : V(0, 1, 0)
    c.left = c.bottom = -k; c.right = c.top = k; c.near = 1; c.far = local ? 160 : 3200; c.updateProjectionMatrix(); this.sun.target.position.copy(t); this.sun.position.copy(t).addScaledVector(from, local ? 80 : 1600); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld()
    this.sun.shadow.normalBias = local ? .02 : .9; this.sun.shadow.bias = local ? -.0002 : -.0006; this.sun.shadow.radius = local ? 2.5 : 1.4; this.renderer.shadowMap.needsUpdate = true
  }
  private light(now: number) {
    const a = this.atmo, s = useStore.getState(), f = this.scene.fog as THREE.FogExp2; f.density = a.fogDensity
    const toSun = Math.max(0, this.dir.x * a.sun.x + this.dir.z * a.sun.z); f.color.copy(a.fogColor).lerp(a.uniforms.uGlow.value as THREE.Color, .32 * Math.pow(toSun, 3)); this.tower.night.value = a.night
    const stamp = `${a.sunAltitude.toFixed(1)}|${a.sun.x.toFixed(2)}|${a.air.cloud.toFixed(1)}|${Math.log(a.air.vis).toFixed(1)}|${a.air.smog.toFixed(1)}`
    if (stamp !== this.envStamp && now - this.envAt > 160) { this.envStamp = stamp; this.envAt = now; const old = this.skyRT; this.skyRT = this.pmrem.fromScene(a.envScene, 0, .1, 100); this.scene.environment = this.skyRT.texture; this.scene.environmentIntensity = 1.15; old?.dispose(); this.probeLeft = Math.max(this.probeLeft, 2) }
    const wet = s.room === 'bath' || s.room === 'ensuite' // no window, so the lights are on, and a little whiter
    const want = s.mode === 'tower' || s.mode === 'roof' ? 0 : s.lamps === null ? (wet && s.mode === 'room' ? 1 : clamp(.42 + a.night * .75, 0, 1)) : +s.lamps; this.lamps += (want - this.lamps) * .06; this.cool += (+wet - this.cool) * .06; this.flat.setLamps(this.lamps, this.cool)
    // daylight entering the windows: the sky's own colour, plus sunshine scattered off floors and walls
    const z = a.uniforms.uZen.value as THREE.Color, h = a.uniforms.uHor.value as THREE.Color, w = a.uniforms.uGlow.value as THREE.Color
    const g = (z.g + h.g) * .5, mix = (i: 'r' | 'g' | 'b') => ((z[i] + h[i]) * .225 + g * .55 + w[i] * .14 + a.sunColor[i] * .02) * GAIN; gi.uGiSky.value.setRGB(mix('r') * 1.05, mix('g'), mix('b') * .92); gi.uGiInv.value.copy(this.flat.group.matrixWorld).invert()
    // light bouncing around the current room, captured from the middle of it
    if (this.probeLeft > 0 && now - this.probeAt > 110 && s.mode !== 'tower' && s.mode !== 'roof') {
      this.probeAt = now; this.probeLeft--; const q = ROOM[s.room], o = V((q.x0 + q.x1) / 2, 1.55, Math.min((q.z0 + q.z1) / 2, 12)); if (s.room === 'living') o.z = 7.4; this.flat.group.localToWorld(o); this.cube.position.copy(o); this.cube.updateMatrixWorld()
      
      this.flat.boost(.8); this.shadows(true); const vis = this.tower.band.visible, ceil = this.flat.ceiling.visible; this.tower.band.visible = false; this.flat.ceiling.visible = true; this.rainFx.visible = false; this.cube.update(this.renderer, this.scene); this.tower.band.visible = vis; this.flat.ceiling.visible = ceil
      const old = this.probeRT; this.probeRT = this.pmrem.fromCubemap(this.cubeRT.texture); this.flat.setProbe(this.probeRT.texture, s.mode === 'plan' ? 1.25 : 1.4); old?.dispose()
    }
    this.bounce.intensity = (1 - a.night) * (s.mode === 'room' ? .62 : .25) * (1 - .4 * a.air.cloud); const lift = s.mode === 'room' && s.room !== 'balcony' ? 1 + ((1.45 - a.night * 1.15) * (ADAPT[s.room] ?? 1) + (ADAPT[s.room] ?? 1) - 1) * clamp(this.blend * 2 - 1, 0, 1) : 1.22 - a.night * .2; this.renderer.toneMappingExposure += (a.exposure * lift - this.renderer.toneMappingExposure) * .08; this.bloom.strength = .12 + a.night * .2
  }
  private buildRain() {
    const n = 5200, p = new Float32Array(n * 6), a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); a[i * 2] = 0; a[i * 2 + 1] = 1 }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(a, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uR: { value: 0 }, uW: { value: V() }, uBox: { value: 26 }, uL: { value: 1 }, uInv: { value: new THREE.Matrix4() }, uIn: { value: 0 } },
      vertexShader: `attribute float aE;uniform float uT,uBox,uR,uIn;uniform vec3 uW;uniform mat4 uInv;varying float vA;void main(){vec3 v=vec3(uW.x,-11.,uW.z);vec3 p=position*uBox+v*uT*(.85+.3*position.x);p=mod(p-cameraPosition,uBox)-uBox*.5;vec3 w=p+cameraPosition;
        vec3 l=(uInv*vec4(w,1.)).xyz;bool room=l.x>-.4&&l.x<17.4&&l.z>-14.4&&l.z<13.25;vA=(room&&uIn>.5)?0.:step(position.z+position.y*.01,uR)*(.35+.65*aE)*smoothstep(.5,2.,length(p));w-=v*aE*.032;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: 'varying float vA;uniform float uL;void main(){if(vA<.01)discard;gl_FragColor=vec4(vec3(.75,.8,.85)*uL,vA*.3);}',
    })
    this.rainFx = new THREE.LineSegments(g, m); this.rainFx.frustumCulled = false; this.rainFx.layers.enableAll(); this.rainFx.renderOrder = 6; this.scene.add(this.rainFx)
  }

  // ------------------------------------------------------------------ state changes
  private place() {
    const s = useStore.getState(), side = s.side === 'sea' ? 0 : 1; this.side.rotation.y = this.tower.cap.rotation.y = side ? Math.PI : 0; this.flat.group.position.set(-8.5, floorY(s.floor), 3); this.tower.setFloor(s.floor); this.tower.hollow(s.floor, side, s.mode === 'plan' || s.mode === 'room'); this.tower.group.updateMatrixWorld(true); this.probeLeft = 3; this.seenAt = 0
  }
  private sync(s: ReturnType<typeof useStore.getState>, p: ReturnType<typeof useStore.getState>) {
    if (s.sound !== p.sound) this.sound.set(s.sound)
    if (s.style !== p.style || s.own !== p.own) { this.flat.setStyle(s.style, s.own); this.probeLeft = 4 }
    const moved = s.mode !== p.mode || s.floor !== p.floor || s.side !== p.side || s.room !== p.room; if (!moved) return
    if (this.onFoot) return
    this.route = null; this.flight = null
    if (s.mode === 'room' && p.mode === 'room' && s.side === p.side && s.floor === p.floor && s.room !== p.room) { this.walkTo(s.room); return }
    if (s.mode === 'room' && p.mode === 'tower') { this.place(); this.enter(s.room); this.flyIn(); return }
    if (s.mode !== p.mode || s.room !== p.room || s.side !== p.side || (s.floor !== p.floor && s.mode !== 'tower')) { this.from = { pos: this.pos.clone(), dir: this.dir.clone(), fov: this.camera.fov }; this.blend = 0; const far = s.mode !== p.mode && (p.mode === 'tower' || s.mode === 'tower' || s.mode === 'roof' || p.mode === 'roof'); this.blendTime = matchMedia('(prefers-reduced-motion: reduce)').matches ? .01 : far ? 2.6 : s.mode === p.mode && s.room === p.room ? 1 : 1.5 }
    if (s.mode === 'plan' && p.mode !== 'plan') this.plan = { yaw: 0, pitch: 1.12, dist: innerWidth < innerHeight ? 43 : 21 }
    this.levelsTo = s.mode === 'plan' ? s.floor : TOWER.floors
    this.place(); if (s.room !== p.room || (s.mode === 'room' && p.mode !== 'room')) this.enter(s.room); if (s.mode === 'roof') Object.assign(this.walk, { x: 1, z: 8.6, yaw: .45, pitch: -.06, fov: 66 })
  }
  private aim(id: RoomId) { const r = ROOM[id]; return { yaw: Math.atan2(-(r.look[0] - r.eye[0]), r.look[1] - r.eye[1]), pitch: id === 'balcony' ? -.1 : -.05 } }
  private get calm() { return matchMedia('(prefers-reduced-motion: reduce)').matches }
  /** Walks to a room through the doorways, the way a person would. */
  private walkTo(id: RoomId) {
    this.probeLeft = 3; this.seenAt = 0; this.vel.yaw = this.vel.pitch = 0; this.blend = 1; this.walk.fov = 68
    if (this.calm) { this.enter(id); return }
    this.route = new Walk(way(this.walk.x, this.walk.z, id, (x, z) => this.open(this.walk.x, this.walk.z, x, z)), { ...this.walk }, this.aim(id))
  }
  private flyIn() {
    if (this.calm) { this.blend = 1; return }
    const g = this.flat.group, at = (x: number, y: number, z: number) => g.localToWorld(V(x, y, z)), home = ROOM.living.eye, start = this.camera.position.clone(), out = at(3.6, 5, 46)
    // swing round the tower first if the camera starts behind it
    const from = g.worldToLocal(start.clone()), pts = [start]; if (from.z < 25) pts.push(at(from.x < 8 ? -60 : 75, Math.max(6, from.y * .45), 8)); pts.push(out, at(3.6, 2, 17), at(3.7, EYE, 11.6), at(4.5, EYE, 8.6), at(home[0], EYE, home[1]))
    this.flight = { path: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), look: [start.clone().addScaledVector(this.dir, 60), at(3.6, 1.6, 9)], t: 0, time: from.z < 25 ? 7 : 5.6 }; this.flight.path.arcLengthDivisions = 400; this.blend = 0
  }
  /** Runs the guided walk: pause and look about, then on to the next room. */
  private guide(dt: number) {
    const s = useStore.getState(); if (!s.tour || s.mode !== 'room' || this.route || this.flight) { this.rest = 0; return }
    this.rest += dt; const a = this.aim(s.room), T = 5.2, u = Math.min(1, this.rest / T), sway = Math.sin(u * Math.PI * 2) * (s.room === 'bath' ? .3 : .5); this.walk.yaw = a.yaw + sway * Math.sin(Math.min(1, u * 3) * Math.PI / 2)
    if (this.rest < T) return; this.rest = 0; const next = TOUR[TOUR.indexOf(s.room) + 1]; s.set(next ? { room: next } : { tour: false })
  }
  private enter(id: RoomId) { const r = ROOM[id], dx = r.look[0] - r.eye[0], dz = r.look[1] - r.eye[1]; Object.assign(this.walk, { x: r.eye[0], z: r.eye[1], yaw: Math.atan2(-dx, dz), pitch: id === 'balcony' ? -.1 : -.05, fov: 68 }); this.vel.yaw = this.vel.pitch = 0 }

  // ------------------------------------------------------------------ camera
  private goal(): { pos: THREE.Vector3; dir: THREE.Vector3; fov: number } {
    const s = useStore.getState(), g = this.tower.group
    if (s.mode === 'tower') {
      const o = this.orbit, target = V(0, this.base + o.y, 0), pos = target.clone().add(V(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch)).multiplyScalar(o.dist)); pos.y = Math.max(pos.y, 9)
      return { pos, dir: target.sub(pos).normalize(), fov: 42 }
    }
    if (s.mode === 'plan') {
      const o = this.plan, c = this.flat.group.localToWorld(V(8.5, .6, 6.3)), a = this.side.rotation.y + g.rotation.y + Math.PI + o.yaw, d = V(Math.sin(a) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(a) * Math.cos(o.pitch)); const pos = c.clone().addScaledVector(d, o.dist); return { pos, dir: c.sub(pos).normalize(), fov: 45 }
    }
    const w = this.walk, holder = s.mode === 'roof' ? g : this.flat.group, y = s.mode === 'roof' ? floorY(TOWER.floors + 1) + EYE + .06 : EYE, pos = holder.localToWorld(V(w.x, y, w.z)), d = V(-Math.sin(w.yaw) * Math.cos(w.pitch), Math.sin(w.pitch), Math.cos(w.yaw) * Math.cos(w.pitch)).transformDirection(holder.matrixWorld)
    return { pos, dir: d, fov: w.fov }
  }
  private pose(dt: number) {
    const q = this.goal(), s = useStore.getState(), F = this.flight
    if (F) {
      F.t = Math.min(1, F.t + dt / F.time); const e = F.t < .5 ? 2 * F.t * F.t : 1 - (2 - 2 * F.t) ** 2 / 2, L = F.path.getLength(), p = F.path.getPointAt(e), ahead = F.path.getPointAt(Math.min(1, e + 6 / L)), want = F.look[1].clone().sub(p).normalize()
      if (p.distanceTo(F.look[1]) < 9) want.lerp(ahead.sub(p).setY(0).normalize().add(V(0, -.04, 0)), .75).normalize()
      const home = THREE.MathUtils.smoothstep(F.t, .74, 1); this.dir.lerp(want, 1 - Math.exp(-dt * 4.5)).normalize(); if (home > 0) { const y0 = Math.atan2(this.dir.x, this.dir.z), y1 = Math.atan2(q.dir.x, q.dir.z), d = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)), y = y0 + d * home * Math.min(1, dt * 9 + home * home * .4); this.dir.set(Math.sin(y), THREE.MathUtils.lerp(this.dir.y, q.dir.y, home), Math.cos(y)).normalize() }
      this.pos.copy(p); this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, Math.min(88, q.fov * (this.camera.aspect < 1 ? 1.22 : 1)), Math.min(1, dt * 1.6)); this.camera.position.copy(p); this.camera.up.set(0, 1, 0); this.camera.lookAt(p.clone().add(this.dir)); this.camera.updateMatrixWorld(); this.blend = F.t * .99
      if (F.t >= 1) { this.flight = null; this.from = { pos: this.pos.clone(), dir: this.dir.clone(), fov: this.camera.fov }; this.blend = 0; this.blendTime = .7; if (s.room !== 'living') { this.blend = 1; Object.assign(this.walk, { x: ROOM.living.eye[0], z: ROOM.living.eye[1], ...this.aim('living') }); this.walkTo(s.room) } }
      return
    }
    this.blend = Math.min(1, this.blend + dt / this.blendTime); const t = ease(this.blend)
    this.pos.lerpVectors(this.from.pos, q.pos, t); if (this.blend < 1) { if (s.mode === 'plan' || s.mode === 'tower') this.pos.y += Math.sin(t * Math.PI) * Math.min(40, this.from.pos.distanceTo(q.pos) * .16) }
    this.dir.copy(this.from.dir).lerp(q.dir, t); if (this.dir.lengthSq() < .01) this.dir.copy(q.dir); this.dir.normalize()
    const portrait = this.camera.aspect < 1 ? 1.22 : 1; this.camera.fov = Math.min(88, THREE.MathUtils.lerp(this.from.fov, q.fov * portrait, t)); this.camera.position.copy(this.pos); this.camera.up.set(0, 1, 0); this.camera.lookAt(this.pos.clone().add(this.dir)); this.camera.updateMatrixWorld()
  }
  private outer: Solid[] = [{ x0: -.3, x1: .5, z0: 10.98, z1: 11.3 }, { x0: 6.6, x1: 7.7, z0: 10.98, z1: 11.3 }, { x0: 10.9, x1: 17, z0: 10.98, z1: 11.3 }]
  private move(dt: number, flow: number) {
    if (this.flight) return; this.guide(flow)
    if (this.route) { if (this.keys.size) this.route = null; else { if (this.route.step(flow, this.walk)) this.route = null; this.walk.pitch = clamp(this.walk.pitch, -1.2, 1.1); return } }
    const s = useStore.getState(), w = this.walk, K = this.keys, k = (...n: string[]) => n.some(c => K.has(c)) ? 1 : 0
    const turn = k('KeyQ') - k('KeyE') + (this.inside ? 0 : k('ArrowLeft') - k('ArrowRight')); this.idle += dt
    if (s.mode === 'tower') { this.orbit.yaw += this.vel.yaw + turn * dt * -.9; this.orbit.pitch = clamp(this.orbit.pitch + this.vel.pitch, -.12, 1.25); if (this.idle > 5 && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.orbit.yaw += dt * .025 }
    else if (s.mode === 'plan') { this.plan.yaw += this.vel.yaw + turn * dt * -.9; this.plan.pitch = clamp(this.plan.pitch + this.vel.pitch, .5, 1.5) }
    else {
      w.yaw += this.vel.yaw; w.pitch = clamp(w.pitch + this.vel.pitch, -1.2, 1.1); w.yaw -= turn * dt * 1.4
      const f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), r = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); const run = K.has('ShiftLeft') ? 3.4 : 1.9, H = Math.hypot(f, r) || 1, sx = -Math.sin(w.yaw), cz = Math.cos(w.yaw), k2 = 1 - Math.exp(-dt * 7); this.stride.x += ((sx * f - cz * r) / H * run - this.stride.x) * k2; this.stride.y += ((cz * f + sx * r) / H * run - this.stride.y) * k2; if (this.stride.lengthSq() > .0004) this.step(this.stride.x * dt, this.stride.y * dt)
    }
    const damp = Math.exp(-dt * 9); this.vel.yaw *= damp; this.vel.pitch *= damp
  }
  /** Whether a straight walk across the floor meets no wall or furniture. */
  private open(x: number, z: number, X: number, Z: number) { const all = this.outer.concat(this.flat.solids), n = Math.ceil(Math.hypot(X - x, Z - z) / .1); for (let i = 3; i <= n; i++) { const a = x + (X - x) * i / n, b = z + (Z - z) * i / n; if (all.some(q => a > q.x0 - .16 && a < q.x1 + .16 && b > q.z0 - .16 && b < q.z1 + .16)) return false } return true }
  private step(dx: number, dz: number) {
    const w = this.walk, roof = useStore.getState().mode === 'roof', R = .24
    const ok = (x: number, z: number) => {
      if (roof) return x > -8.2 && x < 8.2 && z > -13.7 && z < 13.7 && !(x > -7.4 && x < 7.4 && z > -3.4 && z < 2.8) && !(x < -2.4 && z > 9 && z < 13.6) && !(x > 1.7 && x < 6.8 && z > 10 && z < 12.4)
      if (z < 11.12 ? x < R || x > 17 - R || z < R : x < 0 || x > 11.3 || z > 12.9) return false
      const hit = (q: Solid) => x > q.x0 - R && x < q.x1 + R && z > q.z0 - R && z < q.z1 + R, stuck = (q: Solid) => w.x > q.x0 - R && w.x < q.x1 + R && w.z > q.z0 - R && w.z < q.z1 + R
      return !this.outer.concat(useStore.getState().style === 'empty' ? this.flat.solids.filter(q => Math.min(q.x1 - q.x0, q.z1 - q.z0) < .2) : this.flat.solids).some(q => hit(q) && !stuck(q))
    }
    if (ok(w.x + dx, w.z)) w.x += dx; if (ok(w.x, w.z + dz)) w.z += dz
    if (!roof) { const at = ROOMS.find(r => w.x >= r.x0 && w.x <= r.x1 && w.z >= r.z0 && w.z <= r.z1); if (at && at.id !== useStore.getState().room) { this.onFoot = true; useStore.getState().set({ room: at.id, tour: false }); this.onFoot = false; this.probeLeft = 3; this.seenAt = 0 } }
  }

  // ------------------------------------------------------------------ input
  private off: (() => void)[] = []
  private listen() {
    const c = this.canvas, on = <T extends Event>(t: EventTarget, n: string, f: (e: T) => void, o?: AddEventListenerOptions) => { t.addEventListener(n, f as EventListener, o); this.off.push(() => t.removeEventListener(n, f as EventListener)) }
    on<PointerEvent>(c, 'pointerdown', e => { c.setPointerCapture(e.pointerId); this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }; this.idle = 0; this.pinch = 0 })
    on<PointerEvent>(c, 'pointermove', e => {
      const t = this.touches.get(e.pointerId); if (t) { t.x = e.clientX; t.y = e.clientY }
      if (this.touches.size === 2) { const [a, b] = [...this.touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.pinch) this.zoom((this.pinch - d) * 3); this.pinch = d; this.drag = null; return }
      const d = this.drag; if (!d) { this.hover(e); return } if (d.id !== e.pointerId) return
      const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy); if (d.moved > 6) { this.route = null; if (useStore.getState().tour) useStore.getState().set({ tour: false }) } this.idle = 0; const k = .00135 * (this.inside ? this.walk.fov / 68 : 1); this.vel.yaw += -dx * k; this.vel.pitch += dy * k * (this.inside ? 1 : .8)
      if (useStore.getState().hint) useStore.getState().set({ hint: null })
    })
    const up = (e: PointerEvent) => { this.touches.delete(e.pointerId); const d = this.drag; this.drag = null; if (d && d.moved < 6 && e.type === 'pointerup') this.click(e) }
    on(c, 'pointerup', up); on(c, 'pointercancel', up); on(c, 'pointerleave', () => { if (useStore.getState().hint) useStore.getState().set({ hint: null }) }); on<WheelEvent>(c, 'wheel', e => { e.preventDefault(); this.zoom(e.deltaY) }, { passive: false })
    on<KeyboardEvent>(window, 'keydown', e => { if ((e.target as HTMLElement).closest?.('input,select,textarea') || e.ctrlKey || e.metaKey) return; if (/^(Key[WASDQE]|Arrow|ShiftLeft)/.test(e.code)) { this.keys.add(e.code); this.idle = 0; if (e.code.startsWith('Arrow')) e.preventDefault() } if (e.code === 'Escape') { const m = useStore.getState().mode; useStore.getState().set({ mode: m === 'room' ? 'plan' : 'tower', tour: false }) } })
    on<KeyboardEvent>(window, 'keyup', e => this.keys.delete(e.code)); on(window, 'blur', () => this.keys.clear()); const ro = new ResizeObserver(() => this.resize()); ro.observe(c); this.off.push(() => ro.disconnect())
  }
  private zoom(d: number) { const s = useStore.getState().mode, k = Math.exp(d * .0011); this.idle = 0; if (s === 'tower') this.orbit.dist = clamp(this.orbit.dist * k, 75, 1500); else if (s === 'plan') this.plan.dist = clamp(this.plan.dist * k, 10, 50); else this.walk.fov = clamp(this.walk.fov * k, 22, 82) }
  private cast(e: PointerEvent) { const b = this.canvas.getBoundingClientRect(); this.ray.layers.enableAll(); this.ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.camera); return this.ray }
  private pick(e: PointerEvent) { const h = this.cast(e).intersectObject(this.tower.hit, false)[0]; return h ? { floor: clamp(Math.floor((h.point.y - this.base - TOWER.podium) / TOWER.floorHeight) + 1, 1, TOWER.floors), side: this.tower.group.worldToLocal(h.point.clone()).z >= 0 ? 'sea' as const : 'bay' as const } : null }
  private hover(e: PointerEvent) { const s = useStore.getState(); if (s.mode !== 'tower') return; const p = this.pick(e); this.canvas.style.cursor = p ? 'pointer' : 'grab'; if (p) { this.tower.band.position.y = floorY(p.floor) + 1.4; s.set({ hint: { floor: p.floor, x: e.clientX, y: e.clientY } }) } else if (s.hint) { this.tower.setFloor(s.floor); s.set({ hint: null }) } }
  private click(e: PointerEvent) {
    const s = useStore.getState(); if (s.mode === 'tower') { const p = this.pick(e); if (p) s.set({ ...p, mode: 'plan', hint: null }) }
    else if (s.mode === 'room' && !this.flight) { const o = this.cast(e).ray, g = this.flat.group, y = g.localToWorld(V()).y, t = (y - o.origin.y) / o.direction.y; if (!(t > 0)) return; const q = g.worldToLocal(o.origin.clone().addScaledVector(o.direction, t)), r = roomAt(q.x, q.z), free = (x: number, z: number) => !this.flat.solids.some(b => x > b.x0 - .28 && x < b.x1 + .28 && z > b.z0 - .28 && z < b.z1 + .28); if (r && free(q.x, q.z) && this.open(this.walk.x, this.walk.z, q.x, q.z)) { s.set({ tour: false }); if (r.id !== s.room) { this.onFoot = true; s.set({ room: r.id }); this.onFoot = false } this.route = new Walk([[this.walk.x, this.walk.z], [q.x, q.z]], { ...this.walk }, { yaw: this.walk.yaw, pitch: this.walk.pitch }); this.probeLeft = 3 } }
    else if (s.mode === 'plan') { const o = this.cast(e).ray, y = this.flat.group.localToWorld(V(0, .5, 0)).y, t = (y - o.origin.y) / o.direction.y, p = this.flat.group.worldToLocal(o.origin.clone().addScaledVector(o.direction, t)), r = ROOMS.find(r => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1); if (r) s.set({ room: r.id, mode: 'room' }) }
  }
  private resize() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix() }

  // ------------------------------------------------------------------ what can be seen from here
  private survey() {
    const s = useStore.getState(), roof = s.mode === 'roof', eye = roof ? this.pos.clone() : this.flat.group.localToWorld(s.mode === 'room' ? V(this.walk.x, EYE, this.walk.z) : V(5, EYE, 12.6)), front = V(0, 0, 1).transformDirection(this.flat.group.matrixWorld), out: SeenPlace[] = []
    const stand = s.mode === 'room' ? this.flat.group.worldToLocal(eye.clone()) : null
    const add = (name: string, x: number, y: number, h: number) => {
      if (stand) { const t = this.flat.group.worldToLocal(V(x, h, -y)); if (!this.clear(stand.x, stand.z, t.x, t.z)) return }
      const D = Math.hypot(x - eye.x, y + eye.z); if (D > this.atmo.air.vis * 1.05) return; if (!roof && ((x - eye.x) * front.x + (-y - eye.z) * front.z) / D < -.72) return; if (!this.city.sees(eye.x, -eye.z, eye.y, x, y, h)) return; out.push({ name, distance: D, bearing: (Math.atan2(x - eye.x, y + eye.z) * 180 / Math.PI + 360) % 360, x, y, h }) }
    add('Bandra-Worli Sea Link', 25, 2005, 105); for (const [n, label, h] of LANDMARKS) { const p = this.city.site.places.find(q => q.n === n); if (p) add(label, p.x, p.y, this.city.ground(p.x, p.y) + h) } for (const n of TALL) { const p = this.city.site.tall.find(q => q.n === n); if (p) add(n === 'four seasons private residences' ? 'Four Seasons Residences' : n, p.x, p.y, this.city.ground(p.x, p.y) + p.h! * .96) }
    out.sort((a, b) => a.distance - b.distance); s.set({ seen: out, eye: Math.round(this.base + (roof ? floorY(TOWER.floors + 1) : floorY(s.floor)) + EYE) })
  }
  private overlay() {
    const s = useStore.getState(), w = this.canvas.clientWidth, h = this.canvas.clientHeight, show = s.labels && this.inside && this.blend > .9, local = this.flat.group.worldToLocal(this.pos.clone()), taken: [number, number, number][] = []
    for (const p of s.seen) {
      const el = Engine.pins.get(p.name); if (!el) continue; const at = V(p.x, p.h, -p.y), v = at.clone().project(this.camera); let ok = show && at.sub(this.pos).dot(this.dir) > 0 && Math.abs(v.x) < .97 && v.y < .8 && v.y > -.75
      if (ok && s.mode === 'room') { const t = this.flat.group.worldToLocal(V(p.x, p.h, -p.y)); ok = this.clear(local.x, local.z, t.x, t.z) }
      if (ok && w > 900 && (v.x + 1) / 2 * w > w - 350 && (1 - v.y) / 2 * h < h - 190) ok = false // under the conditions panel
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h, half = p.name.length * 3.6 + 26; if (ok) { if (taken.some(([a, b, c]) => Math.abs(a - x) < c + half && Math.abs(b - y) < 34)) ok = false; else taken.push([x, y, half]) } el.style.opacity = ok ? '1' : '0'; if (ok) el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    }
    for (const r of ROOMS) { const el = Engine.roomTags.get(r.id); if (!el) continue; const v = this.flat.group.localToWorld(V((r.x0 + r.x1) / 2, .4, (r.z0 + r.z1) / 2)).project(this.camera), ok = s.mode === 'plan' && this.blend > .85 && (w > 600 || (r.id !== 'bath' && r.id !== 'ensuite')); el.style.opacity = ok ? '1' : '0'; el.style.pointerEvents = ok ? 'auto' : 'none'; if (ok) el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px) translate(-50%,-50%)` }
    const b = (Math.atan2(this.dir.x, -this.dir.z) * 180 / Math.PI + 360) % 360; if (Math.abs(b - s.heading) > 1) s.set({ heading: b })
  }
  /** Whether a sight line leaves the flat through a window instead of a wall. */
  private clear(x: number, z: number, tx: number, tz: number) {
    const dx = tx - x, dz = tz - z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L; if (z > 11.2) return uz > -.05 || x + ux * ((z - 11.2) / -uz) < -.1
    const cross = (at: number, axis: 'x' | 'z') => { const d = axis === 'x' ? (at - x) / ux : (at - z) / uz; return d > 0 ? d : 1e9 }, f = cross(11, 'z'), l = cross(0, 'x'), r = cross(17, 'x'), b = cross(0, 'z'), m = Math.min(f, l, r, b), hx = x + ux * m, hz = z + uz * m, W = m === f ? [[.6, 6.5], [7.8, 10.8], [12.1, 16.4]] : m === l ? [[1.1, 3.1], [6, 10.2]] : m === r ? [[1.1, 3.9], [7.3, 10.1]] : [], at = m === f ? hx : hz; if (!W.some(([a, c]) => at > a && at < c)) return false
    for (const q of this.flat.solids) { if (Math.min(q.x1 - q.x0, q.z1 - q.z0) > .2) continue; for (let i = 1; i < 40; i++) { const a = m * i / 40, px = x + ux * a, pz = z + uz * a; if (px > q.x0 - .05 && px < q.x1 + .05 && pz > q.z0 - .05 && pz < q.z1 + .05) return false } } return true
  }

  // ------------------------------------------------------------------ loop
  private frame = (now: number) => {
    if (this.disposed) return; this.raf = requestAnimationFrame(this.frame); const raw = (now - this.last) / 1000, dt = Math.min(.05, raw); this.last = now; this.time += dt; const s = useStore.getState()
    this.atmo.update(shownDate(s), airFor(s.weather, s.live), dt, this.time); const flow = Math.min(.12, raw); this.move(dt, flow); this.levels += (this.levelsTo - this.levels) * (1 - Math.exp(-flow * 3.2)); if (Math.abs(this.levels - this.levelsTo) < .3) this.levels = this.levelsTo
    this.pose(flow); this.tower.setNear(s.mode === 'room' && this.blend > .98); this.tower.setCount(this.levels); const plan = s.mode === 'plan'
    this.flat.group.visible = s.mode === 'plan' || s.mode === 'room'; this.flat.ceiling.visible = !plan; if (s.mode === 'room' || plan) this.flat.cull(this.walk.x, this.walk.z, plan || !!this.flight); this.tower.cap.visible = plan && this.levels < s.floor + 1; this.tower.band.visible = s.mode === 'tower'
    const air = this.atmo.air, hour = ((shownDate(s).getTime() / 3600000 + 5.5) % 24); this.city.awake.value = hour > 17 && hour < 23 ? .46 : hour >= 23 ? .34 : hour < 5 ? .17 : .28; this.city.update(dt, this.time); this.flat.rain.uRain.value = air.rain; this.flat.rain.uTime.value = this.time; this.flat.rain.uDay.value = 1 - this.atmo.night * .8; for (const f of this.flat.fans) f.rotation.y -= dt * 7
    this.light(now); const u = (this.rainFx.material as THREE.ShaderMaterial).uniforms; this.rainFx.visible = air.rain > .02; u.uT.value = this.time; u.uR.value = air.rain; u.uW.value.set(air.wind * .06, 0, -air.wind * .03); u.uL.value = .9 - this.atmo.night * .7; u.uIn.value = s.mode === 'room' ? 1 : 0; u.uBox.value = this.inside ? 26 : 190; u.uInv.value.copy(this.flat.group.matrixWorld).invert()
    this.draw(); this.overlay(); this.sound.update(this.time, air.rain, air.wind, air.wave, s.mode === 'room' && s.room !== 'balcony' ? 0 : 1)
    if (now - this.seenAt > 900) { this.seenAt = now; this.survey() }
    // hold a smooth frame rate on modest graphics hardware by drawing fewer pixels
    if (document.visibilityState === 'visible' && raw < .5) { this.slow = this.slow * .92 + Math.min(raw, .12) * .08; const floor = this.lite ? .68 : .8; if (this.slow > .036 && this.ratio > floor && this.time > 2) { this.ratio = Math.max(floor, this.ratio * .85); this.slow = .02; this.resize() } }
  }
}
