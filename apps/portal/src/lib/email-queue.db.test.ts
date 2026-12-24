import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createAccount, createForm, createMember, resetDatabase } from "../../test/db";

// No mail leaves the test: the transport is a list, and `down` makes it refuse
// an address, or everyone with "*".
type Mail = { to: string; subject: string; text: string; replyTo?: string };
const smtp = vi.hoisted(() => ({ sent: [] as Mail[], down: new Set<string>() }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (mail: Mail) => {
        if (smtp.down.has("*") || smtp.down.has(mail.to)) throw new Error("refused");
        smtp.sent.push(mail);
      },
    }),
  },
}));
const sendAlert = vi.hoisted(() => vi.fn());
vi.mock("@/lib/alerts", () => ({ sendAlert }));
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

const { DAILY_CAP, emailOwed, sendDueEmails } = await import("./email-queue");

const MINUTE = 60_000;
const later = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

/** A form that emails the people given (its owner by default), on a Forms account. */
async function notifyingForm(opts: { timeZone?: string; notifyEmails?: string[]; planCode?: string } = {}) {
  const { account, user } = await createAccount({ planCode: opts.planCode });
  if (opts.timeZone) await prisma.account.update({ where: { id: account.id }, data: { timeZone: opts.timeZone } });
  const { id } = await createForm(account.id, user.id, { published: true });
  const form = await prisma.form.update({
    where: { id },
    data: {
      emailNotificationsEnabled: true,
      emailIncludeResponses: true,
      notifyEmails: opts.notifyEmails ?? [user.email],
      fields: {
        create: [
          { name: "email", type: "EMAIL", label: "Email", order: 0 },
          { name: "message", type: "TEXTAREA", label: "Message", order: 1 },
        ],
      },
    },
  });
  return { account, user, form };
}

type TestForm = Awaited<ReturnType<typeof notifyingForm>>["form"];
async function submit(form: TestForm, opts: { isSpam?: boolean; createdAt?: Date; meta?: object } = {}) {
  return prisma.submission.create({
    data: {
      formId: form.id,
      data: { email: "visitor@example.com", message: "Hello" },
      meta: opts.meta ?? {},
      isSpam: opts.isSpam ?? false,
      createdAt: opts.createdAt,
      ...(await emailOwed(form, opts.isSpam ?? false)),
    },
  });
}
const stored = (id: string) => prisma.submission.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  smtp.sent.length = 0;
  smtp.down.clear();
  sendAlert.mockClear();
  vi.stubEnv("SMTP_HOST", "smtp.test.invalid");
  vi.stubEnv("SMTP_USER", "forms@test.invalid");
  await resetDatabase();
});
afterEach(() => vi.unstubAllEnvs());

describe("a new submission's email", () => {
  it("goes out once, with the answers and the visitor as Reply-To", async () => {
    const { form, user } = await notifyingForm();
    const { id } = await submit(form);
    await sendDueEmails();
    await sendDueEmails(later(60));

    expect(smtp.sent).toHaveLength(1);
    expect(smtp.sent[0]).toMatchObject({ to: user.email, replyTo: "visitor@example.com" });
    expect(smtp.sent[0].text).toContain("Message: Hello");
    expect(await stored(id)).toMatchObject({ emailStatus: "SENT", emailTo: [], emailDueAt: null });
  });

  it("lists only the answer the single-field route was sent", async () => {
    const { form } = await notifyingForm();
    await submit(form, { meta: { onlyField: "message" } });
    await sendDueEmails();
    expect(smtp.sent[0].text).toContain("Message: Hello");
    expect(smtp.sent[0].text).not.toContain("Email:");
  });

  it("is owed by nothing marked as spam, on arrival or while it waits", async () => {
    const { form } = await notifyingForm();
    expect((await submit(form, { isSpam: true })).emailStatus).toBeNull();
    const { id } = await submit(form);
    await prisma.submission.update({ where: { id }, data: { isSpam: true } });
    await sendDueEmails();
    expect(smtp.sent).toHaveLength(0);
    expect((await stored(id)).emailDueAt).toBeNull();
  });

  it.each([
    ["America/New_York", "Date: Nov 12, 2026, 7:20 PM EST\n"],
    ["America/Chicago", "Date: Nov 12, 2026, 6:20 PM CST\n"],
    [undefined, "Date: Nov 13, 2026, 12:20 AM UTC\n"],
  ])("gives the time in the account's zone (%s)", async (timeZone, line) => {
    const { form } = await notifyingForm({ timeZone });
    await submit(form, { createdAt: new Date("2026-11-13T00:20:05Z") });
    await sendDueEmails();
    expect(smtp.sent[0].text).toContain(line);
  });
});

describe("a send that fails", () => {
  it("goes out on a later sweep, and only to who missed it", async () => {
    const { form, user } = await notifyingForm({ notifyEmails: ["first@example.com", "second@example.com"] });
    expect(user.email).toBeTruthy();
    const { id } = await submit(form);
    smtp.down.add("first@example.com");
    await sendDueEmails();
    expect(await stored(id)).toMatchObject({ emailStatus: "FAILED", emailTo: ["first@example.com"] });

    smtp.down.clear();
    await sendDueEmails(later(1));
    expect(smtp.sent.map((m) => m.to)).toEqual(["second@example.com"]);
    await sendDueEmails(later(6));
    expect(smtp.sent.map((m) => m.to)).toEqual(["second@example.com", "first@example.com"]);
    expect((await stored(id)).emailStatus).toBe("SENT");
  });

  it("goes out after a restart that cut it off", async () => {
    const { form } = await notifyingForm();
    const { id } = await submit(form);
    // What the claim leaves when the process dies before the send.
    await prisma.submission.update({ where: { id }, data: { emailAttempts: 1, emailDueAt: later(5) } });
    await sendDueEmails(later(6));
    expect(smtp.sent).toHaveLength(1);
  });

  it("raises an alert from the third try, and stops after the last", async () => {
    const { form, account } = await notifyingForm();
    const { id } = await submit(form);
    smtp.down.add("*");
    let at = new Date();
    for (let tries = 1; tries <= 12; tries++) {
      await sendDueEmails(at);
      expect(sendAlert).toHaveBeenCalledTimes(Math.max(0, tries - 2));
      at = (await stored(id)).emailDueAt ?? at;
    }
    expect(sendAlert).toHaveBeenLastCalledWith("submission_email_failed", expect.objectContaining({ accountId: account.id }));
    expect(await stored(id)).toMatchObject({ emailStatus: "FAILED", emailDueAt: null, emailAttempts: 12 });
  });
});

describe("the daily cap", () => {
  it("sends a burst past it as one email the next day, and starts the day's count afresh", async () => {
    const { form, user, account } = await notifyingForm({ timeZone: "America/Los_Angeles" });
    const second = await prisma.form.create({
      data: { accountId: account.id, name: "Second", slug: "second", type: "HOSTED", emailNotificationsEnabled: true, notifyEmails: [user.email] },
    });
    for (let i = 0; i < DAILY_CAP + 3; i++) await submit(form);
    await submit(second);
    await sendDueEmails();
    expect(smtp.sent).toHaveLength(DAILY_CAP);
    expect(await prisma.submission.count({ where: { emailStatus: "HELD" } })).toBe(4);

    smtp.sent.length = 0;
    await sendDueEmails(later(24 * 60));
    expect(smtp.sent).toHaveLength(1);
    expect(smtp.sent[0].subject).toBe("4 more submissions to your forms");
    expect(smtp.sent[0].text).toContain(`${form.name}: 3\nSecond: 1`);
    expect(await prisma.submission.count({ where: { emailStatus: "SENT" } })).toBe(DAILY_CAP + 4);

    await submit(form);
    await sendDueEmails(later(24 * 60 + 1));
    expect(smtp.sent).toHaveLength(2);
  });

  it("is each account's own", async () => {
    const busy = await notifyingForm();
    const quiet = await notifyingForm();
    for (let i = 0; i < DAILY_CAP + 1; i++) await submit(busy.form);
    await submit(quiet.form);
    await sendDueEmails();
    expect(smtp.sent.filter((m) => m.to === quiet.user.email)).toHaveLength(1);
  });

  it("tries the summary again when it fails", async () => {
    const { form, user, account } = await notifyingForm();
    await createMember(account.id);
    for (let i = 0; i < DAILY_CAP + 2; i++) await submit(form);
    await sendDueEmails();
    smtp.sent.length = 0;
    smtp.down.add("*");
    await sendDueEmails(later(24 * 60));
    smtp.down.clear();
    await sendDueEmails(later(24 * 60 + 6));
    expect(smtp.sent.map((m) => [m.to, m.subject])).toEqual([[user.email, "2 more submissions to your forms"]]);
  });
});
