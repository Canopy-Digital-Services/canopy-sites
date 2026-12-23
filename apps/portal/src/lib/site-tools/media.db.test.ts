import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createMember, createSite, resetDatabase } from "../../../test/db";

// The builder is another service; stand in for it. Prisma is real.
type Media = Array<{ path: string; sha256: string }>;
const builder = vi.hoisted(() => ({
  commit: "a".repeat(40),
  content: {} as Record<string, unknown>,
  /** The photos the builder holds, by sha256. */
  held: new Map<string, Buffer>(),
  /** The images in the site's repo, by path under src/assets. */
  assets: new Map<string, Buffer>(),
  previews: [] as Array<{ buildId: string; ops: unknown[]; media: Array<{ path: string; sha256: string }> }>,
  publishes: [] as Array<{ buildId: string; media: Array<{ path: string; sha256: string }> }>,
}));
vi.mock("@/lib/builder-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client");
  // As the builder answers (apps/builder/src/server.ts): 409 with the photos it has yet to be sent.
  const needs = (media: Media) => {
    const missing = media.map((m) => m.sha256).filter((s) => !builder.held.has(s));
    if (missing.length) throw new actual.BuilderError("The builder doesn't have this change's photos yet", undefined, 409, missing);
  };
  return {
    ...actual,
    fetchContent: vi.fn(async () => ({ commit: builder.commit, content: structuredClone(builder.content), guide: null, contractVersion: "0.8.0" })),
    fetchAsset: vi.fn(async (_site: unknown, path: string) => builder.assets.get(path) ?? null),
    requestPreview: vi.fn(async (_site, buildId: string, ops: unknown[], _base: string, media: Media = []) => {
      needs(media);
      builder.previews.push({ buildId, ops, media });
      return { id: buildId, status: "queued" };
    }),
    sendMedia: vi.fn(async (_slug: string, sha256: string, bytes: Buffer) => {
      builder.held.set(sha256, bytes);
      return { ok: true as const };
    }),
    fetchBuild: vi.fn(async (_slug, id: string) => ({ id, status: "succeeded", log: "" })),
    requestPublish: vi.fn(async (_site, args: { buildId: string; media?: Media }) => {
      needs(args.media ?? []);
      builder.publishes.push({ buildId: args.buildId, media: args.media ?? [] });
      return { commit: "b".repeat(40), log: "" };
    }),
  };
});

const tools = await import("./index");
const media = await import("./media");
const { ToolError } = tools;

const CONTENT = {
  site: {
    name: "Corner Bikes",
    description: "A bike shop.",
    contact: { phone: "555-0100" },
    hours: { kind: "weekly", days: [{ day: "tuesday", opens: "12:00", closes: "17:00" }] },
    socials: [],
  },
  team: [
    { id: "ana-ruiz", name: "Ana Ruiz", role: "Owner", bio: "Ana opened the shop in 2019.", photo: "team/ana-ruiz.jpg" },
    { id: "sam-lee", name: "Sam Lee", role: "Mechanic" },
  ],
  gallery: [{ id: "front-window", src: "images/gallery/front-window.jpg", alt: "The shop's front window" }],
  pages: [
    {
      id: "home",
      path: "/",
      title: "Corner Bikes",
      description: "A bike shop.",
      hero: { headline: "Bikes, fixed right", image: { src: "images/home-hero.jpg", alt: "The shop from the street" } },
      sections: [{ id: "visit", heading: "Visit us" }],
    },
  ],
};

const jpeg = (width: number, height: number, background = "#3a7") => sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();

async function siteAccount() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const site = await createSite(account.id);
  await prisma.site.update({ where: { id: site.id }, data: { repoUrl: "https://github.com/example/site" } });
  return { account, user, site, ctx: { accountId: account.id, userId: user.id, source: "QUICK_EDIT" as const } };
}

const replacePhoto = (id: string, index = 0) => [{ collection: "team", op: "replace", path: `/${index}/photo`, value: `upload:${id}` }];
const ownerPublishes = { name: "Owner", email: "owner@test.invalid" };

beforeEach(async () => {
  await resetDatabase();
  resetRateLimits();
  builder.content = structuredClone(CONTENT);
  builder.held = new Map();
  builder.assets = new Map();
  builder.previews = [];
  builder.publishes = [];
});

describe("uploadMedia", () => {
  it("keeps the photo as preflight left it, for the account's site", async () => {
    const { ctx, site, user } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(3000, 2000), name: "IMG_0042.JPG" });
    expect(photo).toMatchObject({ name: "IMG_0042.JPG", width: 2400, height: 1600 });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row).toMatchObject({ siteId: site.id, uploadedByUserId: user.id, format: "jpeg", path: null });
    expect((await sharp(Buffer.from(row.bytes)).metadata()).width).toBe(2400);
  });

  it("keeps the same photo once", async () => {
    const { ctx } = await siteAccount();
    const bytes = await jpeg(800, 800);
    const first = await tools.uploadMedia(ctx, { bytes, name: "a.jpg" });
    const second = await tools.uploadMedia(ctx, { bytes, name: "b.jpg" });
    expect(second.id).toBe(first.id);
    expect(await prisma.siteMedia.count()).toBe(1);
  });

  it("refuses a file that is no photo, with the reason, and keeps nothing", async () => {
    const { ctx } = await siteAccount();
    const err = await tools.uploadMedia(ctx, { bytes: await sharp({ create: { width: 9, height: 9, channels: 3, background: "#000" } }).gif().toBuffer(), name: "a.gif" }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.message).toMatch(/GIF/);
    expect(await prisma.siteMedia.count()).toBe(0);
  });

  it("is refused while someone else is editing the site, and takes the site for its sender otherwise", async () => {
    const { ctx, account, site } = await siteAccount();
    const other = await createMember(account.id);
    await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800), name: "a.jpg" });
    expect(await tools.otherEditor(site.id, other.id)).not.toBeNull();
    const err = await tools.uploadMedia({ ...ctx, userId: other.id }, { bytes: await jpeg(700, 700), name: "b.jpg" }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.heldBy).toBeTruthy();
    expect(await prisma.siteMedia.count()).toBe(1);
  });

  it("is rate limited per account", async () => {
    const { ctx } = await siteAccount();
    const bytes = await jpeg(600, 600);
    // A file that is no photo counts like one, and is refused without the work of making a master.
    for (let i = 0; i < tools.UPLOADS_PER_HOUR; i++) await tools.uploadMedia(ctx, { bytes: Buffer.from("no photo"), name: "a.jpg" }).catch(() => {});
    await expect(tools.uploadMedia(ctx, { bytes, name: "a.jpg" })).rejects.toThrow(/a lot of photos/);
  });

  it("drops a photo nobody used within a day, and keeps one the draft names", async () => {
    const { ctx, site } = await siteAccount();
    const used = await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800, "#111"), name: "used.jpg" });
    const unused = await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800, "#222"), name: "unused.jpg" });
    await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(used.id) });
    await prisma.siteMedia.updateMany({ where: { siteId: site.id }, data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } });
    await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800, "#333"), name: "new.jpg" });
    const left = (await prisma.siteMedia.findMany({ select: { id: true } })).map((m) => m.id);
    expect(left).toContain(used.id);
    expect(left).not.toContain(unused.id);
  });
});

describe("cropMedia (E64)", () => {
  const WIDE = { turns: 0, x: 0.25, y: 0, width: 0.5, height: 1 };

  it("cuts a new staged photo from the site's own, and leaves the whole one for the tool to open again", async () => {
    const { ctx, site } = await siteAccount();
    const whole = await tools.uploadMedia(ctx, { bytes: await jpeg(2000, 1000), name: "shop.jpg" });
    const cut = await tools.cropMedia(ctx, { id: whole.id, crop: WIDE });
    expect(cut).toMatchObject({ name: "shop.jpg", width: 1000, height: 1000 });
    expect(cut.id).not.toBe(whole.id);
    const rows = await prisma.siteMedia.findMany({ where: { siteId: site.id }, select: { id: true } });
    expect(rows.map((r) => r.id).sort()).toEqual([whole.id, cut.id].sort());
  });

  it("is named in a change like any photo, and the size check runs on what was kept", async () => {
    const { ctx } = await siteAccount();
    const whole = await tools.uploadMedia(ctx, { bytes: await jpeg(1000, 1000), name: "ana.jpg" });
    // 300 px on its long edge: under the headshot's floor of 400.
    const small = await tools.cropMedia(ctx, { id: whole.id, crop: { turns: 0, x: 0, y: 0, width: 0.3, height: 0.3 } });
    const err = await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(small.id) }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.message).toMatch(/too small/);
    const fits = await tools.cropMedia(ctx, { id: whole.id, crop: { turns: 1, x: 0, y: 0, width: 0.5, height: 0.5 } });
    await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(fits.id) });
  });

  it("refuses another site's photo, and numbers that aren't a part of the photo", async () => {
    const mine = await siteAccount();
    const theirs = await siteAccount();
    const photo = await tools.uploadMedia(theirs.ctx, { bytes: await jpeg(800, 800), name: "a.jpg" });
    const err = await tools.cropMedia(mine.ctx, { id: photo.id, crop: WIDE }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.message).toMatch(/isn't here/);
    const own = await tools.uploadMedia(mine.ctx, { bytes: await jpeg(800, 800, "#123"), name: "b.jpg" });
    await expect(tools.cropMedia(mine.ctx, { id: own.id, crop: { ...WIDE, x: 0.9 } })).rejects.toThrow(/isn't a part/);
    await expect(tools.cropMedia(mine.ctx, { id: own.id, crop: { ...WIDE, turns: 5 } })).rejects.toThrow(/isn't a part/);
    expect(await prisma.siteMedia.count({ where: { siteId: mine.site.id } })).toBe(1);
  });

  it("is refused while someone else is editing the site", async () => {
    const { ctx, account } = await siteAccount();
    const other = await createMember(account.id);
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800), name: "a.jpg" });
    const err = await tools.cropMedia({ ...ctx, userId: other.id }, { id: photo.id, crop: WIDE }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.heldBy).toBeTruthy();
    expect(await prisma.siteMedia.count()).toBe(1);
  });

  it("is rate limited per account", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800), name: "a.jpg" });
    // Numbers that are no part of a photo count, and are refused without the work of a cut.
    for (let i = 0; i < tools.CROPS_PER_HOUR; i++) await tools.cropMedia(ctx, { id: photo.id, crop: null }).catch(() => {});
    await expect(tools.cropMedia(ctx, { id: photo.id, crop: WIDE })).rejects.toThrow(/a lot of framing/);
  });
});

describe("adjustPhoto (E50)", () => {
  const HALF = { turns: 0, x: 0.5, y: 0, width: 0.5, height: 1 };
  const SRC = "gallery/front-window/src";
  const PATH = "images/gallery/front-window.jpg";
  /** Two halves, so a cut shows which part it kept. */
  const halves = async (width = 2000, height = 1000) =>
    sharp({ create: { width, height, channels: 3, background: "#f00" } })
      .composite([{ input: await jpeg(width / 2, height, "#00f"), left: width / 2, top: 0 }])
      .jpeg()
      .toBuffer();
  const pathNow = async () => (JSON.parse(JSON.stringify((await prisma.changeSet.findFirstOrThrow()).ops)) as Array<{ value: string }>).at(-1)?.value;
  const kept = async (path: string | undefined) => {
    const row = await prisma.siteMedia.findFirstOrThrow({ where: { path } });
    const { data, info } = await sharp(Buffer.from(row.bytes)).raw().toBuffer({ resolveWithObject: true });
    // Its first corner's color, a little way in from the seam a cut leaves.
    const at = (40 * info.width + 40) * info.channels;
    return { width: info.width, height: info.height, color: data[at] > 200 ? "red" : data[at + 2] > 200 ? "blue" : "other" };
  };

  it("cuts a published photo and puts it in the draft in the photo's place, keeping its folder, name, and alt text", async () => {
    const { ctx, site } = await siteAccount();
    builder.assets.set(PATH, await halves());
    const { content } = await tools.adjustPhoto(ctx, site.id, { address: SRC, crop: HALF, allowLowResolution: true });

    const path = await pathNow();
    expect(path).toMatch(/^images\/gallery\/front-window-[0-9a-f]{8}\.jpg$/);
    expect(content.gallery).toEqual([{ id: "front-window", src: path, alt: "The shop's front window" }]);
    expect(await kept(path)).toEqual({ width: 1000, height: 1000, color: "blue" });
    // Only the cut is kept, and the builder has it for the preview.
    expect(await prisma.siteMedia.count()).toBe(1);
    expect(builder.previews.at(-1)?.media).toEqual([expect.objectContaining({ path })]);
  });

  it("turns a photo, and works from it as it is now the next time", async () => {
    const { ctx, site } = await siteAccount();
    builder.assets.set(PATH, await halves());
    await tools.adjustPhoto(ctx, site.id, { address: SRC, crop: { turns: 1, x: 0, y: 0, width: 1, height: 1 } });
    expect(await kept(await pathNow())).toEqual({ width: 1000, height: 2000, color: "red" });

    // Turned clockwise, the right half is at the bottom. The repo's photo isn't read again.
    builder.assets.clear();
    await tools.adjustPhoto(ctx, site.id, { address: SRC, crop: { turns: 0, x: 0, y: 0.5, width: 1, height: 0.5 }, allowLowResolution: true });
    expect(await kept(await pathNow())).toEqual({ width: 1000, height: 1000, color: "blue" });
    expect(builder.previews.at(-1)?.media).toHaveLength(1);
  });

  it("refuses a cut under the photo's floor, and one under its recommended size until the owner says so", async () => {
    const { ctx, site } = await siteAccount();
    builder.assets.set(PATH, await halves());
    const small = { ...HALF, width: 0.3, height: 0.6 };
    await expect(tools.adjustPhoto(ctx, site.id, { address: SRC, crop: small, allowLowResolution: true })).rejects.toThrow(/too small/);
    const low = await tools.adjustPhoto(ctx, site.id, { address: SRC, crop: HALF }).catch((e) => e);
    expect(low).toMatchObject({ lowResolution: true });
    expect(await prisma.changeSet.count()).toBe(0);
  });

  it("refuses another account's site, and an address that has no photo", async () => {
    const mine = await siteAccount();
    const theirs = await siteAccount();
    builder.assets.set(PATH, await halves());
    await expect(tools.adjustPhoto(mine.ctx, theirs.site.id, { address: SRC, crop: HALF })).rejects.toBeInstanceOf(ToolError);
    for (const address of ["gallery/gone/src", "gallery/front-window/alt", "team/sam-lee/photo", "gallery", "../secrets"]) {
      await expect(tools.adjustPhoto(mine.ctx, mine.site.id, { address, crop: HALF }), address).rejects.toBeInstanceOf(ToolError);
    }
    // Words that happen to be a photo's path are still words.
    builder.content = { ...structuredClone(CONTENT), gallery: [{ ...CONTENT.gallery[0], alt: PATH }] };
    await expect(tools.adjustPhoto(mine.ctx, mine.site.id, { address: "gallery/front-window/alt", crop: HALF, allowLowResolution: true })).rejects.toThrow(/no photo there/);
    await expect(tools.adjustPhoto(mine.ctx, mine.site.id, { address: SRC, crop: { ...HALF, x: 0.9 } })).rejects.toThrow(/isn't a part/);
    expect(await prisma.siteMedia.count()).toBe(0);
    expect(await prisma.changeSet.count()).toBe(0);
  });

  it("is refused while someone else is editing the site, before anything is cut", async () => {
    const { ctx, account, site } = await siteAccount();
    const other = await createMember(account.id);
    builder.assets.set(PATH, await halves());
    await tools.uploadMedia(ctx, { bytes: await jpeg(800, 800), name: "a.jpg" });
    const err = await tools.adjustPhoto({ ...ctx, userId: other.id }, site.id, { address: SRC, crop: HALF, allowLowResolution: true }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.heldBy).toBeTruthy();
    expect(await prisma.siteMedia.count()).toBe(1);
  });

  it("shares the photo tool's rate limit", async () => {
    const { ctx, site } = await siteAccount();
    // Numbers that are no part of a photo count, and are refused without the work of a cut.
    for (let i = 0; i < tools.CROPS_PER_HOUR; i++) await tools.adjustPhoto(ctx, site.id, { address: SRC, crop: null }).catch(() => {});
    builder.assets.set(PATH, await halves());
    await expect(tools.adjustPhoto(ctx, site.id, { address: SRC, crop: HALF, allowLowResolution: true })).rejects.toThrow(/a lot of framing/);
  });
});

describe("a photo in a proposed change", () => {
  it("takes the place of the photo that was there, keeping its folder and name, and reaches the builder with the preview", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900), name: "IMG_0042.JPG" });
    const { changeSetId, buildId, changes } = await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(photo.id) });

    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row.path).toBe(`team/ana-ruiz-${row.sha256.slice(0, 8)}.jpg`);
    const cs = await prisma.changeSet.findUniqueOrThrow({ where: { id: changeSetId } });
    expect(cs.ops).toEqual([{ op: "replace", address: "team/ana-ruiz/photo", value: row.path, summary: "Ana's photo" }]);
    expect(changes).toHaveLength(1);

    // The builder didn't hold the photo: it was sent, and the preview asked for again.
    expect(builder.held.get(row.sha256)).toEqual(Buffer.from(row.bytes));
    expect(builder.previews).toEqual([{ buildId, ops: [{ op: "replace", address: "team/ana-ruiz/photo", value: row.path }], media: [{ path: row.path, sha256: row.sha256 }] }]);
  });

  it("names a first photo for the person it is of, beside the collection's other photos", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900), name: "sam.png" });
    await tools.proposeChange(ctx, { summary: "Sam's photo", ops: [{ collection: "team", op: "add", path: "/1/photo", value: `upload:${photo.id}` }] });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row.path).toBe(`team/sam-lee-${row.sha256.slice(0, 8)}.jpg`);
  });

  it("goes into a new gallery entry", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(1600, 1200), name: "repair stand.jpg" });
    const value = { id: "repair-stand", src: `upload:${photo.id}`, alt: "A bike on the repair stand" };
    await tools.proposeChange(ctx, { summary: "A gallery photo", ops: [{ collection: "gallery", op: "add", path: "/-", value }] });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row.path).toBe(`images/gallery/repair-stand-${row.sha256.slice(0, 8)}.jpg`);
    expect(builder.previews.at(-1)?.media).toEqual([{ path: row.path, sha256: row.sha256 }]);
  });

  it("is refused anywhere but a photo field", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900), name: "a.jpg" });
    const err = await tools.proposeChange(ctx, { summary: "Bio", ops: [{ collection: "team", op: "replace", path: "/0/bio", value: `upload:${photo.id}` }] }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.message).toMatch(/only go where the site has a photo/);
    expect(await prisma.changeSet.count()).toBe(0);
  });

  it("is refused under its slot's floor", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(320, 320), name: "tiny.jpg" });
    const err = await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(photo.id), allowLowResolution: true }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.message).toMatch(/too small for a headshot/);
    expect(err.lowResolution).toBe(false);
    expect(await prisma.changeSet.count()).toBe(0);
  });

  it("under the recommended size is the owner's to allow", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(1000, 800), name: "small.jpg" });
    const ops = [{ collection: "gallery", op: "replace", path: "/0/src", value: `upload:${photo.id}` }];
    const err = await tools.proposeChange(ctx, { summary: "Front window", ops }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.lowResolution).toBe(true);
    expect(err.message).toMatch(/low resolution/);
    expect(await prisma.changeSet.count()).toBe(0);
    await tools.proposeChange(ctx, { summary: "Front window", ops, allowLowResolution: true });
    expect(await prisma.changeSet.count()).toBe(1);
  });

  it("can't name another site's photo, or one that is gone", async () => {
    const a = await siteAccount();
    const b = await siteAccount();
    const theirs = await tools.uploadMedia(b.ctx, { bytes: await jpeg(900, 900), name: "b.jpg" });
    for (const id of [theirs.id, "cmnotarealphoto0000000000"]) {
      const err = await tools.proposeChange(a.ctx, { summary: "Ana's photo", ops: replacePhoto(id) }).catch((e) => e);
      expect(err).toBeInstanceOf(ToolError);
      expect(err.message).toMatch(/isn't here any more/);
    }
    expect(await prisma.changeSet.count()).toBe(0);
    expect((await prisma.siteMedia.findUniqueOrThrow({ where: { id: theirs.id } })).path).toBeNull();
  });

  it("goes to the builder with the publish, and is forgotten once it is live", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900), name: "a.jpg" });
    const { changeSetId, buildId } = await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(photo.id) });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    await tools.refreshChange(ctx.accountId, changeSetId);
    // The builder's volume lost the photo since the preview: the publish sends it again.
    builder.held.clear();
    await tools.publishChange(ctx, changeSetId, buildId, ownerPublishes);
    expect(builder.publishes).toEqual([{ buildId, media: [{ path: row.path, sha256: row.sha256 }] }]);
    expect(builder.held.has(row.sha256)).toBe(true);
    expect(await prisma.siteMedia.count()).toBe(0);
  });

  it("a photo replaced again before publishing is no longer sent", async () => {
    const { ctx } = await siteAccount();
    const first = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900, "#111"), name: "a.jpg" });
    const second = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900, "#222"), name: "b.jpg" });
    await tools.proposeChange(ctx, { summary: "Ana's photo", ops: replacePhoto(first.id) });
    await tools.proposeChange(ctx, { summary: "Ana's photo, the other one", ops: replacePhoto(second.id) });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: second.id } });
    expect(builder.previews.at(-1)?.media).toEqual([{ path: row.path, sha256: row.sha256 }]);
  });
});

describe("a photo swapped on the Editor's canvas", () => {
  it("goes into the draft as a path, like one Quick Edit placed", async () => {
    const { ctx, site } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(900, 900), name: "IMG_0042.JPG" });
    const saved = await tools.saveDraft({ ...ctx, source: "EDITOR" }, site.id, { ops: [{ op: "replace", address: "team/ana-ruiz/photo", value: `upload:${photo.id}` }] });

    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row.path).toBe(`team/ana-ruiz-${row.sha256.slice(0, 8)}.jpg`);
    const cs = await prisma.changeSet.findUniqueOrThrow({ where: { id: saved.changeSetId as string } });
    expect(cs.ops).toEqual([{ op: "replace", address: "team/ana-ruiz/photo", value: row.path }]);
    expect(builder.previews.at(-1)?.media).toEqual([{ path: row.path, sha256: row.sha256 }]);
  });

  it("replaces the picture at the top of a page, which wants a wider one than a headshot", async () => {
    const { ctx, site } = await siteAccount();
    const address = "pages/home/hero/image/src";
    const small = await tools.uploadMedia(ctx, { bytes: await jpeg(1000, 700), name: "small.jpg" });
    const refused = await tools.saveDraft(ctx, site.id, { ops: [{ op: "replace", address, value: `upload:${small.id}` }] }).catch((e) => e);
    expect(refused).toBeInstanceOf(ToolError);
    expect(refused.message).toContain("1200");

    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(2000, 1200), name: "IMG_0101.JPG" });
    const saved = await tools.saveDraft(ctx, site.id, { ops: [{ op: "replace", address, value: `upload:${photo.id}` }] });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row.path).toBe(`images/home-hero-${row.sha256.slice(0, 8)}.jpg`);
    expect(saved.changeSetId).toBeTruthy();
  });

  it("refuses an image for a place on a page that has none", async () => {
    const { ctx } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(1600, 1200), name: "IMG_0102.JPG" });
    const changes = [{ collection: "pages", op: "add", path: "/0/sections/0/image", value: { src: `upload:${photo.id}`, alt: "The repair stand" } }];
    const err = await tools.proposeChange(ctx, { summary: "A photo by Visit us", ops: changes }).catch((e) => e);
    expect(err.message).toContain("Only Canopy adds an image where the page has none");
    expect(err).toBeInstanceOf(ToolError);
    expect(err.outOfLane).toBe(true);
    expect(await prisma.changeSet.count()).toBe(0);
  });

  it("under the recommended size waits for the owner's yes", async () => {
    const { ctx, site } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(1000, 800), name: "small.jpg" });
    const ops = [{ op: "replace", address: "gallery/front-window/src", value: `upload:${photo.id}` }];
    const err = await tools.saveDraft(ctx, site.id, { ops }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.lowResolution).toBe(true);
    expect(await prisma.changeSet.count()).toBe(0);
    const saved = await tools.saveDraft(ctx, site.id, { ops, allowLowResolution: true });
    expect(saved.changeSetId).toBeTruthy();
  });

  it("leaves the same words typed into a text field as text", async () => {
    const { ctx, site } = await siteAccount();
    const saved = await tools.saveDraft(ctx, site.id, { ops: [{ op: "replace", address: "team/ana-ruiz/role", value: "upload:abcdefghij1234" }] });
    const cs = await prisma.changeSet.findUniqueOrThrow({ where: { id: saved.changeSetId as string } });
    expect(cs.ops).toEqual([{ op: "replace", address: "team/ana-ruiz/role", value: "upload:abcdefghij1234" }]);
  });

  it("inside an added entry gets its path too, and only where the entry has a photo field", async () => {
    const { ctx, site } = await siteAccount();
    const photo = await tools.uploadMedia(ctx, { bytes: await jpeg(1600, 1200), name: "a.jpg" });
    const add = (value: object) => tools.saveDraft(ctx, site.id, { ops: [{ op: "add", address: "gallery", value, before: "front-window" }] });
    const placed = await add({ id: "stand", src: `upload:${photo.id}`, alt: "The repair stand" });
    const row = await prisma.siteMedia.findUniqueOrThrow({ where: { id: photo.id } });
    expect((placed.content.gallery as unknown[])[0]).toEqual({ id: "stand", src: `images/gallery/stand-${row.sha256.slice(0, 8)}.jpg`, alt: "The repair stand" });

    const typed = await add({ id: "words", src: "images/gallery/words.jpg", alt: "upload:abcdefghij1234" });
    expect((typed.content.gallery as Array<{ alt: string }>)[1].alt).toBe("upload:abcdefghij1234");
  });

  it("is not sent once the draft has taken it out again, nor when the site has it already", async () => {
    const { ctx, site } = await siteAccount();
    const bytes = await jpeg(1600, 1200);
    const photo = await tools.uploadMedia(ctx, { bytes, name: "a.jpg" });
    const entry = { id: "stand", src: `upload:${photo.id}`, alt: "The repair stand" };
    const save = (op: object) => tools.saveDraft(ctx, site.id, { ops: [op] });
    const { content } = await save({ op: "add", address: "gallery", value: entry });
    expect(builder.previews.at(-1)?.media).toHaveLength(1);
    await save({ op: "move", address: "gallery/stand", before: "front-window" });
    expect(builder.previews.at(-1)?.media).toHaveLength(1);
    await save({ op: "replace", address: "team/ana-ruiz/role", value: "Founder" });
    await save({ op: "remove", address: "gallery/stand" });
    expect(builder.previews.at(-1)?.media).toEqual([]);

    // Published, then taken out and put back in one draft.
    await prisma.changeSet.updateMany({ data: { status: "DISCARDED" } });
    builder.content = { ...structuredClone(CONTENT), gallery: content.gallery };
    await save({ op: "remove", address: "gallery/stand" });
    const again = await tools.uploadMedia(ctx, { bytes, name: "a.jpg" });
    await save({ op: "add", address: "gallery", value: { ...entry, src: `upload:${again.id}` }, before: "front-window" });
    expect(builder.previews.at(-1)?.media).toEqual([]);
  });

  it("refuses another site's photo", async () => {
    const { ctx, site } = await siteAccount();
    const other = await siteAccount();
    const theirs = await tools.uploadMedia(other.ctx, { bytes: await jpeg(900, 900), name: "theirs.jpg" });
    const err = await tools.saveDraft(ctx, site.id, { ops: [{ op: "replace", address: "team/ana-ruiz/photo", value: `upload:${theirs.id}` }] }).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(await prisma.changeSet.count()).toBe(0);
  });
});

describe("photoPath", () => {
  const photo = { sha256: "0123456789abcdef".repeat(4), format: "jpeg", name: "IMG 0042 (1).JPG" };

  it("keeps the name of a photo already renamed by an upload", () => {
    const before = { team: [{ id: "ana-ruiz", name: "Ana Ruiz", role: "Owner", photo: "team/ana-ruiz-89abcdef.jpg" }] };
    expect(media.photoPath(photo, "team/ana-ruiz/photo", before)).toBe("team/ana-ruiz-01234567.jpg");
  });

  it("is a contract asset path whatever the file was called", () => {
    const before = { gallery: [] };
    expect(media.photoPath(photo, "gallery/Été 2026!/src", before)).toBe("gallery/t-2026-01234567.jpg");
    expect(media.photoPath({ ...photo, format: "webp" }, "gallery/x/src", before)).toBe("gallery/x-01234567.webp");
  });

  it("names a new image on a page for its place", () => {
    const before = { pages: [{ id: "home", sections: [{ id: "visit", cards: [{ id: "repairs" }] }] }] };
    expect(media.photoPath(photo, "pages/home/sections/visit/cards/repairs/image/src", before)).toBe("pages/home-visit-repairs-01234567.jpg");
  });
});
