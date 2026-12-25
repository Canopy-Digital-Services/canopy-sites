/** A site form's questions as the portal's fields: the types' two names, and a choice question's options. Safe in the browser. */
import type { Question } from "@canopy/site-contract";
import type { FieldType } from "@prisma/client";

/** Where a form in the site's content is edited by hand. */
export const editFormPath = (id: string) => `/forms/edit/${id}`;

export const FIELD_TYPES: Record<Question["type"], FieldType> = {
  name: "NAME",
  email: "EMAIL",
  phone: "PHONE",
  "short-text": "TEXT",
  "long-text": "TEXTAREA",
  "choose-one": "CHOOSE_ONE",
  "choose-several": "CHOOSE_SEVERAL",
  date: "DATE",
  number: "NUMBER",
  approval: "APPROVAL",
};

/** The contract's name for a field's type; undefined for one a site form never has. */
export function questionType(type: FieldType): Question["type"] | undefined {
  return (Object.keys(FIELD_TYPES) as Question["type"][]).find((q) => FIELD_TYPES[q] === type);
}

export function optionsOf(q: Question, services: string[]) {
  // One box, whose answer is the name as typed.
  if (q.type === "name") return { parts: ["single"] };
  if (q.type !== "choose-one" && q.type !== "choose-several") return null;
  const choices = q.choicesFrom ? [...new Set(services)] : (q.choices ?? []);
  return { options: choices.map((c) => ({ value: c, label: c })) };
}
