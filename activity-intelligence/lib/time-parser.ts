import type { TimeRange, TimeParseResult } from "@/types/activity";

const DATE_RE = /(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?/;
const DAY_RE = /(?<!\d)(\d{1,2})[号日]/;
const RECENT_DAYS_RE = /最近(\d+)?[天日]/;
const DATE_RANGE_RE =
  /(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?\s*[到至~-]\s*(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?/;

function dayRange(day: Date, label?: string): TimeRange {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);

  const end = new Date(day);
  end.setHours(23, 59, 59, 999);

  return {
    start,
    end,
    label: label || day.toISOString().split("T")[0],
  };
}

export function parseTimeRange(
  text: string,
  now?: Date,
  defaultRecentDays = 7
): TimeParseResult {
  const current = now || new Date();
  const normalized = text.trim();

  // 今天
  if (normalized.includes("今天")) {
    return { timeRange: dayRange(current, "今天"), explicit: true };
  }

  // 昨天
  if (normalized.includes("昨天")) {
    const target = new Date(current);
    target.setDate(target.getDate() - 1);
    return { timeRange: dayRange(target, "昨天"), explicit: true };
  }

  // 前天
  if (normalized.includes("前天")) {
    const target = new Date(current);
    target.setDate(target.getDate() - 2);
    return { timeRange: dayRange(target, "前天"), explicit: true };
  }

  // 最近 N 天
  const recentMatch = normalized.match(RECENT_DAYS_RE);
  if (recentMatch) {
    const days = Math.max(1, Math.min(parseInt(recentMatch[1] || String(defaultRecentDays)), 31));
    const startDay = new Date(current);
    startDay.setDate(startDay.getDate() - days + 1);

    return {
      timeRange: {
        start: new Date(startDay.setHours(0, 0, 0, 0)),
        end: new Date(current.setHours(23, 59, 59, 999)),
        label: `最近${days}天`,
      },
      explicit: true,
    };
  }

  // 本周
  if (normalized.includes("这周") || normalized.includes("本周")) {
    const startDay = new Date(current);
    startDay.setDate(startDay.getDate() - startDay.getDay());

    return {
      timeRange: {
        start: new Date(startDay.setHours(0, 0, 0, 0)),
        end: new Date(current.setHours(23, 59, 59, 999)),
        label: "本周",
      },
      explicit: true,
    };
  }

  // 日期范围
  const rangeMatch = normalized.match(DATE_RANGE_RE);
  if (rangeMatch) {
    const year1 = parseInt(rangeMatch[1] || String(current.getFullYear()));
    const month1 = parseInt(rangeMatch[2]);
    const day1 = parseInt(rangeMatch[3]);
    const year2 = parseInt(rangeMatch[4] || String(current.getFullYear()));
    const month2 = parseInt(rangeMatch[5]);
    const day2 = parseInt(rangeMatch[6]);

    const startDay = new Date(year1, month1 - 1, day1);
    const endDay = new Date(year2, month2 - 1, day2);

    return {
      timeRange: {
        start: new Date(startDay.setHours(0, 0, 0, 0)),
        end: new Date(endDay.setHours(23, 59, 59, 999)),
        label: `${startDay.toISOString().split("T")[0]}到${endDay.toISOString().split("T")[0]}`,
      },
      explicit: true,
    };
  }

  // 单个日期
  const dateMatch = normalized.match(DATE_RE);
  if (dateMatch) {
    const year = parseInt(dateMatch[1] || String(current.getFullYear()));
    const month = parseInt(dateMatch[2]);
    const day = parseInt(dateMatch[3]);
    const target = new Date(year, month - 1, day);

    return { timeRange: dayRange(target, target.toISOString().split("T")[0]), explicit: true };
  }

  // 日
  const dayMatch = normalized.match(DAY_RE);
  if (dayMatch) {
    const day = parseInt(dayMatch[1]);
    const target = new Date(current.getFullYear(), current.getMonth(), day);

    return { timeRange: dayRange(target, target.toISOString().split("T")[0]), explicit: true };
  }

  // 默认最近 N 天
  const startDay = new Date(current);
  startDay.setDate(startDay.getDate() - defaultRecentDays + 1);

  return {
    timeRange: {
      start: new Date(startDay.setHours(0, 0, 0, 0)),
      end: new Date(current.setHours(23, 59, 59, 999)),
      label: `默认最近${defaultRecentDays}天`,
    },
    explicit: false,
  };
}
