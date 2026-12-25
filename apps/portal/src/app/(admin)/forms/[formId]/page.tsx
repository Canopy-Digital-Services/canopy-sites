import Link from "next/link";
import { Pencil } from "lucide-react";
import { canBuildForms, getCurrentAccountId } from "@/lib/auth-utils";
import { getOwnedForm } from "@/lib/data-access/forms";
import { getAccountOwnerEmail } from "@/lib/data-access/memberships";
import { notFound } from "next/navigation";
import { FormWorkspace } from "@/components/forms/form-workspace";
import { SubmissionsContent } from "@/components/forms/submissions-content";
import { PageContent } from "@/components/patterns/page-content";
import { PageHeader } from "@/components/patterns/page-header";
import { Button } from "@/components/ui/button";
import { listSubmissions } from "@/lib/data-access/submissions";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import { formatPublishDisabledReason } from "@/lib/copy/plans";
import { FormFacts } from "@/components/forms/form-facts";
import { builderConfigured } from "@/lib/builder-client";
import { editFormPath } from "@/lib/site-forms/questions";
import { siteFormFacts } from "@/lib/site-forms/tab";

const PAGE_SIZE = 50;

export default async function FormViewRoute({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{ mode?: string; status?: string; q?: string; show?: string }>;
}) {
  const { formId } = await params;
  const { mode, status: statusParam, q: query, show } = await searchParams;
  const accountId = await getCurrentAccountId();

  let form;
  try {
    form = await getOwnedForm(formId, accountId);
  } catch {
    notFound();
  }

  const apiUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "http://localhost:3006"
  ).replace(/\/$/, "");

  const statusFilter = statusParam || "all";

  const entitlements = await getAccountEntitlements(accountId);

  // A Sites account's form is its submissions; the builder is the operator's,
  // acting as the client.
  if (entitlements.sitesEnabled) {
    // A form on the site is built in the site's content, not here.
    const canBuild = !form.siteId && form.type !== null && (await canBuildForms());
    if (!canBuild || (mode !== "edit" && mode !== "publish")) {
      const take = Math.max(PAGE_SIZE, Number.parseInt(show ?? "", 10) || 0);
      const { submissions, hasMore } = await listSubmissions(form, { status: statusFilter, query, take });
      // On the site, so in its content to edit.
      const editHref = canBuild ? `/forms/${form.id}?mode=edit` : form.siteId && form.key && form.published && builderConfigured() ? editFormPath(form.key) : null;
      const facts = form.siteId ? await siteFormFacts(form) : null;
      return (
        <PageContent>
          <div className="space-y-6">
            <PageHeader
              title={form.name}
              backHref="/forms"
              actions={
                editHref ? (
                  <Button variant="outline" asChild>
                    <Link href={editHref}>
                      <Pencil className="h-4 w-4" />
                      Edit form
                    </Link>
                  </Button>
                ) : undefined
              }
            />
            {facts ? <FormFacts {...facts} /> : null}
            <SubmissionsContent
              formId={form.id}
              submissions={submissions}
              statusFilter={statusFilter}
              search={query ?? ""}
              showMore={hasMore ? take + PAGE_SIZE : undefined}
            />
          </div>
        </PageContent>
      );
    }
  }

  if (!form.type) notFound();

  const submissions =
    mode === "submissions" ? (await listSubmissions(form, { status: statusFilter })).submissions : [];

  // The account's owner, not the session user: an operator acting as a client (PRD D49) builds the client's form.
  const ownerEmail = await getAccountOwnerEmail(accountId);
  const publishDisabledReason =
    !form.published && !entitlements.canPublishAnother
      ? formatPublishDisabledReason(
          entitlements.planDisplayName,
          entitlements.maxPublishedForms
        )
      : undefined;

  return (
    <FormWorkspace
      apiUrl={apiUrl}
      ownerEmail={ownerEmail ?? ""}
      form={{ ...form, type: form.type }}
      submissions={submissions}
      statusFilter={statusFilter}
      publishDisabledReason={publishDisabledReason}
    />
  );
}
