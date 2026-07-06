export interface Conversation {
  id: string;
  question: string;
  answer: string | null;
  intent: string | null;
  timeRangeStart: string | null;
  timeRangeEnd: string | null;
  toolCallsCount: number;
  status: "pending" | "completed" | "failed";
  createdAt: Date;
  updatedAt: Date | null;
}

export interface Message {
  id: string;
  conversationId: string;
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
  toolName: string | null;
  toolInput: Record<string, unknown> | null;
  toolOutput: Record<string, unknown> | null;
  createdAt: Date;
}

export interface ConversationWithMessages extends Conversation {
  messages: Message[];
}

export interface ConversationPreview {
  id: string;
  question: string;
  answerPreview: string | null;
  status: Conversation["status"];
  toolCallsCount: number;
  createdAt: Date;
}
