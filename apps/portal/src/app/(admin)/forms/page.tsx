import { getUserForms } from "@/lib/data-access/forms";
import { getAccountSite } from "@/lib/data-access/sites";
import { canBuildForms, getCurrentAccountId, getCurrentEntitlements, requireAuth } from "@/lib/auth-utils";
import { builderConfigured } from "@/lib/builder-client";
import { getEditorChanges, getSiteEditing } from "@/lib/site-tools";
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
import { NewFormButton } from "@/components/forms/new-form-button";
import { SitesFormCard } from "@/components/forms/sites-form-card";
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
  const forms = await getUserForms(accountId);

  if ((await getCurrentEntitlements()).sitesEnabled) {
    return <SitesForms accountId={accountId} forms={forms} />;
  }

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
async function SitesForms({ accountId, forms }: { accountId: string; forms: Awaited<ReturnType<typeof getUserForms>> }) {
  const session = await requireAuth();
  const canBuild = await canBuildForms();
  // A form with a hosted page stands alone, whoever made it.
  const isCustom = (f: (typeof forms)[number]) => f.ownerMade || (!f.siteId && f.type === "HOSTED");
  const builtIn = forms.filter((f) => !isCustom(f));
  const custom = forms.filter(isCustom);
  // A site whose forms are its own takes the owner's too; one still on an embedded form can't yet.
  const site = builderConfigured() && forms.some((f) => f.siteId) ? await getAccountSite(accountId) : null;
  const [changes, editing] = site
    ? await Promise.all([getEditorChanges(accountId, session.user.id), getSiteEditing(accountId, session.user.id)])
    : [null, null];

  return (
    <PageContent width="wide">
      <div className="space-y-6">
        <PageHeader title="Forms" actions={canBuild ? <CreateFormButton /> : undefined} />
        {forms.length === 0 ? <EmptyState icon={<FileText className="h-9 w-9" />} title="No forms yet" /> : null}
        {builtIn.length > 0 ? <FormSection title="Built-in" forms={builtIn} canBuild={canBuild} /> : null}
        {site || custom.length > 0 ? (
          <FormSection
            title="Custom"
            forms={custom}
            canBuild={canBuild}
            action={
              site && editing ? (
                <SiteHoldProvider initial={editing}>
                  <NewFormButton siteId={site.id} pending={changes?.pending ?? null} />
                </SiteHoldProvider>
              ) : null
            }
          />
        ) : null}
      </div>
    </PageContent>
  );
}

function FormSection({
  title,
  forms,
  canBuild,
  action,
}: {
  title: string;
  forms: Awaited<ReturnType<typeof getUserForms>>;
  canBuild: boolean;
  action?: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="font-heading text-xl font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {forms.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {forms.map((form) => (
            <SitesFormCard key={form.id} form={form} canBuild={canBuild} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No custom forms yet</p>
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
          <DeleteFormIcon formId={form.id} formName={form.name} />
        </div>
      ),
    },
  ];

  return <DataTable columns={columns} data={forms} />;
}
