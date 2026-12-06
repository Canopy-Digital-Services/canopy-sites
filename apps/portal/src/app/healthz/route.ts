// The deploy check. Docker asks it from inside the container (the HEALTHCHECK
// in the Dockerfile), and Coolify swaps containers only once it passes. So it
// asks nothing but this server: no database, no builder, no session, no rate
// limit. A check that asked the builder would take Forms off the air whenever
// the builder stopped. A monitor that wants a deeper answer gets a path of its
// own.
//
// `commit` is the commit Coolify built (it sets SOURCE_COMMIT on the
// container). A deploy that fails leaves the release before it serving, so
// this is how a failed deploy and a finished one are told apart from outside
// (scripts/deploy-landed.sh). Unset, as on a local stack, it is null.

// Never prerendered: the answer has to come from the running server.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { ok: true, commit: process.env.SOURCE_COMMIT || null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
