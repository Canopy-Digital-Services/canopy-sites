"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { refreshPendingChange } from "@/actions/site-editor";
import { previewBuilding, previewFailed } from "@/lib/draft-build";

export type DraftState = { status: string; buildStatus: string | null; error: string | null };

/**
 * Where the draft's preview build is, asked again until it finishes, when the
 * page reads the draft afresh. Each version of a draft is its own build:
 * mount this again for a new one (a `key`).
 */
export function useDraftBuild(pending: DraftState & { id: string }): DraftState {
  const router = useRouter();
  const [state, setState] = useState<DraftState>({ status: pending.status, buildStatus: pending.buildStatus, error: pending.error });
  const waiting = previewBuilding(state);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(async () => {
      const result = await refreshPendingChange(pending.id);
      if ("error" in result) return;
      const next = { status: result.status, buildStatus: result.buildStatus, error: result.reason };
      if (next.status !== "DRAFT" || previewFailed(next)) {
        setState(next);
        router.refresh();
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [pending.id, waiting, router]);

  return state;
}
