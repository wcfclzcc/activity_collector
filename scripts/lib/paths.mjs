import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const libDir = path.dirname(currentFile);

export const repoRoot = path.resolve(libDir, "../..");
export const appsDir = path.join(repoRoot, "apps");
export const desktopDir = path.join(appsDir, "desktop");
export const webDir = path.join(appsDir, "web");
export const collectorDir = path.join(repoRoot, "packages", "collector");
export const scriptsDir = path.join(repoRoot, "scripts");

export function fromRoot(...segments) {
  return path.join(repoRoot, ...segments);
}

export function relativeFromRoot(targetPath) {
  return path.relative(repoRoot, targetPath) || ".";
}

