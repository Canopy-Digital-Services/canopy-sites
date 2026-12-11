import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RawContent } from "@canopy/site-contract";
import { contentAssets, missingMedia, parseMedia, placeMedia, pruneMedia, removeUnused, storeMedia } from "./media.ts";

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

let dir: string;
let repo: string;
let media: string;
const photo = Buffer.from("a new headshot");
const other = Buffer.from("another photo");

const team = (photoPath?: string): RawContent => ({
  team: [{ id: "ana-ruiz", name: "Ana Ruiz", role: "Owner", ...(photoPath ? { photo: photoPath } : {}) }],
});

beforeEach(async () => {
  dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "builder-media-")));
  repo = path.join(dir, "repo");
  media = path.join(dir, "media");
  await mkdir(path.join(repo, "src/assets/team"), { recursive: true });
  await mkdir(media);
  await writeFile(path.join(repo, "src/assets/team/ana-ruiz.jpg"), "the old headshot");
});

afterEach(() => rm(dir, { recursive: true, force: true }));

describe("parseMedia", () => {
  it("takes a list of paths under src/assets with their hashes", () => {
    expect(parseMedia(undefined)).toEqual([]);
    expect(parseMedia([{ path: "team/ana-ruiz-1a2b3c4d.jpg", sha256: sha(photo), extra: 1 }])).toEqual([{ path: "team/ana-ruiz-1a2b3c4d.jpg", sha256: sha(photo) }]);
  });

  it("refuses a path that leaves src/assets, a bad hash, and a path given twice", () => {
    const sha256 = sha(photo);
    for (const p of ["../secrets.jpg", "team/../../x.jpg", "/etc/passwd", "team/ana.gif", "team/ana.jpg\n", ""]) {
      expect(() => parseMedia([{ path: p, sha256 }]), p).toThrow();
    }
    expect(() => parseMedia([{ path: "team/ana.jpg", sha256: "abc" }])).toThrow();
    expect(() => parseMedia([{ path: "team/ana.jpg", sha256 }, { path: "team/ana.jpg", sha256 }])).toThrow(/repeats/);
    expect(() => parseMedia("team/ana.jpg")).toThrow();
  });
});

describe("storeMedia and missingMedia", () => {
  it("keeps a photo under its hash, and says which the builder doesn't hold", async () => {
    const refs = [
      { path: "team/a.jpg", sha256: sha(photo) },
      { path: "team/b.jpg", sha256: sha(other) },
    ];
    expect(await missingMedia(media, refs)).toEqual([sha(photo), sha(other)]);
    await storeMedia(media, sha(photo), photo);
    expect(await missingMedia(media, refs)).toEqual([sha(other)]);
    expect(await readFile(path.join(media, sha(photo)))).toEqual(photo);
  });

  it("refuses bytes that aren't what the name says, and a photo over 2 MB", async () => {
    await expect(storeMedia(media, sha(other), photo)).rejects.toThrow(/don't match/);
    const big = Buffer.alloc(2 * 1024 * 1024 + 1);
    await expect(storeMedia(media, sha(big), big)).rejects.toThrow(/2 MB/);
    expect(await missingMedia(media, [{ path: "team/a.jpg", sha256: sha(other) }])).toEqual([sha(other)]);
  });
});

describe("placeMedia", () => {
  const ref = { path: "team/ana-ruiz-1a2b3c4d.jpg", sha256: sha(photo) };

  it("copies a photo the content names into src/assets, making its folder", async () => {
    await storeMedia(media, sha(photo), photo);
    const deep = { path: "gallery/2026/front-window.jpg", sha256: sha(photo) };
    const after: RawContent = { ...team(ref.path), gallery: [{ id: "front-window", src: deep.path, alt: "The front window" }] };
    expect(await placeMedia(repo, media, [ref, deep], after)).toEqual(["src/assets/team/ana-ruiz-1a2b3c4d.jpg", "src/assets/gallery/2026/front-window.jpg"]);
    expect(await readFile(path.join(repo, "src/assets", ref.path))).toEqual(photo);
    expect(await readFile(path.join(repo, "src/assets", deep.path))).toEqual(photo);
  });

  it("refuses a photo the content doesn't name", async () => {
    await storeMedia(media, sha(photo), photo);
    await expect(placeMedia(repo, media, [ref], team("team/ana-ruiz.jpg"))).rejects.toThrow(/doesn't name/);
    expect(await exists(path.join(repo, "src/assets", ref.path))).toBe(false);
  });

  it("never takes the place of a file the repo has", async () => {
    await storeMedia(media, sha(photo), photo);
    const taken = { path: "team/ana-ruiz.jpg", sha256: sha(photo) };
    await expect(placeMedia(repo, media, [taken], team(taken.path))).rejects.toThrow(/already has a file/);
    expect(await readFile(path.join(repo, "src/assets/team/ana-ruiz.jpg"), "utf8")).toBe("the old headshot");
  });

  it("refuses a photo it doesn't hold, or holds with other bytes", async () => {
    await expect(placeMedia(repo, media, [ref], team(ref.path))).rejects.toThrow(/no longer has/);
    await writeFile(path.join(media, ref.sha256), "swapped");
    await expect(placeMedia(repo, media, [ref], team(ref.path))).rejects.toThrow(/no longer has/);
  });

  it("writes through no link in the repo", async () => {
    await storeMedia(media, sha(photo), photo);
    const outside = path.join(dir, "outside");
    await mkdir(outside);
    await symlink(outside, path.join(repo, "src/assets/linked"));
    const linked = { path: "linked/x.jpg", sha256: sha(photo) };
    await expect(placeMedia(repo, media, [linked], { gallery: [{ id: "x", src: linked.path, alt: "x" }] })).rejects.toThrow(/isn't a folder/);
    expect(await exists(path.join(outside, "x.jpg"))).toBe(false);
  });
});

describe("removeUnused", () => {
  it("removes a photo the content named and names no longer", async () => {
    const removed = await removeUnused(repo, team("team/ana-ruiz.jpg"), team("team/ana-ruiz-1a2b3c4d.jpg"));
    expect(removed).toEqual(["src/assets/team/ana-ruiz.jpg"]);
    expect(await exists(path.join(repo, "src/assets/team/ana-ruiz.jpg"))).toBe(false);
  });

  it("keeps a photo something else in the content still names", async () => {
    const before = team("team/ana-ruiz.jpg");
    const after: RawContent = { ...team("team/ana-ruiz-1a2b3c4d.jpg"), gallery: [{ id: "ana", src: "team/ana-ruiz.jpg", alt: "Ana" }] };
    expect(await removeUnused(repo, before, after)).toEqual([]);
    expect(await exists(path.join(repo, "src/assets/team/ana-ruiz.jpg"))).toBe(true);
  });

  it("leaves alone a file the content never named, and one that isn't there", async () => {
    await writeFile(path.join(repo, "src/assets/team/logo.png"), "a file a template names");
    expect(await removeUnused(repo, team("team/gone.jpg"), team())).toEqual([]);
    expect(await exists(path.join(repo, "src/assets/team/logo.png"))).toBe(true);
  });

  it("removes through no link in the repo", async () => {
    const outside = path.join(dir, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "x.jpg"), "not the site's");
    await symlink(outside, path.join(repo, "src/assets/linked"));
    await expect(removeUnused(repo, { gallery: [{ id: "x", src: "linked/x.jpg", alt: "x" }] }, { gallery: [] })).rejects.toThrow(/isn't a folder/);
    expect(await exists(path.join(outside, "x.jpg"))).toBe(true);
  });
});

describe("contentAssets", () => {
  it("lists every photo field's path", () => {
    const content: RawContent = { ...team("team/ana-ruiz.jpg"), gallery: [{ id: "a", src: "gallery/a.jpg", alt: "team/not-a-photo.jpg" }] };
    expect([...contentAssets(content)].sort()).toEqual(["gallery/a.jpg", "team/ana-ruiz.jpg"]);
  });
});

describe("pruneMedia", () => {
  it("drops a photo sent more than thirty days ago and keeps a newer one", async () => {
    await storeMedia(media, sha(photo), photo);
    await storeMedia(media, sha(other), other);
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await utimes(path.join(media, sha(photo)), old, old);
    await pruneMedia(media);
    expect(await missingMedia(media, [{ path: "a.jpg", sha256: sha(photo) }, { path: "b.jpg", sha256: sha(other) }])).toEqual([sha(photo)]);
  });
});
