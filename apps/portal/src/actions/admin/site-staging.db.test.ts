import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createAccount, createSite, resetDatabase } from "../../../test/db";
import { resetRequest, signInAs } from "../../../test/next-request";

vi.mock("next/headers", () => import("../../../test/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// The builder is another service; what it is asked is covered beside the staging host's tests.
vi.mock("@/lib/builder-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/builder-client")>("@/lib/builder-client")),
  requestStaging: vi.fn(),
  dropStaging: vi.fn(async () => ({ ok: true })),
}));
vi.stubEnv("STAGING_URL", "https://staging.example.com");
const log = vi.spyOn(console, "log").mockImplementation(() => {});

const actions = await import("./site-staging");

beforeEach(async () => {
  resetRequest();
  await resetDatabase();
  log.mockClear();
});

async function site() {
  const { account, user } = await createAccount({ planCode: "SITES" });
  const { id } = await createSite(account.id);
  await prisma.site.update({ where: { id }, data: { repoUrl: "https://github.com/example/site.git" } });
  return { id, user };
}

describe("the Staging card's actions", () => {
  it("refuse anyone but a Global Admin, the site's own client included", async () => {
    const { id, user } = await site();
    await signInAs(user.id);
    for (const call of [() => actions.turnOnSiteStaging(id, "staging"), () => actions.updateSiteStaging(id), () => actions.replaceSiteStagingLink(id), () => actions.turnOffSiteStaging(id)]) {
      await expect(call()).rejects.toThrow();
    }
    expect(await prisma.siteStaging.count()).toBe(0);
  });

  it("turn staging on, make a new link, and turn it off, each logged with who did it", async () => {
    const { id } = await site();
    const { user: admin } = await createAccount({ roleCode: "GLOBAL_ADMIN" });
    await signInAs(admin.id);

    expect(await actions.turnOnSiteStaging(id, "bad..branch")).toHaveProperty("error");
    expect(await actions.turnOnSiteStaging(id, "staging")).toMatchObject({ success: true });
    expect(await actions.turnOnSiteStaging(id, "staging")).toMatchObject({ error: "Staging is already on for this site." });
    const { token } = await prisma.siteStaging.findUniqueOrThrow({ where: { siteId: id } });
    expect(await actions.replaceSiteStagingLink(id)).toMatchObject({ success: true });
    expect((await prisma.siteStaging.findUniqueOrThrow({ where: { siteId: id } })).token).not.toBe(token);
    expect(await actions.turnOffSiteStaging(id)).toMatchObject({ success: true });
    expect(await actions.updateSiteStaging(id)).toEqual({ error: "Staging is off for this site." });

    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual(
      ["turnOnSiteStaging", "replaceSiteStagingLink", "turnOffSiteStaging"].map((event) => expect.objectContaining({ event, actorEmail: admin.email, siteId: id })),
    );
  });

  it("refuse an id that isn't a string, before any query", async () => {
    const { user: admin } = await createAccount({ roleCode: "GLOBAL_ADMIN" });
    await signInAs(admin.id);
    await expect(actions.turnOffSiteStaging({ not: "" } as unknown as string)).rejects.toThrow("Invalid site id");
    expect(await actions.turnOffSiteStaging("missing")).toEqual({ error: "That site doesn't exist." });
  });
});
