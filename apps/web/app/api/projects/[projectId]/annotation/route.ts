import { NextResponse } from "next/server";
import { getRawDb } from "@/lib/db";
import { ReportNotFoundError, upsertProjectAnnotation } from "@/lib/reports/service";
import type { ProjectAnnotationInput } from "@/types/reports";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await params;
    const body = (await request.json()) as ProjectAnnotationInput;
    const annotation = upsertProjectAnnotation(getRawDb(), projectId, body);
    return NextResponse.json({ annotation });
  } catch (error) {
    if (error instanceof ReportNotFoundError) {
      return NextResponse.json({ error: error.code, message: error.message }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : String(error);
    if (
      error instanceof SyntaxError ||
      message.includes("projectId is required") ||
      message.includes("correctionNote is required") ||
      message.includes("unsupported project annotation status") ||
      message.includes("project annotation requires")
    ) {
      return NextResponse.json({ error: "INVALID_PROJECT_ANNOTATION", message }, { status: 400 });
    }
    return NextResponse.json({ error: "PROJECT_ANNOTATION_FAILED", message }, { status: 500 });
  }
}
