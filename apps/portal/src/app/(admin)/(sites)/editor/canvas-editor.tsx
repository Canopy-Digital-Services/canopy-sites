"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Crop as CropIcon, ImagePlus, Lightbulb, Loader2, Monitor, Send, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { fieldInfo, fieldLimit, shapeFor, type FieldInfo, type SpotShape } from "@canopy/site-contract";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addListItem, framePhoto, moveListItem, refreshPendingChange, removeListItem, saveCanvasEdits, sendQuickEdit } from "@/actions/site-editor";
import { browserEditStorage, clearUnsavedEdits, keepUnsavedEdits, outdatedEdits, unsavedEdits } from "@/lib/unsaved-edits";
import { HelpRequestCard, type DraftedRequest } from "@/components/sites/help-request-card";
import { announceDraft, DRAFT_PUBLISHED } from "@/components/sites/draft-status";
import { SiteFrame } from "@/components/sites/site-frame";
import { PhotoInput, uploadPhoto } from "@/components/sites/photo-attach";
import { PhotoTool, type PhotoToolResult } from "@/components/sites/photo-tool";
import type { Framing } from "@/lib/site-media/framing";
import { slotFor } from "@/lib/site-media/slots";
import { SITE_MOVED, useSiteHold } from "@/components/sites/site-hold";
import { sitePath, type LiveSite } from "@/lib/site-live";
import type { CanvasList } from "@/lib/site-tools/lists";
import { ItemControls, type PageItem, type Rect } from "./item-controls";

export type CanvasPage = { path: string; title: string };
type AnnouncementDates = { id: string; startsOn: string; endsOn: string };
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
  /** A field of an item being added: `last` when nothing else in it still has to be filled in, `needed` once the owner tried to finish without it. */
  fresh?: { last: boolean; needed: boolean };
}

/** An item the owner is adding to a list (PRD D71): on the page under an id of its own until it is saved. */
interface NewItem {
  list: string;
  id: string;
  fields: CanvasList["fields"];
  /** What is filled in so far, by address inside the item; a photo by its staged id. */
  values: Record<string, string>;
  /** The field the owner has to fill in before the item can be finished. */
  needed?: string;
  allowLow?: boolean;
  /** Its photo was refused as low resolution: the field asks. */
  askLow?: boolean;
}

const addressOfItem = (n: NewItem) => `${n.list}/${n.id}`;
/** What a new item's id starts with until it is saved. */
const NEW_ID = "canopy-new-item-";
const missingIn = (n: NewItem) => n.fields.find((f) => f.required && !n.values[f.key]);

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
  // A new item's field starts empty: that is only a problem once the item can't be finished without it.
  if (!length) return s.fresh && !s.fresh.needed ? null : "This can't be empty.";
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
  lists,
  announcements,
}: {
  siteId: string;
  live: LiveSite;
  pages: CanvasPage[];
  limits: Record<string, number>;
  /** The photo spots' shapes the site's guide declares (ROADMAP E64). */
  shapes: Record<string, SpotShape>;
  /** The lists an owner may add to, take from, and reorder, by address (`src/lib/site-tools/lists.ts`). */
  lists: Record<string, CanvasList>;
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
  /** The item of a list the owner is on, which its controls go by. */
  const [item, setItem] = useState<PageItem | null>(null);
  const itemRef = useRef<PageItem | null>(null);
  const newItem = useRef<NewItem | null>(null);
  const newItems = useRef(0);
  /** The page the newest one was added on. */
  const pageOfItem = useRef("");
  /** Counts changes to lists: the page shows each at once, so a build from before the newest is never swapped in over it. */
  const listChanges = useRef(0);
  /** The draft whose build the canvas last waited for. */
  const waitingFor = useRef<string | null>(null);

  selectedRef.current = selected;
  activeRef.current = active;
  itemRef.current = item;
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
    if (open(selectedRef.current) || newItem.current) {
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
      if (restore && newItem.current) {
        newItem.current = null;
        post({ type: "drop-item" });
      }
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
      waitingFor.current = changeSetId;
      const over = () => {
        waitingFor.current = null;
      };
      const change = listChanges.current;
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const r = await refreshPendingChange(changeSetId);
        // A list changed since: that change waits for the build that has them both.
        if (change !== listChanges.current) return;
        if ("error" in r || r.status === "FAILED") {
          over();
          setSaveState("error");
          return;
        }
        if (r.buildStatus === "FAILED") {
          over();
          setSaveState("previewFailed");
          return;
        }
        if (r.status === "PREVIEWED") {
          over();
          announceDraft("changed");
          await refreshInPlace();
          return;
        }
      }
      over();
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
   * Saves a change to a list, after any save under way. The page shows it already; when it is refused, the page loads
   * again as the draft has it, unless `onRefused` takes the refusal.
   */
  const saveList = useCallback(
    <T extends Awaited<ReturnType<typeof moveListItem>>>(
      run: () => Promise<T>,
      { onSaved, onRefused }: { onSaved?: (r: Exclude<T, { error: string }>) => void; onRefused?: (r: Extract<T, { error: string }>) => void } = {},
    ) => {
      const change = ++listChanges.current;
      setSaveState("saving");
      saveChain.current = saveChain.current.then(async () => {
        let r: T;
        try {
          r = await run();
        } catch {
          setSaveState("error");
          toast.error("That change wasn't saved: this page is out of date. Reload it, then make the change again.", {
            duration: Infinity,
            action: { label: "Reload", onClick: () => window.location.reload() },
          });
          return;
        }
        if ("error" in r) {
          setSaveState("error");
          if (!r.lowResolution) toast.error(r.issues?.[0]?.message ?? r.error);
          refused(r);
          onRefused?.(r as Extract<T, { error: string }>);
          if (change !== listChanges.current) return;
          if (waitingFor.current) reloadWhenBuilt(waitingFor.current);
          else if (!onRefused) refreshInPlace();
          return;
        }
        wrote(r.marker);
        announceDraft("changed");
        setSaveState("saved");
        if (r.buildError) toast.error(r.buildError);
        onSaved?.(r as Exclude<T, { error: string }>);
        if (change !== listChanges.current) return;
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
    const n = newItem.current;
    if (!s || (s.mode !== "edit" && !n)) return;
    const typed = s.mode === "edit" ? oneLine(s.value) : "";
    // A new item goes whole: everything typed in it comes back.
    const before = n?.fields.filter((f) => f.kind === "text" && `${addressOfItem(n)}/${f.key}` !== s.address).map((f) => n.values[f.key]) ?? [];
    const text = [...before, typed].filter(Boolean).join("\n");
    if (!text || (!n && text === oneLine(s.original))) return;
    toast(`${n ? "Your new item" : (s.info?.label ?? "Your change")} wasn't saved`, {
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
      newItem.current = null;
      setItem(null);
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

  /** Lets the page put the cursor in a field: a browser refuses a frame that takes focus while it is elsewhere. */
  const focusPage = useCallback(() => frames.current[activeRef.current]?.focus({ preventScroll: true }), []);

  const openNewField = useCallback(
    (n: NewItem, key: string) => {
      focusPage();
      post({ type: "open-field", address: `${addressOfItem(n)}/${key}` });
    },
    [focusPage, post],
  );

  /** Keeps what the open field of the new item holds with the item; false while it can't be. */
  const keepNewField = useCallback(() => {
    const s = selectedRef.current;
    const n = newItem.current;
    if (!s || !n) return false;
    const key = s.address.slice(addressOfItem(n).length + 1);
    if (s.mode === "image") {
      if (s.picked && !s.picked.id) return false;
      if (s.picked?.id) {
        n.values[key] = s.picked.id;
        n.allowLow = s.low;
      }
      return true;
    }
    const text = oneLine(s.value);
    if (text && problemOf(s)) return false;
    if (text) n.values[key] = text;
    else delete n.values[key];
    post({ type: "finish", value: text });
    return true;
  }, [post]);

  /**
   * Finishes the new item: saved once it has what every item in its list has, and gone if nothing was put in it.
   * Otherwise its next empty field opens. False while the item stays open, except on `next` (Enter or Next), where
   * going on to that field is what the owner asked for.
   */
  const finishItem = useCallback(
    (next: boolean) => {
      const s = selectedRef.current;
      const n = newItem.current;
      if (!s || !n || !keepNewField()) return false;
      if (!Object.keys(n.values).length) {
        close(true);
        return true;
      }
      const missing = missingIn(n);
      if (missing) {
        const here = s.address === `${addressOfItem(n)}/${missing.key}`;
        n.needed = !next || here ? missing.key : undefined;
        openNewField(n, missing.key);
        return next && !here;
      }
      newItem.current = null;
      refreshWaitingRef.current = false;
      close(false, false);
      saveList(() => addListItem({ siteId, list: n.list, values: n.values, allowLowResolution: n.allowLow }), {
        onSaved: (r) => post({ type: "keep-item", from: addressOfItem(n), to: `${n.list}/${r.id}` }),
        onRefused: (r) => {
          // Back open as it was, so nothing typed is lost; a low resolution photo asks on its own field.
          if (selectedRef.current || newItem.current || pageOfItem.current !== pathRef.current) {
            post({ type: "drop-item" });
            const text = n.fields.flatMap((f) => (f.kind === "text" && n.values[f.key] ? [n.values[f.key]] : [])).join("\n");
            toast("Your new item wasn't saved", {
              description: text,
              duration: Infinity,
              action: { label: "Copy", onClick: () => void navigator.clipboard.writeText(text).catch(() => {}) },
            });
            return;
          }
          newItem.current = n;
          const photo = r.lowResolution ? n.fields.find((f) => f.kind === "image" && n.values[f.key]) : undefined;
          n.askLow = Boolean(photo);
          openNewField(n, (photo ?? n.fields.find((f) => n.values[f.key]) ?? n.fields[0]).key);
        },
      });
      return true;
    },
    [close, keepNewField, openNewField, post, saveList, siteId],
  );

  /**
   * Saves and closes the field being edited; false while Done is off (or nothing is being edited). `leaving`: the
   * owner is going to another page, which loads at the newest build. `next`: the owner pressed Enter or Next, which
   * in a new item goes on to what it still needs.
   */
  const done = useCallback((leaving = false, next = false) => {
    if (newItem.current) return finishItem(next);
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
  }, [announcementOf, close, dates, finishItem, post, save]);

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
    if (s.mode === "edit" || newItem.current) {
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
      const n = newItem.current;
      const key = n ? address.slice(addressOfItem(n).length + 1) : "";
      const fresh = n
        ? { last: !n.fields.some((f) => f.required && f.key !== key && !n.values[f.key]), needed: n.needed === key }
        : undefined;
      if (n) n.needed = undefined;
      const next: Selected = { address, index, original: value, value, rect, info, limit, mode, ...(shape ? { shape } : {}), ...(fresh ? { fresh } : {}) };
      if (n?.askLow && mode === "image") {
        n.askLow = false;
        // The photo already picked, asked about again: the tool opens on one picked here, so it isn't offered.
        Object.assign(next, { low: true, picked: { src: null, id: n.values[key] }, shape: undefined });
      }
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

  /** Before a list changes: an open field finishes as Done would, or stays open while it can't, and the list with it. */
  const ready = useCallback(() => {
    if ((open(selectedRef.current) || newItem.current) && !doneRef.current()) {
      refuse();
      return false;
    }
    if (selectedRef.current) close(false, false);
    begin();
    return true;
  }, [begin, close, refuse]);

  const moveItem = useCallback(
    (at: PageItem, before: string | null) => {
      if (!ready()) return;
      post({ type: "move-item", list: at.list, id: at.id, before });
      saveList(() => moveListItem({ siteId, list: at.list, id: at.id, before }));
    },
    [post, ready, saveList, siteId],
  );

  const removeItem = useCallback(
    (at: PageItem) => {
      if (!ready()) return;
      post({ type: "remove-item", list: at.list, id: at.id });
      setItem(null);
      saveList(() => removeListItem({ siteId, list: at.list, id: at.id }));
    },
    [post, ready, saveList, siteId],
  );

  /** + on a list: an empty item opens on the page after the last. One the canvas can't fill in is asked for in Quick Edit. */
  const addItem = useCallback(
    (at: PageItem) => {
      if (!ready()) return;
      const { fields, ask } = lists[at.list];
      if (ask) {
        const next: Selected = { address: at.list, index: 0, original: "", value: "", rect: at.last, info: { kind: "text", label: "Add to this list" }, mode: "ask" };
        selectedRef.current = next;
        setSelected(next);
        return;
      }
      const n: NewItem = { list: at.list, id: `${NEW_ID}${++newItems.current}`, fields, values: {} };
      newItem.current = n;
      pageOfItem.current = pathRef.current;
      focusPage();
      post({ type: "add-item", list: n.list, id: n.id, prompts: Object.fromEntries(fields.map((f) => [f.key, f.label])) });
    },
    [focusPage, lists, post, ready],
  );

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const m = e.data as { source?: string; type?: string; [k: string]: unknown };
      if (!m || m.source !== "canopy-canvas") return;
      // The frame loading behind: restore the owner's place in it, then swap it in.
      const swap = swapRef.current;
      if (swap && e.source === frames.current[swap.slot]?.contentWindow) {
        if (m.type === "ready") {
          frames.current[swap.slot]?.contentWindow?.postMessage({ type: "restore", y: swap.y, address: swap.address, index: swap.index, top: swap.top, item: itemRef.current }, "*");
        } else if (m.type === "restored") {
          swapRef.current = null;
          // A field opened or closed while it loaded. One being typed in keeps the frame it is typed in, and the
          // newer build waits for it to close; after any other change, the build loads again to restore the field open now.
          const now = selectedRef.current;
          if (open(now) || newItem.current) refreshWaitingRef.current = true;
          else if (now?.address !== swap.address || now?.index !== swap.index) refreshInPlace();
          else {
            setActive(swap.slot);
            setLoadError(false);
            setSaveState("saved");
            setItem((m.item as PageItem | null) ?? null);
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
        case "item":
          setItem((m.item as PageItem | null) ?? null);
          break;
        case "away":
          if (!doneRef.current()) refuse();
          break;
        case "select": {
          const address = String(m.address);
          const n = newItem.current;
          if (n && address.startsWith(`${addressOfItem(n)}/`)) {
            // Another field of the new item: what the open one holds is kept with the item.
            if (!n.fields.some((f) => address === `${addressOfItem(n)}/${f.key}`)) break;
            if (selectedRef.current && !keepNewField()) refuse();
            else select(address, Number(m.index) || 0, String(m.value ?? ""), m.rect as Rect);
            break;
          }
          // An item on its way to the draft has no address there yet.
          if (address.includes(`/${NEW_ID}`)) break;
          // Another field clicked while one is being edited: that one finishes as Done would, or stays open while Done is off.
          if (open(selectedRef.current) && !doneRef.current()) {
            refuse();
            break;
          }
          select(address, Number(m.index) || 0, String(m.value ?? ""), m.rect as Rect);
          break;
        }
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
          if (selectedRef.current?.mode === "edit" && !doneRef.current(false, true)) refuse();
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
  }, [close, keepNewField, navigate, post, refreshInPlace, refuse, select, typed]);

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
  const itemList = item && !newItem.current ? lists[item.list] : undefined;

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

      <div ref={wrapRef} className="relative w-full overflow-hidden rounded-lg border bg-muted" style={{ height: canvasHeight }}
        // A tap ends with the finger leaving: only a mouse has gone elsewhere.
        onPointerLeave={(e) => e.pointerType === "mouse" && setItem(null)}
      >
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
        {item && itemList ? (
          <ItemControls
            item={item}
            list={itemList}
            place={(x, y) => ({ left: frameLeft + x * scale, top: y * scale })}
            width={wrapWidth}
            onMove={(before) => moveItem(item, before)}
            onRemove={() => removeItem(item)}
            onAdd={() => addItem(item)}
          />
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
            onDone={() => (selected.mode === "edit" ? post({ type: "commit" }) : done(false, true))}
            onPick={pick}
            onAdjust={() => setAdjusting(true)}
            onCancel={() => close(true)}
            onAsk={() => {
              post({ type: "finish" });
              setSelected({ ...selected, value: selected.original, mode: "ask" });
            }}
            onChanged={reloadWhenBuilt}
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
}) {
  const label = selected.info?.label ?? "This part of your site";
  const length = oneLine(selected.value).length;
  const problem = problemOf(selected);
  const finish = selected.fresh && !selected.fresh.last ? "Next" : "Done";
  const fileInput = useRef<HTMLInputElement>(null);
  const note = problem ?? (selected.limit && length >= selected.limit - COUNT_FROM ? `${length} of ${selected.limit} characters` : null);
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
          <div className="flex items-center justify-between gap-2">
            {selected.fresh ? (
              <span />
            ) : (
              <Button variant="ghost" size="sm" className="-ml-2" onClick={onAsk}>
                <Lightbulb className="h-4 w-4" />
                Quick Edit
              </Button>
            )}
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onCancel}>
                Cancel
              </Button>
              {selected.fresh && !length ? null : (
                <Button size="sm" disabled={Boolean(problem)} onClick={onDone}>
                  {finish}
                </Button>
              )}
            </div>
          </div>
        </>
      ) : selected.mode === "image" ? (
        <>
          <PhotoInput ref={fileInput} onFiles={([file]) => onPick(file)} />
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
            ) : selected.fresh ? (
              <span />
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
                  {selected.low ? "Use it anyway" : finish}
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => fileInput.current?.click()}>
                <ImagePlus className="h-4 w-4" />
                {selected.fresh ? "Choose photo" : "Replace"}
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
