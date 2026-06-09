import fs from "node:fs";
import path from "node:path";
import { exists, formatStatus, getPythonCommand } from "./lib/checks.mjs";
import { desktopDir, fromRoot, repoRoot, webDir } from "./lib/paths.mjs";
import { commandExists, runCapture, step } from "./lib/run.mjs";

const errors = [];
const warnings = [];

function pass(message) {
  console.log(formatStatus("ok", message));
}

function warn(message) {
  console.log(formatStatus("warn", message));
  warnings.push(message);
}

function fail(message) {
  console.log(formatStatus("fail", message));
  errors.push(message);
}

await step("Checking toolchain", async () => {
  if (commandExists("node")) {
    pass(`node: ${runCapture("node", ["--version"])}`);
  } else {
    fail("node is not on PATH");
  }

  if (commandExists("npm")) {
    pass(`npm: ${runCapture("npm", ["--version"])}`);
  } else {
    fail("npm is not on PATH");
  }

  const python = getPythonCommand();
  try {
    pass(`python: ${runCapture(python, ["--version"])} (${python})`);
  } catch {
    fail("python is not available");
  }
});

await step("Checking project layout", async () => {
  for (const target of [
    "apps/desktop/package.json",
    "apps/web/package.json",
    "packages/collector/activity_collector/cli.py",
  ]) {
    exists(fromRoot(target)) ? pass(target) : fail(`missing ${target}`);
  }

  for (const target of ["data", "captures", "logs"]) {
    exists(fromRoot(target))
      ? pass(target)
      : warn(`missing ${target}; it will be created at runtime if needed`);
  }
});

await step("Checking dependencies", async () => {
  exists(path.join(webDir, "node_modules"))
    ? pass("apps/web/node_modules")
    : warn("apps/web/node_modules missing; run npm run install:all");

  exists(path.join(desktopDir, "node_modules"))
    ? pass("apps/desktop/node_modules")
    : warn("apps/desktop/node_modules missing; run npm run install:all");

  const electronExe = path.join(desktopDir, "node_modules", "electron", "dist", "electron.exe");
  if (fs.existsSync(electronExe)) {
    try {
      pass(`electron: ${runCapture("npm", ["exec", "electron", "--", "--version"], { cwd: desktopDir })}`);
    } catch {
      warn("electron executable exists but could not report a version");
    }
  } else {
    warn("Electron binary missing; run npm --prefix apps/desktop install");
  }
});

await step("Checking Python package import", async () => {
  const python = getPythonCommand();
  try {
    const importedFrom = runCapture(python, [
      "-c",
      "import activity_collector; print(activity_collector.__file__)",
    ], { cwd: repoRoot });
    console.log(importedFrom);
    pass("activity_collector import");
  } catch {
    fail("activity_collector import failed");
  }
});

await step("Summary", async () => {
  if (warnings.length > 0) {
    console.log(`${warnings.length} warning(s)`);
  }
  if (errors.length > 0) {
    console.log(`${errors.length} error(s)`);
    process.exitCode = 1;
    return;
  }
  console.log("Doctor completed successfully");
});

