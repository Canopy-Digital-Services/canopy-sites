/**
 * Taking a form an owner made off their site, and putting one back (PRD D68).
 * Both are edits to the site's draft like any other, so a published form's
 * page stays up until they publish, and its submissions are never touched.
 */
import type { Question, SiteForm } from "@canopy/site-contract";
import { prisma } from "@/lib/db";
import { getAccountTimeZone } from "@/lib/data-access/accounts";
import { getDraftView, saveDraft, ToolError, type ToolContext } from "@/lib/site-tools";
import { formsIn } from "@/lib/site-tools/forms";
import { questionType } from "./questions";

/** What Undo puts back: the form as the draft had it, ahead of the form it stood ahead of. */
export interface RemovedForm {
  form: SiteForm;
  before: string | null;
}

export async function removeForm(ctx: ToolContext, siteId: string, formId: string): Promise<RemovedForm> {
  const forms = formsIn((await getDraftView(ctx.accountId, siteId)).content);
  const at = forms.findIndex((f) => f.id === formId);
  if (at < 0) throw new ToolError("This form isn't on your site any more.");
  if (forms[at].madeByCanopy) throw new ToolError("Canopy built this form into your site, so taking it off is Canopy's to do.");
  await saveDraft(ctx, siteId, { ops: [{ op: "remove", address: `forms/${formId}` }] });
  return { form: forms[at], before: forms[at + 1]?.id ?? null };
}

/**
 * Puts a form back in the draft under the id it had: as `removed` has it, or
 * as the site has it published, or, once it is off the site, as its row and
 * questions last were. Its row is found again by that id (copy.ts), so its
 * submissions and its link are its own again.
 */
export async function putBackForm(ctx: ToolContext, siteId: string, formId: string, removed?: RemovedForm): Promise<void> {
  const view = await getDraftView(ctx.accountId, siteId);
  const forms = formsIn(view.content);
  if (forms.some((f) => f.id === formId)) throw new ToolError("This form is already on your site.");
  const published = formsIn(view.published);
  const at = published.findIndex((f) => f.id === formId);

  const form = removed ? removed.form : at >= 0 ? published[at] : await lastKnown(ctx.accountId, view.site.id, formId);
  if (!form || form.id !== formId) throw new ToolError("This form can't be put back.");
  // Before the first of the forms that followed it which is still there.
  const after = removed ? [removed.before] : published.slice(at + 1).map((f) => f.id);
  const before = at < 0 && !removed ? undefined : after.find((id) => forms.some((f) => f.id === id));
  await saveDraft(ctx, siteId, { ops: [{ op: "add", address: "forms", value: form, ...(before ? { before } : {}) }] });
}

/** A form that has left the site, from the row that keeps its submissions. Null when there is none, or Canopy built it. */
async function lastKnown(accountId: string, siteId: string, key: string): Promise<SiteForm | null> {
  const row = await prisma.form.findFirst({
    where: { accountId, siteId, key, ownerMade: true },
    include: { fields: { where: { retiredAt: null }, orderBy: { order: "asc" } } },
  });
  if (!row) return null;
  const questions = row.fields.flatMap((f): Question[] => {
    const type = questionType(f.type);
    if (!type) return [];
    const choices = (f.options as { options?: Array<{ value: string }> } | null)?.options?.map((o) => o.value);
    return [
      {
        id: f.name,
        type,
        label: f.label,
        ...(f.helpText && { help: f.helpText }),
        ...(f.required && { required: true }),
        ...((type === "choose-one" || type === "choose-several") && { choices }),
      },
    ];
  });
  return {
    id: key,
    title: row.title ?? row.name,
    ...(row.description && { description: row.description }),
    questions,
    ...(row.successMessage && { thanks: row.successMessage }),
    // The row holds the instant its last day ends.
    ...(row.stopAt && { closesOn: new Date(row.stopAt.getTime() - 1).toLocaleDateString("en-CA", { timeZone: await getAccountTimeZone(accountId) }) }),
    ...(row.maxSubmissions && { places: row.maxSubmissions }),
  };
}
