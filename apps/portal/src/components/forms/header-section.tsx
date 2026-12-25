"use client";

import { useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ProblemLabel, problemProps } from "@/components/forms/problem-label";
import { SaveIndicator } from "@/components/forms/save-indicator";
import { usePreviewPicks } from "@/components/forms/use-preview-picks";
import { bringIntoViewOnceStill } from "@/hooks/use-bring-into-view";
import { useFormContext, HEADER_PLACEHOLDERS, type PreviewFocus, type SaveStatus } from "@/components/forms/form-context";
import { STEP_TITLES } from "@/components/forms/editor-steps";

/** A form's title and description, each marked in the preview while it has focus. */
export function HeaderCard({
  title,
  description,
  optional = false,
  status,
  maxLength,
  problems,
  onChange,
  onFocus,
}: {
  title: string;
  /** Left out, there is no box for one. */
  description?: string;
  /** Whether the form can do without a title. */
  optional?: boolean;
  status: SaveStatus;
  maxLength?: { title: number; description: number };
  /** Why a box can't save yet. */
  problems?: { title?: string; description?: string };
  onChange: (patch: { title?: string; description?: string }) => void;
  onFocus: (focus: PreviewFocus) => void;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  usePreviewPicks((pick) => {
    if (pick !== "title" && pick !== "description") return false;
    const box = pick === "title" ? titleRef.current : descriptionRef.current;
    if (!box) return true;
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
    bringIntoViewOnceStill(box);
    return true;
  });
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            {/* The "(Optional)" marker replaces a description line that explained the
                same thing in a sentence. The Title/Description inputs below are
                self-evident; the only thing worth saying is that they're skippable. */}
            <CardTitle className="flex items-baseline gap-2">
              {STEP_TITLES.header}
              {optional && (
                <span className="text-sm font-normal tracking-normal text-muted-foreground">
                  (Optional)
                </span>
              )}
            </CardTitle>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <SaveIndicator status={status} />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <ProblemLabel htmlFor="form-title" problem={problems?.title}>Title</ProblemLabel>
          <Input
            ref={titleRef}
            id="form-title"
            value={title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder={HEADER_PLACEHOLDERS.title}
            onFocus={() => onFocus("title")}
            onBlur={() => onFocus(null)}
            maxLength={maxLength?.title}
            {...problemProps("form-title", problems?.title)}
          />
        </div>
        {description === undefined ? null : (
          <div className="space-y-2">
            <ProblemLabel htmlFor="form-description" problem={problems?.description}>Description</ProblemLabel>
            <Textarea
              ref={descriptionRef}
              id="form-description"
              value={description}
              onChange={(e) => onChange({ description: e.target.value })}
              placeholder={HEADER_PLACEHOLDERS.description}
              onFocus={() => onFocus("description")}
              onBlur={() => onFocus(null)}
              maxLength={maxLength?.description}
              rows={3}
              {...problemProps("form-description", problems?.description)}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function HeaderSection() {
  const { state, saveStatus, updateHeader, setPreviewFocus } = useFormContext();

  return (
    <HeaderCard
      title={state.title ?? ""}
      description={state.description ?? ""}
      optional
      status={saveStatus}
      maxLength={{ title: 120, description: 400 }}
      onChange={(patch) =>
        updateHeader(Object.fromEntries(Object.entries(patch).map(([key, text]) => [key, text || null])))
      }
      onFocus={setPreviewFocus}
    />
  );
}
