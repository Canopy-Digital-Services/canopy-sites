import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import type { ChangeOp } from "@canopy/site-contract";
import { resolveFile, sendFile, TYPES } from "./serve.ts";
import {
  BUILD_ID,
  dropStaging,
  getBuild,
  isView,
  keepMedia,
  mediaToSend,
  publish,
  readAsset,
  readSiteContent,
  resetToTag,
  siteStatus,
  SLUG,
  startNightlyRebuilds,
  startPreview,
  startStaging,
  viewRoot,
  type SiteRef,
} from "./sites.ts";
import { failureFields, StepError } from "./run.ts";
import { AppAccessError, appConfig, appRepos } from "./github-app.ts";
import { MAX_MEDIA_BYTES, parseMedia, SHA256 } from "./media.ts";

/**
 * Internal API for the portal. Not routed by Traefik: only containers on the
 * same Docker network reach it, and every route except /healthz needs the
 * shared bearer token. The portal is the authority on which site is whose;
 * the builder trusts the site reference it sends.
 */

const TOKEN = process.env.BUILDER_TOKEN ?? "";
if (TOKEN.length < 32) {
  console.error("BUILDER_TOKEN must be set to at least 32 characters");
  process.exit(1);
}
const PORT = Number(process.env.PORT ?? 4100);
const MAX_BODY = 1_000_000;

function authorized(req: IncomingMessage) {
  const header = req.headers.authorization ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const expected = Buffer.from(TOKEN);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function json(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

async function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > max) throw new StepError("Request body too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parsed = JSON.parse((await readBody(req, MAX_BODY)).toString("utf8") || "{}");
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new StepError("Expected a JSON object");
  return parsed;
}

function siteRef(slug: string, body: Record<string, unknown>): SiteRef {
  const { repoUrl, branch, timeZone } = body;
  if (typeof repoUrl !== "string" || typeof branch !== "string") throw new StepError("repoUrl and branch are required");
  return { slug, repoUrl, branch, timeZone: typeof timeZone === "string" ? timeZone : undefined };
}

const OPS = new Set(["add", "remove", "replace", "move"]);
function parseOps(value: unknown): ChangeOp[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) throw new StepError("ops must be a list of at most 100 changes");
  return value.map((o, i) => {
    if (!o || typeof o !== "object") throw new StepError(`Change ${i + 1} is not an object`);
    const { collection, op, path: p, value: v, from, address, before } = o as Record<string, unknown>;
    if (typeof op !== "string" || !OPS.has(op)) throw new StepError(`Change ${i + 1} needs an op (add, remove, replace, move)`);
    if (typeof address === "string") {
      if (before !== undefined && typeof before !== "string") throw new StepError(`Change ${i + 1}: before must be an id`);
      return { op: op as ChangeOp["op"], address, value: v, before: before as string | undefined };
    }
    if (typeof collection !== "string" || typeof p !== "string") {
      throw new StepError(`Change ${i + 1} needs an address, or a collection and a path`);
    }
    if (from !== undefined && typeof from !== "string") throw new StepError(`Change ${i + 1}: from must be a path`);
    return { collection, op: op as ChangeOp["op"], path: p, value: v, from: from as string | undefined };
  });
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://builder");
  const parts = url.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && url.pathname === "/healthz") return json(res, 200, { ok: true });
  if (!authorized(req)) return json(res, 401, { error: "Unauthorized" });

  // GET /v1/repos: the repos the Canopy Sites GitHub App is installed on, in
  // Canopy's org and in each client's, for the portal's Link a site picker.
  // 404 when the App isn't configured.
  if (req.method === "GET" && url.pathname === "/v1/repos") {
    try {
      const app = appConfig();
      if (!app) return json(res, 404, { error: "The Canopy Sites GitHub App isn't configured on the builder" });
      return json(res, 200, { repos: await appRepos(app) });
    } catch (err) {
      if (err instanceof AppAccessError) return json(res, 502, { error: err.message });
      throw err;
    }
  }

  // /v1/sites/:slug/...
  if (parts[0] !== "v1" || parts[1] !== "sites" || !parts[2]) return json(res, 404, { error: "Not found" });
  const slug = parts[2];
  if (!SLUG.test(slug) || slug.length > 40) return json(res, 400, { error: "Bad site slug" });
  const action = parts[3];

  // GET /v1/sites/:slug/status
  if (req.method === "GET" && action === "status") return json(res, 200, await siteStatus(slug));

  // GET /v1/sites/:slug/builds/:id
  if (req.method === "GET" && action === "builds" && parts[4]) {
    if (!BUILD_ID.test(parts[4])) return json(res, 400, { error: "Bad build id" });
    const rec = await getBuild(slug, parts[4]);
    return rec ? json(res, 200, rec) : json(res, 404, { error: "No such build" });
  }

  // GET /v1/sites/:slug/files/(current|preview|staging)/<path>
  if (req.method === "GET" && action === "files" && isView(parts[4])) {
    const root = await viewRoot(slug, parts[4]);
    if (!root) return json(res, 404, { error: "Nothing built yet" });
    const rest = "/" + url.pathname.split("/").slice(6).join("/");
    const file = await resolveFile(root, rest);
    const headers = { "X-Canopy-Build": path.basename(root) };
    if (file) return sendFile(res, file, 200, headers);
    const notFound = await resolveFile(root, "/404.html");
    if (notFound) return sendFile(res, notFound, 404, headers);
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found");
  }

  // GET /v1/sites/:slug/assets/<path>?branch=  (an image under src/assets, as the branch has it)
  if (req.method === "GET" && action === "assets") {
    const asset = parts.slice(4).join("/");
    const bytes = await readAsset(slug, url.searchParams.get("branch") ?? "", asset);
    if (!bytes) return json(res, 404, { error: "No such image" });
    res.writeHead(200, { "Content-Type": TYPES[path.extname(asset).toLowerCase()], "Content-Length": bytes.length, "Cache-Control": "no-cache" });
    return res.end(bytes);
  }

  // PUT /v1/sites/:slug/media/:sha256  (the photo's bytes)
  // A photo of a draft, sent once and named by its hash; previews and publishes then list it.
  if (req.method === "PUT" && action === "media" && parts[4]) {
    if (!SHA256.test(parts[4])) return json(res, 400, { error: "Bad photo name" });
    await keepMedia(slug, parts[4], await readBody(req, MAX_MEDIA_BYTES));
    return json(res, 200, { ok: true });
  }

  // DELETE /v1/sites/:slug/staging  (staging turned off)
  if (req.method === "DELETE" && action === "staging") {
    await dropStaging(slug);
    return json(res, 200, { ok: true });
  }

  if (req.method !== "POST") return json(res, 404, { error: "Not found" });
  const body = await readJson(req);

  // A preview or a publish that names photos the builder doesn't hold is answered 409 with their names;
  // the portal sends them and asks again.
  const media = action === "previews" || action === "publish" ? parseMedia(body.media) : [];
  if (media.length) {
    const missing = await mediaToSend(slug, media);
    if (missing.length) return json(res, 409, { error: "The builder doesn't have this change's photos yet", missing });
  }

  // POST /v1/sites/:slug/content  { repoUrl, branch, timeZone?, refresh? }
  if (action === "content") return json(res, 200, await readSiteContent(siteRef(slug, body), { refresh: body.refresh === true }));

  // POST /v1/sites/:slug/previews  { repoUrl, branch, buildId, ops, baseCommit?, media? }
  if (action === "previews") {
    const buildId = body.buildId;
    if (typeof buildId !== "string" || !BUILD_ID.test(buildId)) throw new StepError("buildId is required");
    const base = typeof body.baseCommit === "string" ? body.baseCommit : undefined;
    const rec = startPreview(siteRef(slug, body), buildId, parseOps(body.ops), base, media);
    return json(res, 202, { id: rec.id, status: rec.status });
  }

  // POST /v1/sites/:slug/staging  { repoUrl, branch, timeZone?, buildId }
  if (action === "staging") {
    if (typeof body.buildId !== "string" || !BUILD_ID.test(body.buildId)) throw new StepError("buildId is required");
    const rec = startStaging(siteRef(slug, body), body.buildId);
    return json(res, 202, { id: rec.id, status: rec.status });
  }

  // POST /v1/sites/:slug/publish  { repoUrl, branch, buildId, ops, baseCommit, message, authorName, authorEmail, media? }
  if (action === "publish") {
    const { buildId, baseCommit, message, authorName, authorEmail } = body;
    if (typeof buildId !== "string" || !BUILD_ID.test(buildId)) throw new StepError("buildId is required");
    if (typeof baseCommit !== "string" || !/^[0-9a-f]{40}$/.test(baseCommit)) throw new StepError("baseCommit is required");
    if (typeof message !== "string" || !message.trim() || message.length > 2000) throw new StepError("message is required");
    if (typeof authorName !== "string" || typeof authorEmail !== "string") throw new StepError("author is required");
    const result = await publish(
      siteRef(slug, body),
      buildId,
      parseOps(body.ops),
      baseCommit,
      message,
      {
        name: authorName.replace(/[\n\r<>]/g, "").slice(0, 100) || "Canopy",
        email: /^[^\s<>@]+@[^\s<>@]+$/.test(authorEmail) ? authorEmail : "sites@canopyds.com",
      },
      media,
    );
    return json(res, 200, result);
  }

  // POST /v1/sites/:slug/reset  { repoUrl, branch, tag }
  if (action === "reset") {
    if (typeof body.tag !== "string") throw new StepError("tag is required");
    return json(res, 200, await resetToTag(siteRef(slug, body), body.tag));
  }

  return json(res, 404, { error: "Not found" });
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    const known = err instanceof StepError || err instanceof SyntaxError;
    // A known failure is the portal's to word for the owner, and Canopy's to read here (Epic 46, H6).
    const path = new URL(req.url ?? "/", "http://builder").pathname;
    if (known) console.warn(JSON.stringify({ event: "builder_request_failed", method: req.method, path, ...failureFields(err) }));
    else console.error(JSON.stringify({ event: "builder_error", method: req.method, path, message: (err as Error).message, stack: (err as Error).stack }));
    if (!res.headersSent) json(res, known ? 422 : 500, { error: known ? (err as Error).message : "Builder error", issues: (err as { issues?: unknown }).issues });
    else res.end();
  });
}).listen(PORT, () => {
  console.log(JSON.stringify({ event: "builder_listening", port: PORT }));
  startNightlyRebuilds();
});
