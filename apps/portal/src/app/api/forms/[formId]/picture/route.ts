import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { sessionAccountId } from "@/lib/data-access/memberships";
import { formPicture } from "@/lib/site-forms/picture";

/** A site's form as it looks on the site, framed by its card in the Forms tab. The sandbox keeps site HTML out of the portal's origin. */
export async function GET(_request: Request, { params }: { params: Promise<{ formId: string }> }) {
  const session = await getSession();
  const accountId = session ? sessionAccountId(session) : null;
  if (!accountId) return new NextResponse(null, { status: 401 });

  const nonce = randomBytes(16).toString("base64");
  const html = await formPicture(accountId, (await params).formId, nonce);
  if (!html) return new NextResponse(null, { status: 404 });
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `sandbox allow-scripts; script-src 'nonce-${nonce}'; frame-src 'none'; frame-ancestors 'self'`,
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "no-store",
    },
  });
}
