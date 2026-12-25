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

/** Add's label with these photos picked, and whether it can be clicked. */
function add(photos: AttachedPhoto[], count = 6) {
  const ready = photos.filter((p): p is AttachedPhoto & { sent: typeof sent } => !p.error && p.sent !== undefined);
  const attached = { photos, ready, sending: ready.length < photos.length, add: () => {}, drop: () => {}, retry: () => {}, settle: () => {} };
  const html = renderToStaticMarkup(createElement(AddPhotos, { attached, count, max: 60, over: false, adding: false, onFiles: () => {}, onAdd: () => {}, onClose: () => {} }));
  const [, attributes, label] = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].at(-1)!;
  return { label, disabled: / disabled=""/.test(attributes) };
}

describe("Add, in the Add photos modal", () => {
  it("asks for photos when none are picked", () => {
    expect(add([])).toEqual({ label: "Choose photos first", disabled: true });
  });

  it("counts the photos still on their way", () => {
    expect(add([photo(1), photo(2), photo(3, { sent })])).toEqual({ label: "Sending 2 photos…", disabled: true });
    expect(add([photo(1), photo(2, { sent })])).toEqual({ label: "Sending photo…", disabled: true });
  });

  it("says how many it adds, leaving out the refused", () => {
    expect(add([photo(1, { sent }), photo(2, { sent }), photo(3, { error: "That photo is over 25 MB. Send a smaller one." })])).toEqual({ label: "Add 2 photos", disabled: false });
    expect(add([photo(1, { sent })])).toEqual({ label: "Add photo", disabled: false });
  });

  it("asks for photos again when every one was refused", () => {
    expect(add([photo(1, { error: "No" }), photo(2, { sent, error: "No", retry: true })])).toEqual({ label: "Choose photos first", disabled: true });
  });

  it("asks for room when the gallery is full", () => {
    expect(add([], 60)).toEqual({ label: "Remove a photo first", disabled: true });
  });
});
