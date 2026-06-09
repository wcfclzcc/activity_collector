import { getPythonCommand } from "./lib/checks.mjs";
import { desktopDir, repoRoot, webDir } from "./lib/paths.mjs";
import { run, step } from "./lib/run.mjs";

const args = new Set(process.argv.slice(2));
const skipPython = args.has("--skip-python");
const skipWeb = args.has("--skip-web");
const skipDesktop = args.has("--skip-desktop");

if (!skipPython) {
  await step("Installing Python package in editable mode", async () => {
    await run(getPythonCommand(), ["-m", "pip", "install", "-e", "."], { cwd: repoRoot });
  });
}

if (!skipWeb) {
  await step("Installing web dependencies", async () => {
    await run("npm", ["install", "--legacy-peer-deps", "--no-audit", "--no-fund"], { cwd: webDir });
  });
}

if (!skipDesktop) {
  await step("Installing desktop dependencies", async () => {
    await run("npm", ["install", "--no-audit", "--no-fund"], { cwd: desktopDir });
  });
}

console.log("\n==> Install complete");

