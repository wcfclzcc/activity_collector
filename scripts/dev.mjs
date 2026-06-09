import fs from "node:fs";
import path from "node:path";
import { desktopDir, repoRoot, webDir } from "./lib/paths.mjs";
import { run, step } from "./lib/run.mjs";

const args = new Set(process.argv.slice(2));
const skipInstall = args.has("--skip-install");
const webOnly = args.has("--web-only");

if (!skipInstall) {
  const needsWebInstall = !fs.existsSync(path.join(webDir, "node_modules"));
  const needsDesktopInstall = !fs.existsSync(path.join(desktopDir, "node_modules"));

  if (needsWebInstall || (!webOnly && needsDesktopInstall)) {
    await step("Installing missing dependencies", async () => {
      const installArgs = ["scripts/install.mjs"];
      if (webOnly) {
        installArgs.push("--skip-python", "--skip-desktop");
      }
      await run("node", installArgs, { cwd: repoRoot });
    });
  }
}

if (webOnly) {
  await step("Starting Next.js web app", async () => {
    await run("npm", ["run", "dev"], { cwd: webDir });
  });
} else {
  await step("Starting Electron desktop app", async () => {
    await run("npm", ["run", "dev"], { cwd: desktopDir });
  });
}

