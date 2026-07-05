import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Static-deployable SPA: relative base so the built app works from any
// path (file server subdirectory, GitHub Pages, etc.). No server required.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
  },
});
