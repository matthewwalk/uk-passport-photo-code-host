/**
 * Authentication and cryptographic verification for HMPO JWS tokens
 * and photographer upload secrets.
 */
import { compactVerify, importSPKI } from "jose";

import type { Env } from "./env";
import { DEFAULT_HMPO_KEY_URL } from "./env";

let cachedSpkiPem: string | null = null;
let cachedPublicKey: CryptoKey | null = null;

function isLikelyMillisecondsEpoch(n: number): boolean {
  return n > 10_000_000_000;
}

/** Decodes and parses JWT payload bytes into a claims object. */
function parsePayload(raw: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder().decode(raw);
  return JSON.parse(text) as Record<string, unknown>;
}

/**
 * Validates that current time falls within the JWT's iat/exp window.
 * Handles both Unix-second and millisecond epoch formats.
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

/** Constant-time string equality to prevent timing side-channels. */
export function constantTimeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) {
    return false;
  }
  return crypto.subtle.timingSafeEqual(ba, bb);
}

/**
 * Builds the canonical `https://host/path` URL that HMPO places in the
 * JWT `sub` claim (lowercase host, no trailing slash, no query/fragment).
 */
export function canonicalPhotoUrl(url: URL): string {
  const host = url.hostname.toLowerCase();
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }
  return `https://${host}${path}`;
}

/**
 * Loads the HMPO RSA SPKI public key for RS256 verification.
 * Caches in-memory for the Worker isolate lifetime.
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
 * Verifies an HMPO JWS bearer token against the expected canonical URL.
 * Checks issuer, subject, and time-window claims after signature verification.
 */
export async function verifyHmpoJws(
  authHeader: string | null,
  canonicalUrl: string,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  if (!authHeader?.startsWith("Bearer ")) {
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

/** Validates a photographer's upload bearer token against the configured secret. */
export function verifyUploadSecret(
  authHeader: string | null,
  secret: string,
): boolean {
  if (!authHeader?.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  return constantTimeEqualString(token, secret);
}
