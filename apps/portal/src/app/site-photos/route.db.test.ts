import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { photoSrc } from "@/lib/site-media/upload";
import { createAccount, createMember, createSite, resetDatabase } from "../../../test/db";
import { resetRequest, signInAs } from "../../../test/next-request";

vi.mock("next/headers", () => import("../../../test/next-request"));

const { GET } = await import("./route");

const REPO_PHOTO = "images/gallery/front-window.jpg";
const picture = (width: number, height: number, background: string) => sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();

/** The builder is another service: what it was asked, and the one image its repo has. */
let asked: URL[] = [];
let answer: () => Promise<Response>;

beforeEach(async () => {
  resetRequest();
  await resetDatabase();
  asked = [];
  const red = await picture(1200, 900, "#f00");
  answer = async () => new Response(new Uint8Array(red));
  vi.stubEnv("BUILDER_URL", "http://builder.test");
  vi.stubEnv("BUILDER_TOKEN", "a-token");
  vi.stubGlobal("fetch", async (input: URL) => {
    asked.push(new URL(input));
    return asked.at(-1)!.pathname.endsWith(REPO_PHOTO) ? answer() : new Response("{}", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function siteAccount(planCode = "SITES") {
  const { account, user } = await createAccount({ planCode });
  const { id } = await createSite(account.id);
  const site = await prisma.site.update({ where: { id }, data: { repoUrl: "https://github.com/example/site" } });
  return { account, user, site };
}

const get = (siteId: string, path: string, size?: "large") =>
  GET(new Request(new URL(photoSrc({ id: siteId, commit: "a".repeat(40) }, path, size), "https://sites.example.com")));

async function shown(res: Response) {
  expect(res.status).toBe(200);
  const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, color: data[0] > 200 ? "red" : data[2] > 200 ? "blue" : "other" };
}

describe("GET /site-photos", () => {
  it("shows anyone on the account a small copy of a published photo, kept out of any shared cache", async () => {
    const { account, user, site } = await siteAccount();
    const member = await createMember(account.id);
    for (const id of [user.id, member.id]) {
      resetRequest();
      await signInAs(id);
      const res = await get(site.id, REPO_PHOTO);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(res.headers.get("cache-control")).toMatch(/^private/);
      expect(await shown(res)).toEqual({ width: 480, height: 360, color: "red" });
    }
    expect(asked[0].pathname).toBe(`/v1/sites/${site.slug}/assets/${REPO_PHOTO}`);
    expect(asked[0].searchParams.get("branch")).toBe(site.defaultBranch);
  });

  it("says the size the site keeps a photo at, whatever the size of the copy", async () => {
    const { user, site } = await siteAccount();
    await signInAs(user.id);
    expect((await get(site.id, REPO_PHOTO, "large")).headers.get("x-photo-size")).toBe("1200x900");
    // On its side by its orientation, and larger than a photo that went through preflight.
    const sideways = await sharp({ create: { width: 4800, height: 3000, channels: 3, background: "#f00" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    answer = async () => new Response(new Uint8Array(sideways));
    const res = await get(site.id, REPO_PHOTO, "large");
    expect(res.headers.get("x-photo-size")).toBe("1500x2400");
    expect(await shown(res)).toMatchObject({ width: 1000, height: 1600 });
  });

  it("shows a staged photo before it is published, and never another site's", async () => {
    const { user, site } = await siteAccount();
    const other = await siteAccount();
    const path = "images/gallery/new-0a1b2c3d.jpg";
    const bytes = new Uint8Array(await picture(900, 1200, "#00f"));
    await prisma.siteMedia.create({ data: { siteId: site.id, sha256: "0".repeat(64), bytes, format: "jpeg", width: 900, height: 1200, name: "new.jpg", path } });

    await signInAs(user.id);
    expect(await shown(await get(site.id, path))).toEqual({ width: 360, height: 480, color: "blue" });
    // Large enough to look at on its own: this one is shown as big as it is.
    expect(await shown(await get(site.id, path, "large"))).toEqual({ width: 900, height: 1200, color: "blue" });
    expect(asked).toEqual([]);

    resetRequest();
    await signInAs(other.user.id);
    expect((await get(other.site.id, path)).status).toBe(404);
  });

  it("gives another account's session, one with no Sites, and nobody at all nothing", async () => {
    const { site } = await siteAccount();
    expect((await get(site.id, REPO_PHOTO)).status).toBe(401);

    const other = await siteAccount();
    await signInAs(other.user.id);
    const refused = await get(site.id, REPO_PHOTO);
    expect(refused.status).toBe(404);
    expect(refused.headers.get("cache-control")).toBe("no-store");

    resetRequest();
    const forms = await siteAccount("FREE");
    await signInAs(forms.user.id);
    expect((await get(forms.site.id, REPO_PHOTO)).status).toBe(404);
    expect(asked).toEqual([]);
  });

  it("refuses a path outside src/assets, or to anything but an image, without asking the builder", async () => {
    const { user, site } = await siteAccount();
    await signInAs(user.id);
    for (const path of ["", `../../${REPO_PHOTO}`, `images/../../${REPO_PHOTO}`, `/${REPO_PHOTO}`, `%2e%2e/${REPO_PHOTO}`, "notes.txt", "images/logo.svg"]) {
      expect((await get(site.id, path)).status, path).toBe(404);
    }
    expect(asked).toEqual([]);
  });

  it("answers for a photo the repo doesn't have, a file that is no image, and a builder that fails", async () => {
    const { user, site } = await siteAccount();
    await signInAs(user.id);
    expect((await get(site.id, "images/gallery/gone.jpg")).status).toBe(404);

    answer = async () => new Response("not an image");
    expect((await get(site.id, REPO_PHOTO)).status).toBe(404);

    vi.spyOn(console, "error").mockImplementation(() => {});
    answer = async () => new Response("{}", { status: 500 });
    const failed = await get(site.id, REPO_PHOTO);
    expect(failed.status).toBe(502);
    expect(failed.headers.get("cache-control")).toBe("no-store");
  });
});
