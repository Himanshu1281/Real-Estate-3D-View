import { useState } from 'react'
import { describe } from '../live'
import { useStore } from '../store'

const DIR = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const compass = (b: number) => DIR[Math.round(b / 45) % 8]
const far = (m: number) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`
const SHOWN: Record<string, string> = { clear: 'a clear day', cloudy: 'cloud cover', monsoon: 'monsoon rain', storm: 'a thunderstorm', mist: 'winter mist', smog: 'heavy smog' }

export function Conditions() {
  const { live, liveFailed, weather, seen, mode, heading, floor } = useStore()
  const [open, setOpen] = useState(() => innerWidth > 900)
  return (
    <aside className="side panel" data-open={open}>
      <button className="sidehead" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b>{live ? `${Math.round(live.temp)}°` : '–'}</b>
        <span>{live ? describe(live.code) : liveFailed ? 'Live weather is unavailable' : 'Reading live weather'}<br /><small>Worli, {live ? `${live.at.slice(11)} IST` : 'Mumbai'}</small></span>
      </button>
      {open && <>
        {live && <dl>
          <div><dt>Feels like</dt><dd>{Math.round(live.feels)}°</dd></div><div><dt>Humidity</dt><dd>{live.humidity}%</dd></div>
          <div><dt>Wind</dt><dd>{Math.round(live.wind)} km/h</dd></div><div><dt>Visibility</dt><dd>{far(live.visibility)}</dd></div>
          {live.pm25 !== null && <div><dt>PM2.5</dt><dd>{Math.round(live.pm25)} µg/m³</dd></div>}{live.wave !== null && <div><dt>Waves</dt><dd>{live.wave.toFixed(1)} m</dd></div>}
        </dl>}
        {weather === 'live' && !live && liveFailed && <p className="note">Showing a typical clear day until it is back.</p>}
        {weather !== 'live' && <p className="note">The view is showing {SHOWN[weather]}, not the live weather.</p>}
        <h2>{mode === 'roof' ? 'In sight from the sky deck' : mode === 'tower' || mode === 'plan' ? `In sight from floor ${floor}` : 'In sight from here'}</h2>
        {seen.length ? <ul>{seen.map(p => <li key={p.name}><span>{p.name}</span><small>{far(p.distance)} {compass(p.bearing)}</small></li>)}</ul> : <p className="note">{mode === 'room' ? 'No landmarks are in sight from this spot. Try another room or the balcony.' : 'No landmarks are in sight. Try clearer weather or a higher floor.'}</p>}
        {(mode === 'room' || mode === 'roof') && <p className="note">You are facing {compass(heading)}.</p>}
      </>}
    </aside>
  )
}
