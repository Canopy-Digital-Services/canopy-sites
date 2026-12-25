"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteSiteForm, putBackSiteForm } from "@/actions/site-editor";
import { DeleteFormButton } from "@/components/delete-form-icon";
import { announceDraft } from "@/components/sites/draft-status";
import { Button } from "@/components/ui/button";
import type { RemovedForm } from "@/lib/site-forms/removing";

const NOT_DONE = { error: "That didn't save. Try again." };

function usePutBack(siteId: string) {
  const router = useRouter();
  return async (formId: string, removed?: RemovedForm) => {
    const result = await putBackSiteForm({ siteId, formId, removed }).catch(() => NOT_DONE);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    announceDraft("changed");
    router.refresh();
  };
}

/** Takes a form the owner made off their site's draft. One that is live asks first; one that never was goes at once. */
export function RemoveFormButton({
  siteId,
  formId,
  title,
  live,
  submissions,
  onEditPage = false,
  className,
}: {
  siteId: string;
  formId: string;
  title: string;
  /** It is on the published site. */
  live: boolean;
  submissions: number;
  /** The page it is on goes with it. */
  onEditPage?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const putBack = usePutBack(siteId);

  const remove = async () => {
    const result = await deleteSiteForm({ siteId, formId }).catch(() => NOT_DONE);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    announceDraft("changed");
    toast.success(live ? `"${title}" comes off your site when you publish` : `"${title}" deleted`, {
      duration: 10_000,
      action: { label: "Undo", onClick: () => void putBack(formId, result.removed) },
    });
    if (onEditPage) router.push("/forms");
    router.refresh();
  };

  const kept = submissions === 0 ? "" : submissions === 1 ? " Its 1 submission is kept." : ` Its ${submissions} submissions are kept.`;
  return (
    <DeleteFormButton
      confirm={live ? `When you publish, "${title}" comes off your site and its link stops working.${kept}` : null}
      onDelete={remove}
      className={className}
    />
  );
}

/** Undo for a live form on its way out, and Put back for one that has left. */
export function PutBackButton({ siteId, formId, label }: { siteId: string; formId: string; label: "Undo" | "Put back" }) {
  const putBack = usePutBack(siteId);
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="ghost" size="sm" className="relative z-10" disabled={pending} onClick={() => startTransition(() => putBack(formId))}>
      {label}
    </Button>
  );
}
