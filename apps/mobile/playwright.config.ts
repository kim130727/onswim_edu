import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.ts",
  use: { baseURL: "http://127.0.0.1:6021", channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  webServer: {
    command: "npm run build-storybook && python -m http.server 6021 --bind 127.0.0.1 --directory storybook-static",
    url: "http://127.0.0.1:6021/index.json",
    timeout: 120000,
  },
});
