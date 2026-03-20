/**
 * Upload UI served at GET /__upload. Markup lives in {@link ./upload-page.html};
 * Wrangler bundles it as a string via `rules` in wrangler.toml.
 */
import uploadPageHtml from "./upload-page.html";

export const UPLOAD_PAGE_HTML = uploadPageHtml;
