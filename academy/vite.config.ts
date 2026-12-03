/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  worker: { format: 'es' },
  // Daily study address: progress is stored per address, and Chromium only marks storage
  // persistent for an IP address, never for a bare `localhost` (see docs/SETUP.md).
  // strictPort: fail instead of silently moving to another port (= another address, empty progress).
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});
