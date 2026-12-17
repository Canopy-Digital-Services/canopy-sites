import { timingSafeEqual } from "node:crypto";
import { builderConfigured } from "@/lib/builder-client";
import { prisma } from "@/lib/db";
import { sendAlert } from "@/lib/alerts";

/**
 * POST /api/builder/alerts: the builder reporting a failure only it sees, a
 * nightly rebuild (Epic 49). It answers to the token the portal and builder
 * already share, which already drives the builder, so the route adds nothing
 * to what the token is worth. Its one act is `sendAlert`, which holds a
 * second mail for the same event and site for an hour.
 *
 * Body: `{ event, slug?, message? }`. `nightly_rebuild_failed` names a site;
 * `nightly_tick_failed` (the schedule itself failed) names none.
 */

const EVENTS = new Set(["nightly_rebuild_failed", "nightly_tick_failed"]);
const MAX_FIELD = 2000;

function authorized(req: Request): boolean {
  const header = req.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const expected = Buffer.from(process.env.BUILDER_TOKEN ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value.slice(0, MAX_FIELD) : undefined;
}

export async function POST(req: Request) {
  if (!builderConfigured()) return Response.json({ error: "Not found" }, { status: 404 });
  if (!authorized(req)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Expected a JSON object" }, { status: 400 });
  const { event, slug, date, message, output } = body as Record<string, unknown>;
  if (typeof event !== "string" || !EVENTS.has(event)) return Response.json({ error: "Unknown event" }, { status: 400 });

  let site: string | undefined;
  if (event === "nightly_rebuild_failed") {
    if (typeof slug !== "string" || slug.length > 100) return Response.json({ error: "Unknown site" }, { status: 400 });
    const found = await prisma.site.findUnique({ where: { slug }, select: { slug: true } });
    if (!found) return Response.json({ error: "Unknown site" }, { status: 400 });
    site = found.slug;
  }

  sendAlert(event, { slug: site, date: text(date), message: text(message), output: text(output) });
  return new Response(null, { status: 204 });
}
