import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createSite, resetDatabase } from "../../test/db";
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
const { addListItem, moveListItem, removeListItem } = await import("./site-editor");

const TEAM = [
  { id: "ana", name: "Ana", role: "Mechanic", photo: "images/team/ana.jpg" },
  { id: "bo", name: "Bo", role: "Mechanic", photo: "images/team/bo.jpg" },
];
const CARDS = "pages/home/sections/work/cards";
const PAGES = [
  {
    id: "home",
    path: "/",
    title: "Home",
    description: "A bike shop.",
    sections: [{ id: "work", cards: [{ id: "truing", title: "Wheel truing", image: { src: "images/work/truing.jpg", alt: "A wheel" } }] }],
  },
];

async function owner() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const site = await createSite(account.id);
  await prisma.site.update({ where: { id: site.id }, data: { repoUrl: "https://github.com/example/site" } });
  await signInAs(user.id);
  const upload = async (width = 1600) => {
    const bytes = await sharp({ create: { width, height: width, channels: 3, background: { r: 40, g: 80, b: 120 } } }).jpeg().toBuffer();
    return (await uploadMedia({ accountId: account.id, userId: user.id, source: "EDITOR" }, { bytes, name: "IMG_1.JPG" })).id;
  };
  return { account, user, site, siteId: site.id, upload };
}

const ops = async () => (await prisma.changeSet.findFirstOrThrow()).ops as Array<Record<string, unknown>>;
const drafts = () => prisma.changeSet.count();

beforeEach(async () => {
  resetRequest();
  resetRateLimits();
  await resetDatabase();
  builder.content = { team: structuredClone(TEAM), pages: structuredClone(PAGES) };
  builder.guide = null;
  writeAltText.mockReset();
  writeAltText.mockResolvedValue("A bike on a stand");
});

describe("addListItem", () => {
  it("adds the item at the end, its id from its text, on one line, and keeps only what the list's items hold", async () => {
    const { siteId, upload } = await owner();
    const photo = await upload();
    const values = { name: "  Cy\n Lee ", role: "Mechanic", photo, bio: "No one here has a bio", id: "mine", group: "Staff" };
    const result = await addListItem({ siteId, list: "team", values });
    expect(result).toMatchObject({ success: true, id: "cy-lee", buildError: null });
    const [op] = await ops();
    expect(op).toMatchObject({ op: "add", address: "team", value: { id: "cy-lee", name: "Cy Lee", role: "Mechanic" } });
    expect(Object.keys(op.value as object)).toEqual(["id", "name", "role", "photo"]);
    expect((op.value as { photo: string }).photo).toMatch(/^images\/team\/.*\.jpg$/);
    expect(writeAltText).not.toHaveBeenCalled();
  });

  it("writes alt text for an image that has some, and adds nothing when none was written", async () => {
    const { siteId, upload } = await owner();
    const values = { title: "Tune-up", "image/src": await upload() };
    writeAltText.mockResolvedValueOnce(null);
    expect(await addListItem({ siteId, list: CARDS, values })).toMatchObject({ error: "That photo wasn't added. Try again." });
    expect(await drafts()).toBe(0);
    expect(await addListItem({ siteId, list: CARDS, values })).toMatchObject({ success: true, id: "tune-up" });
    expect((await ops())[0].value).toMatchObject({ title: "Tune-up", image: { alt: "A bike on a stand" } });
  });

  it("asks before it uses a low resolution photo", async () => {
    const { siteId, upload } = await owner();
    const input = { siteId, list: CARDS, values: { title: "Tune-up", "image/src": await upload(900) } };
    expect(await addListItem(input)).toMatchObject({ lowResolution: true });
    expect(await drafts()).toBe(0);
    expect(await addListItem({ ...input, allowLowResolution: true })).toMatchObject({ success: true });
  });

  it("refuses a full list, a fixed one, one that isn't there, and another account's site", async () => {
    const mine = await owner();
    const values = { name: "Cy", role: "Mechanic" };
    builder.guide = "---\ncounts:\n  team: 1-2\n---\n";
    expect(await addListItem({ siteId: mine.siteId, list: "team", values })).toMatchObject({ issues: [{ message: "Team: at most 2 on this site" }] });
    builder.guide = null;
    expect(await addListItem({ siteId: mine.siteId, list: "reviews", values })).toMatchObject({ error: expect.stringContaining("can't be added here") });
    await prisma.site.update({ where: { id: mine.siteId }, data: { fixedLists: ["team"] } });
    expect(await addListItem({ siteId: mine.siteId, list: "team", values })).toMatchObject({ error: expect.stringContaining("can't be added here") });
    await owner();
    expect(await addListItem({ siteId: mine.siteId, list: "team", values })).toHaveProperty("error");
    expect(await drafts()).toBe(0);
  });
});

describe("moveListItem and removeListItem", () => {
  it("move an item before another or to the end, and take one off", async () => {
    const { siteId } = await owner();
    expect(await moveListItem({ siteId, list: "team", id: "bo", before: "ana" })).toMatchObject({ success: true });
    expect(await ops()).toMatchObject([{ op: "move", address: "team/bo", before: "ana" }]);
    // Back where it was: the draft goes.
    expect(await moveListItem({ siteId, list: "team", id: "bo", before: null })).toMatchObject({ success: true, changeSetId: null });
    expect(await removeListItem({ siteId, list: "team", id: "ana" })).toMatchObject({ success: true });
    expect(await prisma.changeSet.findFirstOrThrow({ where: { status: "DRAFT" } })).toMatchObject({ ops: [{ op: "remove", address: "team/ana" }] });
  });

  it("are refused at the list's fewest, on a fixed list, and on another account's site", async () => {
    const mine = await owner();
    builder.guide = "---\ncounts:\n  team: 2-6\n---\n";
    const ana = { siteId: mine.siteId, list: "team", id: "ana" };
    expect(await removeListItem(ana)).toMatchObject({ issues: [{ message: "Team: at least 2 on this site" }] });
    await prisma.site.update({ where: { id: mine.siteId }, data: { fixedLists: ["team"] } });
    expect(await moveListItem({ ...ana, before: null })).toMatchObject({ error: expect.stringContaining("only Canopy adds, removes, or reorders") });
    await owner();
    expect(await moveListItem({ ...ana, before: null })).toHaveProperty("error");
    expect(await drafts()).toBe(0);
  });
});
