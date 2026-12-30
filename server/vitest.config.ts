import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], globalSetup: "tests/global-setup.ts", env: { TRIBEO_MODE: "local", TRIBEO_JUDGE: "stand-in" } },
});
