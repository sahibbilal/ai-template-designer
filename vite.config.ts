import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  root: 'renderer',
  publicDir: 'public',
  build: {
    outDir: '../dist-renderer',
    emptyOutDir: true,
  },
});
