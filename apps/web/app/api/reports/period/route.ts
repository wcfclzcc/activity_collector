import { NextResponse } from "next/server";
import { getRawDb } from "@/lib/db";
import {
  getReportPeriod,
  MissingDailyMemoryError,
  normalizeReportDate,
} from "@/lib/reports/service";
import type { ReportPeriodKind } from "@/types/reports";

const KINDS = new Set<ReportPeriodKind>(["daily", "weekly", "monthly"]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind");
    const anchorDate = searchParams.get("anchorDate");

    if (!kind || !KINDS.has(kind as ReportPeriodKind)) {
      return NextResponse.json(
        { error: "INVALID_REPORT_KIND", message: "kind must be daily, weekly, or monthly" },
        { status: 400 },
      );
    }
    if (!anchorDate) {
      return NextResponse.json(
        { error: "INVALID_ANCHOR_DATE", message: "anchorDate is required" },
        { status: 400 },
      );
    }

    const report = getReportPeriod(
      getRawDb(),
      kind as ReportPeriodKind,
      normalizeReportDate(anchorDate),
    );
    return NextResponse.json(report);
  } catch (error) {
    if (error instanceof MissingDailyMemoryError) {
      return NextResponse.json(
        {
          error: error.code,
          message: error.message,
          missingDates: error.missingDates,
        },
        { status: 409 },
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("date must be YYYY-MM-DD") || message.includes("invalid calendar date")) {
      return NextResponse.json({ error: "INVALID_ANCHOR_DATE", message }, { status: 400 });
    }
    return NextResponse.json({ error: "REPORT_PERIOD_FAILED", message }, { status: 500 });
  }
}
