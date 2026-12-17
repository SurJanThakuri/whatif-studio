import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC emits decorator metadata, which NestJS dependency injection requires.
export default defineConfig({
  test: {
    // integration tests share one database and run files in parallel; heavy ones need headroom over the 5s default
    testTimeout: 30_000,
    hookTimeout: 30_000,
    globals: false,
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
