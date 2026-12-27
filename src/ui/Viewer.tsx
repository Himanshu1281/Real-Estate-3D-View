import { useEffect, useRef } from 'react'
import { Engine } from '../engine/Engine'
import { useStore } from '../store'

export function Viewer() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let engine: Engine | undefined
    const fail = (e: unknown) => { console.error(e); useStore.getState().set({ error: e instanceof Error && /WebGL/i.test(e.message) ? 'This page needs WebGL. Turn on hardware acceleration in your browser settings, then reload.' : 'The 3D view could not start. Check your connection and reload the page.' }) }
    try { engine = new Engine(canvas.current!); engine.start().catch(fail) } catch (e) { fail(e) }
    if (import.meta.env.DEV) Object.assign(window, { engine, store: useStore })
    return () => engine?.dispose()
  }, [])
  return <canvas ref={canvas} className="view" aria-label="3D view of the tower, the flat and the city around it" />
}
