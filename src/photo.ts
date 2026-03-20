/** HMPO-authenticated JPEG retrieval from R2. */
import type { Env } from "./env";
import { PHOTOS_PREFIX } from "./env";
import { canonicalPhotoUrl, verifyHmpoJws } from "./auth";

/** Serves a JPEG from R2 when the request carries a valid HMPO JWS bearer token. */
export async function handlePhotoGet(
  request: Request,
  env: Env,
  code: string,
): Promise<Response> {
  const url = new URL(request.url);
  const canonical = canonicalPhotoUrl(url);
  const ok = await verifyHmpoJws(
    request.headers.get("Authorization"),
    canonical,
    env,
    fetch,
  );
  if (!ok) {
    return new Response(null, { status: 401 });
  }

  const key = `${PHOTOS_PREFIX}${code}.jpg`;
  const obj = await env.PHOTOS.get(key);
  if (!obj) {
    return new Response(null, { status: 404 });
  }

  const headers = new Headers();
  headers.set("Content-Type", "image/jpeg");
  headers.set("Cache-Control", "private, no-store");
  headers.set("Content-Length", String(obj.size));
  return new Response(obj.body, { status: 200, headers });
}
