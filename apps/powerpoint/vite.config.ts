import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  cacheDir: '../../node_modules/.vite/' + 'powerpoint',
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      'jszip': path.resolve(__dirname, '../word/node_modules/jszip'),
    }
  },
  build: {
    outDir: 'dist/renderer',
  }
})
