import * as THREE from 'three'

/**
 * Light bounced around the flat, worked out ahead of time by scripts/bake-light.mjs and kept in a 3D grid.
 * Each grid point holds two lights as first-order spherical harmonics: the sky through the windows, and the lamps.
 */
export const GRID = { min: [-.6, -.1, -.3], step: .16, n: [115, 21, 88] } as const
const [nx, ny, nz] = GRID.n

const uniforms = {
  tGiSky: { value: null as THREE.Data3DTexture | null }, tGiLamp: { value: null as THREE.Data3DTexture | null },
  uGiSky: { value: new THREE.Color(1, 1, 1) }, uGiLamp: { value: new THREE.Color(0, 0, 0) }, uGiInv: { value: new THREE.Matrix4() }, uGiOn: { value: 0 },
}
export const gi = uniforms
export async function loadLight() {
  const r = await fetch('/data/light.bin'); if (!r.ok) throw new Error('Could not load light.bin')
  const d = new Uint16Array(await r.arrayBuffer()), half = d.length / 2
  const make = (a: Uint16Array<ArrayBuffer>) => { const t = new THREE.Data3DTexture(a, nx, ny, nz); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t }
  uniforms.tGiSky.value = make(d.slice(0, half)); uniforms.tGiLamp.value = make(d.slice(half)); uniforms.uGiOn.value = 1
}
const size = GRID.n.map(v => (v * GRID.step).toFixed(4)).join(), min = GRID.min.map(v => (v - GRID.step / 2).toFixed(4)).join()
/** Makes a material take its soft light from the grid instead of one flat value per room. */
export function litByGrid(m: THREE.MeshStandardMaterial) {
  if (m.userData.gi) return; m.userData.gi = true
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGi;uniform mat4 uGiInv;').replace('#include <project_vertex>', '#include <project_vertex>\nvGi=(uGiInv*modelMatrix*vec4(transformed,1.)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGi;uniform highp sampler3D tGiSky,tGiLamp;uniform vec3 uGiSky,uGiLamp;uniform mat4 uGiInv;uniform float uGiOn;
float giE(vec4 s,vec3 n){float R=max(s.x,1e-5),l=length(s.yzw),r=min(l/R,.98),q=.5+.5*dot(n,s.yzw/max(l,1e-6)),p=1.+2.*r,a=(1.-r)/(1.+r);return R*(a+(1.-a)*(p+1.)*pow(max(q,0.),p));}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
if(uGiOn>.5){mat3 gm=mat3(uGiInv);vec3 gn=normalize(gm*inverseTransformDirection(normal,viewMatrix)),gf=normalize(gm*inverseTransformDirection(nonPerturbedNormal,viewMatrix));
vec3 gp=(vGi+gf*.13-vec3(${min}))/vec3(${size});vec3 E=pow(giE(texture(tGiSky,gp),gn),.7)*uGiSky+giE(texture(tGiLamp,gp),gn)*uGiLamp;
irradiance=vec3(0.);iblIrradiance=E*PI;radiance*=clamp(dot(E,vec3(.4))*2.2,.12,1.);}`)
  }
  m.needsUpdate = true
}
