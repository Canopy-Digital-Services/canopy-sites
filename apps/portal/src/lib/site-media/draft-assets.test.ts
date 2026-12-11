import { describe, expect, it } from "vitest";
import { DRAFT_IMAGE, draftImages } from "./draft-assets";

const at = "http://portal.test/draft-assets/site1/_astro/";

describe("draftImages", () => {
  it("points a page's fingerprinted images at the portal, in src and srcset", () => {
    const html = `<img src="/_astro/ana-ruiz-1a2b3c4d.Bx9_Qz1k.jpg" srcset="/_astro/a.H1_Z2.webp 640w, /_astro/a.H1_Z3.webp 1280w"><img src='/_astro/b.png'>`;
    expect(draftImages(html, "http://portal.test/", "site1")).toBe(
      `<img src="${at}ana-ruiz-1a2b3c4d.Bx9_Qz1k.jpg" srcset="${at}a.H1_Z2.webp 640w, ${at}a.H1_Z3.webp 1280w"><img src='${at}b.png'>`,
    );
  });

  it("covers an image a style names", () => {
    expect(draftImages(`<div style="background:url(/_astro/c.avif)">`, "http://portal.test", "site1")).toBe(`<div style="background:url(${at}c.avif)">`);
  });

  it("leaves styles, scripts, fonts, other folders, and other sites' addresses alone", () => {
    const html = [
      `<link rel="stylesheet" href="/_astro/index.Bb.css">`,
      `<script type="module" src="/_astro/hoisted.js"></script>`,
      `<link rel="preload" href="/_astro/inter.woff2">`,
      `<img src="/images/logo.png">`,
      `<img src="https://cdn.example.com/_astro/x.jpg">`,
      `<a href="/_astro/x.jpg.html">`,
    ].join("");
    expect(draftImages(html, "http://portal.test", "site1")).toBe(html);
  });
});

describe("DRAFT_IMAGE", () => {
  it("is one image file's name and nothing else", () => {
    for (const ok of ["a.jpg", "ana-ruiz-1a2b3c4d.Bx9_Qz1k.jpg", "a.H1_Z2.webp", "B.PNG"]) expect(DRAFT_IMAGE.test(ok), ok).toBe(true);
    for (const no of ["a.css", "a.js", "../a.jpg", "a/b.jpg", ".jpg", "a.jpg.html", "a.svg", "a%2Fb.jpg"]) expect(DRAFT_IMAGE.test(no), no).toBe(false);
  });
});
