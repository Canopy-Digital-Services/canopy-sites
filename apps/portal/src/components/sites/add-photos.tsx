"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AttachedPhotos, PhotoInput, type usePhotos } from "./photo-attach";
import { PhotoTool, type PhotoPlace } from "./photo-tool";

/**
 * Where the owner chooses photos for a list: how many it has and holds, the
 * ones picked so far, and Add. Once the ones picked together are up, the photo
 * tool opens on each in turn; Cancel in it leaves the rest as they are, and a
 * photo pressed opens it again.
 */
export function AddPhotos({
  attached,
  count,
  max,
  place,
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
  place: PhotoPlace;
  /** Files are being dragged over the page, which takes them wherever they are dropped. */
  over: boolean;
  /** The ready ones are being saved. */
  adding: boolean;
  onFiles: (files: File[]) => void;
  onAdd: () => void;
  onClose: () => void;
  /** A dialog over this one (see `PhotoSheet`). */
  children?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  /** The photos being framed one after another, by key, and which is open. */
  const [run, setRun] = useState<{ keys: number[]; at: number } | null>(null);
  /** The photos the tool has been opened for, or would have been but for a Cancel. */
  const [offered, setOffered] = useState<number[]>([]);
  const fresh = attached.ready.flatMap((p) => (offered.includes(p.key) ? [] : [p.key]));
  if (!run && !attached.sending && fresh.length > 0) {
    setOffered([...offered, ...fresh]);
    setRun({ keys: fresh, at: 0 });
  }
  const framing = run && attached.photos.find((p) => p.key === run.keys[run.at]);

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
        {max === null || count < max ? (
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
          // Room at the edges for the buttons that sit over the photos' corners.
          className="-m-2 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-2 sm:grid-cols-3"
          onRemove={adding ? undefined : attached.drop}
          onRetry={adding ? undefined : attached.retry}
          onOpen={adding ? undefined : (key) => setRun({ keys: [key], at: 0 })}
        />
        <DialogFooter className="mt-auto">
          <Button variant="outline" disabled={adding} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={adding || attached.sending || attached.ready.length === 0} onClick={onAdd}>
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Add
          </Button>
        </DialogFooter>
        {run && framing?.sent ? (
          <PhotoTool
            open
            {...place}
            src={framing.url}
            size={framing.sent}
            position={run.keys.length > 1 ? `${run.at + 1} of ${run.keys.length}` : undefined}
            onCancel={() => setRun(null)}
            onDone={(result) => {
              void attached.frame(framing.key, result);
              setRun(run.at + 1 < run.keys.length ? { ...run, at: run.at + 1 } : null);
            }}
          />
        ) : null}
        {children}
      </DialogContent>
    </Dialog>
  );
}
