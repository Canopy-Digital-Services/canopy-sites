"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/** Runs a button's server action, toasts its message or its error, and shows the page as the action left it. */
export function useRunAction() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ success: true; message: string } | { error: string }>) {
    startTransition(async () => {
      const result = await action();
      if ("error" in result) toast.error(result.error);
      else toast.success(result.message);
      router.refresh();
    });
  }

  return { run, isPending };
}
