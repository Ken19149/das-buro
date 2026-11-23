// Unit tests for pure logic (slot engine, crane selection, pricing).
// Run with `npm run test:unit`. Kept separate from Wasp's own client test setup.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
