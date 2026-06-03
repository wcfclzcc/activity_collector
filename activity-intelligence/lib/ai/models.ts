import { createOpenAI } from "@ai-sdk/openai";

export const DEFAULT_MODEL = process.env.DEFAULT_MODEL || "gpt-5.5";

export function getOpenAI() {
  const apiKey = process.env.SOCHERP_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("SOCHERP_API_KEY or OPENAI_API_KEY is not set");
  }

  const baseURL = "https://socheap.ai/v1";

  console.log("[Models] 配置信息:", {
    apiKey: apiKey ? `${apiKey.substring(0, 10)}...` : "未设置",
    baseURL,
    defaultModel: DEFAULT_MODEL,
  });

  return createOpenAI({
    apiKey,
    baseURL,
  });
}

export function getModel(modelId?: string) {
  const openai = getOpenAI();
  const model = modelId || DEFAULT_MODEL;
  console.log("[Models] 获取模型:", model);
  // 使用 .chat() 方法调用 Chat Completions API（socheap.ai 兼容此格式）
  return openai.chat(model);
}
