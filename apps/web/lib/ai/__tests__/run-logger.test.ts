import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createAgentRunLogger } from "../run-logger";

let tempRoot: string | undefined;
const originalElectronUserData = process.env.ELECTRON_USER_DATA;

afterEach(() => {
  process.env.ELECTRON_USER_DATA = originalElectronUserData;
  if (tempRoot) {
    fs.rmSync(tempRoot, { recursive: true, force: true });
    tempRoot = undefined;
  }
});

describe("agent run logger", () => {
  it("writes per-run jsonl logs and redacts secrets", () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agent-run-logs-"));
    process.env.ELECTRON_USER_DATA = tempRoot;

    const logger = createAgentRunLogger("conversation-1");
    logger.info("agent:config", {
      api_key: "sk-secret",
      token: "session-token",
      timeoutSec: 180,
    });
    logger.error("agent:error", new Error("boom"), { stage: "synthesizer" });

    const content = fs.readFileSync(logger.logPath, "utf-8");
    const lines = content
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

    expect(logger.logPath).toContain(path.join(tempRoot, "logs", "agent-runs"));
    expect(lines).toHaveLength(2);
    expect(lines[0].event).toBe("agent:config");
    expect(lines[0].data.api_key).toBe("[redacted]");
    expect(lines[0].data.token).toBe("[redacted]");
    expect(content).not.toContain("sk-secret");
    expect(content).not.toContain("session-token");
    expect(lines[1].error.message).toBe("boom");
  });
});
