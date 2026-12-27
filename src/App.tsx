import { useState } from 'react'
import { useLiveConditions } from './live'
import { useStore } from './store'
import { Decorate, Outlook, Weather } from './ui/Panels'
import { Overlays } from './ui/Overlays'
import { RoomBar } from './ui/RoomBar'
import { Sources } from './ui/Sources'
import { Start } from './ui/Start'
import { TopBar, type Panel } from './ui/TopBar'
import { Viewer } from './ui/Viewer'

export function App() {
  useLiveConditions()
  const { ready, progress, error, mode, tour } = useStore()
  const [sources, setSources] = useState(false), [panel, setPanel] = useState<Panel | null>(null), close = () => setPanel(null)
  return (
    <main className="app" data-mode={mode} data-tour={tour} data-panel={!!panel}>
      <Viewer />
      {ready && <>
        <Overlays />
        <TopBar panel={panel} onPanel={p => { useStore.getState().set({ tour: false }); setPanel(p === panel ? null : p) }} />
        {mode === 'tower' && !panel && <Start onSources={() => setSources(true)} />}
        {(mode === 'plan' || mode === 'room') && <RoomBar onDecorate={() => setPanel(panel === 'decorate' ? null : 'decorate')} />}
        {panel === 'decorate' && <Decorate onClose={close} />}
        {panel === 'weather' && <Weather onClose={close} />}
        {panel === 'outlook' && <Outlook onClose={close} onSources={() => setSources(true)} />}
      </>}
      {!ready && <div className="loading" role="status">
        <h1>Asli Ghar</h1>
        {error ? <p>{error}</p> : <><p>{progress}</p><i /></>}
      </div>}
      {sources && <Sources onClose={() => setSources(false)} />}
    </main>
  )
}
