// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentAccountId, requireAuth } from "@/lib/auth-utils";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import { productMetadata, requireHomeHost } from "@/lib/product";
import { builderConfigured } from "@/lib/builder-client";
import { getSiteEditing, previewableSite, previewStartPath, publisher } from "@/lib/site-tools";
import { liveSite } from "@/lib/site-live";
import { ActingBanner } from "@/components/acting-banner";
import { SiteHoldProvider } from "@/components/sites/site-hold";
import { PreviewView } from "./preview-view";

export const dynamic = "force-dynamic";
// A Sites page whatever the root's default is: the Sites favicon, its own title.
export const metadata: Metadata = {
  ...productMetadata("sites"),
  title: "Preview",
  robots: { index: false, follow: false },
};

/**
 * Preview (PRD D47): the site's draft in a tab of its own, the site filling
 * the window with the preview bar along the bottom, which holds the only
 * Publish. Outside (admin), so no Sites chrome. Without a path it opens on
 * the page the draft changes. Everyone on the account can look; while
 * someone else is making edits (D64) the bar says who, where Publish would be.
 * Only the account's admin publishes (D63): anyone else's bar sends the draft
 * to them instead.
 */
export default async function PreviewPage({ params }: { params: Promise<{ siteId: string; path?: string[] }> }) {
  const { siteId, path } = await params;
  const session = await requireAuth();
  const accountId = await getCurrentAccountId();
  await requireHomeHost(await getAccountEntitlements(accountId));
  const site = await previewableSite(session, siteId);
  const live = site ? liveSite(site) : null;
  if (!site || !live || !builderConfigured()) notFound();

  const start = path?.length ? `/${path.join("/")}` : await previewStartPath(accountId, site.id).catch(() => "/");
  // Who has the site as the page renders. Opening the page takes nothing; Publish is the edit here.
  const editing = (await getSiteEditing(accountId, session.user.id)) ?? { by: null, marker: "", hasDraft: false, draftBy: null, draftSummary: null };
  const admin = await publisher({ accountId, userId: session.user.id, actAsId: session.actingAs?.id ?? null }).catch(() => null);
  return (
    <SiteHoldProvider initial={editing} reload={false}>
      <PreviewView
        siteId={site.id}
        siteName={site.name}
        live={live}
        startPath={start}
        // The demo is served from its builds, so a publish is live at once; a client
        // site is live once its own deploy finishes, until E36 serves it from builds too.
        liveNow={site.isDemo}
        host={site.isDemo ? null : (site.productionHostnames[0] ?? null)}
        sendTo={admin?.name ?? null}
        banner={<ActingBanner />}
      />
    </SiteHoldProvider>
  );
}
