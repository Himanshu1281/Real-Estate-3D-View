import { useEffect, useMemo, useRef, useState } from 'react'
import { tileX, tileY } from './BuildingLayer'
import { addMedia, addressAt, aerial, looks360, myHomes, near, oneHome, phoneOf, photosNear, postHome, removeHome, search } from './sources'
import { useWorld } from './store'
import { distance, FLOOR, homeName, metres, rupees, type Deal, type Home, type Near, type Place, type StreetPhoto } from './types'
import { shown, type World } from './World'

export const SAMPLE = {
  title: 'Example room tour', note: 'Real rooms photographed by Poly Haven (CC0). Not a home for sale',
  stops: [{ label: 'Living room', url: '/sample/lythwood_lounge.jpg', kind: 'pano' as const }, { label: 'Bedroom', url: '/sample/lythwood_room.jpg', kind: 'pano' as const }, { label: 'Bathroom', url: '/sample/en_suite.jpg', kind: 'pano' as const }],
}
type P = { world: World }

/** With `onPick` the choice is handed over; without it the map goes there at once. */
export function Search({ world, onPick }: P & { onPick?: (p: Place | null) => void }) {
  const [q, setQ] = useState(''), [list, setList] = useState<Place[] | null>(null), [bad, setBad] = useState(false), [at, setAt] = useState(0)
  const chosen = useRef('')
  useEffect(() => {
    if (q.trim().length < 3 || q === chosen.current) { setList(null); return }
    const c = new AbortController(), t = setTimeout(() => search(q.trim(), c.signal).then(r => { setList(r); setAt(0); setBad(false) }, e => { if (e.name !== 'AbortError') { setList([]); setBad(true) } }), 320)
    return () => { clearTimeout(t); c.abort() }
  }, [q])
  const go = (p: Place) => { chosen.current = p.name; setQ(p.name); setList(null); if (onPick) return onPick(p); if (p.area) return world.area(p); world.leave(); world.fly(p.lat, p.lon); world.choose(p) }
  return (
    <form className="w-search" role="search" onSubmit={e => { e.preventDefault(); if (list?.[at]) go(list[at]) }}>
      <input value={q} onChange={e => { setQ(e.target.value); onPick?.(null) }} placeholder="Area, society, landmark or city" aria-label="Search any place in India" autoComplete="off" role="combobox" aria-expanded={!!list} aria-controls="w-found"
        onKeyDown={e => { if (!list?.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length) } else if (e.key === 'Escape') setList(null) }} />
      {list && <ul id="w-found" role="listbox">
        {list.map((p, i) => <li key={i} role="option" aria-selected={i === at}><button type="button" onClick={() => go(p)}><b>{p.name}</b><span>{p.detail}</span></button></li>)}
        {!list.length && <li className="w-none">{bad ? 'Search is not answering. Try again in a moment.' : 'Nothing found in India for that. Try the area or city name.'}</li>}
      </ul>}
    </form>
  )
}
function Card({ h, world }: { h: Home } & P) {
  const pic = h.media.find(m => m.kind === 'photo') ?? h.media.find(m => m.kind === 'pano'), tour = h.media.some(m => m.kind !== 'photo')
  return (
    <li><button className="w-card" onClick={() => world.open(h)}>
      {pic ? <img src={`/api/media/${pic.id}`} alt="" loading="lazy" data-pano={pic.kind === 'pano'} /> : <span className="w-nopic">No photos</span>}
      <span><b>{rupees(h.price)}{h.deal === 'rent' && <small> a month</small>}</b><span>{homeName(h)}, {h.area.toLocaleString('en-IN')} sq ft</span><span className="w-soft">{h.address}</span>{tour && <em>Walk through in 360°</em>}</span>
    </button></li>
  )
}
export const budgets = (d: Deal) => d === 'rent' ? [15e3, 3e4, 6e4, 1e5, 2e5] : [5e6, 1e7, 2e7, 5e7, 1e8]
export function DealSwitch() {
  const { deal, set } = useWorld()
  return <div className="w-seg" role="group" aria-label="Rent or buy">{(['rent', 'sale'] as Deal[]).map(d => <button type="button" key={d} aria-pressed={deal === d} onClick={() => set({ deal: d, maxPrice: null })}>{d === 'rent' ? 'Rent' : 'Buy'}</button>)}</div>
}
export function Wants() {
  const s = useWorld()
  return <><select aria-label="Bedrooms" value={s.bhk ?? ''} onChange={e => s.set({ bhk: e.target.value ? +e.target.value : null })}><option value="">Any BHK</option>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}{n === 4 && '+'} BHK</option>)}</select>
    <select aria-label="Budget" value={s.maxPrice ?? ''} onChange={e => s.set({ maxPrice: e.target.value ? +e.target.value : null })}><option value="">Any budget</option>{budgets(s.deal).map(n => <option key={n} value={n}>Up to {rupees(n)}</option>)}</select></>
}
/** Real societies in the area, so there is something to explore even where nobody has listed yet. */
function Societies({ world }: P) {
  const { centre, zoom } = useWorld(), la = centre.lat.toFixed(2), lo = centre.lon.toFixed(2), close = zoom > 13, [list, setList] = useState<Near[] | null | 'bad'>(null)
  useEffect(() => { if (!close) return; let live = true; setList(null); near(+la, +lo).then(v => live && setList(v.filter(n => n.kind === 'home')), () => live && setList('bad')); return () => { live = false } }, [la, lo, close])
  if (!close) return <p className="w-note">Zoom in or search for an area to see its housing societies.</p>
  if (list === 'bad') return null
  const show = list?.map(n => ({ n, d: metres(centre, n) })).sort((a, b) => a.d - b.d).slice(0, 14)
  return (<>
    <h3>Housing societies in this area</h3>
    {!show ? <p className="w-soft">Finding societies</p> : !show.length ? <p className="w-soft">None are named on OpenStreetMap here. Click any building on the map instead.</p>
      : <ul className="w-soc">{show.map(({ n, d }) => <li key={n.name}><button onClick={() => { const p: Place = { name: n.name, detail: '', lat: n.lat, lon: n.lon, building: null }; world.fly(n.lat, n.lon, 17); world.choose(p) }}><img src={aerial(18, Math.floor(tileX(n.lon) * 8), Math.floor(tileY(n.lat) * 8))} alt="" loading="lazy" /><span><b>{n.name}</b><small>{distance(d)} away{n.floors ? `, ${n.floors} floors` : ''}</small></span></button></li>)}</ul>}
  </>)
}
export function Browse({ world }: P) {
  const s = useWorld(), list = useMemo(() => shown(s.homes, s), [s.homes, s.deal, s.bhk, s.maxPrice]), hidden = s.homes.length - list.length
  return (<>
    <h2 className="w-title">{s.area ? `Homes in ${s.area}` : 'Homes on this map'}</h2>
    <div className="w-filters"><DealSwitch /><Wants /></div>
    {s.homesError ? <p className="w-note">Listings did not load. <button className="w-link" onClick={() => world.reload()}>Try again</button></p>
      : list.length ? <><p className="w-soft">{list.length} {list.length === 1 ? 'home' : 'homes'} to {s.deal === 'rent' ? 'rent' : 'buy'}</p><ul className="w-cards">{list.map(h => <Card key={h.id} h={h} world={world} />)}</ul></>
        : <div className="w-empty"><p>{hidden ? `No home matches. ${hidden} ${hidden === 1 ? 'other is' : 'others are'} listed here with different terms.` : 'No owner has listed a home here yet. You can still look around the real societies and out from their floors.'}</p><button className="w-line" onClick={() => s.set({ panel: 'post' })}>List your home here</button></div>}
    <Societies world={world} />
  </>)
}
/** What stands around a point: photos people took there, and daily needs from OpenStreetMap. */
function Around({ at }: { at: { lat: number; lon: number } }) {
  const [pics, setPics] = useState<StreetPhoto[] | null | 'bad'>(null), [list, setList] = useState<Near[] | null | 'bad'>(null), set = useWorld(s => s.set)
  useEffect(() => {
    let live = true; setPics(null); setList(null)
    photosNear(at).then(v => live && setPics(v), () => live && setPics('bad'))
    near(at.lat, at.lon).then(v => live && setList(v), () => live && setList('bad'))
    return () => { live = false }
  }, [at.lat, at.lon])
  const LABEL: Partial<Record<Near['kind'], string>> = { station: 'Station', bus_station: 'Bus station', school: 'School', hospital: 'Hospital', shop: 'Shopping', park: 'Park', bank: 'Bank', pharmacy: 'Pharmacy' }
  const nearest = Array.isArray(list) ? (Object.keys(LABEL) as Near['kind'][]).flatMap(k => list.filter(n => n.kind === k).map(n => ({ n, d: metres(at, n) })).sort((a, b) => a.d - b.d).slice(0, 1)).sort((a, b) => a.d - b.d) : []
  const homes = Array.isArray(list) ? list.filter(n => n.kind === 'home').map(n => ({ n, d: metres(at, n) })).sort((a, b) => a.d - b.d).slice(0, 5) : []
  return (<>
    <h3>Real photos from here</h3>
    {pics === null ? <p className="w-soft">Looking for photos</p> : pics === 'bad' ? <p className="w-soft">Photo services did not answer.</p> : !pics.length ? <p className="w-soft">Nobody has shared an open photo within 1 km yet.</p>
      : <ul className="w-pics">{pics.map((p, i) => <li key={p.id}><button onClick={() => set({ photos: { list: pics, at: i } })} aria-label={`${p.full360 ? '360° photo' : 'Photo'}, ${distance(metres(at, p))} away`}><img src={p.thumb} alt="" loading="lazy" onError={e => { e.currentTarget.closest('li')!.hidden = true }} /><span>{p.full360 && <b>360°</b>}{distance(metres(at, p))}{p.date && `, ${p.date.slice(0, 4)}`}</span></button></li>)}</ul>}
    {list === null ? <p className="w-soft">Finding what is nearby</p> : list === 'bad' ? <p className="w-soft">OpenStreetMap did not answer about places nearby.</p> : <>
      {nearest.length > 0 && <><h3>Closest to here</h3><ul className="w-near">{nearest.map(({ n, d }) => <li key={n.kind}><span><small>{LABEL[n.kind]}</small>{n.name}</span><b>{distance(d)}</b></li>)}</ul></>}
      {homes.length > 0 && <><h3>Housing nearby</h3><ul className="w-near">{homes.map(({ n, d }) => <li key={n.name}><span>{n.name}</span><b>{distance(d)}</b></li>)}</ul></>}
    </>}
  </>)
}
const HOW = { satellite: 'measured by satellite, 2023', tagged: 'from map records', guess: 'height not known, shown low' }
function LookOut({ world, at, building, start }: P & { at: { lat: number; lon: number }; building: Place['building']; start?: number }) {
  const top = Math.max(building ? Math.floor(building.height / FLOOR) : 0, start ?? 0, 3), [f, setF] = useState(Math.min(start ?? Math.ceil(top * .7), top))
  useEffect(() => setF(Math.min(start ?? Math.ceil(top * .7), top)), [building?.key, start, top])
  return (
    <div className="w-look"><label><span>Floor <b>{f || 'Ground'}</b></span><small>{Math.round(f * FLOOR)} m above the street</small><input type="range" min={0} max={top} value={f} onChange={e => setF(+e.target.value)} /></label>
      <button className="w-go" onClick={() => world.stand(at, building, f)}>Stand on this floor</button></div>
  )
}
export function PlacePanel({ world }: P) {
  const { place: p, set, zoom } = useWorld()
  if (!p) return null
  const b = p.building
  return (<>
    <button className="w-back" onClick={() => set({ panel: 'browse', place: null })}>Back to homes</button>
    <h2>{p.name}</h2><p className="w-soft">{p.detail}</p>
    {b && <p className="w-fact"><b>{Math.round(b.height)} m tall</b> {HOW[b.source]}</p>}
    {b || zoom > 14 ? <LookOut world={world} at={p} building={b} /> : null}
    <button className="w-line" onClick={() => set({ panel: 'post', pin: { lat: p.lat, lon: p.lon } })}>List a home here</button>
    <Around at={p} />
  </>)
}
export function HomePanel({ world }: P) {
  const { home: h, set } = useWorld(), [phone, setPhone] = useState(''), [err, setErr] = useState(''), [sure, setSure] = useState(false)
  useEffect(() => { setPhone(''); setErr(''); setSure(false) }, [h?.id])
  useWorld(s => s.loading) // the building's shape may arrive after the panel opens
  if (!h) return null
  const mine = !!myHomes()[h.id], b = world.buildings.at(h.lon, h.lat)
  const stops = [...h.media].sort((a, c) => +(a.kind === 'photo') - +(c.kind === 'photo')).map(m => ({ label: m.room, url: `/api/media/${m.id}`, kind: m.kind })), cover = h.media.find(m => m.kind === 'photo') ?? h.media.find(m => m.kind === 'pano')
  return (<>
    <button className="w-back" onClick={() => set({ panel: 'browse', home: null })}>Back to homes</button>
    {cover && <button className="w-cover" onClick={() => set({ tour: { title: h.title, stops } })}><img src={`/api/media/${cover.id}`} alt={cover.room} /><span>{stops.some(s => s.kind !== 'photo') ? 'Walk through the rooms' : `See ${stops.length} ${stops.length === 1 ? 'photo' : 'photos'}`}</span></button>}
    <p className="w-big">{rupees(h.price)}{h.deal === 'rent' && <small> a month</small>}</p>
    <h2>{h.title}</h2><p className="w-soft">{h.address}</p>
    <dl className="w-dl"><div><dt>Home</dt><dd>{homeName(h)}</dd></div><div><dt>Area</dt><dd>{h.area.toLocaleString('en-IN')} sq ft</dd></div><div><dt>Floor</dt><dd>{h.floor || 'Ground'} of {h.floors}</dd></div><div><dt>Furnishing</dt><dd>{{ none: 'None', semi: 'Partly', full: 'Full' }[h.furnishing]}</dd></div></dl>
    {h.about && <p className="w-about">{h.about}</p>}
    <LookOut world={world} at={h} building={b} start={h.floor} />
    {phone ? <a className="w-line" href={`tel:+91${phone}`}>Call {h.owner}: {phone}</a> : <button className="w-line" onClick={() => phoneOf(h.id).then(setPhone, e => setErr(e.message))}>Show {h.owner}'s number</button>}
    <p className="w-note">{err || 'Posted by the owner and not checked by us. See the home and its papers before paying anything.'}</p>
    {mine && (sure ? <p className="w-note">Remove this home and its photos for good? <button className="w-link" onClick={() => removeHome(h.id).then(() => { set({ panel: 'browse', home: null }); world.reload() }, e => setErr(e.message))}>Remove it</button> <button className="w-link" onClick={() => setSure(false)}>Keep it</button></p> : <button className="w-link" onClick={() => setSure(true)}>Remove my listing</button>)}
    <Around at={h} />
  </>)
}
interface Pick { file: File; room: string; kind: 'photo' | 'pano' | 'scan' }
const ROOMS = ['Living room', 'Kitchen', 'Bedroom', 'Bedroom 2', 'Bedroom 3', 'Bathroom', 'Balcony', 'View from balcony', 'Building']
export function PostPanel({ world }: P) {
  const { pin, set } = useWorld(), [files, setFiles] = useState<Pick[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [deal, setDeal] = useState<Deal>('rent'), [address, setAddress] = useState('')
  const draft = useRef<string | null>(null), typed = useRef(false)
  useEffect(() => { if (pin && !typed.current) addressAt(pin.lat, pin.lon).then(a => { if (!typed.current) setAddress(a) }, () => {}) }, [pin?.lat, pin?.lon])
  const add = async (list: File[]) => {
    const now: Pick[] = []
    for (const file of list) { const scan = /\.(ply|spz|sog)$/i.test(file.name); now.push({ file, room: ROOMS[Math.min(files.length + now.length, ROOMS.length - 1)], kind: scan ? 'scan' : await looks360(file) ? 'pano' : 'photo' }) }
    setFiles(f => [...f, ...now].slice(0, 40))
  }
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr('')
    if (!pin) return setErr('Click the map to place your home first.')
    if (!files.length) return setErr('Add at least one photo of a room.')
    try {
      // If an upload fails part way, trying again continues the same listing.
      if (!draft.current) { setBusy('Saving your home'); draft.current = await postHome({ ...Object.fromEntries(new FormData(e.currentTarget)), deal, address, ...pin }) }
      let left = files
      for (const [i, f] of files.entries()) { setBusy(`Uploading ${i + 1} of ${files.length}`); await addMedia(draft.current, f.room, f.kind, f.file); left = left.slice(1); setFiles(left) }
      const h = await oneHome(draft.current); draft.current = null
      set({ pin: null, deal, bhk: null, maxPrice: null }); world.open(h); world.reload()
    } catch (x) { setErr((x as Error).message) } finally { setBusy('') }
  }
  return (
    <form className="w-post" onSubmit={submit}>
      <button type="button" className="w-back" onClick={() => set({ panel: 'browse', pin: null })}>Back to homes</button>
      <h2>List your home</h2>
      <p className={pin ? 'w-ok' : 'w-note'}>{pin ? 'Pin placed. Drag it to your exact building.' : 'Find your building on the map and click it.'}</p>
      <div className="w-seg" role="group" aria-label="Rent or sell">{(['rent', 'sale'] as Deal[]).map(d => <button type="button" key={d} aria-pressed={deal === d} onClick={() => setDeal(d)}>{d === 'rent' ? 'Rent out' : 'Sell'}</button>)}</div>
      <label>Title<input name="title" required maxLength={90} placeholder="Bright 2 BHK near the metro" /></label>
      <label>Address<input value={address} onChange={e => { typed.current = true; setAddress(e.target.value) }} required maxLength={200} /></label>
      <div className="w-two">
        <label>Home<select name="type"><option value="flat">Flat</option><option value="house">House</option></select></label>
        <label>Bedrooms<select name="bhk" defaultValue="2"><option value="0">Studio</option>{[1, 2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select></label>
        <label>Area in sq ft<input name="area" type="number" required min={80} max={50000} /></label>
        <label>{deal === 'rent' ? 'Rent a month, ₹' : 'Price, ₹'}<input name="price" type="number" required min={500} /></label>
        <label>Your floor<input name="floor" type="number" required min={0} max={120} /></label>
        <label>Floors in building<input name="floors" type="number" required min={0} max={120} /></label>
      </div>
      <label>Furnishing<select name="furnishing"><option value="none">None</option><option value="semi">Partly furnished</option><option value="full">Fully furnished</option></select></label>
      <label>About the home<textarea name="about" rows={3} maxLength={1500} /></label>
      <fieldset><legend>Photos of your rooms</legend>
        <p className="w-soft">Stand in the middle of each room and take a 360° photo with your phone's panorama sphere or a 360° camera. Buyers can then look around the real room. Normal photos work too, and so do 3D scans (.ply, .spz, .sog).</p>
        <label className="w-drop">Add photos or scans<input type="file" multiple accept="image/jpeg,image/png,image/webp,.ply,.spz,.sog" onChange={e => { void add([...e.target.files ?? []]); e.target.value = '' }} /></label>
        <ul>{files.map((f, i) => <li key={f.file.name + i}><input aria-label={`Room shown in ${f.file.name}`} list="w-rooms" value={f.room} maxLength={40} required onChange={e => setFiles(files.map((x, j) => j === i ? { ...x, room: e.target.value } : x))} /><small>{f.kind === 'pano' ? '360°' : f.kind === 'scan' ? '3D scan' : 'Photo'}</small><button type="button" aria-label={`Remove ${f.file.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button></li>)}</ul>
        <datalist id="w-rooms">{ROOMS.map(r => <option key={r} value={r} />)}</datalist>
      </fieldset>
      <div className="w-two"><label>Your name<input name="owner" required maxLength={60} autoComplete="name" /></label><label>Mobile number<input name="phone" type="tel" required autoComplete="tel-national" /></label></div>
      <p className="w-soft">Anyone who opens your listing can ask to see this number. Hidden location data is removed from photos.</p>
      {err && <p className="w-err" role="alert">{err}</p>}
      <button className="w-go" disabled={!!busy}>{busy || 'Publish my home'}</button>
    </form>
  )
}
