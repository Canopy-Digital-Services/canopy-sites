import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createAccount, createForm, resetDatabase } from "../../../test/db";
import {
  clearNotificationsForAccount,
  listNotificationsForAccount,
  markSubmissionRead,
  upsertLimitNotification,
} from "./notifications";

beforeEach(resetDatabase);

async function accountWithForm() {
  const { account, user } = await createAccount();
  const form = await createForm(account.id, user.id);
  return { account, user, form };
}

function submit(formId: string, opts: { isSpam?: boolean; createdAt?: Date } = {}) {
  return prisma.submission.create({
    data: { formId, data: { email: "a@test.invalid" }, meta: {}, isSpam: opts.isSpam ?? false, createdAt: opts.createdAt },
  });
}

const unreadCount = async (accountId: string) =>
  (await listNotificationsForAccount(accountId))
    .filter((n) => n.type === "NEW_SUBMISSION")
    .reduce((sum, n) => sum + n.count, 0);

describe("the bell's unread submissions", () => {
  it("count each form's NEW submissions that aren't spam, newest first", async () => {
    const { account, user, form } = await accountWithForm();
    const second = await createForm(account.id, user.id);
    await submit(form.id, { createdAt: new Date("2026-12-01T00:00:00Z") });
    await submit(form.id, { createdAt: new Date("2026-12-02T00:00:00Z") });
    await submit(form.id, { isSpam: true });
    await submit(second.id, { createdAt: new Date("2026-12-03T00:00:00Z") });

    const items = await listNotificationsForAccount(account.id);
    expect(items.map((n) => [n.formId, n.count])).toEqual([
      [second.id, 1],
      [form.id, 2],
    ]);
    expect(items[1]).toMatchObject({ type: "NEW_SUBMISSION", id: `unread:${form.id}`, formName: form.name });
    expect(items[1].updatedAt).toEqual(new Date("2026-12-02T00:00:00Z"));
  });

  it("leave as the submission is read, archived or marked spam, and return when marked new", async () => {
    const { account, form } = await accountWithForm();
    const a = await submit(form.id);
    const b = await submit(form.id);
    const c = await submit(form.id);
    expect(await unreadCount(account.id)).toBe(3);

    expect(await markSubmissionRead(account.id, form.id, a.id)).toBe(true);
    await prisma.submission.update({ where: { id: b.id }, data: { status: "ARCHIVED" } });
    await prisma.submission.update({ where: { id: c.id }, data: { isSpam: true } });
    expect(await unreadCount(account.id)).toBe(0);

    await prisma.submission.update({ where: { id: a.id }, data: { status: "NEW" } });
    expect(await unreadCount(account.id)).toBe(1);
  });

  it("never count or read another account's submissions", async () => {
    const mine = await accountWithForm();
    const theirs = await accountWithForm();
    const s = await submit(theirs.form.id);

    expect(await listNotificationsForAccount(mine.account.id)).toEqual([]);
    expect(await markSubmissionRead(mine.account.id, theirs.form.id, s.id)).toBe(false);
    await clearNotificationsForAccount(mine.account.id);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("NEW");
    expect(await unreadCount(theirs.account.id)).toBe(1);
  });

  it("opening marks only a NEW submission read, leaving an archived one archived", async () => {
    const { account, form } = await accountWithForm();
    const s = await submit(form.id);
    await prisma.submission.update({ where: { id: s.id }, data: { status: "ARCHIVED" } });

    expect(await markSubmissionRead(account.id, form.id, s.id)).toBe(false);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("ARCHIVED");
  });
});

describe("limit notifications", () => {
  it("sit beside unread submissions, and Clear all empties both", async () => {
    const { account, form } = await accountWithForm();
    await submit(form.id);
    await upsertLimitNotification(account.id, form.id, "LIMIT_MAX_REACHED");

    expect((await listNotificationsForAccount(account.id)).map((n) => n.type).sort()).toEqual([
      "LIMIT_MAX_REACHED",
      "NEW_SUBMISSION",
    ]);

    await clearNotificationsForAccount(account.id);
    expect(await listNotificationsForAccount(account.id)).toEqual([]);
  });

  it("ignore a NEW_SUBMISSION row an older release wrote", async () => {
    const { account, form } = await accountWithForm();
    await prisma.notification.create({ data: { accountId: account.id, formId: form.id, type: "NEW_SUBMISSION", count: 4 } });

    expect(await listNotificationsForAccount(account.id)).toEqual([]);
  });
});
