import path from "node:path";
import {
  applyChanges,
  AssetPath,
  fieldInfo,
  resolveAddress,
  stringValues,
  type AddressOp,
  type ChangeOp,
  type RawContent,
} from "@canopy/site-contract";
import { prisma } from "@/lib/db";
import type { Crop } from "@/lib/site-media/framing";
import { cropMaster, MediaError, modelView, preflight, sizeVerdict, slotFor, type Master } from "@/lib/site-media/preflight";

/**
 * A site's staged photos (PRD D5, D41; ROADMAP E50): the only code that
 * touches `site_media`. A photo is uploaded once, through preflight, and kept
 * here until the change that uses it is published, when the builder commits
 * it to the site's repo and the row goes.
 *
 * A change names a staged photo as "upload:<id>" where the photo's path would
 * be. `placeUploads` turns that into a path under the repo's src/assets, so
 * the draft's ops hold only paths, like any other change, and the photos a
 * draft needs are the staged rows whose paths its content names (`draftMedia`).
 *
 * Refusals are `MediaError`s worded for the owner; the tool layer
 * (index.ts) hands them on as its own.
 */

const UPLOAD = /^upload:([a-z0-9]{10,40})$/;

/** Whether a value names a staged photo, as `uploadRef` writes it. */
export const isUploadRef = (value: unknown): value is string => typeof value === "string" && UPLOAD.test(value);
export const uploadRef = (id: string) => `upload:${id}`;

/** A photo no draft uses is kept this long, for the conversation it was sent in. */
const UNUSED_MS = 24 * 60 * 60 * 1000;
/** A full gallery's photos, and each of them framed once. */
const MAX_STAGED = 120;

export interface StagedPhoto {
  id: string;
  name: string;
  width: number;
  height: number;
}

const cleanName = (name: string) =>
  name
    .replace(/[\u0000-\u001f\u007f<>"]/g, "")
    .trim()
    .slice(0, 120) || "photo";

/** Runs a photo through preflight and keeps it for the site. The same photo sent twice is kept once. */
export async function stagePhoto(siteId: string, userId: string | null, input: { bytes: Buffer; name: string }): Promise<StagedPhoto> {
  return keep(siteId, userId, await preflight(input.bytes), cleanName(input.name));
}

/**
 * Cuts a new staged photo from one the site has (ROADMAP E64): the photo tool's framing, or Quick Edit's. The one
 * it was cut from stays until it is swept like any other, so the tool can open on the whole photo again.
 */
export async function cropStaged(siteId: string, userId: string | null, sourceId: string, crop: Crop): Promise<StagedPhoto> {
  const source = await prisma.siteMedia.findFirst({ where: { siteId, id: sourceId }, select: { bytes: true, name: true } });
  if (!source) throw new MediaError("That photo isn't here any more. Pick it again.");
  return keep(siteId, userId, await cropMaster(Buffer.from(source.bytes), crop), source.name);
}

/** The same, from a photo the site's repo has: cut from its own master, which isn't kept. */
export async function cropPublished(siteId: string, userId: string | null, source: { bytes: Buffer; name: string }, crop: Crop): Promise<StagedPhoto> {
  const master = await preflight(source.bytes);
  return keep(siteId, userId, await cropMaster(master.bytes, crop), cleanName(source.name));
}

async function keep(siteId: string, userId: string | null, master: Master, name: string): Promise<StagedPhoto> {
  await sweepStaged(siteId);
  const select = { id: true, name: true, width: true, height: true } as const;
  const have = await prisma.siteMedia.findFirst({ where: { siteId, sha256: master.sha256 }, select });
  if (have) return have;
  if ((await prisma.siteMedia.count({ where: { siteId } })) >= MAX_STAGED) {
    throw new MediaError("There are a lot of photos waiting already. Publish the changes you have, then send more.");
  }
  return prisma.siteMedia.create({
    data: {
      siteId,
      uploadedByUserId: userId,
      sha256: master.sha256,
      bytes: new Uint8Array(master.bytes),
      format: master.format,
      width: master.width,
      height: master.height,
      name,
    },
    select,
  });
}

/** Every string in a value, however deep. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value !== null && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
}

const opStrings = (ops: readonly ChangeOp[]) => ops.flatMap((op) => strings(op.value));

/** Drops photos nobody used within a day, and ones whose draft was discarded. */
async function sweepStaged(siteId: string): Promise<void> {
  const old = await prisma.siteMedia.findMany({ where: { siteId, createdAt: { lt: new Date(Date.now() - UNUSED_MS) } }, select: { id: true, path: true } });
  if (old.length === 0) return;
  const draft = await prisma.changeSet.findFirst({ where: { siteId, status: { in: ["DRAFT", "PREVIEWED"] } }, orderBy: { createdAt: "desc" }, select: { ops: true } });
  const used = new Set(opStrings((Array.isArray(draft?.ops) ? draft.ops : []) as unknown as ChangeOp[]));
  const gone = old.filter((m) => !m.path || !used.has(m.path)).map((m) => m.id);
  if (gone.length) await prisma.siteMedia.deleteMany({ where: { siteId, id: { in: gone } } });
}

export interface DraftPhoto {
  id: string;
  path: string;
  sha256: string;
}

/**
 * The staged photos a draft brings to the site: what its preview and its
 * publish send the builder. Its ops may also name one that a later op took
 * out again, which the builder refuses since the content doesn't name it, and
 * one the site has already (taken out and put back in one draft), which the
 * builder refuses since the repo has the file. `published` is the content
 * the ops apply to, or null when it couldn't be read: every photo they name.
 */
export async function draftMedia(siteId: string, published: RawContent | null, ops: ChangeOp[]): Promise<DraftPhoto[]> {
  const named = new Set(opStrings(ops).filter((s) => AssetPath.safeParse(s).success));
  if (published && named.size > 0) {
    const has = new Set(strings(published));
    const ends = new Set(strings(applyChanges(published as Record<string, unknown>, ops)));
    for (const path of named) if (has.has(path) || !ends.has(path)) named.delete(path);
  }
  const paths = [...named];
  if (paths.length === 0) return [];
  const rows = await prisma.siteMedia.findMany({ where: { siteId, path: { in: paths } }, select: { id: true, path: true, sha256: true } });
  return rows.map((r) => ({ id: r.id, path: r.path as string, sha256: r.sha256 }));
}

/** A staged photo's bytes, for the builder. */
export async function mediaBytes(siteId: string, sha256: string): Promise<Buffer | null> {
  const row = await prisma.siteMedia.findFirst({ where: { siteId, sha256 }, select: { bytes: true } });
  return row ? Buffer.from(row.bytes) : null;
}

/** The staged photo a change put at a path under src/assets, or null when the site has none there. */
export async function stagedAt(siteId: string, assetPath: string): Promise<{ id: string; bytes: Buffer } | null> {
  const row = await prisma.siteMedia.findFirst({ where: { siteId, path: assetPath }, select: { id: true, bytes: true } });
  return row && { id: row.id, bytes: Buffer.from(row.bytes) };
}

/** The photos went live with their change: the repo has them now. */
export async function forgetMedia(siteId: string, photos: DraftPhoto[]): Promise<void> {
  if (photos.length) await prisma.siteMedia.deleteMany({ where: { siteId, id: { in: photos.map((p) => p.id) } } });
}

/** Staged photos as the model is shown them (PRD D33): what each is, and a small copy to look at. */
export async function photosForModel(siteId: string, ids: string[]): Promise<Array<StagedPhoto & { sha256: string; view: Buffer }>> {
  if (ids.length === 0) return [];
  const rows = await prisma.siteMedia.findMany({ where: { siteId, id: { in: ids.map(String) } } });
  const out: Array<StagedPhoto & { sha256: string; view: Buffer }> = [];
  for (const id of ids) {
    const row = rows.find((r) => r.id === id);
    if (row) out.push({ id: row.id, name: row.name, width: row.width, height: row.height, sha256: row.sha256, view: await modelView(Buffer.from(row.bytes)) });
  }
  return out;
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 60);

const valueAt = (content: RawContent, address: string): unknown => {
  try {
    return resolveAddress(content, address).node;
  } catch {
    return undefined;
  }
};

/**
 * Where a photo goes under src/assets. A photo that takes another's place
 * keeps its folder and its name; a new one goes beside the collection's
 * other photos, named for the entry it belongs to. Every path ends in the
 * start of the photo's hash, so a new photo never has the path of a file
 * the repo holds.
 */
export function photoPath(photo: { sha256: string; format: string; name: string }, address: string, before: RawContent): string {
  const ext = photo.format === "webp" ? "webp" : "jpg";
  const current = valueAt(before, address);
  let dir: string;
  let stem: string;
  if (typeof current === "string" && AssetPath.safeParse(current).success) {
    dir = path.posix.dirname(current);
    stem = path.posix.basename(current, path.posix.extname(current)).replace(/-[0-9a-f]{8}$/, "");
  } else {
    const collection = address.split("/")[0];
    const beside = stringValues(before).find((s) => s.collection === collection && fieldInfo(s.address)?.kind === "image" && AssetPath.safeParse(s.value).success);
    dir = beside ? path.posix.dirname(beside.value) : collection;
    // Named for where it goes: "home-hero" for pages/home/hero/image/src, "sam-lee" for team/sam-lee/photo.
    const place = address.split("/").slice(1, -1).filter((part) => !["image", "sections", "cards"].includes(part));
    stem = slug(place.join("-")) || slug(photo.name.replace(/\.[a-z0-9]+$/i, "")) || "photo";
  }
  return `${dir === "." ? "" : `${dir}/`}${slug(stem) || "photo"}-${photo.sha256.slice(0, 8)}.${ext}`;
}

function swap(value: unknown, paths: Map<string, string>): unknown {
  if (typeof value === "string") return paths.get(value) ?? value;
  if (Array.isArray(value)) return value.map((v) => swap(v, paths));
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, paths)]));
  return value;
}

/** Set on a refusal the owner can lift: the photo is under its slot's recommended size (PRD D33). */
export class LowResolution extends MediaError {}

/**
 * Gives each "upload:<id>" in `ops` its path. A photo goes only where the
 * contract has a photo field, and only at its slot's size: under the floor
 * it is refused, and under the recommended size it is refused until the
 * owner has said to use it anyway (`allowLow`). Throws PatchError when the
 * ops don't apply to `draftContent`.
 */
export async function placeUploads(siteId: string, draftContent: RawContent, ops: AddressOp[], allowLow: boolean): Promise<AddressOp[]> {
  const named = [...new Set(opStrings(ops).filter((s) => UPLOAD.test(s)))];
  if (named.length === 0) return ops;
  const rows = await prisma.siteMedia.findMany({
    where: { siteId, id: { in: named.map((s) => s.slice("upload:".length)) } },
    select: { id: true, sha256: true, format: true, name: true, width: true, height: true, path: true },
  });
  const after = applyChanges(draftContent as Record<string, unknown>, ops) as RawContent;
  const paths = new Map<string, string>();
  for (const placed of stringValues(after)) {
    if (!UPLOAD.test(placed.value)) continue;
    const row = rows.find((r) => uploadRef(r.id) === placed.value);
    if (!row) throw new MediaError("That photo isn't here any more. Ask the owner to attach it again.");
    if (fieldInfo(placed.address)?.kind !== "image") throw new MediaError("A photo can only go where the site has a photo.");
    const verdict = sizeVerdict(slotFor(placed.address), row.width, row.height, allowLow);
    if (!verdict.ok) throw verdict.low ? new LowResolution(verdict.message) : new MediaError(verdict.message);
    if (paths.has(placed.value)) continue;
    const assigned = row.path ?? photoPath(row, placed.address, draftContent);
    if (!row.path) await prisma.siteMedia.updateMany({ where: { id: row.id, siteId, path: null }, data: { path: assigned } });
    paths.set(placed.value, assigned);
  }
  // Named in an op but nowhere in the content it leaves (an entry a later op removed): nothing to place.
  for (const ref of named) if (!paths.has(ref) && !rows.some((r) => uploadRef(r.id) === ref)) throw new MediaError("That photo isn't here any more. Ask the owner to attach it again.");
  return ops.map((op) => (op.value === undefined ? op : { ...op, value: swap(op.value, paths) }));
}
