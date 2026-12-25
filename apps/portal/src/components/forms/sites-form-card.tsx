import Link from "next/link";
import { Pencil } from "lucide-react";
import type { FieldType, Prisma } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteFormIcon } from "@/components/delete-form-icon";
import { CopyLinkButton } from "@/components/forms/copy-link-button";
import { PutBackButton, RemoveFormButton } from "@/components/forms/remove-form";
import { FormPicture } from "@/components/forms/form-picture";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { editFormPath } from "@/lib/site-forms/questions";
import { FORM_STATE_LABELS, type FormState } from "@/lib/site-forms/state";

type Question = { id: string; type: FieldType; label: string; options: Prisma.JsonValue };
type SitesForm = {
  id: string;
  name: string;
  title: string | null;
  siteId: string | null;
  key: string | null;
  published: boolean;
  newSubmissionsCount: number;
  state: FormState | null;
  fields: Question[];
  _count: { submissions: number };
};

export function FormStateBadge({ state }: { state: FormState }) {
  return <Badge variant={state === "closed" || state === "full" || state === "removing" ? "amber" : "neutral"}>{FORM_STATE_LABELS[state]}</Badge>;
}

/**
 * A Sites account's form in the Forms tab: it opens onto its submissions.
 * An operator acting as the client (`canBuild`) also gets the way into the
 * builder, for a form that isn't built in the site's content.
 */
export function SitesFormCard({
  form,
  canBuild,
  link,
  editId,
  siteId,
  putBack,
  canDelete = false,
}: {
  form: SitesForm;
  canBuild: boolean;
  /** Where the form is on the site, for one the owner shares. */
  link?: string | null;
  /** The form's id in the site's content, when it can be edited there. */
  editId?: string | null;
  /** The site its owner can change now. */
  siteId?: string | null;
  /** What brings it back, for a form that has left the site or its draft. */
  putBack?: "Undo" | "Put back" | null;
  /** The owner made it, so they can delete it. */
  canDelete?: boolean;
}) {
  return (
    <Card className="relative gap-0 overflow-hidden py-0 transition-shadow hover:shadow-md">
      <div aria-hidden className="relative aspect-[16/10] overflow-hidden bg-muted">
        <FormThumbnail title={form.title ?? form.name} questions={form.fields} />
        {/* A form made in the builder has its own picture (useThumbnailCapture), over the drawn one when there is one. */}
        {form.siteId ? (
          <FormPicture formId={form.id} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/forms/${form.id}/thumbnail`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" />
        )}
      </div>
      <div className="flex items-start justify-between gap-2 border-t px-4 py-3">
        <div className="min-w-0 space-y-1">
          {/* The whole card is the link. */}
          <Link href={`/forms/${form.id}`} className="block truncate text-base font-semibold tracking-tight after:absolute after:inset-0">
            {form.name}
          </Link>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>
              {form._count.submissions} {form._count.submissions === 1 ? "submission" : "submissions"}
              {form.newSubmissionsCount > 0 && (
                <span className="font-medium text-success-strong"> ({form.newSubmissionsCount} new)</span>
              )}
            </span>
            {form.state ? <FormStateBadge state={form.state} /> : null}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          {link ? <CopyLinkButton link={link} className="relative z-10" /> : null}
          {editId ? <EditFormLink href={editFormPath(editId)} /> : canBuild && !form.siteId ? <EditFormLink href={`/forms/${form.id}?mode=edit`} /> : null}
          {putBack && siteId && form.key ? <PutBackButton siteId={siteId} formId={form.key} label={putBack} /> : null}
          {!canDelete ? null : !form.siteId ? (
            <DeleteFormIcon formId={form.id} formName={form.name} submissions={form._count.submissions} className="relative z-10" />
          ) : siteId && editId ? (
            <RemoveFormButton siteId={siteId} formId={editId} title={form.name} live={form.published} submissions={form._count.submissions} className="relative z-10" />
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/** A form the owner is making, from the moment it is in the draft: it opens on its page in the preview, where it is published from. */
export function DraftFormCard({ siteId, id, title, questions, previewHref }: { siteId: string; id: string; title: string; questions: Question[]; previewHref: string }) {
  return (
    <Card className="relative gap-0 overflow-hidden py-0 transition-shadow hover:shadow-md">
      <div aria-hidden className="relative aspect-[16/10] overflow-hidden bg-muted">
        <FormThumbnail title={title} questions={questions} />
      </div>
      <div className="flex items-start justify-between gap-2 border-t px-4 py-3">
        <div className="min-w-0 space-y-1">
          <a href={previewHref} target="_blank" rel="opener" className="block truncate text-base font-semibold tracking-tight after:absolute after:inset-0">
            {title}
          </a>
          <p className="text-sm">
            <FormStateBadge state="draft" />
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <EditFormLink href={editFormPath(id)} />
          <RemoveFormButton siteId={siteId} formId={id} title={title} live={false} submissions={0} className="relative z-10" />
        </div>
      </div>
    </Card>
  );
}

/** On a form's card, whose whole face is a link: it sits above that. */
function EditFormLink({ href }: { href: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label="Edit form" asChild>
          <Link href={href}>
            <Pencil className="h-4 w-4" />
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Edit form</TooltipContent>
    </Tooltip>
  );
}

/** The form in miniature, drawn from its questions: what a card shows until, or without, the real thing. */
function FormThumbnail({ title, questions }: { title: string; questions: Question[] }) {
  return (
    <div className="h-full px-[12%] pt-5">
      <div className="h-full space-y-2 overflow-hidden rounded-t-md border border-b-0 bg-card px-4 pt-3 text-[0.5625rem] leading-tight shadow-sm">
        <p className="truncate font-heading text-xs font-semibold">{title}</p>
        {questions.map((q) => (
          <div key={q.id} className="space-y-1">
            {q.type === "APPROVAL" ? (
              <Choice square label={q.label} />
            ) : (
              <>
                <p className="truncate">{q.label}</p>
                <Answer question={q} />
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Answer({ question: { type, options } }: { question: Question }) {
  if (type === "CHOOSE_ONE" || type === "CHOOSE_SEVERAL") {
    return (
      <div className="flex h-3 flex-wrap gap-x-3 overflow-hidden text-muted-foreground">
        {choicesOf(options).map((label) => (
          <Choice key={label} square={type === "CHOOSE_SEVERAL"} label={label} />
        ))}
      </div>
    );
  }
  return <div className={`rounded-md border ${type === "TEXTAREA" ? "h-8" : "h-4"}`} />;
}

function Choice({ label, square = false }: { label: string; square?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className={`size-2 shrink-0 border ${square ? "" : "rounded-full"}`} />
      <span className="truncate">{label}</span>
    </span>
  );
}

function choicesOf(options: Prisma.JsonValue): string[] {
  const list = (options as { options?: Array<{ label?: unknown }> } | null)?.options;
  return Array.isArray(list) ? list.map((o) => String(o.label ?? "")).slice(0, 6) : [];
}
