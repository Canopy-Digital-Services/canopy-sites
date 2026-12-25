import { notFound, redirect } from "next/navigation";
import { serviceIndex, type Category } from "@canopy/site-contract";
import { FormsChat } from "@/components/forms/forms-chat";
import { SiteFormEditor } from "@/components/forms/site-form-editor";
import { EmptyState } from "@/components/patterns/empty-state";
import { PageContent } from "@/components/patterns/page-content";
import { PageHeader } from "@/components/patterns/page-header";
import { LastRead } from "@/components/sites/last-read";
import { SiteHoldProvider } from "@/components/sites/site-hold";
import { getCurrentAccountId, requireAuth } from "@/lib/auth-utils";
import { builderConfigured } from "@/lib/builder-client";
import { getAccountSite } from "@/lib/data-access/sites";
import { openChat } from "@/lib/quick-edit/conversation";
import { getDraftView, getEditorChanges, getSiteEditing, ToolError } from "@/lib/site-tools";
import { BUILDER_FAILED } from "@/lib/site-tools/builder-failure";
import { formsIn } from "@/lib/site-tools/forms";

export const dynamic = "force-dynamic";

/** A form in the site's content, by its id there: one that isn't published yet has no row to name. */
export default async function EditFormPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const session = await requireAuth();
  const accountId = await getCurrentAccountId();
  const site = await getAccountSite(accountId);
  if (!site || !builderConfigured()) notFound();
  const result = await readForm(accountId, site.id, key);

  if ("error" in result) {
    return (
      <LastRead read={false}>
        <PageContent>
          <div className="space-y-6">
            <PageHeader title="Edit form" backHref="/forms" />
            <EmptyState title="Your site couldn't be loaded" description={result.error} />
          </div>
        </PageContent>
      </LastRead>
    );
  }
  // Removed, here or by someone else: the list says what there is.
  if (!result.form) redirect("/forms");

  const [changes, editing, chat] = await Promise.all([
    getEditorChanges(accountId, session.user.id),
    getSiteEditing(accountId, session.user.id),
    openChat(accountId, session.user.id, "NEW_FORM"),
  ]);
  return (
    <LastRead read>
      <SiteHoldProvider initial={editing}>
        <FormsChat siteId={site.id} pending={changes.pending} restored={chat}>
          <SiteFormEditor key={key} siteId={site.id} initial={result.form} readAt={result.readAt} asked={result.asked} services={result.services} />
        </FormsChat>
      </SiteHoldProvider>
    </LastRead>
  );
}

async function readForm(accountId: string, siteId: string, key: string) {
  // Taken before the draft is read: a save after this may not be in it.
  const readAt = Date.now();
  try {
    const { content, published } = await getDraftView(accountId, siteId);
    return {
      readAt,
      form: formsIn(content).find((f) => f.id === key),
      asked: formsIn(published).find((f) => f.id === key)?.questions.map((q) => q.id) ?? [],
      services: [...new Set([...serviceIndex((content.services ?? []) as Category[]).values()].map((s) => s.name))],
    };
  } catch (err) {
    if (!(err instanceof ToolError)) throw err;
    return { error: err.message === BUILDER_FAILED.read ? "Try again in a moment." : err.message };
  }
}
