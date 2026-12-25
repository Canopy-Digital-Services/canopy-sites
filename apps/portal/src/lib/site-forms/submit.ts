/**
 * A response to a form on a Canopy Site: an ordinary form post, from the
 * page's script or from the browser itself. The site is the one whose
 * production hostname the post comes from, and the form is its entry with
 * the key in the address, so a page can only ever send to its own site's
 * forms.
 *
 * The portal's copy of a form (copy.ts) can be behind the page, so what
 * differs from it is never a refusal: an answer to a question it doesn't have
 * is stored under the question's id, a choice it doesn't list is stored as
 * sent, and a required question left out is the page's to catch.
 */
import type { FieldType, Site } from "@prisma/client";
import { answerIssue, DECOY_FIELD, PAGE_FIELD, SECONDS_FIELD, TURNSTILE_FIELD } from "@canopy/site-contract/forms";
import { prisma } from "@/lib/db";
import { isRateLimited } from "@/lib/rate-limit";
import { bodyWithin, closedBy, storeSubmission } from "@/lib/submit-stages";
import { getClientIP, hashIP } from "@/lib/validation";
import { numberAnswer } from "../../../embed/src/validation";
import { storedPhone } from "../../../embed/src/phone";
import { questionType } from "./questions";
import { passedTurnstile, spamReason } from "./spam";

const MAX_BODY = 256 * 1024;
const MAX_ANSWERS = 60;
const PER_SENDER = { max: 10, windowMs: 60 * 1000 };
/** A question's id, as the contract writes one. Whatever else is sent isn't an answer. */
const QUESTION_ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

export type SiteFormRefusal = "unknown" | "closed" | "full" | "too-many" | "too-large" | "empty" | "invalid";

const REFUSALS: Record<SiteFormRefusal, { status: number; message: string }> = {
  unknown: { status: 404, message: "There is no form at this address." },
  closed: { status: 403, message: "This form is closed." },
  full: { status: 403, message: "This form is full." },
  "too-many": { status: 429, message: "That's a lot of messages at once. Try again in a minute." },
  "too-large": { status: 413, message: "That's more than this form can take." },
  empty: { status: 400, message: "Nothing was filled in." },
  invalid: { status: 400, message: "Some answers need another look." },
};

/** The site whose own production hostname a request comes from. */
async function siteAt(request: Request): Promise<{ site: Pick<Site, "id" | "productionHostnames">; origin: string } | null> {
  const from = request.headers.get("origin") ?? request.headers.get("referer");
  let url: URL;
  try {
    url = new URL(from ?? "");
  } catch {
    return null;
  }
  const site = await prisma.site.findFirst({
    where: { productionHostnames: { has: url.hostname } },
    select: { id: true, productionHostnames: true },
  });
  return site && { site, origin: url.origin };
}

const PER_READER = { max: 60, windowMs: 60 * 1000 };

/**
 * Whether a form still takes responses, for its page to ask as it opens: a
 * form with a limit can fill while the page, built before then, still shows
 * it. `{ ok: true }`, or the code and message a response would be refused
 * with. Anything in doubt is open, the form the portal has no copy of yet
 * included; sending is what decides.
 */
export async function siteFormState(request: Request, key: string): Promise<Response> {
  const from = await siteAt(request);
  if (!from) return json({ ok: false, code: "unknown", message: REFUSALS.unknown.message }, 404, null);
  const { origin } = from;
  const open = json({ ok: true }, 200, origin);
  if (isRateLimited(`site-form-state:${hashIP(getClientIP(request))}`, PER_READER.max, PER_READER.windowMs)) return open;
  const form = await prisma.form.findUnique({ where: { siteId_key: { siteId: from.site.id, key } } });
  if (!form) return open;
  const closed = form.published ? await closedBy(form) : "deadline";
  if (!closed) return open;
  const code: SiteFormRefusal = closed === "full" ? "full" : "closed";
  return json({ ok: false, code, message: REFUSALS[code].message }, 200, origin);
}

export async function handleSiteForm(request: Request, key: string): Promise<Response> {
  const from = await siteAt(request);
  if (!from) return refuse(request, null, "unknown");
  const { origin } = from;
  const form = await prisma.form.findUnique({
    where: { siteId_key: { siteId: from.site.id, key } },
    include: { fields: { orderBy: { order: "asc" } } },
  });
  if (!form) return refuse(request, origin, "unknown");

  const ip = getClientIP(request);
  const ipHash = hashIP(ip);
  if (isRateLimited(`site-form:${ipHash}`, PER_SENDER.max, PER_SENDER.windowMs)) return refuse(request, origin, "too-many");
  if (!form.published) return refuse(request, origin, "closed");
  const closed = await closedBy(form);
  if (closed) return refuse(request, origin, closed === "full" ? "full" : "closed");

  const body = await bodyWithin(request, MAX_BODY);
  if (body === null) return refuse(request, origin, "too-large");
  const sent = new URLSearchParams(body);
  const { data, issues, texts } = readAnswers(sent, new Map(form.fields.map((f) => [f.name, f.type])));
  if (Object.keys(issues).length) return refuse(request, origin, "invalid", issues);
  if (Object.keys(data).length === 0) return refuse(request, origin, "empty");

  let spam = spamReason({ decoy: sent.get(DECOY_FIELD), seconds: sent.get(SECONDS_FIELD), texts });
  if (!spam && form.turnstile && !(await passedTurnstile(sent.get(TURNSTILE_FIELD), ip))) spam = "turnstile";

  await storeSubmission({ form, fields: form.fields, data, request, ipHash, spam });

  if (wantsJson(request)) return json({ ok: true }, 200, origin);
  return new Response(null, { status: 303, headers: { Location: `${pageUrl(sent.get(PAGE_FIELD), origin)}#${key}-sent` } });
}

/** The answers as they are stored, and what is wrong with any that can't be. */
function readAnswers(sent: URLSearchParams, types: Map<string, FieldType>) {
  const data: Record<string, unknown> = {};
  const issues: Record<string, string> = {};
  const texts: string[] = [];
  const ids = [...new Set(sent.keys())].filter((id) => id !== TURNSTILE_FIELD && QUESTION_ID.test(id)).slice(0, MAX_ANSWERS);
  for (const id of ids) {
    // Postgres can't hold a NUL in text.
    const values = sent.getAll(id).map((v) => v.replaceAll("\0", "").trim()).filter(Boolean);
    if (!values.length) continue;
    const field = types.get(id);
    const type = field && questionType(field);
    const issue = values.map((v) => answerIssue(type ?? "long-text", v)).find(Boolean);
    if (issue) {
      issues[id] = issue;
      continue;
    }
    const [value] = values;
    if (type === "choose-several") data[id] = [...new Set(values)];
    else if (type === "name") data[id] = { single: value };
    else if (type === "phone") data[id] = storedPhone({ number: value });
    else if (type === "number") data[id] = numberAnswer(value) ?? value;
    // An approval's answer is the statement as the page showed it, so what was agreed to outlives a rewording.
    else data[id] = type || values.length === 1 ? value : values;
    if (type === "name" || type === "short-text" || type === "long-text") texts.push(value);
  }
  return { data, issues, texts };
}

const wantsJson = (request: Request) => (request.headers.get("accept") ?? "").includes("application/json");

function json(body: object, status: number, origin: string | null): Response {
  return Response.json(body, { status, headers: origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {} });
}

/** The page a form was sent from, on the site it was sent from and nowhere else. */
function pageUrl(page: string | null, origin: string): string {
  try {
    const url = new URL(page ?? "/", origin);
    if (url.origin === origin) return url.origin + url.pathname;
  } catch {
    // Not a path; the home page.
  }
  return `${origin}/`;
}

/** A refusal: for the page's script to show, or a plain page when the browser sent the form itself. */
function refuse(request: Request, origin: string | null, code: SiteFormRefusal, answers?: Record<string, string>): Response {
  const { status, message } = REFUSALS[code];
  if (wantsJson(request)) return json({ ok: false, code, message, answers }, status, origin);
  const lines = [message, ...new Set(Object.values(answers ?? {}))];
  if (answers) lines.push("Go back to the form to change them.");
  return new Response(lines.join("\n\n"), {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
