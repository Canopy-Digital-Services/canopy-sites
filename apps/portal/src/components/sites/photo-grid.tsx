"use client";
// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SpotShape } from "@canopy/site-contract";
import { GripVertical, Plus } from "lucide-react";
import { toast } from "sonner";
import { addPhotos, adjustPhoto, describePhoto, movePhoto, removePhoto, replacePhoto } from "@/actions/site-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SortableList } from "@/components/ui/sortable-list";
import { isWhole, PRESETS, turnedSize, type Size } from "@/lib/site-media/framing";
import { sizeVerdict, slotFor } from "@/lib/site-media/slots";
import { photoSrc } from "@/lib/site-media/upload";
import type { ListPhoto, PhotoList } from "@/lib/site-tools/photo-lists";
import { moveBetween } from "@/lib/site-tools/photo-order";
import { AddPhotos } from "./add-photos";
import { announceDraft, DraftRow } from "./draft-status";
import { cutPhoto, imageFiles, uploadPhoto, usePhotos } from "./photo-attach";
import { PhotoSheet } from "./photo-sheet";
import { photoReady, PhotoTool, type PhotoPlace, type PhotoToolResult } from "./photo-tool";
import { blockedNotice, useSiteHold } from "./site-hold";

/** A photo the owner is asked about. */
interface Asked {
  url: string;
  name: string;
}

/** A photo for the photo tool, and where it is among those going through it. */
type ToolPhoto = Pick<React.ComponentProps<typeof PhotoTool>, "src" | "size" | "initial" | "initialPreset" | "position" | "more">;

type Failure = { error: string; heldBy?: string; draftBy?: string };
type Saved = { photos: ListPhoto[]; marker: string; buildError: string | null };

const NOT_SENT = "That photo didn't send.";
const NOT_SAVED: Failure = { error: "That didn't save. Try again." };

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4";
const TILE = "relative block aspect-square w-full overflow-hidden rounded-md bg-muted";

/**
 * A list of a site's photos, in the list's order, and everything its owner
 * does to it (Epic 50). Which list is `list.address`: nothing here is true of
 * only one. Photos are chosen in `AddPhotos`. Each change is saved to the
 * site's draft as it is made, one after another, and shows at once; one that
 * is refused puts the page back to what the draft has. A `fixed` list keeps
 * its photos and their order.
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
  const [openId, setOpenId] = useState<string | null>(null);
  /** The browser's copy of a photo that just went in, by its path, so its tile doesn't go blank while the portal's loads. */
  const [local, setLocal] = useState<Record<string, string>>({});
  /** Photos with another on its way into their place, by id, each with the browser's copy of what is coming once there is one. */
  const [coming, setComing] = useState<Record<string, string | null>>({});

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
  const slot = slotFor(`${list.address}/photo/src`);
  const place: PhotoPlace = { shape, presets: PRESETS, floor: slot.floor };
  const verdictOn = (size: Size) => sizeVerdict(slot, size.width, size.height, false);
  /** Whether a photo of this size goes in: refused with a message, or the owner's word on a low resolution one, which `asked` says they have given. */
  const allow = async (size: Size, photo: Asked, asked = false): Promise<{ allowLowResolution: boolean } | null> => {
    const verdict = verdictOn(size);
    if (verdict.ok) return { allowLowResolution: false };
    if (!verdict.low) toast.error(verdict.message);
    return verdict.low && (asked || (await ask([photo]))) ? { allowLowResolution: true } : null;
  };

  /** The photo tool, on a photo on its way in. It stays up from one photo to the next, and while they are saved, until it is closed with null. */
  const [tool, setTool] = useState<(ToolPhoto & { saving?: boolean; answer: (result: PhotoToolResult | null) => void }) | null>(null);
  const frame = (photo: ToolPhoto) => new Promise<PhotoToolResult | null>((answer) => setTool({ ...photo, answer }));
  /** How the photos picked were framed, by key: where the tool starts if it is cancelled and Add is clicked again. */
  const framings = useRef(new Map<number, PhotoToolResult>());

  const attached = usePhotos({
    limit: list.max === null ? Infinity : list.max - photos.length,
    overLimit: `${list.label}: at most ${list.max} on this site`,
    keepRefused: true,
    check: (size) => {
      const verdict = verdictOn(size);
      return verdict.ok || verdict.low ? undefined : verdict.message;
    },
    onRefused: refused,
  });
  const [choosing, setChoosing] = useState(false);
  /** The photos chosen are being framed or saved. */
  const [adding, setAdding] = useState(false);
  const canAdd = !fixed && !blocked;
  const open = blocked ? undefined : photos.find((p) => p.id === openId);

  const pick = (files: File[]) => {
    if (!canAdd || open || adding || files.length === 0) return;
    begin();
    attached.add(files);
    setChoosing(true);
  };
  const stopChoosing = () => {
    attached.photos.forEach((p) => attached.drop(p.key));
    framings.current.clear();
    setChoosing(false);
  };

  /**
   * Takes the photos picked through the photo tool, one after another, and adds
   * them in one save. Cancel in the tool saves nothing and keeps them. The owner
   * is asked once about the small ones, and again only about one cut small. A
   * photo that didn't go in stays, with why.
   */
  const addChosen = async () => {
    const small = (size: Size) => !verdictOn(size).ok;
    const low = attached.ready.filter((p) => small(p.sent));
    const use = low.length === 0 || (await ask(low.map((p) => ({ url: p.url, name: p.file.name }))));
    if (!use) low.forEach((p) => attached.drop(p.key));
    const chosen = use ? attached.ready : attached.ready.filter((p) => !low.includes(p));
    if (chosen.length === 0) return;

    const cuts = [];
    for (const [i, { key, url, sent }] of chosen.entries()) {
      await photoReady(url);
      const was = framings.current.get(key);
      const result = await frame({
        src: url,
        size: sent,
        initial: was?.framing,
        initialPreset: was?.preset,
        position: chosen.length > 1 ? `${i + 1} of ${chosen.length}` : undefined,
        more: i + 1 < chosen.length,
      });
      if (!result) return;
      framings.current.set(key, result);
      // Cut while the owner is on the next one. What goes in, and the browser's picture of it.
      cuts.push(isWhole(result.crop) ? { key, url, answer: sent } : { key, url: result.preview ?? url, answer: cutPhoto(sent.id, result.crop) });
    }
    setTool((t) => t && { ...t, saving: true });
    const framed = await Promise.all(cuts.map(async (c) => ({ ...c, answer: await c.answer })));
    const left = new Map<number, { error: string; retry: boolean }>();
    const cut = framed.flatMap(({ key, url, answer }) => {
      if (!("refusal" in answer)) return [{ key, url, sent: answer }];
      left.set(key, { error: answer.refusal.error ?? NOT_SAVED.error, retry: true });
      refused(answer.refusal);
      return [];
    });
    const cutSmall = cut.filter((c) => small(c.sent) && !low.some((p) => p.key === c.key));
    const useCut = cutSmall.length === 0 || (await ask(cutSmall.map((c) => ({ url: c.url, name: chosen.find((p) => p.key === c.key)?.file.name ?? "" }))));
    const going = useCut ? cut : cut.filter((c) => !cutSmall.includes(c));
    if (going.length > 0) {
      const result = await write(() =>
        addPhotos({ siteId: site.id, list: list.address, photoIds: going.map((c) => c.sent.id), allowLowResolution: going.some((c) => small(c.sent)) }),
      );
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      const urls = result.added.flatMap(({ photoId, id }) => {
        const src = result.photos.find((p) => p.id === id)?.src;
        const url = going.find((c) => c.sent.id === photoId)?.url;
        return src && url ? [[src, url]] : [];
      });
      setLocal((all) => ({ ...all, ...Object.fromEntries(urls) }));
      for (const { photoId, error, retry } of result.leftOut) {
        const key = going.find((c) => c.sent.id === photoId)?.key;
        if (key !== undefined) left.set(key, { error, retry });
      }
    }
    attached.settle(chosen.flatMap((p) => (left.has(p.key) ? [{ ...p, ...left.get(p.key) }] : [])));
    // The tool and the modal close together.
    setTool(null);
    setChoosing(left.size > 0);
    if (left.size === 0) framings.current.clear();
  };

  const add = () => {
    setAdding(true);
    void addChosen().finally(() => {
      setTool(null);
      setAdding(false);
    });
  };

  // Photos dropped anywhere on the page. A file the page doesn't take must not open in place of the portal.
  const [over, setOver] = useState(false);
  const dropped = useRef(pick);
  useEffect(() => {
    dropped.current = pick;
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
      dropped.current(imageFiles(e.dataTransfer));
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

  const show = (id: string, url: string | null) => setComing((all) => ({ ...all, [id]: url }));
  /** One photo into another's place. Its tile and sheet show it is on its way until it is in, or was refused. */
  const swap = async (id: string, work: () => Promise<void>) => {
    show(id, null);
    await work().finally(() => setComing((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id))));
  };
  /** The browser's copy of a photo now in, kept for its tile. */
  const keep = (saved: Saved, id: string, url: string | null) => {
    const src = saved.photos.find((p) => p.id === id)?.src;
    if (src && url) setLocal((all) => ({ ...all, [src]: url }));
  };
  const picture = (photo: ListPhoto, size?: "large") => coming[photo.id] ?? local[photo.src] ?? photoSrc(site, photo.src, size);

  /** Shows the photo as the tool framed it at once, while the portal cuts it. */
  const adjust = async (photo: ListPhoto, { crop, preview }: PhotoToolResult, size: Size) => {
    begin();
    const turned = turnedSize(size, crop.turns);
    const cut = { width: Math.round(crop.width * turned.width), height: Math.round(crop.height * turned.height) };
    // A photo that was already under the size its place looks good at has had its yes.
    const allowed = await allow(cut, { url: preview ?? photoSrc(site, photo.src), name: photo.alt }, !verdictOn(size).ok);
    if (!allowed) return;
    show(photo.id, preview);
    const result = await write(() => adjustPhoto({ siteId: site.id, list: list.address, id: photo.id, crop, ...allowed }));
    if ("error" in result) toast.error(result.error);
    else keep(result, photo.id, preview);
  };

  /** The new photo shows in the place of the old from the moment it is picked. Cancel in the photo tool brings the old one back. */
  const replace = async (photo: ListPhoto, file: File) => {
    const fail = (refusal: { error?: string; heldBy?: string; draftBy?: string }) => {
      toast.error(refusal.error ?? `${NOT_SENT} Try again.`);
      refused(refusal);
    };
    begin();
    const picked = URL.createObjectURL(file);
    show(photo.id, picked);
    const [whole] = await Promise.all([uploadPhoto(file), photoReady(picked)]);
    if ("refusal" in whole) return fail(whole.refusal);
    const framed = await frame({ src: picked, size: whole });
    setTool(null);
    if (!framed) return;
    const url = isWhole(framed.crop) ? picked : (framed.preview ?? picked);
    show(photo.id, url);
    const answer = isWhole(framed.crop) ? whole : await cutPhoto(whole.id, framed.crop);
    if ("refusal" in answer) return fail(answer.refusal);
    const allowed = await allow(answer, { url, name: file.name });
    if (!allowed) return;
    const result = await write(() => replacePhoto({ siteId: site.id, list: list.address, id: photo.id, photoId: answer.id, ...allowed }));
    if ("error" in result) toast.error(result.error);
    else keep(result, photo.id, url);
  };

  // The question goes over the tool, which stays up behind it.
  const asking = (
    <>
      {tool ? <PhotoTool open {...place} {...tool} onCancel={() => tool.answer(null)} onDone={tool.answer} /> : null}
      {question ? <LowResolutionQuestion photos={question.photos} onAnswer={question.answer} /> : null}
    </>
  );
  const heading = `photos-${list.address.replaceAll("/", "-")}`;
  const image = (photo: ListPhoto) => (
    // eslint-disable-next-line @next/next/no-img-element -- Behind the session, already the size it shows at
    <img src={picture(photo)} alt={photo.alt} loading="lazy" draggable={false} className="pointer-events-none h-full w-full object-cover" />
  );
  const tile = (photo: ListPhoto) =>
    blocked ? (
      <div className={TILE}>{image(photo)}</div>
    ) : (
      <button type="button" className={`${TILE} cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} onClick={() => setOpenId(photo.id)}>
        {image(photo)}
      </button>
    );
  return (
    <section aria-labelledby={heading} className="space-y-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id={heading} className="font-heading text-[1.375rem] font-semibold leading-tight">
          {list.label}
        </h2>
        {canAdd ? (
          <Button onClick={() => setChoosing(true)}>
            <Plus className="h-4 w-4" />
            Add photos
          </Button>
        ) : null}
      </div>
      {/* Someone else's draft is in the notice above the photos already, with its Preview. */}
      {blocked ? null : <DraftRow />}
      <div className={over && canAdd && !choosing ? "rounded-md ring-2 ring-primary ring-offset-4" : undefined}>
        {fixed || blocked ? (
          <div className={GRID}>
            {photos.map((photo) => (
              <div key={photo.id}>{tile(photo)}</div>
            ))}
          </div>
        ) : (
          <SortableList
            layout="grid"
            className={GRID}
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
          src={picture(open, "large")}
          whole={photoSrc(site, open.src, "large")}
          place={place}
          altMax={altMax}
          busy={open.id in coming}
          onClose={() => setOpenId(null)}
          onType={begin}
          onDescribe={(alt) => describe(open.id, alt)}
          onAdjust={(result, size) => void swap(open.id, () => adjust(open, result, size))}
          onReplace={(file) => void swap(open.id, () => replace(open, file))}
          onRemove={fixed ? undefined : () => remove(open.id)}
        >
          {asking}
        </PhotoSheet>
      ) : choosing && canAdd ? (
        <AddPhotos attached={attached} count={photos.length} max={list.max} over={over} onFiles={pick} adding={adding} onAdd={add} onClose={stopChoosing}>
          {asking}
        </AddPhotos>
      ) : (
        asking
      )}
    </section>
  );
}

/** Asked once for a batch: these are under the size their place looks good at. Closing it leaves them out. */
function LowResolutionQuestion({ photos, onAnswer }: { photos: Asked[]; onAnswer: (use: boolean) => void }) {
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onAnswer(false))}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{photos.length === 1 ? "Use this low resolution photo?" : `Use ${photos.length} low resolution photos?`}</DialogTitle>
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
