import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // 仅对实际被使用的依赖做独立分块，避免空 chunk 警告
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('three')) return 'three';
            if (id.includes('gsap')) return 'gsap';
            if (id.includes('tone') || id.includes('howler')) return 'audio';
            if (id.includes('katex')) return 'katex';
          }
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
