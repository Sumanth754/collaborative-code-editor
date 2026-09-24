import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // In development the frontend (5173) and backend (8080) run separately.
    // Forward WebSocket + health calls to the Node server.
    proxy: {
      '/ws': {
        target: 'ws://localhost:8088',
        ws: true,
      },
      '/health': 'http://localhost:8088',
    },
  },
})