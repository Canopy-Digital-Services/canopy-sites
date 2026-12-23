import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { withinLimit, type AttachedPhoto } from "./photo-attach";
import { PhotoGrid } from "./photo-grid";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/actions/site-editor", () => ({}));

const grid = (count: number, max: number | null, fixed = false) =>
  renderToStaticMarkup(
    createElement(PhotoGrid, {
      list: { address: "gallery", label: "Gallery", max, photos: Array.from({ length: count }, (_, i) => ({ id: `p${i}`, src: `images/gallery/p${i}.jpg`, alt: "The shop" })) },
      fixed,
      site: { id: "site", commit: "a".repeat(40) },
    }),
  );

describe("a list of photos on the Images page", () => {
  it("offers Add photos whether or not it is full, with no count beside it", () => {
    for (const count of [2, 3]) {
      expect(grid(count, 3)).toContain("Add photos");
      expect(grid(count, 3)).not.toContain(`${count} of 3`);
    }
  });

  it("offers no Add photos when the list keeps its photos", () => {
    expect(grid(2, 3, true)).not.toContain("Add photos");
  });
});

describe("withinLimit", () => {
  const photo = (key: number, error?: string) => ({ key, error }) as AttachedPhoto;
  const keys = (picked: AttachedPhoto[]) => picked.map((p) => p.key);

  it("takes the first photos under the limit, and a refused one takes no room", () => {
    expect(keys(withinLimit([photo(1), photo(2), photo(3)], 2))).toEqual([1, 2]);
    expect(keys(withinLimit([photo(1, "Too small"), photo(2), photo(3)], 2))).toEqual([2, 3]);
    expect(keys(withinLimit([photo(1), photo(2)], Infinity))).toEqual([1, 2]);
  });

  it("takes none when there is no room, or less than none", () => {
    expect(withinLimit([photo(1)], 0)).toEqual([]);
    expect(withinLimit([photo(1), photo(2)], -1)).toEqual([]);
  });
});
