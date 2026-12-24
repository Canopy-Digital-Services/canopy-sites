/** Runs once when the server starts, before it takes requests. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { wakeSubmissionEmails } = await import("@/lib/email-queue");
  // What the last process left unsent, then whatever has come due.
  wakeSubmissionEmails();
  setInterval(wakeSubmissionEmails, 60_000).unref();

  const { deleteOldSpam } = await import("@/lib/site-forms/spam");
  const sweepSpam = () => deleteOldSpam().catch((error) => console.error("Old spam not deleted:", error));
  sweepSpam();
  setInterval(sweepSpam, 60 * 60_000).unref();
}
