import { useState } from 'react'
import { tileX, tileY } from './BuildingLayer'
import { DealSwitch, SAMPLE, Search, Wants } from './Panels'
import { aerial } from './sources'
import { useWorld } from './store'
import type { Place } from './types'
import type { World } from './World'

const VIEWS: [string, string, number, number, number?][] = [
  ['Worli', 'Mumbai', 19.0121, 72.8202], ['Golf Course Road', 'Gurugram', 28.4445, 77.0985], ['Gachibowli', 'Hyderabad', 17.4412, 78.3622],
  ['Marine Drive', 'Mumbai', 18.9393, 72.8243, 245], ['New Town', 'Kolkata', 22.5806, 88.4605], ['Hebbal', 'Bengaluru', 13.0418, 77.5958],
]
/** A real aerial photo of the spot, straight from the map's own imagery. */
const picture = (lat: number, lon: number) => aerial(17, Math.floor(tileX(lon) * 4), Math.floor(tileY(lat) * 4))

/** The opening screen: a property search in front of a real neighbourhood. */
export function Hero({ world }: { world: World }) {
  const set = useWorld(s => s.set), [place, setPlace] = useState<Place | null>(null), [ask, setAsk] = useState(false)
  const go = (p: Place | null) => { if (!p) return setAsk(true); if (p.area) world.area(p); else { world.fly(p.lat, p.lon); world.choose(p) } }
  return (
    <section className="w-hero">
      <h1>Rent or buy a home you have already seen.</h1>
      <p>Look around the rooms and out from the exact floor, anywhere in India, before you visit.</p>
      <div className="w-find">
        <DealSwitch />
        <Search world={world} onPick={p => { setPlace(p); setAsk(false) }} />
        <div><Wants /><button className="w-go" onClick={() => go(place)}>Show homes</button></div>
        {ask && <p role="alert">Choose an area, society or city from the list first.</p>}
      </div>
      <h2>See the view from a real floor</h2>
      <ul className="w-views">{VIEWS.map(([name, city, lat, lon, facing]) => <li key={name}><button onClick={() => void world.show(name, lat, lon, facing)}><img src={picture(lat, lon)} alt="" /><span><b>{name}</b>{city}</span></button></li>)}</ul>
      <p className="w-more">Own a home? <button onClick={() => set({ panel: 'post' })}>List it free</button>, or <button onClick={() => set({ tour: SAMPLE })}>see an example room tour</button>.</p>
    </section>
  )
}
