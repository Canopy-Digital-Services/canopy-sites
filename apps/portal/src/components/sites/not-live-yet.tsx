// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { EmptyState } from "@/components/patterns/empty-state";
import { PageContent } from "@/components/patterns/page-content";
import { PageHeader } from "@/components/patterns/page-header";

/**
 * An editing tab of a site linked before it launched (no production
 * hostname). The canvas and the preview page, which holds the only Publish,
 * load a site from where it is live (PRD D47), so an edit made here before
 * then could be neither seen nor published.
 */
export function NotLiveYet({ title }: { title: string }) {
  return (
    <PageContent width="wide">
      <div className="space-y-6">
        <PageHeader title={title} />
        <EmptyState title="Nothing to edit yet" description="You can edit your site here once it's live." />
      </div>
    </PageContent>
  );
}
