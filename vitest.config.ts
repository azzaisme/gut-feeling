import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Headless campaign runs (Stage 1–5 reference factory, stress tick) take several seconds each.
    testTimeout: 120000,
  },
});
