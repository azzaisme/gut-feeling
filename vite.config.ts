import { defineConfig } from 'vite';

// Relative base so the build works when itch.io serves it from a nested path / iframe.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 800,
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
