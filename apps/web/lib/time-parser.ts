import type { TimeParseResult, TimeRange } from "@/types/activity";

const DATE_RE = /(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?/;
const DAY_RE = /(?<!\d)(\d{1,2})[号日]/;
const RECENT_DAYS_RE = /最近\s*(\d+|[一二两三四五六七八九十两〇零]+)?\s*[天日]/;
const RECENT_WEEKS_RE =
  /最近\s*(\d+|[一二两三四五六七八九十两〇零]+)?\s*(?:个)?\s*(?:周|星期|礼拜)/;
const RECENT_MONTHS_RE = /最近\s*(\d+|[一二两三四五六七八九十两〇零]+)?\s*(?:个)?\s*月/;
const DATE_RANGE_RE =
  /(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?\s*[到至~-]\s*(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?/;

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayRange(day: Date, label?: string): TimeRange {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);

  const end = new Date(day);
  end.setHours(23, 59, 59, 999);

  return {
    start,
    end,
    label: label || formatLocalDate(day),
  };
}

function applyDayPart(range: TimeRange, text: string): TimeRange {
  const start = new Date(range.start);
  const end = new Date(range.end);
  let suffix = "";

  if (text.includes("上午")) {
    start.setHours(0, 0, 0, 0);
    end.setHours(11, 59, 59, 999);
    suffix = "上午";
  } else if (text.includes("中午")) {
    start.setHours(11, 0, 0, 0);
    end.setHours(13, 59, 59, 999);
    suffix = "中午";
  } else if (text.includes("下午")) {
    start.setHours(12, 0, 0, 0);
    end.setHours(17, 59, 59, 999);
    suffix = "下午";
  } else if (text.includes("晚上") || text.includes("夜间")) {
    start.setHours(18, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    suffix = text.includes("夜间") ? "夜间" : "晚上";
  }

  if (!suffix) return range;
  return {
    start,
    end,
    label: `${range.label}${suffix}`,
  };
}

function parseChineseInteger(text: string): number | null {
  const normalized = text.replace(/两/g, "二").replace(/[〇零]/g, "零");
  if (!normalized) return null;
  const digitMap: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (!normalized.includes("十")) {
    let value = 0;
    for (const char of normalized) {
      const digit = digitMap[char];
      if (digit === undefined) return null;
      value = value * 10 + digit;
    }
    return value;
  }

  const [tensPart, onesPart = ""] = normalized.split("十");
  const tens = tensPart ? digitMap[tensPart] : 1;
  if (tens === undefined) return null;
  const ones = onesPart ? digitMap[onesPart] : 0;
  if (ones === undefined) return null;
  return tens * 10 + ones;
}

function parseRecentDaysValue(value: string | undefined, defaultRecentDays: number) {
  if (!value) return defaultRecentDays;
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  return parseChineseInteger(value) ?? defaultRecentDays;
}

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function endOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

export function parseTimeRange(text: string, now?: Date, defaultRecentDays = 7): TimeParseResult {
  const current = now || new Date();
  const normalized = text.trim();

  // 今天
  if (normalized.includes("今天")) {
    return { timeRange: applyDayPart(dayRange(current, "今天"), normalized), explicit: true };
  }

  // 昨天
  if (normalized.includes("昨天")) {
    const target = new Date(current);
    target.setDate(target.getDate() - 1);
    return { timeRange: applyDayPart(dayRange(target, "昨天"), normalized), explicit: true };
  }

  // 前天
  if (normalized.includes("前天")) {
    const target = new Date(current);
    target.setDate(target.getDate() - 2);
    return { timeRange: applyDayPart(dayRange(target, "前天"), normalized), explicit: true };
  }

  // 最近 N 天
  const recentMatch = normalized.match(RECENT_DAYS_RE);
  if (recentMatch) {
    const days = Math.max(1, Math.min(parseRecentDaysValue(recentMatch[1], defaultRecentDays), 31));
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

  // 最近 N 周
  const recentWeeksMatch = normalized.match(RECENT_WEEKS_RE);
  if (recentWeeksMatch) {
    const weeks = Math.max(1, Math.min(parseRecentDaysValue(recentWeeksMatch[1], 1), 12));
    const startDay = new Date(current);
    startDay.setDate(startDay.getDate() - weeks * 7 + 1);

    return {
      timeRange: {
        start: startOfDay(startDay),
        end: endOfDay(current),
        label: `最近${weeks}周`,
      },
      explicit: true,
    };
  }

  // 最近 N 个月
  const recentMonthsMatch = normalized.match(RECENT_MONTHS_RE);
  if (recentMonthsMatch) {
    const months = Math.max(1, Math.min(parseRecentDaysValue(recentMonthsMatch[1], 1), 12));
    const startDay = new Date(current);
    startDay.setMonth(startDay.getMonth() - months);
    startDay.setDate(startDay.getDate() + 1);

    return {
      timeRange: {
        start: startOfDay(startDay),
        end: endOfDay(current),
        label: `最近${months}个月`,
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
    const year1 = parseInt(rangeMatch[1] || String(current.getFullYear()), 10);
    const month1 = parseInt(rangeMatch[2], 10);
    const day1 = parseInt(rangeMatch[3], 10);
    const year2 = parseInt(rangeMatch[4] || String(current.getFullYear()), 10);
    const month2 = parseInt(rangeMatch[5], 10);
    const day2 = parseInt(rangeMatch[6], 10);

    const startDay = new Date(year1, month1 - 1, day1);
    const endDay = new Date(year2, month2 - 1, day2);

    return {
      timeRange: {
        start: new Date(startDay.setHours(0, 0, 0, 0)),
        end: new Date(endDay.setHours(23, 59, 59, 999)),
        label: `${formatLocalDate(startDay)}到${formatLocalDate(endDay)}`,
      },
      explicit: true,
    };
  }

  // 单个日期
  const dateMatch = normalized.match(DATE_RE);
  if (dateMatch) {
    const year = parseInt(dateMatch[1] || String(current.getFullYear()), 10);
    const month = parseInt(dateMatch[2], 10);
    const day = parseInt(dateMatch[3], 10);
    const target = new Date(year, month - 1, day);

    return {
      timeRange: applyDayPart(dayRange(target, formatLocalDate(target)), normalized),
      explicit: true,
    };
  }

  // 日
  const dayMatch = normalized.match(DAY_RE);
  if (dayMatch) {
    const day = parseInt(dayMatch[1], 10);
    const target = new Date(current.getFullYear(), current.getMonth(), day);

    return {
      timeRange: applyDayPart(dayRange(target, formatLocalDate(target)), normalized),
      explicit: true,
    };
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
