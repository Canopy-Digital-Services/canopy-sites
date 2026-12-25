import { beforeEach, describe, expect, it } from "vitest";
import type { ChangeSetStatus, ConversationKind } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createAccount, createMember, createSite, resetDatabase } from "../../../test/db";
import { CHAT_IDLE_MS, continued, deleteOldChats, openChat, type ChatTurn } from "./conversation";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);

const TURNS: ChatTurn[] = [
  { role: "owner", text: "We're closed on the 4th", photos: [{ id: "photo1", name: "sign.jpg" }] },
  { role: "assistant", text: "Your notice is ready to preview." },
];

async function owner() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const site = await createSite(account.id);
  return { account, user, site };
}

function chat(siteId: string, userId: string, opts: { kind?: ConversationKind; turns?: ChatTurn[]; began?: Date; last?: Date } = {}) {
  return prisma.conversation.create({
    data: {
      siteId,
      userId,
      model: "test",
      kind: opts.kind ?? "QUICK_EDIT",
      transcript: opts.turns ?? TURNS,
      createdAt: opts.began ?? ago(HOUR),
      updatedAt: opts.last ?? ago(HOUR / 2),
    },
  });
}

function change(siteId: string, status: ChangeSetStatus, at: Date) {
  return prisma.changeSet.create({
    data: { siteId, source: "QUICK_EDIT", summary: "A notice", ops: [], baseCommit: "abc", status, publishedAt: status === "PUBLISHED" ? at : null, updatedAt: at },
  });
}

beforeEach(resetDatabase);

describe("a chat that comes back", () => {
  it("is the person's own, as they saw it, in the place they had it", async () => {
    const { account, user, site } = await owner();
    const other = await createMember(account.id);
    const mine = await chat(site.id, user.id);
    await chat(site.id, other.id, { turns: [{ role: "owner", text: "Someone else's" }] });
    await chat(site.id, user.id, { kind: "FIELD", last: ago(1000), turns: [{ role: "owner", text: "About one field" }] });

    expect(await openChat(account.id, user.id, "QUICK_EDIT")).toEqual({ conversationId: mine.id, turns: TURNS });
    expect(await openChat(account.id, user.id, "NEW_FORM")).toBeNull();

    const form = await chat(site.id, user.id, { kind: "NEW_FORM", turns: [{ role: "owner", text: "A waitlist" }] });
    expect(await openChat(account.id, user.id, "NEW_FORM")).toEqual({ conversationId: form.id, turns: [{ role: "owner", text: "A waitlist" }] });
    expect((await openChat(account.id, user.id, "QUICK_EDIT"))?.conversationId).toBe(mine.id);
  });

  it("offers a request again only while it is neither sent nor dismissed", async () => {
    const { account, user, site } = await owner();
    const request = (status: "DRAFT" | "OPEN" | "DISMISSED") =>
      prisma.helpRequest.create({ data: { siteId: site.id, message: "Add a class", summary: "New class", status } });
    const [draft, sent, dismissed] = [await request("DRAFT"), await request("OPEN"), await request("DISMISSED")];
    await chat(site.id, user.id, {
      turns: [draft, sent, dismissed].map((r) => ({ role: "assistant", text: "That one's for Canopy.", helpRequestId: r.id })),
    });

    const restored = await openChat(account.id, user.id, "QUICK_EDIT");
    expect(restored?.turns).toEqual([
      { role: "assistant", text: "That one's for Canopy.", helpRequest: { id: draft.id, message: "Add a class", summary: "New class" } },
      { role: "assistant", text: "That one's for Canopy." },
      { role: "assistant", text: "That one's for Canopy." },
    ]);
  });

  it("stays while its draft is waiting, and is over once a draft is published or discarded", async () => {
    for (const [status, back] of [
      ["DRAFT", true],
      ["PREVIEWED", true],
      ["FAILED", true],
      ["PUBLISHED", false],
      ["DISCARDED", false],
    ] as const) {
      await resetDatabase();
      const { account, user, site } = await owner();
      const mine = await chat(site.id, user.id);
      await change(site.id, status, ago(HOUR / 4));

      expect((await openChat(account.id, user.id, "QUICK_EDIT")) !== null, status).toBe(back);
      expect((await continued(site, user.id, "QUICK_EDIT", mine.id)) !== null, status).toBe(back);
    }
  });

  it("isn't ended by what was published before it began", async () => {
    const { account, user, site } = await owner();
    await change(site.id, "PUBLISHED", ago(2 * HOUR));
    await change(site.id, "DISCARDED", ago(2 * HOUR));
    const mine = await chat(site.id, user.id);

    expect((await openChat(account.id, user.id, "QUICK_EDIT"))?.conversationId).toBe(mine.id);
  });

  it("doesn't come back once nobody has written in it for the idle limit, but carries on if its page is still open", async () => {
    const { account, user, site } = await owner();
    const mine = await chat(site.id, user.id, { began: ago(CHAT_IDLE_MS + HOUR), last: ago(CHAT_IDLE_MS + 1000) });

    expect(await openChat(account.id, user.id, "QUICK_EDIT")).toBeNull();
    expect((await continued(site, user.id, "QUICK_EDIT", mine.id))?.id).toBe(mine.id);
  });
});

describe("the conversation a message carries on", () => {
  it("is never someone else's, another site's, or one opened elsewhere", async () => {
    const { account, user, site } = await owner();
    const other = await createMember(account.id);
    const elsewhere = await owner();
    const mine = await chat(site.id, user.id);

    expect((await continued(site, user.id, "QUICK_EDIT", mine.id))?.id).toBe(mine.id);
    expect(await continued(site, other.id, "QUICK_EDIT", mine.id)).toBeNull();
    expect(await continued(elsewhere.site, user.id, "QUICK_EDIT", mine.id)).toBeNull();
    expect(await continued(site, user.id, "NEW_FORM", mine.id)).toBeNull();
    expect(await continued(site, user.id, "QUICK_EDIT", null)).toBeNull();
  });
});

describe("a conversation nobody has written in for three months", () => {
  it("is deleted, and leaves what it changed and what it asked Canopy", async () => {
    const { user, site } = await owner();
    const old = await chat(site.id, user.id, { began: ago(120 * DAY), last: ago(91 * DAY) });
    const recent = await chat(site.id, user.id, { began: ago(120 * DAY), last: ago(89 * DAY) });
    const published = await change(site.id, "PUBLISHED", ago(100 * DAY));
    await prisma.changeSet.update({ where: { id: published.id }, data: { conversationId: old.id, updatedAt: published.updatedAt } });
    const asked = await prisma.helpRequest.create({
      data: { siteId: site.id, conversationId: old.id, message: "Add a class", summary: "New class", status: "OPEN" },
    });

    await deleteOldChats();

    expect((await prisma.conversation.findMany()).map((c) => c.id)).toEqual([recent.id]);
    expect(await prisma.changeSet.findUnique({ where: { id: published.id } })).toMatchObject({ status: "PUBLISHED", conversationId: null });
    expect(await prisma.helpRequest.findUnique({ where: { id: asked.id } })).toMatchObject({ status: "OPEN", conversationId: null });
  });
});

describe("a person taken off the portal", () => {
  it("takes their conversations with them, and nobody else's", async () => {
    const { account, user, site } = await owner();
    const other = await createMember(account.id);
    await chat(site.id, other.id);
    const kept = await chat(site.id, user.id);

    await prisma.user.delete({ where: { id: other.id } });

    expect((await prisma.conversation.findMany()).map((c) => c.id)).toEqual([kept.id]);
  });
});
