import { getSession } from "@/lib/session";
import { getCurrentAccountId } from "@/lib/auth-utils";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import { hostFromHeaders } from "@/lib/product";
import { ToolError, uploadMedia } from "@/lib/site-tools";
import { MAX_UPLOAD_BYTES } from "@/lib/site-media/preflight";
import { PHOTO_NAME_HEADER } from "@/lib/site-media/upload";

/**
 * A photo for the signed-in account's site (ROADMAP E50), from Quick Edit:
 * the body is the file, its name in a header. The tool layer runs it through
 * preflight and keeps it until a change that names it is published
 * (`uploadMedia`); nothing on the site changes here.
 *
 * A route handler and not a server action, whose bodies Next caps at 1 MB.
 * It gets none of an action's origin check, and the session cookie goes with
 * a request from any canopyds.com page, so only this portal's own pages may
 * post here. The account is the session's, never the request's.
 */

type Refusal = { error: string; heldBy?: string; draftBy?: string };

function answer(status: number, body: { photo: { id: string; name: string; width: number; height: number } } | Refusal) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const TOO_BIG = "That photo is over 25 MB. Send a smaller one.";

/** The body, or null once it passes the limit: a request that leaves its length out is counted as it arrives. */
async function read(body: ReadableStream<Uint8Array>, max: number): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

function fileName(header: string | null): string {
  try {
    return decodeURIComponent(header ?? "").slice(0, 200);
  } catch {
    return "";
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return answer(401, { error: "Sign in again to send a photo." });

  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== hostFromHeaders(request.headers)) {
    return answer(403, { error: "Send the photo from Quick Edit." });
  }
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) return answer(413, { error: TOO_BIG });
  if (!request.body) return answer(400, { error: "No photo came with that." });

  const accountId = await getCurrentAccountId();
  if (!(await getAccountEntitlements(accountId)).sitesEnabled) return answer(404, { error: "This account doesn't have Canopy Sites." });

  const bytes = await read(request.body, MAX_UPLOAD_BYTES);
  if (!bytes) return answer(413, { error: TOO_BIG });

  try {
    const photo = await uploadMedia(
      { accountId, userId: session.user.id, source: "QUICK_EDIT", actAsId: session.actingAs?.id ?? null },
      { bytes, name: fileName(request.headers.get(PHOTO_NAME_HEADER)) },
    );
    return answer(200, { photo });
  } catch (err) {
    if (!(err instanceof ToolError)) throw err;
    return answer(422, { error: err.message, ...(err.heldBy ? { heldBy: err.heldBy } : {}), ...(err.draftBy ? { draftBy: err.draftBy } : {}) });
  }
}
