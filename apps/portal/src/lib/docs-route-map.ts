/**
 * Maps an admin app route to the most relevant doc slug. Drives the floating
 * HelpBubble — click behaviour depends on where you are in the app.
 *
 * A Sites account has one page about forms, whatever forms page it is on.
 *
 * Return an empty string to hide the bubble on the current route.
 *
 * The `/docs` fallback is load-bearing: `help-bubble.tsx` treats it as "no
 * specific page for this route" and hides its contextual item so it doesn't
 * duplicate the separate "Browse documentation" entry. Keep both in step.
 */
export function getHelpHref(pathname: string, search = "", sitesEnabled = false): string {
  if (!pathname) return "/docs";
  if (pathname.startsWith("/docs")) return "";

  if (pathname === "/login" ||
      pathname === "/signup" ||
      pathname === "/forgot-password" ||
      pathname === "/reset-password") {
    return "";
  }

  const searchParams = new URLSearchParams(search);

  if (sitesEnabled && (pathname === "/forms" || pathname.startsWith("/forms/"))) return "/docs/site-forms";

  if (pathname.startsWith("/forms/")) {
    if (pathname.endsWith("/submissions") || pathname.includes("/submissions/")) {
      return "/docs/submissions";
    }
    const mode = searchParams.get("mode");
    if (mode === "publish") return "/docs/publishing";
    if (mode === "submissions") return "/docs/submissions";
    return "/docs/forms";
  }

  if (pathname === "/forms") return "/docs/forms";
  if (pathname.startsWith("/account")) return "/docs/account";

  return "/docs";
}
