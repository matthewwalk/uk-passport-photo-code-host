/** JPEG upload handling: validation, storage, and the browser upload UI. */
import type { Env } from "./env";
import {
  MAX_JPEG_BYTES,
  MIN_JPEG_BYTES,
  MIN_JPEG_HEIGHT,
  MIN_JPEG_WIDTH,
  PHOTOS_PREFIX,
} from "./env";
import { verifyUploadSecret } from "./auth";
import { readJpegDimensions } from "./jpeg-dimensions";
import { UPLOAD_PAGE_HTML } from "./upload-page";

/** Returns true if the buffer starts with the JPEG SOI marker (FF D8 FF). */
function isJpegMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 3) {
    return false;
  }
  const u8 = new Uint8Array(buf);
  return u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff;
}

/** Generates a random 6-8 character alphanumeric photo code. */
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

/** Serves the browser upload UI at `GET /__upload`. Returns 503 when UPLOAD_SECRET is unset. */
export function uploadPageResponse(env: Env): Response {
  if (!env.UPLOAD_SECRET) {
    return new Response(
      "Upload is not configured (set UPLOAD_SECRET via wrangler secret).",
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

/** Handles authenticated multipart JPEG upload to R2, returning a `{code, url}` JSON response. */
export async function handleUpload(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.UPLOAD_SECRET) {
    return new Response("Upload not configured", { status: 503 });
  }
  if (
    !verifyUploadSecret(
      request.headers.get("Authorization"),
      env.UPLOAD_SECRET,
    )
  ) {
    return new Response(null, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response("Invalid multipart body", { status: 400 });
  }

  const entry = form.get("photo") as unknown;
  if (entry === null || typeof entry === "string") {
    return new Response('Expected multipart field "photo" (file)', {
      status: 400,
    });
  }
  const file = entry as File;
  if (
    !file.type.includes("jpeg") &&
    !file.name.toLowerCase().endsWith(".jpg")
  ) {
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

  const dims = readJpegDimensions(buf);
  if (dims === null) {
    return new Response("Could not read JPEG dimensions", { status: 400 });
  }
  if (dims.width < MIN_JPEG_WIDTH || dims.height < MIN_JPEG_HEIGHT) {
    return new Response(
      `JPEG must be at least ${String(MIN_JPEG_WIDTH)}×${String(MIN_JPEG_HEIGHT)} pixels (GOV.UK digital photo rules); this file is ${String(dims.width)}×${String(dims.height)}`,
      { status: 400 },
    );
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
