import { createOpenAI } from "@ai-sdk/openai";
import { type LlmConfig, loadLlmConfig } from "./llm-config";

const REASONING_MODEL_PATTERN = /^(gpt-5|o[1-9]|o\d)/i;

export function getOpenAI(config: LlmConfig = loadLlmConfig()) {
  if (!config.api_key) {
    throw new Error("LLM API key is not configured. Open Settings > LLM analysis parameters.");
  }

  return createOpenAI({
    apiKey: config.api_key,
    baseURL: config.base_url,
  });
}

export function getModel(modelId?: string, config: LlmConfig = loadLlmConfig()) {
  const openai = getOpenAI(config);
  return openai.chat(modelId || config.model);
}

export function getLlmConfig() {
  return loadLlmConfig();
}

export function getLlmTimeout(config: LlmConfig) {
  return { totalMs: config.timeout_sec * 1000 };
}

export function isReasoningModel(modelId: string) {
  return REASONING_MODEL_PATTERN.test(modelId.trim());
}

export function supportsTemperature(config: LlmConfig = loadLlmConfig()) {
  return !isReasoningModel(config.model);
}
