/**
 * What the tool layer adds for a site's forms: the limits an owner's edit
 * keeps to whatever the model writes (`check` in index.ts runs them, beside
 * the contract), and what quick edit is told about a form it changed.
 */

import type { Question, RawContent, SiteForm } from "@canopy/site-contract";
import { isClosed } from "@canopy/site-contract/forms";
import type { ToolIssue } from "./index";

export const QUESTIONS_PER_FORM = 12;
export const OPEN_FORMS_PER_SITE = 10;

/** Things a form on a small business's site has no reason to hold. */
const NEVER_ASKED: Array<[what: string, pattern: RegExp]> = [
  ["a password", /\b(passwords?|passcodes?|pin (code|number))\b/i],
  ["a card number", /\b((credit|debit|bank|payment)[ -]?cards? (numbers?|details|info(rmation)?)|card numbers?|cvv|cvc|(card )?security codes?)\b/i],
  ["a bank account", /\b(bank account|bank details|(account|routing) numbers?|iban|sort code)\b/i],
  [
    "a government ID",
    /\b(ssn|social security|social insurance number|tax(payer)? id|national id|government[ -](issued )?id|passport (numbers?|no\.?)|(driver'?s?|driving) licen[cs]e (numbers?|no\.?)|(driver'?s?|driving) licen[cs]e #)/i,
  ],
];

/** The site's forms; none for content whose forms aren't a list. */
export const formsIn = (content: RawContent): SiteForm[] => (Array.isArray(content.forms) ? (content.forms as SiteForm[]) : []);

/** Everything a question says to a visitor. */
const wordsOf = (q: Question) => [q.label, q.help, ...(q.choices ?? [])].filter(Boolean).join("\n").replace(/[\u2018\u2019]/g, "'");

/**
 * What an edit does to the site's forms that it can't: compared with the
 * published content, so a form already past a limit never refuses an edit to
 * something else. `after` has passed the contract.
 */
export function formIssues(published: RawContent, after: RawContent, today: string): ToolIssue[] {
  const before = formsIn(published);
  const now = formsIn(after);
  const out: ToolIssue[] = [];
  const add = (at: number, path: string, address: string, message: string) => out.push({ collection: "forms", path: `/${at}${path}`, address, message });

  now.forEach((form, at) => {
    const was = before.find((f) => f.id === form.id);
    const address = `forms/${form.id}`;
    if (!form.madeByCanopy && form.questions.length > Math.max(QUESTIONS_PER_FORM, was?.questions.length ?? 0)) {
      add(at, "/questions", `${address}/questions`, `A form can ask ${QUESTIONS_PER_FORM} questions at most`);
    }
    form.questions.forEach((q, i) => {
      const prior = was?.questions.find((p) => p.id === q.id);
      const where = [at, `/questions/${i}`, `${address}/questions/${q.id}`] as const;
      if (prior && prior.type !== q.type) {
        add(...where, `"${prior.label}" can't become a different kind of question, since its answers are kept as they are. Remove it and add a new question with a new id`);
      }
      if (prior && wordsOf(prior) === wordsOf(q)) return;
      const what = NEVER_ASKED.find(([, pattern]) => pattern.test(wordsOf(q)))?.[0];
      if (what) add(...where, `A form on the site can't ask for ${what}, and rewording the question doesn't change that`);
    });
  });

  const open = (forms: SiteForm[]) => forms.filter((f) => !isClosed(f, today)).length;
  if (open(now) > Math.max(OPEN_FORMS_PER_SITE, open(before))) {
    out.push({ collection: "forms", path: "", address: "forms", message: `A site can have ${OPEN_FORMS_PER_SITE} open forms at most. Remove one that is finished with first` });
  }
  return out;
}

/** The page of a form an owner made, drawn by the site's one template for them. A form Canopy built is on a page of its own. */
export const formPath = (form: Pick<SiteForm, "id" | "madeByCanopy">): string | null => (form.madeByCanopy ? null : `/forms/${form.id}`);
