import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "./paths.mjs";

export function exists(targetPath) {
  return fs.existsSync(targetPath);
}

export function assertInRepo(targetPath) {
  const fullPath = path.resolve(repoRoot, targetPath);
  const relative = path.relative(repoRoot, fullPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Refusing to operate outside repository: ${fullPath}`);
  }
  return fullPath;
}

export function removeIfExists(targetPath) {
  const fullPath = assertInRepo(targetPath);
  if (!fs.existsSync(fullPath)) {
    return false;
  }
  fs.rmSync(fullPath, { recursive: true, force: true });
  return true;
}

export function getPythonCommand() {
  const venvPython = path.join(repoRoot, ".venv", "Scripts", "python.exe");
  if (fs.existsSync(venvPython)) {
    return venvPython;
  }
  return "python";
}

export function formatStatus(label, message) {
  return `[${label.padEnd(4)}] ${message}`;
}

