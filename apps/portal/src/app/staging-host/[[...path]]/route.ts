import { NextResponse, type NextRequest } from "next/server";
import { fetchSiteFile, isSiteFilePath } from "@/lib/builder-client";
import { parseRange } from "@/lib/byte-range";
import { ownPath } from "@/lib/own-path";
import { personName } from "@/lib/person";
import { appUrlFor } from "@/lib/product";
import { latestApproval } from "@/lib/site-tools/help-requests";
import { shownCommitOf, stagedSite, STAGING_COOKIE, stagingCookie } from "@/lib/staging";
import { BAR_PATH, STAGING_BAR, withStagingBar } from "@/lib/staging/bar";
import { isStagingHost, STAGING_HEADERS } from "@/lib/staging/host";

/**
 * The staging host (ROADMAP E43). next.config sends its every path here, so
 * nothing of the portal answers on it; asked for on any other host, this
 * route is a 404.
 *
 * A site's private link, `/_staging/open/<token>`, leaves the token in a
 * cookie, and from then on the host's paths are that site's, from the
 * builder's staging build. The site is served at the root, as it will be on
 * its own domain, and without the sandbox `/demo` has: a sandboxed page's
 * requests for its own files would carry no cookie. What keeps its scripts
 * from the portal, which is the same site to a browser, is that the portal
 * takes nothing from another origin (`.claude/rules/public-api.md`).
 *
 * `/_staging/` is ours and no site's: the link, and the script of the bar each
 * page is given (`src/lib/staging/bar.ts`), whose buttons lead to the portal.
 */

type Context = { params: Promise<{ path?: string[] }> };

const isPath = (path: string[], ours: string) => `/${path.join("/")}` === ours;

const offHost = () => new NextResponse("Not found", { status: 404 });

/** A page of our own, which names no site: whoever reads it may hold no working link. */
function notice(status: number, text: string) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Site preview</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:1.0625rem/1.5 system-ui,sans-serif;color:#333;background:#fff}p{max-width:26rem;padding:1.5rem;text-align:center}</style>
</head>
<body><p>${text}</p></body>
</html>`;
  return new NextResponse(html, {
    status,
    headers: { ...STAGING_HEADERS, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
  });
}

const inactive = () => notice(404, "This preview link isn&rsquo;t active. Ask Canopy for a new one.");

async function open(token: string, page: string | null) {
  if (!(await stagedSite(token))) return inactive();
  // A path, so it stays on the host the link was for.
  return new NextResponse(null, { status: 302, headers: { ...STAGING_HEADERS, Location: ownPath(page) ?? "/", "Set-Cookie": stagingCookie(token) } });
}

export async function GET(request: NextRequest, { params }: Context) {
  if (!isStagingHost(request.headers.get("host"))) return offHost();
  const { path = [] } = await params;

  if (path.length === 1 && path[0] === "robots.txt") {
    return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { ...STAGING_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (path[0] === "_staging") {
    if (isPath(path, BAR_PATH)) {
      return new NextResponse(STAGING_BAR, { headers: { ...STAGING_HEADERS, "Content-Type": "text/javascript; charset=utf-8" } });
    }
    return path.length === 3 && path[1] === "open" ? open(path[2], request.nextUrl.searchParams.get("page")) : inactive();
  }

  const staged = await stagedSite(request.cookies.get(STAGING_COOKIE)?.value);
  if (!staged) return inactive();
  // A site's service worker would outlive its preview here, and answer for the next site this browser opens.
  if (request.headers.has("service-worker") || !isSiteFilePath(path)) {
    return new NextResponse("Not found", { status: 404, headers: STAGING_HEADERS });
  }

  let upstream: Response;
  try {
    upstream = await fetchSiteFile(staged.site.slug, "staging", path);
  } catch {
    return notice(502, "This preview can&rsquo;t be shown right now. Try again in a minute.");
  }
  const type = upstream.headers.get("content-type") ?? "application/octet-stream";
  // The builder's own answer, not a file: no staging build has succeeded yet.
  if (upstream.status === 404 && type.includes("application/json")) {
    return notice(404, "This preview isn&rsquo;t ready yet. Try again in a few minutes.");
  }
  const headers = { ...STAGING_HEADERS, "Content-Type": type };
  if (type.startsWith("text/html")) {
    const commit = await shownCommitOf(staged.siteId, upstream.headers.get("x-canopy-build") ?? "");
    const approval = await latestApproval(staged.siteId);
    // An approval is of one version: the next is the client's to approve again.
    const approver = commit && approval?.stagedCommit === commit ? approval.createdBy : null;
    const html = withStagingBar(await upstream.text(), {
      site: staged.site.name,
      commit: commit ?? "",
      answers: `${appUrlFor({ sitesEnabled: true })}/auth/back?to=/staging/${staged.siteId}/`,
      approvedBy: approver && personName(approver),
    });
    return new NextResponse(html, { status: upstream.status, headers });
  }
  if (/^(video|audio)\//.test(type)) return media(request, await upstream.arrayBuffer(), headers);
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}

/** A film or a sound, by the part the player asks for: Safari plays nothing from a server that only sends it whole. */
function media(request: NextRequest, bytes: ArrayBuffer, base: Record<string, string>) {
  const headers = { ...base, "Accept-Ranges": "bytes" };
  const range = parseRange(request.headers.get("range"), bytes.byteLength);
  if (range === "unsatisfiable") {
    return new NextResponse(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.byteLength}` } });
  }
  if (!range) return new NextResponse(bytes, { headers });
  return new NextResponse(bytes.slice(range.start, range.end + 1), {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${bytes.byteLength}` },
  });
}

/** The staging host takes no write, a server action's included. */
async function refuse(request: NextRequest) {
  if (!isStagingHost(request.headers.get("host"))) return offHost();
  return new NextResponse("Method not allowed", { status: 405, headers: { ...STAGING_HEADERS, Allow: "GET, HEAD" } });
}

export { refuse as POST, refuse as PUT, refuse as PATCH, refuse as DELETE, refuse as OPTIONS };
