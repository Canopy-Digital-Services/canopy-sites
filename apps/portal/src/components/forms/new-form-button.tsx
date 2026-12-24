"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useState } from "react";
import Image from "next/image";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { QuickEditChat, useChat } from "@/components/sites/quick-edit-chat";
import { blockedNotice, SiteNotice, useSiteHold } from "@/components/sites/site-hold";
import { useDraftBuild, type DraftState } from "@/components/sites/use-draft-build";
import { previewBuilding } from "@/lib/draft-build";
import { NEW_FORM_OPENING } from "@/lib/quick-edit/new-form";

type Pending = DraftState & { id: string; version: number };

/** New form: Quick Edit in a dialog, started on making one. The form goes live as any change does, from Preview. */
export function NewFormButton({ siteId, pending }: { siteId: string; pending: Pending | null }) {
  const hold = useSiteHold();
  const blocked = blockedNotice(hold);
  const previewHref = `/preview/${siteId}`;
  // Held here, above the dialog: closing it keeps the conversation, which starts over once its draft is published or discarded.
  const chat = useChat();
  const draftId = pending?.id ?? null;
  const [lastDraftId, setLastDraftId] = useState(draftId);
  if (draftId !== lastDraftId) {
    setLastDraftId(draftId);
    if (!draftId) chat.reset();
  }

  return (
    <Dialog>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <Button size="icon" aria-label="New form">
              <Plus className="h-4 w-4" />
            </Button>
          </DialogTrigger>
        </TooltipTrigger>
        <TooltipContent>New form</TooltipContent>
      </Tooltip>
      <DialogContent className="flex h-[min(40rem,calc(100dvh-2rem))] flex-col gap-4 px-0 pb-4 sm:max-w-xl" aria-describedby={undefined}>
        <DialogHeader className="flex-row items-center gap-3 px-6 text-left">
          <Image src="/illustrations/canopy-boy.svg" alt="" width={409} height={656} unoptimized className="h-16 w-auto shrink-0" />
          <DialogTitle>New form</DialogTitle>
        </DialogHeader>
        {blocked ? <SiteNotice title={blocked} previewHref={hold.hasDraft ? previewHref : undefined} /> : null}
        <div hidden={blocked !== null} className={blocked ? undefined : "flex min-h-0 flex-1 flex-col gap-4"}>
          <QuickEditChat
            chat={chat}
            newForm
            opening={NEW_FORM_OPENING}
            label="Your answer"
            previewHref={previewHref}
            pendingId={pending?.id ?? null}
            previewReady={pending ? !previewBuilding(pending) : false}
          />
        </div>
        {pending ? <WatchBuild key={`${pending.id}:${pending.version}`} pending={pending} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Has the page read the draft again once its preview is built, which readies the chat's Preview. */
function WatchBuild({ pending }: { pending: Pending }) {
  useDraftBuild(pending);
  return null;
}
