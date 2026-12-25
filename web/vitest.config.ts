import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@core': path.resolve(__dirname, 'src/core'),
      '@convert': path.resolve(__dirname, 'src/convert'),
      '@art': path.resolve(__dirname, 'src/art'),
      '@store': path.resolve(__dirname, 'src/store'),
      '@storage': path.resolve(__dirname, 'src/storage'),
      '@ui': path.resolve(__dirname, 'src/ui'),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
