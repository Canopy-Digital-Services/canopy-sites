/**
 * The portal's copy of a site's forms. A site's `forms` content says what
 * each form asks (`@canopy/site-contract`); this keeps a `Form` row and its
 * `Field` rows saying the same, so the Forms tab, the notification emails and
 * the public route work from the tables they already read. It runs on every
 * read of a site's published content and after each publish.
 *
 * Nothing here deletes: a question that left is retired, so the answers it
 * got keep their label, and a form that left closes and keeps its responses.
 */
import { FormsSchema, serviceIndex, type Category, type Question, type RawContent, type SiteForm } from "@canopy/site-contract";
import { FieldType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { everyoneNotified } from "@/lib/notify-addresses";
import { startOfDayIn } from "@/lib/stats/range";

const FIELD_TYPES: Record<Question["type"], FieldType> = {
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

/** A form's questions as its card draws them (sites-form-card.tsx), for a form still in the draft, which has no rows. */
export function drawnQuestions(entry: SiteForm, content: RawContent) {
  const services = [...serviceIndex((content.services ?? []) as Category[]).values()].map((s) => s.name);
  return entry.questions.slice(0, 5).map((q) => ({ id: q.id, type: FIELD_TYPES[q.type], label: q.label, options: optionsOf(q, services) }));
}

type FormSite = { id: string; accountId: string };
type CopiedSite = FormSite & { slug: string; account: { timeZone: string } };

/** Brings the site's form rows in line with its content. Never throws: a site can be read and edited whatever happens here. */
export async function copySiteForms(site: CopiedSite, content: RawContent): Promise<void> {
  // A site with no forms file isn't keeping its forms in its content: a form tied to it by hand, ahead of the file, stays open.
  if (content.forms === undefined) return;
  try {
    const parsed = FormsSchema.safeParse(content.forms);
    if (!parsed.success) throw new Error("The site's forms content breaks the contract");
    const services = [...serviceIndex((content.services ?? []) as Category[]).values()].map((s) => s.name);
    const rows = await prisma.form.findMany({ where: { siteId: site.id }, include: { fields: true } });

    for (const entry of parsed.data) {
      const row = rows.find((r) => r.key === entry.id) ?? (await createRow(site, entry));
      await copyForm(site, entry, row);
      await copyQuestions(entry.questions, services, row);
    }

    const gone = rows.filter((r) => r.published && !parsed.data.some((entry) => entry.id === r.key));
    if (gone.length) await prisma.form.updateMany({ where: { id: { in: gone.map((r) => r.id) } }, data: { published: false } });
  } catch (err) {
    console.error(JSON.stringify({ event: "site_forms_not_copied", slug: site.slug, message: (err as Error).message }));
  }
}

type Row = Prisma.FormGetPayload<{ include: { fields: true } }>;

/** The form's row, made now for a form that isn't published yet: closed, until the copy finds it on the site. */
export async function siteFormRow(site: FormSite, entry: SiteForm): Promise<{ id: string }> {
  const row = await prisma.form.findUnique({ where: { siteId_key: { siteId: site.id, key: entry.id } }, select: { id: true } });
  return row ?? createRow(site, entry, false);
}

async function createRow(site: FormSite, entry: SiteForm, published = true): Promise<Row> {
  const taken = await prisma.form.findMany({ where: { accountId: site.accountId, slug: { startsWith: entry.id } }, select: { slug: true } });
  let slug = entry.id;
  for (let n = 2; taken.some((f) => f.slug === slug); n++) slug = `${entry.id}-${n}`;
  return prisma.form.create({
    data: { accountId: site.accountId, siteId: site.id, key: entry.id, name: entry.title, slug, published, ...(await everyoneNotified(site.accountId)) },
    include: { fields: true },
  });
}

async function copyForm(site: CopiedSite, entry: SiteForm, row: Row): Promise<void> {
  const wanted = {
    name: entry.title,
    title: entry.title,
    description: entry.description ?? null,
    successMessage: entry.thanks ?? null,
    stopAt: entry.closesOn ? endOfDay(entry.closesOn, site.account.timeZone) : null,
    maxSubmissions: entry.places ?? null,
    turnstile: Boolean(entry.turnstile),
    ownerMade: !entry.madeByCanopy,
    published: true,
  };
  if (differs(wanted, row)) await prisma.form.update({ where: { id: row.id }, data: wanted });
}

async function copyQuestions(questions: Question[], services: string[], row: Row): Promise<void> {
  for (const [order, q] of questions.entries()) {
    const wanted = {
      type: FIELD_TYPES[q.type],
      label: q.label,
      required: q.required ?? false,
      order,
      helpText: q.help ?? null,
      options: optionsOf(q, services),
      validation: null,
      retiredAt: null,
    };
    const field = row.fields.find((f) => f.name === q.id);
    if (field && !differs(wanted, field)) continue;
    const data = { ...wanted, options: wanted.options ?? Prisma.DbNull, validation: Prisma.DbNull };
    // An upsert: two reads of the site can be adding the same question.
    await prisma.field.upsert({ where: { formId_name: { formId: row.id, name: q.id } }, create: { formId: row.id, name: q.id, ...data }, update: data });
  }
  const left = row.fields.filter((f) => !f.retiredAt && !questions.some((q) => q.id === f.name));
  if (left.length) await prisma.field.updateMany({ where: { id: { in: left.map((f) => f.id) } }, data: { retiredAt: new Date() } });
}

function optionsOf(q: Question, services: string[]) {
  // One box, whose answer is the name as typed.
  if (q.type === "name") return { parts: ["single"] };
  if (q.type !== "choose-one" && q.type !== "choose-several") return null;
  const choices = q.choicesFrom ? [...new Set(services)] : (q.choices ?? []);
  return { options: choices.map((c) => ({ value: c, label: c })) };
}

function differs(wanted: Record<string, unknown>, row: Record<string, unknown>): boolean {
  return Object.entries(wanted).some(([k, v]) => !same(v, row[k]));
}

/** Equal as JSON, whatever order the keys come in: Postgres gives a JSON column's keys back in its own. */
function same(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The instant a closing day ends where the business is. */
function endOfDay(date: string, timeZone: string): Date {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return startOfDayIn(next.toISOString().slice(0, 10), timeZone);
}
