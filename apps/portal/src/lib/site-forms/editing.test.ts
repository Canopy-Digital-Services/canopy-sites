import { applyChanges, type AddressOp, type SiteForm } from "@canopy/site-contract";
import { describe, expect, it } from "vitest";
import { formOps, mergeForm, newQuestion, partAt, problemsIn, savable, tidyForm } from "./editing";

const q = (id: string, more: object = {}) => ({ id, type: "short-text" as const, label: id.toUpperCase(), ...more });
const form = (questions: SiteForm["questions"], more: object = {}): SiteForm => ({ id: "ride", title: "Ride", questions, ...more });
const applied = (was: SiteForm, ops: AddressOp[]) => applyChanges({ forms: [was] }, ops).forms[0];
const ids = (f: SiteForm) => f.questions.map((x) => x.id).join("");

describe("formOps", () => {
  it("takes one form to another, and says nothing when nothing changed", () => {
    const was = form([q("a", { help: "Why" }), q("b"), q("c")], { description: "Before" });
    const now = form([q("d"), q("c", { required: true }), q("a")], { title: "Rides", thanks: "See you there" });
    expect(applied(was, formOps(was, now))).toEqual(now);
    expect(formOps(was, was)).toEqual([]);
  });

  it("reaches every order of a list", () => {
    const was = form([..."abcd"].map((id) => q(id)));
    for (const order of ["abdc", "bcda", "dabc", "dcba", "cadb", "acbd"]) {
      const now = form([...order].map((id) => q(id)));
      expect(ids(applied(was, formOps(was, now)))).toBe(order);
    }
  });

  it("is one op for a question renamed, and one for a question dragged to the end", () => {
    const was = form([q("a"), q("b"), q("c")]);
    expect(formOps(was, form([q("a"), q("b", { label: "Better" }), q("c")]))).toEqual([{ op: "replace", address: "forms/ride/questions/b/label", value: "Better" }]);
    expect(formOps(was, form([q("b"), q("c"), q("a")]))).toEqual([{ op: "move", address: "forms/ride/questions/a" }]);
  });

  it("replaces every question of a form without leaving it empty", () => {
    const was = form([q("a")]);
    expect(formOps(was, form([q("b")])).map((op) => op.op)).toEqual(["add", "remove"]);
  });
});

describe("what saves", () => {
  it("is tidied: one line each, blank options dropped, a blank label its type's name", () => {
    const typed = form([{ id: "a", type: "choose-one", label: " ", help: "  ", required: false, choices: ["Road ", "", "Trail"] }], { title: " My \n ride ", thanks: "" });
    expect(tidyForm(typed)).toEqual(form([{ id: "a", type: "choose-one", label: "Choose one", choices: ["Road", "Trail"] }], { title: "My ride" }));
  });

  it("leaves a part that can't save as the draft has it, and saves the rest", () => {
    const was = form([q("a"), { id: "b", type: "choose-one", label: "B", choices: ["One"] }]);
    const typed = form([q("a", { label: "Better" }), { id: "b", type: "choose-one", label: "New", choices: ["One", "one"] }, q("c", { label: "x".repeat(301) })], { title: "" });
    const problems = problemsIn(typed);
    expect(problems).toEqual({ title: "This can't be empty.", "questions/b": "Options must be different to save.", "questions/c": "Question: 1 character too many" });
    expect(savable(was, typed, problems)).toEqual(form([q("a", { label: "Better" }), was.questions[1]]));
  });

  it("holds a blank option of a form Canopy built, which keeps how many it has", () => {
    const typed = form([{ id: "a", type: "choose-one", label: "A", choices: ["One", ""] }]);
    expect(problemsIn(typed)).toEqual({});
    expect(problemsIn({ ...typed, madeByCanopy: true })).toHaveProperty(["questions/a"]);
  });

  it("holds a date while its year is typed", () => {
    expect(problemsIn(form([q("a")], { closesOn: "0002-06-01" }))).toHaveProperty("closesOn");
    expect(problemsIn(form([q("a")], { closesOn: "2027-06-01" }))).toEqual({});
  });

  it("starts a new question complete", () => {
    for (const type of ["name", "choose-several", "approval"] as const) {
      const added = newQuestion(type);
      expect(added.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(problemsIn(form([added]))).toEqual({});
    }
  });
});

describe("mergeForm", () => {
  const was = form([q("a"), q("b"), q("c")], { thanks: "Thanks" });

  it("keeps what was typed here, and takes what changed there", () => {
    const mine = form([q("a", { label: "Mine " }), q("b"), q("c")], { thanks: "Thanks" });
    const theirs = form([q("a", { help: "Theirs" }), q("b"), q("c")], { thanks: "See you" });
    expect(mergeForm(was, mine, theirs)).toEqual(form([q("a", { label: "Mine ", help: "Theirs" }), q("b"), q("c")], { thanks: "See you" }));
  });

  it("keeps both sides' new questions and neither's removed ones", () => {
    const mine = form([q("a"), q("m"), q("b")]);
    const theirs = form([q("b"), q("c"), q("t")]);
    expect(ids(mergeForm(was, mine, theirs))).toBe("mbt");
  });

  it("keeps the order made here, or else theirs", () => {
    const moved = form([q("c"), q("a"), q("b")]);
    expect(ids(mergeForm(was, moved, form([q("a"), q("t"), q("b"), q("c")])))).toBe("catb");
    expect(ids(mergeForm(was, was, moved))).toBe("cab");
  });
});

it("finds the part an address is in", () => {
  expect(partAt("ride", "forms/ride/questions/a/label")).toBe("questions/a");
  expect(partAt("ride", "forms/ride/title")).toBe("title");
  expect(partAt("ride", "forms/ride/questions")).toBeNull();
  expect(partAt("ride", "forms/other/title")).toBeNull();
});
