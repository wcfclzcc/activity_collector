import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LLM_CONFIG,
  getLlmConfigPath,
  loadLlmConfig,
  normalizeLlmConfig,
  saveLlmConfig,
} from "../llm-config";

const ENV_NAMES = [
  "APPDATA",
  "ACTIVITY_LLM_API_KEY",
  "ACTIVITY_LLM_MODEL",
  "ACTIVITY_LLM_BASE_URL",
  "ACTIVITY_LLM_PROVIDER",
  "ACTIVITY_LLM_TIMEOUT_SEC",
  "ACTIVITY_LLM_TEMPERATURE",
  "ACTIVITY_LLM_MAX_TOOL_ROUNDS",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_MODEL",
  "AI_MODEL",
  "DEFAULT_MODEL",
] as const;

const originalEnv = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]));
let tempAppData: string | null = null;

beforeEach(() => {
  tempAppData = fs.mkdtempSync(path.join(os.tmpdir(), "activity-llm-config-"));
  process.env.APPDATA = tempAppData;
  for (const name of ENV_NAMES) {
    if (name !== "APPDATA") {
      delete process.env[name];
    }
  }
});

afterEach(() => {
  for (const name of ENV_NAMES) {
    const original = originalEnv[name];
    if (original === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = original;
    }
  }
  if (tempAppData) {
    fs.rmSync(tempAppData, { recursive: true, force: true });
    tempAppData = null;
  }
});

describe("llm config", () => {
  it("normalizes persisted config values", () => {
    const config = normalizeLlmConfig({
      api_key: " key ",
      model: " model-x ",
      base_url: " https://example.test/v1 ",
      timeout_sec: 999,
      temperature: 9,
      max_tool_rounds: 0,
    });

    expect(config.api_key).toBe("key");
    expect(config.model).toBe("model-x");
    expect(config.base_url).toBe("https://example.test/v1");
    expect(config.timeout_sec).toBe(300);
    expect(config.temperature).toBe(2);
    expect(config.max_tool_rounds).toBe(1);
    expect(config.permissions.ocr.enabled).toBe(true);
    expect(config.permissions.ocr.allowSensitiveApps).toBe(true);
  });

  it("normalizes analysis permissions with maximum access defaults", () => {
    const config = normalizeLlmConfig({
      permissions: {
        ocr: {
          enabled: false,
          allowSensitiveApps: false,
          deniedAppPatterns: [" WeChat ", "", "bank"],
        },
        tools: {
          screenshotEvidence: false,
          browserContext: true,
          devContext: false,
          interactionText: true,
        },
      },
    });

    expect(config.permissions).toEqual({
      ocr: {
        enabled: false,
        allowSensitiveApps: false,
        deniedAppPatterns: ["WeChat", "bank"],
      },
      tools: {
        screenshotEvidence: false,
        browserContext: true,
        devContext: false,
        interactionText: true,
      },
    });
  });

  it("does not read LLM environment aliases for first-run config", () => {
    process.env.OPENAI_API_KEY = "openai-key";
    process.env.OPENAI_BASE_URL = "https://openai.example/v1";
    process.env.OPENAI_MODEL = "openai-model";
    process.env.ACTIVITY_LLM_API_KEY = "explicit-key";
    process.env.ACTIVITY_LLM_MODEL = "explicit-model";
    process.env.ACTIVITY_LLM_BASE_URL = "https://explicit.example/v1";
    process.env.ACTIVITY_LLM_TIMEOUT_SEC = "45";
    process.env.ACTIVITY_LLM_TEMPERATURE = "0.4";
    process.env.ACTIVITY_LLM_MAX_TOOL_ROUNDS = "12";

    const config = loadLlmConfig();

    expect(config).toMatchObject(DEFAULT_LLM_CONFIG);
    expect(JSON.parse(fs.readFileSync(getLlmConfigPath(), "utf-8"))).toMatchObject({
      api_key: "",
      model: "gpt-5.5",
      base_url: "https://socheap.ai/v1",
    });
  });

  it("keeps persisted settings when environment aliases are stale", () => {
    const saved = saveLlmConfig({
      api_key: "saved-key",
      model: "saved-model",
      base_url: "https://saved.example/v1",
    });

    process.env.OPENAI_API_KEY = "stale-openai-key";
    process.env.OPENAI_BASE_URL = "https://stale.example/v1";
    process.env.OPENAI_MODEL = "stale-openai-model";

    expect(saved.api_key).toBe("saved-key");
    expect(loadLlmConfig()).toMatchObject({
      api_key: "saved-key",
      model: "saved-model",
      base_url: "https://saved.example/v1",
    });
  });
});
