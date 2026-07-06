/**
 * 获取认证 headers
 * 用于 API 请求的认证
 */
export function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }

  const token = sessionStorage.getItem("auth_token");
  if (token) {
    return { "x-auth-token": token };
  }

  return {};
}

/**
 * 带认证的 fetch 封装
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = {
    ...getAuthHeaders(),
    ...((options.headers as Record<string, string>) || {}),
  };

  return fetch(url, {
    ...options,
    headers,
  });
}

export async function parseJsonResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();

  if (!contentType.includes("application/json")) {
    throw new Error(
      `Expected JSON response from ${response.url}, got ${response.status} ${contentType}: ${body.slice(0, 120)}`,
    );
  }

  const data = JSON.parse(body) as T;

  if (!response.ok) {
    const message =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: unknown }).error)
        : response.statusText;
    throw new Error(`${response.status} ${message}`);
  }

  return data;
}
