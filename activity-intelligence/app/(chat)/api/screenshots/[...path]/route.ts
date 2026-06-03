import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join, resolve, normalize } from "path";
import { existsSync } from "fs";

const CAPTURE_ROOT = resolve(process.env.CAPTURE_ROOT || "../captures");

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path } = await params;
    // 将路径段连接起来，处理正斜杠和反斜杠
    const relativePath = path.join("/");
    const filePath = resolve(join(CAPTURE_ROOT, relativePath));

    console.log("[Screenshots] 请求路径:", relativePath);
    console.log("[Screenshots] 文件路径:", filePath);
    console.log("[Screenshots] CAPTURE_ROOT:", CAPTURE_ROOT);

    // 安全检查：确保路径在 CAPTURE_ROOT 内
    if (!filePath.startsWith(CAPTURE_ROOT)) {
      console.log("[Screenshots] 路径安全检查失败");
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    if (!existsSync(filePath)) {
      console.log("[Screenshots] 文件不存在:", filePath);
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
    return NextResponse.json(
      { error: "Failed to serve screenshot" },
      { status: 500 }
    );
  }
}
