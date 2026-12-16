import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC emits decorator metadata, which NestJS dependency injection requires.
export default defineConfig({
  test: { globals: false, environment: 'node', include: ['src/**/*.test.ts', 'test/**/*.test.ts'] },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
