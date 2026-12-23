"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useEffect, useRef, useState } from "react";
import type { SpotShape } from "@canopy/site-contract";
import { Crop, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { isWhole, PRESETS, type Size } from "@/lib/site-media/framing";
import { PHOTO_ACCEPT } from "@/lib/site-media/upload";
import type { ListPhoto } from "@/lib/site-tools/photo-lists";
import { loadPhoto } from "./photo-attach";
import { PhotoTool, type PhotoToolResult } from "./photo-tool";

/**
 * One photo of a list, large, with what its owner can do to it: the whole
 * screen on a phone, a dialog from `sm` up. Remove is left out for a list
 * that keeps its photos.
 */
export function PhotoSheet({
  photo,
  src,
  whole,
  shape,
  floor,
  altMax,
  busy,
  onClose,
  onType,
  onDescribe,
  onAdjust,
  onReplace,
  onRemove,
  children,
}: {
  photo: ListPhoto;
  /** What to show: the photo, or the browser's copy of it while it is saved. */
  src: string;
  /** The photo as the portal has it, for the photo tool. */
  whole: string;
  /** The shape the site shows the list's photos in, when it has one; the owner picks among `PRESETS` when it doesn't. */
  shape?: SpotShape;
  /** The least a photo here may keep of its long edge, in pixels. */
  floor: number;
  altMax?: number;
  /** Another photo is on its way into this one's place. */
  busy: boolean;
  onClose: () => void;
  /** The owner has started on the alt text. */
  onType: () => void;
  onDescribe: (alt: string) => void;
  onAdjust: (result: PhotoToolResult, size: Size) => void;
  onReplace: (file: File) => void;
  onRemove?: () => void;
  /** A dialog over this one. Rendered beside it instead, a tap that answered it would close this one too. */
  children?: React.ReactNode;
}) {
  const [alt, setAlt] = useState(photo.alt);
  // Another photo took its place, with alt text of its own. Adjusted, it keeps its alt text, and so does the field.
  const [was, setWas] = useState(photo);
  if (was.src !== photo.src) {
    setWas(photo);
    if (was.alt !== photo.alt) setAlt(photo.alt);
  }
  /** The photo tool: getting the photo, then open on it. */
  const [tool, setTool] = useState<{ src: string; size: Size } | "loading" | null>(null);
  const url = tool && tool !== "loading" ? tool.src : null;
  useEffect(() => (url ? () => URL.revokeObjectURL(url) : undefined), [url]);
  const input = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);

  const text = alt.replace(/\s+/g, " ").trim();
  const over = altMax === undefined ? 0 : text.length - altMax;
  const problem = !text ? "This can't be empty." : over > 0 ? `${over} character${over === 1 ? "" : "s"} too many` : null;

  const done = () => {
    if (text !== photo.alt) onDescribe(text);
    onClose();
  };

  const adjust = async () => {
    setTool("loading");
    const photo = await loadPhoto(whole);
    setTool(photo);
    if (!photo) toast.error("That photo couldn't be loaded. Try again.");
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        ref={content}
        aria-describedby={undefined}
        // Focus starts on the sheet: in the text field, it would bring up a phone's keyboard over the photo.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          content.current?.focus();
        }}
        className="flex max-h-dvh flex-col gap-4 overflow-y-auto max-sm:inset-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:p-4 pt-12 max-sm:pt-12 sm:max-h-[calc(100dvh-2rem)] sm:max-w-3xl"
      >
        <DialogTitle className="sr-only">Photo</DialogTitle>
        <div className="relative flex min-h-48 flex-1 items-center justify-center overflow-hidden rounded-md bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- Behind the session, already the size it shows at */}
          <img src={src} alt={photo.alt} className={`max-h-[60dvh] max-w-full object-contain ${busy ? "opacity-50" : ""}`} />
          {busy ? <Loader2 className="absolute inset-0 m-auto h-6 w-6 animate-spin" aria-label="Saving" /> : null}
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="photo-alt">Alt text</Label>
            <span id="photo-alt-count" aria-live="polite" className={`text-xs ${problem ? "text-destructive" : "text-muted-foreground"}`}>
              {problem ?? (altMax === undefined ? text.length : `${text.length} of ${altMax}`)}
            </span>
          </div>
          <Textarea
            id="photo-alt"
            value={alt}
            disabled={busy}
            aria-invalid={problem !== null}
            aria-describedby="photo-alt-count"
            onChange={(e) => {
              if (alt === photo.alt) onType();
              setAlt(e.target.value);
            }}
          />
        </div>
        {/* A phone's width holds the four words and not their icons. */}
        <div className="flex items-center gap-2">
          <input
            ref={input}
            type="file"
            accept={PHOTO_ACCEPT}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              // The same file picked again is a change too.
              e.target.value = "";
              if (file) onReplace(file);
            }}
          />
          <Button variant="outline" disabled={busy || tool !== null} onClick={adjust}>
            {tool === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crop className="h-4 w-4 max-sm:hidden" />}
            Adjust
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            <ImagePlus className="h-4 w-4 max-sm:hidden" />
            Replace
          </Button>
          {onRemove ? (
            <ConfirmDialog
              title="Remove photo?"
              description="It comes off your site when you publish."
              destructive
              onConfirm={onRemove}
              trigger={
                <Button variant="ghost" disabled={busy}>
                  <Trash2 className="h-4 w-4 max-sm:hidden" />
                  Remove
                </Button>
              }
            />
          ) : null}
          <Button className="ml-auto" disabled={busy || problem !== null} onClick={done}>
            Done
          </Button>
        </div>
        {tool && tool !== "loading" ? (
          <PhotoTool
            open
            src={tool.src}
            shape={shape}
            presets={PRESETS}
            size={tool.size}
            floor={floor}
            onCancel={() => setTool(null)}
            onDone={(result) => {
              setTool(null);
              if (!isWhole(result.crop)) onAdjust(result, tool.size);
            }}
          />
        ) : null}
        {children}
      </DialogContent>
    </Dialog>
  );
}
