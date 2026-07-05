import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Static-deployable SPA — no server required.
// Base path resolution: VITE_BASE env var wins (e.g. VITE_BASE=/writebrain/
// for deployment under a subdirectory); otherwise './' so the built app
// works from any path on any static file server.
export default defineConfig({
  base: process.env.VITE_BASE ?? './',
  plugins: [react()],
  build: {
    target: 'es2022',
  },
});
