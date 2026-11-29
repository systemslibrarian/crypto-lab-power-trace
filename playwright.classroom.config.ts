import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./classroom-tests",
  testMatch: "classroom-display.spec.ts",
  use: { baseURL: "http://localhost:4289/crypto-lab-power-trace/" },
  webServer: {
    command: "npm run dev -- --port 4289 --strictPort",
    url: "http://localhost:4289/crypto-lab-power-trace/",
    timeout: 120_000,
  },
});
