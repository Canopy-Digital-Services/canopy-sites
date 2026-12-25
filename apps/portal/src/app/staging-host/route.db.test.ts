import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getStaging, replaceStagingLink, stagingLink, StagingError, turnOffStaging, turnOnStaging, updateStaging } from "@/lib/staging";
import { createAccount, createSite, resetDatabase } from "../../../test/db";

// The builder stands in over HTTP, so the portal's own client runs; the
// database is real. `builds` is what it answers about each build it was given.
const BUILDER = "http://builder.test:4100";
type Build = { status: string; baseCommit?: string; error?: string; log?: string; finishedAt?: string };
const builder = { down: false, built: true, posts: [] as { slug: string; body: Record<string, unknown> }[], drops: [] as string[], files: [] as string[], serving: "", builds: new Map<string, Build>() };

vi.stubEnv("BUILDER_URL", BUILDER);
vi.stubEnv("BUILDER_TOKEN", "t".repeat(32));
vi.stubEnv("STAGING_URL", "https://staging.example.com");
vi.stubEnv("SITES_URL", "https://sites.example.com");
vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.origin !== BUILDER) throw new Error(`Unexpected request to ${url.origin}`);
  if (builder.down) throw new TypeError("fetch failed");
  const [, slug, rest] = /^\/v1\/sites\/([^/]+)\/(.*)$/.exec(url.pathname)!;
  if (rest === "staging" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    builder.posts.push({ slug, body });
    builder.builds.set(body.buildId, { status: "queued" });
    return Response.json({ id: body.buildId, status: "queued" }, { status: 202 });
  }
  if (rest === "staging" && init?.method === "DELETE") {
    builder.drops.push(slug);
    return Response.json({ ok: true });
  }
  if (rest.startsWith("builds/")) {
    const id = rest.slice("builds/".length);
    const build = builder.builds.get(id);
    return build ? Response.json({ id, slug, log: "", ...build }) : Response.json({ error: "No such build" }, { status: 404 });
  }
  builder.files.push(`${slug}/${rest}`);
  if (!builder.built) return Response.json({ error: "Nothing built yet" }, { status: 404 });
  const type = { "files/staging/film.mp4": "video/mp4", "files/staging/": "text/html; charset=utf-8" }[rest];
  if (!type) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } });
  return new Response(type === "video/mp4" ? "0123456789" : `<html><body>${slug}</body></html>`, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=99", "X-Canopy-Build": builder.serving } });
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const { GET, POST } = await import("./[[...path]]/route");

const HOST = "staging.example.com";
const call = (handler: typeof GET, path: string[], { host = HOST, token, headers = {} }: { host?: string; token?: string; headers?: Record<string, string> } = {}) =>
  handler(
    new NextRequest(`https://${host}/${path.join("/")}`, { method: handler === GET ? "GET" : "POST", headers: { host, ...(token && { cookie: `canopy_staging=${token}` }), ...headers } }),
    { params: Promise.resolve({ path }) },
  );
const get = (path: string[], opts?: Parameters<typeof call>[2]) => call(GET, path, opts);

async function site(slug: string) {
  const { account } = await createAccount({ planCode: "SITES" });
  const row = await createSite(account.id, { slug });
  return prisma.site.update({ where: { id: row.id }, data: { repoUrl: "https://github.com/example/site.git" } });
}
/** A site with staging on and its first build done. */
async function staged(slug = "bakery") {
  const { id } = await site(slug);
  const { buildId, token } = await turnOnStaging(id, "staging");
  builder.builds.set(buildId, { status: "succeeded", baseCommit: "a".repeat(40), finishedAt: "2026-12-01T10:00:00.000Z" });
  await getStaging(id);
  builder.serving = buildId;
  return { id, token, buildId };
}

beforeEach(async () => {
  await resetDatabase();
  Object.assign(builder, { down: false, built: true, posts: [], drops: [], files: [], serving: "", builds: new Map() });
});

describe("a site's staging", () => {
  it("builds the branch, and shows the build once it succeeds", async () => {
    const { id } = await site("bakery");
    const row = await turnOnStaging(id, " redesign ");
    expect(builder.posts).toEqual([{ slug: "bakery", body: expect.objectContaining({ branch: "redesign", buildId: row.buildId, repoUrl: "https://github.com/example/site.git" }) }]);
    expect(row).toMatchObject({ buildStatus: "QUEUED", shownBuildId: null });
    expect(stagingLink(row.token)).toMatch(/^https:\/\/staging\.example\.com\/_staging\/open\/[A-Za-z0-9_-]{43}$/);
    builder.builds.set(row.buildId, { status: "succeeded", baseCommit: "a".repeat(40) });
    expect(await getStaging(id)).toMatchObject({ buildStatus: "SUCCEEDED", shownBuildId: row.buildId, shownCommit: "a".repeat(40) });
  });

  it("keeps showing the last good build when an update fails", async () => {
    const { id, token } = await staged();
    const before = await getStaging(id);
    const { buildId } = await updateStaging(id);
    builder.builds.set(buildId, { status: "failed", error: "Build failed", log: "boom" });
    expect(await getStaging(id)).toMatchObject({ token, buildStatus: "FAILED", buildError: "Build failed", buildLog: "boom", shownBuildId: before!.shownBuildId });
  });

  it("is a failed build, with the reason, when the builder can't be reached or has lost it", async () => {
    const { id } = await site("bakery");
    builder.down = true;
    expect(await turnOnStaging(id, "staging")).toMatchObject({ buildStatus: "FAILED", buildError: expect.any(String) });
    builder.down = false;
    await updateStaging(id);
    builder.builds.clear();
    expect(await getStaging(id)).toMatchObject({ buildStatus: "FAILED", buildError: expect.stringContaining("lost") });
  });

  it("refuses a second one, a bad branch, a site with no repository, and an environment with no staging host", async () => {
    const { id } = await staged();
    await expect(turnOnStaging(id, "staging")).rejects.toThrow(StagingError);
    const other = await site("cafe");
    for (const branch of ["", "--upload-pack=x", "a..b"]) await expect(turnOnStaging(other.id, branch)).rejects.toThrow(StagingError);
    for (const url of ["", "https://sites.example.com", "nonsense"]) {
      vi.stubEnv("STAGING_URL", url);
      expect(stagingLink("x")).toBeNull();
      await expect(turnOnStaging(other.id, "staging")).rejects.toThrow(/isn't configured/);
    }
    vi.stubEnv("STAGING_URL", "https://staging.example.com");
    await prisma.site.update({ where: { id: other.id }, data: { repoUrl: null } });
    await expect(turnOnStaging(other.id, "staging")).rejects.toThrow(/repository/);
    expect(await prisma.siteStaging.count()).toBe(1);
  });
});

describe("the staging host's handler", () => {
  it("opens a link into a cookie, and serves that link's site and no other", async () => {
    const [bakery, cafe] = [await staged("bakery"), await staged("cafe")];
    const opened = await get(["_staging", "open", bakery.token]);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe("/");
    expect(opened.headers.get("set-cookie")).toBe(`canopy_staging=${bakery.token}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`);
    expect(await (await get([], { token: bakery.token })).text()).toContain("bakery");
    expect(await (await get([], { token: cafe.token })).text()).toContain("cafe");
  });

  it("names no site to anyone without a working link", async () => {
    const { id, token } = await staged();
    const refused = async (res: Response) => {
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(html).toContain("Ask Canopy for a new one");
      expect(html).not.toContain("bakery");
      expect(res.headers.get("set-cookie")).toBeNull();
    };
    builder.files = [];
    await refused(await get([]));
    await refused(await get([], { token: "x".repeat(43) }));
    await refused(await get(["_staging", "open", "x".repeat(43)]));
    await refused(await get(["_staging", "open", id]));

    await replaceStagingLink(id);
    await refused(await get([], { token }));
    await refused(await get(["_staging", "open", token]));

    const { token: fresh } = (await getStaging(id))!;
    expect((await get([], { token: fresh })).status).toBe(200);
    builder.files = [];
    await turnOffStaging(id);
    expect(builder.drops).toContain("bakery");
    await refused(await get([], { token: fresh }));
    expect(builder.files).toEqual([]);
  });

  it("is off at once when the builder can't be told", async () => {
    const { id, token } = await staged();
    builder.down = true;
    vi.spyOn(console, "warn").mockImplementationOnce(() => undefined);
    await turnOffStaging(id);
    expect((await get([], { token })).status).toBe(404);
  });

  it("says never stored, never indexed, and no referrer on every answer", async () => {
    const { token } = await staged();
    const answers = [
      await get([]),
      await get([], { token }),
      await get(["missing"], { token }),
      await get(["..", "x"], { token }),
      await get(["robots.txt"]),
      await get(["film.mp4"], { token }),
      await get(["_staging", "open", token]),
      await call(POST, [], { token }),
    ];
    builder.built = false;
    answers.push(await get([], { token }));
    builder.down = true;
    answers.push(await get([], { token }));
    expect(answers.map((r) => r.status)).toEqual([404, 200, 404, 404, 200, 200, 302, 405, 404, 502]);
    for (const res of answers) {
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });

  it("disallows every robot, link or no link, whatever the site's own robots.txt says", async () => {
    const { token } = await staged();
    for (const opts of [{}, { token }]) expect(await (await get(["robots.txt"], opts)).text()).toBe("User-agent: *\nDisallow: /\n");
  });

  it("is a 404 on any other host, asked for by its own path", async () => {
    const { token } = await staged();
    builder.files = [];
    for (const host of ["sites.example.com", "forms.example.com", "localhost"]) {
      for (const res of [
        await get([], { host, token }),
        await get(["_staging", "open", token], { host }),
        await get([], { host, token, headers: { "x-forwarded-host": HOST } }),
        await call(POST, [], { host, token }),
      ]) {
        expect(res.status).toBe(404);
        expect(await res.text()).toBe("Not found");
      }
    }
    expect(builder.files).toEqual([]);
  });

  it("asks the builder for nothing outside the site's staged files", async () => {
    const { token } = await staged();
    builder.files = [];
    for (const path of [["..", "..", "status"], ["%2e%2e", "current", "index.html"], ["a/b"], ["a\0"]]) {
      expect((await get(path, { token })).status).toBe(404);
    }
    expect((await get(["sw.js"], { token, headers: { "service-worker": "script" } })).status).toBe(404);
    expect(builder.files).toEqual([]);
  });

  it("sends a film by the part asked for", async () => {
    const { token } = await staged();
    const part = await get(["film.mp4"], { token, headers: { range: "bytes=2-4" } });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(await part.text()).toBe("234");
  });
});

describe("the bar", () => {
  it("is on every page with its site's name, escaped, the version shown, and where its buttons lead, and its script needs no link", async () => {
    const { id, token } = await staged();
    await prisma.site.update({ where: { id }, data: { name: `"Fern" & <b>Fig</b>` } });
    const html = await (await get([], { token })).text();
    expect(html).toContain(
      `<script src="/_staging/bar.js" data-site="&quot;Fern&quot; &amp; &lt;b>Fig&lt;/b>" data-commit="${"a".repeat(40)}" data-answers="https://sites.example.com/auth/back?to=/staging/${id}/" data-approved-by="" defer></script></body>`,
    );
    const script = await get(["_staging", "bar.js"]);
    expect(script.headers.get("content-type")).toContain("text/javascript");
    const source = await script.text();
    expect(() => new Function(source)).not.toThrow();
    expect(source).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|fetch/);
  });

  it("says who approved the version shown, on every page, until the next version", async () => {
    const { id, token } = await staged();
    const { user } = await createAccount();
    const approve = (stagedCommit: string | null) =>
      prisma.helpRequest.create({ data: { siteId: id, message: "", summary: "Approved", status: "OPEN", sentAt: new Date(), stagingKind: "APPROVAL", stagedCommit, createdByUserId: user.id } });
    const approvedBy = async () => /data-approved-by="([^"]*)"/.exec(await (await get([], { token })).text())![1];
    await approve(null);
    expect(await approvedBy()).toBe("");
    await approve("a".repeat(40));
    expect(await approvedBy()).toBe(user.email);
    await prisma.user.update({ where: { id: user.id }, data: { name: 'Ana "B"' } });
    expect(await approvedBy()).toBe("Ana &quot;B&quot;");
    const { buildId: next } = await updateStaging(id);
    builder.builds.set(next, { status: "succeeded", baseCommit: "b".repeat(40) });
    builder.serving = next;
    expect(await approvedBy()).toBe("");
  });

  it("comes back to the page it was left from, and never off the host", async () => {
    const { token } = await staged();
    const openAt = async (page: string) =>
      (await GET(new NextRequest(`https://${HOST}/_staging/open/${token}?page=${encodeURIComponent(page)}`, { headers: { host: HOST } }), { params: Promise.resolve({ path: ["_staging", "open", token] }) })).headers.get("location");
    expect(await openAt("/services/")).toBe("/services/");
    for (const page of ["//evil.example", "/..//evil.example", "https://evil.example"]) expect(await openAt(page)).toBe("/");
  });

  it("has nothing to post to", async () => {
    const { token } = await staged();
    expect((await call(POST, ["_staging", "feedback"], { token, headers: { origin: `https://${HOST}` } })).status).toBe(405);
  });
});
