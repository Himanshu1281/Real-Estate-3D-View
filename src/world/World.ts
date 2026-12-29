import 'maplibre-gl/dist/maplibre-gl.css'
import { GeoJSONSource, Map, Marker, setWorkerUrl, type ExpressionSpecification, type LayerSpecification, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { getPosition } from 'suncalc'
import { BuildingLayer } from './BuildingLayer'
import { AERIAL, addressAt, homesIn, streetPhoto, weatherAt } from './sources'
import { useWorld } from './store'
import { FLOOR, homeName, rupees, type Building, type Home, type Place, type Sky, type Weather } from './types'

setWorkerUrl(workerUrl)
/** The opening picture: a real stretch of Worli, seen from the air. */
const OPENING = { center: [72.8176, 19.0118] as [number, number], zoom: 15.7, pitch: 66, bearing: 24 }
interface Air { cloud: number; rain: number; far: number; smog: number; storm: number }
const AIR: Record<Exclude<Sky, 'live'>, Air> = {
  clear: { cloud: .1, rain: 0, far: 26000, smog: 0, storm: 0 }, cloudy: { cloud: .85, rain: 0, far: 15000, smog: 0, storm: 0 },
  monsoon: { cloud: 1, rain: .75, far: 3600, smog: 0, storm: 0 }, storm: { cloud: 1, rain: 1, far: 2600, smog: 0, storm: 1 },
  mist: { cloud: .4, rain: 0, far: 900, smog: 0, storm: 0 }, smog: { cloud: .25, rain: 0, far: 2200, smog: 1, storm: 0 },
}
export function airOf(sky: Sky, w: Weather | null): Air {
  if (sky !== 'live') return AIR[sky]
  if (!w) return AIR.clear
  return { cloud: w.cloud / 100, rain: w.rain > 0 ? Math.min(1, .25 + w.rain / 6) : 0, far: Math.max(500, w.visibility), smog: Math.min(1, Math.max(0, ((w.pm25 ?? 0) - 35) / 130)), storm: w.code >= 95 ? 1 : 0 }
}
/** The moment being shown. India keeps one clock all year, so the offset is fixed. */
export function moment(minutes: number | null) {
  if (minutes === null) return new Date()
  const ist = new Date(Date.now() + 330 * 6e4)
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) + (minutes - 330) * 6e4)
}
type V3 = [number, number, number]
const mix = (a: V3, b: V3, t: number): V3 => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * Math.min(1, Math.max(0, t))) as V3
const css = (c: V3) => `rgb(${c.map(v => Math.round(Math.min(1, v) * 255)).join(',')})`
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const none = { type: 'FeatureCollection' as const, features: [] }

export class World {
  map: Map
  buildings = new BuildingLayer()
  private eye: { b: Building | null; lat: number; lon: number; yaw: number; pitch: number; x: number; y: number; up: number; from: { t: number; lon: number; lat: number; alt: number; yaw: number; pitch: number } | null } | null = null
  private before: { center: [number, number]; zoom: number; pitch: number; bearing: number } | null = null
  private markers = new globalThis.Map<string, Marker>()
  private pinMarker: Marker | null = null
  private symbols: [string, unknown, unknown][] = []
  private stops: (() => void)[] = []
  /** True on built-in and phone graphics, which get a lighter picture while looking around. */
  private modest = false
  private asked = 0; private weatherAt = ''; private frame = 0; private trip = 0

  static async start(box: HTMLElement): Promise<World> {
    const style = await fetch('https://tiles.openfreemap.org/styles/liberty').then(r => { if (!r.ok) throw new Error('map'); return r.json() }) as StyleSpecification
    return new World(box, style)
  }
  private constructor(box: HTMLElement, style: StyleSpecification) {
    // National borders are left out: open data draws them differently from the Survey of India.
    const streets = style.layers.filter(l => l.type !== 'fill-extrusion' && l.type !== 'raster' && !/shield|boundary_2|boundary_disputed|boundary-land-level-2|boundary-land-disputed/.test(l.id))
    const at = streets.findIndex(l => l.type === 'symbol'), extra: LayerSpecification[] = [
      { id: 'aerial', type: 'raster', source: 'aerial' },
    ]
    this.map = new Map({
      container: box, ...OPENING, minZoom: 4, maxBounds: [[58, 0], [108, 42]], maxZoom: 19.5, maxPitch: 80, attributionControl: { compact: true }, canvasContextAttributes: { antialias: true, contextType: 'webgl2' },
      pixelRatio: Math.min(devicePixelRatio, 1.5), renderWorldCopies: false, fadeDuration: 150,
      style: {
        ...style, transition: { duration: 0, delay: 0 },
        sources: {
          ...style.sources,
          aerial: { type: 'raster', tiles: [AERIAL], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
          ground: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13, encoding: 'terrarium', attribution: 'Terrain Tiles' },
          street: { type: 'vector', tiles: ['https://api.panoramax.xyz/api/map/{z}/{x}/{y}.mvt'], minzoom: 0, maxzoom: 15, attribution: 'Street photos: Panoramax contributors' },
          chosen: { type: 'geojson', data: none },
        },
        layers: [...streets.slice(0, at), ...extra, ...streets.slice(at)],
      },
    })
    // The street style references some POI categories absent from its sprite.
    this.map.setMissingStyleImageResolver(id => {
      if (!id || this.map.hasImage(id)) return
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 16
      const ctx = canvas.getContext('2d')!
      ctx.arc(8, 8, 5, 0, 2 * Math.PI)
      ctx.fillStyle = '#42666a'
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2
      ctx.stroke()
      this.map.addImage(id, ctx.getImageData(0, 0, 16, 16), { pixelRatio: 2 })
    })
    this.map.on('style.load', () => { this.setup(); useWorld.getState().set({ ready: true }); this.drift(); if (innerWidth <= 820) box.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show') })
    this.map.on('error', e => console.warn('[map]', e.error?.message))
  }
  private setup() {
    const m = this.map, s = useWorld.getState()
    const gl = m.getCanvas().getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info')
    this.modest = !!gl && !!info && /intel|mali|adreno|apple gpu|swiftshader/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
    m.setTerrain({ source: 'ground', exaggeration: 1 })
    this.buildings.onBusy = loading => { if (useWorld.getState().loading !== loading) useWorld.getState().set({ loading }); this.sinkChosen() }
    this.buildings.onShapes = () => this.sinkChosen()
    const first = m.getStyle().layers.find(l => l.type === 'symbol')!.id
    m.addLayer({ id: 'street-paths', type: 'line', source: 'street', 'source-layer': 'sequences', minzoom: 9, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffb020', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2, 14, 4, 18, 6], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, .85, 16, .35] } }, first)
    m.addLayer({ id: 'street-dots', type: 'circle', source: 'street', 'source-layer': 'pictures', minzoom: 14.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14.5, 2, 17, 4.5, 19, 9], 'circle-color': ['match', ['get', 'type'], 'equirectangular', '#ff6a1f', '#ffb21a'] as ExpressionSpecification, 'circle-stroke-color': '#fff', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 16, 0, 18, 1.5] } }, first)
    // After dark the real road network carries the street light.
      m.addLayer({ id: 'road-glow', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 11, filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'], true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], '#ffbf73', '#ff9d4d'], 'line-opacity': 0, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 12, 2, 19, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 170, ['secondary', 'tertiary'], 120, 70]], 'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 12, 1.5, 19, 60] } }, first)
    m.addLayer(this.buildings, first)
    m.addLayer({ id: 'chosen', type: 'line', source: 'chosen', paint: { 'line-color': '#ff5a1f', 'line-width': 4 } }, first)
    for (const l of m.getStyle().layers) if (l.type === 'symbol' && !/shield/.test(l.id)) this.symbols.push([l.id, m.getPaintProperty(l.id, 'text-color'), m.getPaintProperty(l.id, 'text-halo-color')])
    this.base(); this.light(); this.listen()
    this.stops.push(useWorld.subscribe((a, b) => {
      if (a.base !== b.base || a.street !== b.street) this.base()
      if (a.sky !== b.sky || a.minutes !== b.minutes || a.weather !== b.weather || a.base !== b.base) this.light()
      if (a.homes !== b.homes || a.deal !== b.deal || a.bhk !== b.bhk || a.maxPrice !== b.maxPrice) this.pins()
      if (a.floor !== b.floor && a.floor !== null && this.eye) this.look()
      if (a.pin !== b.pin || a.panel !== b.panel) this.postPin()
      if (a.place !== b.place) this.outline(a.place?.building ?? null)
    }))
    const clock = setInterval(() => this.light(), 60000); this.stops.push(() => clearInterval(clock))
    if (s.homes.length) this.pins()
    this.moved()
  }
  /** Which picture lies on the ground: aerial photo or street map. */
  private base() {
    const m = this.map, { base, street } = useWorld.getState(), photo = base !== 'map'
    for (const l of m.getStyle().layers) {
      if (l.id === 'aerial') m.setLayoutProperty(l.id, 'visibility', base === 'photo' ? 'visible' : 'none')
      else if (l.id === 'background') m.setPaintProperty(l.id, 'background-color', photo ? '#34453f' : '#f3f1ea')
      else if (l.id.startsWith('street-')) m.setLayoutProperty(l.id, 'visibility', street && !this.eye ? 'visible' : 'none')
      else if (l.type !== 'symbol' && l.id !== 'real-buildings' && l.id !== 'road-glow' && l.id !== 'chosen') m.setLayoutProperty(l.id, 'visibility', photo ? 'none' : 'visible')
    }
    m.setLayoutProperty('chosen', 'visibility', this.eye ? 'none' : 'visible')
    for (const [id, text, halo] of this.symbols) {
      m.setLayoutProperty(id, 'visibility', this.eye ? 'none' : 'visible')
      m.setPaintProperty(id, 'text-color', photo ? '#fff' : text as string); m.setPaintProperty(id, 'text-halo-color', photo ? 'rgba(12,28,30,.85)' : halo as string)
    }
  }
  /** While browsing, the map stays in morning light. The real hour applies when looking out from a floor. */
  private light() {
    const m = this.map, { sky, weather, minutes, centre, base, zoom } = useWorld.getState(), air = airOf(sky, weather), p = getPosition(moment(minutes ?? (this.eye ? null : 600)), centre.lat, centre.lon)
    // From far up the whole country is in view, so one town's night would be wrong for it.
    const near = clamp((zoom - 8) / 3, 0, 1)
    const day = 1 - (1 - clamp((p.altitude + 7) / 16, 0, 1)) * near, low = Math.max(0, 1 - Math.abs(p.altitude - 2) / 12) * (1 - air.cloud * .8) * near, dull = air.cloud * near
    let top = mix([.02, .035, .09], mix([.2, .45, .82], [.55, .6, .65], dull), day), edge = mix([.05, .07, .13], mix([.72, .85, .95], [.72, .75, .77], dull), day)
    edge = mix(edge, [1, .62, .34], low * .75); top = mix(top, [.42, .4, .58], low * .35)
    edge = mix(edge, mix([.08, .07, .06], [.74, .66, .5], day), air.smog * .8 * near)
    const thick = clamp(1 - air.far / 9000, 0, 1) * near; top = mix(top, edge, thick * .9)
    m.setSky({ 'sky-color': css(top), 'horizon-color': css(edge), 'fog-color': css(edge), 'sky-horizon-blend': .6, 'horizon-fog-blend': .35 + thick * .6, 'fog-ground-blend': clamp(.88 - thick * .85, 0, 1), 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 7, .6, 10, 0] })
    const night = (1 - day) * near, lit = (.33 + .67 * day) * (1 - dull * .22)
    const tint = mix(mix([.55, .68, 1], [1, 1, 1], day), [1.08, .84, .66], low * .8)
    for (const id of ['aerial']) { m.setPaintProperty(id, 'raster-brightness-max', base === 'map' ? 1 : lit); m.setPaintProperty(id, 'raster-saturation', -dull * .3 - (1 - day) * .45) }
    const b = this.buildings
    m.getContainer().style.background = css(edge)
    b.light = tint.map(v => v * lit * 1.16) as V3; b.fog = [...edge, air.far * .9] as typeof b.fog
    const a = p.azimuth * Math.PI / 180, up = clamp(Math.sin(p.altitude * Math.PI / 180), 0, 1), side = Math.sqrt(1 - up * up) * (1 - dull) * (p.altitude > 0 ? 1 : .2)
    b.night = night; b.shadow = .42 * day * (1 - dull * .85)
    m.setPaintProperty('road-glow', 'line-opacity', base === 'map' ? 0 : night * .5)
    b.sun = [Math.sin(a) * side, -Math.cos(a) * side, up]
    m.triggerRepaint()
  }
  private listen() {
    const m = this.map
    m.on('moveend', () => this.moved())
    m.on('click', e => {
      if (this.eye) return
      this.trip++; useWorld.getState().set({ trip: null, intro: false })
      const s = useWorld.getState()
      if (s.panel === 'post') return s.set({ pin: { lat: e.lngLat.lat, lon: e.lngLat.lng } })
      if (s.street) {
        const hit = m.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['street-dots'] })[0]
        if (hit) { void streetPhoto(String(hit.properties.id)).then(p => useWorld.getState().set({ photos: { list: [p], at: 0 } }), () => {}); return }
      }
      if (m.getZoom() < 14) return
      const b = this.pick(e.lngLat.lng, e.lngLat.lat)
      this.choose({ name: b?.name || (b ? 'Building' : 'This spot'), detail: '', lat: b?.lat ?? e.lngLat.lat, lon: b?.lon ?? e.lngLat.lng, building: b })
    })
    m.on('mousemove', e => { if (!this.eye && !m.isMoving()) m.getCanvas().style.cursor = useWorld.getState().panel === 'post' ? 'crosshair' : m.getZoom() > 14.5 && this.pick(e.lngLat.lng, e.lngLat.lat) ? 'pointer' : '' })
    const el = m.getCanvas(); let drag: [number, number, number] | null = null
    const down = (e: PointerEvent) => { if (this.eye) { drag = [e.clientX, e.clientY, e.pointerId]; el.setPointerCapture(e.pointerId) } }
    const move = (e: PointerEvent) => { if (!drag || drag[2] !== e.pointerId || !this.eye) return; this.turn((drag[0] - e.clientX) * .16, (e.clientY - drag[1]) * .12); drag = [e.clientX, e.clientY, e.pointerId] }
    const up = () => { drag = null }
    const key = (e: KeyboardEvent) => {
      if (!this.eye || e.target instanceof Element && e.target.closest('input,textarea,select,dialog')) return
      const k = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key]
      if (k) { e.preventDefault(); this.turn(k[0], k[1]) } else if (e.key === 'Escape' && !useWorld.getState().photos && !useWorld.getState().tour) this.leave()
    }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); addEventListener('keydown', key)
    this.stops.push(() => removeEventListener('keydown', key))
  }
  /** Where the camera is, worked out from the screen height, field of view and zoom. */
  private camera() {
    const m = this.map, c = m.getCenter(), cos = Math.cos(c.lat * Math.PI / 180), p = m.getPitch() * Math.PI / 180, b = m.getBearing() * Math.PI / 180
    const d = m.getContainer().clientHeight / 2 / Math.tan(m.getVerticalFieldOfView() * Math.PI / 360) / (512 * 2 ** m.getZoom()) * 40075016.68 * cos, back = d * Math.sin(p)
    return { alt: m.getCenterElevation() + d * Math.cos(p), cam: { lng: c.lng - Math.sin(b) * back / 111320 / cos, lat: c.lat - Math.cos(b) * back / 111320 } }
  }
  /** Follows the line of sight, so clicking a tower's wall picks the tower and not the street behind it. */
  private pick(lon: number, lat: number): Building | null {
    const g = this.map.queryTerrainElevation([lon, lat]) ?? 0, { cam, alt } = this.camera()
    if (this.map.getPitch() > 5) for (let h = 240; h > 3; h -= 3) {
      const t = h / Math.max(1, alt - g)
      if (t < .95) { const hit = this.buildings.at(lon + (cam.lng - lon) * t, lat + (cam.lat - lat) * t, g + h); if (hit) return hit }
    }
    return this.buildings.at(lon, lat)
  }
  private moved() {
    const m = this.map, s = useWorld.getState(), c = this.eye ? { lat: this.eye.lat, lng: this.eye.lon } : m.getCenter(), zoom = m.getZoom()
    if (!this.eye) s.set({ centre: { lat: c.lat, lon: c.lng }, zoom })
    if (this.eye) this.buildings.want(c.lng, c.lat, 2.2); else if (zoom > 13.6) this.buildings.want(c.lng, c.lat, zoom > 15 ? 1.1 : 1.6)
    if (zoom > 8) {
      const key = `${c.lat.toFixed(1)}/${c.lng.toFixed(1)}`
      if (key !== this.weatherAt) { this.weatherAt = key; weatherAt(c.lat, c.lng).then(weather => { if (this.weatherAt === key) s.set({ weather }) }, () => { if (this.weatherAt === key) { this.weatherAt = ''; s.set({ weather: null }) } }) }
    }
    this.light()
    if (!this.eye) this.reload()
  }
  reload() {
    const b = this.map.getBounds(), n = ++this.asked
    homesIn([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(v => +v.toFixed(5))).then(homes => { if (n === this.asked) useWorld.getState().set({ homes, homesError: false }) }, () => { if (n === this.asked) useWorld.getState().set({ homesError: true }) })
  }
  private pins() {
    const s = useWorld.getState(), show = shown(s.homes, s), keep = new Set(show.map(h => h.id))
    for (const [id, k] of this.markers) if (!keep.has(id)) { k.remove(); this.markers.delete(id) }
    for (const h of show) if (!this.markers.has(h.id)) {
      const el = document.createElement('button'); el.className = 'w-price'; el.textContent = rupees(h.price); el.title = `${homeName(h)}, ${h.address}`
      el.onclick = e => { e.stopPropagation(); this.open(h) }
      this.markers.set(h.id, new Marker({ element: el, anchor: 'bottom' }).setLngLat([h.lon, h.lat]).addTo(this.map))
    }
  }
  private postPin() {
    const { pin, panel, set } = useWorld.getState()
    if (panel !== 'post' || !pin) { this.pinMarker?.remove(); this.pinMarker = null; return }
    if (!this.pinMarker) {
      const k = this.pinMarker = new Marker({ color: '#c4481a', draggable: true }).setLngLat([pin.lon, pin.lat]).addTo(this.map)
      k.on('dragend', () => { const p = k.getLngLat(); set({ pin: { lat: p.lat, lon: p.lng } }) })
    }
    this.pinMarker.setLngLat([pin.lon, pin.lat])
  }
  private outline(b: Building | null) {
    (this.map.getSource('chosen') as GeoJSONSource).setData(b ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...b.ring, b.ring[0]] } } : none)
  }
  /** After a search the shapes arrive late, so attach the building once it is there. */
  private sinkChosen() {
    const s = useWorld.getState(), p = s.place
    if (!p || this.eye) return
    const b = this.buildings.at(p.lon, p.lat)
    if (b && (b.key !== p.building?.key || b.height !== p.building.height)) s.set({ place: { ...p, building: b } })
  }
  choose(place: Place) {
    const s = useWorld.getState(), b = place.building ?? this.buildings.at(place.lon, place.lat)
    s.set({ place: { ...place, building: b }, panel: 'place', home: null, intro: false })
    if (!place.detail) addressAt(place.lat, place.lon).then(detail => { const now = useWorld.getState().place; if (now?.lat === place.lat) s.set({ place: { ...now, detail } }) }, () => {})
  }
  /** Shows the homes in a neighbourhood or town. */
  area(p: Place) { this.trip++; this.leave(); useWorld.getState().set({ intro: false, panel: 'browse', place: null, home: null, trip: null, area: p.name, homes: [], centre: { lat: p.lat, lon: p.lon }, zoom: 15.4 }); this.fly(p.lat, p.lon, 15.4, 50) }
  fly(lat: number, lon: number, zoom = 16.2, pitch = 58) { this.map.flyTo({ center: [lon, lat], zoom, pitch, bearing: this.map.getBearing(), duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 3200, essential: true }) }
  open(h: Home) { useWorld.getState().set({ home: h, panel: 'home', place: null, intro: false }); this.leave(); this.fly(h.lat, h.lon, 16.8) }
  /** Back to the opening screen. */
  start() { this.trip++; this.leave(); useWorld.getState().set({ intro: true, panel: 'browse', place: null, home: null, trip: null, area: null }); this.map.jumpTo(OPENING); this.drift() }
  private drift() { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) this.map.easeTo({ bearing: OPENING.bearing + 16, duration: 60000, easing: t => t }) }
  zoom(by: number) { this.map.easeTo({ zoom: this.map.getZoom() + by, duration: 300 }) }

  /** Stands at the edge of a building on the given floor and looks out. */
  stand(at: { lat: number; lon: number }, b: Building | null, floor: number, facing?: number) {
    const m = this.map, c = m.getCenter()
    if (!this.eye) this.before = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() }
    m.stop()
    const { cam, alt } = this.camera(), calm = matchMedia('(prefers-reduced-motion:reduce)').matches
    this.eye = { b, lat: b?.lat ?? at.lat, lon: b?.lon ?? at.lon, yaw: facing ?? this.openSide(at, b, floor), pitch: 84, x: 0, y: 0, up: floor, from: calm ? null : { t: performance.now(), lon: cam.lng, lat: cam.lat, alt, yaw: m.getBearing(), pitch: m.getPitch() } }
    for (const h of [m.dragPan, m.dragRotate, m.scrollZoom, m.touchZoomRotate, m.doubleClickZoom, m.boxZoom, m.keyboard, m.touchPitch]) h.disable()
    if (this.modest) m.setPixelRatio(Math.min(devicePixelRatio, 1))
    m.setMaxPitch(110); m.setCenterClampedToGround(false); m.getCanvas().style.cursor = 'grab'
    useWorld.getState().set({ floor, base: 'photo' })
    this.base(); this.markersShown(false); this.look(true); this.moved()
  }
  /** Flies to a neighbourhood and steps onto its tallest building, about two thirds of the way up. */
  async show(name: string, lat: number, lon: number, facing?: number) {
    const s = useWorld.getState(), ticket = ++this.trip
    this.leave(); s.set({ intro: false, panel: 'browse', place: null, home: null, trip: name })
    this.fly(lat, lon, 16, 55)
    let best: Building | null = null
    for (let i = 0; i < 45 && ticket === this.trip; i++) {
      await new Promise(r => setTimeout(r, 700))
      best = null
      const r = facing === undefined ? 12 : 5
      for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) { const b = this.buildings.at(lon + x * .00022, lat + y * .00022); if (b && b.source !== 'guess' && (!best || b.height > best.height)) best = b }
      if (i > 5 && best && best.height > (facing === undefined ? 25 : 12)) break
    }
    if (ticket !== this.trip) return
    s.set({ trip: null })
    if (best) { this.choose({ name: best.name || name, detail: '', lat: best.lat, lon: best.lon, building: best }); this.stand(best, best, Math.max(2, Math.floor(best.height / FLOOR * .68)), facing) }
  }
  /** The direction with the most open air, so the first look is a view and not a wall. */
  private openSide(at: { lat: number; lon: number }, b: Building | null, floor: number) {
    const lat = b?.lat ?? at.lat, lon = b?.lon ?? at.lon, eye = (b?.ground ?? this.map.queryTerrainElevation([lon, lat]) ?? 0) + floor * FLOOR + 1.6, now = this.map.getBearing()
    const d = Array.from({ length: 24 }, (_, i) => this.buildings.clear(lon, lat, eye, i * 15, b?.key))
    let best = now, score = -1
    d.forEach((v, i) => { const s = v + (d[(i + 1) % 24] + d[(i + 23) % 24]) * .6 - Math.abs((i * 15 - now + 540) % 360 - 180) * .6; if (s > score) { score = s; best = i * 15 } })
    return best
  }
  private turn(dx: number, dy: number) { const e = this.eye!; e.from = null; e.yaw = (e.yaw + dx + 360) % 360; e.pitch = clamp(e.pitch + dy, 35, 104); this.look() }
  private look(jump = false) {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(() => {
      const e = this.eye
      if (!e) return
      const s = useWorld.getState(), a = e.yaw * Math.PI / 180, kx = 111320 * Math.cos(e.lat * Math.PI / 180)
      // Walk from the middle of the building to its outside wall in the direction faced.
      let out = 0
      if (e.b) { const r = e.b.ring.map(([lon, lat]) => [(lon - e.lon) * kx, (lat - e.lat) * 111320]), dx = Math.sin(a), dy = Math.cos(a)
        r.forEach((p, i) => { const q = r[(i + 1) % r.length], ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) return; const t = (p[0] * ey - p[1] * ex) / den, u = (p[0] * dy - p[1] * dx) / den; if (t > 0 && u >= 0 && u <= 1) out = Math.max(out, t) }) }
      const x = Math.sin(a) * (out + 1.4), y = Math.cos(a) * (out + 1.4), k = jump ? 1 : .35
      e.x += (x - e.x) * k; e.y += (y - e.y) * k
      const ground = this.map.queryTerrainElevation([e.lon, e.lat]) ?? e.b?.ground ?? 0, height = (e.up += ((s.floor ?? 0) - e.up) * (jump ? 1 : .16)) * FLOOR + 1.6
      let lon = e.lon + e.x / kx, lat = e.lat + e.y / 111320, alt = Math.max(ground, e.b?.ground ?? 0) + height, { yaw, pitch } = e
      if (e.from) {
        // Glide from the map to the balcony, dropping late so the roofs are cleared first.
        const o = e.from, t = clamp((performance.now() - o.t) / 2600, 0, 1), k = t * t * (3 - 2 * t), drop = k * k
        lon = o.lon + (lon - o.lon) * k; lat = o.lat + (lat - o.lat) * k; alt = o.alt + (alt - o.alt) * (alt < o.alt ? drop : k); yaw = o.yaw + ((yaw - o.yaw + 540) % 360 - 180) * k; pitch = o.pitch + (pitch - o.pitch) * k
        if (t === 1) e.from = null
      }
      this.map.jumpTo(this.map.calculateCameraOptionsFromCameraLngLatAltRotation([lon, lat], alt, yaw, pitch))
      if (Math.round(e.yaw) !== s.heading) s.set({ heading: Math.round(e.yaw) })
      if (e.from || Math.hypot(x - e.x, y - e.y) > .1 || Math.abs((s.floor ?? 0) - e.up) > .02) this.look()
    })
  }
  leave() {
    if (!this.eye) return
    const m = this.map
    this.eye = null; cancelAnimationFrame(this.frame)
    m.setCenterClampedToGround(true)
    if (this.before) m.jumpTo(this.before)
    m.setPixelRatio(Math.min(devicePixelRatio, 1.5)); m.setMaxPitch(80); m.getCanvas().style.cursor = ''
    for (const h of [m.dragPan, m.dragRotate, m.scrollZoom, m.touchZoomRotate, m.doubleClickZoom, m.boxZoom, m.keyboard, m.touchPitch]) h.enable()
    useWorld.getState().set({ floor: null }); this.markersShown(true); this.base(); this.moved()
  }
  private markersShown(on: boolean) { for (const k of this.markers.values()) k.getElement().style.display = on ? '' : 'none' }
  stop() { this.stops.forEach(f => f()); cancelAnimationFrame(this.frame); this.map.remove() }
}
export const shown = (homes: Home[], s: { deal: string; bhk: number | null; maxPrice: number | null }) =>
  homes.filter(h => h.deal === s.deal && (s.bhk === null || (s.bhk === 4 ? h.bhk >= 4 : h.bhk === s.bhk)) && (s.maxPrice === null || h.price <= s.maxPrice))
