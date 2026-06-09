import { removeIfExists } from "./lib/checks.mjs";
import { relativeFromRoot } from "./lib/paths.mjs";
import { step } from "./lib/run.mjs";

const args = new Set(process.argv.slice(2));
const includeDeps = args.has("--deps");
const includeLegacy = args.has("--legacy");

const targets = [
  "apps/web/.next",
  "apps/web/tsconfig.tsbuildinfo",
  "apps/desktop/dist",
  "apps/desktop/release",
  "apps/desktop/out",
];

if (includeDeps) {
  targets.push("apps/web/node_modules", "apps/desktop/node_modules");
}

if (includeLegacy) {
  targets.push("activity-intelligence", "electron-app-fresh");
}

for (const target of targets) {
  await step(`Removing ${target}`, async () => {
    const removed = removeIfExists(target);
    if (!removed) {
      console.log(`skip ${relativeFromRoot(target)} (not found)`);
    }
  });
}

console.log("\n==> Clean complete");

