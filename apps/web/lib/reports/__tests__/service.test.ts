import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { runWebMigrations } from "@/lib/db/migrations";
import {
  getProjectDetail,
  getReportPeriod,
  MissingDailyMemoryError,
  resolvePeriodDates,
  upsertProjectAnnotation,
} from "../service";

function createDb() {
  const db = new Database(":memory:");
  runWebMigrations(db);
  return db;
}

function seedDay(db: Database.Database, date: string) {
  db.prepare(
    `
    INSERT INTO daily_summaries (
      id, date, summary, activity_start, activity_end, raw_events_count,
      interaction_events_count, frames_count, model
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    `daily_${date}`,
    date,
    `${date} summary`,
    `${date}T09:00:00`,
    `${date}T18:00:00`,
    100,
    10,
    3,
    "test-model",
  );
  db.prepare(
    `
    INSERT INTO memory_evidence_refs (
      id, memory_type, memory_id, source_table, source_id, timestamp, title, content_preview
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    `evidence_daily_${date}`,
    "daily_summary",
    `daily_${date}`,
    "raw_events",
    `raw_${date}`,
    `${date}T10:00:00`,
    `${date} evidence`,
    "daily evidence",
  );
}

function seedProject(db: Database.Database) {
  db.prepare(
    "INSERT INTO projects (id, name, classification_status, confidence, last_seen_at) VALUES (?, ?, ?, ?, ?)",
  ).run("project_1", "activity_collector", "auto", 0.9, "2026-07-09T18:00:00");
  db.prepare(
    "INSERT INTO entity_aliases (id, entity_type, entity_id, alias, source, classification_status, confidence) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run("alias_1", "project", "project_1", "Activity Intelligence", "model", "auto", 0.8);
  db.prepare(
    "INSERT INTO project_memory (project_id, summary, status, last_update_date) VALUES (?, ?, ?, ?)",
  ).run("project_1", "持续推进活动智能报表。", "in_progress", "2026-07-09");
  db.prepare(
    `
    INSERT INTO project_updates (
      id, daily_summary_id, project_id, date, summary, progress,
      implementation_points_json, blockers_json, classification_status, confidence
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    "project_update_1",
    "daily_2026-07-09",
    "project_1",
    "2026-07-09",
    "报表页面",
    "完成报表服务层和页面",
    JSON.stringify(["新增 period API"]),
    JSON.stringify(["等待真实数据回填"]),
    "auto",
    0.88,
  );
  db.prepare(
    "INSERT INTO tasks (id, project_id, title, status, classification_status, confidence, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run("task_1", "project_1", "实现项目页", "blocked", "auto", 0.8, "2026-07-09T18:00:00");
  db.prepare(
    "INSERT INTO task_memory (task_id, summary, status, last_update_date) VALUES (?, ?, ?, ?)",
  ).run("task_1", "项目页等待验证。", "blocked", "2026-07-09");
  db.prepare(
    `
    INSERT INTO task_updates (
      id, daily_summary_id, task_id, project_id, date, status, summary, classification_status, confidence
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    "task_update_1",
    "daily_2026-07-09",
    "task_1",
    "project_1",
    "2026-07-09",
    "blocked",
    "实现后等待端到端验证。",
    "auto",
    0.86,
  );
  for (const [id, memoryType, memoryId] of [
    ["evidence_project_update_1", "project_update", "project_update_1"],
    ["evidence_task_update_1", "task_update", "task_update_1"],
  ]) {
    db.prepare(
      `
      INSERT INTO memory_evidence_refs (
        id, memory_type, memory_id, source_table, source_id, timestamp, title, content_preview
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
    ).run(
      id,
      memoryType,
      memoryId,
      "raw_events",
      `${memoryId}_source`,
      "2026-07-09T10:00:00",
      `${memoryType} evidence`,
      "evidence preview",
    );
  }
}

describe("report service", () => {
  it("resolves rolling weekly and monthly date ranges", () => {
    expect(resolvePeriodDates("weekly", "2026-07-09")).toEqual([
      "2026-07-03",
      "2026-07-04",
      "2026-07-05",
      "2026-07-06",
      "2026-07-07",
      "2026-07-08",
      "2026-07-09",
    ]);
    expect(resolvePeriodDates("monthly", "2026-07-09")).toHaveLength(30);
    expect(resolvePeriodDates("monthly", "2026-07-09")[0]).toBe("2026-06-10");
  });

  it("fails the whole period when any daily memory is missing", () => {
    const db = createDb();
    seedDay(db, "2026-07-09");

    expect(() => getReportPeriod(db, "weekly", "2026-07-09")).toThrow(MissingDailyMemoryError);
    try {
      getReportPeriod(db, "weekly", "2026-07-09");
    } catch (error) {
      expect(error).toBeInstanceOf(MissingDailyMemoryError);
      expect((error as MissingDailyMemoryError).missingDates).toContain("2026-07-08");
    }
  });

  it("aggregates memory tables and evidence refs for a daily report", () => {
    const db = createDb();
    seedDay(db, "2026-07-09");
    seedProject(db);

    const report = getReportPeriod(db, "daily", "2026-07-09");

    expect(report.stats.totalRawEvents).toBe(100);
    expect(report.dailyReports[0].evidenceRefs).toHaveLength(1);
    expect(report.projects[0].updates[0].evidenceRefs).toHaveLength(1);
    expect(report.tasks[0].updates[0].evidenceRefs).toHaveLength(1);
  });

  it("returns project detail with task updates and evidence refs", () => {
    const db = createDb();
    seedDay(db, "2026-07-09");
    seedProject(db);

    const detail = getProjectDetail(db, "project_1");

    expect(detail.project.name).toBe("activity_collector");
    expect(detail.updates[0].blockers).toEqual(["等待真实数据回填"]);
    expect(detail.updates[0].evidenceRefs).toHaveLength(1);
    expect(detail.tasks[0].updates[0].evidenceRefs).toHaveLength(1);
  });

  it("applies manual project annotations to project views", () => {
    const db = createDb();
    seedDay(db, "2026-07-09");
    seedProject(db);

    const annotation = upsertProjectAnnotation(db, "project_1", {
      displayName: "Activity Intelligence",
      status: "blocked",
      summary: "用户确认当前项目被远程连接问题阻塞。",
      aliases: ["activity_collector", "AI 工作台"],
      correctionNote: "activity_collector 应展示为 Activity Intelligence，并标记为阻塞。",
    });

    expect(annotation.status).toBe("blocked");
    const detail = getProjectDetail(db, "project_1");

    expect(detail.project.name).toBe("Activity Intelligence");
    expect(detail.project.originalName).toBe("activity_collector");
    expect(detail.project.aliases).toContain("AI 工作台");
    expect(detail.project.annotation?.correctionNote).toContain("标记为阻塞");
    expect(detail.project.memory).toMatchObject({
      summary: "用户确认当前项目被远程连接问题阻塞。",
      status: "blocked",
    });
  });
});
