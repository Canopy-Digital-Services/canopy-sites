/**
 * Who sent a submission, kept in its own columns so it can be searched,
 * replied to, and called: the first answered question of each type, in the
 * form's order. The migration submission_contact filled in the rows from
 * before the columns by the same rule.
 */
import { formatFieldValue } from "@/lib/composite-format";
import { isValidEmail, normalizeEmail } from "@/lib/validation";
import { phoneNumber } from "../../embed/src/phone";

type ContactField = { name: string; type: string; options: unknown };

export type SubmissionContact = { name: string | null; email: string | null; phone: string | null };

export function contactOf(fields: ContactField[], data: Record<string, unknown>): SubmissionContact {
  const first = (type: string, read: (value: unknown, field: ContactField) => string | null) => {
    for (const field of fields) {
      const value = field.type === type ? read(data[field.name], field) : null;
      if (value) return value;
    }
    return null;
  };

  return {
    name: first("NAME", (value, field) => formatFieldValue("NAME", value, field.options).trim()),
    // Checked again: the single-field route stores what it was sent.
    email: first("EMAIL", (value) =>
      typeof value === "string" && isValidEmail(value.trim()) ? normalizeEmail(value) : null
    ),
    phone: first("PHONE", (value) => {
      const number = value && typeof value === "object" ? (value as { number?: unknown }).number : value;
      return typeof number === "string" ? phoneNumber(number) : null;
    }),
  };
}
