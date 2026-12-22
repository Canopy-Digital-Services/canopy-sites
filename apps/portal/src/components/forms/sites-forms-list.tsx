import Link from "next/link";
import { Pencil } from "lucide-react";
import { DataTable } from "@/components/patterns/data-table";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type SitesForm = {
  id: string;
  name: string;
  siteId: string | null;
  newSubmissionsCount: number;
  _count: { submissions: number };
};

/**
 * A Sites account's forms: each opens onto its own submissions. Its owner
 * reads forms and never builds one (PRD D67), so only an operator acting as
 * them (`canBuild`) gets the way into the builder.
 */
export function SitesFormsList({ forms, canBuild }: { forms: SitesForm[]; canBuild: boolean }) {
  const columns = [
    {
      key: "name",
      header: "Name",
      cell: (form: SitesForm) => (
        <Link href={`/forms/${form.id}`} className="font-medium hover:underline">
          {form.name}
        </Link>
      ),
    },
    {
      key: "submissions",
      header: "Submissions",
      cell: (form: SitesForm) => (
        <span className="text-sm text-muted-foreground">
          {form._count.submissions}
          {form.newSubmissionsCount > 0 && (
            <span className="text-success-strong font-medium"> ({form.newSubmissionsCount} new)</span>
          )}
        </span>
      ),
    },
    ...(canBuild
      ? [
          {
            key: "actions",
            header: "Actions",
            // A form on the site is built in the site's content.
            cell: (form: SitesForm) => form.siteId ? null : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Edit form" asChild>
                    <Link href={`/forms/${form.id}?mode=edit`}>
                      <Pencil className="h-4 w-4" />
                    </Link>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Edit form</TooltipContent>
              </Tooltip>
            ),
          },
        ]
      : []),
  ];

  return <DataTable columns={columns} data={forms} />;
}
