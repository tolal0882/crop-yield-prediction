import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: "http://127.0.0.1:5173" },
  webServer: [
    {
      command: "../.venv/bin/python e2e/server.py",
      url: "http://127.0.0.1:8000/api/v1/health",
    },
    { command: "npm run dev -- --strictPort", url: "http://127.0.0.1:5173" },
  ],
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
