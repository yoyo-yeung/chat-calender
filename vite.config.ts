import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

if (process.env.VITEST) process.env.TZ = 'UTC';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // Bound concurrent jsdom workflows to avoid interaction timeouts under load.
    maxWorkers: 4,
    setupFiles: ['./src/test/setup.ts'],
  },
});
