"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useCallback, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Size } from "@/lib/site-media/framing";
import { MAX_PHOTO_BYTES, PHOTO_ACCEPT, PHOTO_NAME_HEADER, PHOTO_SIZE_HEADER, PHOTO_UPLOAD_PATH, PHOTOS_PER_MESSAGE } from "@/lib/site-media/upload";

/**
 * Photos attached to a Quick Edit message (ROADMAP E50). A photo is sent to
 * the portal as soon as it is picked (`/site-photos`), which checks it and
 * keeps it; the message then carries its id. Nothing on the site changes
 * until Quick Edit proposes a change with it.
 */

export interface AttachedPhoto {
  key: number;
  name: string;
  /** The picked file, shown from the browser's own copy. */
  url: string;
  /** Set once the portal has it. */
  id?: string;
}

type Refusal = { heldBy?: string; draftBy?: string };

/** Sends one picked file to the portal (`/site-photos`). The refusal carries the sentence to show, when the portal gave one. */
export async function uploadPhoto(file: File): Promise<{ id: string; width: number; height: number } | { refusal: Refusal & { error?: string } }> {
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

export function usePhotos(onRefused: (refusal: Refusal) => void) {
  const [photos, setPhotos] = useState<AttachedPhoto[]>([]);
  const seq = useRef(0);
  const count = useRef(0);

  const drop = useCallback((key: number) => {
    setPhotos((list) => {
      const gone = list.find((p) => p.key === key);
      if (gone) {
        URL.revokeObjectURL(gone.url);
        count.current -= 1;
      }
      return list.filter((p) => p.key !== key);
    });
  }, []);

  const add = useCallback(
    (files: Iterable<File>) => {
      for (const file of files) {
        if (count.current >= PHOTOS_PER_MESSAGE) {
          toast.error(`Send ${PHOTOS_PER_MESSAGE} photos at a time, at most.`);
          return;
        }
        const key = ++seq.current;
        count.current += 1;
        setPhotos((list) => [...list, { key, name: file.name, url: URL.createObjectURL(file) }]);
        void (async () => {
          const sent = await uploadPhoto(file);
          if ("id" in sent) {
            setPhotos((list) => list.map((p) => (p.key === key ? { ...p, id: sent.id } : p)));
            return;
          }
          const { refusal } = sent;
          drop(key);
          toast.error(refusal.error ?? "That photo didn't send. Try again.");
          onRefused(refusal);
        })();
      }
    },
    [drop, onRefused],
  );

  /** The photos ready to go with a message, handed over to it: the box is empty after. */
  const take = useCallback((): AttachedPhoto[] => {
    const ready = photos.filter((p) => p.id);
    count.current = 0;
    setPhotos([]);
    return ready;
  }, [photos]);

  return { photos, add, drop, take, sending: photos.some((p) => !p.id) };
}

/** Opens the photo picker. */
export function AttachPhotoButton({ onFiles, disabled }: { onFiles: (files: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          // The same file picked again is a change too.
          e.target.value = "";
        }}
      />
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

/** The photos waiting to go with the message being written, each with a way to take it off. */
export function AttachedPhotos({ photos, onRemove }: { photos: AttachedPhoto[]; onRemove: (key: number) => void }) {
  if (photos.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((p) => (
        <li key={p.key} className="relative">
          {/* The browser's own copy of a file the owner just picked: nothing for next/image to optimize. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt={p.name} className={`h-16 w-16 rounded-md border object-cover ${p.id ? "" : "opacity-50"}`} />
          {p.id ? null : <Loader2 className="absolute inset-0 m-auto h-4 w-4 animate-spin text-foreground" aria-label="Sending" />}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="absolute -right-2 -top-2 size-5 rounded-full bg-background"
                aria-label={`Remove ${p.name}`}
                onClick={() => onRemove(p.key)}
              >
                <X className="h-3 w-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Remove</TooltipContent>
          </Tooltip>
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
          <img src={p.url} alt={p.name} className="h-24 w-24 rounded-md border object-cover" />
        </li>
      ))}
    </ul>
  );
}

/** Image files on the clipboard or in a drop, for the chat box's paste. */
export function imageFiles(items: DataTransfer | null): File[] {
  return [...(items?.files ?? [])].filter((f) => f.type.startsWith("image/"));
}
