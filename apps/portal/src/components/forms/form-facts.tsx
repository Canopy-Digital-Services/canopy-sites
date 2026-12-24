// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { CopyLinkButton } from "@/components/forms/copy-link-button";
import { FormStateBadge } from "@/components/forms/sites-form-card";
import type { FormState } from "@/lib/site-forms/state";

/** The last day a form is open, from the instant that day ends where the business is (copy.ts). */
function closingDay(stopAt: Date, timeZone: string): string {
  const day = new Date(stopAt.getTime() - 1);
  const sameYear = day.getUTCFullYear() === new Date().getUTCFullYear();
  return day.toLocaleDateString("en-US", { timeZone, month: "long", day: "numeric", year: sameYear ? undefined : "numeric" });
}

/**
 * What the owner of a site's form needs beside its submissions: where it is,
 * to share it, and what stops it taking more. Nothing for a form with none of them.
 */
export function FormFacts({
  state,
  link,
  stopAt,
  timeZone,
  limit,
}: {
  state: FormState | null;
  link: string | null;
  stopAt: Date | null;
  timeZone: string;
  limit: { counted: number; max: number } | null;
}) {
  if (!state && !link && !stopAt && !limit) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
      {state ? <FormStateBadge state={state} /> : null}
      {link ? (
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate">{link.replace(/^https?:\/\//, "")}</span>
          <CopyLinkButton link={link} />
        </span>
      ) : null}
      {stopAt ? (
        <span>
          {state === "closed" ? "Closed" : "Closes"} {closingDay(stopAt, timeZone)}
        </span>
      ) : null}
      {limit ? (
        <span>
          {Math.min(limit.counted, limit.max)} of {limit.max} submissions
        </span>
      ) : null}
    </div>
  );
}
