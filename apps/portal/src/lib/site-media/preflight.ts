import { createHash } from "node:crypto";
import sharp from "sharp";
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
async function encodeMaster(image: sharp.Sharp, hasAlpha: boolean): Promise<Master> {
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

/**
 * The part of a photo to keep (ROADMAP E64): quarter turns clockwise, then a rectangle of the turned photo as
 * fractions of its width and height. The photo tool and Quick Edit send these numbers, never pixels.
 */
export interface Crop {
  turns: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A crop's numbers as the server takes them: anything else is refused, never clamped into something nobody asked for. */
export function parseCrop(input: unknown): Crop | null {
  if (input === null || typeof input !== "object") return null;
  const c = input as Record<string, unknown>;
  const turns = c.turns;
  if (turns !== 0 && turns !== 1 && turns !== 2 && turns !== 3) return null;
  const n = [c.x, c.y, c.width, c.height];
  if (!n.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [x, y, width, height] = n as number[];
  // A little slack for a browser's floating point at the photo's far edge.
  const EPS = 1e-6;
  if (x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1 + EPS || y + height > 1 + EPS) return null;
  return { turns, x, y, width, height };
}

/** Cuts a crop from a master: a new master, so the size check and everything after it treat it like any photo. */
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

// ---------------------------------------------------------------------------
// Size per slot

/** The long edge, in pixels: refused under `floor`, used under `recommended` only when the owner says so. */
export interface Slot {
  name: string;
  floor: number;
  recommended?: number;
}

const SLOTS: Array<{ pattern: RegExp; slot: Slot }> = [
  { pattern: /^team\/[^/]+\/photo$/, slot: { name: "headshot", floor: 400 } },
  { pattern: /^pages\/[^/]+\/hero\/image\/src$/, slot: { name: "picture at the top of a page", floor: 1200, recommended: 1800 } },
  { pattern: /^gallery\/[^/]+\/src$/, slot: { name: "gallery photo", floor: 800, recommended: 1200 } },
];

/** The slot a photo field is, by its address; a photo field with none listed gets the gallery's sizes. */
export function slotFor(address: string): Slot {
  return SLOTS.find((s) => s.pattern.test(address))?.slot ?? { name: "photo", floor: 800, recommended: 1200 };
}

export type SizeVerdict = { ok: true } | { ok: false; low: boolean; message: string };

/** The low-resolution question the model relays (`.claude/rules/quick-edit.md`). */
export const LOW_RESOLUTION =
  "This picture is low resolution and will look blurry on the page. Do you have a better version, or do you want to see what it looks like on the preview anyway?";

export function sizeVerdict(slot: Slot, width: number, height: number, allowLow: boolean): SizeVerdict {
  const edge = Math.max(width, height);
  if (edge < slot.floor) {
    return { ok: false, low: false, message: `That picture is too small for a ${slot.name}: it is ${edge} pixels on its long side, and the page needs at least ${slot.floor}.` };
  }
  if (slot.recommended && edge < slot.recommended && !allowLow) return { ok: false, low: true, message: LOW_RESOLUTION };
  return { ok: true };
}
