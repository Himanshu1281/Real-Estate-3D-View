import { useEffect } from 'react'
import { useStore, type Live } from './store'

const LAT = 19.0176, LON = 72.8168
const json = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status}`)
  return r.json()
}
async function load(): Promise<Live> {
  const at = `latitude=${LAT}&longitude=${LON}&timezone=Asia%2FKolkata`
  const [w, a, m] = await Promise.allSettled([
    json(`https://api.open-meteo.com/v1/forecast?${at}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m`),
    json(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=pm2_5,us_aqi`),
    json(`https://marine-api.open-meteo.com/v1/marine?latitude=19.0&longitude=72.75&timezone=Asia%2FKolkata&current=wave_height,sea_surface_temperature`),
  ])
  if (w.status === 'rejected') throw w.reason
  const c = w.value.current, q = a.status === 'fulfilled' ? a.value.current : null, s = m.status === 'fulfilled' ? m.value.current : null
  return {
    at: c.time, temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, rain: c.precipitation, code: c.weather_code,
    cloud: c.cloud_cover, visibility: c.visibility ?? 10000, wind: c.wind_speed_10m, windDir: c.wind_direction_10m,
    pm25: q?.pm2_5 ?? null, aqi: q?.us_aqi ?? null, wave: s?.wave_height ?? null, sea: s?.sea_surface_temperature ?? null,
  }
}
/** Keeps the store in step with real conditions at the site. The source updates every 15 minutes. */
export function useLiveConditions() {
  useEffect(() => {
    let dead = false
    const go = () => load().then(
      live => { if (!dead) useStore.getState().set({ live, liveFailed: false }) },
      () => { if (!dead) useStore.getState().set({ liveFailed: true }) },
    )
    go()
    const t = setInterval(go, 10 * 60000)
    return () => { dead = true; clearInterval(t) }
  }, [])
}
export function describe(code: number): string {
  if (code === 0) return 'Clear sky'
  if (code <= 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code <= 48) return 'Fog'
  if (code <= 57) return 'Drizzle'
  if (code <= 67) return 'Rain'
  if (code <= 77) return 'Snow'
  if (code <= 82) return 'Showers'
  return 'Thunderstorm'
}
