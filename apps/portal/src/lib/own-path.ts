const HERE = "https://here.invalid";

/** `value` as a path on the host it is read on, or null when it isn't one: anything a browser would take to another origin. */
export function ownPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || !URL.canParse(value, HERE)) return null;
  const url = new URL(value, HERE);
  // "/..//evil.example" resolves to "//evil.example", another origin when it is read again.
  return url.origin === HERE && !url.pathname.startsWith("//") ? url.pathname + url.search : null;
}
