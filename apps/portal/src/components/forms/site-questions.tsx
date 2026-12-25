"use client";

// UI: see docs/UX_PATTERNS.md ("Inline field rows").

import { useState } from "react";
import type { Question, SiteForm } from "@canopy/site-contract";
import type { FieldType } from "@prisma/client";
import { DeleteFieldDialog } from "@/components/delete-field-dialog";
import type { FieldState, PreviewFocus } from "@/components/forms/form-context";
import { AddFieldRow, FieldRow, type RowRules } from "@/components/forms/field-row";
import { useFieldFocus } from "@/components/forms/use-field-focus";
import { usePreviewPicks } from "@/components/forms/use-preview-picks";
import { SortableList } from "@/components/ui/sortable-list";
import { choiceList } from "../../../embed/src/choices";
import { defaultLabel } from "@/lib/field-rules";
import { pickedField } from "@/lib/preview-picks";
import { newQuestion, questionPart, tidyForm, type Problems } from "@/lib/site-forms/editing";
import { FIELD_TYPES, optionsOf, questionType } from "@/lib/site-forms/questions";
import { QUESTIONS_PER_FORM } from "@/lib/site-tools/forms";

const RULES: RowRules = { noun: "question", types: Object.values(FIELD_TYPES), choicesOnly: true };
/** A form Canopy built keeps what it asks (`laneViolations`). */
const WORDING: RowRules = { ...RULES, wordingOnly: true };

const toField = (q: Question, order: number): FieldState => ({
  id: q.id,
  name: q.id,
  label: q.label,
  type: FIELD_TYPES[q.type],
  required: q.required ?? false,
  order,
  helpText: q.help ?? null,
  // Choices taken from the site's services aren't the form's to set.
  options: q.choices ? optionsOf(q, []) : null,
  validation: null,
});

const patched = (q: Question, patch: Partial<FieldState>): Question => ({
  ...q,
  ...(patch.label !== undefined && { label: patch.label }),
  ...(patch.required !== undefined && { required: patch.required }),
  ...(typeof patch.helpText === "string" && { help: patch.helpText }),
  ...(patch.options !== undefined && { choices: choiceList(patch.options).map((o) => o.label) }),
});

/**
 * A site form's questions, in the same rows as the builder's fields
 * (`FormFieldsManager`): one open at a time, dragged into order, and a new one
 * from the list's last row.
 */
export function SiteQuestions({
  form,
  problems,
  rowId,
  onChange,
  onClose,
  onFocus,
}: {
  form: SiteForm;
  problems: Problems;
  /** The form's submissions are kept under this id; null when it has never been live. */
  rowId: string | null;
  onChange: (edit: (questions: Question[]) => Question[]) => void;
  /** The open question closed. */
  onClose: () => void;
  /** What the preview marks. Keep it stable. */
  onFocus: (focus: PreviewFocus) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  /** The question just added, which opens with its label ready to type over. */
  const [namingId, setNamingId] = useState<string | null>(null);
  /** What of the open row was clicked in the preview, until a row is opened by hand. */
  const [picked, setPicked] = useState<{ part: string | null } | null>(null);
  const [deleting, setDeleting] = useState<Question | null>(null);
  const fixed = form.madeByCanopy === true;
  const { questions } = form;
  const focusPart = useFieldFocus(openId, onFocus, picked);

  /** One row closes for another, or for none, and shows its options as they save. */
  const show = (id: string | null) => {
    const closing = openId;
    const tidy = tidyForm(form).questions.find((q) => q.id === closing);
    if (tidy?.choices && !problems[questionPart(tidy.id)] && tidy.choices.length !== questions.find((q) => q.id === closing)?.choices?.length) {
      onChange((all) => all.map((q) => (q.id === closing ? { ...q, choices: tidy.choices } : q)));
    }
    setOpenId(id);
    setNamingId(null);
    setPicked(null);
    if (closing) onClose();
  };

  usePreviewPicks((pick) => {
    const at = pickedField(pick);
    if (!at) return false;
    if (questions.some((q) => q.id === at.name)) {
      if (openId !== at.name) show(at.name);
      setPicked({ part: at.part });
    }
    return true;
  });

  const add = (type: FieldType) => {
    const kind = questionType(type);
    if (!kind) return;
    const question = newQuestion(kind);
    onChange((all) => [...all, question]);
    setOpenId(question.id);
    setNamingId(question.id);
    setPicked(null);
  };

  const row = (q: Question, order: number, drag?: React.ComponentProps<typeof FieldRow>["dragHandleProps"]) => (
    <FieldRow
      key={q.id}
      rules={fixed ? WORDING : RULES}
      field={toField(q, order)}
      open={openId === q.id}
      problem={problems[questionPart(q.id)] ?? null}
      picked={openId === q.id ? picked : null}
      naming={namingId === q.id}
      dragHandleProps={drag}
      onToggle={() => show(openId === q.id ? null : q.id)}
      onChange={(patch) => onChange((all) => all.map((was) => (was.id === q.id ? patched(was, patch) : was)))}
      onFocusPart={(part) => focusPart(q.id, part)}
      // A form asks at least one.
      onDelete={fixed || questions.length === 1 ? undefined : () => setDeleting(q)}
    />
  );

  return (
    <div className="border rounded-md overflow-hidden">
      {fixed ? (
        questions.map((q, i) => row(q, i))
      ) : (
        <SortableList
          items={questions}
          onReorder={(ids) => onChange((all) => ids.flatMap((id) => all.filter((q) => q.id === id)))}
          className="space-y-0"
          renderItem={({ item, dragHandleProps }) => row(item, 0, dragHandleProps)}
        />
      )}
      {fixed || questions.length >= QUESTIONS_PER_FORM ? null : (
        <div className="border-t border-border/50">
          <AddFieldRow rules={RULES} busy={false} onOpen={() => show(null)} onPick={add} />
        </div>
      )}
      {deleting ? (
        <DeleteFieldDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          formId={rowId}
          fieldName={deleting.id}
          fieldLabel={deleting.label.trim() || defaultLabel(FIELD_TYPES[deleting.type])}
          noun="question"
          keepsData
          onConfirm={() => {
            onChange((all) => all.filter((q) => q.id !== deleting.id));
            if (openId === deleting.id) setOpenId(null);
            setDeleting(null);
          }}
        />
      ) : null}
    </div>
  );
}
