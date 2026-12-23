"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { framePhoto } from "@/actions/site-editor";
import { isWhole, type Crop, type Size } from "@/lib/site-media/framing";
import { cn } from "@/lib/utils";
import { MAX_PHOTO_BYTES, PHOTO_ACCEPT, PHOTO_NAME_HEADER, PHOTO_SIZE_HEADER, PHOTO_UPLOAD_PATH } from "@/lib/site-media/upload";

/**
 * Photos an owner picks, for a Quick Edit message (ROADMAP E50) or for a list
 * in the Images tab (Epic 50). A photo is sent to the portal as soon as it is
 * picked (`/site-photos`), which checks it and keeps it; what it was picked
 * for then names it by its id. Nothing on the site changes until that is saved.
 */

type Sent = Size & { id: string };

export interface AttachedPhoto {
  key: number;
  file: File;
  /** The picked file, shown from the browser's own copy. */
  url: string;
  /** Set once the portal has it, with its size. */
  sent?: Sent;
  /** Cut from it with the photo tool, and what goes in its place: `sent` once the portal has cut it. */
  framed?: { url: string; sent?: Sent };
  /** Why it can't be used. */
  error?: string;
  /** The same photo sent again may be fine. */
  retry?: boolean;
}

type Refusal = { heldBy?: string; draftBy?: string };

/** Sends one picked file to the portal (`/site-photos`). The refusal carries the sentence to show, when the portal gave one. */
export async function uploadPhoto(file: File): Promise<Sent | { refusal: Refusal & { error?: string } }> {
  if (file.size > MAX_PHOTO_BYTES) return { refusal: { error: "That photo is over 25 MB. Send a smaller one." } };
  try {
    const res = await fetch(PHOTO_UPLOAD_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", [PHOTO_NAME_HEADER]: encodeURIComponent(file.name) },
      body: file,
    });
    const body = (await res.json().catch(() => ({}))) as { photo?: { id: string; width: number; height: number }; error?: string } & Refusal;
    return res.ok && body.photo ? { id: body.photo.id, width: body.photo.width, height: body.photo.height } : { refusal: body };
  } catch {
    return { refusal: {} };
  }
}

/** Cuts a photo the portal was sent, as the photo tool framed it, into one of its own. Refused as `uploadPhoto` is. */
export async function cutPhoto(id: string, crop: Crop): Promise<Sent | { refusal: Refusal & { error?: string } }> {
  const result = await framePhoto({ id, crop }).catch(() => ({ error: undefined }));
  return "photo" in result ? result.photo : { refusal: result };
}

/** A photo the portal shows (`photoSrc`), as an address the browser holds itself, and the size the site keeps it at. Null when it couldn't be had. */
export async function loadPhoto(src: string): Promise<{ src: string; size: Size } | null> {
  try {
    const res = await fetch(src);
    const size = /^(\d+)x(\d+)$/.exec(res.headers.get(PHOTO_SIZE_HEADER) ?? "");
    if (!res.ok || !size) return null;
    return { src: URL.createObjectURL(await res.blob()), size: { width: Number(size[1]), height: Number(size[2]) } };
  } catch {
    return null;
  }
}

/** Photos sent to the portal at once: a phone's connection carries a few well and twenty badly. */
const AT_ONCE = 3;

/** The photos there is room for: the first `limit`, not counting any that can't be used. */
export const withinLimit = (photos: AttachedPhoto[], limit: number) => photos.filter((p) => !p.error).slice(0, Math.max(0, limit));

/**
 * The photos picked so far, each on its way to the portal or there. One that
 * can't be used is taken off with a message, or with `keepRefused` stays and
 * carries why; then one past the limit does too, and is sent once there is room.
 */
export function usePhotos({
  limit,
  overLimit,
  keepRefused = false,
  check,
  onRefused,
}: {
  limit: number;
  /** What a photo past the limit is told. */
  overLimit: string;
  keepRefused?: boolean;
  /** Why a photo of this size can't be used where these are going, if it can't. */
  check?: (size: Size) => string | undefined;
  onRefused: (refusal: Refusal) => void;
}) {
  const [picked, setPicked] = useState<AttachedPhoto[]>([]);
  const seq = useRef(0);
  const started = useRef(new Set<number>());
  const inFlight = useRef(0);

  const drop = useCallback((key: number) => {
    setPicked((list) => {
      const gone = list.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      return list.filter((p) => p.key !== key);
    });
  }, []);
  const change = useCallback((key: number, to: Partial<AttachedPhoto>) => setPicked((list) => list.map((p) => (p.key === key ? { ...p, ...to } : p))), []);

  useEffect(() => {
    for (const { key, file } of withinLimit(picked, limit)) {
      if (inFlight.current >= AT_ONCE) return;
      if (started.current.has(key)) continue;
      started.current.add(key);
      inFlight.current += 1;
      void uploadPhoto(file).then((answer) => {
        inFlight.current -= 1;
        const refusal = "refusal" in answer ? answer.refusal : null;
        const error = refusal ? (refusal.error ?? "That photo didn't send. Try again.") : check?.(answer as Sent);
        if (!error) change(key, { sent: answer as Sent });
        else if (keepRefused) change(key, { error, retry: refusal !== null && !refusal.error });
        else {
          drop(key);
          toast.error(error);
        }
        if (refusal) onRefused(refusal);
      });
    }
  }, [picked, limit, keepRefused, check, onRefused, change, drop]);

  const add = (files: File[]) => {
    const fit = keepRefused ? files : files.slice(0, Math.max(0, limit - picked.length));
    if (fit.length < files.length) toast.error(overLimit);
    const more = fit.map((file) => ({ key: ++seq.current, file, url: URL.createObjectURL(file) }));
    setPicked((list) => [...list, ...more]);
  };

  /** Has another go at one that didn't get there. */
  const retry = (key: number) => {
    if (!picked.find((p) => p.key === key)?.sent) started.current.delete(key);
    change(key, { error: undefined, retry: undefined });
  };

  /** Puts what the photo tool framed in a photo's place. It is always cut from the whole photo, which comes back when it can't be. */
  const frame = async (key: number, { crop, preview }: { crop: Crop; preview: string | null }) => {
    const photo = picked.find((p) => p.key === key);
    if (!photo?.sent) return;
    if (isWhole(crop)) return change(key, { framed: undefined });
    const framed = { url: preview ?? photo.url };
    change(key, { framed });
    const answer = await cutPhoto(photo.sent.id, crop);
    const refusal = "refusal" in answer ? answer.refusal : null;
    const error = refusal ? (refusal.error ?? "That didn't save. Try again.") : check?.(answer as Sent);
    // Framed again meanwhile, it has another cut coming.
    setPicked((list) => list.map((p) => (p.framed === framed ? { ...p, framed: error ? undefined : { ...framed, sent: answer as Sent } } : p)));
    if (error) toast.error(error);
    if (refusal) onRefused(refusal);
  };

  const going = withinLimit(picked, limit);
  return {
    photos: picked.map((p) => (p.error || going.includes(p) ? p : { ...p, error: overLimit })),
    /** The ones that can be used now, each as it was framed. */
    ready: going.flatMap((p) => {
      const { url, sent } = p.framed ?? p;
      return sent ? [{ ...p, url, sent }] : [];
    }),
    sending: going.some((p) => !(p.framed ?? p).sent),
    add,
    drop,
    retry,
    frame,
    /** Changes the photos picked, once some have gone where they were going. The browser's copies stay good. */
    settle: setPicked,
  };
}

/** The file picker, for photos the portal takes. Opened by a click on it from its button. */
export function PhotoInput({ ref, multiple, onFiles }: { ref: React.Ref<HTMLInputElement>; multiple?: boolean; onFiles: (files: File[]) => void }) {
  return (
    <input
      ref={ref}
      type="file"
      accept={PHOTO_ACCEPT}
      multiple={multiple}
      hidden
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        // The same file picked again is a change too.
        e.target.value = "";
        if (files.length > 0) onFiles(files);
      }}
    />
  );
}

/** Opens the photo picker. */
export function AttachPhotoButton({ onFiles, disabled }: { onFiles: (files: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <PhotoInput ref={input} multiple onFiles={onFiles} />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" className="mb-0.5 shrink-0" aria-label="Add a photo" disabled={disabled} onClick={() => input.current?.click()}>
            <ImagePlus className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Add a photo</TooltipContent>
      </Tooltip>
    </>
  );
}

/** The photos picked, each with a way to take it off: small beside a message being written, or `large` in a grid that `className` lays out. */
export function AttachedPhotos({
  photos,
  large = false,
  className,
  onRemove,
  onRetry,
  onOpen,
}: {
  photos: AttachedPhoto[];
  large?: boolean;
  className?: string;
  /** Left out while they are being saved. */
  onRemove?: (key: number) => void;
  onRetry?: (key: number) => void;
  /** A photo the portal has was pressed. */
  onOpen?: (key: number) => void;
}) {
  if (photos.length === 0) return null;
  const has = (p: AttachedPhoto) => (p.framed ?? p).sent !== undefined;
  const image = (p: AttachedPhoto) => (
    // The browser's own copy of a file the owner just picked: nothing for next/image to optimize.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={p.framed?.url ?? p.url}
      alt={p.file.name}
      className={cn("rounded-md border", p.framed ? "bg-muted object-contain" : "object-cover", large ? "aspect-square w-full" : "h-16 w-16", p.error ? "opacity-20" : has(p) && onRemove ? "" : "opacity-50")}
    />
  );
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {photos.map((p) => (
        <li key={p.key} className="relative">
          {onOpen && p.sent && !p.error ? (
            <button type="button" aria-label={`Adjust ${p.file.name}`} className="block w-full cursor-pointer rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => onOpen(p.key)}>
              {image(p)}
            </button>
          ) : (
            image(p)
          )}
          {p.error ? (
            <div role="alert" className="absolute inset-0 flex flex-col items-start justify-end gap-2 overflow-y-auto p-3 text-xs">
              <p>{p.error}</p>
              {p.retry && onRetry ? (
                <Button variant="outline" size="sm" onClick={() => onRetry(p.key)}>
                  Try again
                </Button>
              ) : null}
            </div>
          ) : has(p) ? null : (
            <Loader2 className="pointer-events-none absolute inset-0 m-auto h-4 w-4 animate-spin text-foreground" aria-label="Sending" />
          )}
          {onRemove ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  // Its reach for a finger is wider than its look.
                  className="absolute -right-2 -top-2 size-5 rounded-full bg-background after:absolute after:-inset-2"
                  aria-label={`Remove ${p.file.name}`}
                  onClick={() => onRemove(p.key)}
                >
                  <X className="h-3 w-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Remove</TooltipContent>
            </Tooltip>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Photos as they went with a message, in the conversation. */
export function SentPhotos({ photos }: { photos: AttachedPhoto[] }) {
  return (
    <ul className="flex max-w-[85%] flex-wrap justify-end gap-2">
      {photos.map((p) => (
        <li key={p.key}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt={p.file.name} className="h-24 w-24 rounded-md border object-cover" />
        </li>
      ))}
    </ul>
  );
}

/** Image files on the clipboard or in a drop. */
export function imageFiles(items: DataTransfer | null): File[] {
  return [...(items?.files ?? [])].filter((f) => f.type.startsWith("image/"));
}
