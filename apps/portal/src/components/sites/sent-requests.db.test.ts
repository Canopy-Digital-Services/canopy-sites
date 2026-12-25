import { beforeEach, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { prisma } from "@/lib/db";
import { createAccount, createSite, resetDatabase } from "../../../test/db";
import { SentRequests } from "./sent-requests";

beforeEach(resetDatabase);

it("lists what the account asked for, with where each stands, whether or not its site is live", async () => {
  const { account } = await createAccount({ planCode: "SITES" });
  const { id: siteId } = await createSite(account.id, { productionHostnames: [] });
  const html = async () => renderToStaticMarkup(await SentRequests({ accountId: account.id }));
  expect(await html()).toBe("");

  const sent = { siteId, message: "x", sentAt: new Date() };
  await prisma.helpRequest.createMany({
    data: [
      { ...sent, summary: "Bigger prices", stagingKind: "CHANGE", status: "DONE", note: "Two sizes up." },
      { ...sent, summary: "Approved", stagingKind: "APPROVAL", status: "OPEN" },
    ],
  });
  expect(await html()).toMatch(/Bigger prices.*Done.*Two sizes up\./);
  expect(await html()).not.toContain("Approved");
});
