/** Facts about the demo tower. Heights are in metres. */
export const TOWER = {
  floors: 42,
  floorHeight: 3.4,
  /** Level of the first residential floor above ground: three podium decks. */
  podium: 13,
  /** Compass turn of the plan, so the living room looks out to sea and the Sea Link. */
  rotation: -1.75,
} as const

export type Mode = 'tower' | 'plan' | 'room' | 'roof'
export type Side = 'sea' | 'bay'
export type Style = 'empty' | 'warm' | 'mono' | 'dark'
export type WeatherKey = 'live' | 'clear' | 'cloudy' | 'monsoon' | 'storm' | 'mist' | 'smog'
export type RoomId = 'living' | 'dining' | 'kitchen' | 'master' | 'bed2' | 'bed3' | 'bath' | 'ensuite' | 'balcony'

export interface Room { id: RoomId; label: string; x0: number; x1: number; z0: number; z1: number; eye: [number, number]; look: [number, number] }
/** Plan of one flat. x runs along the front, z runs from the lift lobby (0) to the view (11+). */
export const ROOMS: Room[] = [
  { id: 'living', label: 'Living room', x0: 0, x1: 7, z0: 5.4, z1: 11, eye: [5.9, 5.0], look: [1.8, 11] },
  { id: 'dining', label: 'Dining', x0: 3.6, x1: 7, z0: 0, z1: 5.4, eye: [6.2, 0.9], look: [3.4, 7] },
  { id: 'kitchen', label: 'Kitchen', x0: 0, x1: 3.6, z0: 0, z1: 4.4, eye: [3.0, 3.8], look: [0.6, 0.8] },
  { id: 'master', label: 'Main bedroom', x0: 11.5, x1: 17, z0: 5.5, z1: 11, eye: [12.75, 6.3], look: [15.6, 10.8] },
  { id: 'bed2', label: 'Bedroom 2', x0: 7, x1: 11.5, z0: 5.5, z1: 11, eye: [7.7, 6.2], look: [10, 11] },
  { id: 'bed3', label: 'Bedroom 3', x0: 12.6, x1: 17, z0: 0, z1: 5.5, eye: [13.2, 4.8], look: [16.4, 1.6] },
  { id: 'bath', label: 'Bathroom', x0: 7, x1: 9.7, z0: 0, z1: 4.2, eye: [8.9, 3.6], look: [8.2, 0.4] },
  { id: 'ensuite', label: 'Shower room', x0: 9.7, x1: 12.6, z0: 0, z1: 4.2, eye: [11.9, 3.6], look: [10.8, 0.4] },
  { id: 'balcony', label: 'Balcony', x0: 0, x1: 11.5, z0: 11, z1: 13.2, eye: [3.2, 12.1], look: [-13, 17.6] },
]
export const ROOM = Object.fromEntries(ROOMS.map(r => [r.id, r])) as Record<RoomId, Room>
export const floorY = (f: number) => TOWER.podium + (f - 1) * TOWER.floorHeight
