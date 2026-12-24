import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createAccount, createMember, createSite, resetDatabase } from "../../test/db";

const smtp = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[], down: false }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (mail: { to: string; text: string }) => {
        if (smtp.down) throw new Error("refused");
        smtp.sent.push(mail);
      },
    }),
  },
}));
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

const { askToConfirm, confirmAddress, confirmedRecipients, everyoneNotified, readConfirmLink } = await import("./notify-addresses");

const OUTSIDE = "front-desk@example.com";
const tokenIn = (text: string) => /token=(\w+)/.exec(text)![1];
const WEEK = 7 * 24 * 60 * 60 * 1000;

beforeEach(async () => {
  smtp.sent.length = 0;
  smtp.down = false;
  vi.stubEnv("SMTP_HOST", "smtp.test.invalid");
  vi.stubEnv("SMTP_USER", "forms@test.invalid");
  await resetDatabase();
});
afterEach(() => vi.unstubAllEnvs());

describe("who a Sites account's form emails", () => {
  it("starts as everyone on the account, with the answers", async () => {
    const { account, user } = await createAccount({ planCode: "SITES" });
    const member = await createMember(account.id);
    expect(await everyoneNotified(account.id)).toEqual({
      emailNotificationsEnabled: true,
      emailIncludeResponses: true,
      notifyEmails: [user.email, member.email],
    });
  });

  it("leaves out an address that is nobody's login until it confirms by the link", async () => {
    const { account, user } = await createAccount({ planCode: "SITES" });
    await createSite(account.id);
    const list = [user.email, OUTSIDE];
    await askToConfirm(account.id, list);
    expect(smtp.sent.map((m) => m.to)).toEqual([OUTSIDE]);
    expect(await confirmedRecipients(account.id, list)).toEqual([user.email]);

    const token = tokenIn(smtp.sent[0].text);
    expect(await readConfirmLink(token)).toMatchObject({ state: "ready", email: OUTSIDE });
    expect(await confirmedRecipients(account.id, list)).toEqual([user.email]);
    expect(await confirmAddress(token)).toBe(true);
    expect(await confirmedRecipients(account.id, list)).toEqual(list);
    expect(await readConfirmLink(token)).toMatchObject({ state: "confirmed" });
  });

  it("confirms an address for that account only", async () => {
    const one = await createAccount({ planCode: "SITES" });
    const two = await createAccount({ planCode: "SITES" });
    await askToConfirm(one.account.id, [OUTSIDE]);
    await confirmAddress(tokenIn(smtp.sent[0].text));
    expect(await confirmedRecipients(two.account.id, [OUTSIDE])).toEqual([]);
  });

  it("sends one link however often the list is saved, and a new one once it expires or failed to send", async () => {
    const { account } = await createAccount({ planCode: "SITES" });
    smtp.down = true;
    await askToConfirm(account.id, [OUTSIDE]);
    smtp.down = false;
    await askToConfirm(account.id, [OUTSIDE]);
    await askToConfirm(account.id, [OUTSIDE]);
    expect(smtp.sent).toHaveLength(1);

    const afterAWeek = new Date(Date.now() + WEEK + 1000);
    expect(await confirmAddress(tokenIn(smtp.sent[0].text), afterAWeek)).toBe(false);
    await askToConfirm(account.id, [OUTSIDE], afterAWeek);
    expect(smtp.sent).toHaveLength(2);
  });

  it("refuses a link that was never sent", async () => {
    expect(await readConfirmLink("nope")).toEqual({ state: "invalid" });
    expect(await confirmAddress("")).toBe(false);
  });
});

it("sends to a Forms account's list as typed, and asks nobody", async () => {
  const { account } = await createAccount();
  await askToConfirm(account.id, [OUTSIDE]);
  expect(smtp.sent).toHaveLength(0);
  expect(await confirmedRecipients(account.id, [OUTSIDE])).toEqual([OUTSIDE]);
  expect(await prisma.notifyAddress.count()).toBe(0);
});
