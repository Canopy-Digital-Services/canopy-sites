/**
 * Who a form's notification emails may go to. `Form.notifyEmails` is the
 * list; on a Sites account an address on it that is nobody's login there gets
 * no mail until its owner confirms by an emailed link, so nobody can point a
 * form at a stranger. An address confirms once for the account, whichever
 * form it was added to. A Forms account's list is sent to as typed.
 */

import { prisma } from "@/lib/db";
import { generateToken, hashToken } from "@/lib/auth-utils";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import { listAccountMemberEmails } from "@/lib/data-access/memberships";
import { sendEmail } from "@/lib/email";
import { emailCardHtml, emailCardText } from "@/lib/email-card";
import { appUrlFor, productNameFor, senderFor } from "@/lib/product";

export const MAX_NOTIFY_EMAILS = 5;
const CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** What a Sites account's new form starts with: everyone on the account is emailed, with the answers. */
export async function everyoneNotified(accountId: string) {
  const members = await listAccountMemberEmails(accountId);
  return { emailNotificationsEnabled: true, emailIncludeResponses: true, notifyEmails: members.slice(0, MAX_NOTIFY_EMAILS) };
}

/** The addresses on a form's list that may be sent mail now. */
export async function confirmedRecipients(accountId: string, emails: string[]): Promise<string[]> {
  const listed = [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
  if (listed.length === 0) return [];
  if (!(await getAccountEntitlements(accountId)).sitesEnabled) return listed;
  const members = await listAccountMemberEmails(accountId);
  const confirmed = await prisma.notifyAddress.findMany({
    where: { accountId, email: { in: listed }, confirmedAt: { not: null } },
    select: { email: true },
  });
  const allowed = new Set([...members, ...confirmed.map((row) => row.email)]);
  return listed.filter((email) => allowed.has(email));
}

/**
 * Emails a confirm link to each address on a form's list that needs one and
 * has none that still works. Safe to call on every save of the list.
 */
export async function askToConfirm(accountId: string, emails: string[], now = new Date()): Promise<void> {
  const allowed = new Set(await confirmedRecipients(accountId, emails));
  const waiting = await prisma.notifyAddress.findMany({
    where: { accountId, expiresAt: { gt: now } },
    select: { email: true },
  });
  const asked = new Set(waiting.map((row) => row.email));
  const unasked = [...new Set(emails.map((email) => email.trim().toLowerCase()))].filter(
    (email) => email && !allowed.has(email) && !asked.has(email)
  );
  for (const email of unasked) await sendConfirmLink(accountId, email, now);
}

async function sendConfirmLink(accountId: string, email: string, now: Date): Promise<void> {
  const token = generateToken(32);
  const link = { tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + CONFIRM_TTL_MS) };
  await prisma.notifyAddress.upsert({
    where: { accountId_email: { accountId, email } },
    create: { accountId, email, ...link },
    update: link,
  });

  const entitlements = await getAccountEntitlements(accountId);
  const sender = await senderName(accountId, productNameFor(entitlements));
  const card = {
    heading: "Get form emails",
    body: `${sender} wants to email you what visitors send through its forms. Click the button below to say yes.`,
    button: { label: "Get these emails", url: `${appUrlFor(entitlements)}/confirm-email?token=${token}` },
    note: "The link lasts a week. If you weren't expecting this, ignore it and you won't get any.",
    footer: productNameFor(entitlements),
  };
  const sent = await sendEmail({
    to: email,
    subject: `Get form emails from ${sender}`,
    text: emailCardText({ ...card, lead: `${sender} wants to email you what visitors send through its forms.` }),
    html: emailCardHtml(card),
    from: senderFor(entitlements),
  });
  // A link that never went out must not stop the next save from sending one.
  if (!sent) await prisma.notifyAddress.updateMany({ where: { tokenHash: link.tokenHash }, data: { expiresAt: now } });
}

/** Who the forms belong to, as a recipient outside the account knows them. */
async function senderName(accountId: string, productName: string): Promise<string> {
  const site = await prisma.site.findUnique({ where: { accountId }, select: { name: true } });
  return site?.name ?? `A ${productName} account`;
}

export type ConfirmView = { state: "ready" | "confirmed"; email: string; sender: string } | { state: "invalid" };

/** What a confirm link is. Reading changes nothing, so a mail scanner that opens it confirms nobody. */
export async function readConfirmLink(token: string, now = new Date()): Promise<ConfirmView> {
  if (!token) return { state: "invalid" };
  const row = await prisma.notifyAddress.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row) return { state: "invalid" };
  const sender = await senderName(row.accountId, productNameFor(await getAccountEntitlements(row.accountId)));
  if (row.confirmedAt) return { state: "confirmed", email: row.email, sender };
  if (!row.expiresAt || row.expiresAt <= now) return { state: "invalid" };
  return { state: "ready", email: row.email, sender };
}

/** Confirms the address the link was sent to. False when the link no longer works. */
export async function confirmAddress(token: string, now = new Date()): Promise<boolean> {
  if (!token) return false;
  const { count } = await prisma.notifyAddress.updateMany({
    where: { tokenHash: hashToken(token), confirmedAt: null, expiresAt: { gt: now } },
    data: { confirmedAt: now },
  });
  return count === 1;
}
