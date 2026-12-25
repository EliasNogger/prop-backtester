import { readdirSync, rmSync, statSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const server = process.env.SERVER ?? 'http://127.0.0.1:8140'
export default defineConfig({
  plugins: [react(), tailwindcss(), { name: 'old-files', apply: 'build', closeBundle() { const d = 'dist/assets/'; for (const f of readdirSync(d)) if (Date.now() - statSync(d + f).mtimeMs > 3 * 864e5) rmSync(d + f) } }],
  server: { fs: { allow: ['../..'] }, proxy: Object.fromEntries(['/api', '/old', '/tv', '/report', '/plotly.js'].map((p) => [p, server])) },
  // Pages that are open keep working after a new build: their files stay for three days.
  build: { emptyOutDir: false, rolldownOptions: { output: { codeSplitting: { groups: [
    { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 2 },
    { name: 'charts', test: /node_modules[\\/]/, priority: 1 },
  ] } } } },
  test: { include: ['src/**/*.test.ts'] },
})
