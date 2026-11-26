import { defineConfig } from 'vite';

// Relative base so the built game works from any folder or host.
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
});
