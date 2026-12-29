import { ROOMS } from '../config'
import { Engine } from '../engine/Engine'
import { useStore } from '../store'

/** Labels pinned to the 3D scene. React creates them, the engine moves them each frame. */
export function Overlays() {
  const { seen, hint, mode, tour, set } = useStore()
  return (
    <div className="overlays">
      {seen.map(p => <div key={p.name} className="pin" ref={el => { if (el) Engine.pins.set(p.name, el); return () => { Engine.pins.delete(p.name) } }}><span>{p.name}<small>{(p.distance / 1000).toFixed(1)} km</small></span></div>)}
      {ROOMS.map(r => <button key={r.id} className="tag" tabIndex={mode === 'plan' ? 0 : -1} ref={el => { if (el) Engine.roomTags.set(r.id, el); return () => { Engine.roomTags.delete(r.id) } }} onClick={() => set({ room: r.id, mode: 'room' })}>{r.label}</button>)}
      {hint && <div className="hint" style={{ transform: `translate(${hint.x + 16}px,${hint.y - 18}px)` }}>Floor {hint.floor}</div>}
      {mode === 'room' && !tour && <p className="tip">Drag to look around. Select a spot on the floor to walk there.</p>}
    </div>
  )
}
