import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

// Three test projects (Q-01):
//  unit → pure domain/lib logic, node env, colocated *.test.ts
//  comp → React components, jsdom, colocated *.test.tsx
//  int  → Payload Local API against Docker Postgres (pnpm db:test:up), sequential
export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/domain/**', 'src/lib/**'],
      // Solo tipos: no hay código que ejecutar.
      exclude: ['src/domain/types.ts', 'src/domain/museum/types.ts'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'comp',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
        },
      },
      {
        extends: true,
        test: {
          name: 'int',
          environment: 'node',
          include: ['tests/int/**/*.int.spec.ts'],
          setupFiles: ['./vitest.setup.ts'],
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
})
