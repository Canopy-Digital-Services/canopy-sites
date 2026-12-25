import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createAccount, createSite, resetDatabase } from "../../../test/db";

// The model and the builder are other services; stand in for them. Prisma is real.
const heard = vi.hoisted(() => [] as unknown[]);
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: async ({ messages }: Anthropic.MessageCreateParams) => {
        heard.push(messages.at(-1)!.content);
        return { stop_reason: "end_turn", content: [{ type: "text", text: "Done." }], usage: { input_tokens: 1, output_tokens: 1 } };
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
}));

const { formNote, runQuickEdit } = await import("./index");
const { openChat } = await import("./conversation");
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

it("is the same chat when a card is opened after New form", async () => {
  const { ctx, seen } = await owner();
  const { conversationId } = await runQuickEdit(ctx, { newForm: true, message: "A signup for a ride" });
  const next = await runQuickEdit(ctx, { newForm: true, conversationId, form: "waitlist", message: "Close it on Friday" });

  expect(next.conversationId).toBe(conversationId);
  expect(heard[1]).toBe(`${WAITLIST}\n\nClose it on Friday`);
  expect(await seen()).toEqual([NEW_FORM_OPENING, "A signup for a ride", "Done.", "Close it on Friday", "Done."]);
});
