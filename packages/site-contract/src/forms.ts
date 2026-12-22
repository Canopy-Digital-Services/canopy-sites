/**
 * What an answer to a site's form must be, run by the page before it sends
 * and by the portal when it arrives. Its own import path
 * (`@canopy/site-contract/forms`), with nothing imported at runtime, so a
 * page's script carries these checks and not the whole contract.
 */
import type { QuestionType, SiteForm } from "./schemas.js";

export type { Question, QuestionType, SiteForm } from "./schemas.js";

/** The longest answer each type takes. */
export const ANSWER_MAX: Record<QuestionType, number> = {
  name: 200,
  email: 254,
  phone: 30,
  "short-text": 200,
  "long-text": 10_000,
  "choose-one": 200,
  "choose-several": 200,
  date: 10,
  number: 30,
  approval: 1000,
};

/**
 * What a form sends besides its answers, which can never be a question's id:
 * a box no person sees, the seconds from the page opening to Send (set by the
 * page's script), the page's own path, and Turnstile's token.
 */
export const DECOY_FIELD = "_website";
export const SECONDS_FIELD = "_seconds";
export const PAGE_FIELD = "_page";
export const TURNSTILE_FIELD = "cf-turnstile-response";

const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

function realDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** A US number with its area code, or another country's from its +. */
function realPhone(value: string): boolean {
  const typed = value.replace(/[\s().-]/g, "");
  if (/^\+(?!1)/.test(typed)) return /^\+\d{7,15}$/.test(typed);
  return /^\+?1?\d{10}$/.test(typed);
}

/** What is wrong with one thing a visitor typed or picked, or null. Leaving a question out is `missingAnswer`'s. */
export function answerIssue(type: QuestionType, value: string): string | null {
  const answer = value.trim();
  if (!answer) return null;
  if (answer.length > ANSWER_MAX[type]) return `Use ${ANSWER_MAX[type].toLocaleString("en-US")} characters or fewer.`;
  switch (type) {
    case "email":
      return EMAIL.test(answer) ? null : "Enter an email address, like name@example.com.";
    case "phone":
      return realPhone(answer) ? null : "Enter a phone number with its area code, like (201) 555-0123.";
    case "date":
      return realDate(answer) ? null : "Enter a real date.";
    case "number":
      return /^-?(\d+\.?\d*|\.\d+)$/.test(answer.replace(/[,\s]/g, "")) ? null : "Enter a number, like 10.";
    default:
      return null;
  }
}

/** What to say when a required question is left out. Only the page says it: the portal takes the response as it came. */
export function missingAnswer(type: QuestionType): string {
  if (type === "choose-one") return "Choose one.";
  if (type === "choose-several") return "Choose at least one.";
  if (type === "approval") return "Check the box to continue.";
  return "Answer this question.";
}

/** Whether a form's closing day has passed. `today` is YYYY-MM-DD; the closing day itself is still open. */
export function isClosed(form: Pick<SiteForm, "closesOn">, today: string): boolean {
  return form.closesOn !== undefined && today > form.closesOn;
}
