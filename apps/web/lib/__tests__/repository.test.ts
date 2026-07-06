import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { ActivityRepository } from "../repository";

function createMemoryDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE raw_events (
      id INTEGER PRIMARY KEY,
      ts_start TEXT NOT NULL,
      ts_end TEXT,
      process_name TEXT,
      window_title TEXT
    );
  `);
  return db;
}

describe("ActivityRepository.buildTimeline", () => {
  it("does not merge same-window events across long gaps", () => {
    const db = createMemoryDb();
    const insert = db.prepare(
      "INSERT INTO raw_events (ts_start, ts_end, process_name, window_title) VALUES (?, ?, ?, ?)",
    );
    insert.run(
      "2026-06-09T09:00:00",
      "2026-06-09T09:30:00",
      "Code.exe",
      "package.json - activity_collector",
    );
    insert.run(
      "2026-06-11T13:00:00",
      "2026-06-11T13:20:00",
      "Code.exe",
      "package.json - activity_collector",
    );

    const repository = new ActivityRepository(db);
    const segments = repository.buildTimeline(
      {
        start: new Date("2026-06-09T00:00:00"),
        end: new Date("2026-06-16T23:59:59"),
        label: "test",
      },
      { topicKeywords: ["activity_collector"], minDurationSeconds: 1 },
    );

    expect(segments).toHaveLength(2);
    expect(segments[0].durationSeconds).toBe(30 * 60);
    expect(segments[1].durationSeconds).toBe(20 * 60);
  });
});
