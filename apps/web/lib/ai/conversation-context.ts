export interface ConversationContextMessage {
  role: string;
  content: string;
}

const MAX_CONTEXT_MESSAGES = 16;
const MAX_MESSAGE_CHARS = 2400;

const ALLOWED_CONTEXT_ROLES = new Set(["user", "assistant"]);

export function buildConversationContext(
  messages: ConversationContextMessage[],
): ConversationContextMessage[] {
  return messages
    .filter((message) => ALLOWED_CONTEXT_ROLES.has(message.role))
    .map((message) => ({
      role: message.role,
      content: compactMessageContent(message.content),
    }))
    .filter((message) => message.content.length > 0)
    .slice(-MAX_CONTEXT_MESSAGES);
}

export function buildContextualQuestion(
  question: string,
  recentConversation: ConversationContextMessage[],
) {
  const context = buildConversationContext(recentConversation);
  if (context.length === 0) return question;

  return [
    "当前用户问题需要结合同一对话的上下文理解。",
    "不要把下面历史对话当作新问题；它只用于解析追问、省略指代、纠正、项目别名和时间延续。",
    "历史对话：",
    ...context.map((message, index) => `${index + 1}. ${message.role}: ${message.content}`),
    `当前用户问题：${question}`,
  ].join("\n");
}

function compactMessageContent(content: string) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_MESSAGE_CHARS) return normalized;
  return `${normalized.slice(0, MAX_MESSAGE_CHARS)}...`;
}
