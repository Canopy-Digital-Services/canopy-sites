/**
 * The one move that turns a list's order into another: which entry went, and
 * the entry it now stands before (null at the end). Null when nothing moved.
 */
export function moveBetween(was: readonly string[], now: readonly string[]): { id: string; before: string | null } | null {
  const first = was.findIndex((id, i) => now[i] !== id);
  if (first < 0) return null;
  // At the first place they differ, either the entry there went further on, or a later one came to it.
  const id = was[first + 1] === now[first] ? was[first] : now[first];
  return { id, before: now[now.indexOf(id) + 1] ?? null };
}
