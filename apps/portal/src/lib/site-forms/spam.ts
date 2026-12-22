/**
 * What marks a response to a site's form as spam. Nothing here refuses one:
 * it is stored under the form's Spam filter, where the owner can say it
 * isn't, and it emails nobody. A site form's spam is deleted 30 days after it
 * was marked.
 */
import { prisma } from "@/lib/db";

export type SpamReason = "decoy" | "too-fast" | "links" | "same-text" | "turnstile";

/** How each reads on the submission's page, after "Marked as spam:". */
export const SPAM_REASONS: Record<SpamReason, string> = {
  decoy: "it filled in a box that people can't see",
  "too-fast": "it was sent within three seconds of the page opening",
  links: "one answer has several links",
  "same-text": "every answer is the same text",
  turnstile: "it didn't pass the check for real visitors",
};

const FASTEST_SECONDS = 3;
const MANY_LINKS = 3;

export function spamReason(sent: {
  /** What the box no person sees holds. */
  decoy: string | null;
  /** From the page opening to Send, as the page's script counted it; null without the script. */
  seconds: string | null;
  /** The answers typed into the form's name and text boxes. */
  texts: string[];
}): SpamReason | null {
  if (sent.decoy) return "decoy";
  if (sent.seconds && Number(sent.seconds) < FASTEST_SECONDS) return "too-fast";
  if (sent.texts.some((text) => (text.match(/https?:\/\/|www\./gi)?.length ?? 0) >= MANY_LINKS)) return "links";
  // Three, so a name that is also the business's name doesn't count.
  if (sent.texts.length >= 3 && new Set(sent.texts.map((t) => t.toLowerCase())).size === 1) return "same-text";
  return null;
}

/**
 * Whether Turnstile's token is good. True when Cloudflare can't be asked or
 * this environment has no secret: the check not running says nothing about
 * who sent the form.
 */
export async function passedTurnstile(token: string | null, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.error(JSON.stringify({ event: "turnstile_not_checked", message: "TURNSTILE_SECRET_KEY is not set" }));
    return true;
  }
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5_000),
    });
    return ((await res.json()) as { success?: boolean }).success !== false;
  } catch (err) {
    console.error(JSON.stringify({ event: "turnstile_not_checked", message: (err as Error).message }));
    return true;
  }
}

const KEEP_SPAM_MS = 30 * 24 * 60 * 60 * 1000;

/** Deletes site forms' spam once it is 30 days old. Spam on a form built in Canopy Forms is its account's to keep. */
export async function deleteOldSpam(now = new Date()): Promise<void> {
  await prisma.submission.deleteMany({
    where: { isSpam: true, spamAt: { lt: new Date(now.getTime() - KEEP_SPAM_MS) }, form: { siteId: { not: null } } },
  });
}
