const path = require("node:path");
const os = require("node:os");

// Serve a local, already built Storybook. No backend or login is needed.
module.exports = {
  testMatch: "student.spec.cjs",
  workers: 1,
  updateSnapshots: "none",
  snapshotPathTemplate: "{testDir}/screens/{arg}{ext}",
  outputDir: path.join(os.tmpdir(), "onswim-visual-" + process.pid),
  use: {
    baseURL: "http://127.0.0.1:6037",
    channel: "chrome",
    locale: "ko-KR",
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  },
  webServer: {
    cwd: process.env.ONSWIM_STORYBOOK_DIR ||
      path.resolve(__dirname, "../../apps/mobile/storybook-static"),
    command: "python -m http.server 6037 --bind 127.0.0.1",
    url: "http://127.0.0.1:6037/index.json",
  },
};
