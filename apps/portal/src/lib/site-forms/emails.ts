/**
 * Who is emailed what a site's form gets, read and set from Quick Edit. The
 * list is the portal's, not the site's content: it changes at once, with
 * nothing to publish, and a form still in the draft can have its list set
 * before it goes live, on a row the copy (copy.ts) then fills in.
 */
import { prisma } from "@/lib/db";
import { askToConfirm, confirmedRecipients, everyoneNotified, MAX_NOTIFY_EMAILS } from "@/lib/notify-addresses";
import { personName } from "@/lib/person";
import { formsIn } from "@/lib/site-tools/forms";
import { getContentView, ToolError } from "@/lib/site-tools";
import { siteFormRow } from "./copy";

export interface FormEmails {
  title: string;
  people: Array<{ email: string; /** Someone on the account, by name when they have given one. */ name: string | null; /** False until they click the link they were emailed. */ confirmed: boolean }>;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who `formId`'s responses are emailed to, after setting the list when `emails` is given. */
export async function formEmails(accountId: string, formId: string, emails?: string[]): Promise<FormEmails> {
  const view = await getContentView(accountId);
  const form = formsIn(view.content).find((f) => f.id === formId);
  if (!form) throw new ToolError(`This site has no form with the id "${formId}".`);

  const site = { id: view.site.id, accountId };
  if (emails) {
    const wanted = [...new Set(emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
    const wrong = wanted.find((e) => !EMAIL.test(e));
    if (wrong) throw new ToolError(`"${wrong}" isn't an email address.`);
    if (wanted.length > MAX_NOTIFY_EMAILS) throw new ToolError(`A form can email ${MAX_NOTIFY_EMAILS} addresses at most.`);
    const row = await siteFormRow(site, form);
    await prisma.form.update({ where: { id: row.id }, data: { notifyEmails: wanted, emailNotificationsEnabled: wanted.length > 0 } });
    await askToConfirm(accountId, wanted);
  }

  const row = await prisma.form.findUnique({
    where: { siteId_key: { siteId: site.id, key: form.id } },
    select: { notifyEmails: true, emailNotificationsEnabled: true },
  });
  const list = row ? (row.emailNotificationsEnabled ? row.notifyEmails : []) : (await everyoneNotified(accountId)).notifyEmails;
  const [confirmed, members] = await Promise.all([
    confirmedRecipients(accountId, list),
    prisma.membership.findMany({ where: { accountId }, select: { user: { select: { name: true, email: true } } } }),
  ]);
  return {
    title: form.title,
    people: list.map((email) => {
      const member = members.find((m) => m.user.email.toLowerCase() === email);
      return { email, name: member ? personName(member.user) : null, confirmed: confirmed.includes(email) };
    }),
  };
}
