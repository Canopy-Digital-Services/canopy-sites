"use server";

/** The operator's side of a site's staging (ROADMAP E43): the Staging card's buttons. */

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireGlobalAdmin } from "@/lib/auth-utils";
import { requireId } from "@/lib/ids";
import { replaceStagingLink, StagingError, turnOffStaging, turnOnStaging, updateStaging } from "@/lib/staging";

type Result = { success: true; message: string } | { error: string };

/** Runs one step on the site the check returned, for a Global Admin, and logs who did it. */
async function operate(event: string, siteId: string, step: (siteId: string) => Promise<unknown>, message: string): Promise<Result> {
  const session = await requireGlobalAdmin();
  const site = await prisma.site.findUnique({ where: { id: requireId(siteId, "site id") }, select: { id: true } });
  if (!site) return { error: "That site doesn't exist." };
  try {
    await step(site.id);
    console.log(JSON.stringify({ event, actorEmail: session.user.email, siteId: site.id, at: new Date().toISOString() }));
    revalidatePath(`/operator/sites/${site.id}`);
    return { success: true, message };
  } catch (err) {
    if (err instanceof StagingError) return { error: err.message };
    throw err;
  }
}

export async function turnOnSiteStaging(siteId: string, branch: string): Promise<Result> {
  return operate("turnOnSiteStaging", siteId, (id) => turnOnStaging(id, String(branch)), "Staging is on.");
}

export async function updateSiteStaging(siteId: string): Promise<Result> {
  return operate("updateSiteStaging", siteId, updateStaging, "Building the branch.");
}

export async function replaceSiteStagingLink(siteId: string): Promise<Result> {
  return operate("replaceSiteStagingLink", siteId, replaceStagingLink, "New link made.");
}

export async function turnOffSiteStaging(siteId: string): Promise<Result> {
  return operate("turnOffSiteStaging", siteId, turnOffStaging, "Staging is off.");
}
