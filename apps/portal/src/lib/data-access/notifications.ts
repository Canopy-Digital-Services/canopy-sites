/**
 * The bell's notifications, of two kinds.
 *
 * Unread submissions are not stored as notifications. A submission is unread
 * while its `status` is NEW and it is not spam (`UNREAD_SUBMISSION`), and the
 * bell lists each form that has any, counted from the submissions themselves.
 * So whatever changes a submission changes the bell with it: opening it
 * (marked READ), marking it read, archiving it, or marking it spam clears it;
 * "Mark as New" brings it back. The forms list's "(N new)" counts the same
 * thing. Nothing writes a NEW_SUBMISSION row any more: a counter kept
 * beside the submissions drifts from them, as only the bell could clear it.
 *
 * Limit notifications (max responses, deadline) are events about a form, not
 * a submission, so they are rows in `notifications`, cleared by dismissing
 * them. Written by the public submission pipeline (with the form's
 * accountId) and deleted by the bell's dismissals (the session's).
 *
 * Both are the account's, not a person's: one member reading a submission or
 * dismissing a notification clears it for all.
 */

import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireId } from "@/lib/ids";

/** A submission the account has yet to read. */
export const UNREAD_SUBMISSION = {
  status: "NEW",
  isSpam: false,
} as const satisfies Prisma.SubmissionWhereInput;

/** The notification types stored as rows: the rest are derived. */
const STORED_TYPES = [
  "LIMIT_MAX_REACHED",
  "LIMIT_DEADLINE_REACHED",
] as const satisfies NotificationType[];

export type NotificationListItem = {
  /** A stored row's id, or `unread:<formId>` for a form's unread submissions. */
  id: string;
  type: NotificationType;
  count: number;
  updatedAt: Date;
  formId: string;
  formName: string;
};

export async function listNotificationsForAccount(
  accountId: string
): Promise<NotificationListItem[]> {
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { accountId, type: { in: [...STORED_TYPES] } },
      include: { form: { select: { id: true, name: true } } },
    }),
    prisma.submission.groupBy({
      by: ["formId"],
      where: { ...UNREAD_SUBMISSION, form: { accountId } },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ]);

  const unreadForms = unread.length
    ? await prisma.form.findMany({
        where: { id: { in: unread.map((u) => u.formId) }, accountId },
        select: { id: true, name: true },
      })
    : [];
  const formName = new Map(unreadForms.map((f) => [f.id, f.name]));

  const items: NotificationListItem[] = [
    ...rows.map((n) => ({
      id: n.id,
      type: n.type,
      count: n.count,
      updatedAt: n.updatedAt,
      formId: n.form.id,
      formName: n.form.name,
    })),
    ...unread.flatMap((u) =>
      formName.has(u.formId)
        ? [
            {
              id: `unread:${u.formId}`,
              type: "NEW_SUBMISSION" as const,
              count: u._count._all,
              updatedAt: u._max.createdAt ?? new Date(0),
              formId: u.formId,
              formName: formName.get(u.formId)!,
            },
          ]
        : []
    ),
  ];

  return items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/**
 * Marks one submission of the account's read, if it is still NEW: what
 * opening it does. Returns whether it changed.
 */
export async function markSubmissionRead(
  accountId: string,
  formId: string,
  submissionId: string
): Promise<boolean> {
  const { count } = await prisma.submission.updateMany({
    where: {
      id: requireId(submissionId, "submission id"),
      formId: requireId(formId, "form id"),
      form: { accountId: requireId(accountId, "account id") },
      status: "NEW",
    },
    data: { status: "READ" },
  });
  return count > 0;
}

/** Dismisses one stored notification of the account's. */
export async function dismissStoredNotification(accountId: string, id: string) {
  await prisma.notification.deleteMany({
    where: { id: requireId(id, "notification id"), accountId },
  });
}

/**
 * Empties the account's bell: dismisses every stored notification and marks
 * every unread submission read, since an unread submission is what puts a
 * form in the bell.
 */
export async function clearNotificationsForAccount(accountId: string) {
  await prisma.$transaction([
    prisma.notification.deleteMany({ where: { accountId } }),
    prisma.submission.updateMany({
      where: { ...UNREAD_SUBMISSION, form: { accountId } },
      data: { status: "READ" },
    }),
  ]);
}

export async function upsertLimitNotification(
  accountId: string,
  formId: string,
  type: "LIMIT_MAX_REACHED" | "LIMIT_DEADLINE_REACHED"
) {
  await prisma.notification.upsert({
    where: {
      accountId_formId_type: { accountId, formId, type },
    },
    create: { accountId, formId, type, count: 1 },
    update: { updatedAt: new Date() },
  });
}
