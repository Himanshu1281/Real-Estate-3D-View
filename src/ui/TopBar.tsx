import { useStore } from '../store'

export function TopBar({ onSources }: { onSources: () => void }) {
  const { mode, floor, labels, sound, set } = useStore()
  const back = mode === 'room' ? { to: 'plan' as const, text: 'Whole flat' } : { to: 'tower' as const, text: 'Whole tower' }
  return (
    <header className="top">
      <div className="brand"><h1>Worli Point</h1>{mode === 'tower' && <p>Pick a floor and step inside</p>}</div>
      <nav>
        {mode !== 'tower' && <button className="btn strong" onClick={() => set({ mode: back.to })}>← {back.text}</button>}
        {mode !== 'roof' && <button className="btn" onClick={() => set({ mode: 'roof' })}>Sky deck</button>}
        {mode === 'roof' && <button className="btn" onClick={() => set({ mode: 'room', room: 'balcony' })}>Floor {floor} balcony</button>}
        <button className="btn" aria-pressed={labels} onClick={() => set({ labels: !labels })}>Labels</button>
        <button className="btn" aria-pressed={sound} onClick={() => set({ sound: !sound })}>Sound</button>
        <button className="btn" onClick={onSources}>Data</button>
      </nav>
    </header>
  )
}
