import type { ActionFailure } from '@/types/actions';

/** A JSON answer that belongs to one person, so no cache may keep it. */
export function jsonPrivate(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export function failureStatus(code: ActionFailure['code']): number {
  switch (code) {
    case 'unauthorized':
      return 401;
    case 'validation':
      return 400;
    case 'rate_limited':
      return 429;
    default:
      return 500;
  }
}

export function jsonFailure({ code, message, retryAfter }: ActionFailure): Response {
  const response = jsonPrivate({ code, message }, failureStatus(code));
  if (retryAfter) response.headers.set('Retry-After', String(retryAfter));
  return response;
}

/**
 * Whether a request came from our own pages. Server actions check this
 * themselves; route handlers that change something must call it.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  // Behind a proxy, Host can be an internal address. A page on another site
  // cannot set either header on a request that carries this site's cookies.
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const MAX_BODY = 64 * 1024;

/**
 * The JSON object in a write from our own pages, or null for anything else.
 * Asking for a JSON content type also keeps out plain forms on other sites.
 */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!isSameOrigin(request)) return null;
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return null;
    const body: unknown = JSON.parse(text);
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
