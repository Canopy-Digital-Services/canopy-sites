/**
 * Quick edit (E32): the owner's chat, run on the Claude API with the site
 * tool layer as its tools, in-process (PRD 4.6). The model reads content and
 * proposes changes; the tool layer decides whether a proposal is allowed, and
 * only a person can publish. Every conversation records its token use and an
 * estimated cost (PRD D7: measure before optimizing).
 */

import Anthropic from "@anthropic-ai/sdk";
import { collections, jsonSchemaFor, type AvoidWarning, type CollectionName } from "@canopy/site-contract";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isRateLimited } from "@/lib/rate-limit";
import { getContentView, holdSite, proposeChange, readPage, ToolError, type FieldChange, type ToolContext } from "@/lib/site-tools";
import type { PageText } from "@/lib/site-tools/page-text";
import { BUILDER_FAILED } from "@/lib/site-tools/builder-failure";
import { formEmails, type FormEmails } from "@/lib/site-forms/emails";
import { draftHelpRequest, type HelpRequestView } from "@/lib/site-tools/help-requests";
import { continued, kindOf, type ChatTurn } from "./conversation";
import { EDIT_FORM_OPENING, NEW_FORM_OPENING } from "./new-form";
import { photosForModel, uploadRef } from "@/lib/site-tools/media";
import { PHOTOS_PER_MESSAGE } from "@/lib/site-media/upload";
import { BASE_RUNBOOK } from "./runbook";

export const QUICK_EDIT_MODEL = process.env.QUICK_EDIT_MODEL || "claude-opus-5-5";
const MAX_ROUNDS = 8;
export const MESSAGES_PER_HOUR = 60;

/** US dollars per million tokens: input, output, cache read, cache write (5 min). */
const PRICES: Record<string, [number, number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2, 5],
  "claude-sonnet-5-5": [2, 10, 0.2, 2.5],
  "claude-haiku-5-5": [0.1, 0.5, 0.01, 0.125],
};

export function estimateCostUsd(model: string, usage: Usage): number {
  const [i, o, r, w] = PRICES[model] ?? PRICES["claude-opus-5-5"];
  return (usage.input * i + usage.output * o + usage.cacheRead * r + usage.cacheWrite * w) / 1_000_000;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export class QuickEditError extends Error {}

let client: Anthropic | null = null;
/** The Claude API on Quick Edit's key, for what else the portal asks a model. */
export function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new QuickEditError("Quick edit isn't set up in this environment yet.");
  client ??= new Anthropic();
  return client;
}

/** Offered on a site that has forms. */
const FORM_EMAILS_TOOL: Anthropic.Tool = {
  name: "form_emails",
  description:
    "Read who is emailed when someone sends one of the site's forms, or set that list. Setting it replaces the whole list and takes effect at once: it isn't part of the preview. Set it only when the owner has said who to add or remove. An address that is nobody's login on the account is emailed a link to confirm first.",
  input_schema: {
    type: "object",
    properties: {
      form: { type: "string", description: "The form's id in the forms collection, published or still in the draft." },
      emails: { type: "array", items: { type: "string" }, description: "Everyone who should be emailed from now on. Leave it out to read the list." },
    },
    required: ["form"],
    additionalProperties: false,
  },
};

function tools(names: CollectionName[]): Anthropic.Tool[] {
  return [
    ...(names.includes("forms") ? [FORM_EMAILS_TOOL] : []),
    {
      name: "get_content",
      description: "Read one collection of the site's content as JSON, including any unpublished change.",
      input_schema: {
        type: "object",
        properties: { collection: { type: "string", enum: names } },
        required: ["collection"],
        additionalProperties: false,
      },
    },
    {
      name: "read_page",
      description:
        "Read a page of the published site as its visitors see it: its text in page order, each part the owner can change starting with its address in brackets, and the other pages it links to. A line with no address is part of the site Canopy built: neither the owner nor you can change it. When the owner mentions something on the site you can't find in the content, look for it here before saying it isn't there: the page they name, or the home page and the pages it links to.",
      input_schema: {
        type: "object",
        properties: { path: { type: "string", description: 'The page\'s path on the site, like "/" or "/about".' } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "propose_change",
      description:
        'Propose a change to the site\'s content. It is checked against the site\'s rules and, if it passes, builds a preview the owner can publish. Returns an error to fix if it doesn\'t pass. A photo the owner attached goes on the site by giving a photo field the value "upload:<id>", with the id from the note that came with the photo.',
      input_schema: {
        type: "object",
        properties: {
          summary: { type: "string", description: "What changed, in a few plain words the owner would use." },
          ops: {
            type: "array",
            items: {
              type: "object",
              properties: {
                collection: { type: "string", enum: names },
                op: { type: "string", enum: ["add", "remove", "replace", "move"] },
                path: { type: "string" },
                value: {},
                from: { type: "string" },
              },
              required: ["collection", "op", "path"],
            },
          },
          allow_low_resolution: {
            type: "boolean",
            description: "True only after this tool said a photo is low resolution and the owner, asked, said to use it anyway.",
          },
        },
        required: ["summary", "ops"],
        additionalProperties: false,
      },
    },
    {
      name: "request_help",
      description:
        "Draft a request to Michael at Canopy for something you can't do: anything a tool refused as Canopy's, design or layout, a new page or kind of content, a photo for a place the site has no photo field for, or whenever the owner asks for Michael. The owner sees it as a card with Send to Michael and Not now, and sends it themselves or doesn't; nothing reaches Michael until they do. The card carries text only: when the request needs a photo the owner has, tell them to send it to Michael after they send the card (by text or email, if they ask how). Draft one per request.",
      input_schema: {
        type: "object",
        properties: {
          message: {
            type: "string",
            description: "What the owner wants, in their own words, with every detail they gave (days, times, quoted text). Don't rewrite it.",
          },
          summary: { type: "string", description: "One short line saying what it's about, for Michael's inbox." },
          address: { type: "string", description: "The field it's about, as an address, when there is one." },
          refused: {
            type: "boolean",
            description:
              "True when you won't put the text on the site (swearing, hate speech, harassment, or nothing to do with the business). The owner still decides whether to send it to Michael.",
          },
        },
        required: ["message", "summary"],
        additionalProperties: false,
      },
    },
  ];
}

/** What the model hears when a photo is under its slot's recommended size (PRD D33): the owner decides, in their own words. */
export const LOW_RESOLUTION_NEXT =
  "Ask the owner exactly that, and nothing else. Only if they then say to use it anyway, call propose_change again with the same ops and allow_low_resolution set to true.";

/** The note that goes to the model with a photo: what it is, and how a change names it. */
export function photoNote(photo: { id: string; name: string; width: number; height: number }): string {
  return `[The owner attached the photo above: "${photo.name}", ${photo.width} by ${photo.height} pixels. To put it on the site, give propose_change the value "${uploadRef(photo.id)}" where a photo's path goes.]`;
}

/**
 * A photo in a stored conversation: its id in place of its bytes, which stay
 * in `site_media` until the photo is published. `hydrate` puts the model's
 * copy back for the next turn, or says the photo is no longer kept.
 */
type StoredPhoto = { type: "image"; source: { type: "site_media"; id: string } };
const isStoredPhoto = (block: unknown): block is StoredPhoto =>
  (block as StoredPhoto)?.type === "image" && (block as StoredPhoto).source?.type === "site_media" && typeof (block as StoredPhoto).source.id === "string";

export const imageBlock = (view: Buffer): Anthropic.ImageBlockParam => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: view.toString("base64") } });

async function hydrate(siteId: string, history: Anthropic.MessageParam[]): Promise<Anthropic.MessageParam[]> {
  const ids = history.flatMap((m) => (Array.isArray(m.content) ? (m.content as unknown[]).filter(isStoredPhoto).map((b) => b.source.id) : []));
  if (ids.length === 0) return history;
  const kept = await photosForModel(siteId, [...new Set(ids)]);
  return history.map((m) => {
    if (!Array.isArray(m.content)) return m;
    const content = (m.content as unknown[]).map((block) => {
      if (!isStoredPhoto(block)) return block;
      const photo = kept.find((p) => p.id === block.source.id);
      return photo ? imageBlock(photo.view) : { type: "text", text: "[A photo the owner attached was here. It is no longer kept: it was published, or never used.]" };
    });
    return { ...m, content } as Anthropic.MessageParam;
  });
}

/** The form a chat was opened on, from its card in the Forms tab: looked up in the site's content, so the note never carries the browser's text. */
export function openedForm(content: unknown, id: string | null | undefined): { id: string; title: string } | null {
  const forms = (content as { forms?: unknown } | null)?.forms;
  const form = id && Array.isArray(forms) ? (forms as Array<{ id?: unknown; title?: unknown } | null>).find((f) => f?.id === id) : null;
  return form ? { id: String(form.id), title: String(form.title ?? "") } : null;
}

/** What the model is told with the first message of a chat opened from a form's card. */
export function formNote(form: { id: string; title: string }): string {
  return `[The owner opened the form "${form.title}" (id ${form.id} in the forms collection) from its card in the Forms tab. Their request is about that form unless they say otherwise. ${FORMS_ONLY}]`;
}

/**
 * The site's forms as they stand, for a later message of a chat that has read or changed them: the owner may have
 * edited one by hand since, and the conversation still holds the older one. Null when the chat has seen none.
 */
export function formsNow(history: Anthropic.MessageParam[], content: unknown): string | null {
  const seen = history.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((b) => {
        if (b.type !== "tool_use") return false;
        const input = b.input as { collection?: unknown; ops?: unknown } | null;
        return input?.collection === "forms" || (Array.isArray(input?.ops) && input.ops.some((op) => (op as { collection?: unknown } | null)?.collection === "forms"));
      }),
  );
  if (!seen) return null;
  const forms = (content as { forms?: unknown } | null)?.forms ?? [];
  return `[The forms collection as it is now, with anything the owner has changed by hand since your last reply. It replaces every earlier copy in this chat: ${JSON.stringify(forms)}]`;
}

/** What the model hears after a refusal that's Canopy's call (PRD D34): offer Michael, don't look for another way. */
export const OUT_OF_LANE =
  "This is Canopy's to change, so don't try it another way. Call request_help now with what the owner asked for, in their words, then tell them in a sentence that it's Canopy's and they can send it to Michael from the card.";

/**
 * The system prompt: the base runbook (shared, cached), then this site's
 * guide, the prose of SITE_GUIDE.md from the published commit (PRD D31), and
 * the JSON Schemas of the collections it has, then the date.
 */
export function systemPrompt(site: { name: string; guide: string }, names: CollectionName[], today: string): Anthropic.TextBlockParam[] {
  const schemas = names
    .map((n) => `## ${n} (${collections[n].label})\n${JSON.stringify(jsonSchemaFor(n))}`)
    .join("\n\n");
  return [
    { type: "text", text: BASE_RUNBOOK },
    {
      type: "text",
      text: `# This site: ${site.name}\n\n${site.guide.trim() || "(This site has no guide yet.)"}\n\n# Collections\n\n${schemas}`,
      cache_control: { type: "ephemeral" },
    },
    { type: "text", text: `Today is ${today}.` },
  ];
}

export interface QuickEditReply {
  conversationId: string;
  reply: string;
  changeSetId: string | null;
  /** The form this reply made or changed, by its id in the site's content. */
  formId: string | null;
  /** A request the model drafted this turn, shown to the owner as a card to send or dismiss (PRD D34). */
  helpRequest: HelpRequestView | null;
}

/** The field the owner clicked on the Editor's canvas, when quick edit opens from it (PRD D37). */
export interface QuickEditScope {
  address: string;
  label: string;
  value: string;
}

/**
 * One owner message through the model, possibly several tool rounds, to a
 * reply. Persists the whole exchange, append-only, with usage and cost: what
 * the model saw, and what the owner saw (`conversation.ts`).
 */
export async function runQuickEdit(
  ctx: ToolContext & { userId: string },
  input: {
    conversationId?: string | null;
    message: string;
    scope?: QuickEditScope | null;
    newForm?: boolean;
    /** The form whose card the chat was opened from, with the first message sent after it; only in the Forms tab's chat. */
    form?: string | null;
    photoIds?: string[];
  },
): Promise<QuickEditReply> {
  const message = input.message.trim();
  const photoIds = [...new Set((input.photoIds ?? []).map(String))];
  if (photoIds.length > PHOTOS_PER_MESSAGE) throw new QuickEditError(`Send ${PHOTOS_PER_MESSAGE} photos at a time, at most.`);
  if (!message && photoIds.length === 0) throw new QuickEditError("Type what you'd like to change.");
  if (message.length > 2000) throw new QuickEditError("That's a long message. Try something shorter.");
  // Someone else editing the site is refused here (PRD D64), before the message counts or costs anything.
  await holdSite(ctx);
  if (isRateLimited(`quick-edit:${ctx.accountId}`, MESSAGES_PER_HOUR, 60 * 60 * 1000)) {
    throw new QuickEditError("That's a lot of edits for one hour. Try again a little later.");
  }

  const view = await getContentView(ctx.accountId).catch((err) => {
    if (err instanceof ToolError) throw new QuickEditError(err.message);
    console.error(JSON.stringify({ event: "quick_edit_read_failed", accountId: ctx.accountId, message: (err as Error).message }));
    throw new QuickEditError(BUILDER_FAILED.read);
  });
  const site = { id: view.site.id, name: view.site.name };

  // A chat that is over (`conversation.ts`) isn't carried on: this message starts the next one.
  const kind = kindOf(input);
  const existing = await continued(site, ctx.userId, kind, input.conversationId);
  const stored = (existing?.messages as unknown as Anthropic.MessageParam[] | undefined) ?? [];
  const history = await hydrate(site.id, stored);
  const photos = await photosForModel(site.id, photoIds);
  if (photos.length !== photoIds.length) throw new QuickEditError("That photo isn't here any more. Attach it again.");
  // A conversation opened from a field starts with which field it was; it goes in the
  // conversation, not the system prompt, so the cached prefix stays shared (PRD D37).
  const scope = input.scope && history.length === 0 ? input.scope : null;
  const opened = input.newForm ? openedForm(view.content, input.form) : null;
  const now = formsNow(history, view.content);
  const said = `${now ? `${now}\n\n` : ""}${message || "(The owner sent the photo with no message.)"}`;
  const opening = scope
    ? `[The owner clicked "${scope.label.slice(0, 80)}" on their site in the Editor (field ${scope.address.slice(0, 300)}), which currently reads: "${scope.value.slice(0, 1200)}". Their request is about that field unless they say otherwise.]\n\n${said}`
    : opened
      ? `${formNote(opened)}\n\n${said}`
      : input.newForm && history.length === 0
        ? `[The owner pressed New form in the Forms tab and was asked: "${NEW_FORM_OPENING}" This is their answer. ${FORMS_ONLY}]\n\n${said}`
        : said;
  // A photo goes ahead of the words about it, each with the note that names it. The stored
  // conversation holds the photo's id, never its bytes.
  const withPhotos = (block: (p: (typeof photos)[number]) => unknown) =>
    [...photos.flatMap((p) => [block(p), { type: "text", text: photoNote(p) }]), { type: "text", text: opening }] as Anthropic.ContentBlockParam[];
  const turn: Anthropic.MessageParam = { role: "user", content: photos.length ? withPhotos((p) => imageBlock(p.view)) : opening };
  const storedTurn: Anthropic.MessageParam = photos.length ? { role: "user", content: withPhotos((p) => ({ type: "image", source: { type: "site_media", id: p.id } })) } : turn;
  const messages: Anthropic.MessageParam[] = [...history, turn];

  const names = view.collections;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: view.site.timeZone });
  const system = systemPrompt({ name: site.name, guide: view.guide.prose }, names, today);
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let changeSetId: string | null = null;
  let formId: string | null = null;
  let helpRequest: HelpRequestView | null = null;
  let reply = "";

  for (let round = 0; round < MAX_ROUNDS; round++) {
    // A long reply outlasts a hold: keep it each round, and stop if the site has passed to someone else.
    if (round > 0) await holdSite(ctx);
    let response: Anthropic.Message;
    try {
      response = await anthropic().messages.create({
        model: QUICK_EDIT_MODEL,
        max_tokens: 16000,
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system,
        tools: tools(names),
        messages,
      });
    } catch (err) {
      if (err instanceof QuickEditError) throw err;
      console.error(JSON.stringify({ event: "quick_edit_api_error", status: (err as { status?: number }).status, message: (err as Error).message }));
      throw new QuickEditError("Quick edit couldn't reach the model just now. Try again in a moment.");
    }
    usage.input += response.usage.input_tokens;
    usage.output += response.usage.output_tokens;
    usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;
    usage.cacheWrite += response.usage.cache_creation_input_tokens ?? 0;
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "refusal") {
      reply = "I can't help with that one. Michael can, though: send him a text.";
      break;
    }
    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || toolUses.length === 0) {
      reply = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      break;
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const use of toolUses) {
      results.push(
        await runTool(
          { ...ctx, formsOnly: input.newForm === true },
          use,
          existing?.id ?? null,
          (proposed) => {
            changeSetId = proposed.changeSetId;
            formId = proposed.formId ?? formId;
          },
          (request) => (helpRequest = request),
        ),
      );
    }
    messages.push({ role: "user", content: results });
  }
  if (!reply) {
    reply = helpRequest
      ? "That one's for Canopy. You can send it to Michael below."
      : changeSetId
        ? "Your change is ready to preview."
        : "Sorry, I couldn't finish that. Try saying it another way.";
  }

  const drafted = helpRequest as HelpRequestView | null;
  const seen: ChatTurn[] = [
    ...(input.newForm && !existing ? [{ role: "assistant" as const, text: opened ? EDIT_FORM_OPENING : NEW_FORM_OPENING }] : []),
    { role: "owner", text: message, ...(photos.length ? { photos: photos.map((p) => ({ id: p.id, name: p.name })) } : {}) },
    { role: "assistant", text: reply, ...(changeSetId ? { changeSetId } : {}), ...(formId ? { formId } : {}), ...(drafted ? { helpRequestId: drafted.id } : {}) },
  ];
  const cost = estimateCostUsd(QUICK_EDIT_MODEL, usage);
  const data = {
    // As stored before, then this turn with its photos by id, then what the model and the tools said.
    messages: [...stored, storedTurn, ...messages.slice(history.length + 1)] as unknown as Prisma.InputJsonValue,
    transcript: [...((existing?.transcript as unknown as ChatTurn[] | undefined) ?? []), ...seen] as unknown as Prisma.InputJsonValue,
    inputTokens: { increment: usage.input },
    outputTokens: { increment: usage.output },
    cacheReadTokens: { increment: usage.cacheRead },
    cacheWriteTokens: { increment: usage.cacheWrite },
    costUsd: { increment: new Prisma.Decimal(cost.toFixed(6)) },
  };
  const conversation = existing
    ? await prisma.conversation.update({ where: { id: existing.id }, data })
    : await prisma.conversation.create({
        data: {
          siteId: site.id,
          userId: ctx.userId,
          model: QUICK_EDIT_MODEL,
          kind,
          messages: data.messages,
          transcript: data.transcript,
          inputTokens: usage.input,
          outputTokens: usage.output,
          cacheReadTokens: usage.cacheRead,
          cacheWriteTokens: usage.cacheWrite,
          costUsd: new Prisma.Decimal(cost.toFixed(6)),
        },
      });
  if (changeSetId) {
    await prisma.changeSet.updateMany({ where: { id: changeSetId, conversationId: null }, data: { conversationId: conversation.id } });
  }
  if (drafted) {
    await prisma.helpRequest.updateMany({ where: { id: drafted.id, conversationId: null }, data: { conversationId: conversation.id } });
  }
  console.log(
    JSON.stringify({ event: "quick_edit", accountId: ctx.accountId, conversationId: conversation.id, model: QUICK_EDIT_MODEL, ...usage, costUsd: cost }),
  );
  return { conversationId: conversation.id, reply, changeSetId, formId, helpRequest: drafted };
}


/**
 * What a proposal tells the model: what it actually changed, field by field,
 * so it can check that against what the owner asked for and name each change
 * in its reply, and what in it the site's copy avoids (Epic 40, 4.2).
 */
export function proposalResult(p: {
  summary: string;
  changes: FieldChange[];
  warnings: AvoidWarning[];
  /** The owner's own forms this added or changed that aren't live yet, with who will be emailed. */
  forms?: Array<{ title: string; url: string; emails: FormEmails }>;
}): string {
  const lines = [`Proposed: ${p.summary}. The preview is building; the owner opens it with Preview and publishes from there.`];
  if (p.changes.length) {
    lines.push("", "What this changed on the site:", ...p.changes.map((c) => `- ${c.text}`));
    lines.push(
      "",
      "Check this list against what the owner asked for. If it changed anything they didn't ask for, put that back with another propose_change before you reply. Name each change in your reply.",
    );
  }
  for (const form of p.forms ?? []) {
    lines.push("", `Once published, the form "${form.title}" is at ${form.url}. It isn't in the site's menu, so give the owner that link to share, and say it works once they publish. The form's card in the Forms tab copies the link too.`);
    lines.push(`${emailsLine(form.emails)} Name them to the owner and ask whether to add or remove anyone, unless you already have.`);
  }
  if (p.warnings.length) {
    lines.push(
      "",
      "The site's guide says its copy avoids these. The copy is the owner's, so ask whether to keep each one or what they'd like instead:",
      ...p.warnings.map((w) => `- ${w.message}`),
    );
  }
  return lines.join("\n");
}

/** Who a form emails, for the model to tell the owner. */
export function emailsLine(form: FormEmails): string {
  if (!form.people.length) return `Nobody is emailed when someone sends "${form.title}". What they send is still kept in the Forms tab.`;
  const people = form.people.map((p) => {
    const who = p.name && p.name !== p.email ? `${p.name} (${p.email})` : p.email;
    return p.confirmed ? who : `${who}, once they click the link they were emailed to confirm`;
  });
  return `Emailed when someone sends "${form.title}": ${people.join("; ")}.`;
}

/** What read_page tells the model: the page's lines, and which are the owner's to change. */
export function pageResult(page: PageText & { path: string }): string {
  const lines = [
    `The page at ${page.path}${page.title ? ` ("${page.title}")` : ""}, as published. A line that starts with an address in brackets is content the owner can change, at that address. A line with none is part of the site Canopy built, and Canopy's to change.`,
    "",
    ...(page.lines.length ? page.lines : ["(No text on this page.)"]),
  ];
  if (page.links.length) lines.push("", `Pages it links to: ${page.links.join(", ")}`);
  return lines.join("\n");
}

/** What the model is told, at the start and again if it tries, when the chat was opened to make a form. */
export const FORMS_ONLY =
  "This chat works on the site's forms and nothing else. If the owner asks for any other change to the site, tell them in a sentence that Quick Edit is the place for it.";

/** Whether a change reaches past the site's forms. */
export const reachesPastForms = (ops: unknown): boolean =>
  !Array.isArray(ops) || ops.some((op) => (op as { collection?: unknown } | null)?.collection !== "forms");

async function runTool(
  ctx: ToolContext & { formsOnly: boolean },
  use: Anthropic.ToolUseBlock,
  conversationId: string | null,
  onProposed: (proposed: { changeSetId: string; formId: string | null }) => void,
  onHelpRequest: (request: HelpRequestView) => void,
): Promise<Anthropic.ToolResultBlockParam> {
  const result = (content: string, isError = false): Anthropic.ToolResultBlockParam => ({
    type: "tool_result",
    tool_use_id: use.id,
    content,
    ...(isError ? { is_error: true } : {}),
  });
  const input = (use.input ?? {}) as Record<string, unknown>;
  try {
    if (use.name === "get_content") {
      const view = await getContentView(ctx.accountId);
      const name = input.collection as CollectionName;
      if (!view.collections.includes(name)) return result(`This site has no "${String(name)}" collection.`, true);
      const note = view.pending ? `\n\n(Includes the unpublished change: ${view.pending.summary})` : "";
      return result(JSON.stringify(view.content[name], null, 1) + note);
    }
    if (use.name === "read_page") {
      return result(pageResult(await readPage(ctx.accountId, typeof input.path === "string" ? input.path : "/")));
    }
    if (use.name === "propose_change") {
      if (ctx.formsOnly && reachesPastForms(input.ops)) return result(`Nothing was changed. ${FORMS_ONLY}`, true);
      const proposed = await proposeChange(ctx, {
        summary: String(input.summary ?? ""),
        ops: input.ops,
        conversationId: conversationId ?? undefined,
        allowLowResolution: input.allow_low_resolution === true,
      });
      onProposed(proposed);
      const forms = await Promise.all(
        proposed.forms.map(async (form) => ({ ...form, emails: await formEmails(ctx.accountId, form.id) })),
      );
      return result(proposalResult({ ...proposed, forms }));
    }
    if (use.name === "form_emails") {
      const emails = Array.isArray(input.emails) ? input.emails.map(String) : undefined;
      return result(emailsLine(await formEmails(ctx.accountId, String(input.form ?? ""), emails)));
    }
    if (use.name === "request_help") {
      const help = { accountId: ctx.accountId, userId: ctx.userId, actAsId: ctx.actAsId ?? null };
      const draft = {
        message: String(input.message ?? ""),
        summary: String(input.summary ?? ""),
        address: typeof input.address === "string" ? input.address : null,
        conversationId,
      };
      const refused = input.refused === true;
      const drafted = await draftHelpRequest(help, { ...draft, refused });
      onHelpRequest(drafted);
      if (refused) {
        return result(
          "The owner now sees this as a card with Send to Michael and Not now; nothing reaches him unless they send it. Don't propose this text. Tell them in a sentence that you can't put that on the site, and that if they want it anyway they can ask Michael from the card.",
        );
      }
      return result(
        "The owner now sees this request as a card with Send to Michael and Not now. It hasn't been sent: don't say it was. Tell them in a sentence that it's Canopy's and they can send it from the card.",
      );
    }
    return result(`Unknown tool ${use.name}`, true);
  } catch (err) {
    if (err instanceof ToolError) {
      const next = err.outOfLane ? ` ${OUT_OF_LANE}` : err.lowResolution ? ` ${LOW_RESOLUTION_NEXT}` : "";
      return result(err.message + next, true);
    }
    throw err;
  }
}
