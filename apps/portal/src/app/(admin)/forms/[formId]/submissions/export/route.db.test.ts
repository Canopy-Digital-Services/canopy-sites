import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { createAccount, createForm, resetDatabase } from "../../../../../../../test/db";
import { resetRequest, signInAs } from "../../../../../../../test/next-request";

vi.mock("next/headers", () => import("../../../../../../../test/next-request"));

const { GET } = await import("./route");

beforeEach(async () => {
  resetRequest();
  await resetDatabase();
});

it("puts a name kept as plain text, from before its question was a name, in the name column", async () => {
  const { account, user } = await createAccount();
  const form = await createForm(account.id, user.id);
  await prisma.field.create({
    data: { formId: form.id, name: "name", type: "NAME", label: "Name", order: 0, options: { parts: ["single"] } },
  });
  await prisma.submission.createMany({
    data: [
      { formId: form.id, meta: {}, data: { name: "Old Sam" } },
      { formId: form.id, meta: {}, data: { name: { single: "New Kim" } } },
    ],
  });
  await signInAs(user.id);

  const res = await GET(new NextRequest("http://localhost/export"), { params: Promise.resolve({ formId: form.id }) });
  const csv = await res.text();
  expect(csv).toContain('"name_single"');
  expect(csv).toContain('"Old Sam"');
  expect(csv).toContain('"New Kim"');
});
