import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createMember, createSite, resetDatabase } from "../../test/db";
import { resetRequest, signInAs } from "../../test/next-request";

vi.mock("next/headers", () => import("../../test/next-request"));

// The builder and the model are other services; stand in for them. Prisma is real.
const builder = vi.hoisted(() => ({ content: {} as Record<string, unknown>, guide: null as string | null }));
vi.mock("@/lib/builder-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client")),
  builderConfigured: () => true,
  fetchContent: vi.fn(async () => ({ commit: "a".repeat(40), content: structuredClone(builder.content), guide: builder.guide, contractVersion: null })),
  requestPreview: vi.fn(async (_site, buildId: string) => ({ id: buildId, status: "queued" })),
}));
const writeAltText = vi.hoisted(() => vi.fn<(accountId: string, address: string, view: Buffer) => Promise<string | null>>());
vi.mock("@/lib/quick-edit/alt-text", () => ({ writeAltText }));

const { uploadMedia } = await import("@/lib/site-tools");
const { addPhotos, adjustPhoto, describePhoto, framePhoto, movePhoto, removePhoto, replacePhoto } = await import("./site-editor");

/** A quarter turn, and all of the photo. */
const TURNED = { turns: 1, x: 0, y: 0, width: 1, height: 1 };
const GALLERY = ["shop", "stand", "van"].map((id) => ({ id, src: `images/gallery/${id}.jpg`, alt: `The ${id}` }));
let shade = 0;
/** A photo unlike any before it. */
const jpeg = (width: number, height = width) =>
  sharp({ create: { width, height, channels: 3, background: { r: (shade += 9) % 256, g: 80, b: 120 } } }).jpeg().toBuffer();

async function owner() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const site = await createSite(account.id);
  await prisma.site.update({ where: { id: site.id }, data: { repoUrl: "https://github.com/example/site" } });
  await signInAs(user.id);
  const upload = async (width = 1600) =>
    (await uploadMedia({ accountId: account.id, userId: user.id, source: "EDITOR" }, { bytes: await jpeg(width), name: "IMG_1.JPG" })).id;
  return { account, user, site, siteId: site.id, list: "gallery", upload };
}

const row = (id: string) => prisma.siteMedia.findUniqueOrThrow({ where: { id } });
const ids = (r: object) => ("photos" in r ? (r.photos as Array<{ id: string }>).map((p) => p.id) : r);
const drafts = () => prisma.changeSet.count();

beforeEach(async () => {
  resetRequest();
  resetRateLimits();
  await resetDatabase();
  builder.content = { gallery: structuredClone(GALLERY) };
  builder.guide = null;
  writeAltText.mockReset();
  writeAltText.mockResolvedValue("A red bike on a repair stand");
});

describe("addPhotos", () => {
  it("puts them at the front in the order picked, in one save, with files beside the gallery's others", async () => {
    const { upload, siteId, list } = await owner();
    const photoIds = [await upload(), await upload(), await upload()];
    const result = await addPhotos({ siteId, list, photoIds });
    const hashes = await Promise.all(photoIds.map(async (id) => (await row(id)).sha256.slice(0, 8)));

    expect(ids(result)).toEqual([...hashes.map((h) => `photo-${h}`), "shop", "stand", "van"]);
    if ("error" in result) throw new Error(result.error);
    expect(result.photos[0]).toEqual({ id: `photo-${hashes[0]}`, src: `images/gallery/photo-${hashes[0]}-${hashes[0]}.jpg`, alt: "A red bike on a repair stand" });
    expect(result.added.map((a) => a.photoId)).toEqual(photoIds);
    const draft = await prisma.changeSet.findFirstOrThrow();
    expect(draft).toMatchObject({ version: 1, source: "EDITOR" });
    expect(draft.ops).toHaveLength(3);
    expect(JSON.stringify(draft.ops)).not.toContain("upload:");
  });

  it("adds a photo as it was framed, and one framed twice as it was framed last, each cut from the whole of it", async () => {
    const { upload, siteId, list } = await owner();
    const whole = await upload(2000);
    const frame = async (width: number) => {
      const cut = await framePhoto({ id: whole, crop: { turns: 0, x: 0, y: 0, width, height: 1 } });
      if ("error" in cut) throw new Error(cut.error);
      return cut.photo;
    };
    expect(await frame(0.7)).toMatchObject({ width: 1400, height: 2000 });
    const last = await frame(0.9);
    expect(last).toMatchObject({ width: 1800, height: 2000 });
    const result = await addPhotos({ siteId, list, photoIds: [last.id] });
    if ("error" in result) throw new Error(result.error);
    expect(result.photos[0].src).toContain((await row(last.id)).sha256.slice(0, 8));
    expect(result.photos).toHaveLength(4);
  });

  it("fills an empty gallery", async () => {
    builder.content = { gallery: [] };
    const { upload, siteId, list } = await owner();
    expect(ids(await addPhotos({ siteId, list, photoIds: [await upload(), await upload()] }))).toHaveLength(2);
  });

  it("leaves out a photo no alt text was written for, and one the list has, and adds the rest", async () => {
    const { upload, siteId, list } = await owner();
    const [first, second, third] = [await upload(), await upload(), await upload()];
    await addPhotos({ siteId, list, photoIds: [first] });
    writeAltText.mockResolvedValueOnce(null);
    const result = await addPhotos({ siteId, list, photoIds: [first, second, third] });
    if ("error" in result) throw new Error(result.error);
    expect(result.added.map((a) => a.photoId)).toEqual([third]);
    expect(result.leftOut).toEqual([
      expect.objectContaining({ photoId: first, retry: false }),
      expect.objectContaining({ photoId: second, retry: true }),
    ]);
    expect(result.photos).toHaveLength(5);
  });

  it("saves nothing when no photo can go in", async () => {
    const { upload, siteId, list } = await owner();
    writeAltText.mockResolvedValue(null);
    const result = await addPhotos({ siteId, list, photoIds: [await upload()] });
    expect(ids(result)).toEqual(["shop", "stand", "van"]);
    expect(await drafts()).toBe(0);
  });

  it("gives a photo its own id when an entry that was replaced still has the one it would get", async () => {
    const { upload, siteId, list } = await owner();
    const [first, second] = [await upload(), await upload()];
    const added = await addPhotos({ siteId, list, photoIds: [first] });
    if ("error" in added) throw new Error(added.error);
    const { id } = added.added[0];
    await replacePhoto({ siteId, list, id, photoId: second });
    expect(ids(await addPhotos({ siteId, list, photoIds: [first] }))).toEqual([`${id}-2`, id, "shop", "stand", "van"]);
  });

  it("refuses a photo under the gallery's floor, and one under its recommended size until the owner says yes", async () => {
    const { upload, siteId, list } = await owner();
    const small = await addPhotos({ siteId, list, photoIds: [await upload(600)], allowLowResolution: true });
    expect(small).toMatchObject({ error: expect.stringContaining("at least 800") });
    const low = await upload(1000);
    expect(await addPhotos({ siteId, list, photoIds: [low] })).toMatchObject({ lowResolution: true });
    expect(await drafts()).toBe(0);
    expect(await addPhotos({ siteId, list, photoIds: [low], allowLowResolution: true })).toMatchObject({ success: true });
  });

  it("refuses past the guide's count", async () => {
    builder.guide = "---\ncounts:\n  gallery: 4\n---\n";
    const { upload, siteId, list } = await owner();
    const [first, second] = [await upload(), await upload()];
    expect(await addPhotos({ siteId, list, photoIds: [first, second] })).toHaveProperty("error");
    expect(await drafts()).toBe(0);
    expect(await addPhotos({ siteId, list, photoIds: [first] })).toMatchObject({ success: true });
  });

  it("spends nothing on another person's draft, and refuses it", async () => {
    const { account, upload, siteId, list } = await owner();
    const photoId = await upload();
    await removePhoto({ siteId, list, id: "van" });
    await prisma.siteHold.deleteMany();
    await signInAs((await createMember(account.id)).id);
    expect(await addPhotos({ siteId, list, photoIds: [photoId] })).toHaveProperty("draftBy");
    expect(writeAltText).not.toHaveBeenCalled();
  });
});

describe("a photo already in the list", () => {
  it("is moved before another, and to the end", async () => {
    const { siteId, list } = await owner();
    expect(ids(await movePhoto({ siteId, list, id: "van", before: "shop" }))).toEqual(["van", "shop", "stand"]);
    expect(ids(await movePhoto({ siteId, list, id: "van", before: null }))).toEqual(["shop", "stand", "van"]);
  });

  it("is removed", async () => {
    const { siteId, list } = await owner();
    expect(ids(await removePhoto({ siteId, list, id: "stand" }))).toEqual(["shop", "van"]);
  });

  it("is replaced in its place, with alt text written for the new one", async () => {
    const { upload, siteId, list } = await owner();
    const photoId = await upload();
    const result = await replacePhoto({ siteId, list, id: "stand", photoId });
    if ("error" in result) throw new Error(result.error);
    expect(result.photos[1]).toEqual({ id: "stand", src: `images/gallery/stand-${(await row(photoId)).sha256.slice(0, 8)}.jpg`, alt: "A red bike on a repair stand" });

    writeAltText.mockResolvedValue(null);
    expect(await replacePhoto({ siteId, list, id: "shop", photoId: await upload() })).toHaveProperty("error");
    expect((await prisma.changeSet.findFirstOrThrow()).version).toBe(1);
  });

  it("is adjusted in its place, keeping its alt text, with nothing asked of the model", async () => {
    const { upload, siteId, list } = await owner();
    await replacePhoto({ siteId, list, id: "stand", photoId: await upload(1600) });
    await describePhoto({ siteId, list, id: "stand", alt: "Our stand" });
    writeAltText.mockClear();
    const result = await adjustPhoto({ siteId, list, id: "stand", crop: TURNED });
    if ("error" in result) throw new Error(result.error);
    expect(result.photos.map((p) => p.id)).toEqual(["shop", "stand", "van"]);
    expect(result.photos[1]).toMatchObject({ alt: "Our stand", src: expect.stringMatching(/^images\/gallery\/stand-[0-9a-f]{8}\.jpg$/) });
    expect(writeAltText).not.toHaveBeenCalled();
  });

  it("takes the owner's alt text on one line, and refuses it empty or over the contract's limit", async () => {
    const { siteId, list } = await owner();
    const result = await describePhoto({ siteId, list, id: "shop", alt: " The shop \n at dusk " });
    if ("error" in result) throw new Error(result.error);
    expect(result.photos[0].alt).toBe("The shop at dusk");
    expect(await describePhoto({ siteId, list, id: "shop", alt: "  " })).toHaveProperty("error");
    expect(await describePhoto({ siteId, list, id: "shop", alt: "x".repeat(201) })).toHaveProperty("error");
  });
});

describe("what the actions refuse", () => {
  it("a fixed list's photos added, moved, or removed; one is still replaced and described", async () => {
    const { upload, site, siteId, list } = await owner();
    await prisma.site.update({ where: { id: site.id }, data: { fixedLists: ["gallery"] } });
    const photoId = await upload();
    expect(await addPhotos({ siteId, list, photoIds: [photoId] })).toHaveProperty("error");
    expect(await movePhoto({ siteId, list, id: "van", before: "shop" })).toHaveProperty("error");
    expect(await removePhoto({ siteId, list, id: "van" })).toHaveProperty("error");
    expect(await drafts()).toBe(0);
    expect(await replacePhoto({ siteId, list, id: "van", photoId })).toMatchObject({ success: true });
    expect(await adjustPhoto({ siteId, list, id: "van", crop: TURNED })).toMatchObject({ success: true });
    expect(await describePhoto({ siteId, list, id: "van", alt: "Our van" })).toMatchObject({ success: true });
  });

  it("another account's site, and a photo of another site's", async () => {
    const theirs = await owner();
    const theirPhoto = await theirs.upload();
    const mine = await owner();
    const photoId = await mine.upload();
    const there = { siteId: theirs.siteId, list: "gallery" };
    for (const refused of [
      await addPhotos({ ...there, photoIds: [photoId] }),
      await replacePhoto({ ...there, id: "van", photoId: theirPhoto }),
      await adjustPhoto({ ...there, id: "van", crop: TURNED }),
      await describePhoto({ ...there, id: "van", alt: "Mine now" }),
      await movePhoto({ ...there, id: "van", before: "shop" }),
      await removePhoto({ ...there, id: "van" }),
    ]) {
      expect(refused).toHaveProperty("error");
    }
    expect(await addPhotos({ siteId: mine.siteId, list: "gallery", photoIds: [theirPhoto] })).toMatchObject({ added: [], leftOut: [{ photoId: theirPhoto }] });
    expect(await replacePhoto({ siteId: mine.siteId, list: "gallery", id: "van", photoId: theirPhoto })).toHaveProperty("error");
    expect(writeAltText).not.toHaveBeenCalled();
    expect(await drafts()).toBe(0);
  });

  it("arguments that aren't ids", async () => {
    const { siteId, list } = await owner();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sneaky = { contains: "" } as unknown as string;
    expect(await removePhoto({ siteId: sneaky, list, id: "van" })).toHaveProperty("error");
    expect(await addPhotos({ siteId, list, photoIds: [sneaky] })).toHaveProperty("error");
    expect(await adjustPhoto({ siteId, list, id: sneaky, crop: TURNED })).toHaveProperty("error");
    expect(await drafts()).toBe(0);
  });
});
