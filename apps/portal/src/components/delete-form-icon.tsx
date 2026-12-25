"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteForm } from "@/actions/forms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/** The trash can that deletes a form. */
export function DeleteFormButton({
  confirm,
  onDelete,
  className,
}: {
  /** What deleting it does, asked first; null when it can be undone and needs no asking. */
  confirm: string | null;
  onDelete: () => Promise<void>;
  className?: string;
}) {
  const [isDeleting, startTransition] = useTransition();
  const handleDelete = () => startTransition(onDelete);
  const button = (
    <Button
      variant="ghost"
      size="icon-sm"
      disabled={isDeleting}
      className="hover:text-destructive"
      aria-label="Delete form"
      onClick={confirm === null ? handleDelete : undefined}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className={cn("inline-block", className)}>
          {confirm === null ? (
            button
          ) : (
            <ConfirmDialog title="Delete Form?" description={confirm} onConfirm={handleDelete} destructive trigger={button} />
          )}
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p>Delete form</p>
      </TooltipContent>
    </Tooltip>
  );
}

interface DeleteFormIconProps {
  formId: string;
  formName: string;
  submissions: number;
  className?: string;
}

/** Deletes a form made in the Forms builder, and its submissions with it. */
export function DeleteFormIcon({ formId, formName, submissions, className }: DeleteFormIconProps) {
  const router = useRouter();
  const { toast } = useToast();

  const handleDelete = async () => {
    try {
      await deleteForm(formId);
      toast.success("Form deleted successfully");
      router.refresh();
    } catch (error) {
      console.error("Failed to delete form:", error);
      toast.error("Failed to delete form");
    }
  };

  const lost = submissions === 0 ? "This can't be undone." : `This permanently deletes its ${submissions === 1 ? "1 submission" : `${submissions} submissions`} too.`;
  return <DeleteFormButton confirm={`Are you sure you want to delete "${formName}"? ${lost}`} onDelete={handleDelete} className={className} />;
}
