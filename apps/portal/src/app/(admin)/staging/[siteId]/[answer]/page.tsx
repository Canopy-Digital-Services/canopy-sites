// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth-utils";
import { ownPath } from "@/lib/own-path";
import { stagedSiteFor } from "@/lib/staging";
import { PageContent } from "@/components/patterns/page-content";
import { AnswerCard } from "./answer-card";

const ANSWERS = { approve: "APPROVAL", change: "CHANGE" } as const;

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Where the staged site's bar sends Approve and Request a change (ROADMAP
 * E43): the portal, so the answer is from someone signed in to the site's
 * account. `commit` and `page` are what they were looking at.
 */
export default async function StagingAnswerPage({
  params,
  searchParams,
}: {
  params: Promise<{ siteId: string; answer: string }>;
  searchParams: Promise<{ commit?: string | string[]; page?: string | string[] }>;
}) {
  const session = await requireAuth();
  const { siteId, answer } = await params;
  const { commit, page } = await searchParams;
  const staged = Object.hasOwn(ANSWERS, answer) ? await stagedSiteFor(session, siteId) : null;
  if (!staged) notFound();
  const path = ownPath(page);

  return (
    <PageContent>
      <div className="mx-auto max-w-[480px]">
        <AnswerCard
          siteId={staged.siteId}
          siteName={staged.name}
          kind={ANSWERS[answer as keyof typeof ANSWERS]}
          commit={String(commit ?? "")}
          page={path ?? "/"}
          back={staged.link(path)}
        />
      </div>
    </PageContent>
  );
}
