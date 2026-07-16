import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, formatLocalTime } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const reconstructWorkSessionSchema: ToolDefinition = {
  name: "reconstructWorkSession",
  description: "还原一段连续工作过程，适合生成技术博客或排查记录。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      query: { type: "string", description: "主题关键词" },
      include_browser: { type: "boolean", default: true },
      include_code: { type: "boolean", default: true },
    },
    required: ["range_id"],
  },
};

export function reconstructWorkSession(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const query = String(args.query || "");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const keywords = query ? query.split(/\s+/).filter(Boolean) : [];
  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, {
    minDurationSeconds: 5,
    topicKeywords: keywords,
    limit: 5000,
  });

  const sessions: Array<{
    start: string;
    end: string;
    problem: string;
    background: string;
    timeline: string[];
    key_findings: string[];
    solution: string;
    remaining_issues: string[];
  }> = [];

  let currentSession: typeof segments = [];
  let lastEnd: Date | null = null;

  for (const seg of segments) {
    if (lastEnd && seg.start.getTime() - lastEnd.getTime() > 30 * 60 * 1000) {
      if (currentSession.length > 0) {
        sessions.push(buildSession(currentSession, query));
      }
      currentSession = [seg];
    } else {
      currentSession.push(seg);
    }
    lastEnd = seg.end;
  }

  if (currentSession.length > 0) {
    sessions.push(buildSession(currentSession, query));
  }

  return { range_id: rangeId, sessions };
}

function buildSession(
  segments: Array<{
    start: Date;
    end: Date;
    processName: string;
    windowTitle: string;
    durationSeconds: number;
  }>,
  query: string,
) {
  return {
    start: formatLocalDateTime(segments[0].start),
    end: formatLocalDateTime(segments[segments.length - 1].end),
    problem: query || "未指定主题",
    background: `包含 ${segments.length} 个活动片段`,
    timeline: segments.map(
      (s) => `${formatLocalTime(s.start)} ${s.processName}: ${s.windowTitle.substring(0, 50)}`,
    ),
    key_findings: [],
    solution: "",
    remaining_issues: [],
  };
}
