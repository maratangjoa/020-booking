import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    coverage: { include: ['src/lib/**'], exclude: ['src/lib/testWindow.ts', 'src/lib/**/*.test.ts'], thresholds: { lines: 80, functions: 80, branches: 80 } },
  },
})
