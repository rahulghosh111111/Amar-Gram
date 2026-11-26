// src/utils/http.ts
// fetch() for our own API: sends the login cookie, parses JSON and turns
// error responses into an Error carrying the server's message.

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: Record<string, unknown> = {}) { super(message); }
}

export async function jsonFetch<T = any>(url: string, options: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = options;
  const res = await fetch(url, {
    credentials: 'include',
    ...rest,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? `Something went wrong (HTTP ${res.status})`, res.status, body);
  return body as T;
}

/** "2026-12-07" → "Mon, 7 Dec 2026" (dates without a time, so no time-zone shift) */
export function formatDay(ymd: string | null | undefined, opts: Intl.DateTimeFormatOptions = {}) {
  if (!ymd) return '';
  return new Date(`${ymd.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC', ...opts,
  });
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
