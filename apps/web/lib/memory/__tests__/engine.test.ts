import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runWebMigrations } from "@/lib/db/migrations";

vi.mock("ai", () => ({
  generateText: vi.fn(),
}));

vi.mock("../../ai/models", () => ({
  getLlmConfig: vi.fn(() => ({
    model: "mock-model",
    timeout_sec: 30,
  })),
  getLlmTimeout: vi.fn((config: { timeout_sec: number }) => ({
    totalMs: config.timeout_sec * 1000,
  })),
  getModel: vi.fn(() => "mock-model"),
  supportsTemperature: vi.fn(() => true),
}));

import { generateText } from "ai";
import { MemoryEngine } from "../engine";

function createDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE raw_events (
      id INTEGER PRIMARY KEY,
      ts_start TEXT NOT NULL,
      ts_end TEXT,
      process_name TEXT,
      window_title TEXT
    );

    CREATE TABLE interaction_events (
      id INTEGER PRIMARY KEY,
      ts TEXT NOT NULL,
      event_type TEXT,
      action TEXT,
      process_name TEXT,
      window_title TEXT,
      text TEXT
    );

    CREATE TABLE frames (
      id INTEGER PRIMARY KEY,
      ts TEXT NOT NULL,
      thumb_path TEXT,
      key_path TEXT,
      diff_score REAL
    );

    CREATE TABLE frame_uia_runs (
      id INTEGER PRIMARY KEY,
      frame_id INTEGER,
      ts TEXT NOT NULL
    );

    CREATE TABLE frame_uia_nodes (
      id INTEGER PRIMARY KEY,
      run_id INTEGER,
      name TEXT,
      control_type TEXT
    );
  `);
  runWebMigrations(db);
  return db;
}

function seedActivity(db: Database.Database) {
  db.prepare(
    "INSERT INTO raw_events (id, ts_start, ts_end, process_name, window_title) VALUES (?, ?, ?, ?, ?)",
  ).run(
    1,
    "2026-07-04T10:00:00",
    "2026-07-04T10:20:00",
    "Code.exe",
    "time-parser.ts - homework-parent - Visual Studio Code",
  );
  db.prepare(
    "INSERT INTO raw_events (id, ts_start, ts_end, process_name, window_title) VALUES (?, ?, ?, ?, ?)",
  ).run(
    2,
    "2026-07-04T11:00:00",
    "2026-07-04T11:30:00",
    "WeChatDevTools.exe",
    "homework-parent 小程序 调试器",
  );
  db.prepare(
    "INSERT INTO interaction_events (id, ts, event_type, action, process_name, window_title, text) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    3,
    "2026-07-04T11:05:00",
    "keyboard",
    "text",
    "Code.exe",
    "time-parser.ts - homework-parent - Visual Studio Code",
    "修复最近十天解析并接入小程序项目进度",
  );
  db.prepare(
    "INSERT INTO frames (id, ts, thumb_path, key_path, diff_score) VALUES (?, ?, ?, ?, ?)",
  ).run(4, "2026-07-04T11:10:00", "thumb.png", "key.png", 0.9);
  db.prepare("INSERT INTO frame_uia_runs (id, frame_id, ts) VALUES (?, ?, ?)").run(
    5,
    4,
    "2026-07-04T11:10:00",
  );
  db.prepare(
    "INSERT INTO frame_uia_nodes (id, run_id, name, control_type) VALUES (?, ?, ?, ?)",
  ).run(6, 5, "homework-parent task progress", "Text");
}

function llmDailyMemory(status: "in_progress" | "blocked" | "done" = "in_progress") {
  return {
    text: JSON.stringify({
      summary: "当天主要推进 homework-parent 小程序项目。",
      evidenceRefs: ["raw_events:1", "interaction_events:3"],
      projects: [
        {
          name: "homework-parent",
          aliases: ["小程序", "homework-parent"],
          summary: "围绕小程序项目进度和时间解析工作。",
          progress: "修复最近十天解析，并继续梳理项目进展查询。",
          implementationPoints: ["time-parser 支持中文数字最近天数"],
          blockers: status === "blocked" ? ["agent 记忆尚未接入"] : [],
          confidence: 0.86,
          classificationStatus: "auto",
          evidenceRefs: ["raw_events:1", "interaction_events:3"],
          tasks: [
            {
              title: "接入小程序项目进展记忆",
              status,
              summary: "根据交互文本和窗口标题识别出的任务更新。",
              confidence: 0.82,
              classificationStatus: "auto",
              evidenceRefs: ["interaction_events:3"],
            },
          ],
        },
      ],
    }),
  };
}

function llmDailyMemoryWithoutTasks() {
  const parsed = JSON.parse(llmDailyMemory().text);
  parsed.projects[0].tasks = [];
  return { text: JSON.stringify(parsed) };
}

describe("MemoryEngine", () => {
  beforeEach(() => {
    vi.mocked(generateText).mockReset();
  });

  it("builds daily memory idempotently", async () => {
    const db = createDb();
    seedActivity(db);
    vi.mocked(generateText)
      .mockResolvedValueOnce(llmDailyMemory() as never)
      .mockResolvedValueOnce(llmDailyMemory() as never);
    const engine = new MemoryEngine({ db, now: new Date("2026-07-05T12:00:00") });

    const first = await engine.buildDailyMemory("2026-07-04");
    const second = await engine.buildDailyMemory("2026-07-04");

    expect(first.projectUpdates).toBe(1);
    expect(second.projectUpdates).toBe(1);
    expect(db.prepare("SELECT COUNT(*) as count FROM daily_summaries").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) as count FROM project_updates").get()).toEqual({ count: 1 });
    expect(db.prepare("SELECT COUNT(*) as count FROM task_updates").get()).toEqual({ count: 1 });
  });

  it("removes stale task memory when an idempotent rebuild no longer emits that task", async () => {
    const db = createDb();
    seedActivity(db);
    vi.mocked(generateText)
      .mockResolvedValueOnce(llmDailyMemory() as never)
      .mockResolvedValueOnce(llmDailyMemoryWithoutTasks() as never);
    const engine = new MemoryEngine({ db });

    await engine.buildDailyMemory("2026-07-04");
    await engine.buildDailyMemory("2026-07-04");

    expect(db.prepare("SELECT COUNT(*) as count FROM task_updates").get()).toEqual({ count: 0 });
    expect(db.prepare("SELECT COUNT(*) as count FROM task_memory").get()).toEqual({ count: 0 });
  });

  it("resolves Chinese project aliases from memory", async () => {
    const db = createDb();
    seedActivity(db);
    vi.mocked(generateText).mockResolvedValueOnce(llmDailyMemory() as never);
    const engine = new MemoryEngine({ db });

    await engine.buildDailyMemory("2026-07-04");
    const context = engine.getProjectContext("小程序", {
      startDate: "2026-07-01",
      endDate: "2026-07-10",
    });

    expect(context.matched).toBe(true);
    expect(context.projects[0].name).toBe("homework-parent");
    expect(context.projects[0].updates[0].evidenceRefs.length).toBeGreaterThan(0);
  });

  it("uses manual project annotations in project context", async () => {
    const db = createDb();
    seedActivity(db);
    vi.mocked(generateText).mockResolvedValueOnce(llmDailyMemory() as never);
    const engine = new MemoryEngine({ db });

    await engine.buildDailyMemory("2026-07-04");
    const project = engine.getProjectContext("homework-parent").projects[0];
    db.prepare(
      `
      INSERT INTO project_annotations (
        project_id, display_name, status, summary, aliases_json, correction_note, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
    ).run(
      project.id,
      "Parent Homework",
      "blocked",
      "用户确认该项目被接口联调阻塞。",
      JSON.stringify(["parent-miniapp"]),
      "项目名称和状态由用户纠正。",
      "2026-07-05T12:00:00",
    );

    const context = engine.getProjectContext("Parent Homework");

    expect(context.matched).toBe(true);
    expect(context.projects[0].name).toBe("Parent Homework");
    expect(context.projects[0].aliases).toContain("parent-miniapp");
    expect(context.projects[0].memory).toMatchObject({
      status: "blocked",
      summary: "用户确认该项目被接口联调阻塞。",
    });
  });

  it("updates task status from daily memory", async () => {
    const db = createDb();
    seedActivity(db);
    vi.mocked(generateText).mockResolvedValueOnce(llmDailyMemory("blocked") as never);
    const engine = new MemoryEngine({ db });

    await engine.buildDailyMemory("2026-07-04");
    const project = engine.getProjectContext("homework-parent").projects[0];
    const tasks = engine.getTaskContext(project.id);

    expect(tasks.tasks[0].status).toBe("blocked");
    expect(tasks.tasks[0].memory?.status).toBe("blocked");
  });

  it("rejects memory updates that cite unknown evidence refs", async () => {
    const db = createDb();
    seedActivity(db);
    vi.mocked(generateText).mockResolvedValueOnce({
      text: JSON.stringify({
        ...JSON.parse(llmDailyMemory().text),
        evidenceRefs: ["raw_events:404"],
      }),
    } as never);
    const engine = new MemoryEngine({ db });

    await expect(engine.buildDailyMemory("2026-07-04")).rejects.toThrow("unknown evidence refs");
    expect(db.prepare("SELECT status FROM memory_runs").get()).toEqual({ status: "failed" });
  });

  it("fails directly when there is no activity evidence", async () => {
    const db = createDb();
    const engine = new MemoryEngine({ db });

    await expect(engine.buildDailyMemory("2026-07-04")).rejects.toThrow(
      "no activity evidence found",
    );
    expect(generateText).not.toHaveBeenCalled();
  });

  it("records confirmed alias corrections with source", () => {
    const db = createDb();
    const engine = new MemoryEngine({ db, now: new Date("2026-07-05T12:00:00") });

    const result = engine.applyUserCorrection({
      incorrectAlias: "这个",
      correctProjectName: "homework-parent",
      correctionText: "这个不是小程序，是 homework-parent",
      source: "user",
    });
    const alias = db.prepare("SELECT * FROM entity_aliases WHERE alias = ?").get("这个") as {
      entity_id: string;
      source: string;
      classification_status: string;
    };

    expect(alias.entity_id).toBe(result.projectId);
    expect(alias.source).toBe("user_correction");
    expect(alias.classification_status).toBe("confirmed");
  });
});
