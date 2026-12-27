declare module 'n8ao' {
  import type { Camera, Scene, WebGLRenderTarget } from 'three'
  import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'
  export class N8AOPass extends Pass {
    constructor(scene: Scene, camera: Camera, w?: number, h?: number)
    configuration: Record<string, unknown>
    beautyRenderTarget: WebGLRenderTarget
    camera: Camera
    setSize(w: number, h: number): void
    setQualityMode(m: string): void
  }
}
