import { defineConfig } from 'vite';

export default defineConfig({
  base: '/demo-liquid-glass/',
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    assetsInlineLimit: 4096,
    reportCompressedSize: true,
  },
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
});
