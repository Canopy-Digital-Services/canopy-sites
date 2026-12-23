"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SpotShape } from "@canopy/site-contract";
import { GripVertical, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { addPhotos, adjustPhoto, describePhoto, movePhoto, removePhoto, replacePhoto } from "@/actions/site-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SortableList } from "@/components/ui/sortable-list";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { turnedSize, type Size } from "@/lib/site-media/framing";
import { sizeVerdict, slotFor } from "@/lib/site-media/slots";
import { PHOTO_ACCEPT, photoSrc } from "@/lib/site-media/upload";
import type { ListPhoto, PhotoList } from "@/lib/site-tools/photo-lists";
import { moveBetween } from "@/lib/site-tools/photo-order";
import { announceDraft } from "./draft-status";
import { imageFiles, uploadPhoto } from "./photo-attach";
import { PhotoSheet } from "./photo-sheet";
import type { PhotoToolResult } from "./photo-tool";
import { blockedNotice, useSiteHold } from "./site-hold";

/** A photo the owner picked, from then until it is in the list. */
interface Incoming {
  key: number;
  file: File;
  /** The browser's own copy, shown while the portal takes it. */
  url: string;
  /** Set once the portal has it. */
  staged?: { id: string; width: number; height: number };
  /** Why it isn't going in. */
  error?: string;
  /** The same photo sent again may go in. */
  retry?: boolean;
}

/** A photo the owner is asked about. */
interface Asked {
  url: string;
  name: string;
}

type Failure = { error: string; heldBy?: string; draftBy?: string };
type Saved = { photos: ListPhoto[]; marker: string; buildError: string | null };

/** Photos sent to the portal at once: a phone's connection carries a few well and twenty badly. */
const AT_ONCE = 3;
const NOT_SENT = "That photo didn't send.";
const NOT_SAVED: Failure = { error: "That didn't save. Try again." };

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4";
const TILE = "relative block aspect-square w-full overflow-hidden rounded-md bg-muted";

/**
 * A list of a site's photos, in the list's order, and everything its owner
 * does to it (Epic 50). Which list is `list.address`: nothing here is true of
 * only one. Each change is saved to the site's draft as it is made, one after
 * another, and shows at once; one that is refused puts the page back to what
 * the draft has. A `fixed` list keeps its photos and their order.
 */
export function PhotoGrid({
  list,
  fixed,
  shape,
  altMax,
  site,
}: {
  list: PhotoList;
  fixed: boolean;
  /** The one shape the site shows these photos in, when its guide declares one. */
  shape?: SpotShape;
  altMax?: number;
  site: { id: string; commit: string };
}) {
  const router = useRouter();
  const hold = useSiteHold();
  const { begin, refused, wrote } = hold;
  const blocked = blockedNotice(hold) !== null;

  const [photos, setPhotos] = useState(list.photos);
  // The page read the site again (a discard, a publish, someone else's edit): what it has now is what shows.
  const [read, setRead] = useState(list);
  if (read !== list) {
    setRead(list);
    setPhotos(list.photos);
  }
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  /** The browser's copy of a photo that just went in, by its path, so its tile doesn't go blank while the portal's loads. */
  const [local, setLocal] = useState<Record<string, string>>({});
  /** Photos with another on its way into their place. */
  const [busy, setBusy] = useState<string[]>([]);
  const seq = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  // Writes go one at a time, in the order they were made.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const write = useCallback(
    async <T extends Saved>(send: () => Promise<({ success: true } & T) | Failure>): Promise<T | Failure> => {
      waiting.current += 1;
      const turn = chain.current.then(send).catch(() => NOT_SAVED);
      chain.current = turn;
      const result = await turn;
      waiting.current -= 1;
      if ("error" in result) {
        refused(result);
        return result;
      }
      wrote(result.marker);
      announceDraft("changed");
      if (result.buildError) toast.error(result.buildError);
      // With another change waiting, this answer is already out of date.
      if (waiting.current === 0) setPhotos(result.photos);
      return result;
    },
    [refused, wrote],
  );

  /** A change shown before it was saved, and refused: say why, and show what the draft has. */
  const undo = useCallback(
    (failure: Failure) => {
      toast.error(failure.error);
      router.refresh();
    },
    [router],
  );

  const [question, setQuestion] = useState<{ photos: Asked[]; answer: (use: boolean) => void } | null>(null);
  const ask = useCallback(async (photos: Asked[]) => {
    const use = await new Promise<boolean>((answer) => setQuestion({ photos, answer }));
    setQuestion(null);
    return use;
  }, []);
  const update = useCallback((key: number, change: Partial<Incoming>) => setIncoming((all) => all.map((p) => (p.key === key ? { ...p, ...change } : p))), []);
  const drop = useCallback((keys: number[]) => setIncoming((all) => all.filter((p) => !keys.includes(p.key))), []);

  /** Sends photos to the portal a few at a time, asks once about the small ones, and saves what is left together. */
  const send = useCallback(
    async (batch: Incoming[]) => {
      const queue = [...batch];
      const sent: Array<Incoming & { staged: NonNullable<Incoming["staged"]>; low: boolean }> = [];
      const slot = slotFor(`${list.address}/photo/src`);
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          for (let p = queue.shift(); p; p = queue.shift()) {
            let staged = p.staged;
            if (!staged) {
              const answer = await uploadPhoto(p.file);
              if ("refusal" in answer) {
                const { refusal } = answer;
                update(p.key, { error: refusal.error ?? NOT_SENT, retry: !refusal.error });
                refused(refusal);
                continue;
              }
              staged = answer;
              update(p.key, { staged });
            }
            const verdict = sizeVerdict(slot, staged.width, staged.height, false);
            if (!verdict.ok && !verdict.low) update(p.key, { error: verdict.message });
            else sent.push({ ...p, staged, low: !verdict.ok });
          }
        }),
      );

      const low = sent.filter((p) => p.low);
      const use = low.length === 0 || (await ask(low.map((p) => ({ url: p.url, name: p.file.name }))));
      if (!use) drop(low.map((p) => p.key));
      const going = batch.flatMap((p) => sent.filter((s) => s.key === p.key && (use || !s.low)));
      if (going.length === 0) return;

      const result = await write(() =>
        addPhotos({ siteId: site.id, list: list.address, photoIds: going.map((p) => p.staged.id), allowLowResolution: low.length > 0 && use }),
      );
      if ("error" in result) {
        for (const p of going) update(p.key, { error: result.error, retry: true });
        return;
      }
      const urls: Record<string, string> = {};
      for (const { photoId, id } of result.added) {
        const src = result.photos.find((p) => p.id === id)?.src;
        const url = going.find((p) => p.staged.id === photoId)?.url;
        if (src && url) urls[src] = url;
      }
      setLocal((all) => ({ ...all, ...urls }));
      for (const p of going) {
        const left = result.leftOut.find((l) => l.photoId === p.staged.id);
        if (left) update(p.key, { error: left.error, retry: left.retry });
      }
      drop(going.filter((p) => !result.leftOut.some((l) => l.photoId === p.staged.id)).map((p) => p.key));
    },
    [ask, drop, list.address, refused, site.id, update, write],
  );

  const coming = incoming.filter((p) => !p.error).length;
  const room = list.max === null ? Infinity : list.max - photos.length - coming;
  const full = !fixed && list.max !== null && photos.length >= list.max;
  const canAdd = !fixed && !blocked && room > 0;

  const add = (files: File[]) => {
    if (!canAdd || files.length === 0) return;
    begin();
    const batch = files.slice(0, room).map((file): Incoming => ({ key: ++seq.current, file, url: URL.createObjectURL(file) }));
    if (batch.length < files.length) {
      const over = files.length - batch.length;
      toast.error(`${list.label} holds ${list.max} photos. ${over === 1 ? "1 wasn't added." : `${over} weren't added.`}`);
    }
    setIncoming((all) => [...batch, ...all]);
    void send(batch);
  };

  // Photos dropped anywhere on the page. A file the page doesn't take must not open in place of the portal.
  const [over, setOver] = useState(false);
  const added = useRef(add);
  useEffect(() => {
    added.current = add;
  });
  useEffect(() => {
    const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
    const onOver = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(false);
      added.current(imageFiles(e.dataTransfer));
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  const reorder = async (ids: string[]) => {
    const move = moveBetween(photos.map((p) => p.id), ids);
    if (!move) return;
    setPhotos(ids.flatMap((id) => photos.filter((p) => p.id === id)));
    const result = await write(() => movePhoto({ siteId: site.id, list: list.address, ...move }));
    if ("error" in result) undo(result);
  };

  const remove = async (id: string) => {
    setOpenId(null);
    setPhotos((all) => all.filter((p) => p.id !== id));
    const result = await write(() => removePhoto({ siteId: site.id, list: list.address, id }));
    if ("error" in result) undo(result);
  };

  const describe = async (id: string, alt: string) => {
    setPhotos((all) => all.map((p) => (p.id === id ? { ...p, alt } : p)));
    const result = await write(() => describePhoto({ siteId: site.id, list: list.address, id, alt }));
    if ("error" in result) undo(result);
  };

  /** One photo into another's place. Its tile and sheet show it is on its way until it is in, or was refused. */
  const swap = async (id: string, work: () => Promise<void>) => {
    setBusy((all) => [...all, id]);
    await work().finally(() => setBusy((all) => all.filter((b) => b !== id)));
  };

  /** Shows the photo as the tool framed it at once, while the portal cuts it. */
  const adjust = async (photo: ListPhoto, { crop, preview }: PhotoToolResult, size: Size) => {
    begin();
    const slot = slotFor(`${list.address}/${photo.id}/src`);
    const turned = turnedSize(size, crop.turns);
    const verdict = sizeVerdict(slot, Math.round(crop.width * turned.width), Math.round(crop.height * turned.height), false);
    if (!verdict.ok && !verdict.low) {
      toast.error(verdict.message);
      return;
    }
    // A photo that was already under the size its place looks good at has had its yes.
    const asks = !verdict.ok && sizeVerdict(slot, size.width, size.height, false).ok;
    if (asks && !(await ask([{ url: preview ?? photoSrc(site, photo.src), name: photo.alt }]))) return;
    const show = (src: string, url: string | null) =>
      setLocal((all) => {
        const next = { ...all };
        if (url) next[src] = url;
        else delete next[src];
        return next;
      });
    const was = local[photo.src] ?? null;
    if (preview) show(photo.src, preview);
    const result = await write(() => adjustPhoto({ siteId: site.id, list: list.address, id: photo.id, crop, allowLowResolution: !verdict.ok }));
    // The photo it was cut from may be back, with a discard: its own picture shows then.
    show(photo.src, was);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    const src = result.photos.find((p) => p.id === photo.id)?.src;
    if (src && preview) show(src, preview);
  };

  const replace = async (id: string, file: File) => {
    begin();
    const url = URL.createObjectURL(file);
    const answer = await uploadPhoto(file);
    if ("refusal" in answer) {
      toast.error(answer.refusal.error ?? `${NOT_SENT} Try again.`);
      refused(answer.refusal);
      return;
    }
    const verdict = sizeVerdict(slotFor(`${list.address}/${id}/src`), answer.width, answer.height, false);
    if (!verdict.ok && !verdict.low) {
      toast.error(verdict.message);
      return;
    }
    if (!verdict.ok) {
      if (!(await ask([{ url, name: file.name }]))) return;
    }
    const result = await write(() => replacePhoto({ siteId: site.id, list: list.address, id, photoId: answer.id, allowLowResolution: !verdict.ok }));
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    const src = result.photos.find((p) => p.id === id)?.src;
    if (src) setLocal((all) => ({ ...all, [src]: url }));
  };

  const open = blocked ? undefined : photos.find((p) => p.id === openId);
  const asking = question ? <LowResolutionQuestion photos={question.photos} onAnswer={question.answer} /> : null;
  const heading = `photos-${list.address.replaceAll("/", "-")}`;
  const image = (photo: ListPhoto) => (
    // eslint-disable-next-line @next/next/no-img-element -- Behind the session, already the size it shows at
    <img src={local[photo.src] ?? photoSrc(site, photo.src)} alt={photo.alt} loading="lazy" draggable={false} className="pointer-events-none h-full w-full object-cover" />
  );
  const tile = (photo: ListPhoto) =>
    blocked ? (
      <div className={TILE}>{image(photo)}</div>
    ) : (
      <button type="button" className={`${TILE} cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} onClick={() => setOpenId(photo.id)}>
        {image(photo)}
      </button>
    );
  const arriving = incoming.map((p) => (
    <IncomingTile
      key={p.key}
      photo={p}
      onDismiss={() => drop([p.key])}
      onRetry={
        p.retry && !blocked
          ? () => {
              update(p.key, { error: undefined, retry: undefined });
              void send([p]);
            }
          : undefined
      }
    />
  ));

  return (
    <section aria-labelledby={heading} className="space-y-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 id={heading} className="font-heading text-[1.375rem] font-semibold leading-tight">
            {list.label}
          </h2>
          {/* Stands in for the missing Add photos. */}
          {full ? <span className="text-sm text-muted-foreground">{`${photos.length} of ${list.max}`}</span> : null}
        </div>
        {canAdd ? (
          <>
            <input
              ref={input}
              type="file"
              accept={PHOTO_ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                // The same file picked again is a change too.
                e.target.value = "";
                add(files);
              }}
            />
            <Button onClick={() => input.current?.click()}>
              <Plus className="h-4 w-4" />
              Add photos
            </Button>
          </>
        ) : null}
      </div>
      <div className={over && canAdd ? "rounded-md ring-2 ring-primary ring-offset-4" : undefined}>
        {fixed || blocked ? (
          <div className={GRID}>
            {arriving}
            {photos.map((photo) => (
              <div key={photo.id}>{tile(photo)}</div>
            ))}
          </div>
        ) : (
          <SortableList
            layout="grid"
            className={GRID}
            leading={arriving}
            items={photos}
            onReorder={reorder}
            renderItem={({ item, dragHandleProps, dragAnywhereProps }) => (
              // A long press on an iPhone would offer to save the photo instead of picking it up.
              <div {...dragAnywhereProps} className="relative select-none [-webkit-touch-callout:none]">
                {tile(item)}
                <button
                  type="button"
                  {...dragHandleProps}
                  className={`${dragHandleProps.className} absolute right-1.5 top-1.5 flex size-8 touch-none items-center justify-center rounded-md bg-background/85 text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`}
                >
                  <GripVertical className="h-4 w-4" />
                </button>
              </div>
            )}
          />
        )}
      </div>

      {open ? (
        <PhotoSheet
          key={open.id}
          photo={open}
          src={local[open.src] ?? photoSrc(site, open.src, "large")}
          whole={photoSrc(site, open.src, "large")}
          shape={shape}
          floor={slotFor(`${list.address}/${open.id}/src`).floor}
          altMax={altMax}
          busy={busy.includes(open.id)}
          onClose={() => setOpenId(null)}
          onType={begin}
          onDescribe={(alt) => describe(open.id, alt)}
          onAdjust={(result, size) => void swap(open.id, () => adjust(open, result, size))}
          onReplace={(file) => void swap(open.id, () => replace(open.id, file))}
          onRemove={fixed ? undefined : () => remove(open.id)}
        >
          {asking}
        </PhotoSheet>
      ) : (
        asking
      )}
    </section>
  );
}

/** A photo on its way in, or why it isn't. */
function IncomingTile({ photo, onDismiss, onRetry }: { photo: Incoming; onDismiss: () => void; onRetry?: () => void }) {
  return (
    <div className={TILE}>
      {/* eslint-disable-next-line @next/next/no-img-element -- The browser's own copy of a file the owner just picked */}
      <img src={photo.url} alt={photo.file.name} className={`h-full w-full object-cover ${photo.error ? "opacity-20" : "opacity-50"}`} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
      {photo.error ? (
        <>
          <div role="alert" className="absolute inset-0 flex flex-col items-start justify-end gap-2 overflow-y-auto p-3 pt-9 text-xs">
            <p>{photo.error}</p>
            {onRetry ? (
              <Button variant="outline" size="sm" onClick={onRetry}>
                Try again
              </Button>
            ) : null}
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="absolute right-1.5 top-1.5" aria-label="Dismiss" onClick={onDismiss}>
                <X className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Dismiss</TooltipContent>
          </Tooltip>
        </>
      ) : (
        <Loader2 className="absolute inset-0 m-auto h-5 w-5 animate-spin" aria-label="Adding" />
      )}
    </div>
  );
}

/** Asked once for a batch: these are under the size their place looks good at. Closing it leaves them out. */
function LowResolutionQuestion({ photos, onAnswer }: { photos: Asked[]; onAnswer: (use: boolean) => void }) {
  const one = photos.length === 1;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onAnswer(false))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{one ? "Use this low resolution photo?" : `Use ${photos.length} low resolution photos?`}</DialogTitle>
          <DialogDescription>{one ? "It will look blurry on the page." : "They will look blurry on the page."}</DialogDescription>
        </DialogHeader>
        <ul className="flex max-h-60 flex-wrap gap-2 overflow-y-auto">
          {photos.map((p) => (
            <li key={p.url}>
              {/* eslint-disable-next-line @next/next/no-img-element -- The browser's own copy of a file the owner just picked */}
              <img src={p.url} alt={p.name} className="h-20 w-20 rounded-md object-cover" />
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => onAnswer(false)}>
            Leave out
          </Button>
          <Button onClick={() => onAnswer(true)}>Use anyway</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
