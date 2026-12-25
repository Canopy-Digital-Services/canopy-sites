"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useRef } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AttachedPhotos, PhotoInput, type usePhotos } from "./photo-attach";

/** What Add says: the photos it adds, or what it waits for while it is disabled (docs/UX_PATTERNS.md, "Disabled buttons"). */
export function addLabel({ ready, sending, full }: { ready: number; sending: number; full: boolean }): string {
  if (sending > 0) return sending === 1 ? "Sending photo…" : `Sending ${sending} photos…`;
  if (ready > 0) return ready === 1 ? "Add photo" : `Add ${ready} photos`;
  return full ? "Remove a photo first" : "Choose photos first";
}

/**
 * Where the owner chooses photos for a list: how many it has and holds, the
 * ones picked so far, and Add, which takes them through the photo tool.
 */
export function AddPhotos({
  attached,
  count,
  max,
  over,
  adding,
  onFiles,
  onAdd,
  onClose,
  children,
}: {
  attached: ReturnType<typeof usePhotos>;
  /** How many photos the list has. */
  count: number;
  /** The most it may hold; null when nothing says. */
  max: number | null;
  /** Files are being dragged over the page, which takes them wherever they are dropped. */
  over: boolean;
  /** The ready ones are being framed or saved. */
  adding: boolean;
  onFiles: (files: File[]) => void;
  onAdd: () => void;
  onClose: () => void;
  /** A dialog over this one (see `PhotoSheet`). */
  children?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const full = max !== null && count >= max;
  const ready = attached.ready.length;
  const sending = attached.photos.filter((p) => !p.error && !p.sent).length;

  return (
    <Dialog open onOpenChange={(open) => (open || adding ? undefined : onClose())}>
      {/* A click outside doesn't close it: that would lose the photos picked. */}
      <DialogContent
        fullOnPhone
        className="flex max-h-dvh flex-col gap-4 sm:max-h-[calc(100dvh-2rem)] sm:max-w-xl"
        onInteractOutside={(e) => e.preventDefault()}
        aria-describedby={undefined}
      >
        <DialogHeader className="flex-row items-baseline gap-3 text-left">
          <DialogTitle>Add photos</DialogTitle>
          <span className="text-sm text-muted-foreground">{max === null ? count : `${count} of ${max}`}</span>
        </DialogHeader>
        {!full ? (
          <div className={cn("flex shrink-0 justify-center rounded-md bg-muted p-8", over && "ring-2 ring-primary")}>
            <PhotoInput ref={input} multiple onFiles={onFiles} />
            <Button variant="outline" disabled={adding} onClick={() => input.current?.click()}>
              <ImagePlus className="h-4 w-4" />
              Choose photos
            </Button>
          </div>
        ) : null}
        <AttachedPhotos
          photos={attached.photos}
          large
          // Room at the edges for the buttons over the photos' corners and their reach: with less, the list scrolls sideways.
          className="-m-4 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3"
          onRemove={adding ? undefined : attached.drop}
          onRetry={adding ? undefined : attached.retry}
        />
        <DialogFooter className="mt-auto">
          <Button variant="outline" disabled={adding} onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
            disabled={adding || sending > 0 || ready === 0}
            onClick={onAdd}
          >
            {addLabel({ ready, sending, full })}
          </Button>
        </DialogFooter>
        {children}
      </DialogContent>
    </Dialog>
  );
}
