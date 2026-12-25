/**
 * Why a form takes no more responses, as its card and its page in the Forms
 * tab say it. What refuses a response is `closedBy` (submit-stages.ts) and
 * each route's published gate; this reads the same columns.
 */
export type FormState = "draft" | "removed" | "closed" | "full";

export const FORM_STATE_LABELS: Record<FormState, string> = { draft: "Draft", removed: "Removed", closed: "Closed", full: "Full" };

type Limits = { siteId: string | null; published: boolean; stopAt: Date | null; maxSubmissions: number | null };

/** `counted` is the form's responses that aren't spam, which is what its limit counts. */
export function formState(form: Limits, counted: number, now = new Date()): FormState | null {
  // A site's form that isn't published is one that left the site with responses to keep (copy.ts).
  if (!form.published) return form.siteId ? "removed" : "draft";
  if (form.stopAt && now > form.stopAt) return "closed";
  if (form.maxSubmissions && counted >= form.maxSubmissions) return "full";
  return null;
}
