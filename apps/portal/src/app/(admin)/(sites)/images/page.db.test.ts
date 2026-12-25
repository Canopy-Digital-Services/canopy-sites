import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createAccount, createSite, resetDatabase } from "../../../../../test/db";
import { resetRequest, signInAs } from "../../../../../test/next-request";

vi.mock("next/headers", () => import("../../../../../test/next-request"));

// The builder is another service; stand in for it. Prisma is real.
const fetchContent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/builder-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client")),
  builderConfigured: () => true,
  fetchContent,
}));

const { BuilderError } = await import("@/lib/builder-client");
const { accountHasGallery } = await import("@/lib/site-tools");
const { NotLiveYet } = await import("@/components/sites/not-live-yet");
const { default: ImagesPage } = await import("./page");

const GALLERY = [{ id: "shop", src: "images/gallery/shop.jpg", alt: "The shop" }];
const reads = (content: Record<string, unknown>) => async () => ({ commit: "a".repeat(40), content, guide: null, contractVersion: null });

async function owner(productionHostnames = ["bakery.example"]) {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const site = await createSite(account.id, { productionHostnames });
  await prisma.site.update({ where: { id: site.id }, data: { repoUrl: "https://github.com/example/site" } });
  await signInAs(user.id);
  return account.id;
}

beforeEach(async () => {
  resetRequest();
  await resetDatabase();
  fetchContent.mockReset();
});

describe("the Images page", () => {
  it("is there for a site with a gallery, one with no photos in it included", async () => {
    await owner();
    for (const gallery of [GALLERY, []]) {
      fetchContent.mockImplementation(reads({ gallery }));
      await expect(ImagesPage()).resolves.toBeTruthy();
    }
  });

  it("offers no editing to a site that isn't live, whose edits couldn't be previewed or published", async () => {
    fetchContent.mockImplementation(reads({ gallery: GALLERY }));
    await owner();
    expect((await ImagesPage()).type).not.toBe(NotLiveYet);
    resetRequest();
    await owner([]);
    expect((await ImagesPage()).type).toBe(NotLiveYet);
  });

  it("is a 404 for a site without one, and for an account with no site", async () => {
    await owner();
    fetchContent.mockImplementation(reads({ team: [] }));
    await expect(ImagesPage()).rejects.toMatchObject({ digest: expect.stringContaining("404") });

    resetRequest();
    const { user } = await createAccount({ planCode: "SITES" });
    await signInAs(user.id);
    await expect(ImagesPage()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });
});

describe("accountHasGallery", () => {
  it("answers from the published content, and asks the builder once", async () => {
    const accountId = await owner();
    fetchContent.mockImplementation(reads({ gallery: GALLERY }));
    expect(await accountHasGallery(accountId)).toBe(true);
    expect(await accountHasGallery(accountId)).toBe(true);
    expect(fetchContent).toHaveBeenCalledTimes(1);
  });

  it("is no for a site without a gallery, and follows the next read of the site", async () => {
    const accountId = await owner();
    fetchContent.mockImplementation(reads({}));
    expect(await accountHasGallery(accountId)).toBe(false);
    fetchContent.mockImplementation(reads({ gallery: GALLERY }));
    await ImagesPage();
    expect(await accountHasGallery(accountId)).toBe(true);
  });

  it("keeps the last answer while the builder fails", async () => {
    const accountId = await owner();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = async () => Promise.reject(new BuilderError("The site builder didn't respond."));
    fetchContent.mockImplementation(failing);
    expect(await accountHasGallery(accountId)).toBe(false);

    fetchContent.mockImplementation(reads({ gallery: GALLERY }));
    expect(await accountHasGallery(accountId)).toBe(true);
    fetchContent.mockImplementation(failing);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 60 * 60_000);
    expect(await accountHasGallery(accountId)).toBe(true);
    vi.restoreAllMocks();
  });
});
