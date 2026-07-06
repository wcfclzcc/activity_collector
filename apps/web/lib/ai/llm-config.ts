import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { AnalysisPermissions } from "@/types/tools";

export interface LlmConfig {
  api_key: string;
  model: string;
  base_url: string;
  provider: string;
  timeout_sec: number;
  temperature: number;
  max_tool_rounds: number;
  permissions: AnalysisPermissions;
}

export const DEFAULT_ANALYSIS_PERMISSIONS: AnalysisPermissions = {
  ocr: {
    enabled: true,
    allowSensitiveApps: true,
    deniedAppPatterns: [],
  },
  tools: {
    screenshotEvidence: true,
    browserContext: true,
    devContext: true,
    interactionText: true,
  },
};

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  api_key: "",
  model: "gpt-5.5",
  base_url: "https://socheap.ai/v1",
  provider: "openai_compatible",
  timeout_sec: 180,
  temperature: 0.2,
  max_tool_rounds: 30,
  permissions: DEFAULT_ANALYSIS_PERMISSIONS,
};

function appDataRoot() {
  const appData = process.env.APPDATA;
  if (appData) return appData;

  const userProfile = process.env.USERPROFILE;
  if (userProfile) return path.join(userProfile, "AppData", "Roaming");

  return path.join(os.homedir(), ".activity-intelligence");
}

export function getLlmConfigPath() {
  return path.join(appDataRoot(), "activity-intelligence", "llm.config.json");
}

function boundedNumber(value: unknown, defaultValue: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.min(max, Math.max(min, parsed));
}

function boundedInteger(value: unknown, defaultValue: number, min: number, max: number) {
  return Math.round(boundedNumber(value, defaultValue, min, max));
}

export function normalizeLlmConfig(input: Partial<LlmConfig>): LlmConfig {
  const merged = { ...DEFAULT_LLM_CONFIG, ...input };
  return {
    api_key: String(merged.api_key ?? "").trim(),
    model: String(merged.model || DEFAULT_LLM_CONFIG.model).trim(),
    base_url: String(merged.base_url || DEFAULT_LLM_CONFIG.base_url).trim(),
    provider: String(merged.provider || DEFAULT_LLM_CONFIG.provider).trim(),
    timeout_sec: boundedInteger(merged.timeout_sec, DEFAULT_LLM_CONFIG.timeout_sec, 10, 300),
    temperature: boundedNumber(merged.temperature, DEFAULT_LLM_CONFIG.temperature, 0, 2),
    max_tool_rounds: boundedInteger(
      merged.max_tool_rounds,
      DEFAULT_LLM_CONFIG.max_tool_rounds,
      1,
      100,
    ),
    permissions: normalizePermissions(merged.permissions),
  };
}

function normalizePermissions(input: unknown): AnalysisPermissions {
  const record = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const ocr =
    record.ocr && typeof record.ocr === "object" ? (record.ocr as Record<string, unknown>) : {};
  const tools =
    record.tools && typeof record.tools === "object"
      ? (record.tools as Record<string, unknown>)
      : {};

  return {
    ocr: {
      enabled:
        typeof ocr.enabled === "boolean" ? ocr.enabled : DEFAULT_LLM_CONFIG.permissions.ocr.enabled,
      allowSensitiveApps:
        typeof ocr.allowSensitiveApps === "boolean"
          ? ocr.allowSensitiveApps
          : DEFAULT_LLM_CONFIG.permissions.ocr.allowSensitiveApps,
      deniedAppPatterns: Array.isArray(ocr.deniedAppPatterns)
        ? ocr.deniedAppPatterns
            .map(String)
            .map((item) => item.trim())
            .filter(Boolean)
        : DEFAULT_LLM_CONFIG.permissions.ocr.deniedAppPatterns,
    },
    tools: {
      screenshotEvidence:
        typeof tools.screenshotEvidence === "boolean"
          ? tools.screenshotEvidence
          : DEFAULT_LLM_CONFIG.permissions.tools.screenshotEvidence,
      browserContext:
        typeof tools.browserContext === "boolean"
          ? tools.browserContext
          : DEFAULT_LLM_CONFIG.permissions.tools.browserContext,
      devContext:
        typeof tools.devContext === "boolean"
          ? tools.devContext
          : DEFAULT_LLM_CONFIG.permissions.tools.devContext,
      interactionText:
        typeof tools.interactionText === "boolean"
          ? tools.interactionText
          : DEFAULT_LLM_CONFIG.permissions.tools.interactionText,
    },
  };
}

export function loadLlmConfig(): LlmConfig {
  const configPath = getLlmConfigPath();
  if (!fs.existsSync(configPath)) {
    const config = normalizeLlmConfig({});
    saveLlmConfig(config);
    return config;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    if (parsed && typeof parsed === "object") {
      return normalizeLlmConfig(parsed as Partial<LlmConfig>);
    }
    throw new Error(`LLM config file must contain an object: ${configPath}`);
  } catch (error) {
    throw new Error(
      `Failed to load LLM config from ${configPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export function saveLlmConfig(input: Partial<LlmConfig>): LlmConfig {
  const config = normalizeLlmConfig(input);
  const configPath = getLlmConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf-8");
  return config;
}
