import { getPythonCommand } from "./lib/checks.mjs";
import { desktopDir, repoRoot } from "./lib/paths.mjs";
import { run, step } from "./lib/run.mjs";

const args = new Set(process.argv.slice(2));
const skipInstall = args.has("--skip-install");
const skipCollector = args.has("--skip-collector");
const skipWeb = args.has("--skip-web");
const skipDesktop = args.has("--skip-desktop");

if (!skipInstall) {
  await step("Ensuring dependencies are installed", async () => {
    const installArgs = ["scripts/install.mjs"];
    if (skipCollector) installArgs.push("--skip-python");
    if (skipWeb) installArgs.push("--skip-web");
    if (skipDesktop) installArgs.push("--skip-desktop");
    await run("node", installArgs, { cwd: repoRoot });
  });
}

if (!skipCollector) {
  await step("Building collector executable", async () => {
    await run(getPythonCommand(), ["apps/desktop/scripts/build-collector.py"], { cwd: repoRoot });
  });
}

if (!skipWeb) {
  await step("Building Next.js standalone app", async () => {
    await run("node", ["apps/desktop/scripts/build-web.js"], { cwd: repoRoot });
  });
}

if (!skipDesktop) {
  await step("Building Electron installer", async () => {
    await run("npm", ["run", "build:electron"], { cwd: desktopDir });
  });
}

console.log("\n==> Build complete");

