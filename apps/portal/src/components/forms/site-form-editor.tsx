"use client";
// UI: see docs/UX_PATTERNS.md ("Form editor").

import { useDeferredValue, useId, useMemo } from "react";
import type { SiteForm } from "@canopy/site-contract";
import { EditorSplit } from "@/components/forms/editor-split";
import { FormPreview } from "@/components/forms/form-preview";
import { AskQuickEditButton } from "@/components/forms/forms-chat";
import { SaveIndicator } from "@/components/forms/save-indicator";
import { SiteQuestions } from "@/components/forms/site-questions";
import { useFormDraft } from "@/components/forms/use-form-draft";
import { PageHeader } from "@/components/patterns/page-header";
import { blockedNotice, BlockedNotice, useSiteHold } from "@/components/sites/site-hold";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { tidyForm } from "@/lib/site-forms/editing";
import { FIELD_TYPES, optionsOf } from "@/lib/site-forms/questions";

/**
 * A site's form, edited by hand (PRD D68): what Quick Edit drafted, in boxes,
 * beside the form as it looks. Every edit goes to the site's draft, and it is
 * published from Preview. A form Canopy built has only its wording here.
 */
export function SiteFormEditor({
  siteId,
  initial,
  readAt,
  asked,
  services,
}: {
  siteId: string;
  /** The form as the draft had it at `readAt`, by the server's clock. */
  initial: SiteForm;
  readAt: number;
  /** The questions the published form asks, by id. */
  asked: string[];
  /** The site's services by name, for a question that offers them. */
  services: string[];
}) {
  const blocked = blockedNotice(useSiteHold()) !== null;
  const { form, problems, status, change, saveNow } = useFormDraft({ siteId, initial, readAt });
  const fixed = form.madeByCanopy === true;
  const set = (patch: Partial<SiteForm>) => change((was) => ({ ...was, ...patch }));
  const title = form.title.trim() || initial.title;

  // Drawn here, since the site's own page takes a build to show each edit.
  const drawn = useDeferredValue(form);
  const definition = useMemo(() => {
    const tidy = tidyForm(drawn);
    return {
      id: tidy.id,
      slug: tidy.id,
      title: tidy.title || null,
      description: tidy.description ?? null,
      successMessage: tidy.thanks ?? null,
      redirectUrl: null,
      defaultTheme: null,
      fields: tidy.questions.map((q, order) => ({
        name: q.id,
        type: FIELD_TYPES[q.type],
        label: q.label,
        required: q.required ?? false,
        order,
        helpText: q.help ?? null,
        options: optionsOf(q, services),
        validation: null,
      })),
    };
  }, [drawn, services]);
  const preview = <FormPreview form={definition} mode="embed" />;

  return (
    // The window less the top bar and the footer, so only the columns scroll.
    <div className="flex h-[calc(100dvh-6.5rem)] flex-col">
      <div className="shrink-0">
        {/* As wide as EditorSplit's two columns. */}
        <div className="mx-auto max-w-[1288px] px-4 pt-4 md:px-8 md:pt-6 lg:pb-4">
          <PageHeader
            title={title}
            backHref="/forms"
            actions={
              blocked ? undefined : (
                <>
                  <AskQuickEditButton form={{ id: form.id, name: title }} onOpen={() => void saveNow()} />
                  <SaveIndicator status={status} />
                </>
              )
            }
          />
        </div>
      </div>
      {blocked ? (
        <div className="p-4 md:p-8">
          <BlockedNotice previewHref={`/preview/${siteId}`} />
        </div>
      ) : (
        <EditorSplit preview={<div className="flex flex-1 flex-col overflow-y-auto">{preview}</div>} drawer={preview}>
          <div className="space-y-4">
            <Card>
              <CardContent className="space-y-4">
                <Box label="Title" problem={problems.title}>
                  {(box) => <Input {...box} value={form.title} onChange={(e) => set({ title: e.target.value })} />}
                </Box>
                {fixed && initial.description === undefined ? null : (
                  <Box label="Description" problem={problems.description}>
                    {(box) => <Textarea {...box} rows={3} value={form.description ?? ""} onChange={(e) => set({ description: e.target.value })} />}
                  </Box>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Questions</CardTitle>
              </CardHeader>
              <CardContent>
                <SiteQuestions
                  form={form}
                  problems={problems}
                  asked={asked}
                  onChange={(edit) => change((was) => ({ ...was, questions: edit(was.questions) }))}
                />
              </CardContent>
            </Card>

            {fixed && initial.thanks === undefined ? null : (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-baseline gap-2">
                    Submissions
                    <span className="text-sm font-normal tracking-normal text-muted-foreground">(Optional)</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Box label="Thank-you message" problem={problems.thanks}>
                    {(box) => <Textarea {...box} rows={2} value={form.thanks ?? ""} onChange={(e) => set({ thanks: e.target.value })} />}
                  </Box>
                  {fixed ? null : (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Box label="Last day" problem={problems.closesOn}>
                        {(box) => <Input {...box} type="date" value={form.closesOn ?? ""} onChange={(e) => set({ closesOn: e.target.value || undefined })} />}
                      </Box>
                      <Box label="Submission limit" problem={problems.places}>
                        {(box) => (
                          <Input
                            {...box}
                            inputMode="numeric"
                            value={form.places ?? ""}
                            onChange={(e) => set({ places: Number(e.target.value.replace(/\D/g, "").slice(0, 9)) || undefined })}
                          />
                        )}
                      </Box>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </EditorSplit>
      )}
    </div>
  );
}

/** A labelled box, with what keeps it from saving at the label's right. */
function Box({
  label,
  problem,
  children,
}: {
  label: string;
  problem?: string;
  children: (box: { id: string; "aria-invalid"?: true; "aria-describedby": string }) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span id={`${id}-problem`} aria-live="polite" className="text-xs text-destructive">
          {problem}
        </span>
      </div>
      {children({ id, "aria-invalid": problem ? true : undefined, "aria-describedby": `${id}-problem` })}
    </div>
  );
}
