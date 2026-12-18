import { afterEach, describe, expect, it, vi } from "vitest";
import { reportToPortal } from "./alert.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a failure only the builder sees (Epic 49)", () => {
  it("is posted to the portal's alert route with the shared token", async () => {
    vi.stubEnv("PORTAL_URL", "https://sites.example.com");
    vi.stubEnv("BUILDER_TOKEN", "t".repeat(32));
    const fetched = vi.fn(async (..._args: [URL, RequestInit]) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetched);

    await reportToPortal("nightly_rebuild_failed", { slug: "demo", date: "2026-12-17", message: "npm run build exited with 1" });

    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0];
    expect(String(url)).toBe("https://sites.example.com/api/builder/alerts");
    expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${"t".repeat(32)}`);
    expect(JSON.parse(String(init.body))).toEqual({
      event: "nightly_rebuild_failed",
      slug: "demo",
      date: "2026-12-17",
      message: "npm run build exited with 1",
    });
  });

  it("only prints where no portal is set, as on a local stack", async () => {
    vi.stubEnv("PORTAL_URL", "");
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    await reportToPortal("nightly_tick_failed", { message: "x" });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("prints a line and never throws when the portal can't be reached or refuses", async () => {
    vi.stubEnv("PORTAL_URL", "https://sites.example.com");
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await expect(reportToPortal("nightly_tick_failed", { message: "x" })).resolves.toBeUndefined();
    vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
    await reportToPortal("nightly_tick_failed", { message: "x" });
    expect(logged.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      { event: "alert_not_sent", alert: "nightly_tick_failed", message: "fetch failed" },
      { event: "alert_not_sent", alert: "nightly_tick_failed", status: 401 },
    ]);
  });
});
