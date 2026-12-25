"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CanvasList } from "@/lib/site-tools/lists";

export type Rect = { x: number; y: number; width: number; height: number };

/** The item of a marked list the owner points at or taps, as the page reports it (the bridge's "item"). */
export interface PageItem {
  list: string;
  id: string;
  /** Every item's id, in the page's order. */
  ids: string[];
  /** Its first text, which names it. */
  name: string;
  /** Items stand side by side. */
  row: boolean;
  rect: Rect;
  /** The last item's place, which a new one follows. */
  last: Rect;
}

const EDGE = 4;
/** The height of a control, and the room its row takes. */
const SIZE = 36;
const NAME_MAX = 40;

/**
 * What an owner does to a list on the canvas (PRD D71): move or remove the item they are on, and add one after the
 * last. A control that can't do anything (the first item's way back, removing at the list's fewest, adding at its
 * most) isn't shown. + is filled, since it stands alone on whatever the site's colors are.
 */
export function ItemControls({
  item,
  list,
  place,
  width,
  onMove,
  onRemove,
  onAdd,
}: {
  item: PageItem;
  list: CanvasList;
  /** Where a spot on the page falls on the canvas. */
  place: (x: number, y: number) => { left: number; top: number };
  /** The canvas's width. */
  width: number;
  /** The item to stand before; null for the end. */
  onMove: (before: string | null) => void;
  onRemove: () => void;
  onAdd: () => void;
}) {
  const at = item.ids.indexOf(item.id);
  const count = item.ids.length;
  const [Back, On] = item.row ? [ArrowLeft, ArrowRight] : [ArrowUp, ArrowDown];
  const name = item.name.length > NAME_MAX ? `${item.name.slice(0, NAME_MAX).trimEnd()}…` : item.name;
  const canRemove = count > list.min;
  const corner = place(item.rect.x + item.rect.width, item.rect.y);
  const foot = place(item.rect.x, item.rect.y + item.rect.height).top;
  const end = item.row
    ? place(item.last.x + item.last.width, item.last.y + item.last.height / 2)
    : place(item.last.x + item.last.width / 2, item.last.y + item.last.height);
  // An item taller than the canvas keeps its controls in view.
  const top = Math.max(corner.top + EDGE, Math.min(EDGE, foot - SIZE - EDGE));

  return (
    <>
      {count > 1 || canRemove ? (
        <div
          className="absolute z-[5] flex rounded-md border bg-popover p-0.5 shadow-md"
          style={{ top, right: Math.max(EDGE, width - corner.left + EDGE) }}
        >
          {at > 0 ? <Control label="Move back" icon={Back} onClick={() => onMove(item.ids[at - 1])} /> : null}
          {at < count - 1 ? <Control label="Move forward" icon={On} onClick={() => onMove(item.ids[at + 2] ?? null)} /> : null}
          {canRemove ? (
            <ConfirmDialog
              title={name ? `Remove ${name}?` : "Remove this?"}
              destructive
              onConfirm={onRemove}
              trigger={
                <span>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label="Remove">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Remove</TooltipContent>
                  </Tooltip>
                </span>
              }
            />
          ) : null}
        </div>
      ) : null}
      {list.max === null || count < list.max ? (
        <div
          className="absolute z-[5] rounded-md shadow-md ring-2 ring-background"
          style={{ top: end.top, left: Math.min(Math.max(end.left, SIZE / 2 + EDGE), width - SIZE / 2 - EDGE), transform: "translate(-50%, -50%)" }}
        >
          <Control label="Add" icon={Plus} variant="default" onClick={onAdd} />
        </div>
      ) : null}
    </>
  );
}

function Control({
  label,
  icon: Icon,
  variant = "ghost",
  onClick,
}: {
  label: string;
  icon: typeof Plus;
  variant?: "default" | "ghost";
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant={variant} size="icon-sm" aria-label={label} onClick={onClick}>
          <Icon className="h-4 w-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
