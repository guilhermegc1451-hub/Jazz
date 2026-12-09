import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Single self-contained index.html (all JS/CSS inlined), e.g. to open locally or upload anywhere.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: { outDir: '../ideal-studio-arquivo-unico', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
