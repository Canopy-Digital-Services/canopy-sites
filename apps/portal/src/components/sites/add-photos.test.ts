import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/actions/site-editor", () => ({}));
// The dialog's portal needs a browser; what is in it doesn't.
vi.mock("@/components/ui/dialog", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => children;
  return { Dialog: Pass, DialogContent: Pass, DialogFooter: Pass, DialogHeader: Pass, DialogTitle: Pass };
});

import { AddPhotos } from "./add-photos";
import type { AttachedPhoto } from "./photo-attach";

const sent = { id: "s", width: 2000, height: 1500 };
const photo = (key: number, to: Partial<AttachedPhoto> = {}): AttachedPhoto => ({ key, file: new File([], "a.jpg"), url: "blob:a", ...to });

/** The modal's last button with these photos picked, and whether it can be clicked: Add, or Cancel when there is no Add. */
function last(photos: AttachedPhoto[], count = 6) {
  const ready = photos.filter((p): p is AttachedPhoto & { sent: typeof sent } => !p.error && p.sent !== undefined);
  const attached = { photos, ready, sending: ready.length < photos.length, add: () => {}, drop: () => {}, retry: () => {}, settle: () => {} };
  const html = renderToStaticMarkup(createElement(AddPhotos, { attached, count, max: 60, over: false, adding: false, onFiles: () => {}, onAdd: () => {}, onClose: () => {} }));
  const [, attributes, label] = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].at(-1)!;
  return { label, disabled: / disabled=""/.test(attributes), html };
}

describe("Add, in the Add photos modal", () => {
  it("isn't there until a photo is picked, or when the gallery is full", () => {
    expect(last([])).toMatchObject({ label: "Cancel", disabled: false });
    expect(last([], 60)).toMatchObject({ label: "Cancel", disabled: false });
  });

  it("says how to make room when the gallery is full, where photos would be chosen", () => {
    expect(last([], 60).html).toContain("Remove a photo to add another.");
    expect(last([], 60).html).not.toContain("Choose photos");
    expect(last([], 59).html).not.toContain("Remove a photo");
  });

  it("counts the photos still on their way", () => {
    expect(last([photo(1), photo(2), photo(3, { sent })])).toMatchObject({ label: "Sending 2 photos…", disabled: true });
    expect(last([photo(1), photo(2, { sent })])).toMatchObject({ label: "Sending photo…", disabled: true });
  });

  it("says how many it adds, leaving out the refused", () => {
    expect(last([photo(1, { sent }), photo(2, { sent }), photo(3, { error: "That photo is over 25 MB. Send a smaller one." })])).toMatchObject({ label: "Add 2 photos", disabled: false });
    expect(last([photo(1, { sent })])).toMatchObject({ label: "Add photo", disabled: false });
  });

  it("goes when every photo was refused", () => {
    expect(last([photo(1, { error: "No" }), photo(2, { sent, error: "No", retry: true })])).toMatchObject({ label: "Cancel", disabled: false });
  });
});
