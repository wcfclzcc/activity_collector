import { NextResponse } from "next/server";
import { loadLlmConfig, saveLlmConfig } from "@/lib/ai/llm-config";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json({ success: true, data: loadLlmConfig() });
  } catch (error) {
    console.error("[LLM Settings API] Failed to load config:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load LLM settings" },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    return NextResponse.json({ success: true, data: saveLlmConfig(body) });
  } catch (error) {
    console.error("[LLM Settings API] Failed to save config:", error);
    return NextResponse.json(
      { success: false, error: "Failed to save LLM settings" },
      { status: 500 },
    );
  }
}
