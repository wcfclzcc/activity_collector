import { stepCountIs, streamText } from "ai";
import { nanoid } from "nanoid";
import { createMessage, updateConversation } from "@/lib/db/queries";
import { ActivityRepository, initDatabase } from "@/lib/repository";
import { formatLocalDateTime, LOCAL_TIME_ZONE, maybeFormatLocalDateTime } from "@/lib/time-format";
import { parseTimeRange } from "@/lib/time-parser";
import { createAiSdkTools } from "@/lib/tools";
import type { ToolContext } from "@/types/tools";
import { loadLlmConfig } from "./llm-config";
import { getModel } from "./models";
import { SYSTEM_PROMPT, USER_PROMPT_TEMPLATE } from "./prompts";

export interface AgentResult {
  response: Response;
  conversationId: string;
}

export async function runAgent(question: string, conversationId: string): Promise<AgentResult> {
  const captureRoot = process.env.CAPTURE_ROOT || "../captures";

  const db = initDatabase();

  const context: ToolContext = {
    db,
    captureRoot,
    now: new Date(),
    ranges: new Map(),
    profiles: new Map(),
    timelines: new Map(),
  };

  // 预解析时间范围
  const parsed = parseTimeRange(question, context.now, 7);
  const repository = new ActivityRepository(db);

  let preContext: string;
  try {
    const profile = repository.profile(parsed.timeRange);
    preContext = JSON.stringify({
      pre_resolved_range: {
        explicit: parsed.explicit,
        range: {
          start: formatLocalDateTime(parsed.timeRange.start),
          end: formatLocalDateTime(parsed.timeRange.end),
          label: parsed.timeRange.label,
          timezone: LOCAL_TIME_ZONE,
        },
        profile: {
          date_label: profile.dateLabel,
          data_coverage: {
            start: maybeFormatLocalDateTime(profile.start),
            end: maybeFormatLocalDateTime(profile.end),
            timezone: LOCAL_TIME_ZONE,
          },
          raw_events: profile.rawEvents,
          interaction_events: profile.interactionEvents,
          frames: profile.frames,
        },
      },
    });
  } catch (e) {
    preContext = JSON.stringify({ pre_resolved_range: { error: String(e) } });
  }

  // 准备消息
  const userContent = USER_PROMPT_TEMPLATE.replace("{question}", question).replace(
    "{pre_context}",
    preContext,
  );

  const llmConfig = loadLlmConfig();
  const model = getModel(undefined, llmConfig);
  const tools = createAiSdkTools(context);

  // 使用 streamText 并在 onFinish 中保存回复
  const result = streamText({
    model,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
    temperature: llmConfig.temperature,
    timeout: llmConfig.timeout_sec * 1000,
    stopWhen: stepCountIs(llmConfig.max_tool_rounds),
    tools,
    onFinish: async ({ text }) => {
      // 流结束后保存 AI 回复到数据库
      if (text) {
        try {
          await createMessage(nanoid(), conversationId, "assistant", "answer", text);
          await updateConversation(conversationId, { status: "completed", answer: text });
        } catch (e) {
          console.error("[Agent] 保存回复失败:", e);
        }
      }
    },
  });

  // 使用 toUIMessageStreamResponse 返回（和 chatbot 一致）
  const response = result.toUIMessageStreamResponse();

  return {
    response,
    conversationId,
  };
}
