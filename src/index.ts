/**
 * Cloudflare Worker: HMPO-authenticated JPEG delivery from R2 plus authenticated uploads.
 */
import { compactVerify, importSPKI } from "jose";

import { UPLOAD_PAGE_HTML } from "./upload-page";

/** Default HMPO RSA public key location (override with env). */
const DEFAULT_HMPO_KEY_URL =
  "https://www.passport.service.gov.uk/photo/public/keys/photo-code-auth-key.pub";

/** Path segment for photographer uploads (not a valid photo code). */
const UPLOAD_PATH = "/__upload";

/** Allowed photo code pattern: 6–8 alphanumeric characters. */
const PHOTO_CODE_RE = /^[A-Za-z0-9]{6,8}$/;

const MIN_JPEG_BYTES = 50 * 1024;
const MAX_JPEG_BYTES = 10 * 1024 * 1024;

/** R2 key prefix for stored JPEGs. */
const PHOTOS_PREFIX = "photos/";

export interface Env {
  PHOTOS: R2Bucket;
  UPLOAD_SECRET: string;
  HMPO_PUBLIC_KEY_PEM?: string;
  HMPO_PUBLIC_KEY_URL?: string;
}

/** In-memory verification key (Worker isolate lifetime). */
let cachedSpkiPem: string | null = null;
let cachedPublicKey: CryptoKey | null = null;

/**
 * Returns true if numeric JWT time claims appear to use Unix milliseconds.
 *
 * @param n - Claim value from JWT payload
 * @returns Whether n is plausibly a millisecond epoch
 */
function isLikelyMillisecondsEpoch(n: number): boolean {
  return n > 10_000_000_000;
}

/**
 * Parses HMPO JWT payload JSON after signature verification.
 *
 * @param raw - Decoded payload bytes
 * @returns Parsed claims
 */
function parsePayload(raw: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder().decode(raw);
  return JSON.parse(text) as Record<string, unknown>;
}

/**
 * Ensures token time window is valid in wall-clock time.
 *
 * @param iat - Issued-at claim
 * @param exp - Expiration claim
 * @param nowMs - Current time in milliseconds
 */
function assertTimeWindow(iat: number, exp: number, nowMs: number): void {
  if (isLikelyMillisecondsEpoch(exp) || isLikelyMillisecondsEpoch(iat)) {
    if (nowMs < iat || nowMs > exp) {
      throw new Error("Token outside validity window (ms)");
    }
    return;
  }
  const nowSec = Math.floor(nowMs / 1000);
  if (nowSec < iat || nowSec > exp) {
    throw new Error("Token outside validity window (s)");
  }
}

/**
 * Constant-time string equality for ASCII URLs (timingSafeEqual).
 *
 * @param a - Left string
 * @param b - Right string
 * @returns Whether strings are equal
 */
function constantTimeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) {
    return false;
  }
  return crypto.subtle.timingSafeEqual(ba, bb);
}

/**
 * Builds canonical photo URL expected in JWT `sub` (scheme, lowercase host, path).
 *
 * @param url - Request URL
 * @returns Canonical https URL without query or fragment
 */
function canonicalPhotoUrl(url: URL): string {
  const host = url.hostname.toLowerCase();
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }
  return `https://${host}${path}`;
}

/**
 * Loads HMPO RSA SPKI public key for RS256 verification.
 *
 * @param env - Worker bindings
 * @param fetchImpl - Fetch implementation (injectable for tests)
 * @returns CryptoKey for `compactVerify`
 */
async function getHmpoPublicKey(
  env: Env,
  fetchImpl: typeof fetch,
): Promise<CryptoKey> {
  let pem = env.HMPO_PUBLIC_KEY_PEM?.trim();
  if (!pem) {
    const keyUrl = env.HMPO_PUBLIC_KEY_URL ?? DEFAULT_HMPO_KEY_URL;
    if (cachedPublicKey && cachedSpkiPem === `url:${keyUrl}`) {
      return cachedPublicKey;
    }
    const res = await fetchImpl(keyUrl);
    if (!res.ok) {
      throw new Error(`Failed to fetch HMPO public key: ${String(res.status)}`);
    }
    pem = (await res.text()).trim();
    cachedSpkiPem = `url:${keyUrl}`;
  } else {
    if (cachedPublicKey && cachedSpkiPem === pem) {
      return cachedPublicKey;
    }
    cachedSpkiPem = pem;
  }

  const key = await importSPKI(pem, "RS256");
  cachedPublicKey = key;
  return key;
}

/**
 * Verifies HMPO JWS and returns true if authorized for this URL.
 *
 * @param authHeader - Raw Authorization header value
 * @param canonicalUrl - Expected `sub` claim
 * @param env - Worker bindings
 * @param fetchImpl - Fetch implementation
 * @returns Whether verification succeeded
 */
async function verifyHmpoJws(
  authHeader: string | null,
  canonicalUrl: string,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return false;
  }
  try {
    const key = await getHmpoPublicKey(env, fetchImpl);
    const { payload } = await compactVerify(token, key);
    const claims = parsePayload(payload);
    if (claims["iss"] !== "HMPO") {
      return false;
    }
    const sub = claims["sub"];
    if (typeof sub !== "string" || !constantTimeEqualString(sub, canonicalUrl)) {
      return false;
    }
    const iat = claims["iat"];
    const exp = claims["exp"];
    if (typeof iat !== "number" || typeof exp !== "number") {
      return false;
    }
    assertTimeWindow(iat, exp, Date.now());
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true if buffer begins with JPEG SOI marker.
 *
 * @param buf - Bytes to inspect
 * @returns Whether buffer looks like JPEG
 */
function isJpegMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 3) {
    return false;
  }
  const u8 = new Uint8Array(buf);
  return u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff;
}

/**
 * Generates a random 6–8 character alphanumeric photo code.
 *
 * @returns New code
 */
function randomPhotoCode(): string {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const length = 6 + Math.floor(Math.random() * 3);
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) {
    out += alphabet[b % alphabet.length];
  }
  return out;
}

/**
 * Validates upload bearer token using length-checked comparison.
 *
 * @param authHeader - Authorization header
 * @param secret - Configured upload secret
 * @returns Whether the token matches
 */
function verifyUploadSecret(
  authHeader: string | null,
  secret: string,
): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  return constantTimeEqualString(token, secret);
}

/**
 * Handles authenticated multipart JPEG upload to R2.
 *
 * @param request - Incoming POST
 * @param env - Worker bindings
 * @returns Response
 */
async function handleUpload(request: Request, env: Env): Promise<Response> {
  if (!env.UPLOAD_SECRET) {
    return new Response("Upload not configured", { status: 503 });
  }
  if (!verifyUploadSecret(request.headers.get("Authorization"), env.UPLOAD_SECRET)) {
    return new Response(null, { status: 401 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response("Invalid multipart body", { status: 400 });
  }
  // Workers FormData typing is `string | null`; multipart files are `File` at runtime.
  const entry = form.get("photo") as unknown;
  if (entry === null || typeof entry === "string") {
    return new Response('Expected multipart field "photo" (file)', { status: 400 });
  }
  const file = entry as File;
  if (!file.type.includes("jpeg") && !file.name.toLowerCase().endsWith(".jpg")) {
    return new Response("File must be JPEG", { status: 400 });
  }
  const buf = await file.arrayBuffer();
  if (buf.byteLength < MIN_JPEG_BYTES || buf.byteLength > MAX_JPEG_BYTES) {
    return new Response(
      `JPEG must be between ${String(MIN_JPEG_BYTES)} and ${String(MAX_JPEG_BYTES)} bytes`,
      { status: 400 },
    );
  }
  if (!isJpegMagic(buf)) {
    return new Response("Body is not a JPEG", { status: 400 });
  }

  let code = randomPhotoCode();
  for (let attempt = 0; attempt < 8; attempt++) {
    const key = `${PHOTOS_PREFIX}${code}.jpg`;
    const head = await env.PHOTOS.head(key);
    if (head === null) {
      await env.PHOTOS.put(key, buf, {
        httpMetadata: { contentType: "image/jpeg" },
      });
      const url = new URL(request.url);
      const publicUrl = `${url.origin}/${code}`;
      return Response.json({ code, url: publicUrl });
    }
    code = randomPhotoCode();
  }
  return new Response("Could not allocate unique code", { status: 503 });
}

/**
 * Serves a JPEG from R2 when HMPO JWS is valid.
 *
 * @param request - Incoming GET
 * @param env - Worker bindings
 * @param code - Photo path segment
 * @returns Response
 */
async function handlePhotoGet(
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

/**
 * Serves the browser upload UI at GET /__upload.
 *
 * @param env - Worker bindings
 * @returns HTML or 503 when upload is not configured
 */
function uploadPageResponse(env: Env): Response {
  if (!env.UPLOAD_SECRET) {
    return new Response(
      "Upload is not configured (set UPLOAD_SECRET / wrangler secret).",
      {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }
  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "script-src 'unsafe-inline'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
  return new Response(UPLOAD_PAGE_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": csp,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

/**
 * Worker entry: routes uploads and HMPO-gated photo retrieval.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/robots.txt") {
      return new Response("User-agent: *\nDisallow: /\n", {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    if (path === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }

    if (path === UPLOAD_PATH && request.method === "GET") {
      return uploadPageResponse(env);
    }
    if (path === UPLOAD_PATH && request.method === "POST") {
      return handleUpload(request, env);
    }

    if (request.method !== "GET") {
      return new Response(null, { status: 405 });
    }

    const seg = path.startsWith("/") ? path.slice(1) : path;
    if (!seg || seg.includes("/")) {
      return new Response(null, { status: 404 });
    }

    if (!PHOTO_CODE_RE.test(seg)) {
      return new Response(null, { status: 404 });
    }

    return handlePhotoGet(request, env, seg);
  },
};
