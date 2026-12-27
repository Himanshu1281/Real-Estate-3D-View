import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'

const Page = location.pathname.startsWith('/map') ? lazy(() => import('./world/WorldApp')) : lazy(() => import('./tower/Tower'))
createRoot(document.getElementById('root')!).render(<Suspense><Page /></Suspense>)
