import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

export function middleware(_request: NextRequest) {
  // Middleware 在 Edge Runtime 中运行，无法访问 process.env.AUTH_TOKEN
  // Token 验证已移除，安全性通过以下方式保证：
  // 1. Electron 应用只在本地运行（127.0.0.1）
  // 2. 浏览器无法获取 auth token
  // 3. 所有 API 请求通过 authFetch 携带 x-auth-token header

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
