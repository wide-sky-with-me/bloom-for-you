import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const vision = dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision'));

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  plugins: [{
    name: 'vision-notices',
    apply: 'build',
    generateBundle() {
      for (const file of ['LICENSE','NOTICE']) {
        this.emitFile({type:'asset',fileName:'gestures/'+file+'.txt',source:readFileSync(join(vision,file))});
      }
    },
  }],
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
