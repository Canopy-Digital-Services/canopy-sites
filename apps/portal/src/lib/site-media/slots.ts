/**
 * The size each kind of photo spot needs, on the long edge (`.claude/rules/quick-edit.md`, Photos). Free of
 * node modules: the server checks a photo against it, and the photo tool stops its zoom at the floor.
 */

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
