/** Runs once when the server starts, before it takes requests. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { wakeSubmissionEmails } = await import("@/lib/email-queue");
  // What the last process left unsent, then whatever has come due.
  wakeSubmissionEmails();
  setInterval(wakeSubmissionEmails, 60_000).unref();

  // What is kept only so long: a site form's spam, and Quick Edit's conversations.
  const { deleteOldSpam } = await import("@/lib/site-forms/spam");
  const { deleteOldChats } = await import("@/lib/quick-edit/conversation");
  const sweep = () => {
    deleteOldSpam().catch((error) => console.error("Old spam not deleted:", error));
    deleteOldChats().catch((error) => console.error("Old chats not deleted:", error));
  };
  sweep();
  setInterval(sweep, 60 * 60_000).unref();
}
