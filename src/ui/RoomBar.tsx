import { useEffect, useRef } from 'react'
import { ROOMS } from '../config'
import { useStore } from '../store'

export function RoomBar({ onDecorate }: { onDecorate: () => void }) {
  const { room, mode, tour, set } = useStore()
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [room, mode])
  return (
    <div className="rooms">
      {mode === 'room' && <button className="tourbtn" aria-pressed={tour} onClick={() => set({ tour: !tour })}>{tour ? 'Stop tour' : 'Home tour'}</button>}
      <div ref={strip} className="strip" role="group" aria-label="Rooms">
        {ROOMS.map(r => <button key={r.id} aria-pressed={mode === 'room' && room === r.id} onClick={() => set({ room: r.id, mode: 'room', tour: false })}>{r.label}</button>)}
      </div>
      <button className="phone" onClick={onDecorate}>Decorate</button>
    </div>
  )
}
