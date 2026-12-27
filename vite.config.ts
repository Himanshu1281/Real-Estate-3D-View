import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Runs the listings and buildings API inside the dev server, so one command starts everything. */
const localApi: Plugin = {
  name: 'local-api',
  async configureServer(s) {
    const { api } = await import('./server/api.ts')
    s.middlewares.use((req, res, next) => req.url?.startsWith('/api/') ? void api(req, res) : next())
  },
}
export default defineConfig({
  plugins: [react(), localApi],
  build: { chunkSizeWarningLimit: 6000 },
  server: { watch: { ignored: ['**/server/data/**'] } },
})
