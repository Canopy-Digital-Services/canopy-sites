"use client";
// UI: see docs/UX_PATTERNS.md ("Form editor").

import { useCallback, useMemo, useState } from "react";
import type { SiteForm } from "@canopy/site-contract";
import { SubmissionSettingsCard } from "@/components/forms/after-submission-section";
import { EDITOR_STEPS, SITE_STEP_TITLES, type EditorStepName } from "@/components/forms/editor-steps";
import { EditorSplit } from "@/components/forms/editor-split";
import type { PreviewFocus } from "@/components/forms/form-context";
import { FormPreview } from "@/components/forms/form-preview";
import { AskQuickEditButton } from "@/components/forms/forms-chat";
import { HeaderCard } from "@/components/forms/header-section";
import { RemoveFormButton } from "@/components/forms/remove-form";
import { SaveIndicator } from "@/components/forms/save-indicator";
import { SectionFlow } from "@/components/forms/section-flow";
import { SiteQuestions } from "@/components/forms/site-questions";
import { useFormDraft } from "@/components/forms/use-form-draft";
import { useFormEmails } from "@/components/forms/use-form-emails";
import { PageHeader } from "@/components/patterns/page-header";
import { DraftPreviewButton } from "@/components/sites/draft-status";
import { blockedNotice, BlockedNotice, useSiteHold } from "@/components/sites/site-hold";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pickStep } from "@/lib/preview-picks";
import { tidyForm } from "@/lib/site-forms/editing";
import type { FormEmails } from "@/lib/site-forms/emails";
import { FIELD_TYPES, optionsOf } from "@/lib/site-forms/questions";

/**
 * A site's form, edited by hand (PRD D68): what Quick Edit drafted, in the
 * Forms editor's own cards, rows and preview. Every edit goes to the site's
 * draft, and it is published from Preview; who is emailed changes at once. A
 * form Canopy built has only its wording here.
 */
export function SiteFormEditor({
  siteId,
  initial,
  readAt,
  rowId,
  live,
  submissions,
  services,
  emails: initialEmails,
  ownerEmail,
}: {
  siteId: string;
  /** The form as the draft had it at `readAt`, by the server's clock. */
  initial: SiteForm;
  readAt: number;
  /** The form's row, which holds its submissions; null when it has none yet. */
  rowId: string | null;
  /** It is on the published site. */
  live: boolean;
  submissions: number;
  /** The site's services by name, for a question that offers them. */
  services: string[];
  emails: FormEmails;
  ownerEmail: string;
}) {
  const blocked = blockedNotice(useSiteHold()) !== null;
  const { form, problems, status: draftStatus, change, saveNow, saveSoon } = useFormDraft({ siteId, initial, readAt });
  const emails = useFormEmails(form.id, initialEmails);
  const status = emails.status === "saving" || draftStatus === "idle" ? emails.status : draftStatus;
  const [focus, setFocus] = useState<PreviewFocus>(null);
  const [step, setStep] = useState<EditorStepName>(EDITOR_STEPS[0]);
  const onStep = useCallback(
    (next: EditorStepName) => {
      setStep(next);
      saveSoon();
    },
    [saveSoon],
  );
  const fixed = form.madeByCanopy === true;
  const set = (patch: Partial<SiteForm>) => change((was) => ({ ...was, ...patch }));
  const title = form.title.trim() || initial.title;

  // Drawn here, since the site's own page takes a build to show each edit.
  const definition = useMemo(() => {
    const tidy = tidyForm(form);
    return {
      id: tidy.id,
      slug: tidy.id,
      title: tidy.title || null,
      description: tidy.description ?? null,
      successMessage: tidy.thanks ?? null,
      redirectUrl: null,
      defaultTheme: null,
      fields: tidy.questions.map((q, order) => {
        const options = optionsOf(q, services);
        return {
          name: q.id,
          type: FIELD_TYPES[q.type],
          label: q.label,
          required: q.required ?? false,
          order,
          helpText: q.help ?? null,
          // A site shows every choice, however many.
          options: options && { ...options, asButtons: true },
          validation: null,
        };
      }),
    };
  }, [form, services]);
  // A form Canopy built with no description has no box for one, so no stand-in either.
  const describes = !fixed || initial.description !== undefined;
  const preview = <FormPreview form={definition} mode="embed" editing={{ focus, step: describes ? step : null }} />;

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
                  {fixed ? null : <RemoveFormButton siteId={siteId} formId={form.id} title={title} live={live} submissions={submissions} onEditPage />}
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
        <EditorSplit resetKey={step} preview={<div className="flex flex-1 flex-col overflow-y-auto">{preview}</div>} drawer={preview}>
          <SectionFlow
            steps={EDITOR_STEPS}
            titles={SITE_STEP_TITLES}
            onStep={onStep}
            stepOf={pickStep}
            end={<DraftPreviewButton />}
          >
            {(shown) =>
              shown === "header" ? (
                <HeaderCard
                  title={form.title}
                  description={describes ? (form.description ?? "") : undefined}
                  status={status}
                  problems={{ title: problems.title, description: problems.description }}
                  onChange={set}
                  onFocus={setFocus}
                />
              ) : shown === "fields" ? (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-4">
                      <CardTitle>{SITE_STEP_TITLES.fields}</CardTitle>
                      <SaveIndicator status={status} />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <SiteQuestions
                      form={form}
                      problems={problems}
                      rowId={rowId}
                      onChange={(edit) => change((was) => ({ ...was, questions: edit(was.questions) }))}
                      onClose={saveSoon}
                      onFocus={setFocus}
                    />
                  </CardContent>
                </Card>
              ) : (
                <SubmissionSettingsCard
                  value={{
                    ...emails.settings,
                    successMessage: form.thanks ?? null,
                    redirectUrl: null,
                    stop: form.closesOn ?? "",
                    maxSubmissions: form.places ?? null,
                  }}
                  status={status}
                  ownerEmail={ownerEmail}
                  stopType="date"
                  messagePlaceholder="Thanks. We got your message."
                  offers={{ message: !fixed || initial.thanks !== undefined, redirect: false, limits: !fixed }}
                  unconfirmed={emails.unconfirmed}
                  problems={{ message: problems.thanks, stop: problems.closesOn, max: problems.places }}
                  onChange={({ successMessage, stop, maxSubmissions, emailNotificationsEnabled, emailIncludeResponses, notifyEmails }) => {
                    if (successMessage !== undefined) set({ thanks: successMessage ?? "" });
                    if (stop !== undefined) set({ closesOn: stop || undefined });
                    if (maxSubmissions !== undefined) set({ places: maxSubmissions ?? undefined });
                    const notify = Object.entries({ emailNotificationsEnabled, emailIncludeResponses, notifyEmails }).filter(([, v]) => v !== undefined);
                    if (notify.length > 0) emails.change(Object.fromEntries(notify));
                  }}
                />
              )
            }
          </SectionFlow>
        </EditorSplit>
      )}
    </div>
  );
}
