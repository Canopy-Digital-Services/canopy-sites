"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Preview: opens the preview page in a new tab, the only place to publish
 * (PRD D47). While the draft's preview is still building it is a disabled
 * button with a spinner, since the page would only show the version before
 * the latest edit.
 */
export function PreviewButton({ href, building, size, className }: { href: string; building: boolean; size?: "sm" | "default"; className?: string }) {
  if (building) {
    return (
      <Button size={size} className={className} disabled title="The preview is still building">
        <Loader2 className="h-4 w-4 animate-spin" />
        Preview
      </Button>
    );
  }
  return (
    <Button size={size} className={className} asChild>
      <a href={href} target="_blank" rel="opener">
        Preview
        <ExternalLink className="h-4 w-4" />
      </a>
    </Button>
  );
}
