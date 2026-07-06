import { generateText } from "ai";
import { loadLlmConfig } from "../lib/ai/llm-config";
import { getLlmTimeout, getModel } from "../lib/ai/models";
import { loadProjectEnvConfig } from "../lib/runtime-config";

loadProjectEnvConfig();

async function main() {
  const config = loadLlmConfig();
  console.log(
    JSON.stringify(
      {
        provider: config.provider,
        model: config.model,
        baseUrl: config.base_url,
        hasApiKey: config.api_key.length > 0,
      },
      null,
      2,
    ),
  );

  const result = await generateText({
    model: getModel(undefined, config),
    maxOutputTokens: 64,
    timeout: getLlmTimeout(config),
    prompt: "用一句中文回答：LLM 连接是否可用？",
  });

  const text = result.text.trim();
  if (!text) throw new Error("LLM returned empty text");
  console.log(`LLM_OK ${text}`);
}

main().catch((error) => {
  console.error("LLM_CHECK_FAILED");
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
