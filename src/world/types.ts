export type Deal = 'rent' | 'sale'
export interface Media { id: string; room: string; kind: 'photo' | 'pano' | 'scan'; mime: string }
export interface Home {
  id: string; deal: Deal; type: 'flat' | 'house'; bhk: number; area: number; floor: number; floors: number; price: number
  furnishing: 'none' | 'semi' | 'full'; title: string; about: string; address: string; lat: number; lon: number; owner: string; created: number; media: Media[]
}
export interface Near { kind: 'home' | 'station' | 'school' | 'hospital' | 'bank' | 'pharmacy' | 'bus_station' | 'shop' | 'park'; name: string; lat: number; lon: number; floors: number | null }
/** Where a building height came from. */
export type HeightSource = 'guess' | 'tagged' | 'satellite'
export interface Building { key: string; name: string; height: number; source: HeightSource; ground: number; lat: number; lon: number; ring: [number, number][] }
export interface Place { name: string; detail: string; lat: number; lon: number; building: Building | null; area?: boolean }
export interface StreetPhoto { id: string; from: 'Panoramax' | 'Wikimedia Commons'; url: string; thumb: string; full360: boolean; lat: number; lon: number; date: string; by: string; licence: string; page: string; prev?: string; next?: string }
export type Sky = 'live' | 'clear' | 'cloudy' | 'monsoon' | 'storm' | 'mist' | 'smog'
export type Base = 'photo' | 'map'
export interface Weather { temp: number; feels: number; humidity: number; rain: number; code: number; cloud: number; visibility: number; wind: number; pm25: number | null }
/** One stop in a room tour: an owner's file, or a sample. */
export interface Stop { label: string; url: string; kind: 'pano' | 'photo' | 'scan'; credit?: string }

export const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180))
export const distance = (m: number) => m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`
export const rupees = (n: number) => n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(2)} L` : `₹${n.toLocaleString('en-IN')}`
export const homeName = (h: Pick<Home, 'bhk' | 'type'>) => `${h.bhk ? `${h.bhk} BHK` : 'Studio'} ${h.type}`
export const FLOOR = 3.1
