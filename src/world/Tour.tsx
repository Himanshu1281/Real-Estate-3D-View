import '@photo-sphere-viewer/core/index.css'
import { Viewer } from '@photo-sphere-viewer/core'
import { useEffect, useRef, useState } from 'react'
import { streetStep } from './sources'
import { useWorld } from './store'
import type { Stop, StreetPhoto } from './types'

/** A full sphere photo you can look around in. */
function Sphere({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<Viewer | null>(null), [state, setState] = useState<'loading' | 'ok' | 'bad'>('loading')
  useEffect(() => {
    const v = view.current = new Viewer({ container: box.current!, navbar: false, defaultZoomLvl: 15, moveInertia: .85, mousewheelCtrlKey: false, loadingTxt: '' })
    return () => { view.current = null; v.destroy() }
  }, [])
  useEffect(() => {
    let live = true; setState('loading')
    view.current!.setPanorama(url, { transition: { effect: 'fade', rotation: false, speed: 500 }, showLoader: false }).then(ok => { if (live && ok !== false) setState('ok') }, () => { if (live) setState('bad') })
    return () => { live = false }
  }, [url])
  return <><div ref={box} className="w-sphere" />{state === 'loading' && <p className="w-status">Loading the photo</p>}{state === 'bad' && <p className="w-status">This photo did not load. Try the next one.</p>}</>
}
/** A 3D scan made from photographs of a real room. Drag to look, W A S D or two fingers to move. */
function Scan({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null), [state, setState] = useState('Loading the scan')
  useEffect(() => {
    let stop = () => {}, dead = false
    void (async () => {
      const [T, S] = await Promise.all([import('three'), import('@sparkjsdev/spark')])
      if (dead) return
      const el = box.current!, r = new T.WebGLRenderer({ antialias: false }), scene = new T.Scene(), cam = new T.PerspectiveCamera(65, 1, .02, 500)
      r.setPixelRatio(Math.min(devicePixelRatio, 1.5)); el.append(r.domElement)
      scene.add(new S.SparkRenderer({ renderer: r }))
      const fit = () => { r.setSize(el.clientWidth, el.clientHeight); cam.aspect = el.clientWidth / el.clientHeight; cam.updateProjectionMatrix() }, ro = new ResizeObserver(fit)
      ro.observe(el); fit()
      const controls = new S.SparkControls({ canvas: r.domElement })
      const ext = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-3' } }).then(x => x.body!.getReader().read()).then(x => x.value ?? new Uint8Array())
      const fileType = ext[0] === 0x70 ? S.SplatFileType.PLY : ext[0] === 0x50 ? S.SplatFileType.PCSOGSZIP : S.SplatFileType.SPZ
      const mesh = new S.SplatMesh({ url, fileType })
      mesh.quaternion.set(1, 0, 0, 0); scene.add(mesh)
      mesh.initialized.then(() => {
        if (dead) return
        const b = mesh.getBoundingBox(true).applyMatrix4(mesh.matrixWorld.compose(mesh.position, mesh.quaternion, mesh.scale)), c = b.getCenter(new T.Vector3())
        // Scans keep the place the camera started from as their origin. Fall back to the middle if that lies outside.
        cam.position.copy(b.containsPoint(new T.Vector3()) ? new T.Vector3() : c); setState('')
      }, (e: unknown) => { console.error(e); setState('This scan did not load.') })
      r.setAnimationLoop(() => { controls.update(cam); r.render(scene, cam) })
      stop = () => { r.setAnimationLoop(null); ro.disconnect(); mesh.dispose(); r.dispose(); r.domElement.remove() }
    })().catch((e: unknown) => { console.error(e); setState('This scan did not load.') })
    return () => { dead = true; stop() }
  }, [url])
  return <><div ref={box} className="w-sphere" />{state && <p className="w-status">{state}</p>}</>
}
function Frame({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="w-full" aria-label={label} onClose={onClose}>{children}<button className="w-x" onClick={() => ref.current?.close()} aria-label="Close">×</button></dialog>
}
const show = (s: Stop) => s.kind === 'pano' ? <Sphere url={s.url} /> : s.kind === 'scan' ? <Scan key={s.url} url={s.url} /> : <img className="w-flat" src={s.url} alt={s.label} />

/** Room by room through an owner's own photos. */
export function RoomTour() {
  const { tour, set } = useWorld(), [at, go] = useState(0)
  if (!tour) return null
  const s = tour.stops[Math.min(at, tour.stops.length - 1)]
  return (
    <Frame label={tour.title} onClose={() => set({ tour: null })}>
      {show(s)}
      <header className="w-cap"><h2>{tour.title}</h2><p>{tour.note ?? 'Photos by the owner'}{s.kind === 'pano' && '. Drag to look around.'}{s.kind === 'scan' && '. Drag to look, W A S D to move.'}</p></header>
      <nav className="w-stops" aria-label="Rooms">{tour.stops.map((t, i) => <button key={t.url} aria-pressed={i === at} onClick={() => go(i)}>{t.label}{t.kind !== 'photo' && <small>{t.kind === 'pano' ? '360°' : '3D scan'}</small>}</button>)}</nav>
    </Frame>
  )
}
/** Real street photographs. A 360° walk steps along the road it was taken on. */
export function StreetView() {
  const { photos, set } = useWorld(), [walk, setWalk] = useState<StreetPhoto | null>(null), [busy, setBusy] = useState(false)
  const base = photos?.list[photos.at] ?? null
  useEffect(() => setWalk(null), [base])
  if (!photos || !base) return null
  const p = walk ?? base
  const step = (url?: string) => { if (!url || busy) return; setBusy(true); streetStep(url).then(setWalk, () => {}).finally(() => setBusy(false)) }
  const move = (d: number) => set({ photos: { ...photos, at: (photos.at + d + photos.list.length) % photos.list.length } })
  return (
    <Frame label="Street photo" onClose={() => set({ photos: null })}>
      {p.full360 ? <Sphere url={p.url} /> : <img key={p.url} className="w-flat" src={p.url} alt={`Street photo from ${p.date || 'an unknown date'}`} />}
      <header className="w-cap"><h2>{p.full360 ? '360° street photo' : 'Photo from here'}</h2><p>{p.date && `Taken ${p.date} `}by {p.by}. <a href={p.page} target="_blank" rel="noreferrer">{p.from}</a>, {p.licence}</p></header>
      <nav className="w-stops" aria-label="Move">
        {(p.prev || p.next) && <><button disabled={!p.prev || busy} onClick={() => step(p.prev)}>Step back</button><button disabled={!p.next || busy} onClick={() => step(p.next)}>Step forward</button></>}
        {photos.list.length > 1 && <><button onClick={() => move(-1)}>Previous photo</button><button onClick={() => move(1)}>Next photo</button><span>{photos.at + 1} of {photos.list.length}</span></>}
      </nav>
    </Frame>
  )
}
