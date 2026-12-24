/**
 * New-submission emails, kept on the submission itself so none is lost: the
 * row says who still has to be sent one and when to try next. A submission
 * wakes the sweep and `src/instrumentation.ts` runs it every minute, so a
 * send that fails, or that a restart cuts off, goes out on a later sweep.
 *
 * One account gets DAILY_CAP of them a day, in its own time zone. Past that a
 * submission is HELD, and the day's held ones arrive in one summary email
 * when the day ends: every account's mail and Canopy's own share one daily
 * ceiling at the mail provider, which a spam run must not use up.
 */

import type { Form, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sendAlert } from "@/lib/alerts";
import { sendEmail, sendNewSubmissionNotification } from "@/lib/email";
import { buildSubmissionEmailExtras, renderHeldEmail, type EmailField } from "@/lib/submission-email";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import { listAccountMemberEmails } from "@/lib/data-access/memberships";
import { getAccountTimeZone } from "@/lib/data-access/accounts";
import { confirmedRecipients } from "@/lib/notify-addresses";
import { appUrlFor, productNameFor, senderFor } from "@/lib/product";
import { dateIn, startOfDayIn } from "@/lib/stats/range";
import { isTimeZone, UNKNOWN_TIME_ZONE } from "@/lib/time-zone";

export const DAILY_CAP = 20;

const MINUTE = 60 * 1000;
/** Tries stop after about two days, which outlasts a day's spent mail quota. */
const MAX_ATTEMPTS = 12;
/** A send that has failed this often is Canopy's to look at. */
const ALERT_AFTER = 3;

/** 5 minutes after the first try, doubling to 6 hours. */
function nextTry(attempts: number, now: Date): Date {
  return new Date(now.getTime() + Math.min(5 * MINUTE * 2 ** (attempts - 1), 360 * MINUTE));
}

/** The columns a new submission is stored with: the email it owes, or none. */
export async function emailOwed(
  form: Pick<Form, "accountId" | "emailNotificationsEnabled" | "notifyEmails">,
  isSpam: boolean
): Promise<Pick<Prisma.SubmissionUncheckedCreateInput, "emailStatus" | "emailTo" | "emailDueAt">> {
  if (isSpam || !form.emailNotificationsEnabled) return {};
  const emailTo = await confirmedRecipients(form.accountId, form.notifyEmails);
  return emailTo.length > 0 ? { emailStatus: "PENDING", emailTo, emailDueAt: new Date() } : {};
}

// On globalThis: Next can load this module once for the routes and once for
// instrumentation, and one sweep at a time is what keeps the cap exact.
const sweep = globalThis as unknown as { submissionEmailSweep?: { running: boolean; again: boolean } };

/** Sends whatever is due, without the caller waiting. A call during a sweep makes it look once more. */
export function wakeSubmissionEmails(): void {
  const state = (sweep.submissionEmailSweep ??= { running: false, again: false });
  if (state.running) {
    state.again = true;
    return;
  }
  state.running = true;
  (async () => {
    do {
      state.again = false;
      await sendDueEmails();
    } while (state.again);
  })()
    .catch((error) => console.error("Submission email sweep failed:", error))
    .finally(() => {
      state.running = false;
    });
}

const DUE = {
  form: { include: { fields: { orderBy: { order: "asc" } } } },
} satisfies Prisma.SubmissionInclude;
type DueSubmission = Prisma.SubmissionGetPayload<{ include: typeof DUE }>;

/** Sends every email that is due, oldest first and one at a time. */
export async function sendDueEmails(now = new Date()): Promise<void> {
  for (;;) {
    const submission = await prisma.submission.findFirst({
      where: { emailDueAt: { lte: now } },
      orderBy: [{ emailDueAt: "asc" }, { createdAt: "asc" }],
      include: DUE,
    });
    if (!submission) return;

    // Moving the due time first claims the row (two containers overlap during
    // a deploy), and is also the retry if this process dies mid-send.
    const attempts = submission.emailAttempts + 1;
    const claimed = await prisma.submission.updateMany({
      where: { id: submission.id, emailDueAt: { lte: now } },
      data: { emailDueAt: nextTry(attempts, now), emailAttempts: attempts },
    });
    if (claimed.count === 0) continue;

    if (submission.isSpam) {
      // Marked by hand while it waited.
      await prisma.submission.updateMany({ where: { id: submission.id }, data: { emailStatus: null, emailTo: [], emailDueAt: null } });
    } else if (submission.emailStatus === "HELD") {
      await sendHeld(submission, attempts, now);
    } else {
      await sendOne(submission, attempts, now);
    }
  }
}

async function senderOf(accountId: string) {
  const entitlements = await getAccountEntitlements(accountId);
  const stored = await getAccountTimeZone(accountId);
  return {
    appUrl: appUrlFor(entitlements),
    productName: productNameFor(entitlements),
    from: senderFor(entitlements),
    timeZone: isTimeZone(stored) ? stored : UNKNOWN_TIME_ZONE,
    // Recipients can be any address. Only the account's own people can open
    // the dashboard, so only they get its link.
    members: new Set(await listAccountMemberEmails(accountId)),
  };
}

/**
 * What an email lists: the form's questions, a retired one only where it was
 * answered, then any answer to a question a site's page has and its copy here
 * doesn't yet (src/lib/site-forms/copy.ts), by its id.
 */
function questionsOf(form: DueSubmission["form"], data: Record<string, unknown>): EmailField[] {
  const known = form.fields.filter((f) => !f.retiredAt || f.name in data);
  const unknown = Object.keys(data).filter((name) => !form.fields.some((f) => f.name === name));
  return [...known, ...unknown.map((name) => ({ name, label: name, type: "TEXT", options: null }))];
}

async function sendOne(submission: DueSubmission, attempts: number, now: Date): Promise<void> {
  const { form } = submission;
  const sender = await senderOf(form.accountId);

  const today = startOfDayIn(dateIn(sender.timeZone, now), sender.timeZone);
  const sentToday = await prisma.submission.count({
    where: { form: { accountId: form.accountId }, emailSentAt: { gte: today } },
  });
  if (sentToday >= DAILY_CAP) {
    // 36 hours from midnight is inside the next day, even across a clock change.
    const tomorrow = startOfDayIn(dateIn(sender.timeZone, new Date(today.getTime() + 36 * 60 * MINUTE)), sender.timeZone);
    await prisma.submission.updateMany({
      where: { id: submission.id },
      data: { emailStatus: "HELD", emailDueAt: tomorrow, emailAttempts: 0 },
    });
    return;
  }

  const data = submission.data as Record<string, unknown>;
  // The single-field route was sent one answer; listing the form's other
  // questions would report them as left blank.
  const only = (submission.meta as { onlyField?: string } | null)?.onlyField;
  const extras = form.emailIncludeResponses
    ? buildSubmissionEmailExtras(only ? form.fields.filter((f) => f.name === only) : questionsOf(form, data), data, form.honeypotField)
    : null;

  const unsent: string[] = [];
  for (const [index, recipient] of submission.emailTo.entries()) {
    const sent = await sendNewSubmissionNotification({
      formId: form.id,
      formName: form.name,
      submittedAt: submission.createdAt,
      recipient,
      responses: extras?.responses,
      replyTo: extras?.replyTo,
      canUseDashboard: sender.members.has(recipient),
      ...sender,
    });
    if (!sent) unsent.push(recipient);
    // Recorded after each one, so a retry never mails the same person twice.
    else await prisma.submission.updateMany({ where: { id: submission.id }, data: { emailTo: [...unsent, ...submission.emailTo.slice(index + 1)] } });
  }

  if (unsent.length === 0) {
    await prisma.submission.updateMany({ where: { id: submission.id }, data: { emailStatus: "SENT", emailSentAt: now, emailDueAt: null } });
    return;
  }
  await prisma.submission.updateMany({
    where: { id: submission.id },
    data: { emailStatus: "FAILED", ...(attempts >= MAX_ATTEMPTS ? { emailDueAt: null } : {}) },
  });
  alertFailing(form.accountId, form.id, attempts);
}

/** One email per person for all of an account's submissions held over from the day before. */
async function sendHeld(first: DueSubmission, attempts: number, now: Date): Promise<void> {
  const { accountId } = first.form;
  const others = await prisma.submission.findMany({
    where: { form: { accountId }, emailStatus: "HELD", emailDueAt: { lte: now }, isSpam: false },
    select: { id: true, emailTo: true, form: { select: { id: true, name: true } } },
  });
  const held = [first, ...others];
  const ids = held.map((s) => s.id);
  await prisma.submission.updateMany({
    where: { id: { in: ids } },
    data: { emailDueAt: attempts >= MAX_ATTEMPTS ? null : nextTry(attempts, now), emailAttempts: attempts },
  });

  const sender = await senderOf(accountId);
  let failed = false;
  for (const recipient of new Set(held.flatMap((s) => s.emailTo))) {
    const theirs = held.filter((s) => s.emailTo.includes(recipient));
    const forms = new Map<string, { name: string; count: number }>();
    for (const { form } of theirs) forms.set(form.id, { name: form.name, count: (forms.get(form.id)?.count ?? 0) + 1 });
    const { subject, text } = renderHeldEmail({
      forms: [...forms.values()],
      formsUrl: sender.members.has(recipient) ? `${sender.appUrl}/forms` : null,
      productName: sender.productName,
    });
    if (!(await sendEmail({ to: recipient, subject, text, from: sender.from }))) {
      failed = true;
      continue;
    }
    await prisma.$executeRaw`UPDATE "submissions" SET "emailTo" = array_remove("emailTo", ${recipient}) WHERE "id" = ANY(${ids})`;
  }

  await prisma.submission.updateMany({
    where: { id: { in: ids }, emailTo: { isEmpty: true } },
    data: { emailStatus: "SENT", emailDueAt: null },
  });
  if (failed) {
    if (attempts >= MAX_ATTEMPTS) {
      await prisma.submission.updateMany({ where: { id: { in: ids }, emailStatus: "HELD" }, data: { emailStatus: "FAILED" } });
    }
    alertFailing(accountId, first.form.id, attempts);
  }
}

function alertFailing(accountId: string, formId: string, attempts: number): void {
  console.error(JSON.stringify({ event: "submission_email_failed", accountId, formId, attempts }));
  if (attempts >= ALERT_AFTER) sendAlert("submission_email_failed", { accountId, formId, attempts: String(attempts) });
}
