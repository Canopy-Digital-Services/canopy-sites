/**
 * Tells the portal about a failure only the builder sees, a nightly rebuild,
 * so it mails an alert (Epic 49). The builder holds no mail settings: it
 * posts to the portal's `/api/builder/alerts` with the token the two share.
 * `PORTAL_URL` unset, as on a local stack, means it only prints, as before.
 * One try: a portal that can't be reached prints its own line here.
 */
export async function reportToPortal(event: string, fields: Record<string, string | undefined>): Promise<void> {
  const base = process.env.PORTAL_URL;
  if (!base) return;
  try {
    const res = await fetch(new URL("/api/builder/alerts", base), {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.BUILDER_TOKEN ?? ""}`, "Content-Type": "application/json" },
      body: JSON.stringify({ event, ...fields }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(JSON.stringify({ event: "alert_not_sent", alert: event, status: res.status }));
  } catch (err) {
    console.error(JSON.stringify({ event: "alert_not_sent", alert: event, message: (err as Error).message }));
  }
}
