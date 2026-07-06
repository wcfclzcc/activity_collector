import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { NextResponse } from "next/server";
import { requireExistingDirectoryEnv } from "@/lib/runtime-config";

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    const captureRoot = requireExistingDirectoryEnv("CAPTURE_ROOT");
    const { path } = await params;
    // 将路径段连接起来，处理正斜杠和反斜杠
    let relativePath = path.join("/");

    // 移除 captures/ 前缀（如果存在），因为 CAPTURE_ROOT 已经指向 captures 目录
    if (relativePath.startsWith("captures/") || relativePath.startsWith("captures\\")) {
      relativePath = relativePath.slice(9);
    }

    const filePath = resolve(join(captureRoot, relativePath));

    // 安全检查：确保路径在 CAPTURE_ROOT 内
    const relativeToRoot = relative(captureRoot, filePath);
    if (relativeToRoot.startsWith("..") || resolve(relativeToRoot) === relativeToRoot) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    if (!existsSync(filePath)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const fileBuffer = await readFile(filePath);
    const ext = filePath.split(".").pop()?.toLowerCase();

    let contentType = "image/png";
    if (ext === "jpg" || ext === "jpeg") {
      contentType = "image/jpeg";
    } else if (ext === "gif") {
      contentType = "image/gif";
    } else if (ext === "webp") {
      contentType = "image/webp";
    }

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch (error) {
    console.error("Screenshot API error:", error);
    return NextResponse.json({ error: "Failed to serve screenshot" }, { status: 500 });
  }
}
