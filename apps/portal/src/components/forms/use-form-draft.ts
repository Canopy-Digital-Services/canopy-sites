"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SiteForm } from "@canopy/site-contract";
import { toast } from "sonner";
import { saveForm } from "@/actions/site-editor";
import type { SaveStatus } from "@/components/forms/form-context";
import { announceDraft } from "@/components/sites/draft-status";
import { useSiteHold } from "@/components/sites/site-hold";
import { formOps, mergeForm, partAt, partOf, problemsIn, savable, tidyForm, type Problems } from "@/lib/site-forms/editing";

/** Quiet time after the last edit before the form saves. */
const SAVE_DELAY_MS = 1500;
/** The least time from one save to the next, since each builds a preview: ten a minute, inside the tool layer's SAVES_PER_HOUR. */
const SAVE_GAP_MS = 6000;

/** Parts the tool layer turned away, as they were sent: each waits to be changed, and the rest saves without it. */
type TurnedAway = Record<string, { sent: string; message: string }>;

const NOT_SAVED: Awaited<ReturnType<typeof saveForm>> = { error: "That didn't save. Try again." };

function problemsOf(form: SiteForm, turned: TurnedAway): Problems {
  const tidy = tidyForm(form);
  const still = Object.entries(turned).filter(([part, was]) => JSON.stringify(partOf(tidy, part)) === was.sent);
  return { ...Object.fromEntries(still.map(([part, was]) => [part, was.message])), ...problemsIn(form) };
}

/**
 * A site's form while its owner edits it, saved to the site's draft as they
 * go: a beat after they stop, one save at a time, and at once when they leave.
 * `initial` is the form as the page read it at `readAt`; a later read (Quick
 * Edit changed it, a discard) joins what is typed here (`mergeForm`).
 */
export function useFormDraft({ siteId, initial, readAt }: { siteId: string; initial: SiteForm; readAt: number }) {
  const router = useRouter();
  const { begin, refused, wrote } = useSiteHold();
  const [form, setForm] = useState(initial);
  const [turned, setTurned] = useState<TurnedAway>({});
  const [status, setStatus] = useState<SaveStatus>("idle");

  const page = useRef({
    form: initial,
    /** The form as the draft last had it. */
    was: tidyForm(initial),
    turned: {} as TurnedAway,
    readAt,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    sentAt: 0,
    sending: false,
    /** Edited, and not in the draft yet. */
    waiting: false,
    left: false,
  });

  /** The draft has the form as `theirs`, where this page last knew it as `was`. */
  const take = useCallback((was: SiteForm, theirs: SiteForm) => {
    const p = page.current;
    p.form = mergeForm(was, p.form, theirs);
    p.was = tidyForm(theirs);
    setForm(p.form);
  }, []);

  const save = useCallback(async () => {
    const p = page.current;
    clearTimeout(p.timer);
    // A save on its way asks again when it is back.
    if (p.sending) return;
    p.sending = true;
    let failed = false;
    try {
      for (;;) {
        p.waiting = false;
        const now = savable(p.was, p.form, problemsOf(p.form, p.turned));
        const ops = formOps(p.was, now);
        if (ops.length === 0) {
          setStatus((s) => (s === "saving" ? "idle" : s));
          return;
        }
        p.sentAt = Date.now();
        setStatus("saving");
        const result = await saveForm({ siteId, formId: now.id, ops }).catch(() => NOT_SAVED);
        if ("error" in result) {
          const parts = (result.issues ?? []).flatMap((issue) => {
            const part = partAt(now.id, issue.address);
            const changed = part !== null && JSON.stringify(partOf(now, part)) !== JSON.stringify(partOf(p.was, part));
            return changed ? [[part, { sent: JSON.stringify(partOf(now, part)), message: issue.message }] as const] : [];
          });
          if (parts.length > 0) {
            // Said beside the part it is about. The rest goes without it.
            p.turned = { ...p.turned, ...Object.fromEntries(parts) };
            setTurned(p.turned);
            continue;
          }
          // Tried again with the next edit.
          failed = true;
          p.waiting = true;
          setStatus("idle");
          toast.error(result.error);
          refused(result);
          return;
        }
        p.readAt = result.readAt;
        wrote(result.marker);
        announceDraft("changed");
        if (result.buildError) toast.error(result.buildError);
        // The page it left for was read before this, or it is this page and the form is gone.
        if (p.left || !result.form) router.refresh();
        if (!result.form) return;
        take(now, result.form);
        if (p.left && p.waiting) continue;
        setStatus(p.waiting ? "saving" : "saved");
        return;
      }
    } finally {
      p.sending = false;
      if (p.waiting && !p.left && !failed) schedule.current();
    }
  }, [refused, router, siteId, take, wrote]);

  const schedule = useRef<(delay?: number) => void>(() => {});
  useEffect(() => {
    schedule.current = (delay = SAVE_DELAY_MS) => {
      const p = page.current;
      clearTimeout(p.timer);
      p.timer = setTimeout(() => void save(), Math.max(delay, p.sentAt + SAVE_GAP_MS - Date.now()));
    };
  }, [save]);

  const change = useCallback(
    (edit: (form: SiteForm) => SiteForm) => {
      const p = page.current;
      p.form = edit(p.form);
      setForm(p.form);
      if (!p.waiting) begin();
      p.waiting = true;
      setStatus("saving");
      schedule.current();
    },
    [begin],
  );

  // "Saved" shows for two seconds.
  useEffect(() => {
    if (status !== "saved") return;
    const timer = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  // The page read the site again. A read from before this page's last save is out of date.
  useEffect(() => {
    const p = page.current;
    if (readAt <= p.readAt || p.sending) return;
    p.readAt = readAt;
    take(p.was, initial);
  }, [initial, readAt, take]);

  // Leaving saves what is waiting: another page, another tab, another app on a phone. Closing the tab asks first.
  useEffect(() => {
    const p = page.current;
    p.left = false;
    const flush = () => {
      if (p.waiting) void save();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onClose = (e: BeforeUnloadEvent) => {
      if (!p.waiting && !p.sending) return;
      flush();
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("beforeunload", onClose);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", onClose);
      p.left = true;
      clearTimeout(p.timer);
      flush();
    };
  }, [save]);

  /** At once, unless a save has just gone in: a question closed, a section left. */
  const saveSoon = useCallback(() => {
    if (page.current.waiting) schedule.current(0);
  }, []);

  return { form, problems: problemsOf(form, turned), status, change, saveNow: save, saveSoon };
}
