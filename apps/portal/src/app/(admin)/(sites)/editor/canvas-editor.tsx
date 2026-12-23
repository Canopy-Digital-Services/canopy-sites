"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Crop as CropIcon, ImagePlus, Lightbulb, Loader2, Monitor, Plus, Send, Smartphone, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { fieldInfo, fieldLimit, shapeFor, type FieldInfo, type SpotShape } from "@canopy/site-contract";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addCanvasLine, framePhoto, refreshPendingChange, removeCanvasLine, saveCanvasEdits, sendQuickEdit } from "@/actions/site-editor";
import type { LineList } from "@/lib/site-tools/lines";
import { browserEditStorage, clearUnsavedEdits, keepUnsavedEdits, outdatedEdits, unsavedEdits } from "@/lib/unsaved-edits";
import { HelpRequestCard, type DraftedRequest } from "@/components/sites/help-request-card";
import { announceDraft, DRAFT_PUBLISHED } from "@/components/sites/draft-status";
import { SiteFrame } from "@/components/sites/site-frame";
import { uploadPhoto } from "@/components/sites/photo-attach";
import { PhotoTool, type PhotoToolResult } from "@/components/sites/photo-tool";
import type { Framing } from "@/lib/site-media/framing";
import { slotFor } from "@/lib/site-media/slots";
import { PHOTO_ACCEPT } from "@/lib/site-media/upload";
import { SITE_MOVED, useSiteHold } from "@/components/sites/site-hold";
import { sitePath, type LiveSite } from "@/lib/site-live";

export type CanvasPage = { path: string; title: string };
type AnnouncementDates = { id: string; startsOn: string; endsOn: string };
type Rect = { x: number; y: number; width: number; height: number };
type Edit = { address: string; value: string | null; /** The owner's yes to an image under its place's recommended size. */ allowLow?: boolean };
type ChatMessage = { id: number; role: "owner" | "assistant"; text: string; helpRequest?: DraftedRequest };

const DESKTOP_WIDTH = 1280;
const PHONE_WIDTH = 390;
const PANEL_WIDTH = 320;
/** Kinds the canvas edits in place; an image is swapped from its panel; every other marked field opens quick edit (PRD D37). */
const IN_PLACE = new Set(["text", "paragraph", "price"]);

interface Selected {
  address: string;
  /** Which of the field's appearances on the page was clicked (a price shows in two places). */
  index: number;
  original: string;
  value: string;
  rect: Rect;
  info: FieldInfo | null;
  limit?: number;
  mode: "edit" | "ask" | "image";
  /**
   * The image the owner picked for this field, shown in its place; `id` once the portal has it (`/site-photos`), and
   * the photo a save names. Framed in the photo tool, `id` is the framed photo and `whole` the photo as picked, which
   * the tool always opens on (ROADMAP E64).
   */
  picked?: { src: string | null; id?: string; whole?: { id: string; width: number; height: number; url: string }; framing?: Framing };
  /** The shape the site's guide declares for this photo's spot: the photo tool frames to it. None: no tool. */
  shape?: SpotShape;
  /** The picked image is under its place's recommended size: it is saved on the owner's yes. */
  low?: boolean;
  /**
   * A line on a list the canvas offers + and − on: the list, and the line's id, or null for a line the owner is
   * typing in that isn't saved yet (`before`: the line it goes in front of, none at the end).
   */
  line?: { list: LineList; id: string | null; before?: string };
  /** The owner asked to remove this line, and the panel asks first. */
  removing?: boolean;
}

/** The line of a list that a field's address is, when the canvas offers + and − on its list. */
function lineAt(lists: LineList[], address: string): { list: LineList; id: string } | null {
  for (const list of lists) {
    if (!address.startsWith(`${list.address}/`)) continue;
    const [id, key, ...rest] = address.slice(list.address.length + 1).split("/");
    if (!rest.length && key === list.key && list.ids.includes(id)) return { list, id };
  }
  return null;
}

/** A field with something in it that Done would save, or that is still on its way to being saved. */
const open = (s: Selected | null) => Boolean(s && (s.mode === "edit" || s.picked));

/** A picked file as the canvas shows it until the draft's build has it: small enough to hand to the frame. Null when the browser can't read it. */
async function previewOf(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/webp", 0.85);
  } catch {
    return null;
  }
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

const oneLine = (v: string) => v.replace(/\s+/g, " ").trim();

/** The count shows once a field is this close to its limit. */
const COUNT_FROM = 20;

/** Why an edit can't be saved yet, shown in the field's panel while Done is off. */
function problemOf(s: Selected): string | null {
  const length = oneLine(s.value).length;
  if (!length) return "This can't be empty.";
  if (s.limit && length > s.limit) {
    const over = length - s.limit;
    return `${over} character${over === 1 ? "" : "s"} too many`;
  }
  return null;
}

/**
 * The visual editor's canvas (PRD D35, D43, D47). The page's HTML comes from
 * /canvas, fetched here with the session, and shows in a sandboxed srcdoc
 * frame that loads the site's assets from where it is live; the bridge
 * inside it reports clicks on marked fields and asks to navigate, and edits
 * text in place. Saves go to the site's draft one at a time; Publish lives
 * on the preview page.
 */
export function CanvasEditor({
  siteId,
  live,
  pages,
  limits,
  shapes,
  lines,
  announcements,
}: {
  siteId: string;
  live: LiveSite;
  pages: CanvasPage[];
  limits: Record<string, number>;
  /** The photo spots' shapes the site's guide declares (ROADMAP E64). */
  shapes: Record<string, SpotShape>;
  /** The lists the canvas offers + and − on (`src/lib/site-tools/lines.ts`), as the draft has them. */
  lines: LineList[];
  announcements: AnnouncementDates[];
}) {
  const { refused, begin, marker, wrote } = useSiteHold();
  const wrapRef = useRef<HTMLDivElement>(null);
  // Two frames: the one on screen, and one a newer build of the same page loads into
  // behind it, so an update swaps in at the same place instead of reloading the page.
  const frames = useRef<Array<HTMLIFrameElement | null>>([null, null]);
  const [wrapWidth, setWrapWidth] = useState(1000);
  const [viewport, setViewport] = useState<"desktop" | "phone">("desktop");
  const [history, setHistory] = useState<{ stack: string[]; at: number }>({ stack: [pages[0]?.path ?? "/"], at: 0 });
  const path = history.stack[history.at];
  const [slots, setSlots] = useState<Array<{ html: string; key: number } | null>>([null, null]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  // "unsent": a save never reached the server (the portal restarted with a new
  // build under this page, or the connection dropped). The edits wait in the
  // browser (lib/unsaved-edits) and are saved once the page is reloaded.
  // "previewFailed": the change is saved, and the build that would show it failed; the
  // chrome's draft status says the same, with what to do.
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "updating" | "previewFailed" | "error" | "unsent">("idle");
  const [dates, setDates] = useState<{ startsOn: string; endsOn: string } | null>(null);
  const selectedRef = useRef<Selected | null>(null);
  const hashRef = useRef<string | null>(null);
  const activeRef = useRef(0);
  const pathRef = useRef(path);
  /** How many times `load` has run: a refresh in place gives way to a load that began after it. */
  const loads = useRef(0);
  const scrollYRef = useRef(0);
  const swapRef = useRef<{ slot: number; y: number; address?: string; index?: number; top?: number } | null>(null);
  const refreshWaitingRef = useRef(false);
  const slotKey = useRef(0);
  /** The frame the net loaded in place of one that was lost (`lost` below). */
  const putBackKey = useRef<number | null>(null);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const [lists, setLists] = useState(lines);
  const listsRef = useRef(lines);
  listsRef.current = lists;
  /** New lines put in the page, each under an address no entry has ("+" isn't in an id). */
  const newLines = useRef(0);

  selectedRef.current = selected;
  activeRef.current = active;
  pathRef.current = path;

  const post = useCallback((msg: Record<string, unknown>) => {
    frames.current[activeRef.current]?.contentWindow?.postMessage(msg, "*");
  }, []);

  const fetchPage = useCallback(
    async (target: string) => {
      const res = await fetch(`/canvas/${siteId}${encodePath(target)}`, { cache: "no-store" });
      if (!res.ok && res.status !== 404) throw new Error(String(res.status));
      return res.text();
    },
    [siteId],
  );

  /** Loads a page into the frame on screen: navigation, from the top. `putBack`: in place of a frame that was lost. */
  const load = useCallback(
    async (target: string, putBack = false) => {
      loads.current++;
      // A newer build loading behind the frame goes with its frame: the page loaded here is at that build too.
      const swap = swapRef.current;
      if (swap) {
        swapRef.current = null;
        setSaveState((s) => (s === "updating" ? "saved" : s));
        setSlots((s) => s.map((slot, i) => (i === swap.slot ? null : slot)));
      }
      setLoading(true);
      setLoadError(false);
      try {
        const html = await fetchPage(target);
        const at = activeRef.current;
        const key = ++slotKey.current;
        if (putBack) putBackKey.current = key;
        // The page starts at the top, and says where it is only once it scrolls: not where the one before it was.
        scrollYRef.current = 0;
        setSlots((s) => s.map((slot, i) => (i === at ? { html, key } : slot)));
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    },
    [fetchPage],
  );

  /**
   * Shows the newest build of the page without losing the owner's place: it
   * loads behind the frame on screen, scrolls to the same spot, reselects the
   * same field, and only then swaps in. Waits while the owner is typing in a field.
   */
  const refreshInPlace = useCallback(async () => {
    if (open(selectedRef.current)) {
      refreshWaitingRef.current = true;
      return;
    }
    refreshWaitingRef.current = false;
    const loaded = loads.current;
    try {
      // The page on screen now: a save, or its wait for the draft's build, may have begun on another.
      const html = await fetchPage(pathRef.current);
      // The canvas loaded a page while this one was fetched, at this build or a newer one: nothing is left to swap in.
      if (loads.current !== loaded) {
        setSaveState((s) => (s === "updating" ? "saved" : s));
        return;
      }
      const slot = 1 - activeRef.current;
      const s = selectedRef.current;
      swapRef.current = { slot, y: scrollYRef.current, address: s?.address, index: s?.index, top: s?.rect.y };
      setSlots((all) => all.map((x, i) => (i === slot ? { html, key: ++slotKey.current } : x)));
    } catch {
      setSaveState("error");
    }
  }, [fetchPage]);

  useEffect(() => {
    load(path);
  }, [path, load]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWrapWidth(el.clientWidth));
    observer.observe(el);
    setWrapWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  /** Closes the open field. A refresh held back while it was typed in runs now, unless `catchUp` is false: Done hands it to its save instead. */
  const close = useCallback(
    (restore: boolean, catchUp = true) => {
      if (restore) post({ type: "finish" });
      const s = selectedRef.current;
      // A new line put back is taken out of the page: there was nothing there before it.
      if (restore && s?.line && s.line.id === null) post({ type: "drop-line", address: s.address });
      if (restore && s?.picked) post({ type: "image", address: s.address, src: null });
      if (s?.picked?.whole) URL.revokeObjectURL(s.picked.whole.url);
      post({ type: "deselect" });
      // The ref follows the state only at the next render: cleared now, so the refresh below doesn't find the field still open and wait again.
      selectedRef.current = null;
      setSelected(null);
      setDates(null);
      if (catchUp && refreshWaitingRef.current) refreshInPlace();
    },
    [post, refreshInPlace],
  );

  /** Brings the canvas up to date once the draft's build has the change. */
  const reloadWhenBuilt = useCallback(
    async (changeSetId: string) => {
      setSaveState("updating");
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const r = await refreshPendingChange(changeSetId);
        if ("error" in r || r.status === "FAILED") {
          setSaveState("error");
          return;
        }
        if (r.buildStatus === "FAILED") {
          setSaveState("previewFailed");
          return;
        }
        if (r.status === "PREVIEWED") {
          announceDraft("changed");
          await refreshInPlace();
          return;
        }
      }
      setSaveState("idle");
    },
    [refreshInPlace],
  );

  /**
   * Sends edits to the draft: first any an earlier save couldn't send (20 a
   * call, the action's limit), then the new ones. Waiting edits the site no
   * longer accepts are dropped, so they can't hold back what was typed now.
   * Throws when the server can't be reached at all; `left` then holds what
   * had not been saved.
   */
  const send = useCallback(
    async (waiting: Edit[], edits: Edit[], left: { edits: Edit[] }) => {
      let last: Awaited<ReturnType<typeof saveCanvasEdits>> | null = null;
      let dropped: string | null = null;
      let savedAny = false;
      for (let i = 0; i < waiting.length; i += 20) {
        const batch = waiting.slice(i, i + 20);
        const r = await saveCanvasEdits({ siteId, edits: batch });
        if ("error" in r) {
          dropped = r.issues?.[0]?.message ?? r.error;
          left.edits = left.edits.filter((e) => !waiting.includes(e));
          break;
        }
        last = r;
        savedAny = true;
        left.edits = left.edits.filter((e) => !batch.includes(e));
      }
      if (edits.length) {
        last = await saveCanvasEdits({ siteId, edits, allowLowResolution: edits.some((e) => e.allowLow) });
        if (!("error" in last)) savedAny = true;
        left.edits = [];
      }
      return { last, dropped, savedAny };
    },
    [siteId],
  );

  const save = useCallback(
    (edits: Edit[], revert: () => void, { afterReload = false, catchUp = false, onLow }: { afterReload?: boolean; catchUp?: boolean; onLow?: () => void } = {}) => {
      setSaveState("saving");
      // The chain never rejects: one failed save must not stop every later one.
      saveChain.current = saveChain.current.then(async () => {
        const storage = browserEditStorage();
        const now = Date.now();
        const addresses = new Set(edits.map((e) => e.address));
        // Where the site stood when these were typed: edits kept in the browser are only sent while it still stands there.
        const stood = marker();
        const waiting = unsavedEdits(storage, siteId, now, stood).filter((e) => !addresses.has(e.address));
        const left = { edits: [...waiting, ...edits] };
        if (!left.edits.length) {
          setSaveState("idle");
          return;
        }
        let sent: Awaited<ReturnType<typeof send>>;
        try {
          sent = await send(waiting, edits, left);
        } catch {
          // Never reached the server's code. Keep the text on screen and the edits
          // in the browser; a reload gets a page the server will answer.
          clearUnsavedEdits(storage, siteId);
          const kept = keepUnsavedEdits(storage, siteId, left.edits, now, stood);
          setSaveState("unsent");
          toast.error(
            kept
              ? "Your changes aren't saving: this page is out of date. Reload it and they'll be saved."
              : "Your changes aren't saving: this page is out of date. Reload it, then make the change again.",
            { id: "unsent", duration: Infinity, action: { label: "Reload", onClick: () => window.location.reload() } },
          );
          return;
        }
        clearUnsavedEdits(storage, siteId);
        toast.dismiss("unsent");
        const { last, dropped, savedAny } = sent;
        if (savedAny) announceDraft("changed");
        if (dropped) toast.error(`Changes from before couldn't be saved: ${dropped}`);
        if (last && "error" in last && last.lowResolution && onLow) {
          // Not refused: the image waits, in its place on the canvas, for the owner's yes.
          setSaveState("idle");
          onLow();
          return;
        }
        if (last && "error" in last) {
          toast.error(last.issues?.[0]?.message ?? last.error);
          revert();
          setSaveState("error");
          // The site, or its draft, is someone else's (PRD D64): the page says whose, over the canvas.
          refused(last);
          return;
        }
        if (!last) {
          setSaveState("error");
          return;
        }
        setSaveState("saved");
        // The site moved, and this page moved it.
        wrote(last.marker);
        if (last.buildError) toast.error(last.buildError);
        if (afterReload) {
          const n = waiting.length;
          toast.success(n === 1 ? "Saved the change you made before the page reloaded." : `Saved the ${n} changes you made before the page reloaded.`);
          if (last.changeSetId) reloadWhenBuilt(last.changeSetId);
        } else if (catchUp) {
          // The refresh held back while the field was open would show a page without this change: the canvas waits for
          // the draft's build to have it. With no draft left, the site is as published, and the page it loads has it.
          refreshWaitingRef.current = false;
          if (last.changeSetId) reloadWhenBuilt(last.changeSetId);
          else refreshInPlace();
        }
      });
    },
    [refused, marker, refreshInPlace, reloadWhenBuilt, send, siteId, wrote],
  );

  /**
   * Adds or removes a line (`addCanvasLine`, `removeCanvasLine`), after any save already under way. The page shows the
   * change at once; `undo` puts it back when the save is refused, and the canvas loads again once the draft's build
   * has it. Not kept in the browser like a text edit: a line that didn't save says so, and is made again.
   */
  const saveLine = useCallback(
    (run: () => ReturnType<typeof addCanvasLine>, undo: () => void, then?: (lines: LineList[]) => void) => {
      setSaveState("saving");
      saveChain.current = saveChain.current.then(async () => {
        let r: Awaited<ReturnType<typeof addCanvasLine>>;
        try {
          r = await run();
        } catch {
          undo();
          setSaveState("error");
          toast.error("That change wasn't saved: this page is out of date. Reload it, then make the change again.", {
            duration: Infinity,
            action: { label: "Reload", onClick: () => window.location.reload() },
          });
          return;
        }
        if ("error" in r) {
          undo();
          toast.error(r.issues?.[0]?.message ?? r.error);
          setSaveState("error");
          refused(r);
          return;
        }
        listsRef.current = r.lines;
        setLists(r.lines);
        wrote(r.marker);
        announceDraft("changed");
        setSaveState("saved");
        if (r.buildError) toast.error(r.buildError);
        then?.(r.lines);
        if (r.changeSetId) reloadWhenBuilt(r.changeSetId);
        else refreshInPlace();
      });
    },
    [refused, refreshInPlace, reloadWhenBuilt, wrote],
  );

  // Edits a save couldn't send before this page was loaded: save them now.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const storage = browserEditStorage();
    // Someone has edited the site since these were typed (PRD D64): sending them would put old text over newer work.
    const outdated = outdatedEdits(storage, siteId, Date.now(), marker());
    if (outdated) {
      clearUnsavedEdits(storage, siteId);
      toast.error(
        outdated === 1
          ? "A change from before the page reloaded wasn't saved: the site has changed since."
          : `${outdated} changes from before the page reloaded weren't saved: the site has changed since.`,
        { duration: Infinity },
      );
      return;
    }
    if (unsavedEdits(storage, siteId, Date.now(), marker()).length) save([], () => {}, { afterReload: true });
  }, [marker, save, siteId]);

  /** Hands back what an open field held and hadn't saved, when the canvas is about to load again under it. */
  const handBack = useCallback(() => {
    const s = selectedRef.current;
    if (!s || s.mode !== "edit") return;
    const text = oneLine(s.value);
    if (!text || text === oneLine(s.original)) return;
    toast(`${s.info?.label ?? "Your change"} wasn't saved`, {
      description: text,
      duration: Infinity,
      action: { label: "Copy", onClick: () => void navigator.clipboard.writeText(text).catch(() => {}) },
    });
  }, []);

  // The site moved under this page with a field open (PRD D64): the canvas is about to load again.
  useEffect(() => {
    window.addEventListener(SITE_MOVED, handBack);
    return () => window.removeEventListener(SITE_MOVED, handBack);
  }, [handBack]);

  /**
   * A frame no longer shows the page it was given (`SiteFrame`): it has left for the live site, where nothing is
   * marked and nothing can be edited. The page is put back from the top, with any open field closed and what it
   * held handed back. A page put back that leaves again at once is leaving by itself (a redirect), and loading
   * it a third time would never end: the canvas says it couldn't be loaded.
   */
  const lost = useCallback(
    (key: number, soon: boolean) => {
      handBack();
      selectedRef.current = null;
      setSelected(null);
      setDates(null);
      // The page loads again at its newest build: all a refresh waiting for the field to close, or a swap under way, would have brought.
      refreshWaitingRef.current = false;
      if (swapRef.current) setSaveState((s) => (s === "updating" ? "saved" : s));
      if (soon && putBackKey.current === key) {
        swapRef.current = null;
        setSlots([null, null]);
        setLoadError(true);
        return;
      }
      setSlots((s) => s.map((slot) => (slot?.key === key ? null : slot)));
      load(path, true);
    },
    [handBack, load, path],
  );

  const announcementOf = useCallback(
    (address: string) => {
      const m = /^announcements\/([^/]+)\/message$/.exec(address);
      return m ? (announcements.find((a) => a.id === m[1]) ?? null) : null;
    },
    [announcements],
  );

  /**
   * Saves and closes the field being edited; false while Done is off (or nothing is being edited). `leaving`: the
   * owner is going to another page, which loads at the newest build.
   */
  const done = useCallback((leaving = false) => {
    const s = selectedRef.current;
    if (s?.mode === "image") {
      const picked = s.picked;
      if (!picked) {
        close(false, !leaving);
        return true;
      }
      // Still on its way to the portal.
      if (!picked.id) return false;
      const catchUp = true;
      if (leaving) refreshWaitingRef.current = false;
      close(false, false);
      save([{ address: s.address, value: `upload:${picked.id}`, allowLow: s.low }], () => post({ type: "image", address: s.address, src: null }), {
        catchUp,
        onLow: () => {
          // Another field was opened since: this image goes back, and says why.
          if (selectedRef.current) {
            post({ type: "image", address: s.address, src: null });
            toast.error("That image is low resolution and would look blurry there. It wasn't used.");
            return;
          }
          const again: Selected = { ...s, low: true };
          selectedRef.current = again;
          setSelected(again);
          post({ type: "select", address: s.address, index: s.index });
        },
      });
      return true;
    }
    if (!s || s.mode !== "edit" || problemOf(s)) return false;
    const text = oneLine(s.value);
    if (s.line && s.line.id === null) {
      // A new line: the tool layer makes its entry from the text, and the canvas loads again once the draft's build has it.
      const { list, before } = s.line;
      post({ type: "finish", value: text });
      refreshWaitingRef.current = false;
      close(false, false);
      saveLine(
        () => addCanvasLine({ siteId, list: list.address, text, before }),
        () => post({ type: "drop-line", address: s.address }),
        (lines) => {
          const id = lines.find((l) => l.address === list.address)?.ids.find((i) => !list.ids.includes(i));
          if (id) post({ type: "rename-line", from: s.address, to: `${list.address}/${id}/${list.key}` });
        },
      );
      return true;
    }
    const edits: Edit[] = [];
    if (text !== oneLine(s.original)) edits.push({ address: s.address, value: text });
    const announcement = announcementOf(s.address);
    if (announcement && dates) {
      const base = s.address.replace(/\/message$/, "");
      for (const key of ["startsOn", "endsOn"] as const) {
        if (dates[key] === announcement[key]) continue;
        if (dates[key]) edits.push({ address: `${base}/${key}`, value: dates[key] });
        else if (announcement[key]) edits.push({ address: `${base}/${key}`, value: null });
      }
    }
    post({ type: "finish", value: text });
    // A refresh held back while the field was open goes with the save, which runs it once the page has this change
    // (and leaves it waiting for the next field to close if the save fails). The page gone to loads before the draft's
    // build has this change and may show the field too: the save brings it up to date the same way.
    const catchUp = edits.length > 0 && (leaving || refreshWaitingRef.current);
    if (leaving) refreshWaitingRef.current = false;
    close(false, !catchUp && !leaving);
    if (edits.length) save(edits, () => post({ type: "patch", address: s.address, value: s.original }), { catchUp });
    return true;
  }, [announcementOf, close, dates, post, save, saveLine, siteId]);

  /**
   * The text the open field holds, as its page reports it. The ref takes it now, not at the next render: Enter, Done or
   * a click on another field can come before that render, and would save the text from keystrokes ago.
   */
  const typed = useCallback((address: string, value: string, rect?: Rect) => {
    const next = (s: Selected | null) => (s && s.address === address ? { ...s, value, rect: rect ?? s.rect } : s);
    selectedRef.current = next(selectedRef.current);
    setSelected(next);
  }, []);

  const doneRef = useRef(done);
  doneRef.current = done;

  /** The owner picked an image for the open field: it shows in the field's place at once, and goes to the portal. */
  const pick = useCallback(
    async (file: File) => {
      const s = selectedRef.current;
      if (!s || s.mode !== "image") return;
      const still = () => selectedRef.current?.address === s.address && selectedRef.current.mode === "image";
      const set = (picked: Selected["picked"]) => {
        if (!still()) return;
        const next: Selected = { ...(selectedRef.current as Selected), picked, low: false };
        selectedRef.current = next;
        setSelected(next);
      };
      const before = s.picked?.whole;
      if (before) URL.revokeObjectURL(before.url);
      set({ src: null });
      const sending = uploadPhoto(file);
      const src = await previewOf(file);
      if (src && still()) {
        post({ type: "image", address: s.address, src });
        set({ src });
      }
      const sent = await sending;
      if (!still()) return;
      if ("id" in sent) {
        set({ src, id: sent.id, whole: { id: sent.id, width: sent.width, height: sent.height, url: URL.createObjectURL(file) } });
        return;
      }
      post({ type: "image", address: s.address, src: null });
      set(undefined);
      toast.error(sent.refusal.error ?? "That image didn't upload. Try again.");
      refused(sent.refusal);
    },
    [post, refused],
  );

  // The photo tool (ROADMAP E64), over the canvas, for the picked photo of a spot with a declared shape.
  const [adjusting, setAdjusting] = useState(false);
  const framings = useRef(0);
  /** The owner framed the picked photo: it shows framed at once, and the portal cuts it from the whole photo. */
  const frame = useCallback(
    async (result: PhotoToolResult) => {
      setAdjusting(false);
      const s = selectedRef.current;
      const was = s?.picked;
      const whole = was?.whole;
      if (!s || s.mode !== "image" || !was || !whole) return;
      const seq = ++framings.current;
      // Only the newest framing of the same photo in the same open field may land.
      const still = () => seq === framings.current && selectedRef.current?.address === s.address && selectedRef.current.picked?.whole?.id === whole.id;
      const update = (picked: Partial<NonNullable<Selected["picked"]>>) => {
        if (!still()) return;
        const cur = selectedRef.current as Selected;
        const next: Selected = { ...cur, picked: { ...(cur.picked as NonNullable<Selected["picked"]>), ...picked }, low: false };
        selectedRef.current = next;
        setSelected(next);
      };
      update({ id: undefined, framing: result.framing, src: result.preview ?? was.src });
      if (result.preview) post({ type: "image", address: s.address, src: result.preview });
      const r = await framePhoto({ id: whole.id, crop: result.crop });
      if (!still()) return;
      if ("error" in r) {
        update({ id: was.id, framing: was.framing, src: was.src });
        post({ type: "image", address: s.address, src: was.src });
        toast.error(r.error);
        refused(r);
        return;
      }
      update({ id: r.photo.id });
    },
    [post, refused],
  );

  // The field panel, which shakes when the owner tries to leave a field Done can't save yet.
  const panelRef = useRef<HTMLDivElement>(null);
  const refuse = useCallback(() => {
    const el = panelRef.current;
    if (!el) return;
    el.classList.remove("refuse-shake");
    void el.offsetWidth; // restarts the animation when it's still running
    el.classList.add("refuse-shake");
  }, []);

  /**
   * Before going to another page (a link on the canvas, the page menu, Back or Forward): the field being edited
   * finishes as Done would, or stays open while Done is off, and the page stays (false). Quick Edit's panel closes.
   */
  const leave = useCallback(() => {
    const s = selectedRef.current;
    if (!s) return true;
    if (s.mode === "edit") {
      if (doneRef.current(true)) return true;
      refuse();
      return false;
    }
    // The page loads at the newest build: all a refresh held back while the field was typed in would bring.
    refreshWaitingRef.current = false;
    close(false, false);
    return true;
  }, [close, refuse]);

  const navigate = useCallback(
    (to: string) => {
      if (!leave()) return;
      const [, hash] = to.split("#");
      hashRef.current = hash ?? null;
      const next = sitePath(live, to);
      setHistory((h) => {
        if (h.stack[h.at] === next) {
          load(next);
          return h;
        }
        return { stack: [...h.stack.slice(0, h.at + 1), next], at: h.at + 1 };
      });
    },
    [leave, live, load],
  );

  /** Back (-1) or Forward (1) through the pages visited. */
  const go = useCallback(
    (step: number) => {
      if (leave()) setHistory((h) => ({ ...h, at: h.at + step }));
    },
    [leave],
  );

  const select = useCallback(
    (address: string, index: number, value: string, rect: Rect) => {
      // Opening a field is where an edit starts: the site is this person's from here (PRD D64).
      begin();
      const info = fieldInfo(address);
      const inPlace = Boolean(info && IN_PLACE.has(info.kind));
      const limit = fieldLimit(address, limits);
      const mode = inPlace ? "edit" : info?.kind === "image" ? "image" : "ask";
      const shape = mode === "image" ? shapeFor(shapes, address) : undefined;
      const line = mode === "edit" ? lineAt(listsRef.current, address) : null;
      const next: Selected = { address, index, original: value, value, rect, info, limit, mode, ...(shape ? { shape } : {}), ...(line ? { line } : {}) };
      // Set now, not at the next render: a newer build about to swap in must see this field open ("restored" below).
      selectedRef.current = next;
      setSelected(next);
      const announcement = announcementOf(address);
      setDates(announcement ? { startsOn: announcement.startsOn, endsOn: announcement.endsOn } : null);
      post({ type: "select", address, index });
      if (inPlace) post({ type: "edit", address, limit });
    },
    [announcementOf, begin, limits, post, shapes],
  );

  /** The new line asked for, until the page has put it in ("line-added"). */
  const pendingLine = useRef<{ temp: string; list: LineList; before?: string } | null>(null);

  /** + on a line: the line finishes as Done would, and a new one opens below it in the page, for the owner to type. */
  const addLineBelow = useCallback(() => {
    const s = selectedRef.current;
    if (!s?.line || s.line.id === null) return;
    const { list, id } = s.line;
    if (list.ids.length >= list.max) return;
    const at = { address: s.address, index: s.index };
    if (!doneRef.current()) {
      refuse();
      return;
    }
    const temp = `${list.address}/+new-${++newLines.current}/${list.key}`;
    pendingLine.current = { temp, list, before: list.ids[list.ids.indexOf(id) + 1] };
    post({ type: "add-line", list: list.address, after: at.address, index: at.index, temp });
  }, [post, refuse]);

  /** − on a line, once the panel has asked: it leaves the page at once, and the draft. */
  const removeLineNow = useCallback(() => {
    const s = selectedRef.current;
    if (!s?.line || s.line.id === null) return;
    const { list, id } = s.line;
    post({ type: "finish" });
    refreshWaitingRef.current = false;
    close(false, false);
    post({ type: "hide-line", list: list.address, address: s.address });
    saveLine(
      () => removeCanvasLine({ siteId, entry: `${list.address}/${id}` }),
      () => post({ type: "show-line", address: s.address }),
    );
  }, [close, post, saveLine, siteId]);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const m = e.data as { source?: string; type?: string; [k: string]: unknown };
      if (!m || m.source !== "canopy-canvas") return;
      // The frame loading behind: restore the owner's place in it, then swap it in.
      const swap = swapRef.current;
      if (swap && e.source === frames.current[swap.slot]?.contentWindow) {
        if (m.type === "ready") {
          frames.current[swap.slot]?.contentWindow?.postMessage({ type: "restore", y: swap.y, address: swap.address, index: swap.index, top: swap.top }, "*");
        } else if (m.type === "restored") {
          swapRef.current = null;
          // A field opened or closed while it loaded. One being typed in keeps the frame it is typed in, and the
          // newer build waits for it to close; after any other change, the build loads again to restore the field open now.
          const now = selectedRef.current;
          if (open(now)) refreshWaitingRef.current = true;
          else if (now?.address !== swap.address || now?.index !== swap.index) refreshInPlace();
          else {
            setActive(swap.slot);
            setLoadError(false);
            setSaveState("saved");
            if (m.rect) setSelected((s) => (s ? { ...s, rect: m.rect as Rect } : s));
          }
        }
        return;
      }
      if (e.source !== frames.current[activeRef.current]?.contentWindow) return;
      switch (m.type) {
        case "ready":
          if (hashRef.current) post({ type: "scroll-hash", hash: hashRef.current });
          hashRef.current = null;
          break;
        case "line-added": {
          const p = pendingLine.current;
          if (!p || p.temp !== m.address) break;
          pendingLine.current = null;
          begin();
          // The new line is its list's: it takes the label and limit its other lines have.
          const sample = `${p.list.address}/${p.list.ids[0]}/${p.list.key}`;
          const limit = fieldLimit(sample, limits);
          const next: Selected = {
            address: p.temp,
            index: 0,
            original: "",
            value: "",
            rect: m.rect as Rect,
            info: fieldInfo(sample),
            limit,
            mode: "edit",
            line: { list: p.list, id: null, before: p.before },
          };
          selectedRef.current = next;
          setSelected(next);
          setDates(null);
          post({ type: "edit", address: p.temp, limit });
          break;
        }
        case "select":
          // A new line on its way to the draft has no address yet to edit.
          if (String(m.address).includes("/+new-")) break;
          // Another field clicked while one is being edited: that one finishes as Done would, or stays open while Done is off.
          if (open(selectedRef.current) && !doneRef.current()) {
            refuse();
            break;
          }
          select(String(m.address), Number(m.index) || 0, String(m.value ?? ""), m.rect as Rect);
          break;
        case "scroll":
          scrollYRef.current = Number(m.y) || 0;
          break;
        case "input":
          typed(String(m.address), String(m.value ?? ""), m.rect as Rect);
          break;
        case "rect":
          setSelected((s) => (s ? { ...s, rect: m.rect as Rect } : s));
          break;
        case "commit":
          // Enter in the field, or the answer to Done's ask: it carries what the field holds (no text when the page has no field open).
          if (typeof m.value === "string") typed(String(m.address), m.value);
          if (selectedRef.current?.mode === "edit" && !doneRef.current()) refuse();
          break;
        case "cancel":
        case "deselect":
          close(true);
          break;
        case "navigate":
          navigate(String(m.path));
          break;
        case "external":
          toast("That link goes to another site.");
          break;
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [begin, close, limits, navigate, post, refreshInPlace, refuse, select, typed]);

  useEffect(() => {
    const refresh = () => refreshInPlace();
    window.addEventListener(DRAFT_PUBLISHED, refresh);
    return () => window.removeEventListener(DRAFT_PUBLISHED, refresh);
  }, [refreshInPlace]);

  // Desktop shows the site at full width, scaled to fit; phone at its real size.
  const frameWidth = viewport === "desktop" ? DESKTOP_WIDTH : PHONE_WIDTH;
  const scale = viewport === "desktop" ? Math.min(1, wrapWidth / DESKTOP_WIDTH) : 1;
  const frameLeft = viewport === "desktop" ? 0 : Math.max(0, (wrapWidth - PHONE_WIDTH) / 2);
  const canvasHeight = 720;

  let panelStyle: React.CSSProperties | undefined;
  if (selected) {
    const left = Math.min(Math.max(8, frameLeft + selected.rect.x * scale), Math.max(8, wrapWidth - PANEL_WIDTH - 8));
    const bottom = (selected.rect.y + selected.rect.height) * scale;
    const below = bottom < canvasHeight * 0.55;
    panelStyle = below ? { left, top: bottom + 10 } : { left, top: selected.rect.y * scale - 10, transform: "translateY(-100%)" };
  }
  const current = pages.find((p) => p.path === path);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2">
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Back" disabled={history.at === 0} onClick={() => go(-1)}>
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Back</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Forward"
                disabled={history.at >= history.stack.length - 1}
                onClick={() => go(1)}
              >
                <ArrowRight className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Forward</TooltipContent>
          </Tooltip>
          <Select value={current ? current.path : ""} onValueChange={navigate}>
            <SelectTrigger size="sm" className="w-56" aria-label="Page">
              <SelectValue placeholder={path} />
            </SelectTrigger>
            <SelectContent>
              {pages.map((p) => (
                <SelectItem key={p.path} value={p.path}>
                  {p.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          {saveState === "saving" ? (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving
            </span>
          ) : saveState === "updating" ? (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Updating preview
            </span>
          ) : saveState === "saved" ? (
            <span className="text-sm text-muted-foreground">Saved</span>
          ) : saveState === "previewFailed" ? (
            <span className="text-sm text-destructive">Preview failed</span>
          ) : saveState === "error" ? (
            <span className="text-sm text-destructive">Not saved</span>
          ) : saveState === "unsent" ? (
            <span className="flex items-center gap-2 text-sm text-destructive">
              Not saved
              <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                Reload to save
              </Button>
            </span>
          ) : null}
          <ToggleGroup
            type="single"
            value={viewport}
            // Pressing the pressed button would clear the choice; the canvas always has a width.
            onValueChange={(v) => v && setViewport(v as "desktop" | "phone")}
            aria-label="Viewport"
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <ToggleGroupItem value="desktop" aria-label="Desktop" className="px-1.5">
                  <Monitor className="h-4 w-4" />
                </ToggleGroupItem>
              </TooltipTrigger>
              <TooltipContent>Desktop</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <ToggleGroupItem value="phone" aria-label="Phone" className="px-1.5">
                  <Smartphone className="h-4 w-4" />
                </ToggleGroupItem>
              </TooltipTrigger>
              <TooltipContent>Phone</TooltipContent>
            </Tooltip>
          </ToggleGroup>
        </div>
      </div>

      <div ref={wrapRef} className="relative w-full overflow-hidden rounded-lg border bg-muted" style={{ height: canvasHeight }}>
        {slots.map((slot, i) =>
          slot ? (
            <SiteFrame
              key={slot.key}
              ref={(el) => {
                frames.current[i] = el;
              }}
              html={slot.html}
              onLost={(soon) => lost(slot.key, soon)}
              sandbox="allow-scripts"
              title={i === active ? "Your site in the editor" : "Updating"}
              aria-hidden={i === active ? undefined : true}
              tabIndex={i === active ? undefined : -1}
              className="absolute top-0 origin-top-left border-0 bg-white"
              style={{
                left: frameLeft,
                width: frameWidth,
                height: canvasHeight / scale,
                transform: `scale(${scale})`,
                visibility: i === active ? "visible" : "hidden",
                pointerEvents: i === active ? "auto" : "none",
              }}
            />
          ) : null,
        )}
        {loading ? (
          <div className="absolute right-3 top-3 flex items-center gap-2 rounded-md bg-card px-2 py-1 text-sm text-muted-foreground shadow-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading
          </div>
        ) : null}
        {loadError ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-sm text-muted-foreground">This page couldn&apos;t be loaded.</p>
          </div>
        ) : null}
        {selected && panelStyle ? (
          <FieldPanel
            key={selected.address}
            ref={panelRef}
            style={panelStyle}
            selected={selected}
            dates={dates}
            onDates={setDates}
            // A field open on the page is asked for its text, and answers with a commit: a click here can arrive before the
            // page's last keystroke does.
            onDone={() => (selected.mode === "edit" ? post({ type: "commit" }) : done())}
            onPick={pick}
            onAdjust={() => setAdjusting(true)}
            onCancel={() => close(true)}
            onAsk={() => {
              post({ type: "finish" });
              setSelected({ ...selected, value: selected.original, mode: "ask" });
            }}
            onChanged={reloadWhenBuilt}
            onAddLine={addLineBelow}
            onRemoving={(removing) => setSelected((s) => (s ? { ...s, removing } : s))}
            onRemoveLine={removeLineNow}
          />
        ) : null}
        {selected?.shape && selected.picked?.whole ? (
          <PhotoTool
            open={adjusting}
            src={selected.picked.whole.url}
            shape={selected.shape}
            size={selected.picked.whole}
            floor={slotFor(selected.address).floor}
            initial={selected.picked.framing}
            onCancel={() => setAdjusting(false)}
            onDone={frame}
          />
        ) : null}
      </div>
    </div>
  );
}

function FieldPanel({
  ref,
  style,
  selected,
  dates,
  onDates,
  onDone,
  onPick,
  onAdjust,
  onCancel,
  onAsk,
  onChanged,
  onAddLine,
  onRemoving,
  onRemoveLine,
}: {
  ref: React.Ref<HTMLDivElement>;
  style: React.CSSProperties;
  selected: Selected;
  dates: { startsOn: string; endsOn: string } | null;
  onDates: (d: { startsOn: string; endsOn: string }) => void;
  onDone: () => void;
  onPick: (file: File) => void;
  onAdjust: () => void;
  onCancel: () => void;
  onAsk: () => void;
  onChanged: (changeSetId: string) => void;
  onAddLine: () => void;
  onRemoving: (removing: boolean) => void;
  onRemoveLine: () => void;
}) {
  const label = selected.info?.label ?? "This part of your site";
  const length = oneLine(selected.value).length;
  const problem = problemOf(selected);
  // A new line starts empty: Done waits for its text without calling the empty line a problem.
  const fresh = selected.line?.id === null && !length;
  const fileInput = useRef<HTMLInputElement>(null);
  const note = fresh ? null : (problem ?? (selected.limit && length >= selected.limit - COUNT_FROM ? `${length} of ${selected.limit} characters` : null));
  return (
    <div
      ref={ref}
      className="absolute z-10 space-y-3 rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg"
      style={{ ...style, width: PANEL_WIDTH }}
      onAnimationEnd={(e) => {
        if (e.animationName === "refuse-shake") e.currentTarget.classList.remove("refuse-shake");
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-heading text-sm">{label}</h3>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close" className="-mr-2 -mt-1" onClick={onCancel}>
              <X className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
      </div>
      {selected.mode === "edit" ? (
        <>
          <p aria-live="polite" className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"} hidden={!note}>
            {note}
          </p>
          {dates ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="canvas-starts">Starts</Label>
                <Input id="canvas-starts" type="date" value={dates.startsOn} onChange={(e) => onDates({ ...dates, startsOn: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="canvas-ends">Ends</Label>
                <Input id="canvas-ends" type="date" value={dates.endsOn} onChange={(e) => onDates({ ...dates, endsOn: e.target.value })} />
              </div>
            </div>
          ) : null}
          {selected.line && selected.line.id !== null ? (
            selected.removing ? (
              <div className="flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
                <p className="text-sm">Remove this line?</p>
                <div className="flex items-center gap-1">
                  <Button variant="link" size="sm" className="text-destructive" onClick={onRemoveLine}>
                    Remove
                  </Button>
                  <Button size="sm" onClick={() => onRemoving(false)}>
                    Keep it
                  </Button>
                </div>
              </div>
            ) : (
              <LineButtons list={selected.line.list} onAdd={onAddLine} onRemove={() => onRemoving(true)} />
            )
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" className="-ml-2" onClick={onAsk}>
              <Lightbulb className="h-4 w-4" />
              Quick Edit
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onCancel}>
                Cancel
              </Button>
              <Button size="sm" disabled={Boolean(problem)} onClick={onDone}>
                Done
              </Button>
            </div>
          </div>
        </>
      ) : selected.mode === "image" ? (
        <>
          <input
            ref={fileInput}
            type="file"
            accept={PHOTO_ACCEPT}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              // The same file picked again is a change too.
              e.target.value = "";
              if (file) onPick(file);
            }}
          />
          {selected.low ? <p className="text-xs text-amber-700">This image is low resolution and will look blurry here.</p> : null}
          {selected.picked && selected.shape ? (
            <div className="-ml-2 flex gap-1">
              <Button variant="ghost" size="sm" disabled={!selected.picked.whole} onClick={() => fileInput.current?.click()}>
                <ImagePlus className="h-4 w-4" />
                Choose another
              </Button>
              <Button variant="ghost" size="sm" disabled={!selected.picked.whole} onClick={onAdjust}>
                <CropIcon className="h-4 w-4" />
                Adjust
              </Button>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            {selected.picked && selected.shape ? (
              <span />
            ) : selected.picked ? (
              <Button variant="ghost" size="sm" className="-ml-2" disabled={!selected.picked.id} onClick={() => fileInput.current?.click()}>
                <ImagePlus className="h-4 w-4" />
                Choose another
              </Button>
            ) : (
              <Button variant="ghost" size="sm" className="-ml-2" onClick={onAsk}>
                <Lightbulb className="h-4 w-4" />
                Quick Edit
              </Button>
            )}
            {selected.picked ? (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={onCancel}>
                  Cancel
                </Button>
                <Button size="sm" disabled={!selected.picked.id} onClick={onDone}>
                  {selected.picked.id ? null : <Loader2 className="h-4 w-4 animate-spin" />}
                  {selected.low ? "Use it anyway" : "Done"}
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => fileInput.current?.click()}>
                <ImagePlus className="h-4 w-4" />
                Replace
              </Button>
            )}
          </div>
        </>
      ) : (
        <ScopedQuickEdit selected={selected} onChanged={onChanged} />
      )}
    </div>
  );
}

/** + and − for a line on a list (`src/lib/site-tools/lines.ts`); each says why it is off when it is. */
function LineButtons({ list, onAdd, onRemove }: { list: LineList; onAdd: () => void; onRemove: () => void }) {
  const full = list.ids.length >= list.max;
  const last = list.ids.length <= 1;
  const add = (
    <Button variant="ghost" size="sm" disabled={full} onClick={onAdd}>
      <Plus className="h-4 w-4" />
      Add a line
    </Button>
  );
  const remove = (
    <Button variant="ghost" size="sm" disabled={last} onClick={onRemove}>
      <Trash2 className="h-4 w-4" />
      Remove line
    </Button>
  );
  // A disabled button gets no pointer events: its tooltip hangs on a span round it.
  const off = (button: React.ReactNode, why: string) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0}>{button}</span>
      </TooltipTrigger>
      <TooltipContent>{why}</TooltipContent>
    </Tooltip>
  );
  return (
    <div className="-ml-2 flex gap-1">
      {full ? off(add, `This list holds up to ${list.max} lines.`) : add}
      {last ? off(remove, "A list keeps at least one line.") : remove}
    </div>
  );
}

/** Quick edit, opened from one field on the canvas (PRD D37). */
function ScopedQuickEdit({ selected, onChanged }: { selected: Selected; onChanged: (changeSetId: string) => void }) {
  const { refused } = useSiteHold();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const lastRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // The box follows the end of the chat, except that a reply is never cut off at its start: a request card under
  // it can be taller than the box, and the reply is what says what the card is for.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
    const list = listRef.current;
    const last = lastRef.current;
    if (busy || !list || !last || messages[messages.length - 1]?.role !== "assistant") return;
    const above = last.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (above < 0) list.scrollTop += above;
  }, [messages, busy]);

  async function send() {
    const message = draft.trim();
    if (!message || busy) return;
    setMessages((m) => [...m, { id: ++seq.current, role: "owner", text: message }]);
    setDraft("");
    setBusy(true);
    const result = await sendQuickEdit({
      conversationId,
      message,
      scope: { address: selected.address, label: selected.info?.label ?? "", value: selected.original },
    });
    setBusy(false);
    if ("error" in result) {
      setMessages((m) => [...m, { id: ++seq.current, role: "assistant", text: result.error }]);
      refused(result);
      return;
    }
    setConversationId(result.conversationId);
    setMessages((m) => [...m, { id: ++seq.current, role: "assistant", text: result.reply, helpRequest: result.helpRequest ?? undefined }]);
    if (result.changeSetId) {
      announceDraft("changed");
      onChanged(result.changeSetId);
    }
  }

  return (
    <div className="space-y-3">
      {messages.length ? (
        <div ref={listRef} className="max-h-56 space-y-2 overflow-y-auto">
          {messages.map((m, i) => (
            <div
              key={m.id}
              ref={i === messages.length - 1 ? lastRef : undefined}
              className={m.role === "owner" ? "flex justify-end" : "flex flex-col items-start gap-2"}
            >
              <p
                className={
                  m.role === "owner"
                    ? "max-w-[90%] whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                    : "max-w-[90%] whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm"
                }
              >
                {m.text}
              </p>
              {m.helpRequest ? <HelpRequestCard request={m.helpRequest} /> : null}
            </div>
          ))}
          {busy ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Working on it
            </div>
          ) : null}
          <div ref={endRef} />
        </div>
      ) : null}
      <form
        className="flex items-end gap-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="What would you like to change?"
          maxLength={2000}
          rows={1}
          autoFocus
          className="min-h-8 py-1 leading-[1.375rem] md:leading-[1.375rem]"
          aria-label="What would you like to change?"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="submit" size="icon" aria-label="Send" disabled={busy || !draft.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Send</TooltipContent>
        </Tooltip>
      </form>
    </div>
  );
}
