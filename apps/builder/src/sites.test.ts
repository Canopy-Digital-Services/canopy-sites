import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Staging builds against a real git remote and a site whose build is a copy
 * of its content. Only the sandbox's change of user is stood in for, since it
 * needs root: everything here runs as the test's own user.
 */

vi.mock("./sandbox.ts", async () => ({
  ...(await vi.importActual<typeof import("./sandbox.ts")>("./sandbox.ts")),
  keepPrivate: (dir: string) => mkdir(dir, { recursive: true }),
  siteUser: async () => ({ uid: process.getuid!(), gid: process.getgid!() }),
  handOver: (_user: unknown, _site: string, _tree: string, home: string) => mkdir(path.join(home, "tmp"), { recursive: true }),
  stopAll: async () => undefined,
  sealBuild: async () => undefined,
}));
vi.spyOn(console, "warn").mockImplementation(() => {});

let dir: string;
let work: string;
let sites: typeof import("./sites.ts");

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: work, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

const BUILD_SCRIPT = `
const fs = require("node:fs");
const home = fs.readFileSync("home.txt", "utf8");
if (home.includes("BROKEN")) { console.error("home.txt is broken"); process.exit(1); }
fs.mkdirSync("dist");
fs.writeFileSync("dist/index.html", home);
fs.appendFileSync("home.txt", "left by the build");
`;

/** Commits `home.txt` on a branch and pushes it; returns the commit. */
async function commit(branch: string, home: string, files: Record<string, string> = {}): Promise<string> {
  git("checkout", "-q", branch);
  for (const [name, text] of Object.entries({ "home.txt": home, ...files })) {
    await mkdir(path.dirname(path.join(work, name)), { recursive: true });
    await writeFile(path.join(work, name), text);
  }
  git("add", "-A");
  git("commit", "-q", "-m", home);
  git("push", "-q", "origin", branch);
  return git("rev-parse", "HEAD");
}

let n = 0;
const id = () => `build${String(++n).padStart(8, "0")}`;

async function finished(slug: string, build: string) {
  await sites.enqueue(slug, async () => undefined);
  return (await sites.getBuild(slug, build))!;
}

async function page(slug: string, view: "preview" | "staging" | "current") {
  const root = await sites.viewRoot(slug, view);
  return root && readFile(path.join(root, "index.html"), "utf8");
}

/** A site of its own for each test, on the one remote. */
const site = (branch: string) => ({ slug: `site-${n}`, repoUrl: path.join(dir, "remote.git"), branch, timeZone: "America/Los_Angeles" });
const on = (s: ReturnType<typeof site>, branch: string) => ({ ...s, branch });

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "builder-sites-"));
  process.env.SITES_ROOT = path.join(dir, "sites");
  process.env.BUILDER_ALLOW_LOCAL_REPOS = "1";
  sites = await import("./sites.ts");
  await mkdir(process.env.SITES_ROOT);
});
afterAll(() => rm(dir, { recursive: true, force: true }));

beforeEach(async () => {
  n++;
  await rm(path.join(dir, "remote.git"), { recursive: true, force: true });
  work = path.join(dir, `work${n}`);
  await mkdir(work);
  execFileSync("git", ["init", "-q", "--bare", path.join(dir, "remote.git")]);
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", path.join(dir, "remote.git"));
  // A dependency that is a folder of the repo, so an install needs no network and still leaves a node_modules.
  const pkg = { name: "site", version: "1.0.0", scripts: { build: "node build.cjs" }, dependencies: { dep: "file:dep" } };
  const packages = { "": pkg, dep: { version: "1.0.0" }, "node_modules/dep": { resolved: "dep", link: true } };
  await mkdir(path.join(work, "dep"));
  await writeFile(path.join(work, "dep", "package.json"), JSON.stringify({ name: "dep", version: "1.0.0" }));
  await writeFile(path.join(work, "package.json"), JSON.stringify(pkg));
  await writeFile(path.join(work, "package-lock.json"), JSON.stringify({ name: "site", version: "1.0.0", lockfileVersion: 3, packages }));
  await writeFile(path.join(work, "build.cjs"), BUILD_SCRIPT);
  await writeFile(path.join(work, ".gitignore"), "node_modules\ndist\n");
  await writeFile(path.join(work, "home.txt"), "live");
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  git("push", "-q", "origin", "main");
  git("checkout", "-q", "-b", "staging");
});

// Each build is a real `npm ci` and `npm run build`.
vi.setConfig({ testTimeout: 30_000 });

describe("a staging build", () => {
  it("is the branch's tip as it stands, served from the staging view alone, and names its commit", async () => {
    const s = site("main");
    const tip = await commit("staging", "in progress");
    const build = id();
    expect(sites.startStaging(on(s, "staging"), build)).toMatchObject({ id: build, status: "queued" });
    expect(await finished(s.slug, build)).toMatchObject({ status: "succeeded", baseCommit: tip });
    expect(await page(s.slug, "staging")).toBe("in progress");
    expect(await page(s.slug, "preview")).toBeNull();
    expect(await page(s.slug, "current")).toBeNull();
    expect(await sites.siteStatus(s.slug)).toMatchObject({ staging: build, preview: null, current: null });
  });

  it("that fails leaves staging where it was", async () => {
    const s = site("staging");
    await commit("staging", "good");
    const good = id();
    sites.startStaging(s, good);
    await finished(s.slug, good);
    const tip = await commit("staging", "BROKEN");
    const bad = id();
    sites.startStaging(s, bad);
    const rec = await finished(s.slug, bad);
    expect(rec).toMatchObject({ status: "failed", baseCommit: tip });
    expect(rec.log).toContain("home.txt is broken");
    expect((await sites.siteStatus(s.slug)).staging).toBe(good);
    expect(await page(s.slug, "staging")).toBe("good");
  });

  it("of a branch the repo doesn't have fails and says so", async () => {
    const s = site("nowhere");
    const build = id();
    sites.startStaging(s, build);
    expect(await finished(s.slug, build)).toMatchObject({ status: "failed" });
    expect((await sites.siteStatus(s.slug)).staging).toBeNull();
  });

  it("overtaken in the queue never runs, and a preview doesn't overtake it", async () => {
    const s = site("main");
    await commit("staging", "in progress");
    const [first, second, preview] = [id(), id(), id()];
    sites.startStaging(on(s, "staging"), first);
    sites.startStaging(on(s, "staging"), second);
    sites.startPreview(s, preview, []);
    expect(await finished(s.slug, preview)).toMatchObject({ status: "succeeded" });
    expect(await sites.getBuild(s.slug, first)).toMatchObject({ status: "superseded" });
    expect(await sites.getBuild(s.slug, second)).toMatchObject({ status: "succeeded" });
  });

  it("is kept however many builds come after it, until staging is turned off", async () => {
    const s = site("main");
    await commit("staging", "in progress");
    const staged = id();
    sites.startStaging(on(s, "staging"), staged);
    for (let i = 0; i < 6; i++) {
      const later = id();
      sites.startPreview(s, later, []);
      await finished(s.slug, later);
    }
    expect(await page(s.slug, "staging")).toBe("in progress");

    await sites.dropStaging(s.slug);
    expect(await sites.viewRoot(s.slug, "staging")).toBeNull();
    expect(await page(s.slug, "preview")).toBe("live");
  });

  it("under way when staging is turned off doesn't bring it back", async () => {
    const s = site("staging");
    await commit("staging", "in progress");
    const build = id();
    sites.startStaging(s, build);
    await vi.waitFor(async () => expect((await sites.getBuild(s.slug, build))?.status).toBe("running"));
    await sites.dropStaging(s.slug);
    expect(await finished(s.slug, build)).toMatchObject({ status: "superseded" });
    expect(await sites.viewRoot(s.slug, "staging")).toBeNull();
  });
});

describe("the site's own branch, after a staging build of another", () => {
  it("is still what a content read, a preview, and a publish work on", async () => {
    const s = site("main");
    const settings = (name: string) => ({ "src/content/site.json": JSON.stringify({ name }) });
    const live = await commit("main", "live", settings("Live"));
    git("checkout", "-q", "-B", "staging");
    await commit("staging", "in progress", { ...settings("In progress"), "new.txt": "only on staging" });

    expect((await sites.readSiteContent(s)).commit).toBe(live);
    const staged = id();
    sites.startStaging(on(s, "staging"), staged);
    expect(await finished(s.slug, staged)).toMatchObject({ status: "succeeded" });

    // The read is of main, and the nightly rebuild's branch is too.
    expect(await sites.readSiteContent(s)).toMatchObject({ commit: live, content: { site: { name: "Live" } } });
    const schedule = JSON.parse(await readFile(path.join(process.env.SITES_ROOT!, "schedule.json"), "utf8"));
    expect(schedule[s.slug].branch).toBe("main");

    // validateSite wants the whole contract of a site.json, so the preview is of a main without one.
    git("checkout", "-q", "main");
    git("rm", "-q", "-r", "src");
    const next = await commit("main", "live again");
    const preview = id();
    sites.startPreview(s, preview, []);
    expect(await finished(s.slug, preview)).toMatchObject({ status: "succeeded", baseCommit: next });
    expect(await page(s.slug, "preview")).toBe("live again");
    await sites.publish(s, preview, [], next, "Publish", { name: "Test", email: "test@example.com" });
    expect(await page(s.slug, "current")).toBe("live again");
    expect(await page(s.slug, "staging")).toBe("in progress");
    expect(git("ls-remote", "origin", "refs/heads/main")).toContain(next);
  });

  it("is fetched for the first read when the clone was made by a staging build", async () => {
    const s = site("main");
    const live = git("rev-parse", "main");
    await commit("staging", "in progress");
    const staged = id();
    sites.startStaging(on(s, "staging"), staged);
    await finished(s.slug, staged);
    expect((await sites.readSiteContent(s)).commit).toBe(live);
  });

  it("isn't taken for fresh because staging was just fetched", async () => {
    const s = site("main");
    await sites.readSiteContent(s);
    await commit("staging", "in progress");
    const staged = id();
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
    try {
      sites.startStaging(on(s, "staging"), staged);
      await finished(s.slug, staged);
      const pushed = await commit("main", "a push made since");
      expect((await sites.readSiteContent(s)).commit).toBe(pushed);
    } finally {
      vi.useRealTimers();
    }
  });

  it("installs its dependencies again when the staging branch's install failed", async () => {
    const s = site("main");
    const first = id();
    sites.startPreview(s, first, []);
    expect((await finished(s.slug, first)).log).toContain("Installing dependencies");

    // A lockfile that names a package the install can't get.
    const [pkg, lock] = await Promise.all(["package.json", "package-lock.json"].map(async (f) => JSON.parse(await readFile(path.join(work, f), "utf8"))));
    pkg.dependencies = { dep: "file:gone.tgz" };
    lock.packages = { "": pkg, "node_modules/dep": { version: "1.0.0", resolved: "file:gone.tgz" } };
    await commit("staging", "in progress", { "package.json": JSON.stringify(pkg), "package-lock.json": JSON.stringify(lock) });
    const staged = id();
    sites.startStaging(on(s, "staging"), staged);
    expect(await finished(s.slug, staged)).toMatchObject({ status: "failed", error: expect.stringContaining("npm ci") });

    const again = id();
    sites.startPreview(s, again, []);
    const rec = await finished(s.slug, again);
    expect(rec.status).toBe("succeeded");
    expect(rec.log).toContain("Installing dependencies");
  });
});
