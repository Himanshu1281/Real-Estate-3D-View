import { useEffect, useMemo, useState } from 'react'
import { getPosition, getTimes } from 'suncalc'
import type { WeatherKey } from '../config'
import { shownDate, useStore } from '../store'

const WEATHER: [WeatherKey, string][] = [['live', 'Live now'], ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['monsoon', 'Monsoon'], ['storm', 'Storm'], ['mist', 'Mist'], ['smog', 'Smog']]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const LAT = 19.0176, LON = 72.8168
const mins = (d: Date | null) => d ? (d.getTime() / 60000 + 330) % 1440 : 0
const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(Math.floor(m % 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }

export function Dock() {
  const { weather, minutes, month, set } = useStore()
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 15000); return () => clearInterval(t) }, [])
  const date = shownDate({ minutes, month }), now = mins(date), dayKey = Math.floor((date.getTime() / 60000 + 330) / 1440)
  // the slider's track is the real sky for that date, sampled every half hour
  const { rise, down, track } = useMemo(() => {
    const start = (dayKey * 1440 - 330) * 60000, t = getTimes(new Date(start + 12 * 3600000), LAT, LON)
    const stops = Array.from({ length: 49 }, (_, i) => { const a = getPosition(new Date(start + i * 1800000), LAT, LON).altitude; return `${a < -9 ? '#14213a' : a < -3 ? '#4b3f63' : a < 3 ? '#e07b3c' : a < 14 ? '#efc07a' : '#9cc7dc'} ${(i / 48 * 100).toFixed(1)}%` })
    return { rise: mins(t.sunrise), down: mins(t.sunset), track: `linear-gradient(90deg,${stops.join(',')})` }
  }, [dayKey])
  return (
    <section className="dock panel" aria-label="Weather and time">
      <div className="chips" role="group" aria-label="Weather">
        {WEATHER.map(([k, t]) => <button key={k} className={k === 'live' ? 'live' : ''} aria-pressed={weather === k} onClick={() => set({ weather: k })}>{t}</button>)}
      </div>
      <div className="time">
        <output>{clock(now)}</output>
        <div className="track">
          <input type="range" min={0} max={1439} value={Math.round(now)} aria-label="Time of day in India" aria-valuetext={clock(now)} style={{ background: track }} onChange={e => set({ minutes: +e.target.value })} />
          <button style={{ left: `${rise / 14.4}%` }} onClick={() => set({ minutes: rise + 12 })}>Sunrise</button>
          <button style={{ left: `${down / 14.4}%` }} onClick={() => set({ minutes: down - 14 })}>Sunset</button>
        </div>
        <select aria-label="Month, for the sun's path" value={month ?? ''} onChange={e => set({ month: e.target.value === '' ? null : +e.target.value })}>
          <option value="">Today</option>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
        <button className="nowbtn" disabled={minutes === null && month === null} onClick={() => set({ minutes: null, month: null })}>Now</button>
      </div>
    </section>
  )
}
