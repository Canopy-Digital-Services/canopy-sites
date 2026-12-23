"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAuth, getCurrentAccountId } from "@/lib/auth-utils";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import type { ChangeSetSource } from "@prisma/client";
import { getAccountSite } from "@/lib/data-access/sites";
import type { AvoidWarning } from "@canopy/site-contract";
import {
  discardChange,
  getEditorChanges,
  getPreviewState,
  getSiteMarker,
  keepSiteHold,
  otherEditor,
  publishChange,
  refreshChange,
  saveDraft,
  addLine,
  removeLine,
  cropMedia,
  ToolError,
  type FieldChange,
  type LineList,
  type ToolContext,
} from "@/lib/site-tools";
import { QuickEditError, runQuickEdit, type QuickEditScope } from "@/lib/quick-edit";
import { dismissHelpRequest, sendHelpRequest, type HelpRequestView } from "@/lib/site-tools/help-requests";

/**
 * The Editor's actions. Each resolves the account from the session and goes
 * through the site tool layer, which enforces ownership and the guardrails.
 * Refusals come back as { error } so their text survives a production build.
 */

type Refusal = {
  error: string;
  issues?: Array<{ address?: string; message: string }>;
  /** Set when the refusal is that someone else is editing the site (PRD D64): who. */
  heldBy?: string;
  /** Set when the refusal is that the draft is someone else's to publish or discard first (PRD D64): whose. */
  draftBy?: string;
  /** Set when the refusal is a photo under its place's recommended size: it is used only on the owner's yes. */
  lowResolution?: boolean;
};
type Result<T> = ({ success: true } & T) | Refusal;

async function context(source: ChangeSetSource = "QUICK_EDIT"): Promise<ToolContext & { userId: string; email: string; actAsId: string | null }> {
  const session = await requireAuth();
  const accountId = await getCurrentAccountId();
  const { sitesEnabled } = await getAccountEntitlements(accountId);
  if (!sitesEnabled) throw new ToolError("This account doesn't have Canopy Sites.");
  return { accountId, userId: session.user.id, email: session.user.email, source, actAsId: session.actingAs?.id ?? null };
}

function failure(err: unknown): Refusal {
  if (err instanceof ToolError) {
    return {
      error: err.message,
      issues: err.issues?.map((i) => ({ address: i.address, message: i.message })),
      ...(err.heldBy ? { heldBy: err.heldBy } : {}),
      ...(err.draftBy ? { draftBy: err.draftBy } : {}),
      ...(err.lowResolution ? { lowResolution: true } : {}),
    };
  }
  if (err instanceof QuickEditError) return { error: err.message };
  console.error(JSON.stringify({ event: "site_editor_error", message: (err as Error).message }));
  return { error: "Something went wrong. Try again in a moment." };
}

export async function sendQuickEdit(input: {
  conversationId: string | null;
  message: string;
  /** Set when quick edit opens from a field on the Editor's canvas. */
  scope?: QuickEditScope | null;
  /** Set when quick edit opens from New form in the Forms tab. */
  newForm?: boolean;
  /** Photos the owner attached, by the ids the upload route gave (`/site-photos`). */
  photoIds?: string[];
}): Promise<Result<{ conversationId: string; reply: string; changeSetId: string | null; helpRequest: HelpRequestView | null }>> {
  try {
    const ctx = await context();
    const scope = input.scope
      ? { address: String(input.scope.address ?? ""), label: String(input.scope.label ?? ""), value: String(input.scope.value ?? "") }
      : null;
    const conversationId = input.conversationId ? String(input.conversationId) : null;
    const photoIds = Array.isArray(input.photoIds) ? input.photoIds.slice(0, 20).map(String) : [];
    const result = await runQuickEdit(ctx, { conversationId, message: String(input.message ?? ""), scope, newForm: input.newForm === true, photoIds });
    if (result.changeSetId) revalidatePath("/quick-edit");
    return { success: true, ...result };
  } catch (err) {
    return failure(err);
  }
}

/**
 * An editing page asking who has the site (PRD D64): when it opens, and about
 * every 25 seconds while its person is active on it. Asking keeps the
 * person's hold going when they have one, and takes one only with `take`,
 * which the Editor sends when its person opens a field.
 */
export async function keepHold(input?: {
  take?: boolean;
}): Promise<Result<{ by: string | null; mine: boolean; marker: string; hasDraft: boolean; draftBy: string | null; draftSummary: string | null }>> {
  try {
    const ctx = await context();
    return { success: true, ...(await keepSiteHold(ctx, input?.take === true)) };
  } catch (err) {
    return failure(err);
  }
}

/** The owner's Send to Michael on a request Quick Edit drafted (PRD D34). */
export async function sendHelpRequestToCanopy(requestId: string): Promise<Result<{ request: HelpRequestView }>> {
  try {
    const ctx = await context();
    const request = await sendHelpRequest(ctx, String(requestId));
    revalidatePath("/quick-edit");
    return { success: true, request };
  } catch (err) {
    return failure(err);
  }
}

/** The owner's Not now: the draft never reaches Canopy. */
export async function dismissHelpRequestDraft(requestId: string): Promise<Result<{ request: HelpRequestView }>> {
  try {
    const ctx = await context();
    return { success: true, request: await dismissHelpRequest(ctx, String(requestId)) };
  } catch (err) {
    return failure(err);
  }
}

export async function refreshPendingChange(
  changeSetId: string,
): Promise<Result<{ status: string; buildStatus: string | null; buildVersion: number | null; reason: string | null }>> {
  try {
    const ctx = await context();
    const { status, buildStatus, buildVersion, error } = await refreshChange(ctx.accountId, String(changeSetId));
    return { success: true, status, buildStatus, buildVersion: buildVersion ?? null, reason: error };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Publish, from the preview page only (PRD D47): the build the page showed,
 * which the tool layer refuses unless it is the draft's current build.
 *
 * No revalidatePath here: it refreshes the caller's route, and the preview
 * page keeps its address in step with the site's own navigation outside the
 * router, so a refresh on any page but the one it opened on remounts the
 * view and drops what Publish just said. The owner's other tabs hear of a
 * publish through announceDraft.
 */
export async function publishPreview(input: { changeSetId: string; buildId: string }): Promise<Result<{ commit: string | null }>> {
  try {
    const ctx = await context();
    // The commit is authored under the person's name when they have one (PRD D63).
    const person = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
    const author = { name: person?.name?.trim() || ctx.email.split("@")[0], email: ctx.email };
    const result = await publishChange(ctx, String(input.changeSetId), String(input.buildId), author);
    return { success: true, ...result };
  } catch (err) {
    return failure(err);
  }
}

/** The draft as the preview page shows it, for a site named by id (PRD D44). */
export async function getSitePreviewState(siteId: string): Promise<Result<Awaited<ReturnType<typeof getPreviewState>>>> {
  try {
    const ctx = await context();
    return { success: true, ...(await getPreviewState(ctx.accountId, String(siteId))) };
  } catch (err) {
    return failure(err);
  }
}

export async function discardPendingChange(changeSetId: string): Promise<Result<object>> {
  try {
    const ctx = await context();
    await discardChange(ctx, String(changeSetId));
    revalidatePath("/quick-edit");
    return { success: true };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Saves edits made on the Editor's canvas to the site's draft (PRD D38). A
 * value of null removes an optional field. Whitespace is collapsed: a field
 * is one line of plain text.
 */
export async function saveCanvasEdits(input: {
  siteId: string;
  edits: Array<{ address: string; value: string | null }>;
  /** The owner's yes to a photo under its place's recommended size. */
  allowLowResolution?: boolean;
}): Promise<
  Result<{
    changeSetId: string | null;
    version: number;
    buildError: string | null;
    changes: FieldChange[];
    warnings: AvoidWarning[];
    /** Where the site stands after this save (PRD D64): the page adopts it as its own doing. */
    marker: string;
  }>
> {
  try {
    const ctx = await context("EDITOR");
    const edits = Array.isArray(input.edits) ? input.edits.slice(0, 20) : [];
    const ops = edits.map((e) =>
      e.value === null
        ? { op: "remove", address: String(e.address) }
        : { op: "replace", address: String(e.address), value: String(e.value).replace(/\s+/g, " ").trim() },
    );
    const result = await saveDraft(ctx, String(input.siteId), { ops, allowLowResolution: input.allowLowResolution === true });
    return {
      success: true,
      changeSetId: result.changeSetId,
      version: result.version,
      buildError: result.buildError,
      changes: result.changes,
      warnings: result.warnings,
      marker: await getSiteMarker(ctx.accountId),
    };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Adds a line to a list on the canvas (`src/lib/site-tools/lines.ts`), before the line `before` or at the end. The
 * answer carries the lists as the draft now has them, so the canvas offers + and − on what is there.
 */
export async function addCanvasLine(input: { siteId: string; list: string; text: string; before?: string }): Promise<
  Result<{ changeSetId: string | null; buildError: string | null; lines: LineList[]; marker: string }>
> {
  try {
    const ctx = await context("EDITOR");
    const before = input.before === undefined || input.before === null ? undefined : String(input.before);
    const result = await addLine(ctx, String(input.siteId), { list: String(input.list), text: String(input.text), before });
    return { success: true, changeSetId: result.changeSetId, buildError: result.buildError, lines: result.lines, marker: await getSiteMarker(ctx.accountId) };
  } catch (err) {
    return failure(err);
  }
}

/** Removes a line from a list on the canvas, by its entry's address; a list keeps at least one. */
export async function removeCanvasLine(input: { siteId: string; entry: string }): Promise<
  Result<{ changeSetId: string | null; buildError: string | null; lines: LineList[]; marker: string }>
> {
  try {
    const ctx = await context("EDITOR");
    const result = await removeLine(ctx, String(input.siteId), { entry: String(input.entry) });
    return { success: true, changeSetId: result.changeSetId, buildError: result.buildError, lines: result.lines, marker: await getSiteMarker(ctx.accountId) };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Frames a photo the owner picked (ROADMAP E64): the photo tool's numbers cut a new staged photo from it, which the
 * canvas then saves like any picked photo. `id` is the photo as it was picked, so the tool always works from all of it.
 */
export async function framePhoto(input: { id: string; crop: unknown }): Promise<Result<{ photo: { id: string; width: number; height: number } }>> {
  try {
    const ctx = await context("EDITOR");
    const photo = await cropMedia(ctx, { id: String(input?.id), crop: input?.crop });
    return { success: true, photo: { id: photo.id, width: photo.width, height: photo.height } };
  } catch (err) {
    return failure(err);
  }
}

/**
 * The site's draft for the Sites chrome: whether there is one, and its build, with the site's id
 * for Preview, and who else is making edits (PRD D64), whose draft it then is to discard.
 */
export async function getDraftState(): Promise<
  Result<{
    siteId: string | null;
    heldBy: string | null;
    /** `by` is who last changed the draft, when that isn't the viewer. */
    pending: { id: string; summary: string; status: string; buildStatus: string | null; error: string | null; by: string | null } | null;
  }>
> {
  try {
    const ctx = await context();
    const siteId = (await getAccountSite(ctx.accountId))?.id ?? null;
    const heldBy = siteId ? await otherEditor(siteId, ctx.userId) : null;
    const { pending } = await getEditorChanges(ctx.accountId, ctx.userId);
    if (pending && pending.status === "DRAFT" && (pending.buildStatus === "QUEUED" || pending.buildStatus === "RUNNING")) {
      const refreshed = await refreshChange(ctx.accountId, pending.id);
      return {
        success: true,
        siteId,
        heldBy,
        pending: { id: pending.id, summary: pending.summary, status: refreshed.status, buildStatus: refreshed.buildStatus, error: refreshed.error, by: pending.by },
      };
    }
    return {
      success: true,
      siteId,
      heldBy,
      pending: pending
        ? { id: pending.id, summary: pending.summary, status: pending.status, buildStatus: pending.buildStatus, error: pending.error, by: pending.by }
        : null,
    };
  } catch (err) {
    return failure(err);
  }
}
