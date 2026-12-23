import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** The portal's dev container, where the suite also runs, has no git; CI and the builder's image do. */
const hasGit = (() => {
  try {
    execFileSync("git", ["--version"]);
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasGit)("readAsset", () => {
  /** Bytes that are no valid text, so reading them as text would show. */
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x80, 0xfe, 0xc3, 0x28]);
  let root: string;
  let read: typeof import("./sites.ts").readAsset;

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(os.tmpdir(), "builder-assets-")));
    const repo = path.join(root, "corner-bikes", "repo");
    await mkdir(path.join(repo, "src/assets/images/gallery"), { recursive: true });
    await mkdir(path.join(repo, "src/assets/images/folder.jpg"));
    await writeFile(path.join(repo, "src/assets/images/gallery/one.jpg"), photo);
    await writeFile(path.join(repo, "src/assets/images/folder.jpg/inside.txt"), "not an image");
    await writeFile(path.join(repo, "src/assets/notes.txt"), "not an image");
    await writeFile(path.join(repo, "outside.jpg"), photo);
    const env = { ...process.env, GIT_DIR: path.join(root, "corner-bikes", "git"), GIT_WORK_TREE: repo };
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env });
    git("init", "-q");
    git("add", "-A");
    git("-c", "user.name=Test", "-c", "user.email=test@test.invalid", "commit", "-q", "-m", "A site");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    // In the working tree only, as a build in progress leaves it.
    await writeFile(path.join(repo, "src/assets/images/gallery/draft.jpg"), photo);

    vi.stubEnv("SITES_ROOT", root);
    vi.resetModules();
    read = (await import("./sites.ts")).readAsset;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });

  it("gives an image's bytes as the branch has them", async () => {
    expect(await read("corner-bikes", "main", "images/gallery/one.jpg")).toEqual(photo);
  });

  it("has nothing for a file the branch doesn't have, one only in the working tree included", async () => {
    expect(await read("corner-bikes", "main", "images/gallery/two.jpg")).toBeNull();
    expect(await read("corner-bikes", "main", "images/gallery/draft.jpg")).toBeNull();
    expect(await read("corner-bikes", "other", "images/gallery/one.jpg")).toBeNull();
    expect(await read("no-such-site", "main", "images/gallery/one.jpg")).toBeNull();
  });

  it("refuses a path that leaves src/assets, and anything that isn't an image", async () => {
    for (const p of ["../../outside.jpg", "images/../../../outside.jpg", "/outside.jpg", "notes.txt", "images/folder.jpg", "images/%2e%2e/one.jpg", ""]) {
      expect(await read("corner-bikes", "main", p), p).toBeNull();
    }
  });

  it("refuses a branch that is anything but a branch's name", async () => {
    for (const branch of ["", "../../heads/main", "main:src", "--batch"]) {
      expect(await read("corner-bikes", branch, "images/gallery/one.jpg"), branch).toBeNull();
    }
  });
});
