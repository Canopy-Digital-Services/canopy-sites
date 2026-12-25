"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, getCurrentAccountId } from "@/lib/auth-utils";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import type { ChangeSetSource } from "@prisma/client";
import { getAccountSite } from "@/lib/data-access/sites";
import type { AddressOp, AvoidWarning, SiteForm } from "@canopy/site-contract";
import {
  discardChange,
  getDraftView,
  getEditorChanges,
  getPreviewState,
  getSiteMarker,
  holdSite,
  keepSiteHold,
  otherEditor,
  publishChange,
  refreshChange,
  saveDraft,
  adjustPhoto as adjustPhotoAt,
  cropMedia,
  ToolError,
  type FieldChange,
  type ToolContext,
} from "@/lib/site-tools";
import { QuickEditError, runQuickEdit, type QuickEditScope } from "@/lib/quick-edit";
import { writeAltText } from "@/lib/quick-edit/alt-text";
import { requireId, requireIds } from "@/lib/ids";
import { photosForModel, uploadRef } from "@/lib/site-tools/media";
import { formEmails, type FormEmails, type NotifySettings } from "@/lib/site-forms/emails";
import { putBackForm, removeForm, type RemovedForm } from "@/lib/site-forms/removing";
import { formsIn } from "@/lib/site-tools/forms";
import { photoListAt, type ListPhoto } from "@/lib/site-tools/photo-lists";
import { canvasLists, entryId, entryIds, newEntry } from "@/lib/site-tools/lists";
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
  /** Set in the Forms tab's chat. */
  newForm?: boolean;
  /** The form whose card it was opened from there, with the first message sent after it. */
  form?: string | null;
  /** Photos the owner attached, by the ids the upload route gave (`/site-photos`). */
  photoIds?: string[];
}): Promise<Result<{ conversationId: string; reply: string; changeSetId: string | null; formId: string | null; helpRequest: HelpRequestView | null }>> {
  try {
    const ctx = await context();
    const scope = input.scope
      ? { address: String(input.scope.address ?? ""), label: String(input.scope.label ?? ""), value: String(input.scope.value ?? "") }
      : null;
    const conversationId = input.conversationId ? String(input.conversationId) : null;
    const photoIds = Array.isArray(input.photoIds) ? input.photoIds.slice(0, 20).map(String) : [];
    const form = input.form ? String(input.form) : null;
    const result = await runQuickEdit(ctx, { conversationId, message: String(input.message ?? ""), scope, newForm: input.newForm === true, form, photoIds });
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
    const result = await publishChange(ctx, String(input.changeSetId), String(input.buildId));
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

/** A list of photos after a write to it, and where the site stands, which the page adopts as its own doing. */
type SavedPhotos = { photos: ListPhoto[]; marker: string; buildError: string | null };
/** A photo that didn't go in while the rest of its batch did, by its staged id. */
type LeftOut = { photoId: string; error: string; /** The same photo sent again may go in. */ retry: boolean };

const NO_ALT = "That photo wasn't added.";
const HERE_ALREADY = "That photo is already here.";

/** Saves ops to a list of photos (the Images tab, Epic 50). `saveDraft` holds every check. */
async function savePhotos(ctx: ToolContext, siteId: string, list: string, ops: AddressOp[], allowLowResolution = false): Promise<SavedPhotos> {
  return savedPhotos(ctx, list, await saveDraft(ctx, siteId, { ops, allowLowResolution }));
}

async function savedPhotos(ctx: ToolContext, list: string, result: Awaited<ReturnType<typeof saveDraft>>): Promise<SavedPhotos> {
  return {
    photos: photoListAt(result.content, { counts: {} }, list)?.photos ?? [],
    marker: await getSiteMarker(ctx.accountId),
    buildError: result.buildError,
  };
}

/**
 * Puts photos the owner uploaded at the front of a list, in the order they
 * were picked, in one save. Each gets alt text written for it first, all at
 * once; one that gets none is left out and named in `leftOut`.
 */
export async function addPhotos(input: {
  siteId: string;
  /** The list's address, as `gallery`. */
  list: string;
  photoIds: string[];
  allowLowResolution?: boolean;
}): Promise<Result<SavedPhotos & { added: Array<{ photoId: string; id: string }>; leftOut: LeftOut[] }>> {
  try {
    const ctx = await context("EDITOR");
    const siteId = requireId(input?.siteId, "siteId");
    const address = requireId(input.list, "list");
    const photoIds = [...new Set(requireIds(input.photoIds, "photoIds"))].slice(0, 60);
    // Refused before anything is spent on describing the photos.
    await holdSite(ctx);
    const view = await getDraftView(ctx.accountId, siteId);
    const list = photoListAt(view.content, view.guide, address);
    if (!list) throw new ToolError("The site has no photos there.");

    const taken = new Set(list.photos.map((p) => p.id));
    const staged = await photosForModel(siteId, photoIds);
    const leftOut: LeftOut[] = photoIds
      .filter((id) => !staged.some((p) => p.id === id))
      .map((photoId) => ({ photoId, error: "That photo isn't here any more. Add it again.", retry: false }));
    const entries = await Promise.all(
      staged.map(async (photo) => {
        const hash = photo.sha256.slice(0, 8);
        // A photo's file is named by its hash (`photoPath`), so one already in the list shows there.
        if (list.photos.some((p) => p.src.includes(`-${hash}.`))) {
          leftOut.push({ photoId: photo.id, error: HERE_ALREADY, retry: false });
          return null;
        }
        // An entry keeps its id when its photo is replaced, so the id may be in use by another photo.
        let id = `photo-${hash}`;
        for (let n = 2; taken.has(id); n++) id = `photo-${hash}-${n}`;
        taken.add(id);
        const alt = await writeAltText(ctx.accountId, `${address}/${id}/alt`, photo.view);
        if (!alt) {
          leftOut.push({ photoId: photo.id, error: NO_ALT, retry: true });
          return null;
        }
        return { photoId: photo.id, value: { id, src: uploadRef(photo.id), alt } };
      }),
    );
    const ready = entries.filter((e) => e !== null);
    if (ready.length === 0) return { success: true, photos: list.photos, marker: await getSiteMarker(ctx.accountId), buildError: null, added: [], leftOut };

    const before = list.photos[0]?.id;
    const ops = ready.map((e): AddressOp => ({ op: "add", address, value: e.value, ...(before ? { before } : {}) }));
    const saved = await savePhotos(ctx, siteId, address, ops, input.allowLowResolution === true);
    return { success: true, ...saved, added: ready.map((e) => ({ photoId: e.photoId, id: e.value.id })), leftOut };
  } catch (err) {
    return failure(err);
  }
}

/** Puts another photo in an entry's place, with alt text written for it. */
export async function replacePhoto(input: {
  siteId: string;
  list: string;
  id: string;
  photoId: string;
  allowLowResolution?: boolean;
}): Promise<Result<SavedPhotos>> {
  try {
    const ctx = await context("EDITOR");
    const siteId = requireId(input?.siteId, "siteId");
    const list = requireId(input.list, "list");
    const entry = `${list}/${requireId(input.id)}`;
    await holdSite(ctx);
    // Named by id only once the site is known to be the account's.
    await getDraftView(ctx.accountId, siteId);
    const [photo] = await photosForModel(siteId, [requireId(input.photoId, "photoId")]);
    if (!photo) throw new ToolError("That photo isn't here any more. Choose it again.");
    const alt = await writeAltText(ctx.accountId, `${entry}/alt`, photo.view);
    if (!alt) throw new ToolError("That photo wasn't replaced. Try again.");
    const ops: AddressOp[] = [
      { op: "replace", address: `${entry}/src`, value: uploadRef(photo.id) },
      { op: "replace", address: `${entry}/alt`, value: alt },
    ];
    return { success: true, ...(await savePhotos(ctx, siteId, list, ops, input.allowLowResolution === true)) };
  } catch (err) {
    return failure(err);
  }
}

/** Frames a photo of a list where it stands (the photo tool), published or not. Its alt text stays. */
export async function adjustPhoto(input: { siteId: string; list: string; id: string; crop: unknown; allowLowResolution?: boolean }): Promise<Result<SavedPhotos>> {
  try {
    const ctx = await context("EDITOR");
    const list = requireId(input?.list, "list");
    const saved = await adjustPhotoAt(ctx, requireId(input.siteId, "siteId"), {
      address: `${list}/${requireId(input.id)}/src`,
      crop: input.crop,
      allowLowResolution: input.allowLowResolution === true,
    });
    return { success: true, ...(await savedPhotos(ctx, list, saved)) };
  } catch (err) {
    return failure(err);
  }
}

/** One op on a photo of a list, named by its address. */
async function changePhoto(input: { siteId: string; list: string; id: string }, op: (address: string) => AddressOp): Promise<Result<SavedPhotos>> {
  try {
    const ctx = await context("EDITOR");
    const list = requireId(input?.list, "list");
    return { success: true, ...(await savePhotos(ctx, requireId(input.siteId, "siteId"), list, [op(`${list}/${requireId(input.id)}`)])) };
  } catch (err) {
    return failure(err);
  }
}

/** Moves an entry to stand before another, or to the end of its list. */
const moveOp = (input: { before: string | null }) => (address: string): AddressOp =>
  ({ op: "move", address, ...(input.before === null ? {} : { before: requireId(input.before, "before") }) });

/** The owner's own alt text for a photo, on one line. */
export async function describePhoto(input: { siteId: string; list: string; id: string; alt: string }): Promise<Result<SavedPhotos>> {
  return changePhoto(input, (photo) => ({ op: "replace", address: `${photo}/alt`, value: String(input.alt ?? "").replace(/\s+/g, " ").trim() }));
}

/** Moves a photo to stand before another, or to the end of its list. */
export async function movePhoto(input: { siteId: string; list: string; id: string; before: string | null }): Promise<Result<SavedPhotos>> {
  return changePhoto(input, moveOp(input));
}

export async function removePhoto(input: { siteId: string; list: string; id: string }): Promise<Result<SavedPhotos>> {
  return changePhoto(input, (address) => ({ op: "remove", address }));
}

/** What a change to a list on the canvas answers with (PRD D71): the draft to wait for, and where the site stands. */
type SavedList = { changeSetId: string | null; buildError: string | null; marker: string };

async function saveList(ctx: ToolContext, siteId: string, op: AddressOp, allowLowResolution = false): Promise<SavedList> {
  const { changeSetId, buildError } = await saveDraft(ctx, siteId, { ops: [op], allowLowResolution });
  return { changeSetId, buildError, marker: await getSiteMarker(ctx.accountId) };
}

/**
 * Adds an item the owner filled in on the canvas to the end of its list.
 * `values` are by address inside the item (`title`, `image/src`), a photo by
 * its staged id. The list decides which it takes (`canvasLists`), the item's
 * id comes from its first text, and its photo gets alt text written for it.
 */
export async function addListItem(input: {
  siteId: string;
  list: string;
  values: Record<string, string>;
  allowLowResolution?: boolean;
}): Promise<Result<SavedList & { id: string }>> {
  try {
    const ctx = await context("EDITOR");
    const siteId = requireId(input?.siteId, "siteId");
    const address = requireId(input.list, "list");
    await holdSite(ctx);
    const { content, guide, site } = await getDraftView(ctx.accountId, siteId);
    const list = canvasLists(content, guide, site)[address];
    if (!list || list.ask) throw new ToolError("That can't be added here. Ask for it in Quick Edit.");

    const values: Array<[string, string]> = [];
    for (const { key, kind } of list.fields) {
      const value = String(input.values?.[key] ?? "").replace(/\s+/g, " ").trim();
      if (!value) continue;
      if (kind === "text") {
        values.push([key, value]);
        continue;
      }
      const [photo] = await photosForModel(siteId, [value]);
      if (!photo) throw new ToolError("That photo isn't here any more. Choose it again.");
      values.push([key, uploadRef(photo.id)]);
      const altKey = key.replace(/(^|\/)src$/, "$1alt");
      if (altKey === key) continue;
      const alt = await writeAltText(ctx.accountId, `${address}/new/${altKey}`, photo.view);
      if (!alt) throw new ToolError("That photo wasn't added. Try again.");
      values.push([altKey, alt]);
    }
    const named = values.find(([key]) => list.fields.some((f) => f.key === key && f.kind === "text"))?.[1] ?? "";
    const id = entryId(named, entryIds(content, address) ?? []);
    const op: AddressOp = { op: "add", address, value: newEntry(id, values) };
    return { success: true, id, ...(await saveList(ctx, siteId, op, input.allowLowResolution === true)) };
  } catch (err) {
    return failure(err);
  }
}

/** One op on an item of a list, named by its address. */
async function changeListItem(input: { siteId: string; list: string; id: string }, op: (address: string) => AddressOp): Promise<Result<SavedList>> {
  try {
    const ctx = await context("EDITOR");
    return { success: true, ...(await saveList(ctx, requireId(input?.siteId, "siteId"), op(`${requireId(input.list, "list")}/${requireId(input.id)}`))) };
  } catch (err) {
    return failure(err);
  }
}

/** Moves an item to stand before another, or to the end of its list. */
export async function moveListItem(input: { siteId: string; list: string; id: string; before: string | null }): Promise<Result<SavedList>> {
  return changeListItem(input, moveOp(input));
}

export async function removeListItem(input: { siteId: string; list: string; id: string }): Promise<Result<SavedList>> {
  return changeListItem(input, (address) => ({ op: "remove", address }));
}

/**
 * Saves edits made to a form on its edit page (PRD D68). `saveDraft` holds
 * every check. `form` is the form as the draft now has it, null once it is
 * gone, and `readAt` is when, by the server's clock.
 */
export async function saveForm(input: {
  siteId: string;
  formId: string;
  ops: AddressOp[];
}): Promise<Result<{ form: SiteForm | null; readAt: number; marker: string; buildError: string | null }>> {
  try {
    const ctx = await context("EDITOR");
    const formId = requireId(input?.formId, "formId");
    const ops = Array.isArray(input.ops) ? input.ops : [];
    if (!ops.every((op) => String(op?.address).startsWith(`forms/${formId}/`))) throw new ToolError("That isn't part of this form.");
    const result = await saveDraft(ctx, requireId(input.siteId, "siteId"), { ops });
    return {
      success: true,
      form: formsIn(result.content).find((f) => f.id === formId) ?? null,
      readAt: Date.now(),
      marker: await getSiteMarker(ctx.accountId),
      buildError: result.buildError,
    };
  } catch (err) {
    return failure(err);
  }
}

/** Takes a form the owner made out of the draft, and returns what Undo puts back. */
export async function deleteSiteForm(input: { siteId: string; formId: string }): Promise<Result<{ removed: RemovedForm }>> {
  try {
    const removed = await removeForm(await context("EDITOR"), requireId(input?.siteId, "siteId"), requireId(input?.formId, "formId"));
    return { success: true, removed };
  } catch (err) {
    return failure(err);
  }
}

/** Puts a form back in the draft: `removed` as `deleteSiteForm` returned it, or without it as the site last had the form. */
export async function putBackSiteForm(input: { siteId: string; formId: string; removed?: RemovedForm }): Promise<Result<object>> {
  try {
    await putBackForm(await context("EDITOR"), requireId(input?.siteId, "siteId"), requireId(input?.formId, "formId"), input.removed);
    return { success: true };
  } catch (err) {
    return failure(err);
  }
}

/** Who a site's form emails, from its edit page. It isn't the site's content: it changes at once, with nothing to publish. */
export async function saveFormEmails(input: { formId: string } & NotifySettings): Promise<Result<{ emails: FormEmails }>> {
  try {
    const ctx = await context("EDITOR");
    const emails = await formEmails(ctx.accountId, requireId(input?.formId, "formId"), Array.isArray(input.notifyEmails) ? input.notifyEmails : [], {
      emailNotificationsEnabled: input.emailNotificationsEnabled === true,
      emailIncludeResponses: input.emailIncludeResponses === true,
    });
    return { success: true, emails };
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
