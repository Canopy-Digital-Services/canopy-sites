---
paths:
  - "apps/portal/src/app/**"
  - "apps/portal/src/actions/**"
  - "apps/portal/next.config.ts"
  - "apps/portal/src/proxy.ts"
---

# Next.js 16

`next` 16.4.5 (root `package-lock.json`, 2026-11-23). The package ships the docs for its own version. Read them in the container, at `/app/node_modules/next/dist/docs/` (the upgrade guide is `01-app/02-guides/upgrading/version-16.md`), not on the host, whose `node_modules` is a different install ([`docker.md`](./docker.md)). Check a claim there before trusting memory.

## Breaking changes from 15

**Request APIs are async only.** `params` (page, layout, route handler) and `searchParams` (page) are promises, and `cookies()`, `headers()`, and `draftMode()` are awaited. The synchronous access 15 still allowed is gone.

```tsx
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
}
```

A `"use client"` page cannot be async. It reads the query string with `useSearchParams` (`src/app/(auth)/login/page.tsx`), or a promise passed down with React's `use()`.

**`middleware.ts` is now `proxy.ts`**, at the project root or in `src/` (never under `app/`), exporting a function named `proxy` that takes a `NextRequest`. It runs on Node only. Config flags were renamed with it (`skipMiddlewareUrlNormalize` is `skipProxyUrlNormalize`). This repo has no proxy, and routing by hostname (the staging host) is a rewrite in `next.config.ts` instead: a proxy runs on every request, and Next then buffers each body and cuts it at 10 MB, under a phone's photo. Authorization is a server layout guard, `requireAuth()` or `requireGlobalAdmin()` from `@/lib/auth-utils` (reference: `src/app/(admin)/layout.tsx`). There is no `auth()` helper and no `@/lib/auth`. A server component can read cookies but not set them (only server actions and route handlers can), which is why a session's idle expiry rolls forward in the database (`src/lib/session.ts`).

**`next lint` is gone**, and `next build` no longer lints. `npm run lint` runs `eslint` with the flat config in `eslint.config.mjs`.

**Turbopack is the default** for `next dev` and `next build`, with no flag. `next build` fails on a custom `webpack` config; `next.config.ts` has none.

**Caching APIs** (all from `next/cache`):
- `revalidateTag(tag, profile)` requires a `cacheLife` profile such as `'max'`. The one-argument call is a type error.
- `updateTag(tag)` expires a tag at once, from a Server Action only. `refresh()` refreshes the client router from one.
- `cacheLife` and `cacheTag` lost the `unstable_` prefix. `unstable_cache` and `unstable_noStore` kept it.
- `revalidatePath` is unchanged, and the only one of these the portal calls (2026-11-23).

**Cache Components** (`cacheComponents: true` and the `"use cache"` directive) replace the `experimental.ppr`, `dynamicIO`, and `useCache` flags, which are gone. The portal does not enable it.

**Every parallel route slot (`@name`) needs an explicit `default.tsx`**, or the build fails.

**`next dev` writes `.next/dev` and `next build` writes `.next`.** That does not make a host build safe here (`docs/VERIFICATION_CHECKLIST.md` section 1).

## In this repo

### Upgrading `next` in this repo

- **Keep `next` at the repo root.** `npm install next@<version> -w @canopy/portal` over the existing lockfile put the new `next` in `apps/portal/node_modules` (2026-11-10, npm 10.8.2), and the production Dockerfile copies only the root `node_modules`. Remove it from the lockfile and add it back, so npm places it afresh:

  ```bash
  npm uninstall next -w @canopy/portal --package-lock-only
  npm install next@<version> -w @canopy/portal --package-lock-only
  ```

  Then install from the lockfile into the dev container's volume (Dependencies, under "After a change in dev" in [`docker.md`](./docker.md)). `src/lib/hoisted-dependencies.test.ts` fails while the lockfile has any `apps/portal/node_modules/*` entry.
- **Read each release's notes for security fixes, not only `npm audit`.** A security release can be out for days before its advisories reach the audit (16.4.5 on 2026-11-10).
- **Run the browser smoke on the dev server and on a production build.** They differ (the Radix slot below).

### A route's `params` are decoded once

A catch-all route's `params` arrive decoded one time per segment: `%20` is a space, `%2F` is a `/` inside one segment, and `%252e` is the text `%2e`. The dev server and a production build agree (verified on 16.4.5, 2026-11-10). Never decode them again, and check them before using them as a path (`isSiteFilePath` in `src/lib/builder-client.ts`).

### `asChild` and the Radix slot (root `overrides`)

On the dev server from 16.4, the children an async server component passes to a client component can arrive as lazy elements. `@radix-ui/react-slot` before 1.2.4 renders nothing for a lazy `asChild` child, so the server sends an empty `TooltipTrigger asChild` (or `Button asChild`) and hydration fails on the page. A production build is not affected. The root `package.json` pins the slot to 1.2.4 through `overrides` for that reason (verified 2026-11-10: the forms list's view toggle). Delete the override when `radix-ui` depends on `@radix-ui/react-slot` 1.2.4 or later by itself (`radix-ui` 1.4.3 asks for 1.2.3, 2026-11-23).

## Routes

`/` redirects to the account's home or `/login`. Admin lives under `/forms`, `/account`, `/docs`, plus `/quick-edit`, `/editor`, `/images`, and `/stats` for Sites accounts. `/images` is the site's gallery as its draft has it (Epic 50), and a 404 for a site whose published content has none. `/editor` is the visual editor (Epic 33): the account's site on a canvas, marked fields edited in place or through the quick edit popover, saved to the site's draft (`saveCanvasEdits`); a site with no live address (no production hostname, as one linked before it launches) sees an empty state here, on `/quick-edit`, and on `/images`, since the preview page, which holds the only Publish, needs one too. `/preview/[siteId]` is where a draft is previewed and published, and `/demo` is the public demo site (`.claude/rules/public-api.md`). `/staging/[siteId]/approve` and `/change` are where a staged site's bar sends its two answers, for someone signed in. On the staging host every path is `/staging-host/[[...path]]` and none of these exist (same rule). Operator console is `/operator/accounts`, `/operator/sites`, and `/operator/requests` (what owners sent Canopy from Quick Edit, open first, `?site=` for one site; PRD D34); a site arrives by Link a site (PRD D49). `/claim` is where a linked site's owner sets their first password, and `/claim/image/[file]` draws the picture in its link preview, named by site and cached by Cloudflare (`src/lib/claim-image.tsx`); the claim email carries the same picture inline. Public form pages are `/f/[formId]`. **Home is per account: resolve it with `getHomePath(accountId)` or `homePathFor(entitlements)` (`/quick-edit` for Sites, `/forms` otherwise). Never hardcode `/forms` as home, and never link to `/`.** Client components that cannot resolve it (login, signup) navigate to `/` and let the server redirect. Links back to the forms list are still `/forms`.

## Env vars in client components

Client components cannot reliably read runtime env vars. Server component reads env, passes props (see the `apiUrl` prop in `src/app/(admin)/forms/[formId]/edit/page.tsx`). `NEXT_PUBLIC_*` is baked into the bundle at **build time** and cannot change without a rebuild. `validateOrigin()` uses `NEXT_PUBLIC_APP_URL` to identify the dashboard host.
