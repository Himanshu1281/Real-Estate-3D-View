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
  { id: 'master', label: 'Main bedroom', x0: 11.5, x1: 17, z0: 5.5, z1: 11, eye: [12.55, 10.45], look: [15.5, 6.6] },
  { id: 'bed2', label: 'Bedroom 2', x0: 7, x1: 11.5, z0: 5.5, z1: 11, eye: [7.7, 6.2], look: [10, 11] },
  { id: 'bed3', label: 'Bedroom 3', x0: 12.6, x1: 17, z0: 0, z1: 5.5, eye: [13.2, 4.8], look: [16.4, 1.6] },
  { id: 'bath', label: 'Bathroom', x0: 7, x1: 9.7, z0: 0, z1: 4.2, eye: [8.9, 3.6], look: [8.2, 0.4] },
  { id: 'ensuite', label: 'Shower room', x0: 9.7, x1: 12.6, z0: 0, z1: 4.2, eye: [11.9, 3.6], look: [10.8, 0.4] },
  { id: 'balcony', label: 'Balcony', x0: 0, x1: 11.5, z0: 11, z1: 13.2, eye: [3.2, 12.1], look: [-13, 17.6] },
]
export const ROOM = Object.fromEntries(ROOMS.map(r => [r.id, r])) as Record<RoomId, Room>
export const floorY = (f: number) => TOWER.podium + (f - 1) * TOWER.floorHeight

/** Choices a visitor makes for their own flat. Anything left out follows the chosen style. */
export interface Own { wall?: number; floor?: FloorId; sofa?: number; curtain?: number }
export type FloorId = 'marble' | 'oak' | 'parquet' | 'tile' | 'terrazzo'
export const FLOORS: Record<FloorId, { label: string; look: { c: number; t: string; k: number; r: number; n: number } }> = {
  marble: { label: 'Marble', look: { c: 0xf4efe6, t: 'marble_01', k: .42, r: .14, n: .05 } }, oak: { label: 'Oak planks', look: { c: 0xf2dcc0, t: 'laminate_floor_02', k: .5, r: .42, n: .5 } }, parquet: { label: 'Herringbone', look: { c: 0xffffff, t: 'herringbone_parquet', k: .6, r: .4, n: .5 } },
  tile: { label: 'Grey tile', look: { c: 0xdcdcda, t: 'large_grey_tiles', k: .45, r: .3, n: .25 } }, terrazzo: { label: 'Terrazzo', look: { c: 0xffffff, t: 'terrazzo_tiles', k: .5, r: .2, n: .15 } },
}
export const WALLS: [string, number][] = [['White', 0xf5f2ec], ['Sand', 0xe2d3bb], ['Sage', 0xb7c1a8], ['Sky', 0xb4c6d1], ['Blush', 0xdcb9a8], ['Clay', 0xb9775a], ['Navy', 0x34465c]]
export const SOFAS: [string, number][] = [['Oat', 0xd9d2c6], ['Grey', 0x8d9092], ['Forest', 0x3d5a4a], ['Indigo', 0x36476b], ['Rust', 0xa45a35], ['Charcoal', 0x3a3a3c]]
export const CURTAINS: [string, number][] = [['Ivory', 0xefe8da], ['Mist', 0xbfc6c8], ['Olive', 0x7d8263], ['Mustard', 0xc39a45], ['Wine', 0x74383f]]
