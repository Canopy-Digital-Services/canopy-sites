import { createHash, randomBytes } from "node:crypto";
import { chmod, copyFile, lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AssetPath, fieldInfo, stringValues, type RawContent } from "@canopy/site-contract";
import { ASSETS_DIR } from "@canopy/site-contract/node";
import { StepError } from "./run.ts";

/**
 * A draft's photos (PRD D5, D41). The portal keeps an uploaded photo until
 * the change that uses it is published, and sends each one here once, named
 * by the hash of its bytes; a preview or a publish then lists the photos its
 * ops name with the path each goes to under `src/assets`. The builder copies
 * them into the working tree beside the content the ops wrote, so the preview
 * build and the published commit hold the same files. A photo the content
 * named before the ops and names nowhere after them is removed in the same
 * change: a replaced headshot doesn't stay on the site at its old address.
 *
 * The working tree is a site's own repo, so nothing here follows a link in
 * it: every directory on the way to a photo is a real directory.
 */

export const SHA256 = /^[0-9a-f]{64}$/;
/** A photo arrives as preflight left it, at 1 MB or less; twice that is the most the builder takes. */
export const MAX_MEDIA_BYTES = 2 * 1024 * 1024;
const MAX_REFS = 60;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface MediaRef {
  /** Where the photo goes, under src/assets: a contract AssetPath. */
  path: string;
  sha256: string;
}

export function parseMedia(value: unknown): MediaRef[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_REFS) throw new StepError(`media must be a list of at most ${MAX_REFS} photos`);
  const seen = new Set<string>();
  return value.map((m, i) => {
    const { path: p, sha256 } = (m ?? {}) as Record<string, unknown>;
    if (typeof sha256 !== "string" || !SHA256.test(sha256)) throw new StepError(`Photo ${i + 1} needs its sha256`);
    if (typeof p !== "string" || !AssetPath.safeParse(p).success) throw new StepError(`Photo ${i + 1} needs a path under src/assets`);
    if (seen.has(p)) throw new StepError(`Photo ${i + 1} repeats the path ${p}`);
    seen.add(p);
    return { path: p, sha256 };
  });
}

const stored = (mediaDir: string, sha256: string) => path.join(mediaDir, sha256);

/** Keeps a photo the portal sent, once its bytes are what its name says. */
export async function storeMedia(mediaDir: string, sha256: string, bytes: Buffer): Promise<void> {
  if (!SHA256.test(sha256)) throw new StepError("A photo is named by its sha256");
  if (bytes.length === 0 || bytes.length > MAX_MEDIA_BYTES) throw new StepError("A photo is at most 2 MB");
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new StepError("The photo's bytes don't match its sha256");
  const tmp = path.join(mediaDir, `.tmp-${randomBytes(6).toString("hex")}`);
  await writeFile(tmp, bytes, { mode: 0o600 });
  await rename(tmp, stored(mediaDir, sha256));
}

/** The photos of `refs` the builder doesn't hold, for the portal to send. */
export async function missingMedia(mediaDir: string, refs: MediaRef[]): Promise<string[]> {
  const missing: string[] = [];
  for (const sha256 of new Set(refs.map((r) => r.sha256))) {
    const info = await lstat(stored(mediaDir, sha256)).catch(() => null);
    if (!info?.isFile()) missing.push(sha256);
  }
  return missing;
}

/** Every path the content gives a photo field, whatever the collection. */
export function contentAssets(content: RawContent): Set<string> {
  const out = new Set<string>();
  for (const s of stringValues(content)) {
    if (fieldInfo(s.address)?.kind === "image") out.add(s.value);
  }
  return out;
}

/**
 * The file for an asset path in the working tree, reached through real
 * directories only. With `create`, directories that don't exist yet are made.
 * Null when a directory on the way is missing and nothing is to be made.
 */
async function assetFile(repoDir: string, assetPath: string, create: boolean): Promise<string | null> {
  if (!AssetPath.safeParse(assetPath).success) throw new StepError(`"${assetPath}" is not a path under src/assets`);
  let dir = repoDir;
  const parts = [...ASSETS_DIR.split("/"), ...assetPath.split("/")];
  const file = parts.pop() as string;
  for (const part of parts) {
    dir = path.join(dir, part);
    const info = await lstat(dir).catch(() => null);
    if (!info) {
      if (!create) return null;
      await mkdir(dir);
    } else if (!info.isDirectory()) {
      throw new StepError(`src/assets has something that isn't a folder on the way to ${assetPath}`);
    }
  }
  return path.join(dir, file);
}

/**
 * Copies the draft's photos into the working tree. Each must be named by the
 * content as the ops left it, and none may take the place of a file the repo
 * already has. Returns the repo's paths of the files written.
 */
export async function placeMedia(repoDir: string, mediaDir: string, refs: MediaRef[], after: RawContent): Promise<string[]> {
  if (refs.length === 0) return [];
  const named = contentAssets(after);
  const written: string[] = [];
  for (const ref of refs) {
    if (!named.has(ref.path)) throw new StepError(`The change sends a photo for ${ref.path}, which its content doesn't name`);
    const bytes = await readFile(stored(mediaDir, ref.sha256)).catch(() => null);
    if (!bytes || createHash("sha256").update(bytes).digest("hex") !== ref.sha256) {
      throw new StepError("The builder no longer has one of this change's photos. Preview the change again.");
    }
    const file = (await assetFile(repoDir, ref.path, true)) as string;
    if (await lstat(file).catch(() => null)) throw new StepError(`The site already has a file at src/assets/${ref.path}`);
    await copyFile(stored(mediaDir, ref.sha256), file);
    await chmod(file, 0o644);
    written.push(`${ASSETS_DIR}/${ref.path}`);
  }
  return written;
}

/**
 * Removes the photos the content named before the ops and names nowhere
 * after them. Returns the repo's paths of the files removed.
 */
export async function removeUnused(repoDir: string, before: RawContent, after: RawContent): Promise<string[]> {
  const still = contentAssets(after);
  const removed: string[] = [];
  for (const assetPath of contentAssets(before)) {
    if (still.has(assetPath) || !AssetPath.safeParse(assetPath).success) continue;
    const file = await assetFile(repoDir, assetPath, false);
    if (!file || !(await lstat(file).catch(() => null))?.isFile()) continue;
    await rm(file);
    removed.push(`${ASSETS_DIR}/${assetPath}`);
  }
  return removed;
}

/** Drops photos the portal sent long ago. One a draft still needs is asked for again (missingMedia). */
export async function pruneMedia(mediaDir: string, now = Date.now()): Promise<void> {
  for (const name of await readdir(mediaDir).catch(() => [] as string[])) {
    const file = path.join(mediaDir, name);
    const info = await stat(file).catch(() => null);
    if (info && now - info.mtimeMs > KEEP_MS) await rm(file, { force: true });
  }
}
