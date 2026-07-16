import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runWebMigrations } from "@/lib/db/migrations";

const state = vi.hoisted(() => ({
  db: null as unknown as Database.Database,
}));

vi.mock("@/lib/db", () => ({
  getRawDb: () => state.db,
}));

import { PUT as projectAnnotationPUT } from "@/app/api/projects/[projectId]/annotation/route";
import { GET as projectDetailGET } from "@/app/api/projects/[projectId]/route";
import { GET as projectsGET } from "@/app/api/projects/route";
import { POST as buildDailyPOST } from "@/app/api/reports/build-daily/route";
import { GET as periodGET } from "@/app/api/reports/period/route";

function createDb() {
  const db = new Database(":memory:");
  runWebMigrations(db);
  return db;
}

function request(path: string, body?: Record<string, unknown>, method?: string) {
  return new Request(`http://localhost${path}`, {
    method: method ?? (body ? "POST" : "GET"),
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function seedDailyProject(db: Database.Database) {
  db.prepare(
    `
    INSERT INTO daily_summaries (
      id, date, summary, activity_start, activity_end, raw_events_count,
      interaction_events_count, frames_count, model
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    "daily_2026-07-09",
    "2026-07-09",
    "daily summary",
    "2026-07-09T09:00:00",
    "2026-07-09T18:00:00",
    10,
    2,
    1,
    "test-model",
  );
  db.prepare(
    "INSERT INTO projects (id, name, classification_status, confidence) VALUES (?, ?, ?, ?)",
  ).run("project_1", "activity_collector", "auto", 0.9);
  db.prepare(
    "INSERT INTO project_memory (project_id, summary, status, last_update_date) VALUES (?, ?, ?, ?)",
  ).run("project_1", "project memory", "in_progress", "2026-07-09");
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
    "summary",
    "progress",
    "[]",
    "[]",
    "auto",
    0.9,
  );
}

describe("report API routes", () => {
  beforeEach(() => {
    state.db = createDb();
  });

  it("returns a daily report period", async () => {
    seedDailyProject(state.db);

    const response = await periodGET(
      request("/api/reports/period?kind=daily&anchorDate=2026-07-09"),
    );

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.stats.totalRawEvents).toBe(10);
    expect(data.projects[0].name).toBe("activity_collector");
  });

  it("returns 409 with missing dates for incomplete periods", async () => {
    seedDailyProject(state.db);

    const response = await periodGET(
      request("/api/reports/period?kind=weekly&anchorDate=2026-07-09"),
    );

    expect(response.status).toBe(409);
    const data = await response.json();
    expect(data.error).toBe("MISSING_DAILY_MEMORY");
    expect(data.missingDates).toContain("2026-07-08");
  });

  it("rejects invalid report kinds", async () => {
    const response = await periodGET(
      request("/api/reports/period?kind=yearly&anchorDate=2026-07-09"),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "INVALID_REPORT_KIND" });
  });

  it("skips existing daily memory without invoking generation", async () => {
    seedDailyProject(state.db);

    const response = await buildDailyPOST(
      request("/api/reports/build-daily", { dates: ["2026-07-09"], force: false }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      results: [{ date: "2026-07-09", status: "skipped", dailySummaryId: "daily_2026-07-09" }],
    });
  });

  it("returns projects and project detail", async () => {
    seedDailyProject(state.db);

    const projectsResponse = await projectsGET();
    expect(projectsResponse.status).toBe(200);
    expect((await projectsResponse.json()).projects[0].name).toBe("activity_collector");

    const detailResponse = await projectDetailGET(request("/api/projects/project_1"), {
      params: Promise.resolve({ projectId: "project_1" }),
    });
    expect(detailResponse.status).toBe(200);
    expect((await detailResponse.json()).updates[0].progress).toBe("progress");
  });

  it("saves project annotations and returns corrected project detail", async () => {
    seedDailyProject(state.db);

    const annotationResponse = await projectAnnotationPUT(
      request(
        "/api/projects/project_1/annotation",
        {
          displayName: "Activity Intelligence",
          status: "active",
          summary: "用户确认这是活动智能项目。",
          aliases: ["activity_collector", "AI 工作台"],
          correctionNote: "项目名和摘要由用户手动纠正。",
        },
        "PUT",
      ),
      { params: Promise.resolve({ projectId: "project_1" }) },
    );

    expect(annotationResponse.status).toBe(200);
    const detailResponse = await projectDetailGET(request("/api/projects/project_1"), {
      params: Promise.resolve({ projectId: "project_1" }),
    });
    expect(detailResponse.status).toBe(200);
    const detail = await detailResponse.json();
    expect(detail.project.name).toBe("Activity Intelligence");
    expect(detail.project.aliases).toContain("AI 工作台");
    expect(detail.project.memory.status).toBe("active");
    expect(detail.project.annotation.correctionNote).toBe("项目名和摘要由用户手动纠正。");
  });
});
