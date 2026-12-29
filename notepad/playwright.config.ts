import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const speech = path.join(import.meta.dirname, "e2e", "speech.wav");

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  fullyParallel: true,
  workers: 2,
  use: {
    ...devices["Desktop Chrome"],
    channel: "chrome",
    baseURL: "http://localhost:4173",
    launchOptions: {
      env: { ...process.env, LC_ALL: "C.UTF-8" }, // lets file names use any alphabet on Linux
      // A recorded voice takes the place of the microphone.
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${speech}%noloop`],
    },
  },
  webServer: { command: "npm run build && npm run preview", url: "http://localhost:4173", timeout: 180_000, reuseExistingServer: true },
});
