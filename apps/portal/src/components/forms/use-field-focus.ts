import { useEffect, useRef } from "react";
import type { PreviewFocus } from "@/components/forms/form-context";

/**
 * The open field is the one the preview marks, narrowed to the part whose
 * settings have focus: the function returned is a row's `onFocusPart`. Moving
 * from one box to the next blurs one before focusing the other, so going back
 * to the whole field waits a beat: two boxes marking the same part (a long
 * Choose one's options all mark its dropdown) leave the mark as drawn instead
 * of redrawing it. `at` is the part of it that was clicked in the preview.
 */
export function useFieldFocus(
  openName: string | null,
  setPreviewFocus: (focus: PreviewFocus) => void,
  at: { part: string | null } | null,
) {
  const partLeft = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // A closing row's last blur (its focus going to the title) mustn't mark it.
    clearTimeout(partLeft.current);
    setPreviewFocus(openName ? `field:${openName}${at?.part ? `#${at.part}` : ""}` : null);
    return () => {
      clearTimeout(partLeft.current);
      setPreviewFocus(null);
    };
  }, [openName, setPreviewFocus, at]);

  return (name: string, part: string | null) => {
    clearTimeout(partLeft.current);
    if (part) setPreviewFocus(`field:${name}#${part}`);
    else partLeft.current = setTimeout(() => setPreviewFocus(`field:${name}`), 0);
  };
}
