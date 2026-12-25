import { beforeEach, expect, it, vi } from "vitest";
import type { SiteForm } from "@canopy/site-contract";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { copySiteForms } from "@/lib/site-forms/copy";
import { createAccount, createSite, resetDatabase } from "../../test/db";
import { resetRequest, signInAs } from "../../test/next-request";

vi.mock("next/headers", () => import("../../test/next-request"));

const question = { id: "name", type: "name" as const, label: "Name", required: true };
const RIDE: SiteForm = {
  id: "ride",
  title: "Group ride",
  description: "Every Sunday.",
  thanks: "See you there.",
  closesOn: "2099-06-01",
  places: 20,
  questions: [question, { id: "pace", type: "choose-one", label: "Pace", help: "Be honest.", choices: ["Easy", "Fast"] }],
};
const WAITLIST: SiteForm = { id: "waitlist", title: "Waitlist", questions: [question] };
const CONTACT: SiteForm = { id: "contact", title: "Contact us", madeByCanopy: true, questions: [question] };

/** What the site has published. */
const site = vi.hoisted(() => ({ forms: [] as unknown[] }));
vi.mock("@/lib/builder-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client")),
  builderConfigured: () => true,
  fetchContent: vi.fn(async () => ({ commit: "a".repeat(40), content: { forms: structuredClone(site.forms) }, guide: null, contractVersion: null })),
  requestPreview: vi.fn(async (_site, buildId: string) => ({ id: buildId, status: "queued" })),
}));

const { deleteSiteForm, putBackSiteForm, saveForm } = await import("./site-editor");
const { deleteForm } = await import("./forms");
const { siteFormsTab } = await import("@/lib/site-forms/tab");
const { getDraftView, saveDraft } = await import("@/lib/site-tools");

async function owner() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const { id: siteId } = await createSite(account.id);
  await prisma.site.update({ where: { id: siteId }, data: { repoUrl: "https://github.com/example/site" } });
  await signInAs(user.id);
  const draft = async () => (await getDraftView(account.id, siteId)).content.forms as SiteForm[];
  return { account, user, siteId, draft };
}
async function publish(accountId: string, forms: SiteForm[]) {
  site.forms = forms;
  const row = await prisma.site.findFirstOrThrow({ where: { accountId }, include: { account: true } });
  await copySiteForms(row, { forms } as never);
}

beforeEach(async () => {
  resetRequest();
  resetRateLimits();
  await resetDatabase();
  site.forms = [RIDE, WAITLIST, CONTACT];
});

it("takes a live form out of the draft, edits and all, and Undo puts back exactly what was there", async () => {
  const { siteId, draft } = await owner();
  await saveForm({ siteId, formId: "ride", ops: [{ op: "replace", address: "forms/ride/title", value: "Sunday ride" }] });
  const before = await draft();

  const gone = await deleteSiteForm({ siteId, formId: "ride" });
  if (!("removed" in gone)) throw new Error(gone.error);
  expect((await draft()).map((f) => f.id)).toEqual(["waitlist", "contact"]);

  expect(await putBackSiteForm({ siteId, formId: "ride", removed: gone.removed })).toEqual({ success: true });
  expect(await draft()).toEqual(before);
  expect(await putBackSiteForm({ siteId, formId: "ride" })).toHaveProperty("error", "This form is already on your site.");
});

it("takes a form that was never published out of the draft, and Undo puts it back as it was", async () => {
  const { account, user, siteId, draft } = await owner();
  site.forms = [WAITLIST, CONTACT];
  await saveDraft({ accountId: account.id, userId: user.id, source: "EDITOR" }, siteId, { ops: [{ op: "add", address: "forms", value: RIDE, before: "contact" }] });
  const before = await draft();
  const gone = await deleteSiteForm({ siteId, formId: "ride" });
  if (!("removed" in gone)) throw new Error(gone.error);
  // Nothing else was changed, so there is nothing left to publish.
  expect(await prisma.changeSet.count({ where: { status: { in: ["DRAFT", "PREVIEWED"] } } })).toBe(0);
  await putBackSiteForm({ siteId, formId: "ride", removed: gone.removed });
  expect(await draft()).toEqual(before);
});

it("undoes from the card what is still on the site, leaving nothing to publish", async () => {
  const { siteId, draft } = await owner();
  await deleteSiteForm({ siteId, formId: "ride" });
  await putBackSiteForm({ siteId, formId: "ride" });
  expect((await draft()).map((f) => f.id)).toEqual(["ride", "waitlist", "contact"]);
  expect(await prisma.changeSet.count({ where: { status: { in: ["DRAFT", "PREVIEWED"] } } })).toBe(0);
});

it("puts back a form that has left the site as it last was, on the row that kept its submissions", async () => {
  const { account, siteId, draft } = await owner();
  await publish(account.id, [RIDE, WAITLIST, CONTACT]);
  const row = await prisma.form.findUniqueOrThrow({ where: { siteId_key: { siteId, key: "ride" } } });
  await prisma.submission.create({ data: { formId: row.id, data: { name: "Pat" }, meta: {} } });
  await publish(account.id, [WAITLIST, CONTACT]);
  expect((await prisma.form.findUniqueOrThrow({ where: { id: row.id } })).published).toBe(false);

  expect(await putBackSiteForm({ siteId, formId: "ride" })).toEqual({ success: true });
  expect((await draft()).find((f) => f.id === "ride")).toEqual(RIDE);
  expect((await siteFormsTab(account.id))?.drafts.map((d) => d.id)).toEqual(["ride"]);

  await publish(account.id, await draft());
  expect(await prisma.form.findUniqueOrThrow({ where: { siteId_key: { siteId, key: "ride" } }, include: { _count: { select: { submissions: true } } } })).toMatchObject({
    id: row.id,
    published: true,
    _count: { submissions: 1 },
  });
});

it("says so when the site has as many open forms as it can", async () => {
  const { account, siteId } = await owner();
  await publish(account.id, [RIDE, CONTACT]);
  await publish(account.id, [CONTACT, ...Array.from({ length: 9 }, (_, i) => ({ ...WAITLIST, id: `list-${i}`, title: `List ${i}` }))]);
  expect(await putBackSiteForm({ siteId, formId: "ride" })).toHaveProperty("error", "A site can have 10 open forms at most. Remove one that is finished with first.");
});

it("refuses a form Canopy built, one that isn't the account's, and adding one marked as Canopy's", async () => {
  const mine = await owner();
  expect(await deleteSiteForm({ siteId: mine.siteId, formId: "contact" })).toHaveProperty("error", "Canopy built this form into your site, so taking it off is Canopy's to do.");
  expect(await saveForm({ siteId: mine.siteId, formId: "contact", ops: [{ op: "remove", address: "forms/contact" }] })).toHaveProperty("error");
  expect(await putBackSiteForm({ siteId: mine.siteId, formId: "extra", removed: { form: { ...CONTACT, id: "extra" }, before: null } })).toHaveProperty("error");

  await publish(mine.account.id, [RIDE, CONTACT]);
  const row = await prisma.form.findUniqueOrThrow({ where: { siteId_key: { siteId: mine.siteId, key: "ride" } } });
  // The Forms builder's delete takes the submissions with it, so it never reaches a site's form.
  await expect(deleteForm(row.id)).rejects.toThrow();

  await owner();
  expect(await deleteSiteForm({ siteId: mine.siteId, formId: "ride" })).toHaveProperty("error");
  expect(await putBackSiteForm({ siteId: mine.siteId, formId: "ride" })).toHaveProperty("error");
  await expect(deleteForm(row.id)).rejects.toThrow();
  expect(await prisma.changeSet.count()).toBe(0);
});
