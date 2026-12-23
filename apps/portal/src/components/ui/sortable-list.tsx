"use client";

import { ReactNode, useId } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SortableItemRenderProps<T extends { id: string } = { id: string }> {
  /** The item data being rendered */
  item: T;
  /** Props to spread on the drag handle element */
  dragHandleProps: {
    ref: (element: HTMLElement | null) => void;
    "aria-label": string;
    className: string;
  };
  /**
   * For an item dragged from anywhere on it that has things to press inside:
   * spread these on the item, and `dragHandleProps` on the handle it shows.
   */
  dragAnywhereProps: React.HTMLAttributes<HTMLElement>;
  /** Whether this item is currently being dragged */
  isDragging: boolean;
  /** Additional className for the item wrapper */
  itemClassName?: string;
}

export interface SortableListProps<T extends { id: string }> {
  /** Array of items with stable `id` properties */
  items: T[];
  /** Called when items are reordered with the new array of IDs */
  onReorder: (ids: string[]) => void;
  /** Render function for each item */
  renderItem: (props: SortableItemRenderProps<T>) => ReactNode;
  /** Optional className for the list container */
  className?: string;
  /** Optional className for each item wrapper */
  itemClassName?: string;
  /**
   * `grid` moves items in both directions, for a list laid out by `className`
   * as a grid. An item then moves once a mouse has dragged it a little or a
   * finger has rested on it, so a click or a tap still presses what is under
   * it and a swipe still scrolls the page. Its handle moves it at once.
   */
  layout?: "list" | "grid";
  /** Shown ahead of the items, in the same container, and never dragged. */
  leading?: ReactNode;
}

/** A finger on a handle: marked by `dragHandleProps`, so it is told from a finger on the rest of the item. */
class HandleSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: ({ nativeEvent }: React.PointerEvent) =>
        nativeEvent.isPrimary && nativeEvent.pointerType !== "mouse" && nativeEvent.target instanceof Element && nativeEvent.target.closest("[data-drag-handle]") !== null,
    },
  ];
}

interface SortableItemProps<T extends { id: string }> {
  id: string;
  item: T;
  renderItem: (props: SortableItemRenderProps<T>) => ReactNode;
  itemClassName?: string;
}

function SortableItem<T extends { id: string }>({
  id,
  item,
  renderItem,
  itemClassName,
}: SortableItemProps<T>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    // Over the items it passes.
    ...(isDragging ? { position: "relative" as const, zIndex: 1 } : {}),
  };

  return (
    <div ref={setNodeRef} style={style} className={itemClassName}>
      {renderItem({
        item,
        dragHandleProps: {
          ref: setActivatorNodeRef,
          "aria-label": "Drag to reorder",
          className: "cursor-grab active:cursor-grabbing",
          ...{ "data-drag-handle": "" },
          ...attributes,
          ...listeners,
        },
        dragAnywhereProps: { ...listeners },
        isDragging,
        itemClassName,
      })}
    </div>
  );
}

/**
 * Reusable sortable list component with drag-to-reorder functionality.
 *
 * Uses @dnd-kit for accessible drag and drop, vertical-only unless `layout` is `grid`.
 * Provides a consistent drag handle pattern (GripVertical icon) across the app.
 *
 * @example
 * ```tsx
 * <SortableList
 *   items={options}
 *   onReorder={(ids) => reorderOptions(ids)}
 *   renderItem={({ item, dragHandleProps, isDragging }) => (
 *     <div className="flex items-center gap-2">
 *       <button {...dragHandleProps}>
 *         <GripVertical className="h-4 w-4" />
 *       </button>
 *       <Input value={item.label} onChange={...} />
 *       <Button onClick={() => deleteItem(item.id)}>
 *         <Trash2 className="h-4 w-4" />
 *       </Button>
 *     </div>
 *   )}
 * />
 * ```
 */
export function SortableList<T extends { id: string }>({
  items,
  onReorder,
  renderItem,
  className,
  itemClassName,
  layout = "list",
  leading,
}: SortableListProps<T>) {
  const grid = layout === "grid";
  // Use React's useId for stable hydration-safe IDs
  const dndContextId = useId();
  
  const pointer = useSensor(PointerSensor);
  const handle = useSensor(HandleSensor);
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 6 } });
  const touch = useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } });
  const keyboard = useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
  });
  const sensors = useSensors(...(grid ? [handle, mouse, touch, keyboard] : [pointer, keyboard]));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);

      const reordered = arrayMove(items, oldIndex, newIndex);
      onReorder(reordered.map((item) => item.id));
    }
  };

  return (
    <DndContext
      id={dndContextId}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      modifiers={grid ? [] : [restrictToVerticalAxis]}
    >
      <SortableContext
        items={items.map((item) => item.id)}
        strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}
      >
        <div className={cn(!grid && "space-y-2", className)}>
          {leading}
          {items.map((item) => (
            <SortableItem
              key={item.id}
              id={item.id}
              item={item}
              renderItem={renderItem}
              itemClassName={itemClassName}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

/**
 * Standard drag handle button component for use with SortableList.
 * Pre-configured with GripVertical icon and accessible styling.
 */
export function DragHandle(
  props: React.HTMLAttributes<HTMLButtonElement> & {
    dragHandleProps?: SortableItemRenderProps["dragHandleProps"];
  }
) {
  const { dragHandleProps, className, ...rest } = props;

  return (
    <button
      type="button"
      {...dragHandleProps}
      className={cn(
        "text-muted-foreground hover:text-foreground transition-colors",
        dragHandleProps?.className,
        className
      )}
      {...rest}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}
