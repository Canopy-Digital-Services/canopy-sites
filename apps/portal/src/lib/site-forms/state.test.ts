import { describe, expect, it } from "vitest";
import { formState, isCustomForm } from "./state";

const open = { siteId: "s1", published: true, stopAt: null, maxSubmissions: null };
const now = new Date("2027-01-10T12:00:00Z");

describe("formState", () => {
  it("is nothing for a form that takes responses", () => {
    expect(formState(open, 40, now)).toBeNull();
    expect(formState({ ...open, stopAt: new Date("2027-01-11T08:00:00Z"), maxSubmissions: 3 }, 2, now)).toBeNull();
  });

  it("is closed after its closing time, and full at its limit", () => {
    expect(formState({ ...open, stopAt: new Date("2027-01-10T08:00:00Z") }, 0, now)).toBe("closed");
    expect(formState({ ...open, maxSubmissions: 3 }, 3, now)).toBe("full");
  });

  it("knows a site's form that left the site from a form not published yet", () => {
    expect(formState({ ...open, published: false }, 2, now)).toBe("removed");
    expect(formState({ ...open, siteId: null, published: false }, 0, now)).toBe("draft");
  });
});

it("counts a form as the owner's own unless Canopy built it, or it may be an embed in use", () => {
  const form = { siteId: null, ownerMade: false, type: "EMBEDDED" as const, published: false };
  expect(isCustomForm(form)).toBe(true);
  expect(isCustomForm({ ...form, published: true })).toBe(false);
  expect(isCustomForm({ ...form, type: "HOSTED", published: true })).toBe(true);
  expect(isCustomForm({ ...form, siteId: "s", published: true })).toBe(false);
  expect(isCustomForm({ ...form, siteId: "s", ownerMade: true, published: true })).toBe(true);
});
