/**
 * Minimal JPEG header parsing to read image dimensions without a full decode.
 * Used to enforce GOV.UK digital passport photo pixel minimums.
 */

/** Marker bytes that begin a Start-of-Frame segment (baseline / progressive / lossless). */
const JPEG_SOF_MARKERS: ReadonlySet<number> = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

/**
 * Reads width and height from JPEG SOF marker(s) in the buffer.
 * If multiple SOF segments exist (e.g. embedded thumbnail), returns the pair
 * with the largest pixel area.
 *
 * @param buf - Raw JPEG bytes (must start with SOI `FF D8`).
 * @returns Dimensions when at least one valid SOF is found; otherwise `null`.
 */
export function readJpegDimensions(
  buf: ArrayBuffer,
): { width: number; height: number } | null {
  const u8 = new Uint8Array(buf);
  if (u8.length < 4 || u8[0] !== 0xff || u8[1] !== 0xd8) {
    return null;
  }

  let i = 2;
  let bestArea = 0;
  let best: { width: number; height: number } | null = null;

  while (i + 1 < u8.length) {
    if (u8[i] !== 0xff) {
      break;
    }
    i += 1;
    while (i < u8.length && u8[i] === 0xff) {
      i += 1;
    }
    if (i >= u8.length) {
      break;
    }
    const marker = u8[i];
    i += 1;

    if (marker === 0 || marker === 0xff) {
      continue;
    }
    if (marker === 0xd9) {
      break;
    }
    if (marker === 0xda) {
      if (i + 1 >= u8.length) {
        break;
      }
      const sosLen = (u8[i] << 8) | u8[i + 1];
      if (sosLen < 2 || i + sosLen > u8.length) {
        break;
      }
      i += sosLen;
      break;
    }

    if (marker >= 0xd0 && marker <= 0xd7) {
      continue;
    }

    if (i + 1 >= u8.length) {
      break;
    }
    const segLen = (u8[i] << 8) | u8[i + 1];
    if (segLen < 2 || i + segLen > u8.length) {
      break;
    }

    if (JPEG_SOF_MARKERS.has(marker) && segLen >= 7 && i + 6 < u8.length) {
      const h = (u8[i + 3] << 8) | u8[i + 4];
      const w = (u8[i + 5] << 8) | u8[i + 6];
      if (h > 0 && w > 0) {
        const area = w * h;
        if (area > bestArea) {
          bestArea = area;
          best = { width: w, height: h };
        }
      }
    }

    i += segLen;
  }

  return best;
}
