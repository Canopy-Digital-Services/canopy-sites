/**
 * What the upload route (`src/app/site-photos/route.ts`) and the pages that
 * post to it share. Nothing here reaches the server's image library, so a
 * client component can import it.
 */

export const PHOTO_UPLOAD_PATH = "/site-photos";
export const PHOTO_NAME_HEADER = "X-Photo-Name";
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
/** How many photos one Quick Edit message carries. */
export const PHOTOS_PER_MESSAGE = 4;

/**
 * What the file picker offers. HEIC is left out on purpose: an iPhone then
 * hands over a JPEG, which preflight can read, where it would hand over HEIC
 * if the picker took it.
 */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
