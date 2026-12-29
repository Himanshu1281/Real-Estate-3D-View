import { useEffect, useRef, useState } from 'react'
import type { Site } from '../engine/city'
import { FIXTURES } from './fixtureCredits'

export function Sources({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [site, setSite] = useState<Site | null>(null)
  useEffect(() => { ref.current?.showModal(); fetch('/data/site.json').then(r => r.json()).then(setSite, () => {}) }, [])
  const n = (v: number) => v.toLocaleString('en-IN')
  return (
    <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) ref.current?.close() }}>
      <button className="close" aria-label="Close" onClick={() => ref.current?.close()}>×</button>
      <h2>What is real here</h2>
      <p>The tower and its flats are a demonstration, not a project for sale. They stand on a real construction plot in Worli. Everything around them comes from open data.</p>
      <h3>From open data</h3>
      <ul>
        <li><b>Buildings, roads, parks and coastline:</b> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, ODbL{site && <>, {n(site.stats.total)} buildings, copied {site.osm.slice(0, 10)}</>}.</li>
        <li><b>Building heights:</b> {site ? <>{n(site.stats.tagged + site.stats.levels)} from OpenStreetMap, {n(site.stats.measured)} measured from satellite in <a href="https://sites.research.google/gr/open-buildings/temporal/" target="_blank" rel="noreferrer">Google Open Buildings 2.5D</a> (2023, CC BY 4.0), {n(site.stats.estimated)} estimated.</> : 'loading'}</li>
        <li><b>Ground imagery:</b> <a href="https://s2maps.eu" target="_blank" rel="noreferrer">Sentinel-2 cloudless</a> by EOX, contains modified Copernicus Sentinel data 2016 and 2017, CC BY 4.0.</li>
        <li><b>Aerial photo on the ground and roofs:</b> Esri World Imagery (Esri, Maxar, Earthstar Geographics and others). Not live.</li>
        <li><b>Hills and ground level:</b> <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Terrain Tiles</a> on AWS.</li>
        <li><b>Live weather, air and sea:</b> <a href="https://open-meteo.com" target="_blank" rel="noreferrer">Open-Meteo</a>, CC BY 4.0, refreshed every 10 minutes. These are model values for the area, not a sensor on the roof.</li>
        <li><b>Fridge, oven, sink, toaster, basins, toilets, shower, towels and paper holder:</b> 3D models shared through <a href="https://objaverse.allenai.org/" target="_blank" rel="noreferrer">Objaverse</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, resized, made smaller for the web and some recoloured: {FIXTURES.map((f, i) => <span key={f.url}>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noreferrer">{f.title}</a> by {f.author}</span>)}.</li>
        <li><b>Sofa, beds, bedside tables, dining table, desk, bench, lamps, rugs, cushions, pans, soap pumps, baskets and bathroom light:</b> 3D models of real products from <a href="https://amazon-berkeley-objects.s3.amazonaws.com/index.html" target="_blank" rel="noreferrer">Amazon Berkeley Objects</a>, © Amazon.com, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, made smaller for the web. Dataset by M. Guillaumin, T. Dideriksen, K. Deng, H. Arora, J. Collins and J. Malik. Amazon does not endorse this site.</li>
        <li><b>Chairs, plants, clock, crockery and textures:</b> <a href="https://polyhaven.com" target="_blank" rel="noreferrer">Poly Haven</a>, CC0.</li>
      </ul>
      <h3>Drawn to look right, not surveyed</h3>
      <p>The flat's walls, kitchen cabinets, worktop, hob, chimney hood, wall tiles, shower glass, mirrors, wardrobes, curtains and TV are drawn. Building colours and windows, moving cars, lit windows, rooftop tanks and distant night lights are illustrative. Sea Link pylons are placed from satellite imagery. Nothing here is a camera feed.</p>
    </dialog>
  )
}
