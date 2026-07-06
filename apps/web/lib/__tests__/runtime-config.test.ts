import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { requireEnv, requireExistingDirectoryEnv, requireExistingFileEnv } from "../runtime-config";

const ENV_NAMES = ["TEST_REQUIRED_ENV", "TEST_FILE_ENV", "TEST_DIR_ENV"] as const;
const originalEnv = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]));

afterEach(() => {
  for (const name of ENV_NAMES) {
    const original = originalEnv[name];
    if (original === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = original;
    }
  }
});

describe("runtime config", () => {
  it("throws when a required env var is not configured", () => {
    delete process.env.TEST_REQUIRED_ENV;

    expect(() => requireEnv("TEST_REQUIRED_ENV")).toThrow("TEST_REQUIRED_ENV is required");
  });

  it("requires configured files and directories to exist", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "activity-runtime-config-"));
    const filePath = path.join(tempDir, "activity.sqlite");
    fs.writeFileSync(filePath, "");

    process.env.TEST_FILE_ENV = filePath;
    process.env.TEST_DIR_ENV = tempDir;

    expect(requireExistingFileEnv("TEST_FILE_ENV")).toBe(filePath);
    expect(requireExistingDirectoryEnv("TEST_DIR_ENV")).toBe(tempDir);
  });
});
