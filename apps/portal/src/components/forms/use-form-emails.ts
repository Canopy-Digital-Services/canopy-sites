"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { saveFormEmails } from "@/actions/site-editor";
import type { SaveStatus } from "@/components/forms/form-context";
import type { FormEmails, NotifySettings } from "@/lib/site-forms/emails";

/**
 * Who a site's form emails, as its edit page shows it. Each change saves as
 * it is made, one at a time; one that fails goes back to what was last saved.
 */
export function useFormEmails(formId: string, initial: FormEmails) {
  const [read, setRead] = useState(initial);
  const [settings, setSettings] = useState(initial.settings);
  const [unconfirmed, setUnconfirmed] = useState(() => waiting(initial));
  const [status, setStatus] = useState<SaveStatus>("idle");
  const saving = useRef<Promise<void>>(Promise.resolve());
  const changes = useRef(0);
  const saved = useRef(initial.settings);

  const take = (emails: FormEmails) => {
    setSettings(emails.settings);
    setUnconfirmed(waiting(emails));
  };

  // The page read them again, and Quick Edit had changed them.
  if (JSON.stringify(read) !== JSON.stringify(initial)) {
    setRead(initial);
    if (status !== "saving") take(initial);
  }

  const change = (patch: Partial<NotifySettings>) => {
    const next = { ...settings, ...patch };
    const mine = ++changes.current;
    setSettings(next);
    setStatus("saving");
    saving.current = saving.current.then(async () => {
      const result = await saveFormEmails({ formId, ...next }).catch(() => ({ error: "That didn't save. Try again." }));
      if (!("error" in result)) saved.current = result.emails.settings;
      // A later change is on its way, and has its own answer.
      if (mine !== changes.current) return;
      if ("error" in result) {
        toast.error(result.error);
        setSettings(saved.current);
        setStatus("idle");
        return;
      }
      take(result.emails);
      setStatus("saved");
      setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), 2000);
    });
  };

  return { settings, unconfirmed, status, change };
}

const waiting = (emails: FormEmails) => emails.people.filter((p) => !p.confirmed).map((p) => p.email);
