import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccount, createSite, resetDatabase } from "../../../../../test/db";

const alerts = vi.hoisted(() => [] as { event: string; fields: Record<string, string | undefined> }[]);
vi.mock("@/lib/alerts", () => ({
  sendAlert: (event: string, fields: Record<string, string | undefined>) => alerts.push({ event, fields }),
}));

const TOKEN = "t".repeat(32);
vi.stubEnv("BUILDER_URL", "http://builder.test:4100");
vi.stubEnv("BUILDER_TOKEN", TOKEN);
afterAll(() => vi.unstubAllEnvs());

const { POST } = await import("./route");

function post(body: unknown, token: string | null = TOKEN) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token !== null) headers.set("Authorization", `Bearer ${token}`);
  return POST(new Request("https://sites.example.com/api/builder/alerts", { method: "POST", headers, body: JSON.stringify(body) }));
}

beforeEach(async () => {
  await resetDatabase();
  alerts.length = 0;
  vi.stubEnv("BUILDER_URL", "http://builder.test:4100");
  vi.stubEnv("BUILDER_TOKEN", TOKEN);
});

describe("POST /api/builder/alerts (Epic 49)", () => {
  it("mails a failed nightly rebuild of a site the portal has", async () => {
    const { account } = await createAccount({ planCode: "SITES" });
    await createSite(account.id, { slug: "bramble-bakery" });
    const res = await post({ event: "nightly_rebuild_failed", slug: "bramble-bakery", date: "2026-12-17", message: "npm run build exited with 1" });
    expect(res.status).toBe(204);
    expect(alerts).toEqual([
      {
        event: "nightly_rebuild_failed",
        fields: { slug: "bramble-bakery", date: "2026-12-17", message: "npm run build exited with 1", output: undefined },
      },
    ]);
  });

  it("mails a failed nightly schedule, which names no site", async () => {
    expect((await post({ event: "nightly_tick_failed", message: "EACCES" })).status).toBe(204);
    expect(alerts).toEqual([{ event: "nightly_tick_failed", fields: { slug: undefined, date: undefined, message: "EACCES", output: undefined } }]);
  });

  it("caps each field's length", async () => {
    await post({ event: "nightly_tick_failed", message: "x".repeat(5000) });
    expect(alerts[0].fields.message).toHaveLength(2000);
  });

  it("refuses a request with no token, or a wrong one", async () => {
    expect((await post({ event: "nightly_tick_failed" }, null)).status).toBe(401);
    expect((await post({ event: "nightly_tick_failed" }, "u".repeat(32))).status).toBe(401);
    expect((await post({ event: "nightly_tick_failed" }, "short")).status).toBe(401);
    expect(alerts).toHaveLength(0);
  });

  it("refuses an event that isn't on its list", async () => {
    expect((await post({ event: "builder_publish_failed", slug: "x" })).status).toBe(400);
    expect(alerts).toHaveLength(0);
  });

  it("refuses a nightly rebuild of a site the portal doesn't have", async () => {
    expect((await post({ event: "nightly_rebuild_failed", slug: "nobody" })).status).toBe(400);
    expect((await post({ event: "nightly_rebuild_failed" })).status).toBe(400);
    expect(alerts).toHaveLength(0);
  });

  it("is not there where no builder is configured", async () => {
    vi.stubEnv("BUILDER_URL", "");
    expect((await post({ event: "nightly_tick_failed" })).status).toBe(404);
    expect(alerts).toHaveLength(0);
  });
});
