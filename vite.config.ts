import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import pkg from './package.json';
import { createLocalControlPlugin } from './scripts/vite-local-control.mjs';

const localControl = createLocalControlPlugin();

export default defineConfig({
  base: './',
  plugins: [react(), localControl.plugin],
  define: {
    __GACHA_LOCAL_CONTROL__: JSON.stringify(localControl.enabled),
    __APP_VERSION__: JSON.stringify(pkg.version || '1.0.0'),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
