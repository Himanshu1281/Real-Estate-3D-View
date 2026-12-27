import { useEffect, useMemo, useRef, useState } from 'react'
import { getPosition, getTimes } from 'suncalc'
import { describe } from '../live'
import { useWorld } from './store'
import { FLOOR, type Sky } from './types'
import { airOf, moment, type World } from './World'

const SKIES: [Sky, string][] = [['live', 'Live now'], ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['monsoon', 'Monsoon'], ['storm', 'Storm'], ['mist', 'Mist'], ['smog', 'Smog']]
const mins = (d: Date | null) => d ? (d.getTime() / 6e4 + 330) % 1440 : 0
const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(Math.floor(m % 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }

export function WeatherBar() {
  const { sky, minutes, weather: w, centre, set } = useWorld(), [open, setOpen] = useState(false), [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t) }, [])
  const now = mins(moment(minutes)), lat = Math.round(centre.lat), lon = Math.round(centre.lon)
  const { rise, down, track } = useMemo(() => {
    const noon = moment(720), start = noon.getTime() - 432e5, t = getTimes(noon, lat, lon)
    return { rise: mins(t.sunrise), down: mins(t.sunset), track: `linear-gradient(90deg,${Array.from({ length: 49 }, (_, i) => { const a = getPosition(new Date(start + i * 18e5), lat, lon).altitude; return `${a < -9 ? '#14213a' : a < -3 ? '#4b3f63' : a < 3 ? '#e07b3c' : a < 14 ? '#efc07a' : '#9cc7dc'} ${(i / 48 * 100).toFixed(1)}%` }).join(',')})` }
  }, [lat, lon])
  return (
    <section className="w-weather" data-open={open} aria-label="Weather and time">
      <button className="w-wx" aria-expanded={open} onClick={() => setOpen(!open)}><b>{w ? `${Math.round(w.temp)}°` : '--'}</b><span>{w ? describe(w.code) : 'Weather not loaded'}<small>{w ? `Feels ${Math.round(w.feels)}°, wind ${Math.round(w.wind)} km/h${w.pm25 !== null ? `, PM2.5 ${Math.round(w.pm25)}` : ''}` : 'Choose a sky below'}</small></span><em>{open ? 'Done' : 'Change'}</em></button>
      {open && <><div className="w-skies" role="group" aria-label="Sky">{SKIES.map(([k, t]) => <button key={k} aria-pressed={sky === k} onClick={() => set({ sky: k })}>{t}</button>)}</div>
        <div className="w-time"><output>{clock(now)}</output><input type="range" min={0} max={1439} value={Math.round(now)} style={{ background: track }} aria-label="Time of day" aria-valuetext={clock(now)} onChange={e => set({ minutes: +e.target.value })} />
          <button onClick={() => set({ minutes: rise + 14 })}>Sunrise</button><button onClick={() => set({ minutes: down - 14 })}>Sunset</button><button disabled={minutes === null} onClick={() => set({ minutes: null })}>Now</button></div>
        {(sky !== 'live' || minutes !== null) && <p className="w-soft">You are seeing {sky === 'live' ? 'live weather at another time' : 'a chosen sky, not the live one'}.</p>}</>}
    </section>
  )
}
/** Falling rain and lightning in front of the view. */
export function Rain() {
  const ref = useRef<HTMLCanvasElement>(null), { sky, weather, zoom, floor } = useWorld(), air = airOf(sky, weather), on = air.rain > 0 && (zoom > 12 || floor !== null)
  useEffect(() => {
    const c = ref.current
    if (!c || !on) return
    const x = c.getContext('2d')!, calm = matchMedia('(prefers-reduced-motion:reduce)').matches, drops = Array.from({ length: Math.round(120 + air.rain * 420) }, () => ({ x: Math.random(), y: Math.random(), d: .35 + Math.random() * .65 }))
    let id = 0, last = performance.now(), flash = 0, next = last + 2500
    const draw = (t: number) => {
      const dt = Math.min(.05, (t - last) / 1000), W = c.width = c.clientWidth, H = c.height = c.clientHeight, lean = .12 + air.storm * .16; last = t
      x.lineWidth = 1.1
      for (const p of drops) { p.y += dt * (1.5 + p.d * 1.6); p.x -= dt * lean * (1.5 + p.d); if (p.y > 1) { p.y = -.1; p.x = Math.random() * 1.2 } const l = 16 + p.d * 26; x.strokeStyle = `rgba(214,226,232,${.12 + p.d * .24})`; x.beginPath(); x.moveTo(p.x * W, p.y * H); x.lineTo(p.x * W - l * lean, p.y * H + l); x.stroke() }
      if (air.storm && !calm && t > next) { flash = 1; next = t + 5000 + Math.random() * 8000 }
      if (flash > .02) { x.fillStyle = `rgba(225,232,255,${flash * .35})`; x.fillRect(0, 0, W, H); flash *= .86 }
      if (!calm) id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(id); x.clearRect(0, 0, c.width, c.height) }
  }, [on, air.rain, air.storm])
  return <canvas ref={ref} className="w-rain" hidden={!on} />
}
const FACES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
/** A strip of compass that slides as you turn. */
function Compass({ heading }: { heading: number }) {
  const marks = Array.from({ length: 24 }, (_, i) => i * 15).map(a => ({ a, d: (a - heading + 540) % 360 - 180 })).filter(m => Math.abs(m.d) < 62)
  return <div className="w-compass" aria-hidden="true">{marks.map(({ a, d }) => <span key={a} style={{ left: `${50 + d * .8}%`, opacity: 1 - Math.abs(d) / 70 }} data-main={a % 45 === 0}>{a % 45 === 0 ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][a / 45] : ''}</span>)}</div>
}
/** Everything needed while standing on a floor: where you are, which floor, which way you face. */
export function FloorBar({ world }: { world: World }) {
  const { floor, heading, place, home, set } = useWorld()
  if (floor === null) return null
  const b = place?.building ?? (home ? world.buildings.at(home.lon, home.lat) : null), top = Math.max(3, b ? Math.floor(b.height / FLOOR) : 0, home?.floors ?? 0)
  return (<>
    <Compass heading={heading} />
    <section className="w-where"><h2>{home?.title ?? place?.name}</h2><p>{home?.address ?? place?.detail}</p></section>
    <section className="w-lift" aria-label="Floor">
      <strong>{floor || 'G'}</strong><span>{floor ? 'Floor' : 'Ground'}<small>{Math.round(floor * FLOOR)} m up, facing {FACES[Math.round(heading / 45) % 8]}</small></span>
      <div><button onClick={() => set({ floor: Math.max(0, floor - 1) })} disabled={floor <= 0} aria-label="One floor down">−</button>
        <input type="range" min={0} max={top} value={floor} aria-label="Choose a floor" onChange={e => set({ floor: +e.target.value })} />
        <button onClick={() => set({ floor: Math.min(top, floor + 1) })} disabled={floor >= top} aria-label="One floor up">+</button></div>
      <button className="w-go" onClick={() => world.leave()}>Back to the map</button>
    </section>
  </>)
}
