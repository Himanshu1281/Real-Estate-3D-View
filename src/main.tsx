import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'

const Page = location.pathname.startsWith('/worli') ? lazy(() => import('./tower/Tower')) : lazy(() => import('./world/WorldApp'))
createRoot(document.getElementById('root')!).render(<Suspense><Page /></Suspense>)
