/**
 * Where a site's draft is with its preview build, for the Preview buttons in
 * the Sites chrome and on Quick Edit. Kept apart from the components so it can
 * be tested without a browser.
 */

export type DraftBuild = { status: string; buildStatus: string | null };

/** A draft whose build failed stays a draft, and waits for its next edit (site-tools refreshChange). */
export function previewFailed(draft: DraftBuild): boolean {
  return draft.status === "DRAFT" && draft.buildStatus === "FAILED";
}

/**
 * Whether the draft's preview is still being made: a draft that is neither
 * previewed nor failed, whether its build is queued, running, or not started.
 * Preview stays disabled meanwhile, since the preview page would only show
 * the version before this edit, or nothing.
 */
export function previewBuilding(draft: DraftBuild): boolean {
  return draft.status === "DRAFT" && !previewFailed(draft);
}
