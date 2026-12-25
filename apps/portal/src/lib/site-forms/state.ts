/**
 * Why a form takes no more responses, as its card and its page in the Forms
 * tab say it. What refuses a response is `closedBy` (submit-stages.ts) and
 * each route's published gate; this reads the same columns.
 */
export type FormState = "draft" | "removing" | "removed" | "closed" | "full";

export const FORM_STATE_LABELS: Record<FormState, string> = { draft: "Draft", removing: "Removed when you publish", removed: "Removed", closed: "Closed", full: "Full" };

type Limits = { siteId: string | null; published: boolean; stopAt: Date | null; maxSubmissions: number | null };

/** `counted` is the form's responses that aren't spam, which is what its limit counts. */
export function formState(form: Limits, counted: number, now = new Date()): FormState | null {
  // A site's form that isn't published is one that left the site with responses to keep (copy.ts).
  if (!form.published) return form.siteId ? "removed" : "draft";
  if (form.stopAt && now > form.stopAt) return "closed";
  if (form.maxSubmissions && counted >= form.maxSubmissions) return "full";
  return null;
}

/**
 * Whether a form is the owner's own, for them to find under Custom and delete.
 * On a site that is one they made there. Off it, it is any but a published
 * embed, which may be the one Canopy put in a page of theirs.
 */
export function isCustomForm(form: { siteId: string | null; ownerMade: boolean; type: "HOSTED" | "EMBEDDED" | null; published: boolean }): boolean {
  return form.siteId ? form.ownerMade : form.type === "HOSTED" || !form.published;
}
