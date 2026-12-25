import { Label } from "@/components/ui/label";

/** A box's label, with what keeps it from saving at the right. The box is described by `<htmlFor>-problem`. */
export function ProblemLabel({ htmlFor, problem, children }: { htmlFor: string; problem?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <Label htmlFor={htmlFor}>{children}</Label>
      <span id={`${htmlFor}-problem`} aria-live="polite" className="text-xs leading-none text-destructive">
        {problem}
      </span>
    </div>
  );
}

/** What a box under a `ProblemLabel` says of itself. */
export const problemProps = (id: string, problem?: string) =>
  problem ? { "aria-invalid": true as const, "aria-describedby": `${id}-problem` } : {};
