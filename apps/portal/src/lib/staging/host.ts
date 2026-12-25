/**
 * The staging host (ROADMAP E43): one hostname in each environment that
 * serves the staged build of whichever site the visitor's link opened, and
 * nothing of the portal. It is known by its name, as the Forms host is
 * (`getHostProduct`): staging.canopyds.com, staging-dev.canopyds.com,
 * staging.localhost.
 *
 * `next.config.ts` reads the pattern, so this file imports nothing.
 */

/** For a `has` or `missing` host condition in next.config, which Next anchors at both ends and matches without the port. */
export const STAGING_HOST_PATTERN = "staging(?:-[a-z0-9-]+)?\\..+";

const STAGING_HOST = new RegExp(`^${STAGING_HOST_PATTERN}$`);

/**
 * Whether a request's `Host` is a staging host. Only `Host` is asked, never
 * `X-Forwarded-Host`: it is what the rewrite in next.config matches, so the
 * handler and the rewrite can't disagree.
 */
export function isStagingHost(host: string | null): boolean {
  return STAGING_HOST.test((host ?? "").split(":", 1)[0].toLowerCase());
}

/**
 * On every response of the staging host. Never stored: one address is a
 * different site for a different visitor, and Cloudflare is in front.
 */
export const STAGING_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
