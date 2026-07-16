import { NextResponse } from "next/server";
import { getRawDb } from "@/lib/db";
import { getProjectDetail, normalizeReportDate, ReportNotFoundError } from "@/lib/reports/service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await params;
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate") ?? undefined;
    const endDate = searchParams.get("endDate") ?? undefined;
    const detail = getProjectDetail(getRawDb(), projectId, {
      startDate: startDate ? normalizeReportDate(startDate) : undefined,
      endDate: endDate ? normalizeReportDate(endDate) : undefined,
    });
    return NextResponse.json(detail);
  } catch (error) {
    if (error instanceof ReportNotFoundError) {
      return NextResponse.json({ error: error.code, message: error.message }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("date must be YYYY-MM-DD") || message.includes("invalid calendar date")) {
      return NextResponse.json({ error: "INVALID_DATE_RANGE", message }, { status: 400 });
    }
    return NextResponse.json({ error: "PROJECT_DETAIL_FAILED", message }, { status: 500 });
  }
}
