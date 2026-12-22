// 3.29 (6.8 QA #9): /e/<slug> and /e/<slug>/blocks/<id> are client pages, so
// a missing or private entity answered HTTP 200 with "Entity not found". The
// server wrappers (page.tsx) now read the api first and call notFound() — but
// only on the api's own "not found" answer. A timeout, a network error, a 5xx
// or a 404 from some other path (wrong base URL, route not mounted) leaves the
// page to render as before, so a misconfiguration never turns every entity
// page into a 404. When the read succeeds, the page gets the data as a prop
// and does not fetch it a second time from the browser.

export interface ApiAnswer {
  status: number;
  body: unknown;
}

const detailOf = (a: ApiAnswer | null): unknown =>
  a && a.body && typeof a.body === "object" ? (a.body as { detail?: unknown }).detail : undefined;

/** True only for the api's own 404 with this exact detail (e.g. "Entity not found"). */
export function isApiNotFound(a: ApiAnswer | null, detail: string): boolean {
  return !!a && a.status === 404 && detailOf(a) === detail;
}

/** True only for FastAPI's 422 on this path parameter (e.g. a block id that isn't a uuid). */
export function isApiInvalidParam(a: ApiAnswer | null, param: string): boolean {
  if (!a || a.status !== 422) return false;
  const d = detailOf(a);
  return Array.isArray(d) && d.some((e) => Array.isArray(e?.loc) && e.loc[0] === "path" && e.loc[1] === param);
}

/** The JSON body of a 2xx answer, else null. */
export function okBody<T>(a: ApiAnswer | null): T | null {
  return a && a.status >= 200 && a.status < 300 && a.body && typeof a.body === "object" ? (a.body as T) : null;
}

// Server-side base: an optional internal address (e.g. http://api:8000 inside
// the compose network, no /api/v1), else the public api URL the browser uses.
const SERVER_API_BASE = (
  process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

/** Anonymous GET against the api; null if there is no answer in time. */
export async function apiGet(path: string, timeoutMs = 2000): Promise<ApiAnswer | null> {
  try {
    const r = await fetch(`${SERVER_API_BASE}/api/v1${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await r.json().catch(() => null);
    return { status: r.status, body };
  } catch {
    return null;
  }
}
