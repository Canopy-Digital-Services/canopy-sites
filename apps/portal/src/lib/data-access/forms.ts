/**
 * Data access helpers for forms.
 * Enforces form ownership: form.accountId === accountId
 *
 * A form id is checked to be a string here as well as in the action that
 * took it. What follows an ownership check uses the id of the row it
 * returned, never the caller's value again.
 */

import { prisma } from "@/lib/db";
import { requireId } from "@/lib/ids";
import { UNREAD_SUBMISSION } from "@/lib/data-access/notifications";
import { productFor, type Product } from "@/lib/product";
import { formState } from "@/lib/site-forms/state";

/**
 * Get a form owned by the given account.
 * Enforces: form.accountId === accountId
 */
export async function getOwnedForm(formId: string, accountId: string) {
  const form = await prisma.form.findFirst({
    where: {
      id: requireId(formId, "form id"),
      accountId: requireId(accountId, "account id"),
    },
    include: {
      fields: {
        orderBy: { order: "asc" },
      },
    },
  });

  if (!form) {
    throw new Error("Form not found or access denied");
  }

  return form;
}

/**
 * Get a form with minimal data (no fields).
 * Useful for quick ownership checks.
 */
export async function getOwnedFormMinimal(formId: string, accountId: string) {
  const form = await prisma.form.findFirst({
    where: {
      id: requireId(formId, "form id"),
      accountId: requireId(accountId, "account id"),
    },
  });

  if (!form) {
    throw new Error("Form not found or access denied");
  }

  return form;
}

/**
 * A published form as its public page sees it (no auth), or null if the form
 * doesn't exist or isn't published. It selects the columns a visitor's
 * browser may hold and no others: the page hands them to a client component,
 * whose props are sent to the browser whole. Add a column here only if it is
 * public.
 */
export async function getPublishedForm(formId: string) {
  return prisma.form.findFirst({
    where: {
      id: requireId(formId, "form id"),
      published: true,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      type: true,
      title: true,
      description: true,
      successMessage: true,
      redirectUrl: true,
      defaultTheme: true,
      fields: {
        where: { retiredAt: null },
        orderBy: { order: "asc" },
        select: {
          name: true,
          type: true,
          label: true,
          required: true,
          order: true,
          helpText: true,
          options: true,
          validation: true,
        },
      },
    },
  });
}

/**
 * The product of the account that owns a form (public, no auth), or null when
 * there is no such form, which tells a 404 from "not published". The hosted
 * page carries Canopy Forms branding only for a Forms account's form.
 */
export async function getFormProduct(formId: string): Promise<Product | null> {
  const form = await prisma.form.findUnique({
    where: { id: requireId(formId, "form id") },
    select: { account: { select: { plan: { select: { sitesEnabled: true } } } } },
  });
  return form ? productFor(form.account.plan) : null;
}

/**
 * A site's form with nothing in it that isn't on the site: one made in a
 * draft and not published yet, or taken off before anyone sent it. The Forms
 * tab leaves it out.
 */
const EMPTY_AND_OFF_THE_SITE = { siteId: { not: null }, published: false, submissions: { none: {} } };

/**
 * Get all forms for an account with new-submission counts.
 * Used for forms list page.
 */
export async function getUserForms(accountId: string) {
  const forms = await prisma.form.findMany({
    where: { accountId, NOT: EMPTY_AND_OFF_THE_SITE },
    select: {
      id: true,
      accountId: true,
      createdByUserId: true,
      name: true,
      title: true,
      description: true,
      slug: true,
      allowedOrigins: true,
      notifyEmails: true,
      emailNotificationsEnabled: true,
      emailIncludeResponses: true,
      honeypotField: true,
      successMessage: true,
      redirectUrl: true,
      defaultTheme: true,
      stopAt: true,
      maxSubmissions: true,
      published: true,
      type: true,
      siteId: true,
      key: true,
      ownerMade: true,
      createdAt: true,
      // What a card has room to draw.
      fields: { where: { retiredAt: null }, orderBy: { order: "asc" }, take: 5, select: { id: true, type: true, label: true, options: true } },
      _count: { select: { submissions: true, fields: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const newCounts = await prisma.submission.groupBy({
    by: ["formId"],
    _count: true,
    where: {
      formId: { in: forms.map((f) => f.id) },
      ...UNREAD_SUBMISSION,
    },
  });

  // What a form's limit counts: every response but spam (`closedBy`).
  const counted = await prisma.submission.groupBy({
    by: ["formId"],
    _count: true,
    where: { formId: { in: forms.filter((f) => f.maxSubmissions).map((f) => f.id) }, isSpam: false },
  });

  const newCountMap = new Map(newCounts.map((c) => [c.formId, c._count]));
  const countedMap = new Map(counted.map((c) => [c.formId, c._count]));
  return forms.map((form) => ({
    ...form,
    newSubmissionsCount: newCountMap.get(form.id) ?? 0,
    state: formState(form, countedMap.get(form.id) ?? 0),
  }));
}
