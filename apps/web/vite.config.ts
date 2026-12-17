import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // One .env at the repository root; only VITE_-prefixed values are exposed to the browser.
  envDir: src('../..'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': src('./src'),
      // Workspace packages are consumed from source by the web build.
      '@whatif/contracts': src('../../packages/contracts/src/index.ts'),
      '@whatif/validation': src('../../packages/validation/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    // API_PROXY_TARGET lets the end-to-end suite run against its own API without touching a dev server
    proxy: {
      '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
    css: false,
  },
});
