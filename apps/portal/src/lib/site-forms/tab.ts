/** What the Forms tab reads from a Sites account's site, beside the form rows. */
import type { Form } from "@prisma/client";
import { builderConfigured } from "@/lib/builder-client";
import { getAccountTimeZone } from "@/lib/data-access/accounts";
import { getAccountSite } from "@/lib/data-access/sites";
import { prisma } from "@/lib/db";
import { liveSite, liveUrl } from "@/lib/site-live";
import { getContentView, ToolError } from "@/lib/site-tools";
import { formsIn } from "@/lib/site-tools/forms";
import { drawnQuestions } from "./copy";
import { formState } from "./state";

export interface SiteFormsTab {
  siteId: string;
  /** The site keeps forms in its content, so the owner can make one (PRD D68). */
  takesForms: boolean;
  /** The ids of the forms in the site's content, the draft's included: the ones Quick Edit can change. */
  inSite: string[];
  /** The owner's forms that are in the draft and not on the site yet. */
  drafts: Array<{ id: string; title: string; questions: ReturnType<typeof drawnQuestions> }>;
}

/**
 * Reads the site, which brings its form rows in line with it (copy.ts): call
 * this before reading the rows. Null for an account with no site the builder
 * can read just now; the tab then shows the rows alone.
 */
export async function siteFormsTab(accountId: string): Promise<SiteFormsTab | null> {
  if (!builderConfigured()) return null;
  try {
    const view = await getContentView(accountId);
    const live = formsIn(view.published);
    return {
      siteId: view.site.id,
      takesForms: view.collections.includes("forms"),
      inSite: formsIn(view.content).map((f) => f.id),
      drafts: formsIn(view.content)
        .filter((f) => !f.madeByCanopy && !live.some((p) => p.id === f.id))
        .map((f) => ({ id: f.id, title: f.title, questions: drawnQuestions(f, view.content) })),
    };
  } catch (err) {
    if (err instanceof ToolError) return null;
    throw err;
  }
}

/** What a site's form shows above its submissions (`FormFacts`). `form` is a row its account's ownership check returned. */
export async function siteFormFacts(form: Pick<Form, "id" | "accountId" | "siteId" | "key" | "ownerMade" | "published" | "stopAt" | "maxSubmissions">) {
  const [counted, timeZone, site] = await Promise.all([
    form.maxSubmissions ? prisma.submission.count({ where: { formId: form.id, isSpam: false } }) : 0,
    getAccountTimeZone(form.accountId),
    getAccountSite(form.accountId),
  ]);
  const live = site ? liveSite(site) : null;
  return {
    state: formState(form, counted),
    link: live && form.ownerMade && form.key && form.published ? liveUrl(live, `/forms/${form.key}`) : null,
    stopAt: form.stopAt,
    timeZone,
    limit: form.maxSubmissions ? { counted, max: form.maxSubmissions } : null,
  };
}
