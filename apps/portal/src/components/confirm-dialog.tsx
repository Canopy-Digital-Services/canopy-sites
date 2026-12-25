"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useState } from "react";

export function ConfirmDialog({
  title,
  description,
  onConfirm,
  trigger,
  onClose,
  destructive = false,
}: {
  title: string;
  /** What the title doesn't say and the choice needs. */
  description?: string;
  onConfirm: () => void;
  trigger?: React.ReactNode;
  /** In place of a trigger: it is open from when it mounts, and this takes it away. */
  onClose?: () => void;
  destructive?: boolean;
}) {
  const [open, setOpen] = useState(onClose !== undefined);
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) onClose?.();
  };

  function handleConfirm() {
    onConfirm();
    change(false);
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      {onClose ? null : (
        <DialogTrigger asChild>
          {trigger || (
            <Button variant={destructive ? "destructive" : "default"}>
              {title}
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent {...(description ? {} : { "aria-describedby": undefined })}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => change(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            variant={destructive ? "destructive" : "default"}
          >
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
