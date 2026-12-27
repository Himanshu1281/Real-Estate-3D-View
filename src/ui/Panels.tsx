import { useMemo, type ReactNode } from 'react'
import { getPosition, getTimes } from 'suncalc'
import { CURTAINS, FLOORS, SOFAS, WALLS, type FloorId, type Own, type Style, type WeatherKey } from '../config'
import { describe } from '../live'
import { shownDate, useStore } from '../store'

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <aside className="sheet" aria-label={title}><header><h2>{title}</h2><button aria-label="Close" onClick={onClose}>×</button></header>{children}</aside>
}
const STYLES: [Style, string][] = [['warm', 'Warm'], ['mono', 'Mono'], ['dark', 'Dark'], ['empty', 'Empty']]
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`

/** Lets a visitor make the flat their own. Choices are kept on their device. */
export function Decorate({ onClose }: { onClose: () => void }) {
  const { style, own, lamps, set } = useStore(), put = (p: Partial<Own>) => set({ own: { ...useStore.getState().own, ...p } })
  const row = (title: string, key: 'wall' | 'sofa' | 'curtain', list: [string, number][]) => (
    <fieldset disabled={style === 'empty' && key !== 'wall'}><legend>{title}<span>{list.find(([, c]) => c === own[key])?.[0] ?? 'From the style'}</span></legend>
      <div className="dots">{list.map(([n, c]) => <button key={n} aria-label={`${title}: ${n}`} aria-pressed={own[key] === c} style={{ background: hex(c) }} onClick={() => put({ [key]: own[key] === c ? undefined : c })} />)}</div></fieldset>
  )
  return (
    <Sheet title="Decorate your flat" onClose={onClose}>
      <fieldset><legend>Style</legend><div className="seg">{STYLES.map(([k, t]) => <button key={k} aria-pressed={style === k} onClick={() => set({ style: k, own: {} })}>{t}</button>)}</div></fieldset>
      {row('Walls', 'wall', WALLS)}
      <fieldset><legend>Floor<span>{own.floor ? FLOORS[own.floor].label : 'From the style'}</span></legend>
        <div className="tex">{(Object.keys(FLOORS) as FloorId[]).map(k => <button key={k} aria-label={`Floor: ${FLOORS[k].label}`} aria-pressed={own.floor === k} style={{ backgroundImage: `url(/tex/${FLOORS[k].look.t}_c.jpg)` }} onClick={() => put({ floor: own.floor === k ? undefined : k })} />)}</div></fieldset>
      {row('Sofa', 'sofa', SOFAS)}
      {row('Curtains', 'curtain', CURTAINS)}
      <fieldset><legend>Lights</legend><div className="seg">{([[null, 'Auto'], [true, 'On'], [false, 'Off']] as const).map(([v, t]) => <button key={t} aria-pressed={lamps === v} onClick={() => set({ lamps: v })}>{t}</button>)}</div></fieldset>
      {Object.values(own).some(v => v !== undefined) && <button className="line" onClick={() => set({ own: {} })}>Undo my changes</button>}
    </Sheet>
  )
}

const WEATHER: [WeatherKey, string][] = [['live', 'Live now'], ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['monsoon', 'Monsoon'], ['storm', 'Storm'], ['mist', 'Mist'], ['smog', 'Smog']]
const LAT = 19.0176, LON = 72.8168
const mins = (d: Date | null) => d ? (d.getTime() / 60000 + 330) % 1440 : 0
const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(Math.floor(m % 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }
export function Weather({ onClose }: { onClose: () => void }) {
  const { weather, minutes, month, live, liveFailed, sound, set } = useStore(), date = shownDate({ minutes, month }), now = mins(date), day = Math.floor((date.getTime() / 60000 + 330) / 1440)
  // the slider's track is the real sky for that date, sampled every half hour
  const { rise, down, track } = useMemo(() => {
    const start = (day * 1440 - 330) * 60000, t = getTimes(new Date(start + 12 * 3600000), LAT, LON)
    const stops = Array.from({ length: 49 }, (_, i) => { const a = getPosition(new Date(start + i * 1800000), LAT, LON).altitude; return `${a < -9 ? '#14213a' : a < -3 ? '#4b3f63' : a < 3 ? '#e07b3c' : a < 14 ? '#efc07a' : '#9cc7dc'} ${(i / 48 * 100).toFixed(1)}%` })
    return { rise: mins(t.sunrise), down: mins(t.sunset), track: `linear-gradient(90deg,${stops.join(',')})` }
  }, [day])
  return (
    <Sheet title="Weather and time" onClose={onClose}>
      <p className="soft">{live ? `Worli now: ${Math.round(live.temp)}°, ${describe(live.code).toLowerCase()}, wind ${Math.round(live.wind)} km/h${live.pm25 !== null ? `, PM2.5 ${Math.round(live.pm25)}` : ''}` : liveFailed ? 'Live weather is unavailable. Showing a clear day.' : 'Reading live weather'}</p>
      <fieldset><legend>Weather</legend><div className="chips">{WEATHER.map(([k, t]) => <button key={k} aria-pressed={weather === k} onClick={() => set({ weather: k })}>{t}</button>)}</div></fieldset>
      <fieldset><legend>Time<span>{clock(now)}</span></legend>
        <input className="track" type="range" min={0} max={1439} value={Math.round(now)} aria-label="Time of day in India" aria-valuetext={clock(now)} style={{ background: track }} onChange={e => set({ minutes: +e.target.value })} />
        <div className="chips"><button onClick={() => set({ minutes: rise + 12 })}>Sunrise</button><button onClick={() => set({ minutes: 660 })}>Morning</button><button onClick={() => set({ minutes: down - 14 })}>Sunset</button><button onClick={() => set({ minutes: 1260 })}>Night</button><button aria-pressed={minutes === null} onClick={() => set({ minutes: null })}>Now</button></div></fieldset>
      <fieldset><legend>Sound</legend><div className="seg"><button aria-pressed={sound} onClick={() => set({ sound: true })}>On</button><button aria-pressed={!sound} onClick={() => set({ sound: false })}>Off</button></div></fieldset>
    </Sheet>
  )
}

const DIR = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], compass = (b: number) => DIR[Math.round(b / 45) % 8]
export function Outlook({ onClose, onSources }: { onClose: () => void; onSources: () => void }) {
  const { seen, mode, heading, floor, labels, set } = useStore()
  return (
    <Sheet title={mode === 'tower' ? `Seen from floor ${floor}` : 'What you can see'} onClose={onClose}>
      {mode !== 'tower' && <p className="soft">You are facing {compass(heading)}.</p>}
      {seen.length ? <ul className="seen">{seen.map(p => <li key={p.name}><b>{p.name}</b><span>{(p.distance / 1000).toFixed(1)} km {compass(p.bearing)}</span></li>)}</ul> : <p className="soft">No landmarks are in sight from here. Try the balcony, a higher floor or clearer weather.</p>}
      <fieldset><legend>Name labels</legend><div className="seg"><button aria-pressed={labels} onClick={() => set({ labels: true })}>Show</button><button aria-pressed={!labels} onClick={() => set({ labels: false })}>Hide</button></div></fieldset>
      {mode !== 'roof' && <button className="line" onClick={() => { set({ mode: 'roof', tour: false }); onClose() }}>Go up to the sky deck</button>}
      <a className="line" href="/map">Find homes on the India map</a>
      <button className="line" onClick={onSources}>What is real here</button>
    </Sheet>
  )
}
