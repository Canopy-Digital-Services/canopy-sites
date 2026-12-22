"use client";

import Form from "next/form";
import Link from "next/link";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ToggleLinkGroup, ToggleLinkItem } from "@/components/ui/toggle-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DataTable } from "@/components/patterns/data-table";
import { EmptyState } from "@/components/patterns/empty-state";
import { ArrowRight, Download, ChevronDown, FileText, CheckCheck, Search } from "lucide-react";
import { markAllSubmissionsRead } from "@/actions/forms";
import { LocalTime } from "@/components/local-time";

type Submission = {
  id: string;
  createdAt: string;
  status: string;
  preview: string;
};

type SubmissionsContentProps = {
  formId: string;
  submissions: Submission[];
  statusFilter: string;
  /**
   * What the list is searched for, "" for nothing: a Sites account's list,
   * whose rows also open from their first column, since it is read on a
   * phone. Unset is the builder's tab.
   */
  search?: string;
  /** How many Show more asks for, when there are more. */
  showMore?: number;
};

export function SubmissionsContent({
  formId,
  submissions,
  statusFilter,
  search,
  showMore,
}: SubmissionsContentProps) {
  const [isPending, startTransition] = useTransition();
  const hasNew = submissions.some((s) => s.status === "NEW");

  function handleMarkAllRead() {
    startTransition(async () => {
      await markAllSubmissionsRead(formId);
    });
  }

  const listHref = (status: string, show?: number) => {
    const params = new URLSearchParams({ mode: "submissions", status });
    if (search) params.set("q", search);
    if (show) params.set("show", String(show));
    return `?${params}`;
  };

  const builderColumns = [
    {
      key: "date",
      header: "Date",
      cell: (s: Submission) => (
        <span className="text-sm">
          <LocalTime value={s.createdAt} />
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (s: Submission) => (
        <Badge variant={s.status === "NEW" ? "default" : "secondary"}>
          {s.status}
        </Badge>
      ),
    },
    {
      key: "preview",
      header: "Preview",
      cell: (s: Submission) => (
        <span className="text-sm truncate max-w-md">
          {s.preview || (
            <span className="text-muted-foreground">&mdash;</span>
          )}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (s: Submission) => (
        <Link href={`/forms/${formId}/submissions/${s.id}`}>
          <Button variant="ghost" size="sm">
            View
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      ),
    },
  ];

  const [date, status, preview] = builderColumns;
  const columns =
    search === undefined
      ? builderColumns
      : [
          {
            ...preview,
            cell: (s: Submission) => (
              <Link href={`/forms/${formId}/submissions/${s.id}`} className="font-medium hover:underline">
                {s.preview || "View"}
              </Link>
            ),
          },
          date,
          status,
        ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {search !== undefined && (
        <Form action={`/forms/${formId}`} role="search" className="flex gap-2 max-w-md">
          <input type="hidden" name="mode" value="submissions" />
          <input type="hidden" name="status" value={statusFilter} />
          <Input key={search} type="search" name="q" defaultValue={search} aria-label="Search submissions" />
          <Button type="submit" variant="outline">
            <Search className="h-4 w-4" />
            Search
          </Button>
        </Form>
      )}
      <div className="flex gap-4 flex-wrap items-center">
        <ToggleLinkGroup aria-label="Status">
          {[
            { value: "all", label: "All" },
            { value: "NEW", label: "New" },
            { value: "READ", label: "Read" },
            { value: "ARCHIVED", label: "Archived" },
            { value: "spam", label: "Spam" },
          ].map((option) => (
            <ToggleLinkItem
              key={option.value}
              href={listHref(option.value)}
              active={statusFilter === option.value}
            >
              {option.label}
            </ToggleLinkItem>
          ))}
        </ToggleLinkGroup>

        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className={`gap-2 ${!hasNew ? "invisible" : ""}`}
            onClick={handleMarkAllRead}
            disabled={isPending || !hasNew}
          >
            <CheckCheck className="h-4 w-4" />
            Mark all as read
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <Download className="h-4 w-4" />
                Export
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/forms/${formId}/submissions/export?format=csv`}>
                  Export CSV
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/forms/${formId}/submissions/export?format=json`}>
                  Export JSON
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {submissions.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-9 w-9" />}
          title={
            search ? `No submissions match “${search}”` :
            statusFilter === "all" ? "No submissions yet" :
            statusFilter === "NEW" ? "No new submissions" :
            statusFilter === "READ" ? "No read submissions" :
            statusFilter === "ARCHIVED" ? "No archived submissions" :
            statusFilter === "spam" ? "No spam submissions" :
            "No submissions"
          }
        />
      ) : (
        <DataTable columns={columns} data={submissions} />
      )}
      {showMore && (
        <div className="flex justify-center">
          <Button variant="outline" asChild>
            <Link href={listHref(statusFilter, showMore)} scroll={false}>
              Show more
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
