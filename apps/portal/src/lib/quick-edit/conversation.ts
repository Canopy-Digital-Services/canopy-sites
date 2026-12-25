/**
 * A person's chat with Quick Edit: what they saw of it, and when it is over.
 *
 * A conversation keeps two records. `messages` is what the model saw: its
 * tool calls and their results, and the notes the portal adds to a message.
 * `transcript` is what the person saw, turn by turn.
 *
 * A chat lasts as long as its draft. It is over once a draft of its site has
 * been published or discarded since it began, and a message sent to it then
 * starts a new one. Until then it comes back (`openChat`) to the person who
 * had it, in the place they had it, unless nobody has written in it for
 * CHAT_IDLE_MS: by then the site has likely moved on, and sending a long
 * history again costs more than it is worth.
 *
 * A conversation is deleted three months after its last message
 * (`deleteOldChats`), whole: both records, and its token and cost figures.
 * It is also deleted with its person, and with its site (the schema's
 * cascades).
 *
 * Callers pass the session's account and user ids; never an id from the client.
 */

import type { Conversation, ConversationKind } from "@prisma/client";
import { prisma } from "@/lib/db";

/** As long as the Editor keeps edits it couldn't send (`UNSAVED_MAX_AGE_MS`). */
export const CHAT_IDLE_MS = 12 * 60 * 60 * 1000;

/** Three months, as the privacy policy says. */
const KEEP_CHATS_MS = 90 * 24 * 60 * 60 * 1000;

/** One turn as the person saw it. A photo and a request are kept by id: each has its own table. */
export type ChatTurn =
  | { role: "owner"; text: string; photos?: Array<{ id: string; name: string }> }
  | { role: "assistant"; text: string; changeSetId?: string; /** The form it made or changed, by its id in the site's content. */ formId?: string; helpRequestId?: string };

/** A turn put back on the page: a request is there only while the person has neither sent nor dismissed it. */
export type RestoredTurn =
  | Extract<ChatTurn, { role: "owner" }>
  | { role: "assistant"; text: string; changeSetId?: string; formId?: string; helpRequest?: { id: string; message: string; summary: string } };

export const kindOf = (input: { newForm?: boolean; scope?: unknown }): ConversationKind =>
  input.newForm ? "NEW_FORM" : input.scope ? "FIELD" : "QUICK_EDIT";

/** Whether a draft of the site was published or discarded after the conversation began. */
async function over(conversation: Pick<Conversation, "siteId" | "createdAt">): Promise<boolean> {
  const since = { gt: conversation.createdAt };
  const ended = await prisma.changeSet.findFirst({
    where: {
      siteId: conversation.siteId,
      OR: [
        { status: "PUBLISHED", publishedAt: since },
        { status: "DISCARDED", updatedAt: since },
      ],
    },
    select: { id: true },
  });
  return ended !== null;
}

/** The conversation a message carries on: the person's own, opened in the same place, and not over. */
export async function continued(
  site: { id: string },
  userId: string,
  kind: ConversationKind,
  conversationId: string | null | undefined,
): Promise<Conversation | null> {
  if (!conversationId) return null;
  const conversation = await prisma.conversation.findFirst({ where: { id: String(conversationId), siteId: site.id, userId, kind } });
  return conversation && !(await over(conversation)) ? conversation : null;
}

/** The chat to put back where the person left it, or null when there is none to carry on. */
export async function openChat(
  accountId: string,
  userId: string,
  kind: ConversationKind,
): Promise<{ conversationId: string; turns: RestoredTurn[] } | null> {
  const site = await prisma.site.findUnique({ where: { accountId }, select: { id: true } });
  if (!site) return null;
  const conversation = await prisma.conversation.findFirst({
    where: { siteId: site.id, userId, kind, updatedAt: { gt: new Date(Date.now() - CHAT_IDLE_MS) } },
    orderBy: { updatedAt: "desc" },
    select: { id: true, siteId: true, createdAt: true, transcript: true },
  });
  if (!conversation || (await over(conversation))) return null;
  const transcript = conversation.transcript as unknown as ChatTurn[];
  if (transcript.length === 0) return null;

  const asked = transcript.flatMap((t) => (t.role === "assistant" && t.helpRequestId ? [t.helpRequestId] : []));
  const drafts = asked.length
    ? await prisma.helpRequest.findMany({
        where: { id: { in: asked }, siteId: site.id, status: "DRAFT" },
        select: { id: true, message: true, summary: true },
      })
    : [];
  const turns = transcript.map((turn): RestoredTurn => {
    if (turn.role === "owner") return turn;
    const { helpRequestId, ...said } = turn;
    const helpRequest = drafts.find((d) => d.id === helpRequestId);
    return helpRequest ? { ...said, helpRequest } : said;
  });
  return { conversationId: conversation.id, turns };
}

/** Deletes every conversation nobody has written in for three months. What it changed and what it asked Canopy stay, each in its own table. */
export async function deleteOldChats(now = new Date()): Promise<void> {
  await prisma.conversation.deleteMany({ where: { updatedAt: { lt: new Date(now.getTime() - KEEP_CHATS_MS) } } });
}
