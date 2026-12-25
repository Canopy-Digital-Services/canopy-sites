import { handleSiteForm, siteFormState } from "@/lib/site-forms/submit";

/** Whether the form still takes responses, asked by the page of one that can fill. */
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  return siteFormState(request, (await params).key);
}

/** Where the forms on Canopy Sites send (`src/lib/site-forms/submit.ts`). Live pages hold this address, so v1 keeps working as it is. */
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  return handleSiteForm(request, (await params).key);
}
