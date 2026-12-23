import { NextResponse, type NextRequest } from "next/server";
import { ownPath } from "@/lib/own-path";
import { getSession } from "@/lib/session";

/**
 * A link into the portal from outside it: `to`, a path here, by way of the
 * sign-in page for someone signed out, which then goes on to it. A layout
 * can't do this, since it doesn't know the page it was asked for.
 */
export async function GET(request: NextRequest) {
  const to = ownPath(request.nextUrl.searchParams.get("to")) ?? "/";
  const location = (await getSession()) ? to : `/login?back=${encodeURIComponent(to)}`;
  return new NextResponse(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });
}
