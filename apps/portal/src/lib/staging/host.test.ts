import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination";
import nextConfig from "../../../next.config";
import { isStagingHost } from "./host";

const STAGING = ["staging.canopyds.com", "staging-dev.canopyds.com", "staging.localhost", "staging.localhost:3006", "STAGING.canopyds.com"];
const PORTAL = ["sites.canopyds.com", "forms.canopyds.com", "sites-dev.canopyds.com", "localhost", "localhost:3006", "forms.localhost:3006", "notstaging.canopyds.com", "stagingx.canopyds.com", "sites.staging.canopyds.com", "staging", ""];

type Conditions = { has?: Parameters<typeof matchHas>[2]; missing?: Parameters<typeof matchHas>[3]; source: string };

/** Whether Next would apply a rule to a request, by its own matching (its rules take an ending slash, so not strict). */
function applies(rule: Conditions, host: string, path: string) {
  const request = { headers: { host } } as unknown as Parameters<typeof matchHas>[0];
  return !!getPathMatch(rule.source, { removeUnnamedParams: true, strict: false })(path) && !!matchHas(request, {}, rule.has, rule.missing);
}

describe("the staging host", () => {
  it("is known by its first label, port or not", () => {
    for (const host of STAGING) expect(isStagingHost(host), host).toBe(true);
    for (const host of [...PORTAL, null]) expect(isStagingHost(host), String(host)).toBe(false);
  });

  it("has every path rewritten to its handler before the portal's files and routes, and no other host has", async () => {
    const rewrites = await nextConfig.rewrites!();
    if (Array.isArray(rewrites)) throw new Error("expected beforeFiles rewrites");
    const [rule] = rewrites.beforeFiles!;
    expect(rule.destination).toBe("/staging-host/:path*");
    for (const path of ["/", "/login", "/operator/sites", "/api/embed/x", "/demo", "/embed.js", "/_next/static/chunks/a.js", "/_staging/open/x"]) {
      for (const host of STAGING) expect(applies(rule as Conditions, host, path), `${host}${path}`).toBe(true);
      for (const host of PORTAL) expect(applies(rule as Conditions, host, path), `${host}${path}`).toBe(false);
    }
  });

  it("carries its own headers and none of the portal's", async () => {
    const rules = await nextConfig.headers!();
    const keys = (host: string, path: string) =>
      rules.filter((r) => applies(r as Conditions, host, path)).flatMap((r) => r.headers.map((h) => h.key));
    for (const path of ["/", "/services", "/fonts/a.woff2"]) {
      const sent = keys("staging.canopyds.com", path);
      expect(sent).toEqual(expect.arrayContaining(["X-Robots-Tag", "Cache-Control", "Referrer-Policy"]));
      expect(sent).not.toContain("Content-Security-Policy");
      expect(sent).not.toContain("X-Frame-Options");
      expect(sent).not.toContain("Access-Control-Allow-Origin");
      expect(sent.filter((k) => k === "Cache-Control")).toHaveLength(1);
      expect(keys("sites.canopyds.com", path)).not.toContain("X-Robots-Tag");
      expect(keys("sites.canopyds.com", path)).toContain("Content-Security-Policy");
    }
  });
});
