import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createLocalControlPlugin } from './scripts/vite-local-control.mjs';

const localControl = createLocalControlPlugin();

export default defineConfig({
  plugins: [react(), localControl.plugin],
  define: {
    __GACHA_LOCAL_CONTROL__: JSON.stringify(localControl.enabled),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
