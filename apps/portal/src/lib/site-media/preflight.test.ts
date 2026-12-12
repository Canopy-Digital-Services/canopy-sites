import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { cropMaster, LOW_RESOLUTION, MediaError, modelView, parseCrop, preflight, sizeVerdict, slotFor } from "./preflight";

/** A picture with enough detail that its size on disk follows its quality. */
async function noise(width: number, height: number, channels: 3 | 4 = 3) {
  const raw = Buffer.alloc(width * height * channels);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) % 251;
  return sharp(raw, { raw: { width, height, channels } });
}

const flat = (width: number, height: number, background = "#3a7") => sharp({ create: { width, height, channels: 3, background } });

describe("preflight", () => {
  it("keeps a JPEG as a JPEG and says what it is", async () => {
    const master = await preflight(await flat(1200, 800).jpeg().toBuffer());
    expect(master).toMatchObject({ format: "jpeg", width: 1200, height: 800 });
    expect(master.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await sharp(master.bytes).metadata()).format).toBe("jpeg");
  });

  it("brings the long edge down to 2400 and never enlarges", async () => {
    const big = await preflight(await flat(6000, 3000).jpeg().toBuffer());
    expect([big.width, big.height]).toEqual([2400, 1200]);
    const small = await preflight(await flat(300, 200).png().toBuffer());
    expect([small.width, small.height]).toEqual([300, 200]);
  });

  it("applies the phone's orientation and drops its EXIF", async () => {
    // Orientation 6: the pixels are stored on their side.
    const input = await flat(800, 400).withExif({ IFD0: { Copyright: "someone" }, IFD3: { GPSLatitudeRef: "N" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const master = await preflight(input);
    expect([master.width, master.height]).toEqual([400, 800]);
    const meta = await sharp(master.bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("encodes to 1 MB or less", async () => {
    const input = await (await noise(3000, 2400)).jpeg({ quality: 100 }).toBuffer();
    expect(input.length).toBeGreaterThan(1024 * 1024);
    const master = await preflight(input);
    expect(master.bytes.length).toBeLessThanOrEqual(1024 * 1024);
    // Noise is the slowest picture there is to encode, and it is tried at every quality.
  }, 30_000);

  it("keeps the colors of a CMYK, a grey, and a 16-bit picture", async () => {
    const red = sharp({ create: { width: 500, height: 500, channels: 3, background: { r: 200, g: 30, b: 30 } } });
    const inputs = [
      await red.clone().toColourspace("cmyk").jpeg().toBuffer(),
      await red.clone().toColourspace("rgb16").png().toBuffer(),
      await red.clone().toColourspace("b-w").jpeg().toBuffer(),
    ];
    const seen = [];
    for (const input of inputs) {
      const master = await preflight(input);
      const { dominant } = await sharp(master.bytes).stats();
      seen.push(dominant);
    }
    for (const c of seen.slice(0, 2)) {
      expect(c.r).toBeGreaterThan(150);
      expect(c.g).toBeLessThan(90);
      expect(c.b).toBeLessThan(90);
    }
    expect(Math.abs(seen[2].r - seen[2].g)).toBeLessThan(10);
  });

  it("keeps transparency as WebP, and a PNG with none becomes a JPEG", async () => {
    const clear = await sharp({ create: { width: 600, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect((await preflight(clear)).format).toBe("webp");
    const opaque = await sharp({ create: { width: 600, height: 600, channels: 4, background: { r: 9, g: 9, b: 9, alpha: 1 } } }).png().toBuffer();
    expect((await preflight(opaque)).format).toBe("jpeg");
  });

  it("takes WebP and AVIF", async () => {
    expect((await preflight(await flat(500, 500).webp().toBuffer())).format).toBe("jpeg");
    expect((await preflight(await flat(500, 500).avif().toBuffer())).format).toBe("jpeg");
  });

  it("refuses a GIF, an SVG, a PDF, HEIC, and a file that is no image, each with its reason", async () => {
    const gif = await flat(10, 10).gif().toBuffer();
    await expect(preflight(gif)).rejects.toThrow(/GIF/);
    await expect(preflight(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).rejects.toThrow(/SVG/);
    await expect(preflight(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"))).rejects.toThrow(MediaError);
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(40)]);
    await expect(preflight(heic)).rejects.toThrow(/HEIC/);
    await expect(preflight(Buffer.from("not a picture at all"))).rejects.toThrow(MediaError);
    await expect(preflight(Buffer.alloc(0))).rejects.toThrow(MediaError);
  });

  it("refuses a JPEG that is cut short", async () => {
    const whole = await (await noise(800, 800)).jpeg().toBuffer();
    await expect(preflight(whole.subarray(0, Math.floor(whole.length / 2)))).rejects.toThrow(MediaError);
  });
});

describe("modelView", () => {
  it("is a small JPEG of the master", async () => {
    const master = await preflight(await flat(2400, 1600).jpeg().toBuffer());
    const view = await sharp(await modelView(master.bytes)).metadata();
    expect([view.format, view.width, view.height]).toEqual(["jpeg", 1024, 683]);
  });
});

describe("size per slot", () => {
  it("names the slot by the field's address", () => {
    expect(slotFor("team/ana-ruiz/photo")).toMatchObject({ name: "headshot", floor: 400 });
    expect(slotFor("gallery/front-window/src")).toMatchObject({ floor: 800, recommended: 1200 });
    expect(slotFor("pages/home/hero/image/src")).toMatchObject({ floor: 1200, recommended: 1800 });
    expect(slotFor("pages/home/sections/visit/image/src")).toMatchObject({ floor: 800, recommended: 1200 });
  });

  it("refuses under the floor, whatever the owner says", () => {
    const verdict = sizeVerdict(slotFor("team/ana-ruiz/photo"), 399, 300, true);
    expect(verdict).toMatchObject({ ok: false, low: false });
  });

  it("asks under the recommended size, and goes ahead once the owner says so", () => {
    const slot = slotFor("gallery/front-window/src");
    expect(sizeVerdict(slot, 1000, 700, false)).toEqual({ ok: false, low: true, message: LOW_RESOLUTION });
    expect(sizeVerdict(slot, 1000, 700, true)).toEqual({ ok: true });
    expect(sizeVerdict(slot, 1200, 700, false)).toEqual({ ok: true });
  });

  it("goes by the long edge", () => {
    expect(sizeVerdict(slotFor("team/ana-ruiz/photo"), 300, 640, false)).toEqual({ ok: true });
  });
});

describe("cropping (E64)", () => {
  /** 400 by 200: red on the left half, blue on the right. */
  const halves = async () =>
    sharp({ create: { width: 400, height: 200, channels: 3, background: "#f00" } })
      .composite([{ input: await flat(200, 200, "#00f").png().toBuffer(), left: 200, top: 0 }])
      .jpeg({ quality: 95 })
      .toBuffer();
  const colorOf = async (bytes: Buffer) => {
    const { channels } = await sharp(bytes).stats();
    return channels[0].mean > channels[2].mean ? "red" : "blue";
  };

  it("keeps the part asked for, as fractions of the photo", async () => {
    const out = await cropMaster(await halves(), { turns: 0, x: 0.5, y: 0, width: 0.5, height: 1 });
    expect([out.width, out.height]).toEqual([200, 200]);
    expect(out.format).toBe("jpeg");
    expect(await colorOf(out.bytes)).toBe("blue");
  });

  it("turns first, clockwise, and measures the part on the turned photo", async () => {
    // A quarter turn clockwise puts the left half on top.
    const top = await cropMaster(await halves(), { turns: 1, x: 0, y: 0, width: 1, height: 0.5 });
    expect([top.width, top.height]).toEqual([200, 200]);
    expect(await colorOf(top.bytes)).toBe("red");
    const half = await cropMaster(await halves(), { turns: 2, x: 0, y: 0, width: 0.5, height: 1 });
    expect(await colorOf(half.bytes)).toBe("blue");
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
