// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireAuth } from "@/lib/auth-utils";
import { stagedSiteFor } from "@/lib/staging";
import { EmptyState } from "@/components/patterns/empty-state";
import { PageContent } from "@/components/patterns/page-content";
import { PageHeader } from "@/components/patterns/page-header";

/**
 * An editing tab of a site linked before it launched (no production
 * hostname). The canvas and the preview page, which holds the only Publish,
 * load a site from where it is live (PRD D47), so an edit made here before
 * then could be neither seen nor published. What there is to see is the
 * staged site, while Canopy has it on (ROADMAP E43).
 */
export async function NotLiveYet({ title, siteId, children }: { title: string; siteId: string; children?: React.ReactNode }) {
  const staged = await stagedSiteFor(await requireAuth(), siteId);
  return (
    <PageContent width="wide">
      <div className="space-y-6">
        <PageHeader title={title} />
        <EmptyState
          title="Nothing to edit yet"
          action={
            staged ? (
              <Button asChild>
                <a href={staged.link()} target="_blank" rel="noopener">
                  View site
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            ) : undefined
          }
        />
        {children}
      </div>
    </PageContent>
  );
}
