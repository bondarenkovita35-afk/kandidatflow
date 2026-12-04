/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 800 },
  test: {
    environment: 'node',
    // Integration tests read server-side variables from .env.local (never committed).
    env: loadEnv(mode, process.cwd(), ''),
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
}))
