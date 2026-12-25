/** Adding something of the portal's to a page of a site, as the canvas, the preview page, and the staging host do. */

export const escapeAttr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The page with `added` as the last thing in its body. */
export function beforeBodyEnd(html: string, added: string): string {
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, (m) => added + m) : html + added;
}
