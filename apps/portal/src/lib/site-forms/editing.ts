/**
 * Editing a site's form by hand (PRD D68): how the form in the edit page's
 * boxes becomes ops on the site's draft. The page holds the form as typed and
 * the form as the draft last had it, and saves the difference, so an edit
 * someone made to another part of it meanwhile (Quick Edit, another tab)
 * stays. The tool layer holds every rule; what is caught here first is what a
 * person is partway through typing.
 *
 * Every key of a form or a question is carried and compared, whether or not
 * the page has a box for it.
 */
import type { AddressOp, Question, SiteForm } from "@canopy/site-contract";
import { clashingChoices } from "../../../embed/src/choices";
import { defaultLabel, STARTER_OPTIONS } from "@/lib/field-rules";
import { FIELD_TYPES } from "./questions";

/** The contract's limits (`FormSchema`, `QuestionSchema`). */
export const TEXT_MAX = { title: 120, description: 600, thanks: 400 } as const;
const LABEL_MAX = 300;
const HELP_MAX = 200;
const CHOICE_MAX = 120;
const CHOICES_MAX = 30;
export const PLACES_MAX = 10_000;

/** What can't save yet, and why, by part: "title", or "questions/<id>". */
export type Problems = Record<string, string>;

const oneLine = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const questionPart = (id: string) => `questions/${id}`;

function tidyQuestion(q: Question): Question {
  const { help, required, choices, ...rest } = q;
  return {
    ...rest,
    label: oneLine(q.label) || defaultLabel(FIELD_TYPES[q.type]),
    ...(oneLine(help) && { help: oneLine(help) }),
    ...(required && { required }),
    ...(choices && { choices: choices.map(oneLine).filter(Boolean) }),
  };
}

/** The form as it saves: each text on one line, and nothing kept that says nothing. */
export function tidyForm(form: SiteForm): SiteForm {
  const { description, thanks, closesOn, places, ...rest } = form;
  return {
    ...rest,
    title: oneLine(form.title),
    questions: form.questions.map(tidyQuestion),
    ...(oneLine(description) && { description: oneLine(description) }),
    ...(oneLine(thanks) && { thanks: oneLine(thanks) }),
    ...(closesOn && { closesOn }),
    ...(places && { places }),
  };
}

/** How far a text runs past its limit, in words; null while it fits. */
function tooLong(text: string | undefined, max: number): string | null {
  const over = oneLine(text).length - max;
  return over > 0 ? `${over} character${over === 1 ? "" : "s"} too many` : null;
}

function questionProblem(q: Question, fixed: boolean): string | null {
  const label = tooLong(q.label, LABEL_MAX);
  if (label) return `Question: ${label}`;
  const help = tooLong(q.help, HELP_MAX);
  if (help) return `Help text: ${help}`;
  if (!q.choices) return null;
  const choices = q.choices.filter((c) => c.trim());
  // A form Canopy built keeps how many it has, so a blank one can't be dropped.
  if (fixed && choices.length < q.choices.length) return "An option can't be empty.";
  if (choices.length === 0) return "Add at least one option to save.";
  if (choices.length > CHOICES_MAX) return `A question can have ${CHOICES_MAX} options at most.`;
  if (clashingChoices({ options: choices.map((c) => ({ value: c, label: c })) }).size > 0) return "Options must be different to save.";
  const long = choices.find((c) => tooLong(c, CHOICE_MAX));
  return long ? `"${long.slice(0, 20)}…": ${tooLong(long, CHOICE_MAX)}` : null;
}

export function problemsIn(form: SiteForm): Problems {
  const out: Problems = {};
  if (!oneLine(form.title)) out.title = "This can't be empty.";
  for (const key of ["title", "description", "thanks"] as const) {
    const problem = tooLong(form[key], TEXT_MAX[key]);
    if (problem) out[key] = problem;
  }
  // A year part typed is a date to the browser: 0002-06-01 on the way to 2027.
  if (form.closesOn && form.closesOn < "2000") out.closesOn = "Finish the date.";
  if (form.places && form.places > PLACES_MAX) out.places = `${PLACES_MAX.toLocaleString("en-US")} at most`;
  for (const q of form.questions) {
    const problem = questionProblem(q, form.madeByCanopy === true);
    if (problem) out[questionPart(q.id)] = problem;
  }
  return out;
}

/** One part of a form, as `Problems` names it. */
export const partOf = (form: SiteForm, part: string): unknown =>
  part.startsWith("questions/") ? form.questions.find((q) => questionPart(q.id) === part) : (form as Record<string, unknown>)[part];

/** The part of a form that an address in the site's content is in; null for one that is no single part. */
export function partAt(formId: string, address: string | undefined): string | null {
  const [collection, id, key, question] = (address ?? "").split("/");
  if (collection !== "forms" || id !== formId || !key) return null;
  return key === "questions" ? (question ? questionPart(question) : null) : key;
}

/** What of the form can go to the draft now: a part with a problem stays as the draft has it. */
export function savable(was: SiteForm, form: SiteForm, problems: Problems): SiteForm {
  const now = tidyForm(form) as Record<string, unknown> & SiteForm;
  for (const part of Object.keys(problems)) {
    if (part.startsWith("questions/")) continue;
    const before = partOf(was, part);
    if (before === undefined) delete now[part];
    else (now as Record<string, unknown>)[part] = before;
  }
  const questions = now.questions.flatMap((q) => {
    if (!problems[questionPart(q.id)]) return [q];
    const before = was.questions.find((w) => w.id === q.id);
    return before ? [before] : [];
  });
  return { ...now, questions: questions.length ? questions : was.questions };
}

const keysOf = (...of: object[]) => [...new Set(of.flatMap((o) => Object.keys(o)))];

/** The ops that take `was` to `now`, both as they save: a value at a time, and a question added or moved where it stands. */
export function formOps(was: SiteForm, now: SiteForm): AddressOp[] {
  const ops: AddressOp[] = [];
  const values = (address: string, before: object, after: object, not: string[]) => {
    for (const key of keysOf(before, after)) {
      const [from, to] = [(before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key]];
      if (not.includes(key) || same(from, to)) continue;
      ops.push(to === undefined ? { op: "remove", address: `${address}/${key}` } : { op: "replace", address: `${address}/${key}`, value: to });
    }
  };
  const form = `forms/${was.id}`;
  values(form, was, now, ["id", "questions"]);

  // From the last question back, each goes just before the one after it, unless it is there already.
  const standing = was.questions.map((q) => q.id).filter((id) => now.questions.some((q) => q.id === id));
  for (let i = now.questions.length - 1; i >= 0; i--) {
    const q = now.questions[i];
    const next = now.questions[i + 1]?.id;
    const before = next === undefined ? {} : { before: next };
    const at = standing.indexOf(q.id);
    const prior = was.questions.find((p) => p.id === q.id);
    if (prior) values(`${form}/questions/${q.id}`, prior, q, ["id", "type"]);
    if (at >= 0 && standing[at + 1] === next) continue;
    if (at >= 0) standing.splice(at, 1);
    standing.splice(next === undefined ? standing.length : standing.indexOf(next), 0, q.id);
    ops.push(prior ? { op: "move", address: `${form}/questions/${q.id}`, ...before } : { op: "add", address: `${form}/questions`, value: q, ...before });
  }
  // Last, so a form whose every question was replaced is never without one.
  for (const q of was.questions) {
    if (!now.questions.some((n) => n.id === q.id)) ops.push({ op: "remove", address: `${form}/questions/${q.id}` });
  }
  return ops;
}

/** `ids` in the order they are in, with each of `extra` put after what it follows in `from`. */
function weave(ids: string[], extra: string[], from: string[]): string[] {
  const out = [...ids];
  for (const id of extra) {
    const before = from.slice(0, from.indexOf(id)).findLast((p) => out.includes(p));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, id);
  }
  return out;
}

function mergeValues<T extends object>(was: T, mine: T, theirs: T): T {
  const out: Record<string, unknown> = {};
  for (const key of keysOf(mine, theirs)) {
    const [w, m, t] = [was, mine, theirs].map((o) => (o as Record<string, unknown>)[key]);
    const value = same(w, m) ? t : m;
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

/**
 * The form on the page once the draft has moved to `theirs`: what this page
 * changed since `was` stays as typed, and the rest is the draft's. A question
 * either side removed is gone.
 */
export function mergeForm(was: SiteForm, mine: SiteForm, theirs: SiteForm): SiteForm {
  const ids = (form: SiteForm) => form.questions.map((q) => q.id);
  const [w, m, t] = [ids(was), ids(mine), ids(theirs)];
  const stays = (id: string) => (m.includes(id) && t.includes(id)) || !w.includes(id);
  const both = (order: string[]) => order.filter((id) => m.includes(id) && t.includes(id));
  const moved = !same(m.filter((id) => w.includes(id)), w.filter((id) => m.includes(id)));
  const added = (order: string[]) => order.filter((id) => !w.includes(id) && !both(m).includes(id));
  const order = weave(weave(both(moved ? m : t), added(t), t), added(m), m).filter(stays);

  const find = (form: SiteForm, id: string) => form.questions.find((q) => q.id === id);
  const questions = order.map((id) => {
    const [a, b, c] = [find(was, id), find(mine, id), find(theirs, id)];
    return b && c ? mergeValues(a ?? c, b, c) : (b ?? c)!;
  });
  return { ...mergeValues(was, mine, theirs), questions };
}

/** A new question, complete as it is added, so it saves at once. Its id is never another's: answers to a question that was removed are kept under theirs. */
export function newQuestion(type: Question["type"]): Question {
  const choices = type === "choose-one" || type === "choose-several";
  return {
    id: `${type}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`,
    type,
    label: defaultLabel(FIELD_TYPES[type]),
    ...(choices && { choices: STARTER_OPTIONS.map((o) => o.label) }),
  };
}
