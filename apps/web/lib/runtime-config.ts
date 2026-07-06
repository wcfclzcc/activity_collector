import fs from "node:fs";
import path from "node:path";

function candidateEnvFiles() {
  return [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "apps/web/.env.local"),
    path.resolve(process.cwd(), "apps/web/.env"),
  ];
}

function parseEnvLine(line: string) {
  const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)\s*$/);
  if (!match) return null;
  let value = match[2];
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return { name: match[1], value };
}

export function loadProjectEnvConfig() {
  for (const filePath of candidateEnvFiles()) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf-8").split(/\r?\n/);
    for (const line of lines) {
      const parsed = parseEnvLine(line);
      if (!parsed || process.env[parsed.name] !== undefined) continue;
      process.env[parsed.name] = parsed.value;
    }
  }
}

export function requireEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} is required. Configure it explicitly before running activity analysis.`,
    );
  }
  return value;
}

export function requireExistingFileEnv(name: string) {
  const filePath = path.resolve(requireEnv(name));
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`${name} does not point to an existing file: ${filePath}`);
  }
  return filePath;
}

export function requireExistingDirectoryEnv(name: string) {
  const dirPath = path.resolve(requireEnv(name));
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    throw new Error(`${name} does not point to an existing directory: ${dirPath}`);
  }
  return dirPath;
}
