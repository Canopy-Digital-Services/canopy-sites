import type Anthropic from "@anthropic-ai/sdk";
import { fieldInfo } from "@canopy/site-contract";
import { isRateLimited } from "@/lib/rate-limit";
import { anthropic, estimateCostUsd, imageBlock, type Usage } from "./index";

/**
 * Alt text for a photo an owner puts on their site (Epic 50, 4.4). The
 * contract wants it on every image and an owner adding ten photos from a
 * phone won't write ten descriptions, so a small model describes each one
 * and the owner changes what they like. A photo with no alt text written for
 * it isn't added: nothing stands in for it.
 */

export const ALT_TEXT_MODEL = "claude-haiku-5-5";
/** Shorter than the contract's limit, which is the owner's to use: a screen reader reads it in one breath. */
export const ALT_TEXT_MAX = 125;
/** Every photo uploaded in an hour, each described twice. */
export const ALT_TEXTS_PER_HOUR = 240;
const ATTEMPTS = 2;

const system = (address: string) =>
  [
    `Write the alt text for a photo on a small business's website. ${fieldInfo(address)?.description ?? ""}`.trim(),
    `One plain phrase of about ten words, never over ${ALT_TEXT_MAX} characters. Say what the photo is of, with the one or two details that tell it from others like it, and leave the rest out. Don't start with "Photo of" or "Image of", don't guess at who someone is or where it was taken, and quote text in the photo only when it is what the photo is about.`,
    "Answer with the alt text alone, with no quotation marks around it.",
  ].join("\n\n");

/** What the model wrote, on one line and out of any quotation marks around the whole of it. */
export const cleanAlt = (text: string) => text.replace(/\s+/g, " ").trim().replace(/^"([^"]*)"$/, "$1").trim();

/** Alt text for the photo going to `address` (a photo's alt field), or null when none was written. */
export async function writeAltText(accountId: string, address: string, view: Buffer): Promise<string | null> {
  if (isRateLimited(`alt-text:${accountId}`, ALT_TEXTS_PER_HOUR, 60 * 60 * 1000)) return null;
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: [imageBlock(view)] }];
  let alt: string | null = null;
  try {
    for (let attempt = 0; attempt < ATTEMPTS && alt === null; attempt++) {
      const response = await anthropic().messages.create(
        { model: ALT_TEXT_MODEL, max_tokens: 300, thinking: { type: "disabled" }, output_config: { effort: "low" }, system: system(address), messages },
        { timeout: 20_000, maxRetries: 1 },
      );
      usage.input += response.usage.input_tokens;
      usage.output += response.usage.output_tokens;
      usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;
      usage.cacheWrite += response.usage.cache_creation_input_tokens ?? 0;
      if (response.stop_reason !== "end_turn") break;
      const text = cleanAlt(response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" "));
      if (!text) break;
      if (text.length <= ALT_TEXT_MAX) alt = text;
      else messages.push({ role: "assistant", content: text }, { role: "user", content: `That is ${text.length} characters. Write it again in about ten words.` });
    }
  } catch (err) {
    console.error(JSON.stringify({ event: "alt_text_error", accountId, status: (err as { status?: number }).status, message: (err as Error).message }));
  }
  if (usage.input) {
    console.log(JSON.stringify({ event: "alt_text", accountId, model: ALT_TEXT_MODEL, written: alt !== null, ...usage, costUsd: estimateCostUsd(ALT_TEXT_MODEL, usage) }));
  }
  return alt;
}
