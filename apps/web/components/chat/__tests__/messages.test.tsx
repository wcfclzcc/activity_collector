import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
});
