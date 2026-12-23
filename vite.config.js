import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the app from /<repo>/; the deploy workflow sets this
  base: globalThis.process?.env.BASE_PATH || '/',
  plugins: [react(), tailwindcss()],
  // MuPDF.js ships its own WASM and must not be pre-bundled by esbuild.
  optimizeDeps: { exclude: ['mupdf'] },
  build: { target: 'esnext' },
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.js'],
    environment: 'node',
    testTimeout: 30_000, // the MuPDF WASM takes a moment to load
  },
})
