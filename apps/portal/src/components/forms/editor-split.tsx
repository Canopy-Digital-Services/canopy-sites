"use client";

// UI: see docs/UX_PATTERNS.md ("Form editor").

import { useMemo, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { RightPanel } from "@/components/patterns/right-panel";
import { PreviewPicksContext } from "@/components/forms/use-preview-picks";
import { createPicks, type PreviewPick } from "@/lib/preview-picks";
import { ScrollHoldContext, useScrollHold } from "@/hooks/use-scroll-hold";

/**
 * A form's editor beside its preview: a 520px editor column and a 768px
 * preview column (a Wide hosted form at its real width). Both shrink where
 * the pair doesn't fit (lg up to 1288px): a centered row wider than the
 * window would spill off its left edge, where it can't be scrolled to. Below
 * lg the preview is behind a handle on the right edge.
 */
export function EditorSplit({
  resetKey = "",
  preview,
  drawer,
  children,
}: {
  /** A change of this (a new step) starts the editor column at its top. */
  resetKey?: string;
  /** The preview column's content. */
  preview: React.ReactNode;
  /** The preview as the handle opens it. */
  drawer: React.ReactNode;
  children: React.ReactNode;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  // Collapsing settings near the bottom of the editor column doesn't slide it
  // under the pointer, and a field row closed from its foot steers it.
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const scrollHold = useScrollHold(scrollRef, contentRef, spacerRef, resetKey);

  // A click in the preview opens what it shows in the editor column. One in
  // the drawer closes it first: what it opens is behind it.
  const [cards] = useState(createPicks);
  const picked = useRef<PreviewPick | null>(null);
  const picks = useMemo(
    () => ({
      on: cards.on,
      pick: (pick: PreviewPick) => {
        if (!previewOpen) return cards.pick(pick);
        picked.current = pick;
        setPreviewOpen(false);
      },
    }),
    [cards, previewOpen],
  );

  return (
    <PreviewPicksContext.Provider value={picks}>
      <div className="flex flex-1 min-h-0 justify-center">
        <div ref={scrollRef} className="w-full lg:w-[520px] overflow-y-auto overflow-x-hidden px-4 md:px-8 py-6">
          <ScrollHoldContext.Provider value={scrollHold}>
            <div ref={contentRef} className="max-w-[640px] mx-auto">
              {children}
            </div>
          </ScrollHoldContext.Provider>
          <div ref={spacerRef} aria-hidden />
        </div>

        {/* Preview column, floating shadow on both sides */}
        <div className="w-[768px] hidden lg:flex flex-col overflow-hidden shadow-[-8px_0_16px_-4px_rgba(0,0,0,0.08),8px_0_16px_-4px_rgba(0,0,0,0.08)] dark:shadow-[-8px_0_16px_-4px_rgba(0,0,0,0.3),8px_0_16px_-4px_rgba(0,0,0,0.3)]">
          {preview}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        className="fixed right-0 top-1/2 -translate-y-1/2 z-40 lg:hidden flex flex-col items-center gap-1.5 rounded-l-lg border border-r-0 border-border/50 bg-background/90 backdrop-blur-sm px-1.5 py-3 shadow-md transition-colors hover:bg-muted/80"
        aria-label="Open preview"
      >
        <Eye className="h-4 w-4 text-muted-foreground" />
        <span className="text-[10px] text-muted-foreground font-medium [writing-mode:vertical-lr]">Preview</span>
      </button>
      <RightPanel open={previewOpen} onOpenChange={setPreviewOpen} title="Preview"
        onCloseAutoFocus={(event) => {
          if (!picked.current) return;
          event.preventDefault();
          cards.pick(picked.current);
          picked.current = null;
        }}
      >
        {drawer}
      </RightPanel>
    </PreviewPicksContext.Provider>
  );
}
