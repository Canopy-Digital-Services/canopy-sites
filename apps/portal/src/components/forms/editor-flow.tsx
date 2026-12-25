"use client";

// UI: see docs/UX_PATTERNS.md for layout and component conventions.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFormContext } from "@/components/forms/form-context";
import { HeaderSection } from "@/components/forms/header-section";
import { FieldsSection } from "@/components/forms/fields-section";
import { AfterSubmissionSection } from "@/components/forms/after-submission-section";
import { SectionFlow } from "@/components/forms/section-flow";
import { EDITOR_STEPS, STEP_TITLES } from "@/components/forms/editor-steps";
import { pickStep } from "@/lib/preview-picks";

type EditorFlowProps = {
  formId: string;
  ownerEmail: string;
};

export function EditorFlow({ formId, ownerEmail }: EditorFlowProps) {
  const router = useRouter();
  const { editorStep, setEditorStep, state } = useFormContext();

  // The preview picks its stand-ins by step.
  useEffect(() => () => setEditorStep(null), [setEditorStep]);

  return (
    <SectionFlow
      steps={EDITOR_STEPS}
      titles={STEP_TITLES}
      onStep={setEditorStep}
      stepOf={pickStep}
      // A form can't be published without a field, so the flow doesn't go past one.
      blocked={editorStep === "fields" && state.fields.length === 0}
      end={
        <Button onClick={() => router.push(`/forms/${formId}?mode=publish`)}>
          Publish
          <ArrowRight className="h-4 w-4" />
        </Button>
      }
    >
      {(step) =>
        step === "header" ? (
          <HeaderSection />
        ) : step === "fields" ? (
          <FieldsSection formId={formId} />
        ) : (
          <AfterSubmissionSection ownerEmail={ownerEmail} />
        )
      }
    </SectionFlow>
  );
}
