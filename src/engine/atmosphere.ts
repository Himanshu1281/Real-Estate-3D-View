import * as THREE from 'three'
import { getMoonPosition, getPosition } from 'suncalc'
import type { WeatherKey } from '../config'
import type { Live } from '../store'

/** Everything the scene needs to know about the air. All values ease towards their target. */
export interface Air { cloud: number; rain: number; vis: number; smog: number; wind: number; wave: number; storm: number }
const PRESET: Record<Exclude<WeatherKey, 'live'>, Air> = {
  clear: { cloud: .12, rain: 0, vis: 26000, smog: 0, wind: 10, wave: .6, storm: 0 },
  cloudy: { cloud: .78, rain: 0, vis: 16000, smog: 0, wind: 16, wave: .9, storm: 0 },
  monsoon: { cloud: 1, rain: .75, vis: 4200, smog: 0, wind: 34, wave: 2.4, storm: 0 },
  storm: { cloud: 1, rain: 1, vis: 3000, smog: 0, wind: 52, wave: 3.2, storm: 1 },
  mist: { cloud: .35, rain: 0, vis: 1300, smog: 0, wind: 4, wave: .4, storm: 0 },
  smog: { cloud: .22, rain: 0, vis: 3400, smog: 1, wind: 5, wave: .5, storm: 0 },
}
export function airFor(key: WeatherKey, live: Live | null): Air {
  if (key !== 'live') return PRESET[key]
  if (!live) return { ...PRESET.clear, vis: 14000 }
  return {
    cloud: live.cloud / 100, rain: live.rain > 0 ? Math.min(1, .25 + live.rain / 6) : 0, vis: Math.max(600, live.visibility),
    smog: live.pm25 === null ? 0 : THREE.MathUtils.clamp((live.pm25 - 35) / 130, 0, 1), wind: live.wind, wave: live.wave ?? .7, storm: live.code >= 95 ? 1 : 0,
  }
}

export const SKY_GLSL = /* glsl */`
uniform vec3 uSun, uMoon, uZen, uHor, uGlow, uCloudLit, uCloudDark; uniform float uCloud, uTime, uNight, uSunVis, uFlash;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
vec3 skyBase(vec3 d){
  float y=max(d.y,0.),m=max(dot(d,uSun),0.);
  vec3 c=mix(uHor,uZen,1.-pow(1.-y,3.2));
  float low=pow(1.-y,5.);
  c+=uGlow*(pow(m,6.)*.55*low+pow(m,40.)*.5+pow(m,2.)*.18*low);
  return c;
}
vec3 skyFull(vec3 d,float detail){
  vec3 c=skyBase(d); float y=max(d.y,0.);
  float m=max(dot(d,uSun),0.);
  c+=uGlow*uSunVis*(smoothstep(.99992,.99997,m)*60.*detail+pow(m,900.)*5.);
  if(detail>.5){
    vec3 q=floor(d*190.);float s=h21(q.xy+q.z*17.3);vec3 fr=fract(d*190.)-.5;
    c+=uNight*(1.-uCloud)*step(.9965,s)*smoothstep(.35,.0,length(fr))*vec3(.8,.9,1.)*.55*smoothstep(.02,.3,d.y);
    float mo=dot(d,uMoon);c+=uNight*(1.-uCloud*.85)*(smoothstep(.99994,.99997,mo)*vec3(1.6,1.55,1.4)+pow(max(mo,0.),600.)*.12);
  }
  if(d.y>.005){
    vec2 p=d.xz/(d.y+.16)*1.25+uTime*.004;
    float n=fbm(p+fbm(p*.7)*.6);float cov=mix(.72,.18,uCloud);
    float k=smoothstep(cov,cov+mix(.22,.45,uCloud),n)*smoothstep(.0,.12,d.y);
    float lit=clamp((fbm(p+uSun.xz*.22)-n)*-2.2+.5,0.,1.);
    vec3 cc=mix(uCloudDark,uCloudLit,lit)+uGlow*pow(m,5.)*.35*(1.-uCloud*.8);
    c=mix(c,cc+uFlash*vec3(.7,.75,1.)*n,k*mix(.8,1.,uCloud));
  }
  return c+uFlash*.12;
}`

type U = Record<string, THREE.IUniform>
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
/** Sky colours by sun altitude in degrees: [altitude, zenith, horizon, glow, sunlight]. Linear values. */
const KEYS: [number, THREE.Color, THREE.Color, THREE.Color, THREE.Color][] = [
  [-14, C(.0035, .005, .012), C(.022, .019, .024), C(0, 0, 0), C(0, 0, 0)],
  [-7, C(.014, .022, .055), C(.09, .062, .075), C(.12, .045, .03), C(0, 0, 0)],
  [-2, C(.05, .085, .19), C(.42, .24, .2), C(.75, .28, .12), C(0, 0, 0)],
  [2, C(.1, .17, .36), C(.86, .46, .25), C(1.5, .58, .18), C(5.2, 2.1, .75)],
  [9, C(.11, .25, .55), C(.8, .62, .44), C(1.15, .66, .3), C(8, 4.6, 2.1)],
  [25, C(.08, .24, .64), C(.5, .68, .86), C(.45, .4, .3), C(7.2, 6.1, 4.7)],
  [70, C(.06, .21, .62), C(.44, .64, .88), C(.3, .3, .26), C(7.6, 6.9, 6)],
]
const smooth = (a: number, b: number, x: number) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const dirOf = (azimuth: number, altitude: number, out: THREE.Vector3) => {
  const a = azimuth * Math.PI / 180, h = altitude * Math.PI / 180
  return out.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h))
}

export class Atmosphere {
  air: Air = { ...PRESET.clear }
  sun = new THREE.Vector3(0, 1, 0)
  moon = new THREE.Vector3(0, 1, 0)
  sunAltitude = 45
  /** 0 in daylight, 1 once lamps are on. */
  night = 0
  sunColor = new THREE.Color()
  fogColor = new THREE.Color()
  exposure = 1
  flash = 0
  uniforms: U = {
    uSun: { value: this.sun }, uMoon: { value: this.moon }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uCloud: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 }, uSunVis: { value: 1 }, uFlash: { value: 0 },
  }
  dome: THREE.Mesh
  envScene = new THREE.Scene()
  private first = true
  private nextFlash = 3

  constructor(public lat: number, public lon: number) {
    const mat = (detail: string) => new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.uniforms,
      vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `${SKY_GLSL} varying vec3 vD;void main(){vec3 d=normalize(vD);gl_FragColor=vec4(skyFull(d.y<0.?normalize(vec3(d.x,.0,d.z)):d,${detail})*(d.y<0.?mix(1.,.45,smoothstep(0.,-.3,d.y)):1.),1.);}`,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat('1.'))
    this.dome.frustumCulled = false; this.dome.renderOrder = 3
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), mat('0.')))
  }

  /** Moves the air towards the target and recomputes every colour. Returns how much changed. */
  update(date: Date, target: Air, dt: number, time: number): void {
    const k = this.first ? 1 : 1 - Math.exp(-dt * 1.6); this.first = false
    for (const key of Object.keys(target) as (keyof Air)[]) {
      this.air[key] = key === 'vis' ? Math.exp(THREE.MathUtils.lerp(Math.log(this.air.vis), Math.log(target.vis), k)) : THREE.MathUtils.lerp(this.air[key], target[key], k)
    }
    const sp = getPosition(date, this.lat, this.lon), mp = getMoonPosition(date, this.lat, this.lon)
    dirOf(sp.azimuth, sp.altitude, this.sun); dirOf(mp.azimuth, mp.altitude, this.moon)
    const alt = this.sunAltitude = sp.altitude, a = this.air
    let i = 0; while (i < KEYS.length - 2 && alt > KEYS[i + 1][0]) i++
    const A = KEYS[i], B = KEYS[i + 1], t = THREE.MathUtils.clamp((alt - A[0]) / (B[0] - A[0]), 0, 1)
    const u = this.uniforms, zen = u.uZen.value as THREE.Color, hor = u.uHor.value as THREE.Color, glow = u.uGlow.value as THREE.Color
    zen.lerpColors(A[1], B[1], t); hor.lerpColors(A[2], B[2], t); glow.lerpColors(A[3], B[3], t); this.sunColor.lerpColors(A[4], B[4], t)
    const grey = smooth(.45, 1, a.cloud), thick = smooth(9000, 1200, a.vis)
    const day = smooth(-9, 18, alt), lum = .012 + day * (.56 - .26 * a.rain)
    const over = C(lum * .93, lum * .98, lum * 1.04)
    // City light scattered back by low cloud and haze gives Mumbai nights their orange floor.
    const urban = (1 - smooth(-10, 2, alt)) * (.4 + .6 * Math.max(grey, thick))
    over.add(C(.032 * urban, .021 * urban, .013 * urban))
    zen.lerp(over.clone().multiplyScalar(.8), Math.max(grey * .96, thick * .65)); hor.lerp(over, Math.max(grey * .92, thick * .6))
    hor.add(C(.02 * urban, .013 * urban, .008 * urban))
    const brown = C(.62, .5, .36).multiplyScalar(lum * 1.5); zen.lerp(brown, a.smog * .45); hor.lerp(brown, a.smog * .8)
    const block = 1 - Math.max(smooth(.5, .95, a.cloud), thick * .75) * .97
    glow.multiplyScalar(block); this.sunColor.multiplyScalar(block * smooth(-1.2, 1.5, alt)); this.sunColor.lerp(new THREE.Color(this.sunColor.r, this.sunColor.r * .72, this.sunColor.r * .42), a.smog * .6)
    ;(u.uCloudLit.value as THREE.Color).copy(over).lerp(C(1, .97, .94).multiplyScalar(.04 + day * .95), 1 - grey).add(glow.clone().multiplyScalar(.45 * (1 - smooth(8, 25, alt))))
    ;(u.uCloudDark.value as THREE.Color).copy(over).multiplyScalar(.62).lerp(hor.clone().multiplyScalar(.78), (1 - grey) * .6)
    this.night = 1 - smooth(-5, 3.5, alt - grey * 4 - thick * 2)
    this.nextFlash -= dt; if (a.storm > .6 && this.nextFlash < 0) { this.flash = 1; this.nextFlash = 3 + Math.random() * 8; this.onThunder?.() }
    this.flash = Math.max(0, this.flash - dt * (this.flash > .6 ? 5 : 1.6))
    u.uCloud.value = a.cloud; u.uTime.value = time * (1 + a.wind / 25); u.uNight.value = 1 - smooth(-12, -4, alt); u.uSunVis.value = block * smooth(-1.5, .5, alt); u.uFlash.value = this.flash * .9 * a.storm
    this.fogColor.copy(hor).lerp(zen, .12)
    this.exposure = THREE.MathUtils.lerp(.72, 1.5, this.night)
  }
  onThunder?: () => void
  get fogDensity() { return 2.3 / this.air.vis }
}
