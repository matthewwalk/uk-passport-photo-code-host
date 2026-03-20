/**
 * Cloudflare Worker entry point: routes requests to upload and
 * HMPO-authenticated photo retrieval handlers.
 */
import type { Env } from "./env";
import { PHOTO_CODE_RE, UPLOAD_PATH } from "./env";
import { handlePhotoGet } from "./photo";
import { enforceRateLimit } from "./rate-limit";
import { handleUpload, uploadPageResponse } from "./upload";

export type { Env } from "./env";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    const limited = await enforceRateLimit(request, env, path);
    if (limited) return limited;

    if (path === "/robots.txt") {
      return new Response("User-agent: *\nDisallow: /\n", {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    if (path === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }

    if (path === UPLOAD_PATH) {
      if (request.method === "GET") return uploadPageResponse(env);
      if (request.method === "POST") return handleUpload(request, env);
    }

    if (request.method !== "GET") {
      return new Response(null, { status: 405 });
    }

    const seg = path.startsWith("/") ? path.slice(1) : path;
    if (!seg || seg.includes("/") || !PHOTO_CODE_RE.test(seg)) {
      return new Response(null, { status: 404 });
    }

    return handlePhotoGet(request, env, seg);
  },
};
