import { NextResponse } from "next/server";
import { getRawDb } from "@/lib/db";
import { listProjectOverviews } from "@/lib/reports/service";

export async function GET() {
  try {
    return NextResponse.json({ projects: listProjectOverviews(getRawDb()) });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "PROJECTS_FAILED", message }, { status: 500 });
  }
}
