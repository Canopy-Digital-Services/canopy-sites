/**
 * A site's form as it looks on the site, for its card in the Forms tab: the
 * published page it is on, moved and scaled so the form fills the card. The
 * card shows it in a sandboxed frame; none of the site's scripts run in it
 * (the route's CSP allows only the one added here), so opening the Forms tab
 * is never a visit in the site's stats.
 */
import { prisma } from "@/lib/db";
import { liveSite, liveUrl, type LiveSite } from "@/lib/site-live";
import { fetchLivePage, pageLinks } from "@/lib/site-tools/live-page";
import { pageText } from "@/lib/site-tools/page-text";

type PictureSite = { id: string; slug: string; isDemo: boolean; productionHostnames: string[] };

/** The keys of the forms a page has, from where they send (`SiteForm.astro`). */
export const formsOn = (html: string): string[] => [...html.matchAll(/<form\b[^>]*\saction="[^"]*\/api\/site-forms\/v1\/([a-z0-9-]+)"/g)].map((m) => m[1]);

async function pageHtml(site: PictureSite, live: LiveSite, page: string): Promise<string | null> {
  const res = await fetchLivePage(site, live, page);
  return res?.ok && res.headers.get("content-type")?.startsWith("text/html") ? res.text() : null;
}

const KEPT_MS = 10 * 60_000;
const found = new Map<string, { at: number; pages: Promise<Map<string, string>> }>();

/** Which page each form Canopy built is on: the home page and the pages it links to, looked through once and kept a while. */
function builtInPages(site: PictureSite, live: LiveSite): Promise<Map<string, string>> {
  const kept = found.get(site.id);
  if (kept && Date.now() - kept.at < KEPT_MS) return kept.pages;
  const pages = (async () => {
    const on = new Map<string, string>();
    const home = await pageHtml(site, live, "/");
    if (home === null) {
      found.delete(site.id);
      return on;
    }
    const paths = pageText(home, pageLinks(live, "/")).links.slice(0, 40);
    const htmls = await Promise.all(paths.map((path) => pageHtml(site, live, path)));
    // The home page last: a form with a page of its own is shown there.
    for (const [i, html] of [...htmls, home].entries()) {
      for (const key of formsOn(html ?? "")) if (!on.has(key)) on.set(key, paths[i] ?? "/");
    }
    return on;
  })();
  found.set(site.id, { at: Date.now(), pages });
  return pages;
}

/** The form's page ready to show in its card, or null when the form isn't on the live site. `nonce` lets the added script run. */
export async function formPicture(accountId: string, formId: string, nonce: string): Promise<string | null> {
  const form = await prisma.form.findFirst({
    where: { id: String(formId), accountId, published: true },
    select: { key: true, ownerMade: true, site: { select: { id: true, slug: true, isDemo: true, productionHostnames: true } } },
  });
  const live = form?.site ? liveSite(form.site) : null;
  if (!form?.site || !form.key || !live) return null;

  const page = form.ownerMade ? `/forms/${form.key}` : (await builtInPages(form.site, live)).get(form.key);
  const html = page ? await pageHtml(form.site, live, page) : null;
  if (!page || !html || !formsOn(html).includes(form.key)) return null;

  const head = `<base href="${liveUrl(live, page).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`;
  const script = `<script nonce="${nonce}">${FIT}(${JSON.stringify(form.key)})</script>`;
  // The CSP would refuse the site's scripts anyway; taken out, they don't fill the browser's console with refusals.
  const still = html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  const based = /<head(\s[^>]*)?>/i.test(still) ? still.replace(/<head(\s[^>]*)?>/i, (m) => m + head) : head + still;
  // The Editor's flag has the site show what its scripts would otherwise reveal on scroll.
  const flagged = based.replace(/<html/i, (m) => `${m} data-canopy-editor`);
  return /<\/body>/i.test(flagged) ? flagged.replace(/<\/body>/i, (m) => script + m) : flagged + script;
}

/** Runs in the frame, where only strings go: hides what is round the form, fits the form to the frame, and tells the card. */
const FIT = `(function (key) {
  var form = document.querySelector('form[action$="/api/site-forms/v1/' + key + '"]');
  if (!form) return;
  for (var el = form; el !== document.body && el.parentElement; el = el.parentElement) {
    [].forEach.call(el.parentElement.children, function (other) {
      if (other !== el && other.style) other.style.setProperty("visibility", "hidden", "important");
    });
  }
  var root = document.documentElement;
  root.style.setProperty("overflow", "hidden", "important");
  root.style.setProperty("transform-origin", "0 0", "important");
  function place() {
    root.style.setProperty("transform", "none", "important");
    var box = form.getBoundingClientRect();
    if (!box.width || !box.height) return;
    var scale = (innerWidth * 0.84) / box.width;
    var top = Math.max(innerHeight * 0.09, (innerHeight - box.height * scale) / 2);
    var x = innerWidth / 2 - (box.left + box.width / 2) * scale;
    root.style.setProperty("transform", "translate(" + x + "px," + (top - box.top * scale) + "px) scale(" + scale + ")", "important");
    parent.postMessage({ source: "canopy-form-picture" }, "*");
  }
  place();
  addEventListener("load", place);
  addEventListener("resize", place);
  // The card may start listening after this has run.
  addEventListener("message", place);
  document.fonts.ready.then(place);
})`;
