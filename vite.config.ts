import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5213, strictPort: true },
  preview: { port: 5214, strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
    chunkSizeWarningLimit: 800,
  },
});
