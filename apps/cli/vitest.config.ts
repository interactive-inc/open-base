import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  test: { testTimeout: 60000, maxWorkers: 3 },
})
