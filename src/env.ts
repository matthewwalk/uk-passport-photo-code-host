/** Shared types and constants for the UK passport photo code host worker. */

export interface Env {
  PHOTOS: R2Bucket;
  UPLOAD_SECRET: string;
  HMPO_PUBLIC_KEY_PEM?: string;
  HMPO_PUBLIC_KEY_URL?: string;
}

export const DEFAULT_HMPO_KEY_URL =
  "https://www.passport.service.gov.uk/photo/public/keys/photo-code-auth-key.pub";

export const UPLOAD_PATH = "/__upload";

export const PHOTO_CODE_RE = /^[A-Za-z0-9]{6,8}$/;

export const MIN_JPEG_BYTES = 50 * 1024;
export const MAX_JPEG_BYTES = 10 * 1024 * 1024;

export const PHOTOS_PREFIX = "photos/";
