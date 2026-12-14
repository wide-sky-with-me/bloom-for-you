import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '::',
    port: 5173,
    strictPort: true,
    open: false,
  },
  preview: {
    host: '::',
    port: 5173,
    strictPort: true,
    open: false,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
