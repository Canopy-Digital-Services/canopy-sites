import { handleSiteForm } from "@/lib/site-forms/submit";

/** Where the forms on Canopy Sites send (`src/lib/site-forms/submit.ts`). Live pages hold this address, so v1 keeps working as it is. */
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  return handleSiteForm(request, (await params).key);
}
