"use client";

// UI: see docs/UX_PATTERNS.md ("Form editor").
//
// An editor's sections, one card at a time. Cards swoop in from below and
// swoop out sideways when the user moves on (left = forward, right = back).
// Keyframes live in globals.css (editor-swoop-*).

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { usePreviewPicks } from "@/components/forms/use-preview-picks";
import { Button } from "@/components/ui/button";
import type { PreviewPick } from "@/lib/preview-picks";
import { cn } from "@/lib/utils";

export function SectionFlow<Step extends string>({
  steps,
  titles,
  onStep,
  stepOf,
  blocked = false,
  end,
  children,
}: {
  steps: readonly Step[];
  titles: Record<Step, string>;
  /** Called with the step on screen, the first included. Keep it stable. */
  onStep: (step: Step) => void;
  /** The step whose card holds what was clicked in the preview. */
  stepOf: (pick: PreviewPick) => Step;
  /** The step on screen can't be left forward. */
  blocked?: boolean;
  /** The last step's forward button. */
  end: React.ReactNode;
  children: (step: Step) => React.ReactNode;
}) {
  const [step, setStep] = useState(0);
  /** The step the card on screen is leaving for. */
  const [next, setNext] = useState<number | null>(null);
  const exiting = next === null ? null : next > step ? "forward" : "back";

  const current = steps[step];
  const last = step === steps.length - 1;

  useEffect(() => {
    onStep(current);
  }, [current, onStep]);

  const go = (direction: "forward" | "back") => {
    if (exiting) return;
    setNext(direction === "forward" ? step + 1 : step - 1);
  };
  // The card it goes to takes the pick.
  usePreviewPicks((pick) => {
    const to = steps.indexOf(stepOf(pick));
    setNext(to === step ? null : to);
    return false;
  });

  const handleAnimationEnd = (event: React.AnimationEvent<HTMLDivElement>) => {
    // Only advance when the wrapper's own exit animation finishes — child
    // animations (menus, pulsing icons) bubble up here too.
    if (event.target !== event.currentTarget || next === null) return;
    if (!event.animationName.startsWith("editor-swoop-out")) return;
    setStep(next);
    setNext(null);
  };

  return (
    <div className="space-y-4">
      {/* Progress dots */}
      <div
        className="flex items-center justify-center gap-1.5"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={step + 1}
        aria-label={`Step ${step + 1} of ${steps.length}`}
      >
        {steps.map((key, index) => {
          const active = index === step;
          const complete = index < step;
          return (
            <span
              key={key}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300",
                active ? "w-6 bg-primary" : "w-1.5",
                !active && (complete ? "bg-primary/60" : "bg-border")
              )}
            />
          );
        })}
      </div>

      {/* Active card */}
      <div
        key={step}
        onAnimationEnd={handleAnimationEnd}
        className={cn(
          exiting === "forward" && "editor-swoop-out-left",
          exiting === "back" && "editor-swoop-out-right",
          !exiting && "editor-swoop-in"
        )}
      >
        {children(current)}
      </div>

      {/* Flow controls: they name where they go (a bare "Continue" read as
          "done with this field" and wasn't). */}
      <div className="flex items-center justify-between">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => go("back")} disabled={exiting !== null}>
            <ArrowLeft className="h-4 w-4" />
            {titles[steps[step - 1]]}
          </Button>
        ) : (
          <span aria-hidden />
        )}
        {last ? (
          end
        ) : (
          <Button onClick={() => go("forward")} disabled={exiting !== null || blocked}>
            {titles[steps[step + 1]]}
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
