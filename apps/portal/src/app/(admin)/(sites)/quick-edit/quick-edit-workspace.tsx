"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { discardPendingChange } from "@/actions/site-editor";
import { announceDraft } from "@/components/sites/draft-status";
import { QuickEditChat, useChat, type RestoredChat } from "@/components/sites/quick-edit-chat";
import { useDraftBuild, type DraftState } from "@/components/sites/use-draft-build";
import { blockedNotice, SiteNotice, useSiteHold } from "@/components/sites/site-hold";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { discardQuestion, theirChanges } from "@/lib/site-hold-policy";
import { LocalTime } from "@/components/local-time";
import { PreviewButton } from "@/components/sites/preview-button";
import { previewBuilding, previewFailed } from "@/lib/draft-build";

/** `by` is who last changed the draft, when that isn't the person looking (PRD D64). */
type Pending = { id: string; summary: string; status: string; buildStatus: string | null; version: number; error: string | null; by: string | null };
type Recent = { id: string; summary: string; publishedAt: string | null; by: string | null };
export type SentRequest = { id: string; summary: string; status: "OPEN" | "DONE" | "DECLINED"; sentAt: string | null; note: string | null };

export function QuickEditWorkspace({
  siteId,
  examples,
  restored,
  pagesCard,
  pending,
  recent,
  requests,
}: {
  siteId: string;
  /** The chat this person left here, when it isn't over. */
  restored: RestoredChat | null;
  /** Example requests from the site's own content (src/lib/quick-edit/examples.ts), streamed with it. */
  examples: Promise<string[]>;
  /** Streamed by the server: listing pages waits on the site's content. */
  pagesCard: React.ReactNode;
  pending: Pending | null;
  recent: Recent[];
  /** What the owner sent Canopy (PRD D34), newest first. */
  requests: SentRequest[];
}) {
  // Why this person can't edit, where the chat would be (PRD D64). While someone else is making
  // edits, the draft is theirs to preview and discard, and is offered only as a Preview beside
  // their name. Once they have stopped, their draft's card is back with Preview and Discard: it
  // has to be published or discarded before anyone else edits. The chat stays mounted
  // underneath, so a conversation is still there when the site is free.
  const hold = useSiteHold();
  const blocked = blockedNotice(hold);
  const previewHref = `/preview/${siteId}`;
  const chat = useChat(restored);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0">
        {blocked ? <SiteNotice title={blocked} previewHref={hold.by && hold.hasDraft ? previewHref : undefined} /> : null}
        <div hidden={blocked !== null}>
          <Card className="flex min-h-[28rem] flex-col">
            <CardHeader>
              <CardTitle className="font-heading">How can I help?</CardTitle>
            </CardHeader>
            <QuickEditChat
              examples={examples}
              chat={chat}
              label="How can I help?"
              previewHref={previewHref}
              pendingId={pending?.id ?? null}
              previewReady={pending ? !previewBuilding(pending) : false}
              previewClassName="lg:hidden"
            />
          </Card>
        </div>
      </div>
      <div className="space-y-6">
        {/* Each version of the draft is its own build, so a new one starts the card over. */}
        {pending && !hold.by ? <PendingChange key={`${pending.id}:${pending.version}`} pending={pending} siteId={siteId} /> : null}
        <SentRequests requests={requests} />
        {pagesCard}
        <RecentChanges recent={recent} />
      </div>
    </div>
  );
}

function StatusLine({ state }: { state: DraftState }) {
  if (state.status === "PREVIEWED") {
    return (
      <span className="flex items-center gap-2 text-sm">
        <span className="h-2 w-2 rounded-full bg-success" />
        Preview ready
      </span>
    );
  }
  if (state.status === "FAILED" || previewFailed(state)) {
    // A failed draft's error says why on its own; a failed build's is what to do next.
    const text =
      state.status === "FAILED"
        ? (state.error ?? "The preview couldn't be built.")
        : ["The preview couldn't be built.", state.error].filter(Boolean).join(" ");
    return (
      <span className="flex items-start gap-2 text-sm text-destructive">
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-destructive" />
        {text}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      Building preview…
    </span>
  );
}

/** The draft, with Preview (a new tab, where Publish lives, PRD D47) and Discard. */
function PendingChange({ pending, siteId }: { pending: Pending; siteId: string }) {
  const router = useRouter();
  const { refused } = useSiteHold();
  const state = useDraftBuild(pending);
  const [isPending, startTransition] = useTransition();
  const waiting = previewBuilding(state);

  function discard() {
    startTransition(async () => {
      const result = await discardPendingChange(pending.id);
      if ("error" in result) {
        toast.error(result.error);
        refused(result);
      } else {
        announceDraft("published");
      }
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading">{pending.by ? theirChanges(pending.by) : "Change waiting for you"}</CardTitle>
        <CardDescription>{pending.summary}</CardDescription>
      </CardHeader>
      <CardContent>
        <StatusLine state={state} />
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <PreviewButton href={`/preview/${siteId}`} building={waiting} />
        {/* Asks first, as the Sites chrome's Discard does, and says whose when it's someone else's work. */}
        <ConfirmDialog
          {...discardQuestion(pending.by)}
          onConfirm={discard}
          destructive
          trigger={
            <Button variant="ghost" disabled={isPending}>
              Discard
            </Button>
          }
        />
      </CardFooter>
    </Card>
  );
}

const REQUEST_STATUS: Record<SentRequest["status"], { label: string; dot: string }> = {
  OPEN: { label: "With Michael", dot: "bg-primary" },
  DONE: { label: "Done", dot: "bg-success" },
  DECLINED: { label: "Not done", dot: "bg-muted-foreground" },
};

/** What the owner sent Canopy and where each stands, with Michael's note when he left one (PRD D34). */
function SentRequests({ requests }: { requests: SentRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading">Sent to Michael</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="space-y-1 text-sm">
              <p>{r.summary}</p>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={`h-2 w-2 shrink-0 rounded-full ${REQUEST_STATUS[r.status].dot}`} />
                <span>
                  {REQUEST_STATUS[r.status].label}
                  {r.sentAt ? (
                    <>
                      {" · "}
                      <LocalTime value={r.sentAt} format="date" />
                    </>
                  ) : null}
                </span>
              </p>
              {r.note ? <p className="whitespace-pre-wrap text-muted-foreground">{r.note}</p> : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function RecentChanges({ recent }: { recent: Recent[] }) {
  if (recent.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading">Recently published</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {recent.map((c) => (
            <li key={c.id} className="text-sm">
              <p>{c.summary}</p>
              <p className="text-xs text-muted-foreground">
                {c.publishedAt ? <LocalTime value={c.publishedAt} /> : null}
                {c.by ? ` · ${c.by}` : null}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
