import { useState } from 'react'
import { useLiveConditions } from './live'
import { useStore } from './store'
import { Conditions } from './ui/Conditions'
import { Dock } from './ui/Dock'
import { Lift } from './ui/Lift'
import { Overlays } from './ui/Overlays'
import { RoomBar } from './ui/RoomBar'
import { Sources } from './ui/Sources'
import { TopBar } from './ui/TopBar'
import { Viewer } from './ui/Viewer'

export function App() {
  useLiveConditions()
  const { ready, progress, error, mode } = useStore()
  const [sources, setSources] = useState(false)
  return (
    <main className="app" data-mode={mode}>
      <Viewer />
      {ready && <>
        <Overlays />
        <TopBar onSources={() => setSources(true)} />
        <Lift />
        <Conditions />
        <div className="bottom">{(mode === 'plan' || mode === 'room') && <RoomBar />}<Dock /></div>
      </>}
      {!ready && <div className="loading" role="status">
        <h1>Worli Point</h1>
        {error ? <p>{error}</p> : <><p>{progress}</p><i /></>}
      </div>}
      {sources && <Sources onClose={() => setSources(false)} />}
    </main>
  )
}
