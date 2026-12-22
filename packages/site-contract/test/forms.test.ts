import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { laneViolations, validateContent, type RawContent, type SiteForm } from "../src/index.js";
import { answerIssue, isClosed } from "../src/forms.js";

const contact: SiteForm = {
  id: "contact",
  madeByCanopy: true,
  title: "Contact us",
  questions: [
    { id: "name", type: "name", label: "Your name", required: true },
    { id: "how_can_we_help_you", type: "long-text", label: "How can we help?" },
    { id: "topic", type: "choose-one", label: "What is it about?", choices: ["Repairs", "Sales"] },
  ],
};
const services = [{ id: "bikes", name: "Bikes", services: [{ id: "tune-up", name: "Tune-up", priceLabel: "$60" }] }];

const issues = (content: object) => validateContent(content as RawContent).issues.map((i) => `${i.collection}${i.path}: ${i.message}`);
const withQuestion = (q: object) => ({ forms: [{ ...contact, questions: [q] }] });

describe("forms", () => {
  it("takes a form, with ids that came from Canopy Forms", () => {
    expect(issues({ forms: [contact] })).toEqual([]);
  });

  it("wants a choice question to have choices, once each, and no other question to", () => {
    expect(issues(withQuestion({ id: "a", type: "choose-one", label: "Pick" }))).toEqual([
      "forms/0/questions/0/choices: A choice question needs its choices, or choicesFrom, and not both",
    ]);
    expect(issues(withQuestion({ id: "a", type: "choose-several", label: "Pick", choices: ["Red", "red"] }))).toEqual([
      'forms/0/questions/0/choices/1: "red" is listed twice',
    ]);
    expect(issues(withQuestion({ id: "a", type: "email", label: "Email", choices: ["x"] }))).toEqual([
      "forms/0/questions/0/choices: Only choose-one and choose-several have choices",
    ]);
  });

  it("offers the site's services only where the site has some", () => {
    const form = withQuestion({ id: "a", type: "choose-one", label: "Service", choicesFrom: "services" });
    expect(issues({ ...form, services })).toEqual([]);
    expect(issues(form)).toEqual(["forms/0/questions/0/choicesFrom: This site has no services to choose from"]);
  });

  it("refuses two questions with one id, and an id a form's own fields could have", () => {
    const [name] = contact.questions;
    expect(issues({ forms: [{ ...contact, questions: [name, name] }] })).toEqual(['forms/0/questions/1/id: Duplicate id "name"']);
    expect(issues(withQuestion({ ...name, id: "_website" }))).toHaveLength(1);
  });
});

describe("the lane on forms", () => {
  const lane = (before: object[], after: unknown) =>
    laneViolations({ forms: before }, { forms: after } as RawContent).map((v) => `${v.address}: ${v.reason}`);
  const edit = (form: SiteForm, fn: (f: any) => void) => {
    const copy = structuredClone(form);
    fn(copy);
    return copy;
  };

  it("lets an owner reword a form Canopy built", () => {
    const reworded = edit(contact, (f) => {
      f.title = "Say hello";
      f.thanks = "We'll call you back.";
      f.questions[1].label = "What do you need?";
      f.questions[2].choices[0] = "Repairs and tune-ups";
    });
    expect(lane([contact], [reworded])).toEqual([]);
  });

  it("keeps its questions and how they are answered as Canopy built them", () => {
    const with_ = (fn: (f: any) => void) => lane([contact], [edit(contact, fn)]);
    expect(with_((f) => f.questions.pop())).toContain("forms/contact/questions: form");
    expect(with_((f) => f.questions.push({ id: "fax", type: "phone", label: "Fax" }))).toEqual(["forms/contact/questions: form"]);
    expect(with_((f) => (f.questions[0].required = false))).toEqual(["forms/contact/questions/name/required: form"]);
    expect(with_((f) => f.questions[2].choices.push("Other"))).toEqual(["forms/contact/questions/topic/choices: form"]);
    expect(with_((f) => (f.places = 10))).toEqual(["forms/contact/places: form"]);
    expect(lane([contact], [])).toEqual(["forms/contact: form"]);
  });

  it("leaves the mark to Canopy, both ways", () => {
    const { madeByCanopy: _, ...own } = contact;
    expect(lane([contact], [own])).toEqual(["forms/contact/madeByCanopy: canopy"]);
    expect(lane([], [contact])).toEqual(["forms/contact/madeByCanopy: canopy"]);
  });

  it("lets an owner add a form of their own, change its questions, and remove it", () => {
    const { madeByCanopy: _, ...own } = contact;
    expect(lane([], [own])).toEqual([]);
    expect(lane([own], [edit(own, (f) => f.questions.pop())])).toEqual([]);
    expect(lane([own], [])).toEqual([]);
  });

  it("reports an edit whose forms aren't forms instead of throwing", () => {
    expect(lane([contact], [{ id: "contact", madeByCanopy: true }])).toContain("forms/contact/questions: form");
    expect(lane([contact], [null])).toContain("forms/contact: form");
  });
});

describe("answers", () => {
  it.each([
    ["email", "sam@example.com", true],
    ["email", "sam@example", false],
    ["phone", "(201) 555-0123", true],
    ["phone", "1-201-555-0123", true],
    ["phone", "+44 20 7946 0958", true],
    ["phone", "555-0123", false],
    ["date", "2027-02-28", true],
    ["date", "2027-02-30", false],
    ["number", "1,200", true],
    ["number", "a few", false],
    ["short-text", "x".repeat(201), false],
    ["email", "", true],
  ] as const)("%s %s", (type, value, ok) => {
    expect(answerIssue(type, value) === null).toBe(ok);
  });

  it("keeps a form open through its closing day", () => {
    expect(isClosed({ closesOn: "2027-03-01" }, "2027-03-01")).toBe(false);
    expect(isClosed({ closesOn: "2027-03-01" }, "2027-03-02")).toBe(true);
    expect(isClosed({}, "2027-03-02")).toBe(false);
  });

  it("come from a module that brings nothing with it", async () => {
    const source = await readFile(new URL("../src/forms.ts", import.meta.url), "utf8");
    expect(source.match(/^(import|export) .*from/gm)?.every((line) => /^(import|export) type /.test(line))).toBe(true);
  });
});
