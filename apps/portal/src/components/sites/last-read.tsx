"use client";

import { useState } from "react";

/**
 * A page drawn from the site's content, which a refresh can fail to read for a
 * moment. It keeps showing what it last read, so a chat or an edit under way
 * on it isn't taken away; a page that has read nothing yet shows its own word
 * for that.
 */
export function LastRead({ read, children }: { /** Whether the site could be read for `children`. */ read: boolean; children: React.ReactNode }) {
  const [last, setLast] = useState(read ? children : null);
  if (read && last !== children) setLast(children);
  return read ? children : (last ?? children);
}
