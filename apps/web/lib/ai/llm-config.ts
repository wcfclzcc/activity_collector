import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface LlmConfig {
  api_key: string;
  model: string;
  base_url: string;
  provider: string;
  timeout_sec: number;
  temperature: number;
  max_tool_rounds: number;
}

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  api_key: "",
  model: "gpt-5.5",
  base_url: "https://socheap.ai/v1",
  provider: "openai_compatible",
  timeout_sec: 60,
  temperature: 0.2,
  max_tool_rounds: 30,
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
  } catch (error) {
    console.error("[LLM Config] Failed to load config:", error);
  }

  return normalizeLlmConfig({});
}

export function saveLlmConfig(input: Partial<LlmConfig>): LlmConfig {
  const config = normalizeLlmConfig(input);
  const configPath = getLlmConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf-8");
  return config;
}
