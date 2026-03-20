/** Wrangler `rules` (type = "Text") inlines `.html` as a string default export. */
declare module "*.html" {
  const html: string;
  export default html;
}
