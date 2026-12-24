# Epic 41: The site kit

**Status:** In progress (2026-12-24). The content loader (4.1) is built and not released: no site installs it yet. Section 6 holds what waits on Michael.
**Phase:** 6, Site kit (`docs/canopy-sites/ROADMAP.md`, E41)
**Successor:** the next client site, which starts from the starter (4.4)

> **Before starting, read `CLAUDE.md`**, `packages/site-kit/README.md`, `packages/site-contract/README.md`, and in Nextcloud the **Sites Onboarding Runbook** (section 2 is what the starter has to pass) and the **Site Build Checklist**. The two reference sites are canopyds.com (`canopy-website`) and Client 1's.

---

## 1. Goal

A new site starts from a starter, not from another site's repo, and a fix to the code sites share reaches each of them by a version bump.

What the two reference sites share today (both read 2026-12-24):

| Code | canopyds.com | Client 1 | Where it goes |
|---|---|---|---|
| Validating content, page and section lookups, the phone's forms | yes | yes | Kit (4.1) |
| Card lookup | inline | yes | Kit (4.1) |
| Navigation from `pages`, socials by network | no: its menu is in the template and it lists no socials | yes | Kit (4.1), since a new client site needs both |
| `inEditor`, `inPreview` | yes | yes | Kit (4.2) |
| A content image's path to its built file | yes | yes | Starter (4.4) |
| Schedule views | no classes | yes | Stays in Client 1's site |
| A check on the marks | no | no | Kit (4.3) |
| Dockerfile, `nginx.conf`, Astro and Tailwind settings | yes | yes | Starter (4.4) |

**The rule for what goes in the kit:** two sites have it, or every new site needs it. Anything else is written in the site that needs it and moves when a second one does.

## 2. Scope

### In

- **`packages/site-kit`**: the content loader (4.1), the portal flags (4.2), the build check (4.3).
- **The starter**, `canopy-site-template` (4.4).
- **canopyds.com and Client 1's site onto the kit** (4.5), then each other client site when it next has work done on it.

### Out

| Not here | Why / where |
|---|---|
| Schedule views | One site has classes. Its `schedule.ts` moves when a second site has them |
| The image lookup | Five lines around Vite's `import.meta.glob`, which has to name the site's own folder, so the starter carries them |
| The measure command (a guide's limits, rendered and checked) | After the starter: it saves time on each site and blocks none. Until then limits are measured by hand, as the Site Build Checklist says |
| The build parity check | The starter's Tailwind setting (`source("..")`) prevents the one cause seen. The runbook's section 2, step 9 still compares the two builds before a site is linked |
| A job that bumps the kit on every site | A handful of sites is a handful of commits. Worth building when a bump is a day's work |
| The form component, the banner | Epics 45 and 63 build each with its feature; each joins the kit by the rule above |

## 3. Order

1. **4.1**, the loader. Built.
2. **4.2 and 4.3**. 4.3 needs contract 0.11.0 (the list mark and a list's fewest, Epic 67).
3. **The kit's first release, and 4.4**, the starter.
4. **4.5**, canopyds.com first: it is Canopy's own, so a mistake there reaches no client.

If a client site starts before 4.3 is done, the starter goes first with the kit as it is, and the site takes the check by a version bump.

## 4. Requirements

### 4.1 The content loader (built)

`loadContent` in `packages/site-kit/src/content.ts`; its README shows a site's whole content module.

- The site passes its JSON documents in by collection and gets back exactly those, typed. The site imports them itself, so Vite reloads the page when one changes.
- Every contract violation is in one error, thrown as the module loads.
- **The contract is a peer dependency.** A site has one copy, at a version it chose, never newer than production's portal runs. The kit takes 0.9.0 and up.
- `socialsOn(...networks)` takes the networks the site's design has icons for, so adding a social the design can't draw leaves no hole.

Checked 2026-12-24 with contract 0.9.0, in copies of both reference sites with their loaders replaced by the packed kit: `astro check` is clean on both, and each build has the same files with the same bytes as before (canopyds.com's sitemap differs in its build time only). A broken `site.json` and `pages.json` together failed each build with every issue listed.

### 4.2 The portal flags

- `@canopy/site-kit/portal`: `inEditor`, `inPreview`, and `inPortal` (either). An entry of its own that imports nothing, so a page's script doesn't ship the contract to visitors.
- The CSS that puts a site at rest under the editor flag stays in each site, since it names that site's own animations. The starter has the example.

### 4.3 The build check

An Astro integration that reads the built pages at the end of `astro build` and fails it with every problem listed, by page and address.

- **Marks.** Each marked address exists in the content, and the element's text equals the value, with runs of whitespace counted as one space.
- **Only text inside a mark.** An element marked for text that holds another element fails: the bridge writes a field back as plain text, which would drop it. Photo marks are exempt.
- **Locks.** A mark on a locked address fails (PRD D56).
- **Lists** (Epic 67, PRD D71). A list whose entries have marked fields on a page has a fewest and a most in the guide's `counts` (the most alone where it may be empty), and a list mark on the element holding them on a page that shows every entry; or it is fixed. Text that repeats and was never put in the content can't be seen here, and stays with the Site Build Checklist.
- **An owner's edit never fails it.** The check runs on every publish, so each rule is about the template and the guide. Any edit the tool layer accepts must still pass, an emptied list included.
- **It needs a site's locks and fixed lists in its guide** (`locked` and `fixed` in the front matter, beside `counts`): a build can't read the `Site` row. Both are facts of the design, so they move there and the portal reads them from the guide, which also ends setting them by hand in the operator view. The portal has to know the two keys before any guide has them, since a guide with a key it doesn't know is refused whole. The lock on contact facts that linking sets by default needs a home in the same change.

### 4.4 The starter

A private repo, `canopy-site-template`, marked as a GitHub template.

- Astro 7 with the settings the runbook's section 2 names, the kit and the contract from their releases, the Dockerfile (`npm ci --ignore-scripts`), `nginx.conf` with CORS, Umami with `data-domains`, the image lookup, a `CLAUDE.md`, and a `SITE_GUIDE.md` skeleton.
- One plain page per kind of thing a site has (a hero, prose, cards, a photo in a frame, FAQs, contact facts), each marked, about a made-up business. No design: that is the client's.
- The runbook's section 2 is rewritten to start from it, keeping only what a person still decides.

### 4.5 The sites onto the kit

Each site's `content.ts` shrinks to the README's shape plus what is its own, and `portal.ts` goes. The proof is 4.1's: the built files are the same before and after. Client 1's site is on contract 0.5.0 and moves to production's version in the same change.

## 5. Acceptance

- [x] Both reference sites build the same pages on the loader as on their own (4.1).
- [ ] A new site from the starter passes the runbook's section 2 with no code copied from another site.
- [ ] A fix in the kit reaches canopyds.com and Client 1 by a version bump alone.
- [ ] A build fails, naming the page and address, for each of: a mark whose text differs from its value, a mark on a locked address, a list with its mark taken out, a list with its count taken out.
- [ ] An owner's edit that empties a list allowed to be empty still builds.

## 6. For Michael

1. **Locks and fixed lists move from the operator view into each site's guide** (4.3). Recommended: the build check can't work without them, and they sit beside the limits and counts they belong with. They would then change by a commit to the site's repo.
2. **The starter's repo** is created when 4.4 starts, with his go-ahead.
