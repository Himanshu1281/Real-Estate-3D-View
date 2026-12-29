import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import '@fontsource-variable/hanken-grotesk'
import './world.css'
import { Hero } from './Hero'
import { myHomes, oneHome } from './sources'
import { Browse, HomePanel, PlacePanel, PostPanel, Search } from './Panels'
import { useWorld } from './store'
import { homeName, rupees, type Base, type Home } from './types'
import { FloorBar, Rain, WeatherBar } from './Weather'
import { World } from './World'

const RoomTour = lazy(() => import('./Tour').then(m => ({ default: m.RoomTour }))), StreetView = lazy(() => import('./Tour').then(m => ({ default: m.StreetView })))
const BASES: [Base, string][] = [['photo', 'Aerial photo'], ['map', 'Street map']]

function Mine({ world }: { world: World }) {
  const set = useWorld(s => s.set), [list, setList] = useState<Home[] | null>(null)
  useEffect(() => { void Promise.allSettled(Object.keys(myHomes()).map(oneHome)).then(r => setList(r.flatMap(x => x.status === 'fulfilled' ? [x.value] : []))) }, [])
  return <><button className="w-back" onClick={() => set({ panel: 'browse' })}>Back to homes</button><h2>My listings</h2>{list === null ? <p className="w-soft">Loading</p> : list.length ? <ul className="w-near">{list.map(h => <li key={h.id}><button className="w-link" onClick={() => world.open(h)}>{homeName(h)}, {rupees(h.price)}</button></li>)}</ul> : <p className="w-soft">Homes you list from this browser appear here.</p>}</>
}
function About({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const A = (p: { h: string; children: string }) => <a href={p.h} target="_blank" rel="noreferrer">{p.children}</a>
  return (
    <dialog ref={ref} className="w-about-box" onClose={onClose} onClick={e => { if (e.target === ref.current) ref.current?.close() }}>
      <button className="w-x" onClick={() => ref.current?.close()} aria-label="Close">×</button>
      <h2>What is real here</h2>
      <h3>Photographs</h3><p>The ground and rooftops are aerial and satellite photos from Esri, usually one to three years old. Street photos were taken by people on <A h="https://panoramax.xyz">Panoramax</A> and <A h="https://commons.wikimedia.org">Wikimedia Commons</A>, each shown with its date, author and licence. Room photos come from the owner of that home.</p>
      <h3>Measured</h3><p>Building outlines are from <A h="https://overturemaps.org">Overture Maps</A>, which joins <A h="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</A>, Microsoft and Google data. Heights are from <A h="https://sites.research.google/gr/open-buildings/temporal/">Google Open Buildings 2.5D</A>, measured from satellite in 2023. They can be a few metres off, more for towers, and newer buildings may be missing. Hills are from Terrain Tiles.</p>
      <h3>Live</h3><p>Weather and air quality come from <A h="https://open-meteo.com">Open-Meteo</A>. They are model values for the area, not a sensor on the building.</p>
      <h3>Not real</h3><p>No open source photographs every wall in India, so the sides of buildings take their colour from the roof photo and their windows are drawn, day and night. Street lights follow the real roads but are drawn too, as are rain, mist and shadows. National borders are left off the map on purpose.</p>
      <p><a href="/worli">See the earlier modelled flat in Worli</a></p>
    </dialog>
  )
}
export default function WorldApp() {
  const box = useRef<HTMLDivElement>(null), [world, setWorld] = useState<World | null>(null), [about, setAbout] = useState(false), [sheet, setSheet] = useState(true)
  const s = useWorld()
  useEffect(() => {
    let w: World | null = null, dead = false
    World.start(box.current!).then(x => { if (dead) return x.stop(); w = x; setWorld(x); if (import.meta.env.DEV) Object.assign(window, { world: x, useWorld }) }, () => useWorld.getState().set({ error: 'The map did not load. Check your connection and reload the page.' }))
    return () => { dead = true; w?.stop(); setWorld(null) }
  }, [])
  useEffect(() => setSheet(true), [s.panel, s.place?.lat, s.home?.id])
  const out = s.floor !== null, far = s.zoom < 8, hero = s.intro && s.panel === 'browse'
  return (
    <main className="w-app" data-out={out}>
      <div ref={box} className="w-map" /><Rain />
      {world && <>
        {hero && <div className="w-dim" />}
        <header className="w-top">
          <button className="w-brand" onClick={() => world.start()} aria-label="Asli Ghar, home">Asli Ghar</button>
          {!out && !hero && <Search world={world} />}
          <nav>{!out && <><button onClick={() => s.set({ panel: 'mine' })}>My listings</button><button onClick={() => s.set({ panel: 'post' })} aria-label="List your home">List<span> your home</span></button></>}<button onClick={() => setAbout(true)} aria-label="What is real"><span>What is real</span><b className="w-help">?</b></button></nav>
        </header>
        {hero ? <Hero world={world} /> : !out && !s.trip && <aside className="w-panel" data-open={sheet} key={s.panel}><button className="w-grip" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>{sheet ? 'Show the map' : 'Show details'}</button><div className="w-body">
          {s.panel === 'place' ? <PlacePanel world={world} /> : s.panel === 'home' ? <HomePanel world={world} /> : s.panel === 'post' ? <PostPanel world={world} /> : s.panel === 'mine' ? <Mine world={world} /> : <Browse world={world} />}
        </div></aside>}
        {(out || !far) && !hero && <WeatherBar />}
        {!out && !hero && <div className="w-tools">
          <div className="w-layers" role="group" aria-label="Ground picture">{BASES.map(([k, t]) => <button key={k} aria-pressed={s.base === k} onClick={() => s.set({ base: k })}>{t}</button>)}
            {s.zoom > 8.5 && <label><input type="checkbox" checked={s.street} onChange={e => s.set({ street: e.target.checked })} />Street photos</label>}</div>
          <div className="w-zoom"><button onClick={() => world.zoom(-1)} aria-label="Zoom out">−</button><button onClick={() => world.zoom(1)} aria-label="Zoom in">+</button></div>
        </div>}
        {s.trip ? <p className="w-tip" role="status">Taking you to {s.trip}</p> : hero ? null : s.loading > 0 ? <p className="w-tip" role="status">Loading the buildings around you</p> : !out && s.zoom >= 14 && s.panel === 'browse' && <p className="w-tip">Click a building to stand on its floors{s.street && ', or an orange dot for a street photo'}</p>}
        <FloorBar world={world} />
      </>}
      {!s.ready && <p className="w-start" role="status">{s.error ?? 'Loading the map'}</p>}
      {about && <About onClose={() => setAbout(false)} />}
      <Suspense>{s.tour && <RoomTour />}{s.photos && <StreetView />}</Suspense>
    </main>
  )
}
