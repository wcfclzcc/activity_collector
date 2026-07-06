import { MemoryEngine } from "../lib/memory/engine";
import { ActivityRepository, initDatabase } from "../lib/repository";
import { loadProjectEnvConfig } from "../lib/runtime-config";
import type { TimeRange } from "../types/activity";

loadProjectEnvConfig();

function parseArgs() {
  const date = process.argv.find((arg) => arg.startsWith("--date="))?.slice("--date=".length);
  const backfillRaw = process.argv
    .find((arg) => arg.startsWith("--backfill="))
    ?.slice("--backfill=".length);
  const backfill = backfillRaw ? Number.parseInt(backfillRaw, 10) : 0;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`--date must be YYYY-MM-DD: ${date}`);
  }
  if (backfillRaw && (!Number.isInteger(backfill) || backfill < 1 || backfill > 30)) {
    throw new Error(`--backfill must be an integer between 1 and 30: ${backfillRaw}`);
  }
  if (!date && !backfill) {
    throw new Error("Usage: tsx scripts/build-daily-memory.ts --date=YYYY-MM-DD or --backfill=3");
  }
  return { date, backfill };
}

function dayRange(date: string): TimeRange {
  return {
    start: new Date(`${date}T00:00:00`),
    end: new Date(`${date}T23:59:59`),
    label: date,
  };
}

function recentDatesWithData(backfill: number) {
  const db = initDatabase();
  const repository = new ActivityRepository(db);
  const dates: string[] = [];
  const cursor = new Date();
  for (let i = 0; dates.length < backfill && i < 60; i++) {
    const date = cursor.toISOString().slice(0, 10);
    const profile = repository.profile(dayRange(date));
    if (profile.rawEvents > 0 || profile.interactionEvents > 0 || profile.frames > 0) {
      dates.push(date);
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  if (dates.length < backfill) {
    throw new Error(
      `only found ${dates.length} dates with local activity data for backfill=${backfill}`,
    );
  }
  return dates.reverse();
}

async function main() {
  const args = parseArgs();
  const dates = args.date ? [args.date] : recentDatesWithData(args.backfill);
  const engine = new MemoryEngine();

  console.log(`BUILD_DAILY_MEMORY dates=${dates.join(",")}`);
  for (const date of dates) {
    console.log(`MEMORY_START ${date}`);
    const result = await engine.buildDailyMemory(date);
    console.log("MEMORY_DONE", JSON.stringify(result));
  }
}

main().catch((error) => {
  console.error("BUILD_DAILY_MEMORY_FAILED");
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
