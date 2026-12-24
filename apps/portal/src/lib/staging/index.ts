/**
 * A site's staging (ROADMAP E43): the operator names the site's in-progress
 * branch, the builder builds its tip, and whoever holds the site's private
 * link sees the build on the staging host. The row exists while staging is on.
 * Looking takes the link; saying something about it takes signing in to the
 * site's account, in the portal (`stagedSiteFor`).
 *
 * The operator's actions check `requireGlobalAdmin` and pass a site id, and
 * the staging host passes the token from its cookie.
 * Refusals the operator should read are a `StagingError`.
 */

import { randomBytes } from "node:crypto";
import type { Prisma, SiteStaging } from "@prisma/client";
import { prisma } from "@/lib/db";
import { BuilderError, dropStaging, fetchBuild, requestStaging } from "@/lib/builder-client";
import { getAccountOwner, sessionCanUseAccount } from "@/lib/data-access/memberships";
import { personName } from "@/lib/person";
import type { SessionContext } from "@/lib/session";
import { branchError } from "@/lib/sites";
import { isStagingHost } from "./host";

export class StagingError extends Error {}

// ---------------------------------------------------------------------------
// The link

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const newToken = () => randomBytes(32).toString("base64url");

/**
 * The staging host's address, from `STAGING_URL`, or null when it is unset
 * or names a host the portal wouldn't serve staging on. Never built from a
 * request's host.
 */
export function stagingOrigin(): string | null {
  const value = process.env.STAGING_URL;
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return isStagingHost(url.host) ? url.origin : null;
}

/** The link the operator sends, or null when this environment has no staging host. With a page, it opens there. */
export function stagingLink(token: string, page?: string | null): string | null {
  const origin = stagingOrigin();
  return origin && `${origin}/_staging/open/${token}${page ? `?page=${encodeURIComponent(page)}` : ""}`;
}

/** The site a link's token opens, or null for one that is unknown, replaced, or of a site whose staging is off. */
export async function stagedSite(token: string | undefined) {
  if (!token || !TOKEN.test(token)) return null;
  return prisma.siteStaging.findUnique({
    where: { token },
    select: { siteId: true, site: { select: { slug: true, name: true } } },
  });
}

/**
 * The staged site for someone signed in: on its account, or an operator.
 * Null for anyone else, and while there is nothing staged to see. `commit`
 * is the version the link shows now; `actAsId` is set while they act as its client.
 * `approver` names who approves in their place, or is null when they do:
 * approving is the admin's, as publishing is (PRD D63), or an operator's.
 */
export async function stagedSiteFor(session: SessionContext, siteId: string) {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, name: true, accountId: true } });
  if (!site || !(session.user.role === "GLOBAL_ADMIN" || (await sessionCanUseAccount(session, site.accountId)))) return null;
  const row = await getStaging(site.id);
  if (!row?.shownBuildId || !stagingOrigin()) return null;
  const admin = await getAccountOwner(site.accountId);
  const approves = session.user.role === "GLOBAL_ADMIN" || admin?.id === session.user.id;
  return {
    siteId: site.id,
    name: site.name,
    commit: row.shownCommit,
    approver: approves ? null : admin ? personName(admin) : "the account's admin",
    actAsId: session.actingAs?.accountId === site.accountId ? session.actingAs.id : null,
    link: (page?: string | null) => stagingLink(row.token, page)!,
  };
}

// ---------------------------------------------------------------------------
// The cookie

const DAYS_30 = 30 * 24 * 60 * 60;
/** As the session cookie: `__Host-` wants a Secure cookie, which plain-HTTP local dev can't have. */
const SECURE = (process.env.NEXTAUTH_URL ?? "").startsWith("https://");
export const STAGING_COOKIE = SECURE ? "__Host-canopy_staging" : "canopy_staging";

/** What opening a link leaves in the browser: the token, on the staging host alone, and out of a page's reach. */
export function stagingCookie(token: string): string {
  return `${STAGING_COOKIE}=${token}; Path=/; Max-Age=${DAYS_30}; HttpOnly; SameSite=Lax${SECURE ? "; Secure" : ""}`;
}

// ---------------------------------------------------------------------------
// The operator's side

/** The site's staging, with its build brought up to date, or null when it is off. */
export async function getStaging(siteId: string): Promise<SiteStaging | null> {
  const row = await prisma.siteStaging.findUnique({ where: { siteId } });
  return row && syncBuild(row);
}

/**
 * The commit of the build a page of the staged site was served from, or null
 * when the site shows another by now. The row can be behind the builder, which
 * is asked only when someone looks, so a build it doesn't know is looked up.
 */
export async function shownCommitOf(siteId: string, build: string): Promise<string | null> {
  const row = await getStaging(siteId);
  return row && row.shownBuildId === build ? row.shownCommit : null;
}

export async function turnOnStaging(siteId: string, branch: string): Promise<SiteStaging> {
  const name = String(branch ?? "").trim();
  const refusal = branchError(name);
  if (refusal) throw new StagingError(refusal);
  if (!stagingOrigin()) throw new StagingError("The staging host isn't configured in this environment.");
  const site = await siteToStage(siteId);
  // skipDuplicates: a site has one, and two clicks make one.
  const { count } = await prisma.siteStaging.createMany({
    data: { siteId: site.id, branch: name, token: newToken(), ...freshBuild() },
    skipDuplicates: true,
  });
  if (!count) throw new StagingError("Staging is already on for this site.");
  // What an earlier staging left at the builder, if turning it off couldn't reach it: the new link never shows that.
  await dropStaging(site.slug).catch(() => undefined);
  return build(site.id);
}

/** Builds the branch's tip again. The link keeps showing the last good build until this one is done. */
export async function updateStaging(siteId: string): Promise<SiteStaging> {
  const { count } = await prisma.siteStaging.updateMany({ where: { siteId }, data: freshBuild() });
  if (!count) throw new StagingError(OFF);
  return build(siteId);
}

/** Replaces the link: every one sent before stops working at once. */
export async function replaceStagingLink(siteId: string): Promise<void> {
  const { count } = await prisma.siteStaging.updateMany({ where: { siteId }, data: { token: newToken() } });
  if (!count) throw new StagingError(OFF);
}

export async function turnOffStaging(siteId: string): Promise<void> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { slug: true } });
  if (!site) throw new StagingError("That site doesn't exist.");
  // The row is what the staging host answers by, so staging is off once it's gone, whatever the builder says.
  await prisma.siteStaging.deleteMany({ where: { siteId } });
  await dropStaging(site.slug).catch((err) => console.warn(JSON.stringify({ event: "staging_drop_failed", siteId, message: (err as Error).message })));
}

const OFF = "Staging is off for this site.";
const LOG_MAX = 20_000;

/** The columns of a build that has just been asked for. Its id is the builder's too (its BUILD_ID). */
const freshBuild = () => ({
  buildId: `s${randomBytes(12).toString("hex")}`,
  buildStatus: "QUEUED" as const,
  buildCommit: null,
  buildError: null,
  buildLog: null,
  buildRequestedAt: new Date(),
  buildFinishedAt: null,
});

async function siteToStage(siteId: string) {
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { id: true, slug: true, repoUrl: true, account: { select: { timeZone: true } } },
  });
  if (!site) throw new StagingError("That site doesn't exist.");
  if (!site.repoUrl) throw new StagingError("Set the site's repository first.");
  return { id: site.id, slug: site.slug, repoUrl: site.repoUrl, timeZone: site.account.timeZone };
}

/** Sends the row's build to the builder. One it won't take is a failed build, so the operator's page shows why. */
async function build(siteId: string): Promise<SiteStaging> {
  const row = await prisma.siteStaging.findUniqueOrThrow({ where: { siteId } });
  try {
    const { slug, repoUrl, timeZone } = await siteToStage(siteId);
    await requestStaging({ slug, repoUrl, branch: row.branch, timeZone }, row.buildId);
    return row;
  } catch (err) {
    if (!(err instanceof BuilderError || err instanceof StagingError)) throw err;
    return settle(row, { buildStatus: "FAILED", buildError: err.message, buildFinishedAt: new Date() });
  }
}

/** Reads a build under way from the builder. One the builder can't be asked about stays as it was. */
async function syncBuild(row: SiteStaging): Promise<SiteStaging> {
  if (row.buildStatus !== "QUEUED" && row.buildStatus !== "RUNNING") return row;
  const site = await prisma.site.findUniqueOrThrow({ where: { id: row.siteId }, select: { slug: true } });
  let remote;
  try {
    remote = await fetchBuild(site.slug, row.buildId);
  } catch (err) {
    if (!(err instanceof BuilderError)) throw err;
    if (err.status !== 404) return row;
    return settle(row, { buildStatus: "FAILED", buildError: "The builder restarted and lost this build. Update to build it again.", buildFinishedAt: new Date() });
  }
  const done = {
    buildCommit: remote.baseCommit ?? null,
    buildLog: remote.log.slice(-LOG_MAX) || null,
    buildFinishedAt: remote.finishedAt ? new Date(remote.finishedAt) : new Date(),
  };
  switch (remote.status) {
    case "queued":
      return row;
    case "running":
      return row.buildStatus === "RUNNING" ? row : settle(row, { buildStatus: "RUNNING" });
    case "succeeded":
      return settle(row, { ...done, buildStatus: "SUCCEEDED", shownBuildId: row.buildId, shownCommit: done.buildCommit, shownAt: done.buildFinishedAt });
    case "superseded":
      return settle(row, { ...done, buildStatus: "FAILED", buildError: "Another build took this one's place. Update to build it again." });
    default:
      return settle(row, { ...done, buildStatus: "FAILED", buildError: remote.error ?? "The build failed." });
  }
}

/** Writes what became of a build, unless another build has been asked for since. */
async function settle(row: SiteStaging, data: Prisma.SiteStagingUpdateManyMutationInput): Promise<SiteStaging> {
  await prisma.siteStaging.updateMany({ where: { siteId: row.siteId, buildId: row.buildId }, data });
  return (await prisma.siteStaging.findUnique({ where: { siteId: row.siteId } })) ?? row;
}
