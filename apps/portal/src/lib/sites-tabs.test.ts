import { describe, expect, it } from "vitest";
import { isSitesTab, sitesTabLabel, sitesTabOf, sitesTabsFor } from "./sites-tabs";

describe("the Sites portal's tabs", () => {
  it("finds the tab a page is on, its own page or one under it", () => {
    expect(sitesTabOf("/quick-edit")).toBe("quick-edit");
    expect(sitesTabOf("/editor")).toBe("editor");
    expect(sitesTabOf("/forms/abc123/submissions")).toBe("forms");
    expect(sitesTabOf("/images")).toBe("images");
    expect(sitesTabOf("/stats")).toBe("stats");
  });

  it("finds none for a page no tab holds, or one that only starts like a tab's", () => {
    expect(sitesTabOf("/account")).toBeNull();
    expect(sitesTabOf("/docs/forms")).toBeNull();
    expect(sitesTabOf("/editorial")).toBeNull();
    expect(sitesTabOf("/")).toBeNull();
  });

  it("knows a tab's id from anything else a request might send", () => {
    expect(isSitesTab("quick-edit")).toBe(true);
    expect(isSitesTab("Quick Edit")).toBe(false);
    expect(isSitesTab("account")).toBe(false);
    expect(isSitesTab({ id: "forms" })).toBe(false);
    expect(isSitesTab(undefined)).toBe(false);
    expect(sitesTabLabel("quick-edit")).toBe("Quick Edit");
  });
});

describe("sitesTabsFor", () => {
  const none = { hasGallery: false, hasForm: false, acting: false };

  it("leaves Images and Forms out for an account whose site has no gallery and no form", () => {
    expect(sitesTabsFor(none)).toEqual(["quick-edit", "editor", "stats"]);
  });

  it("shows Forms once the account has a form", () => {
    expect(sitesTabsFor({ ...none, hasForm: true })).toEqual(["quick-edit", "editor", "forms", "stats"]);
  });

  it("shows Forms to an operator acting as the client, form or no form", () => {
    expect(sitesTabsFor({ ...none, acting: true })).toEqual(["quick-edit", "editor", "forms", "stats"]);
    expect(sitesTabsFor({ ...none, hasForm: true, acting: true })).toEqual(["quick-edit", "editor", "forms", "stats"]);
  });

  it("shows Images after the Editor when the site has a gallery, and never for acting alone", () => {
    expect(sitesTabsFor({ ...none, hasGallery: true })).toEqual(["quick-edit", "editor", "images", "stats"]);
    expect(sitesTabsFor({ hasGallery: true, hasForm: true, acting: true })).toEqual(["quick-edit", "editor", "images", "forms", "stats"]);
  });
});
