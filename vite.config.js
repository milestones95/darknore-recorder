import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  root: "dashboard", // Set root to dashboard directory
  server: {
    port: 5173, // Fixed port instead of auto-assignment
    strictPort: true, // Fail if port is in use instead of trying another
    host: true
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true
  }
})
