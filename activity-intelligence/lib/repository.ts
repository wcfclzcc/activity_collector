import initSqlJs, { type Database } from "sql.js";
import { readFileSync } from "fs";
import { resolve } from "path";
import type {
  TimeRange,
  DataProfile,
  WindowAggregate,
  TimelineSegment,
  Frame,
  Evidence,
} from "@/types/activity";

let dbInstance: Database | null = null;

export async function initDatabase(dbPath: string): Promise<Database> {
  if (dbInstance) return dbInstance;

  const SQL = await initSqlJs({
    locateFile: (file: string) => {
      return resolve(process.cwd(), "node_modules/sql.js/dist", file);
    },
  });
  const fileBuffer = readFileSync(dbPath);
  dbInstance = new SQL.Database(fileBuffer);
  return dbInstance;
}

export class ActivityRepository {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  // ============ 数据概览 ============

  profile(range: TimeRange): DataProfile {
    const start = range.start.toISOString();
    const end = range.end.toISOString();

    const rawEvents = this.db.exec(
      "SELECT COUNT(*) as count FROM raw_events WHERE ts_start >= ? AND ts_start <= ?",
      [start, end]
    );

    const interactionEvents = this.db.exec(
      "SELECT COUNT(*) as count FROM interaction_events WHERE ts >= ? AND ts <= ?",
      [start, end]
    );

    const frames = this.db.exec(
      "SELECT COUNT(*) as count FROM frames WHERE ts >= ? AND ts <= ?",
      [start, end]
    );

    const firstEvent = this.db.exec(
      "SELECT MIN(ts_start) as ts FROM raw_events WHERE ts_start >= ? AND ts_start <= ?",
      [start, end]
    );

    const lastEvent = this.db.exec(
      "SELECT MAX(ts_start) as ts FROM raw_events WHERE ts_start >= ? AND ts_start <= ?",
      [start, end]
    );

    return {
      dateLabel: range.label,
      start: firstEvent[0]?.values[0]?.[0] ? new Date(firstEvent[0].values[0][0] as string) : null,
      end: lastEvent[0]?.values[0]?.[0] ? new Date(lastEvent[0].values[0][0] as string) : null,
      rawEvents: rawEvents[0]?.values[0]?.[0] as number || 0,
      interactionEvents: interactionEvents[0]?.values[0]?.[0] as number || 0,
      frames: frames[0]?.values[0]?.[0] as number || 0,
    };
  }

  // ============ 窗口聚合 ============

  aggregateWindows(range: TimeRange, limit = 20): WindowAggregate[] {
    const start = range.start.toISOString();
    const end = range.end.toISOString();

    const result = this.db.exec(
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
      `,
      [start, end, limit]
    );

    if (!result[0]) return [];

    return result[0].values.map((row) => ({
      processName: row[0] as string,
      windowTitle: row[1] as string,
      firstSeen: new Date(row[2] as string),
      lastSeen: new Date(row[3] as string),
      durationSeconds: Math.round(
        (new Date(row[3] as string).getTime() - new Date(row[2] as string).getTime()) / 1000
      ),
      eventCount: row[4] as number,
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
    const start = range.start.toISOString();
    const end = range.end.toISOString();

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

    const result = this.db.exec(query, params);
    if (!result[0]) return [];

    return result[0].values
      .map((row) => {
        const segStart = new Date(row[2] as string);
        const segEnd = new Date(row[3] as string);
        const durationSeconds = Math.round((segEnd.getTime() - segStart.getTime()) / 1000);

        return {
          start: segStart,
          end: segEnd,
          durationSeconds,
          processName: row[0] as string,
          windowTitle: row[1] as string,
          activityType: this.inferActivityType(row[0] as string, row[1] as string),
          topicHints: this.extractTopicHints(row[1] as string),
          eventCount: row[4] as number,
        };
      })
      .filter((seg) => seg.durationSeconds >= minDurationSeconds);
  }

  // ============ 截图查询 ============

  getFrames(range: TimeRange, limit = 50): Frame[] {
    const start = range.start.toISOString();
    const end = range.end.toISOString();

    const result = this.db.exec(
      `
      SELECT id, ts, thumb_path, key_path, phash, diff_score
      FROM frames
      WHERE ts >= ? AND ts <= ?
      ORDER BY ts
      LIMIT ?
      `,
      [start, end, limit]
    );

    if (!result[0]) return [];

    return result[0].values.map((row) => ({
      id: row[0] as number,
      ts: new Date(row[1] as string),
      appName: null,
      windowTitle: null,
      thumbPath: row[2] as string | null,
      keyPath: row[3] as string | null,
      phash: row[4] as string | null,
      diffScore: row[5] as number | null,
      ocrStatus: null,
      ocrText: null,
    }));
  }

  getFrameById(id: number): Frame | null {
    const result = this.db.exec(
      `
      SELECT id, ts, thumb_path, key_path, phash, diff_score
      FROM frames
      WHERE id = ?
      `,
      [id]
    );

    if (!result[0]?.values[0]) return null;

    const row = result[0].values[0];
    return {
      id: row[0] as number,
      ts: new Date(row[1] as string),
      appName: null,
      windowTitle: null,
      thumbPath: row[2] as string | null,
      keyPath: row[3] as string | null,
      phash: row[4] as string | null,
      diffScore: row[5] as number | null,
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

    for (const seg of segments) {
      if (evidence.length >= maxItems) break;

      const start = seg.start.toISOString();
      const end = seg.end.toISOString();

      const result = this.db.exec(
        `
        SELECT id, ts, thumb_path, key_path
        FROM frames
        WHERE ts >= ? AND ts <= ?
        ORDER BY ts
        LIMIT ?
        `,
        [start, end, perSegment]
      );

      if (result[0]) {
        for (const row of result[0].values) {
          evidence.push({
            type: "screenshot",
            timestamp: new Date(row[1] as string),
            title: "Screenshot",
            contentPreview: (row[2] as string) || (row[3] as string) || "",
            sourceId: String(row[0]),
          });
        }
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
