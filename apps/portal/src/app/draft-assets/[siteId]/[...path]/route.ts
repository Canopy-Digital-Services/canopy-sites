import { NextResponse } from "next/server";
import { fetchSiteFile, isSiteFilePath } from "@/lib/builder-client";
import { draftBuildsOf } from "@/lib/site-tools";
import { DRAFT_IMAGE } from "@/lib/site-media/draft-assets";

/**
 * An image of a client site's draft build (ROADMAP E50). The canvas and the
 * preview page load a page's files from where the site is live, and a photo
 * the draft brings isn't there yet, so `/canvas` points the draft page's
 * images here instead (`src/lib/site-media/draft-assets.ts`).
 *
 * The canvas's requests carry no session, so this is public, as `/demo` is
 * for the demo's draft. It serves nothing but a fingerprinted image file
 * under `_astro/`, of the site's current draft: no draft, no file. Its
 * address holds the site's id and the file's hash, which only the draft's
 * own page gives out.
 */

const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ siteId: string; path: string[] }> }) {
  const { siteId, path } = await params;
  if (path.length !== 2 || path[0] !== "_astro" || !DRAFT_IMAGE.test(path[1]) || !isSiteFilePath(path)) return notFound();
  const draft = await draftBuildsOf(siteId);
  if (!draft) return notFound();

  const upstream = await fetchSiteFile(draft.slug, "preview", path);
  const served = upstream.headers.get("x-canopy-build");
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !served || !draft.builds.includes(served) || !type.startsWith("image/")) return notFound();

  return new NextResponse(upstream.body, {
    headers: {
      "Content-Type": type,
      // The draft's own, and gone when it is published or discarded.
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
