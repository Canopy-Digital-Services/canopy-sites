import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type RightPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** The panel has gone, and focus is about to go back to what had it. */
  onCloseAutoFocus?: (event: Event) => void;
  children: React.ReactNode;
};

export function RightPanel({
  open,
  onOpenChange,
  title,
  description,
  onCloseAutoFocus,
  children,
}: RightPanelProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl" onCloseAutoFocus={onCloseAutoFocus}>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="mt-6 flex-1 overflow-y-auto px-4 pb-6 sm:px-6">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
