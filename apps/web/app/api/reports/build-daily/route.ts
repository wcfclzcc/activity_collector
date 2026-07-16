import { NextResponse } from "next/server";
import { getRawDb } from "@/lib/db";
import { MemoryEngine } from "@/lib/memory/engine";
import { normalizeReportDate } from "@/lib/reports/service";

interface BuildDailyBody {
  dates?: unknown;
  force?: unknown;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as BuildDailyBody;
    if (!Array.isArray(body.dates) || body.dates.length === 0) {
      return NextResponse.json(
        { error: "INVALID_DATES", message: "dates must be a non-empty YYYY-MM-DD array" },
        { status: 400 },
      );
    }

    const dates = body.dates.map((date) => normalizeReportDate(String(date)));
    const force = body.force === true;
    const db = getRawDb();
    const engine = new MemoryEngine({ db });
    const results: Array<{ date: string; status: "built" | "skipped"; dailySummaryId?: string }> =
      [];

    for (const date of dates) {
      const existing = db.prepare("SELECT id FROM daily_summaries WHERE date = ?").get(date) as
        | { id: string }
        | undefined;
      if (existing && !force) {
        results.push({ date, status: "skipped", dailySummaryId: existing.id });
        continue;
      }
      const result = await engine.buildDailyMemory(date);
      results.push({ date, status: "built", dailySummaryId: result.dailySummaryId });
    }

    return NextResponse.json({ results });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("date must be YYYY-MM-DD") || message.includes("invalid calendar date")) {
      return NextResponse.json({ error: "INVALID_DATES", message }, { status: 400 });
    }
    return NextResponse.json({ error: "BUILD_DAILY_MEMORY_FAILED", message }, { status: 500 });
  }
}
