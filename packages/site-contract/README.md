# @canopy/site-contract

The content contract for Canopy Sites (PRD section 4.4): Zod schemas for every collection a site may have, shared by the portal (validating ChangeSets), the builder (`validateSite` before `astro build`), and each site repo (parsing its content at build time).

- `@canopy/site-contract`: schemas and types, `collections` (name → file and schema), `validateContent` (optionally with a site guide's limits, counts, minimums, and refused phrases), `applyChanges` (the ChangeSet op format), `laneViolations` (below), `jsonSchemaFor`, `activeAnnouncements`, `serviceIndex` and `serviceAddresses`; addresses (`resolveAddress`, `fieldInfo`, `field`); `parseSiteGuide`, `avoidWarnings`, and `shapeFor` (a photo spot's declared shape); `migrateContent`.
- `@canopy/site-contract/forms`: what a form's page and the portal both check of an answer (`answerIssue`, `missingAnswer`, `isClosed`) and the names of what a form sends beside its answers. It imports nothing, so a page's script can.
- `@canopy/site-contract/node`: `readContent`, `writeContent`, `validateSite(dir)`, `readSiteGuide(dir)`, `migrateSite(dir, fromVersion)`.

A site keeps one JSON document per collection at `src/content/<collection>.json` and the images they name under `src/assets/`. The collections are `site`, `pages`, `services`, `reviews`, `faqs`, `gallery`, `announcements`, `classes` (each with its weekly sessions), `team`, and `forms`; a site has the ones it renders. `site.hours` is optional (from 0.6.0): an organization that keeps no hours states none. From 0.7.0 an FAQ may carry a `link` shown after its answer, and a person on the team a `note` (a short line shown with the role) and a `group` (which part of the team they are shown in); the link and the group are Canopy's. From 0.7.1 each of a section's featured services (`serviceIds`) is a reference, the owner's to choose, where 0.7.0 had made it an id and so Canopy's. From 0.8.0 a page's hero, a section, and a card may each carry an `image` (`src` under `src/assets`, `alt`, optional `caption`), and `validateSite` checks the file of every image the content names. An image goes into the content only when it is a picture in a frame, with its own box, nothing on top of it, and one crop for every screen; an image the design is built on (text over it, a separate file for phones, a background, a logo) stays in the template (PRD D41). From 0.10.0 `forms` holds each form on the site's pages: its title, its questions (each a type, a label, and an id its answers are stored under for good), and optionally a thank-you, a closing day, and a number of places. `madeByCanopy` marks a form Canopy built. A form that is some other company's tool has no entry. Strings are one line of plain text: markup, markdown, and line breaks are rejected. Every list of objects has ids, unique within the list (service ids across the whole menu).

**The lane** (PRD D50): `laneViolations(before, after, { locked, fixed })` lists every way an owner's edit leaves it. Fields flagged `canopy` in their metadata (ids, page paths, navigation labels, SEO fields, eyebrows, buttons) keep their values, while a reference that names another entry by its id (kind `reference`, such as a featured service) carries no flag and is the owner's; locks are address patterns (`site/contact/phone`, `*` for any one segment), each covering everything under it; fixed lists (`pages` and every page's `sections` always, plus a site's own) keep their entries; an image place (`IMAGE_PLACES`: a hero's, a section's, a card's `image`) keeps having or not having its image, so an owner replaces one and never adds or removes it, except with a card they add or remove; a form marked `madeByCanopy` keeps its questions, their types and choices, its closing day and its places, so an owner only rewords it. `lockedFieldViolations`, with dotted paths, is deprecated until the portal moves off it.

**Site guide front matter** (PRD D40): `limits` (address pattern to a number), `counts` (the most a list may hold, or from 0.11.0 the fewest and the most, `2-6`), `formats`, and the lists `avoid` (named checks `em-dash`, `emoji`, `all-caps`, `exclamations`, or phrases) and `refuse` (phrases). A phrase matches whole words, ignoring case, and a trailing `*` matches any ending. The full syntax is in `src/guide.ts`. Limits, counts, and refused phrases are content issues; what the copy avoids is `avoidWarnings`, reported only in text an edit changed.

**Addresses** (PRD D36) name a value by collection, then each list entry's id and each object key: `services/haircuts/services/haircut/priceLabel`. Ops come in two forms: a JSON Patch op on one collection (`{ collection, op, path }`), or an address op (`{ op, address, value?, before? }`) resolved when it applies, so it survives reordering. Templates mark each editable value for the visual editor with `field(address)`, spread onto the element that renders it, and each field's kind and label come from `fieldInfo(address)`. From 0.11.0 `list(address)` marks the element that holds a list's items, where it shows the whole list.

## Upgrading a site to a new contract version

Install the new tarball (below), then migrate the content in the same commit; a version that changes the shape of content fails the site's build until it is migrated:

```bash
node --input-type=module -e "import('@canopy/site-contract/node').then(m => m.migrateSite('.', '<old version>')).then(console.log)"
```

The portal and builder validate with the newest contract, so a shape-changing release goes out with every site's upgrade commit, not before.

## Releasing (PRD D26)

Bump `version` here and `CONTRACT_VERSION` in `src/index.ts` (a test checks they match), then from this directory:

```bash
npm pack
gh release create site-contract-v<version> canopy-site-contract-<version>.tgz --repo Canopy-Digital-Services/canopy-sites --title "site-contract v<version>" --notes "<what changed>"
```

Site repos install the release asset by URL: `npm install https://github.com/Canopy-Digital-Services/canopy-sites/releases/download/site-contract-v<version>/canopy-site-contract-<version>.tgz`.
