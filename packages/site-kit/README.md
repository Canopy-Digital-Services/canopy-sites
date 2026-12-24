# @canopy/site-kit

The code every Canopy Sites repo shares, on top of `@canopy/site-contract`, so a fix reaches a site by a version bump. What is in it, what stays in each site, and what comes next: `docs/epics/epic-41-site-kit.md`.

## Content

A site has one module its templates read content through. It names the collections the site has:

```ts
// src/lib/content.ts
import { loadContent } from "@canopy/site-kit";

import siteJson from "../content/site.json";
import pagesJson from "../content/pages.json";
import teamJson from "../content/team.json";

export { field } from "@canopy/site-contract";
export { cardById, sectionById } from "@canopy/site-kit";

export const { site, pages, team, pageById, nav, phone, socialsOn } = loadContent({
  site: siteJson,
  pages: pagesJson,
  team: teamJson,
});
```

A violation throws as the module loads, which fails `astro build` with every issue listed. What only one site needs (a class by its id, a person's initials) is written below that, in the site.

## Releasing

Like the contract, from this directory, with the version bumped in `package.json`:

```bash
npm pack
gh release create site-kit-v<version> canopy-site-kit-<version>.tgz --repo Canopy-Digital-Services/canopy-sites --title "site-kit v<version>" --notes "<what changed>"
```

A site installs the release asset by URL, beside its own `@canopy/site-contract`: the contract is a peer dependency, so a site validates with the one version it chose. The range in `package.json` starts at the oldest contract the kit has been built against, and never above the version production's portal runs.
