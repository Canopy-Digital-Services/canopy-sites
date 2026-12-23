import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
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

describe("the count beside a list of photos", () => {
  it("stands in for Add photos once the list is full, and is out of the way until then", () => {
    expect(grid(2, 3)).toContain("Add photos");
    expect(grid(2, 3)).not.toContain("2 of 3");
    expect(grid(3, 3)).toContain("3 of 3");
    expect(grid(3, 3)).not.toContain("Add photos");
  });

  it("isn't there for a list with no limit, or one that keeps its photos", () => {
    expect(grid(3, null)).toContain("Add photos");
    expect(grid(3, null)).not.toContain(" of ");
    expect(grid(3, 3, true)).not.toContain("3 of 3");
  });
});
