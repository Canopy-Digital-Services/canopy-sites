/**
 * A form's submissions as its list shows them. The caller has already
 * resolved the form through `getOwnedForm`, so these go by its row.
 */
import { Prisma, SubmissionStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { buildSubmissionPreview } from "@/lib/submission-preview";

export type SubmissionListItem = { id: string; createdAt: string; status: string; preview: string };

type ListedForm = { id: string; fields: { name: string; type: string; options: unknown }[] };

/** What each filter shows: All leaves out archived and spam, and only Spam shows spam. */
function filterWhere(status: string): Prisma.SubmissionWhereInput {
  if (status === "spam") return { isSpam: true };
  if (status === "all") return { isSpam: false, status: { not: "ARCHIVED" } };
  return { isSpam: false, status: status.toUpperCase() as SubmissionStatus };
}

/**
 * The ids of a form's submissions holding every word of `query`, each in an
 * answer or in the sender's name, email, or phone. A query that is a phone
 * number, however it is written, also matches by its digits.
 */
async function matchingIds(formId: string, query: string): Promise<string[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const digits = /^[\d\s().+-]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const everyWord = Prisma.join(
    words.map(
      (word) => Prisma.sql`(
        strpos(lower(concat_ws(' ', s.name, s.email, s.phone)), ${word}) > 0
        OR EXISTS (
          SELECT 1 FROM jsonb_path_query(s.data, '$.** ? (@.type() == "string" || @.type() == "number")') AS answer
          WHERE strpos(lower(answer #>> '{}'), ${word}) > 0
        )
      )`
    ),
    " AND "
  );
  const byPhone = digits.length >= 3 ? Prisma.sql`OR strpos(s.phone, ${digits}) > 0` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM submissions s WHERE s."formId" = ${formId} AND ((${everyWord}) ${byPhone})`;
  return rows.map((row) => row.id);
}

/** The newest `take` submissions under a filter, and whether there are more. */
export async function listSubmissions(
  form: ListedForm,
  { status, query = "", take = 50 }: { status: string; query?: string; take?: number }
): Promise<{ submissions: SubmissionListItem[]; hasMore: boolean }> {
  const rows = await prisma.submission.findMany({
    where: {
      formId: form.id,
      ...filterWhere(status),
      ...(query.trim() ? { id: { in: await matchingIds(form.id, query) } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: take + 1,
  });
  return {
    submissions: rows.slice(0, take).map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      status: row.status,
      preview: buildSubmissionPreview(form.fields, row.data as Record<string, unknown>),
    })),
    hasMore: rows.length > take,
  };
}
