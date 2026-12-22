import { hostname } from "node:os";
import { sendEmail } from "@/lib/email";
import { appUrlFor, senderFor } from "@/lib/product";

/**
 * Alert mail: a failure an owner hit, or a nightly rebuild the
 * builder reported, mailed to `ALERT_EMAIL`, Michael's mailbox. Unset, as on a local stack, it sends nothing.
 *
 * One mail for an event and a site in an hour: a failing builder fails every
 * owner request the same way, and the first mail is the news. The count is in
 * memory, like the rate limits, so a deploy starts it again.
 */

const HOUR = 60 * 60 * 1000;
const lastSent = new Map<string, number>();

export type AlertFields = { slug?: string } & Record<string, string | undefined>;

/**
 * Sends one alert mail unless the same event for the same site went in the
 * last hour. Never throws and never waits on the mail: a caller is telling
 * an owner something failed, and the mail is on the side.
 */
export function sendAlert(event: string, fields: AlertFields, now: number = Date.now()): void {
  const to = process.env.ALERT_EMAIL;
  if (!to) return;

  const key = `${event}:${fields.slug ?? ""}`;
  const last = lastSent.get(key);
  if (last !== undefined && now - last < HOUR) return;
  lastSent.set(key, now);
  for (const [k, at] of lastSent) if (now - at >= HOUR) lastSent.delete(k);

  const lines = Object.entries(fields)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .map(([k, v]) => `${k}: ${v}`);
  lines.push(`time: ${new Date(now).toISOString()}`, `portal: ${appUrlFor({ sitesEnabled: true })} (${hostname()})`);
  lines.push("", "Further alerts for this event and site are held for an hour.");

  sendEmail({
    to,
    from: senderFor({ sitesEnabled: true }),
    subject: `[Canopy alert] ${event}${fields.slug ? ` on ${fields.slug}` : ""}`,
    text: lines.join("\n"),
  }).catch(() => undefined);
}

/** Forgets what was sent, for tests. */
export function resetAlerts(): void {
  lastSent.clear();
}
