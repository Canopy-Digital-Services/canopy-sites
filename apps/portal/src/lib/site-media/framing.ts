/**
 * How a photo sits in its spot (ROADMAP E64), in numbers that the photo tool, the server's crop, and later the
 * automatic framing and Quick Edit share. Free of node modules, so a browser loads it too.
 *
 * A framing is quarter turns clockwise, a zoom (1: the photo just covers the frame), and the point of the turned
 * photo at the frame's center, as fractions of its width and height. A crop is what the server is sent: the turns,
 * and the part of the turned photo to keep, as fractions. The photo always covers the frame: no framing leaves a gap.
 */

export type Turns = 0 | 1 | 2 | 3;

export interface Framing {
  turns: Turns;
  zoom: number;
  cx: number;
  cy: number;
}

export interface Crop {
  turns: Turns;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** A photo just placed: upright, whole, centered. */
export const CENTERED: Framing = { turns: 0, zoom: 1, cx: 0.5, cy: 0.5 };

export function turnedSize(size: Size, turns: Turns): Size {
  return turns % 2 ? { width: size.height, height: size.width } : size;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The part of the turned photo a frame of `ratio` (width over height) shows at zoom 1, in the photo's pixels. */
function cover(size: Size, ratio: number): Size {
  return size.width / size.height > ratio ? { width: size.height * ratio, height: size.height } : { width: size.width, height: size.width / ratio };
}

/**
 * The most a photo can be zoomed in its frame: past it, the part kept would be under `floor` pixels on its long
 * edge (the spot's floor, `slots.ts`). `size` is the photo as the server keeps it. Never under 1.
 */
export function maxZoom(size: Size, ratio: number, turns: Turns, floor: number): number {
  const c = cover(turnedSize(size, turns), ratio);
  return Math.max(1, Math.max(c.width, c.height) / floor);
}

/** A framing brought inside what the photo allows: zoom between 1 and `max`, and the photo covering the frame. */
export function clampFraming(size: Size, ratio: number, f: Framing, max: number): Framing {
  const zoom = clamp(f.zoom, 1, Math.max(1, max));
  const t = turnedSize(size, f.turns);
  const c = cover(t, ratio);
  const halfW = c.width / zoom / 2 / t.width;
  const halfH = c.height / zoom / 2 / t.height;
  return { turns: f.turns, zoom, cx: clamp(f.cx, halfW, 1 - halfW), cy: clamp(f.cy, halfH, 1 - halfH) };
}

/** The crop a framing makes: what the server cuts, and what the tool's frame shows. */
export function cropOf(size: Size, ratio: number, f: Framing): Crop {
  const t = turnedSize(size, f.turns);
  const c = cover(t, ratio);
  const width = c.width / f.zoom / t.width;
  const height = c.height / f.zoom / t.height;
  return {
    turns: f.turns,
    x: clamp(f.cx - width / 2, 0, 1 - width),
    y: clamp(f.cy - height / 2, 0, 1 - height),
    width,
    height,
  };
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
