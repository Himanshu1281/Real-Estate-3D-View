import { create } from 'zustand'
import type { Base, Deal, Home, Place, Sky, Stop, StreetPhoto, Weather } from './types'

export type Panel = 'browse' | 'place' | 'home' | 'post' | 'mine'
interface State {
  ready: boolean; error: string | null
  panel: Panel; deal: Deal; bhk: number | null; maxPrice: number | null
  homes: Home[]; homesError: boolean; home: Home | null; place: Place | null
  zoom: number; centre: { lat: number; lon: number }
  base: Base; street: boolean; streetInView: number
  /** Floor being looked out from, or null when looking down at the map. */
  floor: number | null; heading: number
  sky: Sky; minutes: number | null; weather: Weather | null
  photos: { list: StreetPhoto[]; at: number } | null
  tour: { title: string; stops: Stop[]; note?: string } | null
  pin: { lat: number; lon: number } | null; loading: number
  /** Name of the view being flown to. */
  trip: string | null
  /** True on the opening screen. */
  intro: boolean
  /** The neighbourhood searched for. */
  area: string | null
  set: (p: Partial<State>) => void
}
export const useWorld = create<State>()(set => ({
  ready: false, error: null, panel: 'browse', deal: 'rent', bhk: null, maxPrice: null,
  homes: [], homesError: false, home: null, place: null, zoom: 15, centre: { lat: 19.0121, lon: 72.8166 },
  base: 'photo', street: true, streetInView: 0, floor: null, heading: 0, sky: 'live', minutes: null, weather: null,
  photos: null, tour: null, pin: null, loading: 0, trip: null, intro: true, area: null, set: p => set(p),
}))
