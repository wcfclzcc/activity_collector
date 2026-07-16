import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { convertUiMessages } from "../convert-ui-messages";
import { isReasoningMessageType, Messages } from "../messages";

describe("chat message planning summaries", () => {
  it("renders planning and verification message types as reasoning summaries", () => {
    expect(isReasoningMessageType("plan")).toBe(true);
    expect(isReasoningMessageType("verification")).toBe(true);
    expect(isReasoningMessageType("answer")).toBe(false);
  });

  it("keeps planning and verification summaries in the rendered message stream", () => {
    const html = renderToStaticMarkup(
      <Messages
        messages={[
          {
            id: "plan",
            role: "assistant",
            type: "plan",
            content: "### 分析计划\n- 路线：custom",
            isStreaming: true,
          },
          {
            id: "verification",
            role: "assistant",
            type: "verification",
            content: "### 证据检查\n- 状态：passed",
            isStreaming: true,
          },
        ]}
      />,
    );

    expect(html).toContain("分析计划");
    expect(html).toContain("证据检查");
  });

  it("merges tool input and output parts into one display message with a unique id", () => {
    const converted = convertUiMessages([
      {
        id: "assistant-1",
        role: "assistant",
        parts: [
          {
            type: "tool-resolve_time_range",
            toolCallId: "resolve_range",
            state: "input-available",
            input: { question: "最近一个月" },
          },
          {
            type: "tool-resolve_time_range",
            toolCallId: "resolve_range",
            state: "output-available",
            output: { range_id: "range_1" },
          },
        ],
      },
    ] as never);

    expect(converted).toHaveLength(1);
    expect(converted[0].id).toBe("assistant-1-resolve_range");
    expect(converted[0].toolInput).toEqual({ question: "最近一个月" });
    expect(converted[0].toolOutput).toEqual({ range_id: "range_1" });
  });
});
