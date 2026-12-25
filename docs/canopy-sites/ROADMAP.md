# Canopy Sites: Roadmap and Epic Briefs

**Status:** 2026-12-14. Companion to `docs/canopy-sites/PRD.md`, which owns *what and why*. This doc owns *order*, the brief for each epic not yet written up, and the known gaps that belong to no epic yet.

**For the agent reading this:** each brief below is a starting point, not a full epic doc. When you pick one up, write the full epic in `docs/epics/epic-N-*.md` (Goal / Scope / Requirements / Acceptance), list it in `docs/epics/README.md`, and work from that; its brief here shrinks to a pointer. When the epic ships, its doc moves to the Nextcloud archive (`docs/epics/README.md` says where) and its brief goes. `CLAUDE.md` loads by itself, and so does each rule in `.claude/rules/` with the files it covers. One epic per Claude Code session is the intended grain.

Epic numbers continue the Forms sequence; epics in other repos are prefixed. Security findings stay off this public repo: what is open is on the Nextcloud Engineering page "Canopy Sites Security Review 2026-11-09".

---

## Sequencing

Phases 0 and 2 have shipped, and so has the contract's first release.

```
Phase 1  Client 2                     [its repo]           E46                        (its claim is in the MVP)
Phase 3  Editor                       [this repo]         E33, E38                   (closing out; E34 after v1)
Phase 4  Production on nginx          [webber]             E36                        (after the MVP; both boxes keep serving, PRD D57)
Phase 5  Client 1                     [its repo]           E40                        (its claim is in the MVP)
Phase 6  Site kit                     [site-kit, starter]  E41                        (before the next client site)
Phase 7  New client builds            [webber, this repo]  E43 → E44, E45, E68        (before the next site built from scratch; E68's place to decide)
Phase 8  Launch readiness             [this repo, webber]  E65                        (after the MVP; alert mail shipped in 5.30.0)
Phase 9  The suite                    [this repo]          E50 → E51, E55, E56 → E57, E63, E67, E52   (Services now, then button and menu text; after the MVP: the tab for images, Events, E55 past its first step; Banners, its place to decide; Booking when a client needs it)
Phase 10 Keeping a site true          [this repo]          E58, E59, E60, E61, E66    (E66 in the MVP; the rest, order to decide)
Phase 11 Passkeys                     [this repo]          E62                        (after the MVP)
```

Every site on Sites deploys through its own Coolify app until E36: publish is a commit to `main`, which the app's GitHub App webhook deploys. Every edit is previewed on the canvas and the preview page (PRD D47). E36 makes publish a symlink swap.

### The MVP

Nothing has launched (PRD D51). The MVP is the owners of today's client sites (the test site and Clients 1 to 3; the key is the Nextcloud page "Client Sites") claiming their portal, editing, previewing, and publishing safely. Its work, in order; an item leaves this list when it ships:

1. **Mail that can carry a launch**: before the first claim link goes to a client, Michael moves the mail account up a plan (his decision, 2026-12-09; the private page has the plans and their ceilings). The portal sends through the account that carries Canopy's own mailboxes and a client's, under one daily ceiling. Past it the provider refuses the mail, and the portal's mail stops almost silently: the operator sees "Copy the link instead" for a claim link, and a request to Michael waits in the operator console with no email. A submission notification is tried again for about two days. Not done as of 2026-12-09; this item goes when the plan has changed. A sender of the portal's own comes with Forms opening to the public (Not scheduled).
2. **The Editor and Quick Edit for a first owner**:
   - Text that art is drawn against is Canopy's (PRD D56). On each site: lock the field's address on the `Site` row, take its mark out of the template, and keep the guide's list of them so Quick Edit offers the request to Michael. canopyds.com's hero headline is the known one, and its `Marked.astro` on marked text goes; Client 1's and the test site's guides list theirs.
   - Quick Edit on a phone (Michael, 2026-12-11: a phone is where most owners will use Quick Edit). An owner on a phone signs in, asks for a change with or without a photo, previews it, and publishes, checked on a real iPhone and a real Android phone. At 390 px wide the Quick Edit and preview pages fit with no sideways scroll (a headless browser on the local stack, 2026-12-11). Unchecked: the on-screen keyboard over the message box, a photo from the camera or the library, a whole conversation, the preview and publish, and the tap targets (the photo button is 28 px, Send, Preview, and Discard 32 px). The rest of the portal on a phone is E60.
   - The photo tool (E64; in the MVP by Michael's decision, 2026-12-11): an owner frames a photo in its spot themselves.
3. **Epics 33, 37, and 38 closed**: their unticked acceptance boxes, mostly Michael's own checks.
4. **Client 1's claim** (Epic 40, 4.7): the first client owner.
5. **Client 2's claim** (Epic 46).
6. **Client 3 onto Sites**, through the Sites Onboarding Runbook, its form going to an outside provider (PRD D53). What is left is in its repo (the contract, its copy into content files, the site guide) and the link, which can happen on a `canopyds.com` name before its domain is live; the operator edits the hostnames at launch.

**Client 2's request form** (E55's first step) is in the MVP with no place in the order: the site's booking buttons stop working on a date the client sets, which Canopy doesn't have yet. When, and what the form asks, are on the Nextcloud page "Client Sites". Services (E56) is built first. This paragraph goes when the form is live.

**Texting Cannon** (E66) is in the MVP by Michael's decision (2026-12-24), with no place in the order: its number's registration waits on public policy pages and then on Twilio's review, and the build runs beside that wait. This paragraph goes when a text works on production.

**To decide before launch:**

- The Editor on phones. If it isn't offered below a width, Quick Edit is the whole product on a phone. The Editor at a phone's width is unchecked.
- Dated notices on client sites (E63, banners): whether it is in the MVP. Only the demo has `announcements`, so "we're closed Friday" is a request to Michael, and nothing rebuilds a client site at midnight before E36; a nightly redeploy of the site's app would cover it until then.
- Quick Edit's model. The default has been `claude-opus-5-5` since Quick Edit was first built; Michael wants the least costly model that passes the eval (2026-12-11), tried as E64's section 6 says.
- Quick Edit spend the operator can see. Cost is recorded per conversation and shown nowhere; the only bound is 60 messages an hour per account. An owner turn cost 1 to 7 cents (2026-11-09).
- Quick Edit changing a look-alike when the owner names text that lives in a template (on one client site, a menu's descriptions), since it reads the content files, never the rendered page. Parked by Michael (2026-11-13): the fix needs nuance, and mustn't refuse an ordinary request that mentions the menu.
- Pages other than the Editor failing quietly when the server can't be reached: the Sites chrome's status poll, Publish on the preview page, Quick Edit's send, and Discard. One wrapper that says to reload the page, or leave it.

Restore is E58 and holds up no claim: Client 1, the first, is a free customer and a portfolio piece.

**After the MVP:** E36 first, because the nightly rebuild and a feed fetched at build both need the builder to be the one production build; then E50, E51, E41, and E43 to E45. E56 is built now, ahead of E55's later steps, whose place is to decide. E52 waits for a client who needs it (PRD D55). E62 and E68 are after the MVP too, their places among these to decide.

**Fallback** (PRD D6): if the builder and nginx model is abandoned, Coolify keeps building each site from GitHub on push, the builder serves preview only, publish stays a commit to `main`, and only E36 is dropped. Record the choice in the PRD if taken.

---

## Phase 1: Client 2

### E46 · Client 2 on Sites

On the Nextcloud page "Client Sites". Linked and accepted; its claim is left, through the Sites Onboarding Runbook. Its booking links are E55's.

---

## Phase 3: Editor

### E33 · Visual editor

`docs/epics/epic-33-visual-editor.md`. Built; open for its acceptance boxes (the MVP's "Epics 33, 37, and 38 closed").

### E34 · Public MCP endpoint and API keys

After v1 (PRD D59), and not scheduled: a Streamable HTTP endpoint at `/mcp` with the tool layer's tools except `publish`, a per-account key scoped to one site, and a docs page.

### E38 · Link and claim

`docs/epics/epic-38-link-and-claim.md`. Built; open for its acceptance boxes (the MVP's "Epics 33, 37, and 38 closed").

---

## Phase 4: Production on nginx

### E36 · Production on nginx, publish by swap

Preconditions: E33 stable on preview for at least a week of real use, and the outside check in place (E65). Which site goes first is decided when E36 starts (canopyds.com is the lower-stakes candidate); each site on Sites then follows the same steps.

Client sites keep both boxes throughout (PRD D57): Webber and Fox both serve every client site today, with Cloudflare routing between them, and no step here takes a site off either box before that box serves the builder's output for it. Nothing in this epic risks a site that is live.

Add `Site.status` here, with values naming which sites are served from the builder's output in production. The builder's volume joins the backups once it serves production.

1. Each box runs a builder that builds the site from git, and nginx on each, with one fixed config, serves the site's production hostnames from `current` (the latest published build): a hostname is a link to its site's `current` (PRD D60). How soon Fox's builder picks up a publish is the epic doc's first decision
2. Traefik, one box at a time and Fox first: route those hostnames to that server instead of the site's nginx app. Verify `curl -sI https://<hostname>/` 200 and content parity through each box
3. `publish` keeps its order, commit and push then swap, and the swap now changes what visitors see (PRD D60). Restore publishes like any other change (PRD §4.5)
4. Confirm for a week. Retire the site's Coolify apps, on both boxes, only once both serve the builder's output. Update the site repo's deploy docs
5. Undo path at any step: route Traefik back to the nginx app

Acceptance: a publish is live in seconds on both boxes; with either box stopped the site still serves its published version; the nightly rebuild changes what visitors see; restore brings back a previous version in seconds; the GitHub repo reflects every published change.

---

## Phase 5: Client 1

### E40 · Client 1 on Sites

On the Nextcloud page "Client Sites". On Sites; its claim is in the MVP.

---

## Phase 6: Site kit

### E41 · `@canopy/site-kit` and a starter

Goal: the code every Sites repo copies today lives in one versioned package, so a fix reaches every site with a version bump, and a new site starts from a starter rather than from another site's repo. Before the next client site: a starter alone would copy the plumbing again, and a fix would never reach the sites already made from it. Extracted from canopyds.com (`canopy-website`) and Client 1's site, whose versions are the reference.

- The package, released like the contract (a tarball on this repo's releases, `packages/site-kit`):
  - **Content**: a loader that validates `src/content` against the contract at build and fails with every issue, typed collections, page, section, and card lookups, navigation from `pages`, phone forms for display and links, socials by network. Client 1's `content.ts` and canopyds.com's are the two copies it replaces.
  - **Images**: a contract `AssetPath` resolved to `astro:assets` (Client 1's `images.ts`).
  - **Portal flags**: `inEditor` and `inPreview`, the editor-at-rest CSS (reveals shown, transitions off), and a helper that opens anything hiding marked text.
  - **Schedule views** for any site with `classes`: week board blocks by part of day, day and time formatting, a class's times, appointment windows, and the structured data's opening hours (Client 1's `schedule.ts`, made general).
  - **Marks**: `field` and a check that every marked element's text equals its content value, run on a build.
  - **Lists** (E67, PRD D71): `list`, and a check on the same build that no list was left undecided. A list whose entries have marked fields on a page needs a fewest and a most in the guide's `counts` (the most alone where it may be empty) and, on a page that shows every entry, a list mark on the element holding them, or it is a fixed list. The failure names the page and the list's address. It can't see repeating text that was never put in the content, which stays with the Site Build Checklist.
  - **Measure**: the guide's limits as a command that renders the built site at 360 and 1440 px and writes or checks `SITE_GUIDE.md`'s `limits` (each field at most one line past today's copy, or the longest in its list), plus renders at the counts. Run when a template's layout changes; a check fails when the guide no longer matches the layout.
  - **Build parity**: a check that the builder-style build and the production image name the same `_astro` files.
- The starter (`canopy-site-template`): an Astro 7 repo wired to the kit and the contract, with the Dockerfile (`npm ci --ignore-scripts`), `nginx.conf` with CORS, Tailwind reading `src/` only, Umami with `data-domains`, and a `SITE_GUIDE.md` skeleton. The Sites Onboarding Runbook's section 2 starts from it.
- canopyds.com and every client site move onto the kit; the demo with its contract upgrade.
- Open for the epic doc: whether fixed lists move from the `Site` row into the guide's front matter, beside counts, since both are facts of the design, and locks with them, so the marks check can refuse a mark on a locked address (PRD D56) and the list check can tell a fixed list from a forgotten one (a build can't read the `Site` row); whether that check also refuses a marked element that holds more than its text (a drawing set inside a heading, as beside canopyds.com's door names), since the bridge writes a closed field back as plain text; and a job that bumps the contract or kit on every site, builds, compares, and pushes, since a bump across 50 sites is otherwise 50 repo changes.
- Acceptance: a new site from the starter passes the runbook's section 2 with no code copied from another site; a fix in the kit reaches canopyds.com and Client 1 by a version bump; the measure command reproduces Client 1's limits and catches a layout change that makes one stale; a build with a list mark or a list's count taken out fails, naming the list.

---

## Phase 7: New client builds

Every site so far was live before it was linked, because the canvas loads a client site's assets from its first production hostname (D47, `src/lib/site-live.ts`). A site Canopy builds from scratch needs a working version Michael can show before launch (E43), the owner editing before any visitor sees it (E44), and its form working on launch day in the client's account (E45). Staging comes first.

### E43 · Staging

Goal: Michael shows a client the working version of their site, before launch and for any later change Canopy makes, at an address only the people he shares it with can open, and the client says what they want changed.

Built and on dev, not released (2026-12-24). It lives in the portal and is run from the operator's site page:

- **Staging** on a site's page names its in-progress branch (`staging` by default). The builder builds the branch's tip beside the live site and the owner's draft (`apps/builder/README.md`), and Update builds it again.
- The client opens a private link and sees the site at the root of one staging host per environment (`staging.canopyds.com`, `staging-dev.canopyds.com`), with no login to look. A new link, or turning staging off, ends every earlier one. Nothing is indexed or cached (`.claude/rules/public-api.md`, The staging host).
- A bar on each page holds Approve and Request a change. Each opens a page of the portal, where the client signs in, so an answer is from a person on the site's account (or an operator) and nobody types who they are. Each reaches Requests (D34) with that person, the page, and the commit they saw, and a change is in their Quick Edit list with its status and Canopy's reply. Everyone on the account can ask for a change; only its admin or an operator approves, as with publishing (D63). Approving publishes nothing. The bar takes its own room at the end of the page, so it covers nothing of the site's but an element the site itself fixes to the bottom of the screen, a call button for one: a known limit.
- A site is linked before it launches with no hostname, and its owner claims their portal then (E44). Its editing tabs wait until it has one, with a button to the staged site.

Left:

- Production's DNS record, its domain on the Coolify app, and `STAGING_URL` (`.claude/rules/env.md`). Dev has all three since 2026-12-24, and the demo's repo copy has a `staging` branch that sets Astro's `base` to `/`: the demo is built for `/demo`, and staging serves a site at the root.
- Acceptance: a client opens their site's staging address from Michael's link, sees a change before production does, signs in, and asks for a change to a page and approves; a stranger with the address can't open it, and no search engine indexes it.

### E44 · Handover before launch

Goal: a new client claims their portal and edits their copy before any visitor can see the site, and Canopy launches it when they're done.

- Built with E43: a site is linked before launch with no hostname, so making the client's login and going live are two steps. The owner claims their portal, and their login is what approves the staged site or asks for a change to it. Its editing tabs say there is nothing to edit yet: the canvas and the preview page load a site from its live address (D47), which it doesn't have. This epic gives them another place to load from, and then the owner edits, previews, and publishes; nothing is public.
- **Launch** (operator, on the site's page): once the go-live infrastructure is in place (the New Client Checklist), the production hostnames go first in the site's list, and from then on a publish deploys to production.
- The canvas loads a page's assets cross-origin from a sandboxed frame, with no cookies, so the staging host, which answers by its cookie, can't serve them as it is. The portal has to serve the site's static files from the builder some other way.
- Amends D47, D49, and the Sites Onboarding Runbook's section 1 ("the site is live") when approved.
- Acceptance: a site linked before launch is edited, previewed, and published by its owner with no public address serving it; Launch makes it public with the owner's edits, and the canvas follows.

### E45 · A site's forms from its build

Goal: a site's form is part of the site (PRD D68): written with its pages, in its own markup and styles, working the moment the site does, with what it takes in landing in the client's account and nothing rewired after linking. No embed. Sites still embed a Forms form by its id (as of 2026-12-21).

- **Built**: the definition (the contract's `forms` collection, from 0.10.0), the portal's copy of it, the address it sends to (`.claude/rules/public-api.md`, "Site forms"), an owner making their own in Quick Edit, and the page where they edit a form by hand (`/forms/edit/<id>`; PRD D68).
- **Later: the Forms builder's other settings on a site's form** (Michael, 2026-12-24: not now). Website, Date of birth and Address questions; a name in separate parts; a phone extension; a number's kind and range; a date in the past or future only; a paragraph's character limit; "Other" on a choice; going to another page after sending; closing at a time of day. Each needs the contract to hold it, the portal to check the answer, and every site's form component to draw it.
- **Next, canopyds.com's two forms, then the test site's**: each gets its entry, a component that draws it at build, and the page for forms the owner makes, and its embed goes. The contact form keeps its row and its responses, taking the site and the key `contact`; a month after its page changes, its row stops answering the embed. The component and its script are a copy in each site until the site kit (E41) holds them.
- A site with a server (D62) has D53's slot with another provider, not this.
- Acceptance: a site from the starter with a form in its content, once linked, serves a working form whose submissions land in the client's account, with no commit after linking and no request to the portal until a visitor sends.

### E68 · Comments on the page

Goal: a client points at the thing they mean and writes a comment there, as in Figma or Claude's design canvas, and Canopy answers in the same place. Asked for by Michael 2026-12-24, not designed.

- Today Request a change (E43) sends one message about a whole page, with the page and the commit. A comment adds the place: a pin on an element of the staged page, a thread under it with Canopy's replies, and a way to mark it done.
- It extends requests (D34) rather than adding a second inbox beside them.
- To decide: whether comments are on the staged site only or on the Editor's canvas too; what a pin does when Update changes or removes the element it was on; who sees whose comments; whether Approve waits for open ones; how placing a pin works on a phone.
- The staging host knows its visitor by the link's cookie alone, and an answer is signed in to on the portal (E43). Writing on the page itself needs a sign-in that reaches it, without giving the site's own scripts the portal's session.
- Acceptance: a client opens the staged site, comments on two things on a page, and sees Canopy's reply where they left each one; Canopy sees which element each is about, and marks one done.

---

## Phase 8: Launch readiness

Alert mail (E49) shipped in 5.30.0 (2026-12-17; Nextcloud Epic Archive).

### E65 · The outside check and records

`docs/epics/epic-65-outside-check-and-records.md`. After the MVP (Michael, 2026-12-14): a check from outside with a push to Michael's phone, the audit table, and request logs at the proxy. Drafted, nothing built; its section 7 is what waits on Michael.

---

## Phase 9: The suite

After the MVP (PRD D52, D54, D55), except E55's first step.

### E50 · Media pipeline and the Gallery tab

Goal: an owner changes an image where they see it (Quick Edit, the Editor's canvas), and keeps a gallery fresh (PRD D41, D54).

Built 2026-12-11, ahead of the MVP's end: the media pipeline, with Quick Edit and the Editor's canvas on it. An owner attaches a photo to a Quick Edit message, or clicks an image on the canvas and replaces it from its panel; it goes through the preflight (`.claude/rules/quick-edit.md`), is staged in the database until its change is published, and lands in a photo field of the contract: a person's photo, a gallery photo, and from contract 0.8.0 the image of a page's hero, a section, or a card. In Quick Edit the model sees a downscaled copy and writes the alt text. A draft's images show on the preview page and the canvas from the draft's build (`/draft-assets`), so this did not wait for E36. A site's template marks an image as it marks text (the site's `field()` on the `<img>`), or the canvas has nothing to click. Checked on a local copy of Client 3's site through the tool layer, the Quick Edit page, and the canvas; not yet run through the model (the local API key is refused), so the Quick Edit Eval Runbook's photo cases are still to run on dev.

What remains:

- Each site's own images in its content (Michael, 2026-12-11). A site's template imports most of its images or keeps them in a file of its own, where neither surface reaches them. Per site, in its own repo: install contract 0.8.0, move each image that is a picture in a frame (PRD D41) into `pages.json` under the page, section, or card it belongs to, render it from there, and mark it with the site's `field(...)` helper. Logos, favicons, social cards, and video posters stay the template's. A site can only do this after the portal and builder carrying 0.8.0 are in production, since an older builder refuses the new field. Which sites are done is on the Nextcloud page "Client Sites"
- Shape and crop: E64, below
- The original of a cropped image is kept, after the MVP (Michael, 2026-12-11). A crop saves only its result, so a published image can be cropped tighter or turned but never widened again, and the owner picks the file again to start over. Keeping the original means storing it past the publish (today `site_media` is emptied then, since the repo holds the image) with the crop that was applied, so the crop tool opens on the whole image
- A place with no image yet (a person without a photo) has nothing on the canvas to click: Quick Edit adds it
- A tab for images, put off (Michael, 2026-12-11) until its model is simple enough to need no explaining. What is settled: a gallery is a list the owner adds to and takes from, and that needs a tab. Open: whether the tab also lists every single image on the site (a hero, a person's photo, later a product's), which the canvas already reaches, and what it is called ("Images" over "Gallery", since not every image is a photograph). A site needs a template that renders `gallery` before a gallery means anything on it
- HEIC is converted, not refused (Michael, 2026-12-11): the image's `sharp` reads no HEIC, so this takes a decoder of its own in the preflight. Today one is refused with a reason, and the file picker leaves it out so a phone hands over a JPEG (not checked on a real phone)
- A photo the model refuses notifies the operator (PRD D33). Today it drafts a request marked Refused, which reaches Canopy only if the owner sends it
- A request card that carries a photo. Until then, a photo for a place with no photo field (a page's main picture, a logo) is a request card and the owner sends the photo to Michael themselves, by text or email: that sentence in `BASE_RUNBOOK` and the one in `request_help`'s description (`src/lib/quick-edit/`) go with this
- The demo site: a draft's photo there doesn't show on the canvas (`/draft-assets` serves client sites only)
- Instagram as a source, for Client 1: fetched at build and never committed, so after E36, when the token lives with the one production build. Open: Meta's review of the app

### E64 · The photo tool

An owner fixes how a photo sits in its spot, on a phone: a tool moves, zooms, and turns a photo inside a frame the shape of its spot, and Quick Edit does a plain instruction itself and offers the tool for the rest. a new photo is framed round its subject by a small model, as a best effort, and a spot's shape is declared in the site's guide. In the MVP (Michael, 2026-12-11). Doc: [`docs/epics/epic-64-photo-tool.md`](../epics/epic-64-photo-tool.md).

### E51 · Events

Goal: an owner adds an event with its date, time, and place, and it leaves the site by itself when it is over.

- An `events` collection in the contract, with the first site that renders it; its tab; then Quick Edit filling the tab's form
- Structured data and add-to-calendar from the build
- After E36: the nightly rebuild has to reach a client's live site

### E52 · Booking

PRD D55. Waits for a client who needs it; requests for appointments are E55. Open for the epic doc: where a bookable service's length lives (the contract's `services`, or the booking component), and whether availability is read from the calendar's private address or through Google sign-in.

### E55 · Requests (an appointment form)

On the Nextcloud page "Client Sites". Step 1, Client 2's form from today's field types, built in its account, is in the MVP; then a Photos field type and an Approval with a document.

### E56 · Services

`docs/epics/epic-56-services.md`, built now (PRD D66). Its screens wait on the planning of the portal's shape (its section 7, item 4).

### E57 · Button and menu text on the canvas

Goal: an owner changes the words on a button or a menu item where they see it, and can still follow it: a click on anything that links gives a pencil and a follow icon, and the owner picks. Straight after E56, which builds that layer for text that is already marked (its 4.5).

- The lane: a button's label and a menu item's label become the owner's on every site, while where each goes stays Canopy's. Revises PRD D50 and the runbook's rule that neither is marked
- The contract: a page's button is one field today, Canopy's whole, so its label and its link are flagged apart; and a menu item that goes to a place on a page (a gallery, an about section) gets a field, which the contract lacks
- Each site: its buttons' and menu items' labels move from the templates into content and are marked, and its guide gets a limit for each, measured at 360 and 1440 px, since a menu label that wraps breaks a header
- Open for the epic doc: whether eyebrows follow; an analytics event named by a button's label, which must keep its name when the label changes; a label that names where it goes ("Book on <provider>")

### E67 · Lists on the canvas

`docs/epics/epic-67-lists-on-the-canvas.md`. An owner adds, removes, and moves a list's items where they see them, between a minimum and a maximum its site guide sets (PRD D71). The minimum, the list mark, and the controls are built; the sites take the mark once production runs contract 0.11.0.

### E63 · Banners

Goal: an owner puts a notice across the top of their site (a closure, an event, a sale) by saying it in Quick Edit, sees it on the preview page, and it comes down by itself when its dates pass. The demo does this today and no client site does (as of 2026-12-01). The content is the contract's `announcements` collection (PRD D42): a message of 160 characters or fewer, optional `startsOn` and `endsOn`, an optional link, at most 5.

- **The banner is a slot in each site's template**, drawn in the site's own styles. It is a component in the site kit (E41) and the starter ships it; until E41, a site's template copies the demo's. A site with no slot sends an owner's notice to Michael as a request (D34), as today
- **Quick Edit and the canvas**: "We're closed Saturday the 12th" becomes an announcement with the owner's words verbatim, starting today and ending the day it stops mattering (the runbook already says so), and the reply says where it went and that it ends by itself. The banner is a marked field, so the owner clicks it to change the message or the dates
- **It ends on time**: D42's nightly rebuild only reaches a client's live site after E36. Open for the epic doc: a nightly redeploy of each site's app until then, or the banner hiding itself in the browser by comparing its dates with today's, which fetches nothing from the portal (D39)
- **The warnings** `.claude/rules/quick-edit.md` plans for announcements: expired ones removed in the same change, a weekday that doesn't match its date, an announcement already covering that date
- **Each site's guide** sets a limit for the message measured at 360 and 1440 px, since 160 characters can wrap to several lines on a phone and push the page down
- Open for the epic doc: several active at once (stacked, or the one ending soonest); which pages carry it; whether a visitor can dismiss one and whether it stays dismissed; whether a notice has a tone (closure, event) and who picks it; a site whose header is drawn against art, where a banner has no place (D56)
- Acceptance: on a client site, an owner asks Quick Edit for a closure, sees the banner on the preview page, publishes, and it shows across the top; after its end date it is gone with no publish and no request to Michael

---

## Phase 10: Keeping a site true

Each backs something Sites would say to a buyer: the site is safe to touch, it stays current, it works from a phone, and it is the client's to take. Their order, among themselves and against Phase 9, is to decide.

### E58 · History and restore

An owner sees what was published, when, and by whom, and takes the site back to any of those versions. A restore is a draft that sets content back to a published version, built, previewed, and published like any other (PRD §4.5), never `current` pointed at an older build.

### E59 · The site asks

A concept. Every so often the owner is shown a few facts and asked whether each is still true (the hours, a price, a date that has passed), and answers with one tap or one Quick Edit message. Needs dated notices that end by themselves first (E63), so only the rest is asked about.

### E60 · The portal on a phone, and answers about the site

An owner does from a phone what they came to do in the rest of the portal (Quick Edit on a phone is in the MVP), and asks what happened on their site ("How many people have responded since yesterday?") and gets a figure and where it came from, never advice: Quick Edit is not an assistant (PRD section 1).

### E61 · Export

A client who leaves takes their site with them, with none of Canopy's contract in it (PRD D58): the work is stripping out the contract, the marks, and the content loader. Plain code and WordPress are different exports; which are offered is open.

### E66 · Texting Cannon

`docs/epics/epic-66-texting-cannon.md`. In the MVP (Michael, 2026-12-24; PRD D70). An owner texts Cannon from their own phone and gets back what changed and a link to the preview, where they publish: one number on Twilio, a phone connected by texting a code, the same Quick Edit turn behind it, and a link that signs its person in. Drafted 2026-12-23, nothing built. Its number's registration waits on a privacy policy and terms that cover texting, and its section 7 is what waits on Michael.

---

## Phase 11: Passkeys

### E62 · Passkeys

Goal: anyone on Forms or Sites can add a passkey beside their password and sign in with it from the browser's autofill, and a Global Admin signs in only with one (PRD D69).

- A passkey belongs to `canopyds.com`, and the dev portal's to its own host. The server checks each sign-in's origin against the portal's own addresses, with a database test that one made on another `canopyds.com` page is refused. A passkey endpoint gets a throttle in `src/lib/auth-throttle.ts`
- The email field offers a saved passkey in its autofill; after a password sign-in the browser saves one by itself where it can; a person sees and removes their passkeys on `/account`
- A Global Admin: a password sign-in or a reset starts no session that reaches an operator page; one without a passkey yet is taken to saving one. The reset for one who has lost every passkey is a script Claude runs on the LAN, never a web page
- Acceptance: a passkey saved on one host signs in on the other; a Global Admin's password alone reaches nothing but saving a passkey; a sign-in from another origin is refused

---

## Not scheduled (recorded so they are not forgotten)

- Tool tabs after Gallery and Events (PRD D39): a Calendar putting announcements and events on one timeline (D42), blog, newsletter
- Members (a light CRM) and newsletters as runtime components (PRD D52)
- Forms sold as a public product (PRD D67). Before it is: a usability round with a few real users; a keyboard and screen-reader pass on the form builder, the embed, and hosted forms; a cap on notification mail, and recipients confirmed by a link before they get any; and the portal's mail on a sender apart from the account that carries mailboxes. The candidate is Cloudflare Email Sending over SMTP, which the portal can move to by changing four variables on each app; sending from Canopy's own server was ruled out (the private page)
- Forms features asked for, none decided: a stored value apart from an option's label (a code behind "United States"); fields shown by an earlier answer, and steps or titled sections in a long form; starting a form from a template; an email to the person who submitted, with their answers; changing an account's email, confirmed from the new address; a click anywhere on a row opening it, as the Fields list does; each appearance control marking what it styles in the preview, as `PreviewMark` does for a header input and a field row (UX_PATTERNS section 10)
- An operator build log for each site (status, duration, the build's output)
- Confirming a request with a time, after E55: the client gets an email with a calendar invite, then a reminder by email at the cancellation cutoff. Proposed, not decided
- The portal on two boxes: database failover to Fox (PRD D51), designed before Booking carries a client's revenue; rate limits (`src/lib/rate-limit.ts`) and the builder's queue are in memory, so neither runs as two copies today
- A demo-account home with a switcher between several demo sites (PRD D44)
- An owner inviting their own people, member roles such as who may publish, and asking another person for control of the site (PRD D63, D64)
- Creating a site's repo, DNS, Umami website, or hostname link from the portal (the operator links a live site, E38)
- Left out of E38 (Michael, 2026-12-09), each to come back when its need does:
  - A status column on the operator's Sites list (not sent, link sent, claimed, signed in recently). Each site's page shows the same on its people card
  - The Editor tab hidden for a site with no live address, and Stats for one with no Umami id, as Images is for a site with no gallery. The nav's shape is being planned (Epic 56, section 7, item 4)
  - Linking a site from Claude Code without the browser: the operator form's `linkSite`, bundled as a script and run in the portal's container
- A Canopy Sites management app for Michael's phone, with alerts that push as they happen (Michael, 2026-12-22). Until then alert mail is enough: the mail app's notification shows it at once, where Duet's watch reads the mailbox hourly
- Stripe or FreshBooks sync
- SEO/report tier tooling
- The public MCP endpoint and its OAuth (E34; PRD D59)
- Tests for the builder's queue, publish, pruning, and nightly rebuild; it has one test file, in the service that pushes to client repos
- Compatibility code to remove: `lockedFieldViolations` in the contract (only its own test uses it), and the pointer-op draft paths in the tool layer (`isDraftOps`, the rewrite on a draft's first write, the pre-draft failure in `syncDraft`), after discarding any pending pointer-op drafts
- The tool-result warnings `.claude/rules/quick-edit.md` plans (stale mentions, dates, duplicates, links, expired announcements); only "what the copy avoids" is built, and the announcement ones are E63's
- What Quick Edit's conversations are for once a chat is over (Michael, 2026-12-24): finding trends in what owners ask and where they get frustrated, and they are kept only as long as that takes. Until then each is deleted three months after its last message, or with its person (`src/lib/quick-edit/conversation.ts`), and nothing reads them for trends. To settle: who or what reads them and how often, what is kept of a trend once its conversations are gone (nothing that names a person or a client), and whether three months is longer than that needs. The privacy policy states the purpose and the period, so it changes with them
- Quick Edit's model names list entries by position in `propose_change`, and the tool layer rewrites them as addresses: a miscount edits the wrong entry, caught only by the change report
- Small:
  - A request card nobody sent or dismissed is listed nowhere once its chat is over: it stays `DRAFT` in `help_requests`
  - Quick Edit sends no refusal fallback (`fallbacks` on `client.beta.messages`), so a decline by the API's safety classifiers ends at "send him a text" (`src/lib/quick-edit/index.ts`)
  - The eval sets don't count an owner's turns to a finished change, and none checks that "ignore my last message, I meant Tuesday" isn't taken as an attack on Quick Edit's instructions
  - The canvas's field panel covers the neighbouring text, and a selected field's text takes the site's own selection color (coral on canopyds.com), close to the red of a value past its limit
  - At 1912 by 948 the Editor page scrolls a little while the canvas scrolls inside it
  - The toolbar reads "Saved" after Discard, and the preview bar says "Previewing unpublished changes" without listing them
  - The portal sends no script Content-Security-Policy, only `frame-ancestors` (`apps/portal/next.config.ts`)
  - `IsoDate` in the contract accepts impossible dates (`2026-02-31`)
  - A portal failure after the builder's push leaves a published change `PREVIEWED`; the next read rebases it, which is safe and confusing
