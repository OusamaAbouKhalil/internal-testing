/**
 * Read response body as text and parse JSON safely.
 * Avoids `response.json()` throwing on empty bodies, HTML error pages, or truncated responses.
 */
export async function safeParseJsonResponse<T = unknown>(
  response: Response
): Promise<{ ok: boolean; status: number; data: T | null; text: string }> {
  const text = await response.text();
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: response.ok, status: response.status, data: null, text: '' };
  }
  try {
    const data = JSON.parse(trimmed) as T;
    return { ok: response.ok, status: response.status, data, text: trimmed };
  } catch {
    return { ok: response.ok, status: response.status, data: null, text: trimmed };
  }
}
