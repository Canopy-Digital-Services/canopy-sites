/**
 * The stages every public submission route shares, whichever kind of form it
 * takes: what stops a form taking more, reading a body of a fair size, and
 * storing the response with what follows from it. Finding the form, checking
 * the answers, and judging spam are each route's own.
 */
import type { Form } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { upsertLimitNotification } from "@/lib/data-access/notifications";
import { emailOwed, wakeSubmissionEmails } from "@/lib/email-queue";
import { contactOf } from "@/lib/submission-contact";

/** Why a form takes no more responses: past its closing time, or full. Tells the account the first time. */
export async function closedBy(form: Pick<Form, "id" | "accountId" | "stopAt" | "maxSubmissions">): Promise<"deadline" | "full" | null> {
  if (form.stopAt && new Date() > form.stopAt) {
    await upsertLimitNotification(form.accountId, form.id, "LIMIT_DEADLINE_REACHED");
    return "deadline";
  }
  if (form.maxSubmissions) {
    const count = await prisma.submission.count({ where: { formId: form.id, isSpam: false } });
    if (count >= form.maxSubmissions) {
      await upsertLimitNotification(form.accountId, form.id, "LIMIT_MAX_REACHED");
      return "full";
    }
  }
  return null;
}

/** The request's body, or null when it is longer than `max`. */
export async function bodyWithin(request: Request, max: number): Promise<string | null> {
  const declared = request.headers.get("content-length");
  if (declared && parseInt(declared, 10) > max) return null;
  const text = await request.text();
  return text.length > max ? null : text;
}

/** Stores a checked response, with who sent it and the email it owes, and wakes the mail. */
export async function storeSubmission(input: {
  form: Pick<Form, "id" | "accountId" | "emailNotificationsEnabled" | "notifyEmails">;
  /** The questions that say who sent it (`contactOf`). */
  fields: Parameters<typeof contactOf>[0];
  data: Record<string, unknown>;
  request: Request;
  ipHash: string;
  spam: string | null;
  meta?: Record<string, string>;
}): Promise<{ id: string }> {
  const { form, data, request, spam } = input;
  const isSpam = spam !== null;
  const submission = await prisma.submission.create({
    data: {
      formId: form.id,
      data: data as Prisma.InputJsonValue,
      meta: {
        ipHash: input.ipHash,
        userAgent: request.headers.get("user-agent") || "unknown",
        referrer: request.headers.get("referer") || null,
        origin: request.headers.get("origin") || null,
        ...input.meta,
      },
      isSpam,
      spamReason: spam,
      spamAt: isSpam ? new Date() : null,
      status: "NEW",
      ...contactOf(input.fields, data),
      ...(await emailOwed(form, isSpam)),
    },
    select: { id: true },
  });
  wakeSubmissionEmails();
  return submission;
}
