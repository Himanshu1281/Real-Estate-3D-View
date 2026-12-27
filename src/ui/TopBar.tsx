import { ROOM } from '../config'
import { useStore } from '../store'

export type Panel = 'decorate' | 'weather' | 'outlook'
export function TopBar({ panel, onPanel }: { panel: Panel | null; onPanel: (p: Panel) => void }) {
  const { mode, floor, room, live, set } = useStore(), inside = mode === 'plan' || mode === 'room'
  return (
    <header className="top">
      <div className="where">
        {mode === 'tower' ? <h1>Asli Ghar</h1> : <>
          <button className="back" onClick={() => set({ mode: mode === 'room' ? 'plan' : 'tower', tour: false })}>{mode === 'room' ? 'Floor plan' : 'Building'}</button>
          <p><b>{mode === 'room' ? ROOM[room].label : mode === 'roof' ? 'Sky deck' : 'Your flat'}</b>{mode !== 'roof' && `Floor ${floor}`}</p>
        </>}
      </div>
      <nav>
        {inside && <button aria-pressed={panel === 'decorate'} onClick={() => onPanel('decorate')}>Decorate</button>}
        <button aria-pressed={panel === 'weather'} onClick={() => onPanel('weather')}>{live ? `${Math.round(live.temp)}° ` : ''}Weather</button>
        <button aria-pressed={panel === 'outlook'} onClick={() => onPanel('outlook')}>{mode === 'tower' ? 'About' : 'In view'}</button>
      </nav>
    </header>
  )
}
