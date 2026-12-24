/** Reading the pages of a site as it is published, for quick edit's `read_page` and the Forms tab's cards. */
import { builderConfigured, fetchSiteFile } from "@/lib/builder-client";
import { liveUrl, sitePath, type LiveSite } from "@/lib/site-live";

/** A published page: the demo's from its published build, a client site's from its production hostname. Null when it couldn't be reached. */
export async function fetchLivePage(site: { slug: string; isDemo: boolean }, live: LiveSite, page: string): Promise<Response | null> {
  if (site.isDemo) {
    return builderConfigured() ? await fetchSiteFile(site.slug, "current", page.split("/").filter(Boolean)).catch(() => null) : null;
  }
  const address = liveUrl(live, page);
  const res = await fetch(address, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  // A redirect off the site's own origin is not a page of the site.
  return res && new URL(res.url || address).origin !== new URL(address).origin ? null : res;
}

/** For `pageText`: turns an href on `page` into the path of another of the site's pages, or null for anything else. */
export function pageLinks(live: LiveSite, page: string): (href: string) => string | null {
  const address = liveUrl(live, page);
  const base = new URL(live.origin ? address : `http://site.invalid${address}`);
  const here = sitePath(live, base.pathname);
  return (href) => {
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      return null;
    }
    if (url.origin !== base.origin) return null;
    if (live.prefix && url.pathname !== live.prefix && !url.pathname.startsWith(`${live.prefix}/`)) return null;
    // A file (a PDF, an image) isn't a page, nor is Cloudflare's address hiding.
    if (/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith(".html")) return null;
    if (url.pathname.startsWith("/cdn-cgi/")) return null;
    const linked = sitePath(live, url.pathname);
    return linked === here ? null : linked;
  };
}
