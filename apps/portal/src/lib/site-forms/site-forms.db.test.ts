import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteForm } from "@canopy/site-contract";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createForm, createSite, resetDatabase } from "../../../test/db";

const mail = vi.hoisted(() => ({ sent: [] as Array<{ recipient: string; responses?: { label: string; value: string }[] | null }> }));
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async () => true),
  sendNewSubmissionNotification: vi.fn(async (input) => {
    mail.sent.push(input);
    return true;
  }),
}));

const { copySiteForms } = await import("./copy");
const { handleSiteForm, siteFormState } = await import("./submit");
const { siteFormFacts } = await import("./tab");
const { getUserForms } = await import("@/lib/data-access/forms");
const { formPicture } = await import("./picture");
const { deleteOldSpam } = await import("./spam");
const { sendDueEmails } = await import("@/lib/email-queue");
const { handlePublicSubmit } = await import("@/lib/public-submit");
const { NextRequest } = await import("next/server");

const CONTACT: SiteForm = {
  id: "contact",
  madeByCanopy: true,
  title: "Contact us",
  thanks: "We'll be in touch.",
  questions: [
    { id: "name", type: "name", label: "Your name", required: true },
    { id: "email", type: "email", label: "Email", required: true },
    { id: "phone", type: "phone", label: "Phone" },
    { id: "service", type: "choose-one", label: "Service", choicesFrom: "services" },
    { id: "how_can_we_help_you", type: "long-text", label: "How can we help?" },
    { id: "terms", type: "approval", label: "You may email me." },
  ],
};
const SERVICES = [{ id: "bikes", name: "Bikes", services: [{ id: "tune-up", name: "Tune-up", priceLabel: "$60" }] }];

async function siteWith(forms: SiteForm[], hostnames = ["www.shop.example", "shop.example"]) {
  const { account, user } = await createAccount({ planCode: "SITES" });
  await prisma.account.update({ where: { id: account.id }, data: { timeZone: "America/Los_Angeles" } });
  const { id } = await createSite(account.id, { productionHostnames: hostnames });
  const site = await prisma.site.findUniqueOrThrow({ where: { id }, include: { account: { select: { timeZone: true } } } });
  const publish = (next: SiteForm[]) => copySiteForms(site, { services: SERVICES, forms: next });
  await publish(forms);
  const form = (key: string) =>
    prisma.form.findUniqueOrThrow({ where: { siteId_key: { siteId: id, key } }, include: { fields: { orderBy: { order: "asc" } }, submissions: true } });
  return { account, user, site, publish, form };
}

const ANSWERS = { name: "Sam Lee", email: "Sam@Example.com", how_can_we_help_you: "My brakes squeak." };

function send(
  key: string,
  answers: Record<string, string | string[]>,
  opts: { origin?: string | null; json?: boolean; referer?: string; ip?: string } = {},
) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(answers)) for (const one of [v].flat()) body.append(k, one);
  const { origin = "https://www.shop.example" } = opts;
  return handleSiteForm(
    new Request(`https://sites.example/api/site-forms/v1/${key}`, {
      method: "POST",
      body,
      headers: {
        ...(origin ? { origin } : {}),
        ...(opts.referer ? { referer: opts.referer } : {}),
        ...(opts.json === false ? { accept: "text/html" } : { accept: "application/json" }),
        "x-forwarded-for": opts.ip ?? "203.0.113.1",
      },
    }),
    key,
  );
}

beforeEach(async () => {
  // The last test's mail, still going out, would lose its rows to the reset.
  await vi.waitFor(() => expect((globalThis as { submissionEmailSweep?: { running: boolean } }).submissionEmailSweep?.running ?? false).toBe(false));
  resetRateLimits();
  await resetDatabase();
  mail.sent = [];
});

describe("the copy of a site's forms", () => {
  it("makes a form the owner is emailed about, and changes nothing when read again", async () => {
    const { form, publish, user } = await siteWith([CONTACT]);
    const first = await form("contact");
    expect(first).toMatchObject({ name: "Contact us", published: true, type: null, notifyEmails: [user.email], emailNotificationsEnabled: true, emailIncludeResponses: true });
    expect(first.fields.map((f) => [f.name, f.type, f.required])).toEqual([
      ["name", "NAME", true],
      ["email", "EMAIL", true],
      ["phone", "PHONE", false],
      ["service", "CHOOSE_ONE", false],
      ["how_can_we_help_you", "TEXTAREA", false],
      ["terms", "APPROVAL", false],
    ]);
    expect(first.fields[3].options).toEqual({ options: [{ value: "Tune-up", label: "Tune-up" }] });

    const update = vi.spyOn(prisma.form, "update");
    const upsert = vi.spyOn(prisma.field, "upsert");
    await publish([CONTACT]);
    expect(update).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("knows a form the owner made from one Canopy built", async () => {
    const { form } = await siteWith([{ ...CONTACT, madeByCanopy: true }, { ...CONTACT, id: "ride", madeByCanopy: undefined }]);
    expect([(await form("contact")).ownerMade, (await form("ride")).ownerMade]).toEqual([false, true]);
  });

  it("follows a rewording, and keeps who is emailed as the account set it", async () => {
    const { form, publish } = await siteWith([CONTACT]);
    await prisma.form.update({ where: { id: (await form("contact")).id }, data: { notifyEmails: ["desk@shop.example"] } });
    const [name, ...rest] = CONTACT.questions;
    await publish([{ ...CONTACT, title: "Say hello", questions: [{ ...name, label: "Who are you?" }, ...rest] }]);
    const now = await form("contact");
    expect(now).toMatchObject({ name: "Say hello", notifyEmails: ["desk@shop.example"] });
    expect(now.fields[0].label).toBe("Who are you?");
  });

  it("retires a question that left, and brings it back with its row", async () => {
    const { form, publish } = await siteWith([CONTACT]);
    const phone = (await form("contact")).fields.find((f) => f.name === "phone")!;
    await publish([{ ...CONTACT, questions: CONTACT.questions.filter((q) => q.id !== "phone") }]);
    expect((await form("contact")).fields.find((f) => f.name === "phone")).toMatchObject({ id: phone.id, label: "Phone", retiredAt: expect.any(Date) });
    await publish([CONTACT]);
    expect((await form("contact")).fields.find((f) => f.name === "phone")).toMatchObject({ id: phone.id, retiredAt: null });
  });

  it("closes a form that left the site and keeps its responses", async () => {
    const { form, publish } = await siteWith([CONTACT]);
    await send("contact", ANSWERS);
    await publish([]);
    expect(await form("contact")).toMatchObject({ published: false, submissions: [expect.anything()] });
    expect(await (await send("contact", ANSWERS)).json()).toMatchObject({ ok: false, code: "closed" });
  });

  it("leaves a form open on a site whose content has no forms file", async () => {
    const { site, form } = await siteWith([CONTACT]);
    await copySiteForms(site, { services: SERVICES });
    expect((await form("contact")).published).toBe(true);
  });

  it("leaves the forms as they were when the content breaks the contract", async () => {
    const { form, publish } = await siteWith([CONTACT]);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await publish([{ ...CONTACT, questions: [] }]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("site_forms_not_copied"));
    log.mockRestore();
    expect((await form("contact")).published).toBe(true);
  });

  it("gives a form an address of its own beside one the account already has", async () => {
    const { account, user, publish, form } = await siteWith([]);
    const old = await createForm(account.id, user.id);
    await prisma.form.update({ where: { id: old.id }, data: { slug: "contact" } });
    await publish([CONTACT]);
    expect((await form("contact")).slug).toBe("contact-2");
  });
});

describe("a response to a site's form", () => {
  it("is taken from the site's own hostnames, stored, and emailed with its answers", async () => {
    const { form, user } = await siteWith([CONTACT]);
    const res = await send("contact", { ...ANSWERS, phone: "(201) 555-0123", service: "Tune-up", terms: "You may email me.", _page: "/contact", _website: "", _seconds: "41" });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://www.shop.example");
    const [stored] = (await form("contact")).submissions;
    expect(stored.data).toEqual({
      name: { single: "Sam Lee" },
      email: "Sam@Example.com",
      phone: { number: "+12015550123" },
      service: "Tune-up",
      how_can_we_help_you: "My brakes squeak.",
      terms: "You may email me.",
    });
    expect(stored).toMatchObject({ isSpam: false, spamReason: null, name: "Sam Lee", email: "sam@example.com", phone: "+12015550123" });

    await vi.waitFor(async () => expect((await form("contact")).submissions[0].emailStatus).toBe("SENT"));
    expect(mail.sent).toEqual([expect.objectContaining({ recipient: user.email })]);
    expect(mail.sent[0].responses).toContainEqual({ label: "How can we help?", value: "My brakes squeak." });
  });

  it.each([
    ["another site", "https://elsewhere.example"],
    ["a hostname under the site's", "https://evil.shop.example"],
    ["no origin", null],
    ["an opaque origin, as in the preview's frame", "null"],
    ["localhost", "http://localhost:4321"],
  ])("is refused from %s", async (_, origin) => {
    const { form } = await siteWith([CONTACT]);
    const res = await send("contact", ANSWERS, { origin });
    expect(res.status).toBe(404);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect((await form("contact")).submissions).toEqual([]);
  });

  it("goes to the form of the site it came from when two sites have the same key", async () => {
    const a = await siteWith([CONTACT]);
    const b = await siteWith([CONTACT], ["other.example"]);
    await send("contact", ANSWERS, { origin: "https://other.example" });
    expect((await a.form("contact")).submissions).toHaveLength(0);
    expect((await b.form("contact")).submissions).toHaveLength(1);
  });

  it("works without the page's script: back to the page it came from, on that site only", async () => {
    await siteWith([CONTACT]);
    const back = async (page: string) => {
      const res = await send("contact", { ...ANSWERS, _page: page }, { json: false });
      expect(res.status).toBe(303);
      return res.headers.get("location");
    };
    expect(await back("/contact")).toBe("https://www.shop.example/contact#contact-sent");
    expect(await back("https://evil.example/")).toBe("https://www.shop.example/#contact-sent");
    expect(await back("//evil.example/x")).toBe("https://www.shop.example/#contact-sent");

    const refused = await send("contact", { ...ANSWERS, email: "sam" }, { json: false });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("Enter an email address");
  });

  it("is not refused because the copy here is behind the page", async () => {
    const { form, publish } = await siteWith([CONTACT]);
    // Required questions left out, a question and a choice this copy doesn't have.
    const res = await send("contact", { email: "sam@example.com", service: "Wheel truing", bike_make: "Trek", colors: ["Red", "Blue"] });
    expect(res.status).toBe(200);
    const [stored] = (await form("contact")).submissions;
    expect(stored.data).toEqual({ email: "sam@example.com", service: "Wheel truing", bike_make: "Trek", colors: ["Red", "Blue"] });
    await vi.waitFor(() => expect(mail.sent).toHaveLength(1));
    expect(mail.sent[0].responses).toContainEqual({ label: "bike_make", value: "Trek" });

    await publish([{ ...CONTACT, questions: [...CONTACT.questions, { id: "bike_make", type: "short-text", label: "Make of bike" }] }]);
    expect((await form("contact")).fields.map((f) => f.label)).toContain("Make of bike");
  });

  it("is refused when an answer isn't one, or nothing was answered", async () => {
    const { form } = await siteWith([CONTACT]);
    const bad = await send("contact", { ...ANSWERS, email: "sam", phone: "12" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ code: "invalid", answers: { email: expect.any(String), phone: expect.any(String) } });
    expect(await (await send("contact", { name: "  ", _seconds: "9" })).json()).toMatchObject({ code: "empty" });
    expect((await form("contact")).submissions).toEqual([]);
  });

  it("is refused after the closing day where the business is, and once the places are gone", async () => {
    const { publish, form } = await siteWith([{ ...CONTACT, closesOn: "2020-06-01" }]);
    expect((await form("contact")).stopAt).toEqual(new Date("2020-06-02T07:00:00Z"));
    expect(await (await send("contact", ANSWERS)).json()).toMatchObject({ code: "closed" });
    await publish([{ ...CONTACT, places: 1 }]);
    expect((await send("contact", ANSWERS)).status).toBe(200);
    expect(await (await send("contact", ANSWERS)).json()).toMatchObject({ code: "full" });
  });

  it("tells the form's page, and the Forms tab, when it takes no more", async () => {
    const { account, publish, form } = await siteWith([{ ...CONTACT, madeByCanopy: undefined, places: 1 }]);
    const ask = async (key: string, origin = "https://www.shop.example") => {
      const res = await siteFormState(new Request(`https://sites.example/api/site-forms/v1/${key}`, { headers: { origin, "x-forwarded-for": "203.0.113.1" } }), key);
      return { status: res.status, allowed: res.headers.get("access-control-allow-origin"), ...((await res.json()) as object) };
    };
    const state = async () => (await getUserForms(account.id)).map((f) => f.state);
    expect(await ask("contact")).toEqual({ status: 200, allowed: "https://www.shop.example", ok: true });
    expect(await state()).toEqual([null]);
    // One the portal has no copy of yet is the page's to show.
    expect(await ask("just-pushed")).toMatchObject({ ok: true });
    expect(await ask("contact", "https://elsewhere.example")).toMatchObject({ status: 404, allowed: null, ok: false });

    await send("contact", ANSWERS);
    expect(await ask("contact")).toMatchObject({ status: 200, ok: false, code: "full", message: "This form is full." });
    expect(await state()).toEqual(["full"]);
    expect(await siteFormFacts(await form("contact"))).toMatchObject({
      state: "full",
      link: "https://www.shop.example/forms/contact",
      limit: { counted: 1, max: 1 },
      timeZone: "America/Los_Angeles",
    });

    await publish([{ ...CONTACT, madeByCanopy: undefined, closesOn: "2020-06-01" }]);
    expect(await ask("contact")).toMatchObject({ ok: false, code: "closed" });
    expect(await state()).toEqual(["closed"]);

    await publish([]);
    expect(await ask("contact")).toMatchObject({ ok: false, code: "closed" });
    expect(await state()).toEqual(["removed"]);
    expect(await siteFormFacts(await form("contact"))).toMatchObject({ state: "removed", link: null });
  });

  it("holds one sender to ten a minute", async () => {
    await siteWith([CONTACT]);
    for (let i = 0; i < 10; i++) await send("contact", ANSWERS);
    expect((await send("contact", ANSWERS)).status).toBe(429);
    expect((await send("contact", ANSWERS, { ip: "203.0.113.2" })).status).toBe(200);
  });

  it("can't be sent to the addresses Canopy Forms' own forms use", async () => {
    const { form } = await siteWith([CONTACT]);
    const { id } = await form("contact");
    const res = await handlePublicSubmit({
      request: new NextRequest(`http://localhost:3006/api/submit/${id}`, { method: "POST", body: "{}", headers: { origin: "http://localhost:3006" } }),
      formId: id,
      allowMethods: "POST",
      rateLimit: { max: 100, windowMs: 60_000 },
    });
    expect(res.status).toBe(404);
  });
});

describe("a form as its card shows it", () => {
  const page = (inner: string) => `<!doctype html><html lang="en"><head><title>t</title></head><body>${inner}<script src="/stats.js"></script></body></html>`;
  const formAt = (key: string) => `<form class="f" method="post" action="https://sites.example/api/site-forms/v1/${key}" data-site-form></form>`;
  const live: Record<string, string> = {
    "/": page('<a href="/about">About</a><a href="/contact">Contact</a><a href="https://elsewhere.example/">Else</a>'),
    "/about": page("About us"),
    "/contact": page(formAt("contact")),
    "/forms/ride": page(formAt("ride")),
  };
  afterEach(() => vi.unstubAllGlobals());

  it("is the live page it is on, with none of the site's scripts, for its own account only", async () => {
    vi.stubGlobal("fetch", async (input: string) => {
      const url = new URL(input);
      const html = url.origin === "https://www.shop.example" ? live[url.pathname] : undefined;
      return new Response(html ?? "no", { status: html ? 200 : 404, headers: { "Content-Type": "text/html" } });
    });
    const { account, form } = await siteWith([CONTACT, { ...CONTACT, id: "ride", madeByCanopy: undefined }, { ...CONTACT, id: "unused" }]);
    const contact = await form("contact");

    const shown = await formPicture(account.id, contact.id, "n1");
    expect(shown).toContain('<base href="https://www.shop.example/contact">');
    expect(shown).toContain('<script nonce="n1">');
    expect(shown).not.toContain("stats.js");
    expect(await formPicture(account.id, (await form("ride")).id, "n1")).toContain('<base href="https://www.shop.example/forms/ride">');
    // Not on any page, and somebody else's.
    expect(await formPicture(account.id, (await form("unused")).id, "n1")).toBeNull();
    const { account: other } = await createAccount();
    expect(await formPicture(other.id, contact.id, "n1")).toBeNull();
  });
});

describe("spam", () => {
  it.each([
    ["decoy", { ...ANSWERS, _website: "http://x.example" }],
    ["too-fast", { ...ANSWERS, _seconds: "1" }],
    ["links", { ...ANSWERS, how_can_we_help_you: "http://a.example http://b.example https://c.example" }],
    ["same-text", { name: "qwe", company: "x", how_can_we_help_you: "qwe", note: "QWE" }],
  ])("%s is stored as spam, answered like any other, and emails nobody", async (reason, answers) => {
    const { form } = await siteWith([{ ...CONTACT, questions: [...CONTACT.questions, { id: "note", type: "short-text", label: "Note" }] }]);
    const res = await send("contact", answers);
    expect(await res.json()).toEqual({ ok: true });
    expect((await form("contact")).submissions).toEqual([expect.objectContaining({ isSpam: true, spamReason: reason, spamAt: expect.any(Date), emailStatus: null })]);
    await sendDueEmails();
    expect(mail.sent).toEqual([]);
  });

  it("asks Turnstile only for a form that shows its check, and takes the response when it can't ask", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    const verify = vi.spyOn(globalThis, "fetch");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { form, publish } = await siteWith([CONTACT]);
    await send("contact", ANSWERS);
    expect(verify).not.toHaveBeenCalled();

    await publish([{ ...CONTACT, turnstile: "1x00000000000000000000AA" }]);
    await send("contact", ANSWERS);
    verify.mockResolvedValueOnce(Response.json({ success: false }));
    await send("contact", { ...ANSWERS, "cf-turnstile-response": "bad" });
    verify.mockResolvedValueOnce(Response.json({ success: true }));
    await send("contact", { ...ANSWERS, "cf-turnstile-response": "good" });
    verify.mockRejectedValueOnce(new Error("down"));
    await send("contact", { ...ANSWERS, "cf-turnstile-response": "good" });

    const { submissions } = await form("contact");
    expect(submissions.sort((a, b) => +a.createdAt - +b.createdAt).map((s) => s.spamReason)).toEqual([null, "turnstile", "turnstile", null, null]);
    expect(submissions[2].data).not.toHaveProperty("cf-turnstile-response");
    verify.mockRestore();
    log.mockRestore();
    vi.unstubAllEnvs();
  });

  it("is deleted 30 days after it was marked, on a site's forms only", async () => {
    const { account, user, form } = await siteWith([CONTACT]);
    const site = (await form("contact")).id;
    const own = (await createForm(account.id, user.id)).id;
    const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
    const row = (formId: string, status: string, spamAt: Date | null) => ({ formId, data: { status }, meta: {}, isSpam: spamAt !== null, spamAt, createdAt: days(90) });
    await prisma.submission.createMany({
      data: [row(site, "old spam", days(31)), row(site, "just marked", days(1)), row(site, "real", null), row(own, "canopy forms", days(31))],
    });
    await deleteOldSpam();
    const left = await prisma.submission.findMany({ select: { data: true } });
    expect(left.map((s) => (s.data as { status: string }).status).sort()).toEqual(["canopy forms", "just marked", "real"]);
  });
});
