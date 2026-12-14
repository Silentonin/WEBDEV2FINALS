import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Any request starting with /api is forwarded to Express, so React never needs the API's address
  server: { proxy: { '/api': 'http://localhost:4000' } },
})
