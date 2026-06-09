import { createOpenAI } from "@ai-sdk/openai";
import { type LlmConfig, loadLlmConfig } from "./llm-config";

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
