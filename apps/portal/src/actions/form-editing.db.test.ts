import { beforeEach, expect, it, vi } from "vitest";
import type { AddressOp, SiteForm } from "@canopy/site-contract";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createMember, createSite, resetDatabase } from "../../test/db";
import { resetRequest, signInAs } from "../../test/next-request";

vi.mock("next/headers", () => import("../../test/next-request"));

const OWN: SiteForm = {
  id: "ride",
  title: "Group ride",
  questions: [
    { id: "name", type: "name", label: "Name", required: true },
    { id: "pace", type: "choose-one", label: "Pace", choices: ["Easy", "Fast"] },
  ],
};
const CONTACT: SiteForm = { ...structuredClone(OWN), id: "contact", title: "Contact us", madeByCanopy: true };

// The builder is another service; stand in for it. Prisma is real.
vi.mock("@/lib/builder-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client")),
  builderConfigured: () => true,
  fetchContent: vi.fn(async () => ({ commit: "a".repeat(40), content: { forms: structuredClone([OWN, CONTACT]) }, guide: null, contractVersion: null })),
  requestPreview: vi.fn(async (_site, buildId: string) => ({ id: buildId, status: "queued" })),
}));

const { saveForm, saveFormEmails } = await import("./site-editor");
const { formOps } = await import("@/lib/site-forms/editing");

async function owner() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const site = await createSite(account.id);
  await prisma.site.update({ where: { id: site.id }, data: { repoUrl: "https://github.com/example/site" } });
  await signInAs(user.id);
  return { account, siteId: site.id };
}
const save = (siteId: string, was: SiteForm, now: SiteForm) => saveForm({ siteId, formId: was.id, ops: formOps(was, now) });

beforeEach(async () => {
  resetRequest();
  resetRateLimits();
  await resetDatabase();
});

it("saves an owner's form to the draft and says how it now stands", async () => {
  const { siteId } = await owner();
  const now: SiteForm = {
    ...OWN,
    title: "Sunday ride",
    closesOn: "2099-06-01",
    questions: [{ id: "bike", type: "short-text", label: "Your bike" }, { ...OWN.questions[1], label: "How fast?", choices: ["Easy", "Fast", "Any"] }, OWN.questions[0]],
  };
  expect(await save(siteId, OWN, now)).toMatchObject({ success: true, form: now, buildError: null });
  expect(await prisma.changeSet.findFirstOrThrow()).toMatchObject({ version: 1, source: "EDITOR" });

  // Back to as published: there is nothing left to publish.
  expect(await save(siteId, now, OWN)).toMatchObject({ success: true, form: OWN });
  expect(await prisma.changeSet.findFirstOrThrow()).toMatchObject({ status: "DISCARDED" });
});

it("takes new wording for a form Canopy built, and nothing else", async () => {
  const { siteId } = await owner();
  const worded = { ...CONTACT, questions: [CONTACT.questions[0], { ...CONTACT.questions[1], label: "Speed", choices: ["Slow", "Fast"] }] };
  expect(await save(siteId, CONTACT, worded)).toMatchObject({ success: true, form: worded });
  for (const now of [{ ...worded, places: 5 }, { ...worded, questions: worded.questions.slice(1) }]) {
    expect(await save(siteId, worded, now)).toHaveProperty("error");
  }
});

it("names the question the rules turn away", async () => {
  const { siteId } = await owner();
  const result = await save(siteId, OWN, { ...OWN, questions: [...OWN.questions, { id: "pin", type: "short-text", label: "Your password" }] });
  expect(result).toMatchObject({ issues: [{ address: "forms/ride/questions/pin" }] });
});

it("reaches only the form it names, and waits while someone else has the draft", async () => {
  const { account, siteId } = await owner();
  const elsewhere: AddressOp[] = [{ op: "replace", address: "forms/contact/title", value: "Hello" }];
  expect(await saveForm({ siteId, formId: "ride", ops: elsewhere })).toHaveProperty("error");
  expect(await prisma.changeSet.count()).toBe(0);

  expect(await save(siteId, OWN, { ...OWN, title: "Mine" })).toHaveProperty("success");
  await signInAs((await createMember(account.id)).id);
  expect(await save(siteId, OWN, { ...OWN, title: "Theirs" })).toHaveProperty("heldBy");
});

it("saves who a form emails at once, with no change to publish, and says who hasn't confirmed", async () => {
  const { account, siteId } = await owner();
  const settings = { emailNotificationsEnabled: true, emailIncludeResponses: false, notifyEmails: [" Pat@Shop.example ", "pat@shop.example"] };
  expect(await saveFormEmails({ formId: "ride", ...settings })).toMatchObject({
    success: true,
    emails: { settings: { ...settings, notifyEmails: ["pat@shop.example"] }, people: [{ email: "pat@shop.example", confirmed: false }] },
  });
  expect(await prisma.changeSet.count()).toBe(0);

  // Off keeps the list for when it goes back on.
  await saveFormEmails({ formId: "ride", ...settings, notifyEmails: ["pat@shop.example"], emailNotificationsEnabled: false });
  expect(await prisma.form.findUniqueOrThrow({ where: { siteId_key: { siteId, key: "ride" } } })).toMatchObject({
    accountId: account.id,
    emailNotificationsEnabled: false,
    notifyEmails: ["pat@shop.example"],
  });
  expect(await saveFormEmails({ formId: "ride", ...settings, notifyEmails: ["nope"] })).toHaveProperty("error");
  expect(await saveFormEmails({ formId: "not-a-form", ...settings })).toHaveProperty("error");
});
