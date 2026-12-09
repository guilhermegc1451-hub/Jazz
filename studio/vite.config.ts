import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps the build portable: it can be served from any sub-path
// (e.g. https://site/app/) of the existing static host.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: '../app', emptyOutDir: true, chunkSizeWarningLimit: 600 },
});
