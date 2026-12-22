import { defineConfig, devices } from "@playwright/test";

/**
 * The lab's end-to-end suite: accessibility (axe, keyboard, focus, target
 * size), devices and performance. Run it with `npm run test:lab`, which first
 * builds with NEXT_PUBLIC_LAB_PROBE=1 so the tests can read the 3D view's state.
 * The evidence it writes (test-results/lab-evidence) is what docs/lab reports.
 *
 * Six projects: three desktop engines, two phones and a tablet. Between them
 * they cover the lab's three layouts: rail (desktop), side panel (tablet in
 * landscape) and bottom sheet (phones).
 */
const PORT = 3463;
/**
 * How headless Chromium draws WebGL. On a Mac it can use the real GPU, which is
 * many times faster; elsewhere (CI, usually without a GPU) it needs to be told
 * to use its software renderer. LAB_GL=software or LAB_GL=gpu overrides the choice.
 */
const gl = process.env.LAB_GL ?? (process.platform === "darwin" ? "gpu" : "software");
const chromiumGL = {
  launchOptions: {
    args: gl === "gpu" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  },
};

export default defineConfig({
  testDir: "tests/lab",
  outputDir: "test-results/playwright",
  fullyParallel: true,
  // Each worker is a browser drawing a 3D scene: two at most, and patient timeouts, so a busy machine doesn't fail the suite.
  workers: 2,
  retries: 0,
  timeout: 300_000,
  expect: { timeout: 45_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/lab-report.json" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/lab`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], ...chromiumGL } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "android", use: { ...devices["Pixel 7"], ...chromiumGL } },
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "ipad", use: { ...devices["iPad Pro 11 landscape"] } },
  ],
});
