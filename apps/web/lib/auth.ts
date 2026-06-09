/**
 * 获取认证 headers
 * 用于 API 请求的认证
 */
export function getAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') {
    return {};
  }

  const token = sessionStorage.getItem('auth_token');
  if (token) {
    return { 'x-auth-token': token };
  }

  return {};
}

/**
 * 带认证的 fetch 封装
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = {
    ...getAuthHeaders(),
    ...(options.headers as Record<string, string> || {}),
  };

  return fetch(url, {
    ...options,
    headers,
  });
}
