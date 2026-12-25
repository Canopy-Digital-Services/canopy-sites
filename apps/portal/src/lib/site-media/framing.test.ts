import { describe, expect, it } from "vitest";
import { CENTERED, clampFraming, cropOf, isWhole, longEdge, maxZoom, parseCrop, ratioOf } from "./framing";

const WIDE = { width: 2000, height: 1000 };

describe("framing (E64)", () => {
  it("covers the frame at zoom 1, centered", () => {
    // A square frame on a 2:1 photo keeps its middle half.
    expect(cropOf(WIDE, 1, CENTERED)).toEqual({ turns: 0, x: 0.25, y: 0, width: 0.5, height: 1 });
    // A 4:1 frame keeps the full width and the middle half of the height.
    expect(cropOf(WIDE, 4, CENTERED)).toEqual({ turns: 0, x: 0, y: 0.25, width: 1, height: 0.5 });
  });

  it("measures a turned photo as it stands after the turn", () => {
    // Turned, the photo is 1000 by 2000: a square keeps the full width and half the height.
    expect(cropOf(WIDE, 1, { ...CENTERED, turns: 1 })).toEqual({ turns: 1, x: 0, y: 0.25, width: 1, height: 0.5 });
  });

  it("never leaves a gap: a framing past the photo's edge comes back to it", () => {
    const f = clampFraming(WIDE, 1, { turns: 0, zoom: 1, cx: 0.05, cy: 0.9 }, 3);
    expect(f).toEqual({ turns: 0, zoom: 1, cx: 0.25, cy: 0.5 });
    expect(cropOf(WIDE, 1, f).x).toBe(0);
    expect(clampFraming(WIDE, 1, { ...CENTERED, zoom: 0.5 }, 3).zoom).toBe(1);
    expect(clampFraming(WIDE, 1, { ...CENTERED, zoom: 9 }, 3).zoom).toBe(3);
  });

  it("stops zooming where the part kept would fall under the spot's floor", () => {
    // A square of a 2000 by 1000 photo is 1000 px at zoom 1: a floor of 400 allows 2.5.
    expect(maxZoom(WIDE, 1, 0, 400)).toBe(2.5);
    const crop = cropOf(WIDE, 1, { ...CENTERED, zoom: maxZoom(WIDE, 1, 0, 400) });
    expect(crop.width * WIDE.width).toBeCloseTo(400);
    // A photo already under the floor can't be zoomed at all.
    expect(maxZoom({ width: 300, height: 300 }, 1, 0, 400)).toBe(1);
  });

  it("keeps all of a photo in a frame of its own shape, however it is turned", () => {
    for (const turns of [0, 1, 2, 3] as const) {
      const crop = cropOf(WIDE, ratioOf(WIDE, null, turns), { ...CENTERED, turns });
      expect(crop).toEqual({ turns, x: 0, y: 0, width: 1, height: 1 });
      // Only an upright photo, whole, is the photo as it was.
      expect(isWhole(crop)).toBe(turns === 0);
    }
    expect(isWhole(cropOf(WIDE, 1, CENTERED))).toBe(false);
    expect(ratioOf(WIDE, { w: 4, h: 3 }, 1)).toBe(4 / 3);
  });

  it("knows the most a shape leaves of a photo, and that a turn changes it", () => {
    expect(longEdge(WIDE, 1, 0)).toBe(1000);
    expect(longEdge(WIDE, 3 / 4, 0)).toBe(1000);
    expect(longEdge(WIDE, 3 / 4, 1)).toBeCloseTo(1333.3, 1);
  });

  it("takes only numbers that describe a part of the photo", () => {
    expect(parseCrop({ turns: 1, x: 0.1, y: 0, width: 0.5, height: 1 })).toEqual({ turns: 1, x: 0.1, y: 0, width: 0.5, height: 1 });
    expect(parseCrop({ turns: 4, x: 0, y: 0, width: 1, height: 1 })).toBeNull();
    expect(parseCrop({ turns: 0, x: 0.6, y: 0, width: 0.5, height: 1 })).toBeNull();
    expect(parseCrop({ turns: 0, x: -0.1, y: 0, width: 0.5, height: 1 })).toBeNull();
    expect(parseCrop({ turns: 0, x: 0, y: 0, width: 0, height: 1 })).toBeNull();
    expect(parseCrop({ turns: 0, x: "0", y: 0, width: 1, height: 1 })).toBeNull();
    expect(parseCrop(null)).toBeNull();
  });
});
