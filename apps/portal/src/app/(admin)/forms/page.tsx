import { getUserForms } from "@/lib/data-access/forms";
import { getAccountSite } from "@/lib/data-access/sites";
import { canBuildForms, getCurrentAccountId, getCurrentEntitlements, requireAuth } from "@/lib/auth-utils";
import { getEditorChanges, getSiteEditing } from "@/lib/site-tools";
import { openChat } from "@/lib/quick-edit/conversation";
import { liveSite, liveUrl } from "@/lib/site-live";
import { isCustomForm } from "@/lib/site-forms/state";
import { siteFormsTab } from "@/lib/site-forms/tab";
import { PageHeader } from "@/components/patterns/page-header";
import { DataTable } from "@/components/patterns/data-table";
import { EmptyState } from "@/components/patterns/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DeleteFormIcon } from "@/components/delete-form-icon";
import { FormCard } from "@/components/forms/form-card";
import { FormsChat, NewFormButton } from "@/components/forms/forms-chat";
import { DraftFormCard, SitesFormCard } from "@/components/forms/sites-form-card";
import { LastRead } from "@/components/sites/last-read";
import { SiteHoldProvider } from "@/components/sites/site-hold";
import { ViewToggle } from "@/components/forms/view-toggle";
import Link from "next/link";
import { FileText, Plus, ClipboardList } from "lucide-react";
import { PageContent } from "@/components/patterns/page-content";

type FormRow = Awaited<ReturnType<typeof getUserForms>>[number] & { published: boolean };

export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view: viewParam } = await searchParams;
  const view = viewParam === "list" ? "list" : "grid";

  const accountId = await getCurrentAccountId();

  if ((await getCurrentEntitlements()).sitesEnabled) {
    return <SitesForms accountId={accountId} />;
  }

  const forms = await getUserForms(accountId);

  const totalSubmissions = forms.reduce((sum, f) => sum + f._count.submissions, 0);
  const totalNew = forms.reduce((sum, f) => sum + f.newSubmissionsCount, 0);

  return (
    <PageContent>
      <div className="space-y-6">
        <PageHeader
          title="Forms"
          actions={
            forms.length > 0 ? (
              <>
                <ViewToggle view={view} />
                <CreateFormButton />
              </>
            ) : undefined
          }
        />

        {forms.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-9 w-9" />}
            title="No forms yet"
            description="Create your first form to start collecting submissions"
            action={<CreateFormButton />}
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {forms.length} {forms.length === 1 ? "form" : "forms"} &middot;{" "}
              {totalSubmissions} {totalSubmissions === 1 ? "submission" : "submissions"}
              {totalNew > 0 && (
                <span className="text-success-strong font-medium">
                  {" "}&middot; {totalNew} new
                </span>
              )}
            </p>

            {view === "grid" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {forms.map((form) => (
                  <FormCard key={form.id} form={form as FormRow} />
                ))}
              </div>
            ) : (
              <FormsListView forms={forms as FormRow[]} />
            )}
          </>
        )}
      </div>
    </PageContent>
  );
}

/** A Sites account's forms: the ones Canopy built into the site, and the ones the owner makes in Quick Edit (PRD D68). */
async function SitesForms({ accountId }: { accountId: string }) {
  const session = await requireAuth();
  const canBuild = await canBuildForms();
  // The site first: reading it brings the rows in line with it.
  const tab = await siteFormsTab(accountId);
  const forms = await getUserForms(accountId);
  const inDraft = (f: (typeof forms)[number]) => Boolean(f.key && tab?.inSite.includes(f.key));
  // Off the site, kept for its submissions; one put back is a draft again.
  const isRemoved = (f: (typeof forms)[number]) => f.state === "removed" && !inDraft(f);
  const removed = forms.filter(isRemoved);
  const builtIn = forms.filter((f) => !isCustomForm(f) && !isRemoved(f));
  const custom = forms
    .filter((f) => isCustomForm(f) && !isRemoved(f))
    .map((f): typeof f => (f.state === "removed" ? { ...f, state: "draft" } : tab?.takesForms && f.siteId && f.published && !inDraft(f) ? { ...f, state: "removing" } : f));
  const drafts = (tab?.drafts ?? []).filter((d) => !custom.some((f) => f.siteId && f.key === d.id));
  const [site, changes, editing, chat] = tab?.takesForms
    ? await Promise.all([
        getAccountSite(accountId),
        getEditorChanges(accountId, session.user.id),
        getSiteEditing(accountId, session.user.id),
        openChat(accountId, session.user.id, "NEW_FORM"),
      ])
    : [await getAccountSite(accountId), null, null, null];
  const live = site ? liveSite(site) : null;
  /** Where a form the owner made is on the site, while it is there. */
  const linkOf = (f: (typeof forms)[number]) => (live && f.ownerMade && f.key && f.published ? liveUrl(live, `/forms/${f.key}`) : null);
  /** Its id in the site's content, while it is there to edit. */
  const editIdOf = (f: (typeof forms)[number]) => (editing && f.siteId && f.key && tab?.inSite.includes(f.key) ? f.key : null);
  const showCustom = Boolean(tab?.takesForms) || custom.length > 0 || drafts.length > 0;

  const sections = (
    <PageContent width="wide">
      <div className="space-y-6">
        <PageHeader title="Forms" actions={canBuild ? <CreateFormButton /> : undefined} />
        {builtIn.length === 0 && !showCustom ? <EmptyState icon={<FileText className="h-9 w-9" />} title="No forms yet" /> : null}
        {builtIn.length > 0 ? (
          <FormSection title="Built-in">
            {builtIn.map((form) => (
              <SitesFormCard key={form.id} form={form} canBuild={canBuild} editId={editIdOf(form)} />
            ))}
          </FormSection>
        ) : null}
        {showCustom ? (
          <FormSection
            title="Custom"
            empty="No custom forms yet"
            action={editing ? <NewFormButton /> : null}
          >
            {drafts.map((draft) => (
              <DraftFormCard key={draft.id} siteId={tab!.siteId} id={draft.id} title={draft.title} questions={draft.questions} previewHref={`/preview/${tab!.siteId}/forms/${draft.id}`} />
            ))}
            {custom.map((form) => (
              <SitesFormCard key={form.id} form={form} canBuild={canBuild} link={linkOf(form)} editId={editIdOf(form)} siteId={editing && tab?.siteId} putBack={form.state === "removing" ? "Undo" : null} canDelete />
            ))}
          </FormSection>
        ) : null}
        {removed.length > 0 ? (
          <FormSection title="Removed" quiet>
            {removed.map((form) => (
              <SitesFormCard key={form.id} form={form} canBuild={canBuild} siteId={editing && tab?.siteId} putBack={form.ownerMade ? "Put back" : null} />
            ))}
          </FormSection>
        ) : null}
      </div>
    </PageContent>
  );
  return (
    <LastRead read={tab !== null}>
      {tab && editing ? (
        <SiteHoldProvider initial={editing}>
          <FormsChat siteId={tab.siteId} pending={changes?.pending ?? null} restored={chat}>
            {sections}
          </FormsChat>
        </SiteHoldProvider>
      ) : (
        sections
      )}
    </LastRead>
  );
}

function FormSection({ title, quiet = false, empty, action, children }: { title: string; quiet?: boolean; empty?: string; action?: React.ReactNode; children: React.ReactNode[] }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className={quiet ? "text-sm font-medium text-muted-foreground" : "font-heading text-xl font-semibold tracking-tight"}>{title}</h2>
        {action}
      </div>
      {children.flat().length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

function CreateFormButton() {
  return (
    <Link href="/forms/new">
      <Button>
        <Plus className="h-4 w-4" />
        Create Form
      </Button>
    </Link>
  );
}

function FormsListView({ forms }: { forms: FormRow[] }) {
  const columns = [
    {
      key: "name",
      header: "Name",
      cell: (form: FormRow) => (
        <Link href={`/forms/${form.id}`} className="font-medium hover:underline">
          {form.name}
        </Link>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (form: FormRow) =>
        form.published ? (
          <Badge variant="default" className="text-[11px]">Published</Badge>
        ) : (
          <Badge variant="outline" className="text-[11px]">Draft</Badge>
        ),
    },
    {
      key: "fields",
      header: "Fields",
      cell: (form: FormRow) => (
        <span className="text-sm text-muted-foreground">{form._count.fields}</span>
      ),
    },
    {
      key: "submissions",
      header: "Submissions",
      cell: (form: FormRow) => (
        <span className="text-sm text-muted-foreground">
          {form._count.submissions}
          {form.newSubmissionsCount > 0 && (
            <span className="text-success-strong font-medium">
              {" "}({form.newSubmissionsCount} new)
            </span>
          )}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (form: FormRow) => (
        <div className="flex gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Link href={`/forms/${form.id}?mode=submissions`}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="View submissions"
                >
                  <ClipboardList className="h-4 w-4" />
                </Button>
              </Link>
            </TooltipTrigger>
            <TooltipContent>View submissions</TooltipContent>
          </Tooltip>
          <DeleteFormIcon formId={form.id} formName={form.name} submissions={form._count.submissions} />
        </div>
      ),
    },
  ];

  return <DataTable columns={columns} data={forms} />;
}
