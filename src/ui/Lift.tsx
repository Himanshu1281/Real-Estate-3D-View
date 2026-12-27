import { TOWER } from '../config'
import { useStore } from '../store'

/** The floor picker, laid out like a lift panel. */
export function Lift() {
  const { floor, side, mode, eye, set } = useStore()
  const go = (f: number) => set({ floor: Math.max(1, Math.min(TOWER.floors, f)), ...(mode === 'roof' ? { mode: 'tower' as const } : {}) })
  return (
    <section className="lift panel" aria-label="Choose a floor">
      <div className="floor"><strong>{floor}</strong><span>floor<br /><em>{mode === 'roof' ? '' : `${eye} m up`}</em></span></div>
      <div className="shaft">
        <button className="step" aria-label="One floor up" onClick={() => go(floor + 1)}>▲</button>
        <input type="range" min={1} max={TOWER.floors} value={floor} aria-label="Floor" onChange={e => go(+e.target.value)} />
        <button className="step" aria-label="One floor down" onClick={() => go(floor - 1)}>▼</button>
      </div>
      <div className="sides" role="group" aria-label="Side of the tower">
        <button aria-pressed={side === 'sea'} onClick={() => set({ side: 'sea' })}>Sea side</button>
        <button aria-pressed={side === 'bay'} onClick={() => set({ side: 'bay' })}>City side</button>
      </div>
      {mode === 'tower' && <button className="enter" onClick={() => set({ mode: 'plan' })}>Go inside</button>}
    </section>
  )
}
