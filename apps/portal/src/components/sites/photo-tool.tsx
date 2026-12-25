"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Loader2, Minus, Plus, RotateCw } from "lucide-react";
import type { SpotShape } from "@canopy/site-contract";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CENTERED, clampFraming, cropOf, longEdge, maxZoom, ratioOf, type Crop, type Framing, type FrameShape, type Size, type Turns } from "@/lib/site-media/framing";
import { cn } from "@/lib/utils";

/**
 * The photo tool (ROADMAP E64): the owner moves and zooms a photo inside a frame the shape of its spot, and can
 * turn it a quarter turn, as a profile picture is set. Phone first: a full-screen sheet there, a dialog over the
 * page on a desktop. The photo is the control (drag, pinch, scroll); under it, in thumb reach, a quarter turn, a
 * zoom slider (also the keyboard's way to zoom), Cancel and Done.
 *
 * What it can't do is the point: the photo always covers the frame, and the zoom stops where the part kept would
 * fall under the spot's floor. It sends numbers, never pixels (`framing.ts`); the server cuts the photo.
 */

export interface PhotoToolResult {
  framing: Framing;
  /** Which of `presets` it was framed in. */
  preset: number;
  crop: Crop;
  /** The framed photo from the browser's copy, to show in its place until the server's is built. Null if it couldn't be drawn. */
  preview: string | null;
}

/** Room round the frame, so a corner of it can be seen and the photo past it dragged. */
const MARGIN = 20;
const DIM = "rgba(0, 0, 0, 0.6)";
const PREVIEW_EDGE = 1600;

/** What a photo's place asks of it. */
export interface PhotoPlace {
  /** The shape the place shows it in. Left out where it has none, with `presets` in its place. */
  shape?: SpotShape;
  /** Shapes for the owner to pick from; the tool opens on the first. */
  presets?: ReadonlyArray<{ label: string; shape: FrameShape }>;
  /** The spot's floor, on the long edge (`slots.ts`). */
  floor: number;
}

export function PhotoTool({
  open,
  src,
  shape,
  presets,
  size,
  floor,
  initial,
  initialPreset,
  position,
  more,
  saving,
  onCancel,
  onDone,
}: PhotoPlace & {
  open: boolean;
  /** The whole photo, as the browser has it. */
  src: string;
  /** The whole photo as the server keeps it: the floor is measured on it. */
  size: Size;
  initial?: Framing;
  initialPreset?: number;
  /** Where this photo is among those being framed one after another, "2 of 5". */
  position?: string;
  /** Another photo comes after this one. */
  more?: boolean;
  /** What was framed is being saved: the tool stays up, and still, until it is closed. */
  saving?: boolean;
  onCancel: () => void;
  onDone: (result: PhotoToolResult) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next || saving ? null : onCancel())}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="flex h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-[min(760px,90dvh)] sm:w-[min(960px,92vw)] sm:max-w-none sm:rounded-lg sm:border"
      >
        <DialogTitle className="sr-only">Adjust photo</DialogTitle>
        {open ? <Stage key={src} src={src} shape={shape} presets={presets} size={size} floor={floor} initial={initial} initialPreset={initialPreset} position={position} more={more} saving={saving} onCancel={onCancel} onDone={onDone} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Stage({
  src,
  shape,
  presets,
  size,
  floor,
  initial,
  initialPreset = 0,
  position,
  more,
  saving,
  onCancel,
  onDone,
}: PhotoPlace & {
  src: string;
  size: Size;
  initial?: Framing;
  initialPreset?: number;
  position?: string;
  more?: boolean;
  saving?: boolean;
  onCancel: () => void;
  onDone: (result: PhotoToolResult) => void;
}) {
  const [preset, setPreset] = useState(initialPreset);
  const frameShape: FrameShape = shape ?? presets?.[preset]?.shape ?? null;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(() => {
    // One the browser has ready (`photoReady`) shows from the first frame.
    const img = new Image();
    img.src = src;
    return img.complete && img.naturalWidth > 0 ? img : null;
  });
  const [failed, setFailed] = useState(false);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [framing, setFraming] = useState<Framing>(() => {
    const f = initial ?? CENTERED;
    const r = ratioOf(size, frameShape, f.turns);
    return clampFraming(size, r, f, maxZoom(size, r, f.turns, floor));
  });
  const { turns } = framing;
  const ratio = useMemo(() => ratioOf(size, frameShape, turns), [size, frameShape, turns]);
  // Pointer moves land faster than renders: each works from the framing the last one left.
  const framingRef = useRef(framing);
  const apply = useCallback(
    (next: (f: Framing) => Framing, to: FrameShape = frameShape) => {
      const n = next(framingRef.current);
      const r = ratioOf(size, to, n.turns);
      const clamped = clampFraming(size, r, n, maxZoom(size, r, n.turns, floor));
      framingRef.current = clamped;
      setFraming(clamped);
    },
    [floor, frameShape, size],
  );
  const zoomMax = maxZoom(size, ratio, framing.turns, floor);

  useEffect(() => {
    let live = true;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => live && setImage(img);
    img.onerror = () => live && setFailed(true);
    img.src = src;
    return () => {
      live = false;
    };
  }, [src]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    setBox({ width: el.clientWidth, height: el.clientHeight });
    const ro = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The frame on screen: the spot's shape, as large as the stage allows.
  const frame = useMemo(() => {
    const room = { width: Math.max(0, box.width - 2 * MARGIN), height: Math.max(0, box.height - 2 * MARGIN) };
    const width = room.width / room.height > ratio ? room.height * ratio : room.width;
    return { x: (box.width - width) / 2, y: (box.height - width / ratio) / 2, width, height: width / ratio };
  }, [box, ratio]);

  /** Screen pixels per pixel of the browser's photo, at the current framing. */
  const scaleOf = useCallback(
    (f: Framing, img: HTMLImageElement) => {
      const t = f.turns % 2 ? img.naturalHeight : img.naturalWidth;
      return frame.width / (cropOf({ width: img.naturalWidth, height: img.naturalHeight }, ratio, f).width * t);
    },
    [frame.width, ratio],
  );

  // Drawn on a canvas: the photo turned and placed, the world outside the frame dimmed, the frame, and a phone's part.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !box.width) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const iw = image.naturalWidth;
    const ih = image.naturalHeight;
    const t = framing.turns % 2 ? { width: ih, height: iw } : { width: iw, height: ih };
    const crop = cropOf({ width: iw, height: ih }, ratio, framing);
    const s = frame.width / (crop.width * t.width);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    ctx.save();
    ctx.translate(frame.x, frame.y);
    ctx.scale(s, s);
    ctx.translate(-crop.x * t.width, -crop.y * t.height);
    ctx.translate(t.width / 2, t.height / 2);
    ctx.rotate((framing.turns * Math.PI) / 2);
    ctx.drawImage(image, -iw / 2, -ih / 2);
    ctx.restore();

    const outline = (path: CanvasPath, r: typeof frame, round: boolean) => {
      if (round) path.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2);
      else path.rect(r.x, r.y, r.width, r.height);
    };
    ctx.fillStyle = DIM;
    ctx.beginPath();
    ctx.rect(0, 0, box.width, box.height);
    outline(ctx, frame, shape?.round ?? false);
    ctx.fill("evenodd");
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    outline(ctx, frame, shape?.round ?? false);
    ctx.stroke();
    if (shape?.phone) {
      // The part a phone shows: the same height, centered (the guide's rule for a spot with two shapes).
      const w = frame.height * (shape.phone.w / shape.phone.h);
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(frame.x + (frame.width - w) / 2, frame.y, w, frame.height);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [box, framing, frame, image, ratio, shape]);

  // Drag with one finger or the mouse, pinch with two.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const map = pointers.current;
    const was = map.get(e.pointerId);
    if (!was || !image) return;
    const before = [...map.values()];
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = [...map.values()];
    const mid = (ps: Array<{ x: number; y: number }>) => ({ x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length });
    const m0 = mid(before);
    const m1 = mid(after);
    const spread = (ps: Array<{ x: number; y: number }>) => (ps.length < 2 ? 0 : Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y));
    const d0 = spread(before);
    const d1 = spread(after);
    apply((f) => {
      const s = scaleOf(f, image);
      const t = f.turns % 2 ? { width: image.naturalHeight, height: image.naturalWidth } : { width: image.naturalWidth, height: image.naturalHeight };
      const moved = { ...f, cx: f.cx - (m1.x - m0.x) / (s * t.width), cy: f.cy - (m1.y - m0.y) / (s * t.height) };
      return d0 > 0 && d1 > 0 ? { ...moved, zoom: moved.zoom * (d1 / d0) } : moved;
    });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
  };

  // Scroll to zoom: a listener of our own, since React's wheel listener can't stop the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      apply((f) => ({ ...f, zoom: f.zoom * Math.exp(-e.deltaY * 0.0015) }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [apply]);

  // The keyboard: arrows move the photo, + and - zoom it.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 0.03 / framing.zoom;
    const keys: Record<string, (f: Framing) => Framing> = {
      ArrowLeft: (f) => ({ ...f, cx: f.cx - step }),
      ArrowRight: (f) => ({ ...f, cx: f.cx + step }),
      ArrowUp: (f) => ({ ...f, cy: f.cy - step }),
      ArrowDown: (f) => ({ ...f, cy: f.cy + step }),
      "+": (f) => ({ ...f, zoom: f.zoom * 1.1 }),
      "=": (f) => ({ ...f, zoom: f.zoom * 1.1 }),
      "-": (f) => ({ ...f, zoom: f.zoom / 1.1 }),
    };
    const change = keys[e.key];
    if (!change) return;
    e.preventDefault();
    apply(change);
  };

  // A quarter turn re-fits the photo: whole and centered in the frame again.
  const turn = () => apply((f) => ({ ...CENTERED, turns: ((f.turns + 1) % 4) as Turns }));

  // Another shape shows as much of the photo as it holds, round the same middle.
  const reshape = (value: string) => {
    // The one that is on, pressed again, stays on.
    if (!value || !presets) return;
    setPreset(Number(value));
    apply((f) => ({ ...f, zoom: 1 }), presets[Number(value)].shape);
  };

  // The slider runs on a log scale, so each step looks the same size.
  const canZoom = zoomMax > 1.001;
  const sliderValue = canZoom ? Math.round((Math.log(framing.zoom) / Math.log(zoomMax)) * 100) : 0;

  const done = () => {
    const f = framingRef.current;
    const crop = cropOf(size, ratio, f);
    onDone({ framing: f, preset, crop, preview: image ? previewOf(image, f, ratio) : null });
  };

  return (
    <>
      <div inert={saving} className="flex min-h-0 flex-1 flex-col bg-foreground sm:flex-row">
        <div ref={stageRef} className="relative min-h-0 min-w-0 flex-1">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="img"
            aria-label="The photo in its frame. Drag or use the arrow keys to move it."
            className="absolute inset-0 h-full w-full cursor-grab touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
          />
          {failed ? <p className="absolute inset-0 flex items-center justify-center text-sm text-background">This photo couldn&apos;t be shown.</p> : null}
        </div>
        {presets && !shape ? (
          // Beside the photo where there is width for it, and under it on a phone.
          <div className="flex justify-center bg-background pt-4 border-t sm:items-center sm:border-t-0 sm:bg-black/60 sm:px-4 sm:pt-0">
            <ToggleGroup type="single" aria-label="Shape" className="sm:flex-col" value={String(preset)} onValueChange={reshape}>
              {presets.map((p, i) => (
                <Tooltip key={p.label}>
                  <TooltipTrigger asChild>
                    {/* A shape that would leave less of this photo than its place needs isn't one it can take. */}
                    <ToggleGroupItem value={String(i)} aria-label={p.label} className="size-11 px-0 disabled:opacity-40" disabled={p.shape !== null && longEdge(size, ratioOf(size, p.shape, framing.turns), framing.turns) < floor}>
                      <ShapeIcon ratio={ratioOf(size, p.shape, framing.turns)} picture={p.shape === null} />
                    </ToggleGroupItem>
                  </TooltipTrigger>
                  <TooltipContent side="left">{p.label}</TooltipContent>
                </Tooltip>
              ))}
            </ToggleGroup>
          </div>
        ) : null}
      </div>
      <div className={cn("space-y-4 border-t bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4", presets && !shape && "max-sm:border-t-0")}>
        {position ? <p className="text-center text-sm text-muted-foreground">{position}</p> : null}
        <div inert={saving} className="mx-auto flex max-w-md items-center gap-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" className="size-11 shrink-0 rounded-full" aria-label="Turn a quarter turn" onClick={turn}>
                <RotateCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Turn a quarter turn</TooltipContent>
          </Tooltip>
          <Minus aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={sliderValue}
            disabled={!canZoom}
            aria-label="Zoom"
            className="h-11 min-w-0 flex-1 accent-primary disabled:opacity-50"
            onChange={(e) => {
              const z = Math.exp((Number(e.target.value) / 100) * Math.log(zoomMax));
              apply((f) => ({ ...f, zoom: z }));
            }}
          />
          <Plus aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
        </div>
        <div className="mx-auto flex max-w-md gap-3">
          <Button variant="outline" className="h-11 flex-1" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button className="h-11 flex-1" disabled={!image || saving} onClick={done}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : null}
            {more ? "Next" : "Done"}
          </Button>
        </div>
      </div>
    </>
  );
}

/** Has the browser get a photo ready, so the tool can swap to it without a blank frame between. One it can't read is the tool's to report. */
export const photoReady = (src: string) => {
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => {});
};

/** A shape as an outline in its own proportions, with a picture in it for the photo's own. */
function ShapeIcon({ ratio, picture }: { ratio: number; picture: boolean }) {
  const w = 20 * Math.min(1, ratio);
  const h = 20 / Math.max(1, ratio);
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden className="size-5">
      <rect x={12 - w / 2} y={12 - h / 2} width={w} height={h} rx={2} />
      {picture ? <path d={`M${12 - w / 2} ${12 + h / 4} L${12 - w / 8} ${12 - h / 8} L${12 + w / 4} ${12 + h / 2}`} strokeLinejoin="round" /> : null}
    </svg>
  );
}

/** The framed photo, drawn from the browser's copy at up to PREVIEW_EDGE on its long side. */
function previewOf(image: HTMLImageElement, f: Framing, ratio: number): string | null {
  try {
    const iw = image.naturalWidth;
    const ih = image.naturalHeight;
    const t = f.turns % 2 ? { width: ih, height: iw } : { width: iw, height: ih };
    const crop = cropOf({ width: iw, height: ih }, ratio, f);
    const cw = crop.width * t.width;
    const ch = crop.height * t.height;
    const scale = Math.min(1, PREVIEW_EDGE / Math.max(cw, ch));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(cw * scale));
    canvas.height = Math.max(1, Math.round(ch * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.scale(scale, scale);
    ctx.translate(-crop.x * t.width, -crop.y * t.height);
    ctx.translate(t.width / 2, t.height / 2);
    ctx.rotate((f.turns * Math.PI) / 2);
    ctx.drawImage(image, -iw / 2, -ih / 2);
    return canvas.toDataURL("image/webp", 0.85);
  } catch {
    return null;
  }
}
