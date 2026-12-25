import type { VariantProps } from "class-variance-authority";
import type { buttonVariants } from "@/components/ui/button";

/**
 * The look of the bar along the bottom of a site being previewed. Two bars
 * wear it: the preview page's (`preview-view.tsx`) and a staged site's, which
 * runs on the site's own page and gets its styles compiled from here
 * (`scripts/staging-bar-look.ts`; run `npm run staging-bar:build` after a change).
 */
type ButtonLook = Pick<VariantProps<typeof buttonVariants>, "variant" | "size">;

export const previewBar = {
  bar: "flex min-h-14 shrink-0 flex-wrap items-center justify-center gap-x-5 gap-y-2 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground",
  message: "flex items-center gap-2",
  spinner: "h-4 w-4 animate-spin",
  buttons: "flex items-center gap-2",
};
export const previewBarMain: ButtonLook = { variant: "inverse", size: "sm" };
export const previewBarOther: ButtonLook = { variant: "inverse-outline", size: "sm" };
