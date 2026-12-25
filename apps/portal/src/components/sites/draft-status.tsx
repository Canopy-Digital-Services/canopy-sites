"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { createContext, useCallback, useContext, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { discardPendingChange, getDraftState } from "@/actions/site-editor";
import { discardQuestion } from "@/lib/site-hold-policy";
import { draftLabel, previewBuilding, previewFailed } from "@/lib/draft-build";
import { cn } from "@/lib/utils";
import { PreviewButton } from "./preview-button";

type Pending = { id: string; summary: string; status: string; buildStatus: string | null; error: string | null; by: string | null };

type Draft = {
  /** The site's draft; null when it has none, or before the first answer. */
  pending: Pending | null;
  siteId: string | null;
  /** Who else is making edits. */
  heldBy: string | null;
  discard: () => void;
  discarding: boolean;
};

/** The site's draft, read in one place for all that shows it (`DraftProvider`). */
export const DraftContext = createContext<Draft>({ pending: null, siteId: null, heldBy: null, discard: () => {}, discarding: false });

/** Fired by anything that changes the site's draft, so the chrome catches up at once. */
export const DRAFT_CHANGED = "canopy:draft";
/** Fired after a publish or a discard, so the canvas shows what is now live. */
export const DRAFT_PUBLISHED = "canopy:published";
/** Fired by an editing page when who has the site changes (PRD D64), or the site moves while they have it, so the chrome catches up with it. */
export const HOLD_CHANGED = "canopy:hold";
/** Carries the same news between the owner's tabs: Publish happens on the preview page's own tab. */
const CHANNEL = "canopy-sites-draft";

/** Tells this tab and the owner's other tabs that the draft changed or was published. */
export function announceDraft(kind: "changed" | "published") {
  window.dispatchEvent(new Event(kind === "published" ? DRAFT_PUBLISHED : DRAFT_CHANGED));
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(kind);
    channel.close();
  } catch {
    // No BroadcastChannel: the other tabs catch up on their next load.
  }
}

/** Follows the site's draft for the Sites chrome and the pages in it, whichever tab changes it. */
export function DraftProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [heldBy, setHeldBy] = useState<string | null>(null);
  const [discarding, startTransition] = useTransition();

  const load = useCallback(() => {
    getDraftState().then((result) => {
      if ("error" in result) return;
      setPending(result.pending);
      setSiteId(result.siteId);
      setHeldBy(result.heldBy);
    });
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(DRAFT_CHANGED, load);
    window.addEventListener(HOLD_CHANGED, load);
    // A page with no editing surface (Forms, Stats) hears nothing of who has the site: look again when it comes back into view.
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (e) => {
        load();
        if (e.data === "published") {
          window.dispatchEvent(new Event(DRAFT_PUBLISHED));
          router.refresh();
        }
      };
    } catch {
      // Without BroadcastChannel, a publish in another tab shows on the next load.
    }
    return () => {
      window.removeEventListener(DRAFT_CHANGED, load);
      window.removeEventListener(HOLD_CHANGED, load);
      document.removeEventListener("visibilitychange", onVisible);
      channel?.close();
    };
  }, [load, router]);

  // While the preview builds, check every two seconds until it's ready.
  useEffect(() => {
    if (!pending || !previewBuilding(pending)) return;
    const timer = setTimeout(load, 2000);
    return () => clearTimeout(timer);
  }, [pending, load]);

  function discard() {
    if (!pending) return;
    startTransition(async () => {
      const result = await discardPendingChange(pending.id);
      if ("error" in result) {
        toast.error(result.error);
        if (result.heldBy) setHeldBy(result.heldBy);
        return;
      }
      setPending(null);
      announceDraft("published");
      router.refresh();
    });
  }

  return <DraftContext.Provider value={{ pending, siteId, heldBy, discard, discarding }}>{children}</DraftContext.Provider>;
}

/** Where the draft stands, as dot plus text. */
function DraftLabel({ pending, className }: { pending: Pending; className?: string }) {
  const failed = previewFailed(pending);
  const dot = failed ? "bg-destructive" : "bg-amber-500";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
          {previewBuilding(pending) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />}
          {draftLabel(pending)}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{failed && pending.error ? pending.error : pending.summary}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The draft beside what was just changed: where it stands, and Preview. For a
 * page whose changes save as they are made, since on a phone the chrome's own
 * is inside the menu. Nothing when the site has no draft.
 */
export function DraftRow() {
  const { pending, siteId } = useContext(DraftContext);
  if (!pending || !siteId) return null;
  return (
    <div className="flex items-center justify-between gap-3 sm:justify-start">
      <DraftLabel pending={pending} />
      <PreviewButton href={`/preview/${siteId}`} building={previewBuilding(pending)} size="sm" />
    </div>
  );
}

/** Preview, for the end of a page that edits the draft. Nothing while there is no draft to preview. */
export function DraftPreviewButton() {
  const { pending, siteId } = useContext(DraftContext);
  return pending && siteId ? <PreviewButton href={`/preview/${siteId}`} building={previewBuilding(pending)} /> : null;
}

/**
 * Unpublished changes, Preview, and Discard, in the Sites chrome whichever tab
 * made the changes (PRD D38). Preview opens the preview page in a new tab,
 * the only place to publish (D47), once the preview has built. While someone
 * else is making edits (D64) the draft is theirs to discard, so Discard is left out; the tool layer
 * refuses it either way. Renders nothing when the site has no draft.
 */
export function DraftStatus() {
  const { pending, siteId, heldBy, discard, discarding } = useContext(DraftContext);
  if (!pending) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
      <DraftLabel pending={pending} className="hidden sm:flex" />
      {heldBy ? null : (
        <ConfirmDialog
          {...discardQuestion(pending.by)}
          onConfirm={discard}
          destructive
          trigger={
            <Button variant="ghost" size="sm" disabled={discarding}>
              Discard
            </Button>
          }
        />
      )}
      {siteId ? <PreviewButton href={`/preview/${siteId}`} building={previewBuilding(pending)} size="sm" /> : null}
    </div>
  );
}
