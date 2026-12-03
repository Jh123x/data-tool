import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { seoPlugin } from './scripts/seo.js';

export default defineConfig({
  plugins: [react(), seoPlugin()],
  build: {
    outDir: 'build', // CRA's default build output
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/vitest-setup.ts', '@vitest/web-worker'],
    pool: "forks",
  },
});
