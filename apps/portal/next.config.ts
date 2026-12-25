import path from "node:path";
import type { NextConfig } from "next";
import { STAGING_HEADERS, STAGING_HOST_PATTERN } from "./src/lib/staging/host";

// npm workspaces hoist dependencies to the repo root, so tracing and
// Turbopack must both resolve from there, not from apps/portal.
const workspaceRoot = path.join(__dirname, "../..");

// The staging host serves clients' sites and nothing of the portal, so it takes
// none of the portal's per-path headers: a site has a /fonts/ of its own.
const stagingHost = [{ type: "host" as const, value: STAGING_HOST_PATTERN }];

const nextConfig: NextConfig = {
  output: "standalone", // Required for Docker deployment
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  serverExternalPackages: ["bcrypt", "@node-rs/bcrypt", "@prisma/client", "prisma"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Reset links carry their token in the URL; never send it onward.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Self-hosted fonts load from customer sites via /api/fonts, and
        // cross-origin @font-face requires CORS.
        source: "/fonts/:path*",
        missing: stagingHost,
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=2592000" },
        ],
      },
      {
        // Nothing may frame the admin, operator, or sign-in pages
        // (clickjacking). Hosted forms (/f/*), the embed script, and the
        // public submission endpoints are meant to be used from other sites.
        // /demo, /canvas, and a form's picture set their own CSP (sandbox plus frame-ancestors):
        // a header set here would replace the route's.
        source: "/((?!f/|api/embed/|api/submit/|api/site-forms/|embed\\.js|demo(?:/|$)|canvas/|api/forms/[^/]+/picture$).*)",
        missing: stagingHost,
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        // Here and not only in the handler, so that an answer Next makes itself
        // (an error page) carries them too. Its trailing-slash redirect comes
        // before any header rule and has none; it is the same for every site.
        source: "/:path*",
        has: stagingHost,
        headers: Object.entries(STAGING_HEADERS).map(([key, value]) => ({ key, value })),
      },
    ];
  },
  // Every path of the staging host is the staging handler's, before the
  // portal's own files and routes are looked at. A rewrite and not a
  // proxy.ts: a proxy runs on the portal's every request, and Next then
  // buffers each body and cuts it at 10 MB, which a photo upload passes.
  async rewrites() {
    return {
      beforeFiles: [{ source: "/:path*", has: stagingHost, destination: "/staging-host/:path*" }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
