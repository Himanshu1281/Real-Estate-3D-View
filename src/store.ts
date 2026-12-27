import { create } from 'zustand'
import type { Mode, Own, RoomId, Side, Style, WeatherKey } from './config'

export interface Live {
  at: string; temp: number; feels: number; humidity: number; rain: number; code: number
  cloud: number; visibility: number; wind: number; windDir: number
  pm25: number | null; aqi: number | null; wave: number | null; sea: number | null
}
export interface SeenPlace { name: string; distance: number; bearing: number; x: number; y: number; h: number }
export interface Hint { floor: number; x: number; y: number }

interface State {
  ready: boolean; progress: string; error: string | null
  mode: Mode; floor: number; side: Side; room: RoomId; style: Style; own: Own
  /** Lamps: null follows the daylight. */
  lamps: boolean | null
  /** True while the guided walk is running. */
  tour: boolean
  weather: WeatherKey; live: Live | null; liveFailed: boolean
  /** Minutes after midnight in India, or null to follow the clock. */
  minutes: number | null
  /** Month (0-11) used for the sun's path, or null for today. */
  month: number | null
  labels: boolean; sound: boolean; seen: SeenPlace[]; hint: Hint | null; eye: number; heading: number
  set: (p: Partial<State>) => void
}
const saved = (): Own => { try { return JSON.parse(localStorage.getItem('my-flat') ?? '{}') } catch { return {} } }
export const useStore = create<State>()(set => ({
  ready: false, progress: 'Loading the map', error: null,
  mode: 'tower', floor: 28, side: 'sea', room: 'living', style: 'warm', own: saved(), lamps: null, tour: false,
  weather: 'live', live: null, liveFailed: false, minutes: 990, month: null,
  labels: true, sound: false, seen: [], hint: null, eye: 0, heading: 0,
  set: p => set(p),
}))
useStore.subscribe((s, p) => { if (s.own !== p.own) try { localStorage.setItem('my-flat', JSON.stringify(s.own)) } catch { /* private window */ } })

/** The moment being shown, as a real instant. India has no daylight saving, so the offset is fixed. */
export function shownDate(s: { minutes: number | null; month: number | null }): Date {
  const now = new Date()
  const ist = new Date(now.getTime() + 330 * 60000)
  const month = s.month ?? ist.getUTCMonth()
  const day = s.month === null ? ist.getUTCDate() : 21
  const mins = s.minutes ?? ist.getUTCHours() * 60 + ist.getUTCMinutes() + ist.getUTCSeconds() / 60
  return new Date(Date.UTC(ist.getUTCFullYear(), month, day) + (mins - 330) * 60000)
}
