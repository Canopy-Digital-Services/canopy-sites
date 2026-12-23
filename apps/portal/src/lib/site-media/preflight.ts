import { createHash } from "node:crypto";
import sharp, { type Sharp } from "sharp";
import type { Crop, Size } from "./framing";
import { MAX_PHOTO_BYTES } from "./upload";

/**
 * Image preflight (PRD D5, D33; the numbers are `.claude/rules/quick-edit.md`,
 * "Image preflight"). Every photo an owner uploads goes through here before
 * anything keeps it: the format is checked by decoding it, never by its name;
 * the phone's orientation is applied and its EXIF dropped (phone photos carry
 * GPS); the long edge is brought down to MASTER_EDGE; and it is encoded again
 * to MASTER_BYTES or less, as JPEG, or WebP when it has transparency. What
 * comes out is the one master the site's repo keeps: Astro builds the sizes a
 * page serves.
 */

export const MAX_UPLOAD_BYTES = MAX_PHOTO_BYTES;
const MASTER_EDGE = 2400;
const MASTER_BYTES = 1024 * 1024;
/** What the model is shown (PRD D33): enough to describe and judge a photo, small enough to send every turn. */
const VIEW_EDGE = 1024;
/** A photo in a grid of them, in the portal. */
const SMALL_EDGE = 480;
/** One photo on its own in the portal, as large as a screen shows it. */
const LARGE_EDGE = 1600;

/** A refusal worded for the owner. */
export class MediaError extends Error {}

export interface Master {
  bytes: Buffer;
  format: "jpeg" | "webp";
  width: number;
  height: number;
  sha256: string;
}

const REFUSED: Record<string, string> = {
  gif: "A GIF can't go on the site. Send a photo as a JPEG or PNG.",
  svg: "An SVG can't go on the site. Send a photo as a JPEG or PNG.",
  pdf: "That's a PDF, not a photo. Send a JPEG or PNG.",
};
const HEIC = "That photo is in Apple's HEIC format, which the site can't take yet. Send it from your phone, or export it as a JPEG.";
const UNREADABLE = "That file isn't a photo the site can read. Send a JPEG, PNG, or WebP.";

/** HEIC and HEIF name themselves at the start of the file; the image library reads only AVIF from that family. */
function isHeic(input: Buffer): boolean {
  if (input.length < 12 || input.toString("latin1", 4, 8) !== "ftyp") return false;
  return /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(input.toString("latin1", 8, 12));
}

export async function preflight(input: Buffer): Promise<Master> {
  if (input.length === 0) throw new MediaError(UNREADABLE);
  if (input.length > MAX_UPLOAD_BYTES) throw new MediaError("That photo is over 25 MB. Send a smaller one.");

  let format: string | undefined;
  let hasAlpha = false;
  try {
    // One frame only, and a ceiling on pixels: a file can't make the server decode a poster.
    const meta = await sharp(input, { failOn: "error", limitInputPixels: 100_000_000, pages: 1 }).metadata();
    format = meta.format;
    hasAlpha = Boolean(meta.hasAlpha);
  } catch {
    throw new MediaError(isHeic(input) ? HEIC : UNREADABLE);
  }
  if (format && REFUSED[format]) throw new MediaError(REFUSED[format]);
  if (format === "heif" && isHeic(input)) throw new MediaError(HEIC);
  if (!format || !["jpeg", "png", "webp", "heif"].includes(format)) throw new MediaError(UNREADABLE);

  try {
    // rotate() with no angle applies the EXIF orientation; with no keepMetadata, the output carries none.
    const upright = sharp(input, { failOn: "error", limitInputPixels: 100_000_000, pages: 1 })
      .rotate()
      .resize({ width: MASTER_EDGE, height: MASTER_EDGE, fit: "inside", withoutEnlargement: true });
    return await encodeMaster(upright, hasAlpha);
  } catch (err) {
    if (err instanceof MediaError) throw err;
    throw new MediaError(UNREADABLE);
  }
}

/**
 * Encodes upright pixels as a master: JPEG, or WebP when they show transparency, at the best quality that fits
 * MASTER_BYTES. Decoded once, to raw pixels, so each quality tried only encodes.
 */
async function encodeMaster(image: Sharp, hasAlpha: boolean): Promise<Master> {
  const upright = await image.raw().toBuffer({ resolveWithObject: true });
  const pixels = () => sharp(upright.data, { raw: { width: upright.info.width, height: upright.info.height, channels: upright.info.channels } });
  const transparent = hasAlpha && !(await pixels().stats()).isOpaque;
  let out: { data: Buffer; info: { width: number; height: number } } | null = null;
  for (const quality of [84, 76, 68, 60, 50]) {
    out = await (transparent ? pixels().webp({ quality }) : pixels().flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true })).toBuffer({
      resolveWithObject: true,
    });
    if (out.data.length <= MASTER_BYTES) break;
  }
  if (!out || out.data.length > MASTER_BYTES) throw new MediaError("That photo is too detailed to bring under the site's size. Send a smaller one.");
  return {
    bytes: out.data,
    format: transparent ? "webp" : "jpeg",
    width: out.info.width,
    height: out.info.height,
    sha256: createHash("sha256").update(out.data).digest("hex"),
  };
}

/** Cuts a crop (`framing.ts`) from a master: a new master, so the size check and everything after it treat it like any photo. */
export async function cropMaster(master: Buffer, crop: Crop): Promise<Master> {
  const meta = await sharp(master).metadata();
  if (!meta.width || !meta.height) throw new MediaError(UNREADABLE);
  const [w, h] = crop.turns % 2 ? [meta.height, meta.width] : [meta.width, meta.height];
  const left = Math.min(w - 1, Math.max(0, Math.round(crop.x * w)));
  const top = Math.min(h - 1, Math.max(0, Math.round(crop.y * h)));
  const width = Math.max(1, Math.min(w - left, Math.round(crop.width * w)));
  const height = Math.max(1, Math.min(h - top, Math.round(crop.height * h)));
  // Turned in a pass of its own, so the rectangle is measured on the turned photo whatever order sharp would pick.
  const turned = await sharp(master).rotate(crop.turns * 90).toBuffer();
  return encodeMaster(sharp(turned).extract({ left, top, width, height }), Boolean(meta.hasAlpha));
}

/** A master as the model sees it: a small JPEG. */
export async function modelView(master: Buffer): Promise<Buffer> {
  return sharp(master)
    .resize({ width: VIEW_EDGE, height: VIEW_EDGE, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 72 })
    .toBuffer();
}

/** An image shown in the portal, with the size its master has: the photo tool measures its zoom on that, not on the copy. */
export interface PortalView {
  bytes: Buffer;
  master: Size;
}

/**
 * An image for a page of the portal to show, as WebP: `small` for a grid of
 * them, or large enough to look at on its own. Null for a file that isn't an
 * image. It may come straight from a site's repo, which never went through
 * preflight, so its orientation is applied and its size is held here.
 */
export async function portalView(image: Buffer, size: "small" | "large"): Promise<PortalView | null> {
  const edge = size === "small" ? SMALL_EDGE : LARGE_EDGE;
  const source = () => sharp(image, { limitInputPixels: 100_000_000, pages: 1 });
  try {
    const { autoOrient: upright } = await source().metadata();
    const kept = Math.min(1, MASTER_EDGE / Math.max(upright.width, upright.height));
    const bytes = await source().rotate().resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    return { bytes, master: { width: Math.round(upright.width * kept), height: Math.round(upright.height * kept) } };
  } catch {
    return null;
  }
}

// Size per slot: in slots.ts, which a browser can load too (the photo tool keeps its zoom above the floor).
export { LOW_RESOLUTION, sizeVerdict, slotFor, type SizeVerdict, type Slot } from "./slots";
