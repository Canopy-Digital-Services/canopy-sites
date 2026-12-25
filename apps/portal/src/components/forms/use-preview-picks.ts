"use client";
// UI: see docs/UX_PATTERNS.md ("Clicking the preview").

import { createContext, useContext, useEffect, useEffectEvent } from "react";
import type { createPicks, PreviewPick } from "@/lib/preview-picks";

/** The editor's picks, from EditorSplit; null where a preview has no editor beside it. */
export const PreviewPicksContext = createContext<ReturnType<typeof createPicks> | null>(null);

/** `take` hears of each pick, and of one that was waiting; it returns whether it took it. */
export function usePreviewPicks(take: (pick: PreviewPick) => boolean) {
  const on = useContext(PreviewPicksContext)?.on;
  const latest = useEffectEvent(take);
  useEffect(() => on?.((pick) => latest(pick)), [on]);
}
