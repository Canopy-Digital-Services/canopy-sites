/**
 * A draft's photos on the canvas and the preview page (ROADMAP E50). Both
 * show the draft's build with a `<base>` at the site's live address (PRD
 * D47), so its styles and scripts load from the live site. A photo the draft
 * brings is in the draft's build only, so on a draft that brings one, the
 * page's fingerprinted images are pointed at the portal's `/draft-assets`
 * route, which serves them from that build.
 */

/** A fingerprinted image file as Astro names it under `_astro/`. */
export const DRAFT_IMAGE = /^[A-Za-z0-9][A-Za-z0-9._~@-]*\.(?:jpe?g|png|webp|avif)$/i;

const IN_HTML = /(["'\s,(=])\/_astro\/([A-Za-z0-9][A-Za-z0-9._~@-]*\.(?:jpe?g|png|webp|avif))(?=["'\s,)?#]|$)/gi;

/**
 * Points every root-relative `/_astro/` image in a draft page at the portal.
 * `portal` is the portal's own address, from configuration.
 */
export function draftImages(html: string, portal: string, siteId: string): string {
  const base = `${portal.replace(/\/$/, "")}/draft-assets/${encodeURIComponent(siteId)}/_astro/`;
  return html.replace(IN_HTML, (_m, before: string, file: string) => `${before}${base}${file}`);
}
