import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { closeHelpRequest, listHelpRequestsForOperator, listOwnHelpRequests } from "@/lib/site-tools/help-requests";
import { createAccount, createMember, createSite, resetDatabase } from "../../test/db";
import { resetRequest, signInAs } from "../../test/next-request";

const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn<(mail: { to: unknown; subject: string; text: string; html: string }) => Promise<boolean>>(async () => true) }));
vi.mock("@/lib/email", () => ({ sendEmail }));
vi.mock("next/headers", () => import("../../test/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.stubEnv("STAGING_URL", "https://staging.example.com");

const { answerStaging } = await import("./staging");
const { GET: back } = await import("@/app/auth/back/route");

const COMMIT = "a".repeat(40);
const TOKEN = "t".repeat(43);
const HERE = { commit: COMMIT, page: "/services" };

/** A staged site showing COMMIT, and its account's owner. */
async function staged() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const { id } = await createSite(account.id);
  const build = { buildId: "s1", buildStatus: "SUCCEEDED" as const, buildRequestedAt: new Date(), shownBuildId: "s1", shownCommit: COMMIT };
  await prisma.siteStaging.create({ data: { siteId: id, branch: "staging", token: TOKEN, ...build } });
  return { id, accountId: account.id, user };
}

beforeEach(async () => {
  resetRequest();
  await resetDatabase();
  resetRateLimits();
  sendEmail.mockClear();
});

describe("answering a staged site", () => {
  it("records an approval as the person signed in, and publishes nothing", async () => {
    const { id, accountId, user } = await staged();
    await signInAs(user.id);
    expect(await answerStaging(id, "APPROVAL", { ...HERE, message: "not kept" })).toEqual({ url: `https://staging.example.com/_staging/open/${TOKEN}?page=%2Fservices` });
    expect(await prisma.helpRequest.findMany()).toMatchObject([
      { siteId: id, stagingKind: "APPROVAL", status: "OPEN", createdByUserId: user.id, actAsId: null, message: "", stagedCommit: COMMIT, pagePath: "/services" },
    ]);
    expect(await prisma.changeSet.count()).toBe(0);
    // It asks for nothing, so it isn't among what they asked for.
    expect(await listOwnHelpRequests(accountId)).toEqual([]);
  });

  it("sends a change to Canopy, lists it with the account's own requests, and emails them the note it is closed with", async () => {
    const { user: operator } = await createAccount({ roleCode: "GLOBAL_ADMIN" });
    const { id, accountId, user } = await staged();
    await prisma.user.update({ where: { id: user.id }, data: { name: "Ana B" } });
    await prisma.helpRequest.create({ data: { siteId: id, message: "Hi", summary: "From Quick Edit", status: "OPEN", sentAt: new Date(0) } });
    await signInAs(user.id);
    expect(await answerStaging(id, "CHANGE", { ...HERE, message: " Make it <b>bigger</b> " })).toEqual({ url: expect.stringMatching(/\?page=%2Fservices#canopy-sent$/) });

    expect(await listOwnHelpRequests(accountId)).toMatchObject([{ summary: "Make it <b>bigger</b>", status: "OPEN" }, { summary: "From Quick Edit" }]);
    const [mail] = sendEmail.mock.calls[0];
    expect(mail.to).toEqual([operator.email]);
    expect(mail.text).toContain("Ana B asked for a change");
    expect(mail.text).toContain("About: /services, aaaaaaa");
    expect(mail.html).toContain("Make it &lt;b&gt;bigger&lt;/b&gt;");

    const [{ id: request }] = await listHelpRequestsForOperator({ siteId: id });
    expect(await closeHelpRequest({ userId: operator.id, email: operator.email }, request, { status: "DONE", note: "Bigger now." })).toEqual({ emailed: true });
    expect(sendEmail.mock.calls[1][0].to).toBe(user.email);
  });

  it("takes an operator's answer, and nobody else's", async () => {
    const { id, accountId } = await staged();
    await expect(answerStaging(id, "APPROVAL", HERE)).rejects.toThrow();
    const { user: outsider } = await createAccount({ planCode: "SITES" });
    await signInAs(outsider.id);
    expect(await answerStaging(id, "APPROVAL", HERE)).toHaveProperty("error");
    expect(await answerStaging("missing", "APPROVAL", HERE)).toHaveProperty("error");
    await expect(answerStaging({ not: "" } as unknown as string, "APPROVAL", HERE)).rejects.toThrow("Invalid site id");
    expect(await prisma.helpRequest.count()).toBe(0);

    const { user: operator } = await createAccount({ roleCode: "GLOBAL_ADMIN" });
    await signInAs(operator.id);
    expect(await answerStaging(id, "APPROVAL", HERE)).toHaveProperty("url");
    expect(sendEmail).toHaveBeenCalledTimes(1);

    // Acting as the client, it is marked so and emails nobody.
    const actAs = await prisma.actAs.create({ data: { operatorUserId: operator.id, accountId } });
    await prisma.session.updateMany({ where: { userId: operator.id }, data: { actAsId: actAs.id } });
    expect(await answerStaging(id, "CHANGE", { ...HERE, message: "Shorter" })).toHaveProperty("url");
    expect(await prisma.helpRequest.findFirst({ where: { stagingKind: "CHANGE" } })).toMatchObject({ actAsId: actAs.id, createdByUserId: operator.id });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("takes a change from anyone on the account, and an approval from its admin alone", async () => {
    const { id, accountId, user } = await staged();
    await prisma.user.update({ where: { id: user.id }, data: { name: "Ana B" } });
    const member = await createMember(accountId);
    await signInAs(member.id);
    expect(await answerStaging(id, "APPROVAL", HERE)).toEqual({ error: "Only Ana B can approve." });
    expect(await prisma.helpRequest.count()).toBe(0);
    expect(await answerStaging(id, "CHANGE", { ...HERE, message: "Shorter" })).toHaveProperty("url");
    expect(await prisma.helpRequest.findMany()).toMatchObject([{ stagingKind: "CHANGE", createdByUserId: member.id }]);
  });

  it("approves only the version they saw, and still takes words about an older one", async () => {
    const { id, user } = await staged();
    await signInAs(user.id);
    const old = { ...HERE, commit: "b".repeat(40) };
    expect(await answerStaging(id, "APPROVAL", old)).toHaveProperty("error");
    expect(await answerStaging(id, "CHANGE", { ...old, message: "Shorter" })).toHaveProperty("url");
    expect(await prisma.helpRequest.findMany()).toMatchObject([{ stagingKind: "CHANGE", stagedCommit: null }]);
  });

  it("refuses an answer it can't read, no words or too many, and one after staging is off", async () => {
    const { id, user } = await staged();
    await signInAs(user.id);
    expect(await answerStaging(id, "PUBLISH" as "CHANGE", HERE)).toHaveProperty("error");
    for (const message of [undefined, "  ", "x".repeat(2001)]) expect(await answerStaging(id, "CHANGE", { ...HERE, message })).toHaveProperty("error");
    await prisma.siteStaging.deleteMany();
    expect(await answerStaging(id, "APPROVAL", HERE)).toHaveProperty("error");
    expect(await prisma.helpRequest.count()).toBe(0);
  });
});

it("a link into the portal goes by way of signing in, and never elsewhere", async () => {
  const go = async (to: string) => (await back(new NextRequest(`https://sites.example.com/auth/back?to=${encodeURIComponent(to)}`))).headers.get("location");
  const page = "/staging/abc/approve?commit=1&page=%2F";
  expect(await go(page)).toBe(`/login?back=${encodeURIComponent(page)}`);
  await signInAs((await createAccount()).user.id);
  expect(await go(page)).toBe(page);
  for (const to of ["//evil.example", "/..//evil.example", "https://evil.example", ""]) expect(await go(to)).toBe("/");
});
