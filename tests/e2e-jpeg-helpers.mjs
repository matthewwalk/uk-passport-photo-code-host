/**
 * Build synthetic JPEG buffers for e2e upload validation (dimension rules).
 * Must match `MIN_JPEG_BYTES` in `src/env.ts` (50 KiB).
 */
import { encode as jpegEncode } from "jpeg-js";

/** Minimum JPEG file size enforced by the Worker (keep in sync with `src/env.ts`). */
export const MIN_JPEG_BYTES_E2E = 50 * 1024;

/**
 * Inserts JPEG COM (comment) segments immediately after SOI until the file is
 * at least `targetMinBytes` long.
 *
 * @param {Uint8Array | Buffer} jpegBytes - Full JPEG including `FF D8` SOI.
 * @param {number} targetMinBytes - Minimum total byte length.
 * @returns {Uint8Array}
 */
export function insertComPaddingAfterSoi(jpegBytes, targetMinBytes) {
  const u8 =
    jpegBytes instanceof Buffer ? new Uint8Array(jpegBytes) : jpegBytes;
  if (u8.byteLength >= targetMinBytes) {
    return new Uint8Array(u8);
  }
  const need = targetMinBytes - u8.byteLength;
  const insert = [];
  let remaining = need;
  while (remaining > 0) {
    if (remaining <= 4) {
      insert.push(0xff, 0xfe, 0x00, 0x02);
      remaining -= 4;
      continue;
    }
    const payloadLen = Math.min(65533, remaining - 4);
    const segLen = payloadLen + 2;
    insert.push(0xff, 0xfe, (segLen >> 8) & 0xff, segLen & 0xff);
    for (let i = 0; i < payloadLen; i += 1) {
      insert.push(0x20);
    }
    remaining -= 4 + payloadLen;
  }
  const out = new Uint8Array(2 + insert.length + u8.byteLength - 2);
  out.set(u8.subarray(0, 2), 0);
  out.set(insert, 2);
  out.set(u8.subarray(2), 2 + insert.length);
  return out;
}

/**
 * Returns a valid baseline JPEG (500×600 px) padded to ≥50 KiB. Both width and
 * height are below GOV.UK minimums (600×750).
 *
 * @returns {Uint8Array}
 */
export function buildUndersizedDimensionsJpeg() {
  const width = 500;
  const height = 600;
  const data = new Uint8Array(width * height * 4);
  data.fill(255);
  const encoded = jpegEncode({ data, width, height }, 90);
  const raw =
    encoded.data instanceof Uint8Array
      ? encoded.data
      : new Uint8Array(encoded.data);
  return insertComPaddingAfterSoi(raw, MIN_JPEG_BYTES_E2E);
}

/**
 * Returns bytes starting with JPEG SOI and only COM markers (no SOF), ≥50 KiB,
 * so the Worker accepts magic + size but cannot read dimensions.
 *
 * @returns {Uint8Array}
 */
export function buildJpegWithoutSofSegment() {
  const insert = [0xff, 0xd8];
  let remaining = MIN_JPEG_BYTES_E2E - 2;
  while (remaining > 0) {
    if (remaining <= 4) {
      insert.push(0xff, 0xfe, 0x00, 0x02);
      remaining -= 4;
      continue;
    }
    const payloadLen = Math.min(65533, remaining - 4);
    const segLen = payloadLen + 2;
    insert.push(0xff, 0xfe, (segLen >> 8) & 0xff, segLen & 0xff);
    for (let i = 0; i < payloadLen; i += 1) {
      insert.push(0x20);
    }
    remaining -= 4 + payloadLen;
  }
  return new Uint8Array(insert);
}
