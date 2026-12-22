import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as { to: string | string[]; from?: string; subject: string; text: string }[]);
vi.mock("@/lib/email", () => ({
  sendEmail: async (options: { to: string; subject: string; text: string }) => {
    sent.push(options);
    return true;
  },
}));

const { resetAlerts, sendAlert } = await import("./alerts");

const HOUR = 60 * 60 * 1000;
const T0 = Date.parse("2026-12-17T20:00:00Z");

beforeEach(() => {
  sent.length = 0;
  resetAlerts();
  vi.stubEnv("ALERT_EMAIL", "alerts@example.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("alert mail", () => {
  it("mails the event, the site, and its fields to ALERT_EMAIL", () => {
    sendAlert("builder_publish_failed", { slug: "bramble-bakery", changeSetId: "c1", message: "git push exited with 128" }, T0);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("alerts@example.com");
    expect(sent[0].subject).toBe("[Canopy alert] builder_publish_failed on bramble-bakery");
    expect(sent[0].text).toContain("message: git push exited with 128");
    expect(sent[0].text).toContain("changeSetId: c1");
    expect(sent[0].text).toContain("time: 2026-12-17T20:00:00.000Z");
  });

  it("comes from the Sites sender and names the Sites address", () => {
    vi.stubEnv("SMTP_FROM_SITES", "Canopy Sites <sites@example.com>");
    vi.stubEnv("SITES_URL", "https://sites.example.com");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://forms.example.com");
    sendAlert("nightly_tick_failed", {}, T0);
    expect(sent[0].from).toBe("Canopy Sites <sites@example.com>");
    expect(sent[0].text).toContain("portal: https://sites.example.com (");
  });

  it("sends one mail for an event and a site in an hour", () => {
    sendAlert("builder_publish_failed", { slug: "a" }, T0);
    sendAlert("builder_publish_failed", { slug: "a" }, T0 + HOUR - 1);
    expect(sent).toHaveLength(1);
    sendAlert("builder_publish_failed", { slug: "a" }, T0 + HOUR);
    expect(sent).toHaveLength(2);
  });

  it("counts another site, or another event, on its own", () => {
    sendAlert("builder_publish_failed", { slug: "a" }, T0);
    sendAlert("builder_publish_failed", { slug: "b" }, T0);
    sendAlert("builder_build_failed", { slug: "a" }, T0);
    expect(sent.map((m) => m.subject)).toEqual([
      "[Canopy alert] builder_publish_failed on a",
      "[Canopy alert] builder_publish_failed on b",
      "[Canopy alert] builder_build_failed on a",
    ]);
  });

  it("sends nothing where ALERT_EMAIL is unset, as on a local stack", () => {
    vi.stubEnv("ALERT_EMAIL", "");
    sendAlert("builder_publish_failed", { slug: "a" }, T0);
    expect(sent).toHaveLength(0);
  });

  it("leaves out a field with no value, and names no site in the subject when there is none", () => {
    sendAlert("nightly_tick_failed", { slug: undefined, message: "EACCES" }, T0);
    expect(sent[0].subject).toBe("[Canopy alert] nightly_tick_failed");
    expect(sent[0].text).not.toContain("slug");
  });
});
