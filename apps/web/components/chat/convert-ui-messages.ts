import type { UIMessage } from "ai";

export interface ChatDisplayMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  type:
    | "thinking"
    | "planning"
    | "plan"
    | "plan_step"
    | "tool_call"
    | "tool_result"
    | "synthesis"
    | "verification"
    | "answer";
  content: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: Record<string, unknown>;
  isStreaming?: boolean;
}

type ChatMessagePart = {
  type: string;
  text?: string;
  state?: string;
  output?: Record<string, unknown>;
  input?: Record<string, unknown>;
  toolCallId?: string;
  toolName?: string;
};

function textFromParts(parts: UIMessage["parts"] | undefined) {
  return (
    parts
      ?.filter((part) => part.type === "text")
      .map((part) => ("text" in part ? part.text : ""))
      .join("") ?? ""
  );
}

export function convertUiMessages(messages: UIMessage[]): ChatDisplayMessage[] {
  const result: ChatDisplayMessage[] = [];

  for (const message of messages) {
    if (message.role === "user") {
      result.push({
        id: message.id,
        role: "user",
        type: "thinking",
        content: textFromParts(message.parts),
      });
      continue;
    }

    if (message.role !== "assistant") continue;

    const toolMessages = new Map<string, ChatDisplayMessage>();
    for (const part of message.parts || []) {
      const partAny = part as ChatMessagePart;
      const partType = partAny.type;

      if (partType === "step-start") continue;

      if (partType.startsWith("tool-")) {
        const toolName = partAny.toolName || partType.replace("tool-", "");
        const toolCallId = partAny.toolCallId || `${message.id}-${toolName}`;
        const id = `${message.id}-${toolCallId}`;
        const existing = toolMessages.get(id);
        const displayMessage =
          existing ??
          ({
            id,
            role: "assistant",
            type: "tool_call",
            content: `调用工具: ${toolName}`,
            toolName,
            isStreaming: false,
          } satisfies ChatDisplayMessage);

        if (partAny.input) {
          displayMessage.toolInput = partAny.input;
        }
        if (partAny.state === "output-available" && partAny.output) {
          displayMessage.toolOutput = partAny.output;
        }
        displayMessage.isStreaming = partAny.state === "running";

        if (!existing) {
          toolMessages.set(id, displayMessage);
          result.push(displayMessage);
        }
        continue;
      }

      if (partType === "text") {
        const text = partAny.text || "";
        if (text.trim()) {
          result.push({
            id: `${message.id}-text`,
            role: "assistant",
            type: "answer",
            content: text,
          });
        }
      }
    }
  }

  return result;
}
