import { describe, expect, it } from "vitest";
import { docsNavFor, getAllDocs, getDocBySlug } from "./docs";
import { getHelpHref } from "./docs-route-map";

const slugs = (sitesEnabled: boolean) => docsNavFor(sitesEnabled).flatMap((g) => [...g.slugs]);

describe("the help pages an account is shown", () => {
  it("leaves the pages about a website out for an account without Canopy Sites", () => {
    expect(slugs(true)).toContain("editing-together");
    expect(slugs(false)).not.toContain("editing-together");
    expect(docsNavFor(false).map((g) => g.group)).not.toContain("Your website");
  });

  it("gives a Sites account one page about forms, and none of the builder's", async () => {
    expect(slugs(true)).toContain("site-forms");
    for (const slug of ["forms", "appearance", "publishing", "hosted-forms", "submissions", "troubleshooting"]) {
      expect(slugs(true)).not.toContain(slug);
      expect(await getDocBySlug(slug, true)).toBeNull();
    }
    expect(await getDocBySlug("site-forms", false)).toBeNull();
  });

  it("opens each product's own front page", async () => {
    expect((await getDocBySlug("index", true))?.title).toBe("Welcome to Canopy Sites");
    expect((await getDocBySlug("index", false))?.title).toBe("Welcome to Canopy Forms");
  });

  it("sends a Sites account's forms pages to its one page about forms", () => {
    expect(getHelpHref("/forms", "", true)).toBe("/docs/site-forms");
    expect(getHelpHref("/forms/abc", "mode=publish", true)).toBe("/docs/site-forms");
    expect(getHelpHref("/forms/abc", "mode=publish", false)).toBe("/docs/publishing");
  });

  it("has a page behind every slug in the manifest", async () => {
    expect((await getAllDocs(true)).map((d) => d.slug)).toEqual(slugs(true));
    expect((await getAllDocs(false)).map((d) => d.slug)).toEqual(slugs(false));
  });
});
