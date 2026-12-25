"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { Suspense, use, useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { unstable_isUnrecognizedActionError as isFromOldPage, useRouter } from "next/navigation";
import { Loader2, Pencil, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardContent, CardFooter } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { sendQuickEdit } from "@/actions/site-editor";
import { announceDraft, DRAFT_PUBLISHED } from "@/components/sites/draft-status";
import { HelpRequestCard, type DraftedRequest } from "@/components/sites/help-request-card";
import { AttachedPhotos, AttachPhotoButton, imageFiles, SentPhotos, usePhotos, type AttachedPhoto } from "@/components/sites/photo-attach";
import { PreviewButton } from "@/components/sites/preview-button";
import { useSiteHold } from "@/components/sites/site-hold";
import type { RestoredTurn } from "@/lib/quick-edit/conversation";
import { editFormPath } from "@/lib/site-forms/questions";
import { PHOTOS_PER_MESSAGE } from "@/lib/site-media/upload";
import { cn } from "@/lib/utils";

/** `photoNames` stands for the photos of a message that was put back: the browser's copies went with the page they were picked on. */
type ChatMessage = {
  id: number;
  role: "owner" | "assistant";
  text: string;
  photos?: AttachedPhoto[];
  photoNames?: string[];
  helpRequest?: DraftedRequest;
  changeSetId?: string;
  /** The form it made or changed. */
  formId?: string;
};
/** The person's chat as they left it (`openChat`). */
export type RestoredChat = { conversationId: string; turns: RestoredTurn[] };

const restoredMessage = (turn: RestoredTurn, index: number): ChatMessage =>
  turn.role === "owner"
    ? { id: index + 1, role: "owner", text: turn.text, photoNames: turn.photos?.map((p) => p.name) }
    : { id: index + 1, role: "assistant", text: turn.text, helpRequest: turn.helpRequest, changeSetId: turn.changeSetId, formId: turn.formId };

const SAID = "max-w-[85%] whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm";

/**
 * A conversation's state, held by the page that shows it: the Forms tab holds it
 * above its dialog, so closing the dialog keeps the conversation and a reply
 * still arrives. `restored` is the chat this person left there, when it isn't
 * over.
 */
export function useChat(restored: RestoredChat | null) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => (restored?.turns ?? []).map(restoredMessage));
  const [conversationId, setConversationId] = useState<string | null>(restored?.conversationId ?? null);
  const [draft, setDraft] = useState("");
  const [isPending, startTransition] = useTransition();
  const seqRef = useRef(messages.length);
  /** The form whose card the chat was opened from in the Forms tab, until a message has told the model. */
  const formRef = useRef<string | null>(null);
  const openedOn = (formId: string | null) => {
    formRef.current = formId;
  };

  // A chat lasts as long as its draft: once that is published or discarded, here or in another tab, the next message
  // starts a new one. A request the person hasn't sent yet stays, so publishing first doesn't lose it.
  useEffect(() => {
    const over = () => {
      setMessages((m) => m.filter((said) => said.helpRequest));
      setConversationId(null);
    };
    window.addEventListener(DRAFT_PUBLISHED, over);
    return () => window.removeEventListener(DRAFT_PUBLISHED, over);
  }, []);

  return { messages, setMessages, conversationId, setConversationId, draft, setDraft, isPending, startTransition, seqRef, formRef, openedOn };
}

/**
 * The conversation with Quick Edit, to go inside a card or a dialog under a
 * title of its own: Quick Edit's page, and the Forms tab.
 */
export function QuickEditChat({
  examples,
  opening,
  newForm = false,
  label,
  previewHref,
  pendingId,
  previewReady,
  previewClassName,
  onEditForm,
  chat,
}: {
  examples?: Promise<string[]>;
  /** What Quick Edit says first, before the owner has written anything. */
  opening?: string;
  /** The Forms tab's chat: the model is kept to the site's forms, and no photo can be attached, which a form has no place for. */
  newForm?: boolean;
  /** The message box's name. */
  label: string;
  previewHref: string;
  /** The site's draft, so the reply that last changed it can open its preview. */
  pendingId: string | null;
  /** Whether the draft's preview has finished building; until then that Preview is disabled. */
  previewReady: boolean;
  previewClassName?: string;
  /** The owner went from a reply to the form's edit page. */
  onEditForm?: () => void;
  chat: ReturnType<typeof useChat>;
}) {
  const router = useRouter();
  const { refused } = useSiteHold();
  const { messages, setMessages, conversationId, setConversationId, draft, setDraft, isPending, startTransition, seqRef, formRef } = chat;
  const endRef = useRef<HTMLDivElement>(null);
  const attached = usePhotos({ limit: PHOTOS_PER_MESSAGE, overLimit: `Send ${PHOTOS_PER_MESSAGE} photos at a time, at most.`, onRefused: refused });
  // Quick Edit's own page before the first message: examples and the illustration.
  const empty = messages.length === 0 && !newForm;
  const begun = messages.some((m) => m.role === "owner");
  // Preview under the newest reply that changed the draft, where the draft's own card is stacked
  // out of view below the chat; it goes once the draft is published or discarded.
  const previewAt = pendingId ? messages.findLast((m) => m.changeSetId === pendingId)?.id : undefined;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, isPending, previewAt]);

  function send(text: string) {
    const message = text.trim();
    // A photo still on its way goes with the message once it has arrived.
    if (isPending || attached.sending || (!message && attached.photos.length === 0)) return;
    const photos = attached.ready;
    attached.settle([]);
    // What was said first stays with the chat, whichever button opens it next; the server keeps it the same way.
    const first: ChatMessage[] = opening && !begun ? [{ id: ++seqRef.current, role: "assistant", text: opening }] : [];
    const asked = ++seqRef.current;
    const form = formRef.current;
    formRef.current = null;
    setMessages((m) => [...first, ...m, { id: asked, role: "owner", text: message, photos }]);
    setDraft("");
    startTransition(async () => {
      // A send that never got an answer throws, and uncaught here it takes the whole page down.
      const result = await sendQuickEdit({ conversationId, message, photoIds: photos.map((p) => p.sent.id), newForm, form }).catch((err: unknown): { error: string; heldBy?: string } => {
        setDraft((typed) => typed || message);
        return { error: isFromOldPage(err) ? "This page is out of date. Reload it, then send that again." : "The connection dropped before I could answer. Try again in a moment." };
      });
      if ("error" in result) {
        formRef.current ??= form;
        setMessages((m) => [...m, { id: ++seqRef.current, role: "assistant", text: result.error }]);
        refused(result);
        return;
      }
      // The server started a new conversation: the one on screen was over, its draft published or discarded by someone else.
      const over = conversationId !== null && result.conversationId !== conversationId;
      setConversationId(result.conversationId);
      setMessages((m) => [
        ...(over ? m.filter((said) => said.id >= asked || said.helpRequest) : m),
        {
          id: ++seqRef.current,
          role: "assistant",
          text: result.reply,
          helpRequest: result.helpRequest ?? undefined,
          changeSetId: result.changeSetId ?? undefined,
          formId: result.formId ?? undefined,
        },
      ]);
      if (result.changeSetId) {
        // The Sites chrome shows the draft, and the page knows this change as its own.
        announceDraft("changed");
        router.refresh();
      }
    });
  }

  return (
    <>
      <CardContent className={cn("flex-1", empty ? "flex flex-col gap-3 sm:flex-row" : "space-y-3", newForm && "min-h-0 overflow-y-auto")}>
        {opening && !begun ? <p className={SAID}>{opening}</p> : null}
        {empty ? (
          <>
            <div className="min-w-0 flex-1">
              {examples ? (
                <Suspense fallback={null}>
                  <Examples examples={examples} />
                </Suspense>
              ) : null}
            </div>
            {/* In the empty right side until the conversation starts. The negative top margin lets him
                rise beside the heading instead of making the card taller. */}
            <Image
              src="/illustrations/canopy-boy.svg"
              alt=""
              width={409}
              height={656}
              unoptimized
              priority
              className="-mb-4 h-44 w-auto shrink-0 self-end pr-2 sm:-mt-4 sm:mb-5 sm:h-72 sm:pr-3"
            />
          </>
        ) : null}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "owner" ? "flex flex-col items-end gap-2" : "flex flex-col items-start gap-2"}>
            {m.photos?.length ? <SentPhotos photos={m.photos} /> : null}
            {m.photoNames?.length ? <p className="max-w-[85%] text-xs text-muted-foreground">{m.photoNames.join(", ")}</p> : null}
            {m.text ? (
              <p
                className={
                  m.role === "owner"
                    ? "max-w-[85%] whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                    : SAID
                }
              >
                {m.text}
              </p>
            ) : null}
            {m.id === previewAt ? (
              <div className="flex gap-2">
                <PreviewButton href={previewHref} building={!previewReady} size="sm" className={previewClassName} />
                {m.formId ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={editFormPath(m.formId)} onClick={onEditForm}>
                      <Pencil className="h-4 w-4" />
                      Edit
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : null}
            {m.helpRequest ? <HelpRequestCard request={m.helpRequest} onSent={() => router.refresh()} /> : null}
          </div>
        ))}
        {isPending ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Working on it…
          </div>
        ) : null}
        <div ref={endRef} />
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-3">
        <AttachedPhotos photos={attached.photos} onRemove={attached.drop} />
        <form
          className="flex w-full items-end gap-2"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          {newForm ? null : <AttachPhotoButton onFiles={attached.add} disabled={isPending} />}
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            onPaste={(e) => {
              if (newForm) return;
              const files = imageFiles(e.clipboardData);
              if (files.length === 0) return;
              e.preventDefault();
              attached.add(files);
            }}
            maxLength={2000}
            rows={1}
            className="min-h-8 py-1 leading-[1.375rem] md:leading-[1.375rem]"
            aria-label={label}
          />
          <Button type="submit" disabled={isPending || attached.sending || (!draft.trim() && attached.photos.length === 0)}>
            <Send className="h-4 w-4" />
            Send
          </Button>
        </form>
      </CardFooter>
    </>
  );
}

/** What an owner might type, shown to read and never to click: it's rarely the change they came to make. */
function Examples({ examples }: { examples: Promise<string[]> }) {
  const list = use(examples);
  if (list.length === 0) return null;
  return (
    <ul className="space-y-2 text-sm text-muted-foreground">
      {list.map((s) => (
        <li key={s}>“{s}”</li>
      ))}
    </ul>
  );
}
