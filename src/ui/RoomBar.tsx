import { ROOMS, type Style } from '../config'
import { useStore } from '../store'

const STYLES: [Style, string][] = [['empty', 'Empty'], ['warm', 'Warm'], ['mono', 'Mono'], ['dark', 'Dark']]
export function RoomBar() {
  const { room, mode, style, set } = useStore()
  return (
    <div className="rooms panel">
      <div className="chips" role="group" aria-label="Rooms">
        {ROOMS.map(r => <button key={r.id} aria-pressed={mode === 'room' && room === r.id} onClick={() => set({ room: r.id, mode: 'room' })}>{r.label}</button>)}
      </div>
      <div className="chips styles" role="group" aria-label="Interior">
        {STYLES.map(([k, t]) => <button key={k} aria-pressed={style === k} onClick={() => set({ style: k })}>{t}</button>)}
      </div>
    </div>
  )
}
