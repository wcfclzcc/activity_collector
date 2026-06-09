import type Database from "better-sqlite3";
import { getRawDb } from "./db";
import type {
  TimeRange,
  DataProfile,
  WindowAggregate,
  TimelineSegment,
  Frame,
  Evidence,
} from "@/types/activity";

// 生成本地时间字符串（不带时区后缀），与 activity_collector 存储格式一致
function toLocalISOString(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, -1);
}

// 初始化数据库连接（复用 db/index.ts 的连接）
export function initDatabase(): Database.Database {
  return getRawDb();
}

export class ActivityRepository {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ============ 数据概览 ============

  profile(range: TimeRange): DataProfile {
    const start = toLocalISOString(range.start);
    const end = toLocalISOString(range.end);

    const rawEvents = this.db
      .prepare("SELECT COUNT(*) as count FROM raw_events WHERE ts_start >= ? AND ts_start <= ?")
      .get(start, end) as { count: number };

    const interactionEvents = this.db
      .prepare("SELECT COUNT(*) as count FROM interaction_events WHERE ts >= ? AND ts <= ?")
      .get(start, end) as { count: number };

    const frames = this.db
      .prepare("SELECT COUNT(*) as count FROM frames WHERE ts >= ? AND ts <= ?")
      .get(start, end) as { count: number };

    const firstEvent = this.db
      .prepare("SELECT MIN(ts_start) as ts FROM raw_events WHERE ts_start >= ? AND ts_start <= ?")
      .get(start, end) as { ts: string | null };

    const lastEvent = this.db
      .prepare("SELECT MAX(ts_start) as ts FROM raw_events WHERE ts_start >= ? AND ts_start <= ?")
      .get(start, end) as { ts: string | null };

    return {
      dateLabel: range.label,
      start: firstEvent.ts ? new Date(firstEvent.ts) : null,
      end: lastEvent.ts ? new Date(lastEvent.ts) : null,
      rawEvents: rawEvents.count || 0,
      interactionEvents: interactionEvents.count || 0,
      frames: frames.count || 0,
    };
  }

  // ============ 窗口聚合 ============

  aggregateWindows(range: TimeRange, limit = 20): WindowAggregate[] {
    const start = toLocalISOString(range.start);
    const end = toLocalISOString(range.end);

    const rows = this.db
      .prepare(
        `
        SELECT
          process_name,
          window_title,
          MIN(ts_start) as first_seen,
          MAX(ts_start) as last_seen,
          COUNT(*) as event_count
        FROM raw_events
        WHERE ts_start >= ? AND ts_start <= ?
          AND process_name IS NOT NULL
        GROUP BY process_name, window_title
        ORDER BY event_count DESC
        LIMIT ?
        `
      )
      .all(start, end, limit) as Array<{
        process_name: string;
        window_title: string;
        first_seen: string;
        last_seen: string;
        event_count: number;
      }>;

    return rows.map((row) => ({
      processName: row.process_name,
      windowTitle: row.window_title,
      firstSeen: new Date(row.first_seen),
      lastSeen: new Date(row.last_seen),
      durationSeconds: Math.round(
        (new Date(row.last_seen).getTime() - new Date(row.first_seen).getTime()) / 1000
      ),
      eventCount: row.event_count,
      keyboardEvents: 0,
      mouseEvents: 0,
    }));
  }

  // ============ 时间线构建 ============

  buildTimeline(
    range: TimeRange,
    options: {
      minDurationSeconds?: number;
      topicKeywords?: string[];
      limit?: number;
    } = {}
  ): TimelineSegment[] {
    const { minDurationSeconds = 10, topicKeywords = [], limit = 80 } = options;
    const start = toLocalISOString(range.start);
    const end = toLocalISOString(range.end);

    let query = `
      SELECT
        process_name,
        window_title,
        MIN(ts_start) as seg_start,
        MAX(ts_start) as seg_end,
        COUNT(*) as event_count
      FROM raw_events
      WHERE ts_start >= ? AND ts_start <= ?
        AND process_name IS NOT NULL
    `;

    const params: (string | number)[] = [start, end];

    if (topicKeywords.length > 0) {
      const keywordConditions = topicKeywords
        .map(() => `(window_title LIKE ? OR process_name LIKE ?)`)
        .join(" OR ");
      query += ` AND (${keywordConditions})`;
      for (const keyword of topicKeywords) {
        params.push(`%${keyword}%`, `%${keyword}%`);
      }
    }

    query += `
      GROUP BY process_name, window_title
      ORDER BY seg_start
      LIMIT ?
    `;
    params.push(limit);

    const rows = this.db.prepare(query).all(...params) as Array<{
      process_name: string;
      window_title: string;
      seg_start: string;
      seg_end: string;
      event_count: number;
    }>;

    return rows
      .map((row) => {
        const segStart = new Date(row.seg_start);
        const segEnd = new Date(row.seg_end);
        const durationSeconds = Math.round((segEnd.getTime() - segStart.getTime()) / 1000);

        return {
          start: segStart,
          end: segEnd,
          durationSeconds,
          processName: row.process_name,
          windowTitle: row.window_title,
          activityType: this.inferActivityType(row.process_name, row.window_title),
          topicHints: this.extractTopicHints(row.window_title),
          eventCount: row.event_count,
        };
      })
      .filter((seg) => seg.durationSeconds >= minDurationSeconds);
  }

  // ============ 截图查询 ============

  getFrames(range: TimeRange, limit = 50): Frame[] {
    const start = toLocalISOString(range.start);
    const end = toLocalISOString(range.end);

    const rows = this.db
      .prepare(
        `
        SELECT id, ts, thumb_path, key_path, phash, diff_score
        FROM frames
        WHERE ts >= ? AND ts <= ?
        ORDER BY ts
        LIMIT ?
        `
      )
      .all(start, end, limit) as Array<{
        id: number;
        ts: string;
        thumb_path: string | null;
        key_path: string | null;
        phash: string | null;
        diff_score: number | null;
      }>;

    return rows.map((row) => ({
      id: row.id,
      ts: new Date(row.ts),
      appName: null,
      windowTitle: null,
      thumbPath: row.thumb_path,
      keyPath: row.key_path,
      phash: row.phash,
      diffScore: row.diff_score,
      ocrStatus: null,
      ocrText: null,
    }));
  }

  getFrameById(id: number): Frame | null {
    const row = this.db
      .prepare(
        `
        SELECT id, ts, thumb_path, key_path, phash, diff_score
        FROM frames
        WHERE id = ?
        `
      )
      .get(id) as {
        id: number;
        ts: string;
        thumb_path: string | null;
        key_path: string | null;
        phash: string | null;
        diff_score: number | null;
      } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      ts: new Date(row.ts),
      appName: null,
      windowTitle: null,
      thumbPath: row.thumb_path,
      keyPath: row.key_path,
      phash: row.phash,
      diffScore: row.diff_score,
      ocrStatus: null,
      ocrText: null,
    };
  }

  // ============ 证据采样 ============

  sampleEvidenceForSegments(
    segments: TimelineSegment[],
    perSegment = 1,
    maxItems = 12
  ): Evidence[] {
    const evidence: Evidence[] = [];

    const stmt = this.db.prepare(
      `
      SELECT id, ts, thumb_path, key_path
      FROM frames
      WHERE ts >= ? AND ts <= ?
      ORDER BY ts
      LIMIT ?
      `
    );

    for (const seg of segments) {
      if (evidence.length >= maxItems) break;

      const start = toLocalISOString(seg.start);
      const end = toLocalISOString(seg.end);

      const rows = stmt.all(start, end, perSegment) as Array<{
        id: number;
        ts: string;
        thumb_path: string | null;
        key_path: string | null;
      }>;

      for (const row of rows) {
        evidence.push({
          type: "screenshot",
          timestamp: new Date(row.ts),
          title: "Screenshot",
          contentPreview: row.thumb_path || row.key_path || "",
          sourceId: String(row.id),
        });
      }
    }

    return evidence.slice(0, maxItems);
  }

  // ============ 辅助方法 ============

  private inferActivityType(processName: string, windowTitle: string): string {
    const lower = `${processName} ${windowTitle}`.toLowerCase();

    if (lower.includes("code") || lower.includes("cursor") || lower.includes("pycharm")) {
      return "coding";
    }
    if (lower.includes("chrome") || lower.includes("edge") || lower.includes("firefox")) {
      return lower.includes("stackoverflow") || lower.includes("github") ? "research" : "browsing";
    }
    if (lower.includes("terminal") || lower.includes("cmd") || lower.includes("powershell")) {
      return "coding";
    }
    if (lower.includes("wechat") || lower.includes("slack") || lower.includes("teams")) {
      return "communication";
    }
    if (lower.includes("word") || lower.includes("docs") || lower.includes("notion")) {
      return "writing";
    }

    return "other";
  }

  private extractTopicHints(windowTitle: string): string[] {
    const hints: string[] = [];

    const patterns = [
      /(?:项目|工程|repo)[：:]\s*(\S+)/i,
      /(?:文件|file)[：:]\s*(\S+)/i,
      /(?:分支|branch)[：:]\s*(\S+)/i,
    ];

    for (const pattern of patterns) {
      const match = windowTitle.match(pattern);
      if (match) {
        hints.push(match[1]);
      }
    }

    return hints;
  }
}
