"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { createContext, useContext, useRef, useState } from "react";
import Image from "next/image";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { QuickEditChat, useChat, type RestoredChat } from "@/components/sites/quick-edit-chat";
import { blockedNotice, SiteNotice, useSiteHold } from "@/components/sites/site-hold";
import { useDraftBuild, type DraftState } from "@/components/sites/use-draft-build";
import { previewBuilding } from "@/lib/draft-build";
import { EDIT_FORM_OPENING, NEW_FORM_OPENING } from "@/lib/quick-edit/new-form";

type Pending = DraftState & { id: string; version: number };
/** A form by its id in the site's content, and the name its card shows. */
type SiteFormRef = { id: string; name: string };

const OpenChat = createContext<(form: SiteFormRef | null, button: HTMLButtonElement) => void>(() => {});

/**
 * The Forms tab's chat: Quick Edit in a dialog, for the site's forms. New form
 * and every form's Edit form open the same one, on that form. What it makes
 * goes live as any change does, from Preview.
 */
export function FormsChat({
  siteId,
  pending,
  restored,
  children,
}: {
  siteId: string;
  pending: Pending | null;
  /** The chat this person left here, when it isn't over. */
  restored: RestoredChat | null;
  children: React.ReactNode;
}) {
  const hold = useSiteHold();
  const blocked = blockedNotice(hold);
  const previewHref = `/preview/${siteId}`;
  const chat = useChat(restored);
  const [open, setOpen] = useState(false);
  /** The form whose card it was opened from; null from New form. */
  const [form, setForm] = useState<SiteFormRef | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <OpenChat.Provider
      value={(opened, button) => {
        buttonRef.current = button;
        chat.openedOn(opened?.id ?? null);
        setForm(opened);
        setOpen(true);
      }}
    >
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="flex h-[min(40rem,calc(100dvh-2rem))] flex-col gap-4 px-0 pb-4 sm:max-w-xl"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            // Back to the button that opened it, which the dialog can't know with several.
            e.preventDefault();
            buttonRef.current?.focus();
          }}
        >
          <DialogHeader className="flex-row items-center gap-3 px-6 text-left">
            <Image src="/illustrations/canopy-boy.svg" alt="" width={409} height={656} unoptimized className="h-16 w-auto shrink-0" />
            <DialogTitle>{form?.name ?? "New form"}</DialogTitle>
          </DialogHeader>
          {blocked ? <SiteNotice title={blocked} previewHref={hold.hasDraft ? previewHref : undefined} /> : null}
          <div hidden={blocked !== null} className={blocked ? undefined : "flex min-h-0 flex-1 flex-col gap-4"}>
            <QuickEditChat
              chat={chat}
              newForm
              opening={form ? EDIT_FORM_OPENING : NEW_FORM_OPENING}
              label="Your answer"
              previewHref={previewHref}
              pendingId={pending?.id ?? null}
              previewReady={pending ? !previewBuilding(pending) : false}
            />
          </div>
          {pending ? <WatchBuild key={`${pending.id}:${pending.version}`} pending={pending} /> : null}
        </DialogContent>
      </Dialog>
    </OpenChat.Provider>
  );
}

export function NewFormButton() {
  const openChat = useContext(OpenChat);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon" aria-label="New form" onClick={(e) => openChat(null, e.currentTarget)}>
          <Plus className="h-4 w-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>New form</TooltipContent>
    </Tooltip>
  );
}

/** On a form's card, whose whole face is a link: it sits above that. */
export function EditFormButton({ form }: { form: SiteFormRef }) {
  const openChat = useContext(OpenChat);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label="Edit form" onClick={(e) => openChat(form, e.currentTarget)}>
          <Pencil className="h-4 w-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Edit form</TooltipContent>
    </Tooltip>
  );
}

/** Has the page read the draft again once its preview is built, which readies the chat's Preview. */
function WatchBuild({ pending }: { pending: Pending }) {
  useDraftBuild(pending);
  return null;
}
