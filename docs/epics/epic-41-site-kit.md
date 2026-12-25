# Epic 41: The site kit

**Status:** In progress (2026-12-25). The content loader (4.1) is built and not released: no site installs it yet. Section 6 holds what waits on Michael.
**Phase:** 6, Site kit (`docs/canopy-sites/ROADMAP.md`, E41)
**Successor:** the next client site, which starts from the starter (4.5)

> **Before starting, read `CLAUDE.md`**, `packages/site-kit/README.md`, `packages/site-contract/README.md`, and in Nextcloud the **Sites Onboarding Runbook** (section 2 is what the starter has to pass) and the **Site Build Checklist**. The reference is canopyds.com (`canopy-website`), the one site on the current contract with the site's own forms. Client 1's site is not one: its move onto Sites isn't finished (Michael, 2026-12-25).

---

## 1. Goal

A new site starts from a starter, not from another site's repo, and a fix to the code sites share reaches each of them by a version bump.

What the sites on the contract share (canopyds.com and Clients 1 to 3, read 2026-12-25):

| Code | Sites with their own copy | Where it goes |
|---|---|---|
| Validating content, finding a page | 4 of 4 | Kit (4.1) |
| Finding a section | 4 of 4: two fail the build when it is missing, two skip it | Kit, failing the build (4.1) |
| Finding a card | 3 of 4 | Kit (4.1) |
| The phone's forms; a social by its network | 2 of 4 each | Kit (4.1) |
| `inEditor`, `inPreview` | 3 of 4 | Kit (4.2) |
| A form that is part of the site | canopyds.com, with more sites to come (PRD D68) | Kit and starter (4.3) |
| A check on the marks | none | Kit (4.4) |
| A content image's path to its built file | 4 of 4 | Starter (4.5) |
| Dockerfile, web server, Astro settings | 4 of 4 | Starter (4.5) |
| Navigation, hours, schedules, team groups | each site its own way | The site |

**The rule for what goes in the kit:** two sites have it, or every new site needs it. Anything else is written in the site that needs it and moves when a second one does.

**Who builds with it: Michael and a Claude agent, in one session** (Michael, 2026-12-25). The agent asks him about any content decision it is less than 95% confident in: which words are an owner's and which are the design's, whether something that repeats is a list the owner changes or a fixed one, the fewest and the most it holds, which photos can be swapped. So the kit never guesses one. A check that finds a decision missing names it, says what has to be decided, and says to ask when unsure.

## 2. Scope

### In

- **`packages/site-kit`**: the content loader (4.1), the portal flags (4.2), the form (4.3), the build check (4.4).
- **The starter**, `canopy-site-template` (4.5).
- **canopyds.com onto the kit** (4.6), then each client site when it next has work done on it.

### Out

| Not here | Why / where |
|---|---|
| Navigation, hours, and schedule views | No two sites share one. A menu is the design's, and hours are shown and grouped differently on each |
| The image lookup | Five lines around Vite's `import.meta.glob`, which has to name the site's own folder, so the starter carries them |
| The measure command: renders the built site at 360 and 1440 px, writes or checks the guide's `limits` (each field at most one line past today's copy, or the longest in its list), and renders each list at its counts | After the starter: it saves time on each site and blocks none. Until then limits are measured by hand, as the Site Build Checklist says; one client site's repo has scripts to start from |
| The build parity check | The starter's Tailwind setting (`source("..")`) prevents the one cause seen. The runbook's section 2, step 9 still compares the two builds before a site is linked |
| A job that bumps the kit on every site | A handful of sites is a handful of commits. Worth building when a bump is a day's work |
| The banner | Epic 63 builds it with its feature; it joins the kit by the rule above |

## 3. Order

1. **4.1**, the loader. Built.
2. **4.2 and 4.3**, both taken from canopyds.com.
3. **The kit's first release, and 4.5**, the starter.
4. **4.4**, the build check. It needs contract 0.11.0 (the list mark and a list's fewest, Epic 67), on `dev` and not released as of 2026-12-25, so it follows the starter unless that is out first; a site made before it takes it by a version bump.
5. **4.6**, canopyds.com first: it is Canopy's own, so a mistake there reaches no client.

## 4. Requirements

### 4.1 The content loader (built)

`loadContent` in `packages/site-kit/src/content.ts`; its README shows a site's whole content module.

- The site passes its JSON documents in by collection and gets back exactly those, typed. The site imports them itself, so Vite reloads the page when one changes.
- Every contract violation is in one error, thrown as the module loads.
- **The contract is a peer dependency.** A site has one copy, at a version it chose, never newer than production's portal runs. The kit takes 0.10.0 and up, so a site moves to the current contract as it moves onto the kit.
- **A missing section fails the build; a missing card doesn't.** Sections are fixed on every site (PRD D50), so a template that names one that isn't there is a mistake. An owner can remove a card, unless the site fixes its list.

Checked 2026-12-25 with contract 0.10.0, in copies of canopyds.com and Clients 1 to 3 with their loaders replaced by the packed kit: `astro check` has no errors, and every page is what each site builds today (apart from what changes on every build: a sitemap's time, and a live piece's encrypted address and id). The tests one site has of its own pass. A broken `site.json` and `pages.json` together fail a build with every issue listed (2026-12-24, on two of them).

### 4.2 The portal flags

- `@canopy/site-kit/portal`: `inEditor`, `inPreview`, and `inPortal` (either). An entry of its own that imports nothing, so a page's script doesn't ship the contract to visitors.
- The CSS that puts a site at rest under the editor flag stays in each site, since it names that site's own animations. The starter has the example.

### 4.3 The form

- `@canopy/site-kit/form`: canopyds.com's `src/scripts/siteForm.ts`, which checks a form's answers and sends them in place, with `formById` beside the loader's other lookups. It finds its parts by `data-` attributes, so a site's markup and styles are its own.
- The starter carries the markup (`SiteForm.astro`) and the page for forms an owner makes (`src/pages/forms/[form].astro`).
- The `forms` collection and that page go into a site together (PRD D68).

### 4.4 The build check

An Astro integration that reads the built pages at the end of `astro build` and fails it with every problem listed, by page and address. Where the problem is a decision nobody made, the message says what has to be decided and to ask Michael when unsure (section 1).

- **Marks.** Each marked address exists in the content, and the element's text equals the value, with runs of whitespace counted as one space.
- **Only text inside a mark.** An element marked for text that holds another element fails: the bridge writes a field back as plain text, which would drop it. Photo marks are exempt.
- **Locks.** A mark on a locked address fails (PRD D56).
- **Lists** (Epic 67, PRD D71). A list whose entries have marked fields on a page has a fewest and a most in the guide's `counts` (the most alone where it may be empty), and a list mark on the element holding them on a page that shows every entry; or it is fixed. Text that repeats and was never put in the content can't be seen here, and stays with the Site Build Checklist.
- **Limits.** Each marked text field has a line in the guide's `limits`. One client site tests this today, and that its content files are formatted the way a publish writes them; both move here.
- **An owner's edit never fails it.** The check runs on every publish, so each rule is about the template and the guide. Any edit the tool layer accepts must still pass, an emptied list included.
- **It needs a site's locks and fixed lists in its guide** (`locked` and `fixed` in the front matter, beside `counts`): a build can't read the `Site` row, so without them it can't tell a fixed list from a forgotten one. Both are facts of the design, so they move there and the portal reads them from the guide, which also ends setting them by hand in the operator view. The portal has to know the two keys before any guide has them, since a guide with a key it doesn't know is refused whole. The lock on contact facts that linking sets by default needs a home in the same change.

### 4.5 The starter

A private repo, `canopy-site-template`, marked as a GitHub template.

- Astro 7 with the settings the runbook's section 2 names, the kit and the contract from their releases, the Dockerfile (`npm ci --ignore-scripts`), `nginx.conf` with CORS, Umami with `data-domains`, the image lookup, a `CLAUDE.md` that opens with the rule in section 1 on asking Michael, and a `SITE_GUIDE.md` skeleton.
- One plain page per kind of thing a site has (a hero, prose, cards, a photo in a frame, FAQs, a form, contact facts), each marked, about a made-up business. No design: that is the client's.
- The runbook's section 2 is rewritten to start from it, keeping only what a person still decides.

### 4.6 The sites onto the kit

Each site's `content.ts` shrinks to the README's shape plus what is its own, and `portal.ts` goes. The proof is 4.1's: the built files are the same before and after. A site on an older contract moves to production's version in the same change. Client 1's waits until its move onto Sites is finished.

## 5. Acceptance

- [x] canopyds.com and Clients 1 to 3 build the same pages on the loader as on their own (4.1).
- [ ] A new site from the starter passes the runbook's section 2 with no code copied from another site.
- [ ] A fix in the kit reaches canopyds.com and a client site by a version bump alone.
- [ ] A build fails, naming the page and address, for each of: a mark whose text differs from its value, a mark on a locked address, a list with its mark taken out, a list with its count taken out. The last two say what to decide, and to ask when unsure.
- [ ] An owner's edit that empties a list allowed to be empty still builds.

## 6. For Michael

1. **Locks and fixed lists move from the operator view into each site's guide** (4.4). Recommended: the build check can't work without them, and they sit beside the limits and counts they belong with. They would then change by a commit to the site's repo.
2. **The starter's repo** is created when 4.5 starts, with his go-ahead.
