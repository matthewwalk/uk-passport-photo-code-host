import type { Env } from "./env";
import { UPLOAD_PATH } from "./env";

/** HTTP 429 when a rate limit is exceeded (per Cloudflare colo + key). */
export function rateLimitExceededResponse(periodSeconds: number): Response {
  return new Response(null, {
    status: 429,
    headers: {
      "Retry-After": String(periodSeconds),
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Returns a stable client identifier for abuse-oriented limits. Prefer
 * CF-Connecting-IP at the edge; falls back for local `wrangler dev`.
 *
 * @param request - Incoming request
 * @returns Opaque key segment (not a secret)
 */
export function rateLimitClientKey(request: Request): string {
  return (
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/**
 * Enforces route-appropriate limits before handlers run.
 *
 * @param request - Incoming request
 * @param env - Worker bindings
 * @param pathname - URL pathname
 * @returns 429 response to short-circuit, or null to continue
 */
export async function enforceRateLimit(
  request: Request,
  env: Env,
  pathname: string,
): Promise<Response | null> {
  if (pathname === "/robots.txt" || pathname === "/favicon.ico") {
    return null;
  }

  const actor = rateLimitClientKey(request);

  if (request.method === "POST" && pathname === UPLOAD_PATH) {
    const { success } = await env.UPLOAD_RATE_LIMIT.limit({
      key: `upload:${actor}`,
    });
    if (!success) return rateLimitExceededResponse(60);
    return null;
  }

  const { success } = await env.PUBLIC_RATE_LIMIT.limit({
    key: `site:${actor}`,
  });
  if (!success) return rateLimitExceededResponse(60);
  return null;
}
