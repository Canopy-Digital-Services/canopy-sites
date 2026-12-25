// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { notFound } from "next/navigation";
import { addressMatches, fieldLimit, shapeFor } from "@canopy/site-contract";
import { getCurrentAccountId, requireAuth } from "@/lib/auth-utils";
import { getAccountSite } from "@/lib/data-access/sites";
import { builderConfigured } from "@/lib/builder-client";
import { getDraftView, getSiteEditing, ToolError } from "@/lib/site-tools";
import { BUILDER_FAILED } from "@/lib/site-tools/builder-failure";
import { liveSite } from "@/lib/site-live";
import { photoListAt } from "@/lib/site-tools/photo-lists";
import { PageContent } from "@/components/patterns/page-content";
import { PageHeader } from "@/components/patterns/page-header";
import { EmptyState } from "@/components/patterns/empty-state";
import { NotLiveYet } from "@/components/sites/not-live-yet";
import { PhotoGrid } from "@/components/sites/photo-grid";
import { BlockedNotice, SiteHoldProvider } from "@/components/sites/site-hold";

export const dynamic = "force-dynamic";

/** The site's gallery as its draft has it (Epic 50). A site whose published content has no gallery has no such page, as its nav has no such tab. */
export default async function ImagesPage() {
  const session = await requireAuth();
  const accountId = await getCurrentAccountId();
  const site = await getAccountSite(accountId);
  if (!site || !builderConfigured()) notFound();

  let view: Awaited<ReturnType<typeof getDraftView>>;
  try {
    view = await getDraftView(accountId, site.id);
  } catch (err) {
    if (!(err instanceof ToolError)) throw err;
    return (
      <PageContent width="wide">
        <div className="space-y-6">
          <PageHeader title="Images" />
          {/* The builder's failure already says what the title does; only its try-again is news. */}
          <EmptyState title="Your site couldn't be loaded" description={err.message === BUILDER_FAILED.read ? "Try again in a moment." : err.message} />
        </div>
      </PageContent>
    );
  }

  if (!photoListAt(view.published, view.guide, "gallery")) notFound();
  if (!liveSite(site)) return <NotLiveYet title="Images" siteId={site.id} />;
  const gallery = photoListAt(view.content, view.guide, "gallery");
  // Who has the site as the page renders (PRD D64). Opening the page takes nothing.
  const editing = await getSiteEditing(accountId, session.user.id);

  return (
    <PageContent width="wide">
      <div className="space-y-6">
        <PageHeader title="Images" />
        <SiteHoldProvider initial={editing}>
          <div className="space-y-6">
            <BlockedNotice previewHref={`/preview/${site.id}`} />
            {gallery ? (
              <PhotoGrid
                list={gallery}
                fixed={view.site.fixedLists.some((pattern) => addressMatches(pattern, gallery.address))}
                shape={shapeFor(view.guide.shapes, `${gallery.address}/photo/src`)}
                altMax={fieldLimit(`${gallery.address}/photo/alt`, view.guide.limits)}
                site={{ id: site.id, commit: view.commit }}
              />
            ) : null}
          </div>
        </SiteHoldProvider>
      </div>
    </PageContent>
  );
}
