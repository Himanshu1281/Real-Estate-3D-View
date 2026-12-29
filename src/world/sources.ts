import { metres, type Home, type Near, type Place, type StreetPhoto, type Weather } from './types'

const json = async (url: string, signal?: AbortSignal) => {
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `${r.status}`)
  return r.json()
}
/** Swap this for another provider here. Esri asks for a free account and written terms before commercial use. */
export const AERIAL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
export const aerial = (z: number, x: number, y: number) => AERIAL.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)

/** Place search over OpenStreetMap, India only. */
export async function search(q: string, signal: AbortSignal): Promise<Place[]> {
  const j = await json(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=12&lang=en&bbox=68,6.4,97.5,37.2`, signal)
  const seen = new Set<string>()
  return j.features.flatMap((f: any) => {
    const p = f.properties, name = p.name ?? p.street
    const detail = [p.locality, p.district, p.city, p.state].filter((v, i, a) => v && v !== name && a.indexOf(v) === i).slice(0, 3).join(', ')
    if (!name || p.countrycode !== 'IN' || seen.has(name + detail)) return []
    seen.add(name + detail)
    return [{ name, detail, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], building: null, area: p.osm_key === 'place' || p.osm_key === 'boundary' || p.type !== 'house' }]
  }).slice(0, 7)
}
export async function addressAt(lat: number, lon: number, signal?: AbortSignal): Promise<string> {
  const p = (await json(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=en`, signal)).features[0]?.properties
  return p ? [p.street ?? p.name, p.locality, p.district, p.city, p.state].filter((v: string, i: number, a: string[]) => v && a.indexOf(v) === i).slice(0, 4).join(', ') : ''
}
export async function weatherAt(lat: number, lon: number): Promise<Weather> {
  const at = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`
  const [w, a] = await Promise.allSettled([
    json(`https://api.open-meteo.com/v1/forecast?${at}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,visibility,wind_speed_10m`),
    json(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=pm2_5`),
  ])
  if (w.status === 'rejected') throw w.reason
  const c = w.value.current
  return { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, rain: c.precipitation, code: c.weather_code, cloud: c.cloud_cover, visibility: c.visibility ?? 1e4, wind: c.wind_speed_10m, pm25: a.status === 'fulfilled' ? a.value.current.pm2_5 : null }
}
export const homesIn = (b: number[]): Promise<Home[]> => json(`/api/homes?bbox=${b.join(',')}`)
export const near = (lat: number, lon: number): Promise<Near[]> => json(`/api/nearby?lat=${lat}&lon=${lon}`)

function panoramax(f: any): StreetPhoto {
  const p = f.properties, link = (r: string) => f.links.find((l: any) => l.rel === r)?.href
  return {
    id: f.id, from: 'Panoramax', url: f.assets.sd.href, thumb: f.assets.thumb.href, full360: p['pers:interior_orientation']?.field_of_view === 360,
    lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], date: p.datetime.slice(0, 10),
    by: (f.providers?.at(-1)?.name ?? p['geovisio:producer'] ?? 'contributor').replace('mapcomplete/', ''), licence: link('license')?.includes('sa') ? 'CC BY-SA 4.0' : p.license ?? 'open licence',
    page: `https://api.panoramax.xyz/#focus=pic&pic=${f.id}`, prev: link('prev'), next: link('next'),
  }
}
export const streetPhoto = async (id: string) => panoramax((await json(`https://api.panoramax.xyz/api/search?ids=${id}`)).features[0])
export const streetStep = async (url: string) => panoramax(await json(url))
const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? ''

/** Real photographs taken near a point, nearest first, with 360° ones ahead of flat ones at a similar distance. */
export async function photosNear(at: { lat: number; lon: number }): Promise<StreetPhoto[]> {
  const d = .009, box = [at.lon - d, at.lat - d, at.lon + d, at.lat + d].map(v => v.toFixed(5)).join(',')
  const [a, b] = await Promise.allSettled([
    json(`https://api.panoramax.xyz/api/search?bbox=${box}&limit=150`),
    json(`https://commons.wikimedia.org/w/api.php?origin=*&action=query&format=json&generator=geosearch&ggscoord=${at.lat}%7C${at.lon}&ggsradius=1200&ggslimit=50&ggsnamespace=6&prop=imageinfo%7Ccoordinates&colimit=50&iiprop=url%7Cextmetadata%7Cmime&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName%7CArtist%7CDateTimeOriginal`),
  ])
  if (a.status === 'rejected' && b.status === 'rejected') throw a.reason
  const list: StreetPhoto[] = a.status === 'fulfilled' ? a.value.features.map(panoramax) : []
  if (b.status === 'fulfilled') for (const p of Object.values<any>(b.value.query?.pages ?? {})) {
    const i = p.imageinfo?.[0], c = p.coordinates?.[0], m = i?.extmetadata ?? {}
    if (!c || i.mime !== 'image/jpeg' || /logo|map of|diagram|plaque/i.test(p.title)) continue
    list.push({
      id: `c${p.pageid}`, from: 'Wikimedia Commons', url: i.thumburl, thumb: i.thumburl.replace(/\/\d+px-/, '/330px-'), full360: false, lat: c.lat, lon: c.lon,
      date: /\d{4}(-\d\d-\d\d)?/.exec(plain(m.DateTimeOriginal?.value ?? ''))?.[0] ?? '', by: plain(m.Artist?.value ?? '').slice(0, 40) || 'contributor', licence: m.LicenseShortName?.value ?? 'open licence', page: i.descriptionurl,
    })
  }
  // A walk leaves hundreds of nearly identical frames, so keep one for every 40 m.
  const kept: StreetPhoto[] = []
  for (const p of list.sort((x, y) => metres(at, x) - (x.full360 ? 150 : 0) - metres(at, y) + (y.full360 ? 150 : 0)))
    if (!kept.some(k => k.from === p.from && p.from === 'Panoramax' && k.full360 === p.full360 && metres(k, p) < 40)) kept.push(p)
  return kept.slice(0, 30)
}

const KEY = 'asli-ghar-owner'
export const myHomes = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const keep = (v: Record<string, string>) => localStorage.setItem(KEY, JSON.stringify(v))
const send = async (url: string, o: RequestInit) => {
  const r = await fetch(url, o), j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? 'That did not go through. Try again.')
  return j
}
export async function postHome(d: Record<string, unknown>): Promise<string> {
  const { id, token } = await send('/api/homes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
  keep({ ...myHomes(), [id]: token })
  return id
}
export const publishHome = (id: string, details: Record<string, unknown>): Promise<Home> =>
  send(`/api/homes/${id}/publish`, { method: 'POST', body: JSON.stringify(details), headers: { 'Content-Type': 'application/json', 'X-Owner-Token': myHomes()[id] ?? '' } })
export const removeHome = async (id: string) => {
  await send(`/api/homes/${id}`, { method: 'DELETE', headers: { 'X-Owner-Token': myHomes()[id] ?? '' } })
  const { [id]: _, ...rest } = myHomes(); keep(rest)
}
export const oneHome = (id: string): Promise<Home> => json(`/api/homes/${id}`)
export const phoneOf = async (id: string): Promise<string> => (await json(`/api/homes/${id}/phone`)).phone
/** Redraws a photo before upload, which shrinks it and strips the hidden location a phone saves in it. */
async function clean(file: File, wide: number): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} could not be opened as a photo. Use JPEG, PNG or WebP.`) })
  const k = Math.min(1, wide / Math.max(img.width, img.height)), c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); img.close()
  return c.convertToBlob({ type: 'image/jpeg', quality: .86 })
}
export async function addMedia(id: string, room: string, kind: 'photo' | 'pano' | 'scan', file: File) {
  const data = kind === 'scan' ? file : await clean(file, kind === 'pano' ? 6144 : 2048)
  await send(`/api/homes/${id}/media?room=${encodeURIComponent(room)}&kind=${kind}`, { method: 'PUT', headers: { 'X-Owner-Token': myHomes()[id] ?? '' }, body: data })
}
export async function looks360(file: File) {
  const i = await createImageBitmap(file).catch(() => null)
  const yes = !!i && Math.abs(i.width / i.height - 2) < .02
  i?.close(); return yes
}
