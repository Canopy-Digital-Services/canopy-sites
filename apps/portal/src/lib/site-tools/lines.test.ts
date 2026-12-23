import { describe, expect, it } from "vitest";
import { lineId, lineLists } from "./lines";

const card = (id: string, title: string) => ({ id, title });
const CONTENT = {
  pages: [
    {
      id: "home",
      path: "/",
      title: "Home",
      sections: [
        { id: "plan", heading: "Our plan", cards: [card("draft", "A free draft"), card("team", "A team on one site")] },
        { id: "steps", cards: [{ id: "talk", title: "Talk", body: "We listen." }] },
        { id: "kinds", cards: [card("menus", "Menus")] },
        { id: "eyebrows", cards: [{ id: "one", eyebrow: "Step one" }] },
      ],
    },
  ],
};

describe("lineLists", () => {
  it("offers only a list the guide counts, of entries holding one text each", () => {
    const counts = { "pages/home/sections/plan/cards": 6, "pages/home/sections/steps/cards": 6, "pages/*/sections/eyebrows/cards": 4 };
    expect(lineLists(CONTENT, counts)).toEqual([{ address: "pages/home/sections/plan/cards", key: "title", ids: ["draft", "team"], max: 6 }]);
  });

  it("gives nothing to a list with no count", () => {
    expect(lineLists(CONTENT, {})).toEqual([]);
  });

  it("takes the smallest count that matches", () => {
    const counts = { "pages/*/sections/*/cards": 8, "pages/home/sections/kinds/cards": 3 };
    expect(lineLists(CONTENT, counts).map((l) => [l.address, l.max])).toEqual([
      ["pages/home/sections/plan/cards", 8],
      ["pages/home/sections/kinds/cards", 3],
    ]);
  });

  it("leaves out a list that is fixed, or that a lock covers from above, on it, or under it", () => {
    const counts = { "pages/home/sections/*/cards": 6 };
    const all = ["pages/home/sections/plan/cards", "pages/home/sections/kinds/cards"];
    expect(lineLists(CONTENT, counts).map((l) => l.address)).toEqual(all);
    expect(lineLists(CONTENT, counts, { fixed: ["pages/home/sections/plan/cards"] }).map((l) => l.address)).toEqual([all[1]]);
    expect(lineLists(CONTENT, counts, { locked: ["pages/home/sections/plan"] }).map((l) => l.address)).toEqual([all[1]]);
    expect(lineLists(CONTENT, counts, { locked: ["pages/*/sections/kinds/cards/*/title"] }).map((l) => l.address)).toEqual([all[0]]);
    expect(lineLists(CONTENT, counts, { locked: ["site/contact/phone"] }).map((l) => l.address)).toEqual(all);
  });

  it("never offers the pages or their sections", () => {
    expect(lineLists(CONTENT, { pages: 5, "pages/*/sections": 9 })).toEqual([]);
  });
});

describe("lineId", () => {
  it("is the text's words, up to 40 characters, unlike any the list has", () => {
    expect(lineId("A team on one site", [])).toBe("a-team-on-one-site");
    expect(lineId("A team on one site", ["a-team-on-one-site"])).toBe("a-team-on-one-site-2");
    expect(lineId("A team on one site", ["a-team-on-one-site", "a-team-on-one-site-2"])).toBe("a-team-on-one-site-3");
    expect(lineId("The parts that change week to week: schedules, menus", [])).toBe("the-parts-that-change-week-to-week");
    expect(lineId("Café & crème", [])).toBe("cafe-creme");
    expect(lineId("!!!", [])).toBe("line");
    expect(lineId("x".repeat(70), [])).toBe("x".repeat(40));
  });
});
