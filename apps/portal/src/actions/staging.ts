"use server";

/** What someone on the site's account says about its staged site (ROADMAP E43). */

import { revalidatePath } from "next/cache";
import type { StagingRequestKind } from "@prisma/client";
import { requireAuth } from "@/lib/auth-utils";
import { requireId } from "@/lib/ids";
import { ownPath } from "@/lib/own-path";
import { ToolError } from "@/lib/site-tools";
import { sendStagingRequest } from "@/lib/site-tools/help-requests";
import { stagedSiteFor } from "@/lib/staging";

/** Approves the version at `commit`, or asks for a change to it. `url` is the staged page to go back to. */
export async function answerStaging(
  siteId: string,
  kind: StagingRequestKind,
  input: { commit: string; page: string; message?: string },
): Promise<{ url: string } | { error: string }> {
  const session = await requireAuth();
  const staged = await stagedSiteFor(session, requireId(siteId, "site id"));
  if (!staged) return { error: "This preview isn't available any more." };
  if (kind !== "APPROVAL" && kind !== "CHANGE") return { error: "That couldn't be read." };
  if (kind === "APPROVAL" && staged.approver) return { error: `Only ${staged.approver} can approve.` };
  const page = ownPath(input.page);
  const seen = staged.commit !== null && staged.commit === input.commit;
  // An approval is of what they saw. Words about an older version still say what they want.
  if (kind === "APPROVAL" && !seen) return { error: "This preview has changed since you opened it." };
  try {
    await sendStagingRequest(
      { userId: session.user.id, actAsId: staged.actAsId },
      staged.siteId,
      { kind, message: input.message, page, commit: seen ? staged.commit : null },
    );
  } catch (err) {
    if (!(err instanceof ToolError)) throw err;
    return { error: err.message };
  }
  revalidatePath("/operator", "layout");
  // The bar thanks them for a change, and says who approved of itself.
  return { url: staged.link(page) + (kind === "CHANGE" ? "#canopy-sent" : "") };
}
