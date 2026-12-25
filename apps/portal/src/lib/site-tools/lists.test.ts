import { describe, expect, it } from "vitest";
import { canvasLists, entryId, entryIds, newEntry } from "./lists";

const CONTENT = {
  pages: [
    {
      id: "home",
      path: "/",
      title: "Home",
      description: "A bike shop.",
      sections: [
        { id: "plan", cards: [{ id: "one", title: "Free parking" }, { id: "two", title: "Late hours" }] },
        {
          id: "work",
          cards: [
            { id: "truing", eyebrow: "Wheels", title: "Wheel truing", body: "Straight again.", image: { src: "images/a.jpg", alt: "A wheel" }, cta: { label: "Book", href: "/book" } },
            { id: "tune", title: "Tune-up", image: { src: "images/b.jpg", alt: "A bike" } },
          ],
        },
      ],
    },
  ],
  team: [{ id: "ana", name: "Ana", role: "Mechanic" }, { id: "bo", name: "Bo", role: "Mechanic", photo: "images/bo.jpg" }],
  classes: [{ id: "basics", name: "Basics", description: "Fix a flat.", sessions: [{ id: "tue", days: ["tuesday"], starts: "18:00", ends: "19:00" }] }],
  faqs: [],
};
const PLAN = "pages/home/sections/plan/cards";
const WORK = "pages/home/sections/work/cards";
const NONE = { lockedFields: [], fixedLists: [] };
const lists = (guide = {}, rules = {}) => canvasLists(CONTENT, { counts: {}, minimums: {}, ...guide }, { ...NONE, ...rules });

describe("canvasLists", () => {
  it("names each field an item has an input for, needed when every item has it, without what Canopy sets or the alt text", () => {
    expect(lists()[PLAN]).toEqual({ min: 1, max: null, ask: false, fields: [{ key: "title", kind: "text", label: "Card title", required: true }] });
    expect(lists()[WORK]).toMatchObject({
      ask: false,
      fields: [
        { key: "title", kind: "text", required: true },
        { key: "body", kind: "text", required: false },
        { key: "image/src", kind: "image", required: true },
      ],
    });
    expect(lists().team.fields.map((f) => [f.key, f.required])).toEqual([["name", true], ["role", true], ["photo", false]]);
  });

  it("asks in Quick Edit for an item that needs something the canvas has no input for", () => {
    expect(lists().classes.ask).toBe(true);
    expect(lists()["classes/basics/sessions"].ask).toBe(true);
  });

  it("takes the tightest count, and keeps one item whatever the guide says", () => {
    const guide = { counts: { "pages/*/sections/*/cards": 8, [PLAN]: 4 }, minimums: { [PLAN]: 2 } };
    expect(lists(guide)[PLAN]).toMatchObject({ min: 2, max: 4 });
    expect(lists(guide)[WORK]).toMatchObject({ min: 1, max: 8 });
  });

  it("leaves out pages, their sections, an empty list, and one that is fixed or that a lock covers", () => {
    expect(Object.keys(lists())).toEqual([PLAN, WORK, "team", "classes", "classes/basics/sessions"]);
    expect(lists({}, { fixedLists: ["team"] }).team).toBeUndefined();
    expect(lists({}, { lockedFields: ["pages/home/sections/plan"] })[PLAN]).toBeUndefined();
    expect(lists({}, { lockedFields: ["team/*/name"] }).team).toBeUndefined();
    expect(lists({}, { lockedFields: ["site/contact/phone"] }).team).toBeDefined();
  });
});

describe("a new item", () => {
  it("has an id from its text, up to 40 characters, unlike any the list has", () => {
    expect(entryId("Wheel truing", [])).toBe("wheel-truing");
    expect(entryId("Wheel truing", ["wheel-truing", "wheel-truing-2"])).toBe("wheel-truing-3");
    expect(entryId("The parts that change week to week: schedules, menus", [])).toBe("the-parts-that-change-week-to-week");
    expect(entryId("Café & crème", [])).toBe("cafe-creme");
    expect(entryId("!!!", [])).toBe("item");
    expect(entryId("x".repeat(70), [])).toBe("x".repeat(40));
  });

  it("holds each value at its address", () => {
    expect(newEntry("a", [["title", "A"], ["image/src", "upload:1"], ["image/alt", "A wheel"]])).toEqual({
      id: "a",
      title: "A",
      image: { src: "upload:1", alt: "A wheel" },
    });
  });

  it("is looked for in the list its address names", () => {
    expect(entryIds(CONTENT, "team")).toEqual(["ana", "bo"]);
    expect(entryIds(CONTENT, "team/ana")).toBeNull();
    expect(entryIds(CONTENT, "team/nobody/x")).toBeNull();
  });
});
