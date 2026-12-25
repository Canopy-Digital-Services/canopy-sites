import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createSite, resetDatabase } from "../../../test/db";

// The model and the builder are other services; stand in for them. Prisma is real.
const heard = vi.hoisted(() => [] as unknown[]);
/** What the model does next, before it says "Done.". */
const next = vi.hoisted(() => ({ ops: null as unknown[] | null }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: async ({ messages }: Anthropic.MessageCreateParams) => {
        heard.push(messages.at(-1)!.content);
        const usage = { input_tokens: 1, output_tokens: 1 };
        if (next.ops) {
          const input = { summary: "A change to the forms", ops: next.ops };
          next.ops = null;
          return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "propose_change", input }], usage };
        }
        return { stop_reason: "end_turn", content: [{ type: "text", text: "Done." }], usage };
      },
    };
  },
}));
vi.mock("@/lib/builder-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client")),
  fetchContent: vi.fn(async () => ({
    commit: "a".repeat(40),
    content: {
      site: { name: "Thistle Bikes", description: "A bike shop.", contact: {}, hours: { kind: "weekly", days: [] }, socials: [] },
      forms: [{ id: "waitlist", title: "Waitlist", questions: [{ id: "name", type: "name", label: "Name", required: true }] }],
    },
    guide: null,
    contractVersion: "0.8.0",
  })),
  requestPreview: vi.fn(async (_site, buildId: string) => ({ id: buildId, status: "queued" })),
}));

const { formNote, runQuickEdit } = await import("./index");
const { openChat } = await import("./conversation");
const { getContentView, saveDraft } = await import("@/lib/site-tools");
const { EDIT_FORM_OPENING, NEW_FORM_OPENING } = await import("./new-form");

const WAITLIST = formNote({ id: "waitlist", title: "Waitlist" });

async function owner() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const { id } = await createSite(account.id);
  await prisma.site.update({ where: { id }, data: { repoUrl: "https://github.com/example/site" } });
  const ctx = { accountId: account.id, userId: user.id, source: "QUICK_EDIT" as const };
  return { ctx, seen: async () => (await openChat(account.id, user.id, "NEW_FORM"))?.turns.map((t) => t.text) };
}

beforeEach(async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  heard.length = 0;
  resetRateLimits();
  await resetDatabase();
});

it("opened from a form's card, is told which form once, and comes back with what the person was asked", async () => {
  const { ctx, seen } = await owner();
  const { conversationId } = await runQuickEdit(ctx, { newForm: true, form: "waitlist", message: "Close it on Friday" });
  await runQuickEdit(ctx, { newForm: true, conversationId, message: "Saturday, actually" });

  expect(heard).toEqual([`${WAITLIST}\n\nClose it on Friday`, "Saturday, actually"]);
  expect(await seen()).toEqual([EDIT_FORM_OPENING, "Close it on Friday", "Done.", "Saturday, actually", "Done."]);
});

it("tells the model how a form it has worked on stands now, once the owner has edited it by hand", async () => {
  const { ctx } = await owner();
  next.ops = [{ collection: "forms", op: "add", path: "/0/questions/-", value: { id: "bike", type: "short-text", label: "Your bike" } }];
  const { conversationId } = await runQuickEdit(ctx, { newForm: true, form: "waitlist", message: "Ask about their bike" });
  const { site } = await getContentView(ctx.accountId);
  await saveDraft({ ...ctx, source: "EDITOR" }, site.id, {
    ops: [
      { op: "replace", address: "forms/waitlist/questions/bike/label", value: "What do you ride?" },
      { op: "replace", address: "forms/waitlist/title", value: "Winter waitlist" },
    ],
  });
  heard.length = 0;
  await runQuickEdit(ctx, { newForm: true, conversationId, message: "Close it on Friday" });

  expect(heard).toHaveLength(1);
  expect(heard[0]).toMatch(/^\[The forms collection as it is now.*"title":"Winter waitlist".*"label":"What do you ride\?".*\]\n\nClose it on Friday$/);
});

it("is the same chat when a card is opened after New form", async () => {
  const { ctx, seen } = await owner();
  const { conversationId } = await runQuickEdit(ctx, { newForm: true, message: "A signup for a ride" });
  const second = await runQuickEdit(ctx, { newForm: true, conversationId, form: "waitlist", message: "Close it on Friday" });

  expect(second.conversationId).toBe(conversationId);
  expect(heard[1]).toBe(`${WAITLIST}\n\nClose it on Friday`);
  expect(await seen()).toEqual([NEW_FORM_OPENING, "A signup for a ride", "Done.", "Close it on Friday", "Done."]);
});

it("says which form a reply changed, there and when the chat comes back, for its Edit button", async () => {
  const { ctx } = await owner();
  next.ops = [{ collection: "forms", op: "replace", path: "/0/title", value: "Join the waitlist" }];
  expect(await runQuickEdit(ctx, { newForm: true, message: "Call it Join the waitlist" })).toMatchObject({ formId: "waitlist" });
  expect((await openChat(ctx.accountId, ctx.userId, "NEW_FORM"))?.turns.at(-1)).toMatchObject({ formId: "waitlist" });

  expect(await runQuickEdit(ctx, { newForm: true, message: "Thanks" })).toMatchObject({ formId: null });
});
