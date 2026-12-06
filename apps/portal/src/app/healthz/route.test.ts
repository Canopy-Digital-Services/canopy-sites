import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /healthz", () => {
  it("answers 200 with the commit the container was built from", async () => {
    vi.stubEnv("SOURCE_COMMIT", "0123456789abcdef0123456789abcdef01234567");

    const response = GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      commit: "0123456789abcdef0123456789abcdef01234567",
    });
  });

  it("has a null commit where none is set, as on a local stack", async () => {
    vi.stubEnv("SOURCE_COMMIT", undefined);

    expect(await GET().json()).toEqual({ ok: true, commit: null });
  });

  it("is never cached, so the answer is the running server's", () => {
    expect(GET().headers.get("Cache-Control")).toBe("no-store");
  });
});
