import { beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getOwnedForm } from "@/lib/data-access/forms";
import { contactOf } from "@/lib/submission-contact";
import { createAccount, createForm, resetDatabase } from "../../../test/db";
import { listSubmissions } from "./submissions";

const FIELDS = [
  { name: "name", type: "NAME", label: "Name", order: 1 },
  { name: "email", type: "EMAIL", label: "Email", order: 2 },
  { name: "phone", type: "PHONE", label: "Phone", order: 3 },
  { name: "message", type: "TEXTAREA", label: "Message", order: 4 },
] as const;

async function formWithSubmissions(extra: Partial<Prisma.SubmissionUncheckedCreateInput>[] = []) {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const { id } = await createForm(account.id, user.id);
  await prisma.field.createMany({ data: FIELDS.map((f) => ({ ...f, formId: id })) });
  const form = await getOwnedForm(id, account.id);

  const add = (key: string, data: Record<string, unknown>, more: object = {}) =>
    prisma.submission.create({
      data: { id: key, formId: id, data: data as Prisma.InputJsonValue, meta: {}, ...contactOf(form.fields, data), ...more },
    });
  await add("ann", {
    name: { first: "Ann", last: "Lee" },
    email: "Ann@Example.com",
    phone: { number: "+12015550123" },
    message: "100% wool, for a Birthday",
  });
  await add("bo", { name: { first: "Bo", last: "Ray" }, message: "Two bikes" });
  await add("cy", { name: { first: "Cy", last: "Lee" } }, { status: "ARCHIVED" });
  await add("junk", { name: { first: "Junk", last: "Lee" } }, { isSpam: true });
  for (const more of extra) await add(more.id!, {}, more);
  return form;
}

const ids = (list: Awaited<ReturnType<typeof listSubmissions>>) => list.submissions.map((s) => s.id).sort();

beforeEach(resetDatabase);

describe("searching a form's submissions", () => {
  it("finds every word in a name, email, phone, or answer, whatever its case", async () => {
    const form = await formWithSubmissions();
    const search = async (query: string) => ids(await listSubmissions(form, { status: "all", query }));

    expect(await search("ann LEE")).toEqual(["ann"]);
    expect(await search("ann@example.com")).toEqual(["ann"]);
    expect(await search("birthday lee")).toEqual(["ann"]);
    expect(await search("(201) 555-0123")).toEqual(["ann"]);
    expect(await search("555 0123")).toEqual(["ann"]);
    expect(await search("bikes")).toEqual(["bo"]);
    expect(await search("bikes lee")).toEqual([]);
  });

  it("takes the text as typed: no wildcards, and never a question's own name", async () => {
    const form = await formWithSubmissions();
    const search = async (query: string) => ids(await listSubmissions(form, { status: "all", query }));

    expect(await search("100%")).toEqual(["ann"]);
    expect(await search("%")).toEqual(["ann"]);
    expect(await search("_")).toEqual([]);
    expect(await search("message")).toEqual([]);
    expect(await search("' OR 1=1 --")).toEqual([]);
    expect(await search("  ")).toEqual(["ann", "bo"]);
  });

  it("stays under the filter and in the form", async () => {
    const form = await formWithSubmissions();
    const other = await createForm(form.accountId, form.createdByUserId!);
    await prisma.submission.create({ data: { formId: other.id, data: { name: "Lee" }, meta: {} } });

    expect(ids(await listSubmissions(form, { status: "all", query: "lee" }))).toEqual(["ann"]);
    expect(ids(await listSubmissions(form, { status: "ARCHIVED", query: "lee" }))).toEqual(["cy"]);
    expect(ids(await listSubmissions(form, { status: "spam", query: "lee" }))).toEqual(["junk"]);
  });
});

it("lists the newest first, and says when there are more", async () => {
  const form = await formWithSubmissions([{ id: "old", createdAt: new Date("2020-01-01") }]);

  const all = await listSubmissions(form, { status: "all" });
  expect(all.hasMore).toBe(false);
  expect(all.submissions.at(-1)?.id).toBe("old");
  expect(await listSubmissions(form, { status: "all", take: 2 })).toMatchObject({ hasMore: true });
});
