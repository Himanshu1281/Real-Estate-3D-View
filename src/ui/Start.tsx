import { TOWER } from '../config'
import { useStore } from '../store'

/** The opening card: choose a floor, then go in. */
export function Start({ onSources }: { onSources: () => void }) {
  const { floor, side, eye, set } = useStore(), go = (f: number) => set({ floor: Math.max(1, Math.min(TOWER.floors, f)) })
  return (
    <section className="start" aria-label="Choose your flat">
      <h2>Step inside your future home</h2>
      <p>Pick a floor, walk through every room, and look out from your own balcony.</p>
      <div className="pick">
        <div className="num"><strong>{floor}</strong><span>Floor<br />{eye} m up</span></div>
        <button aria-label="One floor down" onClick={() => go(floor - 1)}>−</button>
        <input type="range" min={1} max={TOWER.floors} value={floor} aria-label="Floor" onChange={e => go(+e.target.value)} />
        <button aria-label="One floor up" onClick={() => go(floor + 1)}>+</button>
      </div>
      <div className="seg" role="group" aria-label="Side of the building">
        <button aria-pressed={side === 'sea'} onClick={() => set({ side: 'sea' })}>Sea facing</button>
        <button aria-pressed={side === 'bay'} onClick={() => set({ side: 'bay' })}>City facing</button>
      </div>
      <button className="go" onClick={() => set({ room: 'living', mode: 'room' })}>Enter the flat</button>
      <button className="line" onClick={() => set({ room: 'living', mode: 'room', tour: true })}>Take the home tour</button>
      <p className="small">3 bedrooms, 2 bathrooms, about 2,000 sq ft and a balcony. An example flat, not for sale. <button onClick={onSources}>What is real</button></p>
    </section>
  )
}
