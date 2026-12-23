/**
 * What the upload route (`src/app/site-photos/route.ts`) and the pages that
 * post to it share. Nothing here reaches the server's image library, so a
 * client component can import it.
 */

export const PHOTO_UPLOAD_PATH = "/site-photos";
export const PHOTO_NAME_HEADER = "X-Photo-Name";
/** On a photo the portal shows (`photoSrc`): the size the site keeps it at, "1800x1200". The copy itself may be smaller. */
export const PHOTO_SIZE_HEADER = "X-Photo-Size";
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
/** How many photos one Quick Edit message carries. */
export const PHOTOS_PER_MESSAGE = 4;

/**
 * What the file picker offers. HEIC is left out on purpose: an iPhone then
 * hands over a JPEG, which preflight can read, where it would hand over HEIC
 * if the picker took it.
 */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

/**
 * Where a copy of a site's image is, for a page of the portal to show: small,
 * for a grid of them, unless it is asked for large.
 * The site and its published commit are in the address so that a browser,
 * which keeps the photo, never shows it for another site's file at the same
 * path, or for this one's after Canopy replaced it.
 */
export function photoSrc(site: { id: string; commit: string }, assetPath: string, size: "small" | "large" = "small"): string {
  const query = new URLSearchParams({ site: site.id, at: site.commit.slice(0, 8), path: assetPath, ...(size === "large" ? { size } : {}) });
  return `${PHOTO_UPLOAD_PATH}?${query}`;
}
