import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite config for Vocalist.ai SPA.
// /api/* routes are handled by Vercel serverless functions in production.
// For local API testing alongside Vite HMR, run `vercel dev` on port 3000.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
});
