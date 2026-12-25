import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestPublish } from "./builder-client";

const SITE = { slug: "thistle", repoUrl: "https://github.com/org/thistle", branch: "main" };

describe("requestPublish", () => {
  beforeEach(() => {
    vi.stubEnv("BUILDER_URL", "http://builder.test");
    vi.stubEnv("BUILDER_TOKEN", "token");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("authors every commit as Canopy Sites, whoever published", async () => {
    const fetched = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => Response.json({ commit: "c".repeat(40), log: "" }));
    vi.stubGlobal("fetch", fetched);
    // A caller can't name a person either: what it passes is overridden.
    const args = { buildId: "b1", ops: [], baseCommit: "a".repeat(40), message: "Hours", authorName: "Jane Doe", authorEmail: "jane@test.invalid" };
    await requestPublish(SITE, args);
    const body = JSON.parse(String(fetched.mock.calls[0][1].body));
    expect(body).toMatchObject({ authorName: "Canopy Sites", authorEmail: "sites@canopyds.com", message: "Hours" });
    expect(JSON.stringify(body)).not.toContain("jane");
  });
});
