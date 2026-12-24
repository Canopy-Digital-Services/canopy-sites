import { describe, expect, it } from "vitest";
import { cardById, loadContent, sectionById } from "../src/index.js";

const site = {
  name: "Harbor Street Cycles",
  description: "A neighborhood bike shop.",
  contact: { phone: "(555) 010-0199" },
  socials: [
    { id: "yelp", network: "yelp", url: "https://example.com/yelp" },
    { id: "forum", network: "other", url: "https://example.com/forum" },
    { id: "instagram", network: "instagram", url: "https://example.com/ig", handle: "@harborstreet" },
  ],
};
const pages = [
  {
    id: "home",
    path: "/",
    navLabel: "Home",
    title: "Harbor Street Cycles",
    description: "Repairs and rentals.",
    sections: [{ id: "steps", cards: [{ id: "drop-off", title: "Drop it off" }] }],
  },
  { id: "rentals", path: "/rentals", title: "Rentals", description: "Bikes by the day.", sections: [] },
];
const withPhone = (phone?: string) => loadContent({ site: { ...site, contact: { phone } }, pages }).phone;

describe("loadContent", () => {
  it("returns the collections it was given", () => {
    const content = loadContent({ site, pages, faqs: [{ id: "tubes", question: "Do you sell tubes?", answer: "Yes." }] });
    expect(content.site.name).toBe("Harbor Street Cycles");
    expect(content.faqs[0].answer).toBe("Yes.");
    expect(content).not.toHaveProperty("team");
  });

  it("throws every violation at once, each by collection and path", () => {
    const load = () => loadContent({ site: { ...site, name: "" }, pages: [{ ...pages[0], path: "home" }] });
    expect(load).toThrow(/^ {2}site\/name: /m);
    expect(load).toThrow(/^ {2}pages\/0\/path: /m);
  });

  it("finds a page, and throws on one the content doesn't have", () => {
    const { pageById } = loadContent({ site, pages });
    expect(pageById("rentals").path).toBe("/rentals");
    expect(() => pageById("repairs")).toThrow('no page with id "repairs"');
  });

  it("lists the pages by menu label, or title where there is none", () => {
    expect(loadContent({ site, pages }).nav).toEqual([
      { href: "/", label: "Home" },
      { href: "/rentals", label: "Rentals" },
    ]);
  });

  it("gives the socials on the networks asked for, in content order", () => {
    const { socialsOn } = loadContent({ site, pages });
    expect(socialsOn("instagram", "yelp", "tiktok").map((s) => s.label)).toEqual(["Yelp", "Instagram"]);
    expect(socialsOn("instagram")[0]).toMatchObject({ url: "https://example.com/ig", handle: "@harborstreet" });
  });
});

describe("phone", () => {
  it("gives a ten-digit number, with or without its 1, a link and a structured form", () => {
    expect(withPhone("(555) 010-0199")).toEqual({ display: "(555) 010-0199", href: "tel:+15550100199", schema: "+1-555-010-0199" });
    expect(withPhone("1 555.010.0199")?.href).toBe("tel:+15550100199");
  });

  it("uses any other number as it is", () => {
    expect(withPhone("311")).toEqual({ display: "311", href: "tel:311", schema: "311" });
  });

  it("is undefined when the site has none", () => {
    expect(withPhone()).toBeUndefined();
  });
});

describe("sections and cards", () => {
  it("are undefined when the content leaves them out", () => {
    const home = loadContent({ site, pages }).pageById("home");
    expect(cardById(sectionById(home, "steps"), "drop-off")?.title).toBe("Drop it off");
    expect(cardById(sectionById(home, "steps"), "pick-up")).toBeUndefined();
    expect(cardById(sectionById(home, "reviews"), "any")).toBeUndefined();
  });
});
