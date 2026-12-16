import { describe, expect, it } from "vitest";
import { PAGE_TEXT_LIMIT, pageText } from "./page-text";

const toSitePath = (href: string) => (href.startsWith("/") && !href.startsWith("//") ? href.replace(/\/$/, "") || "/" : null);

const PAGE = `<!doctype html><html><head><title>Plans | Thistle Boxing Club</title><style>p{color:red}</style></head>
<body>
  <nav><a href="/">Home</a> <a href="/classes/">Classes</a> <a href="https://elsewhere.example/">Partner</a> <a href="#plans">Skip</a></nav>
  <h1 data-canopy-field="pages/plans/hero/headline">Train <span class="mark">with us</span></h1>
  <p data-canopy-field="pages/plans/hero/subheadline">Classes for every level.</p>
  <section>
    <h2>Unlimited</h2>
    <div><span>$120 a month</span><span>$1,200 a year</span></div>
    <p>See the <a href="/classes/">classes</a>.</p>
    <p>For fighters who train every day, or need a coach.</p>
    <ul><li>Every class</li><li>Open gym</li></ul>
  </section>
  <img src="/a.jpg" alt="The ring at night" data-canopy-field="pages/plans/sections/gym/image/src">
  <img src="/logo.svg" alt="">
  <div aria-hidden="true">Decoration</div>
  <p hidden>Hidden text</p>
  <script>window.secret = "not text";</script>
</body></html>`;

describe("a page's text for the model", () => {
  const page = pageText(PAGE, toSitePath);

  it("tags each editable value with its address, once, with its marked words inside", () => {
    expect(page.lines).toContain("[pages/plans/hero/headline] Train with us");
    expect(page.lines).toContain("[pages/plans/hero/subheadline] Classes for every level.");
  });

  it("shows the template's text with no address, one block to a line", () => {
    expect(page.lines).toContain("Unlimited");
    expect(page.lines).toContain("For fighters who train every day, or need a coach.");
    expect(page.lines).toContain("Every class");
    expect(page.lines).toContain("$120 a month $1,200 a year");
    expect(page.lines).toContain("See the classes.");
    expect(page.lines).toContain("Open gym");
  });

  it("names an editable photo and an image's alt text, and leaves out what a visitor can't read", () => {
    expect(page.lines).toContain("[pages/plans/sections/gym/image/src] (image: The ring at night)");
    expect(page.lines.join("\n")).not.toMatch(/Decoration|Hidden text|secret|color:red|logo/);
  });

  it("reads the title and the site's own pages it links to", () => {
    expect(page.title).toBe("Plans | Thistle Boxing Club");
    expect(page.links).toEqual(["/", "/classes"]);
  });

  it("stops a long page at the limit, on a whole line", () => {
    const long = `<body>${Array.from({ length: 2000 }, (_, i) => `<p>Paragraph ${i} ${"x".repeat(40)}</p>`).join("")}</body>`;
    const { lines } = pageText(long, toSitePath);
    expect(lines.join("\n").length).toBeLessThanOrEqual(PAGE_TEXT_LIMIT + 100);
    expect(lines.at(-1)).toBe("(The rest of the page is cut off here.)");
    expect(lines.at(-2)).toMatch(/^Paragraph \d+ x+$/);
  });
});
