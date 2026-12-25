import { describe, expect, it } from "vitest";
import { photoListAt } from "./photo-lists";

const content = {
  gallery: [
    { id: "shop", src: "images/gallery/shop.jpg", alt: "The shop" },
    { id: "bench", src: "images/gallery/bench.jpg", alt: "The repair bench" },
  ],
};

describe("photoListAt", () => {
  it("gives the list's photos in its order, under its own name", () => {
    expect(photoListAt(content, { counts: {} }, "gallery")).toMatchObject({ address: "gallery", label: "Gallery", photos: content.gallery });
  });

  it("holds as many as the guide says, or the contract's cap where the guide says nothing", () => {
    expect(photoListAt(content, { counts: { team: 6 } }, "gallery")?.max).toBe(60);
    expect(photoListAt(content, { counts: { gallery: 24 } }, "gallery")?.max).toBe(24);
  });

  it("tells a list with no photos yet from a site with no such list", () => {
    expect(photoListAt({ gallery: [] }, { counts: {} }, "gallery")?.photos).toEqual([]);
    expect(photoListAt({}, { counts: {} }, "gallery")).toBeNull();
    expect(photoListAt({ site: { name: "Corner Bikes" } }, { counts: {} }, "site/name")).toBeNull();
  });
});
