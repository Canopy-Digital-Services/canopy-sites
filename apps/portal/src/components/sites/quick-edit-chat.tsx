"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { Suspense, use, useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardContent, CardFooter } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { sendQuickEdit } from "@/actions/site-editor";
import { announceDraft } from "@/components/sites/draft-status";
import { HelpRequestCard, type DraftedRequest } from "@/components/sites/help-request-card";
import { AttachedPhotos, AttachPhotoButton, imageFiles, SentPhotos, usePhotos, type AttachedPhoto } from "@/components/sites/photo-attach";
import { PreviewButton } from "@/components/sites/preview-button";
import { useSiteHold } from "@/components/sites/site-hold";
import { PHOTOS_PER_MESSAGE } from "@/lib/site-media/upload";
import { cn } from "@/lib/utils";

type ChatMessage = { id: number; role: "owner" | "assistant"; text: string; photos?: AttachedPhoto[]; helpRequest?: DraftedRequest; changeSetId?: string };

const SAID = "max-w-[85%] whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm";

/** A conversation's state. New form holds it above its dialog, so closing the dialog keeps the conversation and a reply still arrives. */
export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [isPending, startTransition] = useTransition();
  const seq = useRef(0);
  const reset = () => {
    setMessages([]);
    setConversationId(null);
    setDraft("");
  };
  return { messages, setMessages, conversationId, setConversationId, draft, setDraft, isPending, startTransition, seq, reset };
}

/**
 * The conversation with Quick Edit, to go inside a card or a dialog under a
 * title of its own: Quick Edit's page, and New form in the Forms tab.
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
  chat,
}: {
  examples?: Promise<string[]>;
  /** What Quick Edit says first, before the owner has written anything. */
  opening?: string;
  /** Opened to make a new form: the model is told so, and no photo can be attached, which a form has no place for. */
  newForm?: boolean;
  /** The message box's name. */
  label: string;
  previewHref: string;
  /** The site's draft, so the reply that last changed it can open its preview. */
  pendingId: string | null;
  /** Whether the draft's preview has finished building; until then that Preview is disabled. */
  previewReady: boolean;
  previewClassName?: string;
  /** The conversation, when something above this holds it (`useChat`); its own otherwise. */
  chat?: ReturnType<typeof useChat>;
}) {
  const router = useRouter();
  const { refused } = useSiteHold();
  const own = useChat();
  const { messages, setMessages, conversationId, setConversationId, draft, setDraft, isPending, startTransition, seq } = chat ?? own;
  const endRef = useRef<HTMLDivElement>(null);
  const attached = usePhotos({ limit: PHOTOS_PER_MESSAGE, overLimit: `Send ${PHOTOS_PER_MESSAGE} photos at a time, at most.`, onRefused: refused });
  // Quick Edit's own page before the first message: examples and the illustration.
  const empty = messages.length === 0 && !newForm;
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
    setMessages((m) => [...m, { id: ++seq.current, role: "owner", text: message, photos }]);
    setDraft("");
    startTransition(async () => {
      const result = await sendQuickEdit({ conversationId, message, photoIds: photos.map((p) => p.sent.id), newForm });
      if ("error" in result) {
        setMessages((m) => [...m, { id: ++seq.current, role: "assistant", text: result.error }]);
        refused(result);
        return;
      }
      setConversationId(result.conversationId);
      setMessages((m) => [
        ...m,
        {
          id: ++seq.current,
          role: "assistant",
          text: result.reply,
          helpRequest: result.helpRequest ?? undefined,
          changeSetId: result.changeSetId ?? undefined,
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
        {opening ? <p className={SAID}>{opening}</p> : null}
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
              <PreviewButton href={previewHref} building={!previewReady} size="sm" className={previewClassName} />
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
