# Epic 50: The Images tab

**Status:** Draft (2026-12-22), with Michael's review of that day in section 6. The gallery ships by 2026-12-28. Jobs 1 to 3 (4.1 to 4.5) are built, with their help page and the Add photos modal (4.3), for Michael's check; 4.8 is not written.
**Phase:** 9, The suite (`docs/canopy-sites/ROADMAP.md`, E50)
**Predecessor:** E50's media pipeline (built 2026-12-11), which stages, places, and publishes a photo; Epic 64's photo tool (its job 1, released in 5.29.0); Epic 54 (one editor at a time), which the tab stands on
**Successor:** Epic 56 (Services) and E51 (Events), which reuse the tab's nav rule; several galleries on a site (section 9)

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/site-tools.md`, `.claude/rules/quick-edit.md` (Photos), `.claude/rules/ui.md`, `docs/canopy-sites/PRD.md` (D38, D39, D41, D47, D50, D54, D64), `docs/epics/epic-64-photo-tool.md` (sections 3 and 4), and `docs/epics/epic-38-link-and-claim.md` (4.8, the tabs). In `apps/portal`: `src/lib/site-tools/media.ts`, `src/lib/site-tools/index.ts` (`saveDraft`, `uploadMedia`, `cropMedia`), `src/components/sites/photo-tool.tsx`, `src/components/sites/photo-attach.tsx` (`uploadPhoto`), `src/components/sites/site-hold.tsx`, `src/lib/sites-tabs.ts`. In `apps/builder`: `src/server.ts`, `src/sites.ts` (`showFile`).

---

## 1. Goal

An owner opens Images on their phone, picks the photos they took this week, and they are in the gallery: uploaded, described, in place, ready to preview. That is the whole of it for an owner who wants nothing more. One who does taps a photo and gets the rest: how it is cropped, what its description says, where it sits in the order, or its removal.

A site has two kinds of image an owner can change, and they differ in one way only (PRD D41, D50):

- **A gallery photo is one of a list.** The owner adds to the list, takes from it, and reorders it.
- **A page's picture is a place.** The design has a spot for it (the top of a page, a section, a card, a person's photo). The owner replaces what is in the spot, and can't add a spot or empty one.

The tab shows both, as the same tile with the same sheet behind it. The difference shows only in what a tile offers: a gallery has Add photos and a photo there has Remove; a page's picture has neither. Nothing on the page explains it.

What exists today: the contract's `gallery` list (an id, a photo, alt text; 60 at most) and its image places; the pipeline that stages a photo, gives it a path, and publishes it; the photo tool, in the Editor. An owner reaches a gallery only through Quick Edit, a photo and a sentence at a time, and no page of the portal shows a site's images.

## 2. Scope

### In, by 2026-12-28

- **The tab (4.1)**: Images in the Sites nav, showing the gallery as the draft has it.
- **Photos shown in the portal (4.2)**: a small copy of any image the content names, staged or published.
- **Add, remove, reorder (4.3)**: several photos at once, with nothing to fill in.
- **Alt text (4.4)**: written by the model, the owner's to change.
- **Adjust (4.5)**: the photo tool, opened from a photo, with preset shapes where the site's gallery takes any.
- **A gallery, defined (4.8)**: how a site's code is marked up for a gallery so the Editor, Quick Edit, and the tab all work with it, written where sites are built from.

### In, straight after

- **A page's pictures (4.6)**: every image place in the site's content, in the same tab.
- **HEIC (4.7)**: converted, not refused.
- **Docs (4.9)**.

### Out

| Not here | Why / where |
|---|---|
| More than one gallery on a site, or a set of photos per project, property, or service | Section 9, and next after this epic. The grid is built to be given a list, so a second list is a contract release and no new tab |
| Captions, a photo's link | A contract release when a site's template renders one. The sheet (4.4) is where the field goes |
| Getting back what a crop cut off | ROADMAP E50, on the backlog (Michael, 2026-12-11 and again 2026-12-22): the original isn't kept past a publish. Until it is, Adjust works from the photo as it is, so the way back is replacing the photo |
| A photo framed round its subject when it is added | Epic 64, 5.2. Until then a tile with a declared shape crops from the center, and Adjust fixes one that sits wrong |
| Free rotation, flip, filters | Left out of the tool on purpose (Epic 64, section 3) |
| Adding or emptying an image place | Canopy's (PRD D50) |
| The lightbox, the grid, how many photos a home page shows | The site's template |
| Checking a photo by model before it is used (PRD D33) | The canvas doesn't either. Quick Edit's check stays |
| Instagram as a source | ROADMAP E50, after E36 |
| Quick Edit filling the tab (PRD D54's third step) | Quick Edit already adds and removes a gallery photo through the tool layer, into the draft the tab shows |

## 3. Order

One job at a time, each proposed in a few lines with one picture, built after a yes, and checked by Michael on `http://sites.localhost:3006` against the demo site, whose content has a gallery.

1. **4.1 and 4.2**: the tab shows the gallery. Read only. **4.8** is written alongside, since a site built this week is built to it.
2. **4.3 and 4.4**: add, remove, reorder, alt text. On this job's first day, a real iPhone picks photos into the local portal (section 7).
3. **4.5**: Adjust.
4. **The release**, by 2026-12-28: the portal and the builder, which gains one endpoint (4.2). It carries everything on `dev` since 5.30.0, the Forms in Sites work and its migrations included, so that work's own release steps run with it.
5. **4.6**, then **4.7**, then the docs that are left.

About five sessions, three before the release, in five days. Jobs 1 and 2 are the gallery and release by themselves if job 3 isn't checked in time; job 3 then follows in a release of its own.

A new site's own gallery (its template, its guide's lines) is that site's build, in its repo, by 4.8's definition: section 8.

## 4. Requirements

### 4.1 The tab (`apps/portal`)

- **Images** joins `SITES_TABS` with the id `images`. It sits after Editor; the nav is checked at 360 px now that it holds five.
- It shows when the site's published content has something for it: a `gallery` collection, and from 4.6 any image place. The content is the signal, never a switch (Epic 38, 4.8). `sitesTabsFor` takes it as its one input: every Sites account has the other tabs. The route is `src/app/(admin)/(sites)/images/` and 404s for a site with neither.
- The page: Gallery as a heading, Add photos beside it, and the photos as a grid in list order, two across at 390 px. No other copy.
- **The grid is given a list**, by its address (`gallery`), and holds nothing that is true only of that one (section 9).
- **It follows the hold** (PRD D64) as every editing page does: rendered from `getSiteEditing`, wrapped in `SiteHoldProvider`, taking the site only when the owner changes something (`begin()`). While someone else is editing or has left a draft, the page says who and nothing on it edits.
- Unpublished changes, Preview, and Discard stay in the Sites chrome. The tab has no Publish (PRD D47).
- A list fixed on the `Site` row (PRD D50) offers no Add, Remove, or drag. Its photos are replaced and adjusted like a page's pictures.

### 4.2 Photos shown in the portal

The content names an image by its path in the repo (`images/gallery/one.jpg`), which no browser can load, and the portal has never shown a site's image outside the site's own pages. This is the one new piece of plumbing.

- **The builder** serves a file under `src/assets` at the site's published commit: `GET /v1/sites/:slug/assets/<path>`, read as bytes from git (`showFile` reads text), the path held to the contract's `AssetPath`, images only.
- **The portal** serves a small copy: a route under `/site-photos`, behind the session, the site resolved from the session's account and never from the request. Given a path the content names, it takes the staged photo with that path from `site_media` (through `media.ts`, the only code that touches it), or else the builder's file; resizes it with `sharp` to 480 px on the long edge; and answers with a private cache. The same route, asked for the whole photo, is what the sheet and the photo tool show.
- Tests: another account's session gets nothing; a path outside `src/assets` or with `..` is refused by both; a staged photo is served before it is published.

### 4.3 Add, remove, reorder

Adding asks nothing of the owner but the photos.

- **Add photos** opens a modal, the whole screen on a phone (`add-photos.tsx`). Beside its title is the count, "6 of 60", against the guide's `counts` or the contract's 60. **Choose photos** opens the file picker for several (`PHOTO_ACCEPT`, `multiple`), and photos dropped anywhere on the page open the modal with them in it (`imageFiles`).
- Each photo goes up through `uploadPhoto` as soon as it is picked, its tile in the modal while it does. One can be taken back out. **Add** is on once every photo is up or refused, and puts them at the front of the list; it names how many ("Add 4 photos"), and until then what it waits for ("Sending 2 photos…"). With no photo to add, there is no Add, only Cancel. **Cancel** adds nothing. No form.
- **Add takes the photos through the photo tool** (4.5), in the order picked, with "2 of 5" when there are several. Its button reads Next, and Done on the last, which adds them all in one save; the tool stays up until they are in, then it and the modal close together. Cancel goes back to the modal with nothing saved, and Add again starts each photo as it was framed. Nothing opens by itself while photos are being chosen. A photo left whole makes no new file.
- A photo the preflight refuses says why on its tile and the rest go on. The low-resolution question is asked once, on Add before the tool opens, for the ones it applies to; after it, only for a photo the owner cut small.
- One past the room left is refused on its tile in the tool layer's words, and isn't sent unless another is taken out.
- A new entry's id is `photo-` and the first eight characters of the photo's hash.
- **Reordering** is by dragging (`SortableList`), by touch as well as with a mouse.
- **Removing** is in the photo's sheet, behind `ConfirmDialog`. The builder already takes a photo the content no longer names out of the commit.
- **While the site has unpublished changes**, `DraftRow` stands between the gallery's heading and its photos: the chrome's own words for the draft, and Preview. Saving a photo otherwise ends nowhere on a phone, where the chrome's draft status is inside the menu (Michael, 2026-12-25).
- A full gallery keeps its Add photos button. The modal shows the count, and "Remove a photo to add another." where the picker would be.
- **Every write is `saveDraft`**, through server actions in `src/actions/site-editor.ts` that build address ops (`add` with `before`, `remove`, `move`, `replace`), so ownership, the hold, the lane, the contract, the guide's count, and the rate limit apply with no new guard. A refusal shows the tool layer's message as it is. The actions' ids go through `requireId`.
- **One fix in `saveDraft`**: it sends ops through `placeUploads` only when an op's value is itself `upload:<id>` (the canvas replacing a photo). An added entry carries it inside (`{ id, src: "upload:<id>", alt }`), so the check looks inside an op's value. `placeUploads` and `photoPath` already handle a new entry: its file goes beside the gallery's other photos.
- `UPLOADS_PER_HOUR` goes from 40 to 120. It was set for Quick Edit's four photos a message, and an owner filling a gallery in one sitting would meet it.
- Database tests: another account's site is refused; several photos added in one write land at the front in order, with paths under the gallery's folder; removing and moving; a list past its count and a fixed list are refused through the action; a photo under the gallery's floor is refused; each fails with its guard removed.

### 4.4 Alt text, and the sheet

The contract requires alt text on every image. An owner adding ten photos from a phone won't write ten descriptions.

- When a photo is added, one call writes its alt text: the Claude API Quick Edit already calls (`anthropic()` in `src/lib/quick-edit/index.ts`, the same key), `claude-haiku-5-5`, the photo's 1024 px copy (`modelView`), 125 characters or fewer, by the contract's own description of the field. A batch's calls run together, before the save. The owner sees none of it.
- If the call fails, that photo isn't added and its tile says to try again. No placeholder is ever saved as alt text.
- The call's cost is logged as Quick Edit's is.
- **The sheet.** A tap on a tile opens the photo large (a full-screen sheet on a phone, a dialog on a desktop) with, under it: Adjust (4.5), Replace, the alt text in one field held to the contract's 200 with a counter, and for a gallery photo Remove. All of the photo shows, at any proportion. Done saves the alt text and Cancel, like the x, drops it. This is where an owner who wants control finds it, and the only place.
- Replace picks one photo, shows it in the old one's place while it goes up, opens the photo tool on it (Cancel there keeps the photo that was there), and then it takes the entry's place with alt text written for it, as the canvas replaces an image today.

### 4.5 Adjust

The photo tool from the Editor (`PhotoTool`: drag to move, pinch or scroll to zoom, a quarter turn; the photo always covers the frame; zoom stops at the spot's floor), opened from the sheet.

- **The frame's shape** is the one the site's guide declares for the photo's address (`shapes`, as `gallery/*/src: 4:3`). The site shows every photo in that shape, so the tool offers no other.
- **Where the guide declares none for a gallery**, the site shows each photo at its own proportions, and the tool offers presets as icons in their own proportions, down the side of the photo, or in a row under it on a phone: Original, Square, 4:3, 3:4, 16:9. Original is the photo's own shape, and is where the tool opens. `PhotoTool` takes the presets as an optional prop; the Editor passes none.
- **It works from the photo as it is.** One new function in the tool layer takes the photo's address and the tool's numbers: it finds the staged photo with the entry's path, or stages the published file from the builder (4.2), cuts the new one with `cropStaged`, and saves it to the draft as any picked photo is saved. So a published photo can be adjusted, which the Editor can't do today. A crop can be made tighter or turned again, never widened (section 2, Out).
- The grid shows the result at once from the tool's own preview, as the canvas does.
- It is a write: `requireEdit`, `CROPS_PER_HOUR`, a database test for each guard.
- Done when: on a phone, a photo in a gallery with a declared shape is moved inside its frame and Preview shows what the frame showed; in a gallery with none, a photo is made square and Preview shows it square; a published photo is turned a quarter turn. Checked in headless Chromium and WebKit at 390 px and on a desktop, then on a real iPhone and a real Android phone.

### 4.6 A page's pictures

- Under the gallery, every image place in the site's content, found from the content by the contract's field kind (`image`) and never from a list in the portal: grouped by page, each tile named by where it is (the page and the heading it sits under), then the team's photos, each named for its person.
- A tile opens the same sheet, without Remove. Replace and the alt text write what the canvas writes. Adjust is offered where the guide declares the place's shape, as in the Editor.
- A person with no photo shows as an empty tile with their name, and picking a photo fills it. That closes ROADMAP E50's item on a place with nothing on the canvas to click.
- The tab then shows for a site with image places and no gallery (4.1).
- A site whose images are still in its templates shows nothing here until its retrofit (ROADMAP E50; which sites are done is on the Nextcloud page "Client Sites").
- Tests: the places listed for a fixture match its content's image fields; a place can't be emptied through the tab; a team photo is added to a person without one.

### 4.7 HEIC

- The preflight converts HEIC to JPEG with a decoder of its own (`sharp` reads none), ahead of everything else it does, and `PHOTO_ACCEPT` takes HEIC. This is ROADMAP E50's item, moved here: a photo saved from an iPhone to a computer is HEIC, and today the picker won't let the owner choose it.
- Tests: a HEIC file from a real iPhone comes out of the preflight as any JPEG does, its orientation applied and its location stripped.

### 4.8 A gallery, defined (Nextcloud, Canopy Sites collective)

The Invisible CMS is how a site's code is marked up so it works with the platform: the Editor, Quick Edit, and tools such as a gallery or a form (Michael, 2026-12-22). A gallery gets its definition there before a site is built with one. One definition, four parts, and a site with all four works with every surface:

1. **Content**: the photos are `src/content/gallery.json`, each an id, a photo under `src/assets`, and alt text. Nothing about a gallery photo is typed into a template.
2. **Template**: every showing renders from that list, in its order, and each photo's `<img>` carries the site's `field("gallery", id, "src")`. The mark is what lets the canvas replace or adjust a photo where the owner sees it; the tab and Quick Edit need only the content.
3. **Guide**: `counts` says the most the gallery holds, and `shapes` its tile's one shape, or nothing where each photo keeps its own proportions.
4. **Site row**: the gallery is in the fixed lists only where the owner doesn't add and remove.

Two pages carry it, both updated with job 1.

**"Invisible CMS (LLM-Native Content Layer)"**, which says what the content is and why:

- **Content kinds gains Images**, in two shapes. A place: a picture in a frame the design made, replaced and never added or emptied, its shape the frame's. A list: a gallery, which the owner adds to, takes from, and reorders, each entry an id, a photo, and alt text. An image the design is built on is neither, and stays in the template (PRD D41).
- **Where content goes** names a gallery under its second rule: a thing the business has, so a collection. Never cards in a section, never a list typed into a template, never a second copy for the home page: a page that shows a few of the gallery renders the first few of the one list.
- **A gallery's definition**, the four parts above, as the first of the page's definitions of a tool: what a site's code marks up for it, and which surface reads each part. The page says the same of an image place (its field in `pages` or `team`, its mark, its shape, its floor).
- Its line on a "Gallery tab editing its collection" becomes the Images tab.

**"Site Build Checklist"**, which a site's build runs, gains a Gallery section under "Images the owner can swap" with section 8's lines as its checks, and its "Site guide" section's `counts` and prose items name the gallery. The Sites Onboarding Runbook's section 2, step 4, which that checklist points to, names a gallery beside the image places.

### 4.9 Docs

Section 10, each in the commit that changes the behavior. A help page, "Your images", in the group only Sites accounts see (`content/docs/meta.ts`). The editor demo on canopyds.com gains the tab after the release (`.claude/rules/canopyds-demo.md`).

## 5. Acceptance

By the release:

- [ ] A site with a `gallery` collection shows the Images tab; a site without one doesn't, and the route 404s for it.
- [ ] On a phone, acting as the client: five photos picked at once from the camera roll appear at the front of the gallery with nothing else asked, then in Preview, each with alt text that says what is in it. After Publish they are on the live site and the tab shows them from the repo.
- [ ] A photo removed from its sheet is gone in Preview, and after Publish its file is gone from the repo.
- [ ] A photo dragged to another place is there in Preview.
- [ ] Alt text changed in the sheet is the `alt` on the page in Preview.
- [ ] 4.5's Done when.
- [ ] A photo too small for the gallery is refused on its tile with the reason, and the others picked with it are added.
- [ ] A gallery at its guide's count opens Add photos on the count, with no picker.
- [ ] With two people signed in, the second sees who is making edits and can't change anything until the first publishes or discards.
- [ ] A photo Quick Edit adds shows in the tab without a reload of the portal.
- [ ] `npm run build`, `lint`, and `test` pass, with the builder's tests.

After it:

- [ ] A site with image places and no gallery shows the tab. A hero replaced from the tab is the hero in Preview, and nothing offers to remove it.
- [ ] A HEIC photo dropped on the page from a computer is added like any other.

## 6. Decisions

### Michael (2026-12-22)

- **Built for the platform, not for one client.** Three sites want a gallery now.
- **It ships by 2026-12-28.**
- **The tab is for images**, and the open matter was how the images built into a site sit beside the ones in a gallery. Section 1 is the answer proposed (item 1 below).
- **The model writes alt text**, through the Claude API Quick Edit uses.
- **Sites whose content has a gallery get the tab at the release.**
- **As little friction as possible, with options and more control for an owner who wants them.** The crop tool from the Editor comes to the tab, with preset shapes.
- **One gallery a site, for now**, with more than one next (section 9).
- **A tab's id is not worth tripping over.** A welcome video is named by it, and a real feature matters more than a video: if the tab is ever renamed, the id follows and a site's video for it is recorded again.
- **Keeping a photo's original past its publish is on the backlog** (ROADMAP E50), so a crop can be widened again.
- **A gallery is defined in the content layer** (the Nextcloud page "Invisible CMS") and in the book a site is built from (4.8).

### Michael (2026-12-23)

- **The count sits in the Add photos modal, not beside the gallery's name.** Context goes as close as possible to the decision it is for.
- **Every photo passes the photo tool on its way in.** Adding, it is what Add does, with Next until the last photo and Done on it, and the modal is never seen between photos or at the end (4.3). For Replace it opens once the photo is up (4.4).
- **The photo tool's shapes are icons that show each one's proportions,** not words (4.5).

### Michael's to make

None of these holds up job 1.

1. **One tab, called Images, holding both kinds** as section 1 has it, with the gallery built first. The other choice is a Gallery tab that never lists a page's pictures, leaving those to the canvas.
2. **New photos go to the front.** A gallery is kept fresh by what was added last. An owner who wants another order drags.
3. **The presets** are Original, Square, 4:3, 3:4, and 16:9, offered only where the site's gallery takes any shape (4.5).

### Agent calls inside scope

- **No new write in the tool layer for the list.** `saveDraft` already takes add, remove, and move by address, with every guard.
- **No contract release.** `gallery`, the image places, and the guide's `shapes` are in 0.9.0, and 0.10.0 on `dev` changes none of them.
- **Adjust works from the photo as it is**, staged or published, by one function. Keeping the original would let a crop be widened, and stays where the ROADMAP has it.
- **A failed alt text call fails that photo's add.** The alternative is alt text nobody wrote.
- **Control lives in the sheet.** The grid carries the photos, Add photos, and the drag, and nothing else.

## 7. Risks that are real

- **A phone's photos.** The picker leaves HEIC out so that an iPhone hands over a JPEG, and that has never been checked on a real iPhone (ROADMAP E50). A gallery is filled from a camera roll, so it is checked on job 2's first day. If the phone hands over HEIC, 4.7 moves ahead of the release.
- **A site that crops its own tiles and declares no shape.** The tool would offer presets, and the site's CSS would crop the result again. Each site with a gallery gets its `shapes` line, or is confirmed to show photos at their own proportions, before the release reaches it (section 8).
- **Five days.** Three sessions and a release with the builder in it, across a holiday. Section 3 says what gives first.

## 8. What a site needs

The checks 4.8 puts in the Site Build Checklist. A new site is built to them, and each site that already has a gallery is checked against them before the release reaches it.

- Every showing of the gallery renders from `gallery.json`, in list order, with each photo's `alt`. A page that shows a few renders the first few.
- Each photo's `<img>` is marked with the site's `field()`, on contract 0.8.0 or later, so the canvas replaces and adjusts it. A site not yet marked still gets the tab, which reads only the content.
- **The gallery either shows each photo at its own proportions, or its guide declares the one shape its tiles have** (`shapes`, `gallery/*/src`), measured from the site's CSS.
- The layout holds at any count up to the guide's: checked rendered at the count, at one, and at an odd number, at 360 and 1440 px, with tall, wide, and square photos together where the gallery takes any.
- With no photos, the gallery's section and anything that links to it are not rendered.
- The template resizes the file it is given, as for any image an owner can swap.
- The guide's `counts` has a line for `gallery`. Its prose no longer says gallery photos are Canopy's, where it did.
- The photos it ships with are at least 1200 px on the long edge.

## 9. Next

What this epic leaves room for, in the order it is expected. Each is a brief here and an epic of its own when it is built.

1. **Several galleries on a site.** A site has named galleries (by project, by property, by service, by year), each a list like today's, and the owner adds one, names it, and removes it. A contract release: the shape of a set, its name, and where a template shows it, designed against the first site that renders more than one. In the tab each gallery is the grid built here under its own name. Content with one gallery validates unchanged.
2. **A list's own photos.** An entry of another collection (a service, a team member's work, later a listing or an event) carries photos of its own, the same kind of list, edited with the same grid from that collection's tab.
3. **Captions**, where a site's template renders one: a contract release, and a field in the sheet.
4. **The original kept past a publish** (ROADMAP E50), so Adjust opens on the whole photo and a crop can be widened.
5. **Adding to a gallery from the canvas**, where the owner sees it: Epic 56's `list()` on the gallery's container and its action layer.
6. **A photo framed round its subject when it is added** (Epic 64, 5.2), so a tile with a declared shape rarely needs Adjust.
7. **Instagram as a source** (ROADMAP E50), after E36.

## 10. Docs this makes stale

Each lands with the change that causes it, never in a later pass.

- `docs/canopy-sites/ROADMAP.md`: E50's items on a tab for images, a place with no image yet, and HEIC; a brief for several galleries (section 9, item 1); "Not scheduled"'s line on tabs after Gallery.
- `docs/canopy-sites/PRD.md`: the Out of scope row and the screens table's Tool tabs row; D41's last lines; D54, which names the tab Gallery and has it pull from Instagram first.
- `docs/epics/README.md`: this epic's line. `docs/epics/epic-56-services.md`: its 4.2 adds the first content check to `sitesTabsFor`, which this epic does first. `docs/epics/epic-64-photo-tool.md`: the tool's presets, and Adjust on a published photo.
- `.claude/rules/quick-edit.md` (Photos) and `.claude/rules/site-tools.md`: the tab as a third surface, the route that shows a photo, the builder's endpoint, the upload limit, HEIC.
- `content/docs/photos.md` and the new help page.
- Nextcloud: "Invisible CMS (LLM-Native Content Layer)", "Site Build Checklist", and the Sites Onboarding Runbook's section 2, step 4 (4.8).
- `CHANGELOG.md` and the release checklist's item 6 (the editor demo).

## 11. Completion report

## 12. Progress log

- 2026-12-22: Drafted as a Gallery tab. Checked in the code on `dev` that day: the contract's `gallery` and its cap of 60; `photoPath` puts a new entry's file beside the collection's others; `saveDraft` takes add, remove, and move by address but skips `placeUploads` for an upload inside an added entry; the builder serves built files and has no route for a file in the repo; `SITES_TABS` holds four tabs and `sitesTabsFor` checks only Forms; no portal page lists a site's images. `PhotoTool` takes one shape and the Editor offers it only for a photo just picked.
- 2026-12-22 (later): Michael's review (section 6). Redrafted as the Images tab: a page's pictures beside the gallery (4.6), Adjust with presets (4.5), new photos at the front, photos dropped on a desktop, the upload limit raised, HEIC moved in (4.7), and one gallery a site named as a decision.
- 2026-12-22 (later): Michael set the release at 2026-12-28, took one gallery a site for now with several next, and said a tab's id is not worth tripping over. Section 9 added.
- 2026-12-22 (later): Michael asked that a gallery be defined in the content layer and in the site build book. 4.8 added, and section 8 made its checklist.
- 2026-12-22 (later): Michael: the Invisible CMS is how a site's code is marked up to work with the platform. 4.8 rewritten as a gallery's four-part definition, with the mark on each photo part of it.
- 2026-12-22 (later): Checked again against `dev` at `dabaab5`, which had gained the Forms in Sites work and contract 0.10.0: the nav's four tabs, `sitesTabsFor`, `saveDraft`'s upload check, and the builder's routes are as the first entry found them.
- 2026-12-22 (later): 4.1 and 4.2 built, read only. What the code settled: the builder's endpoint takes the branch as `?branch=`, since it keeps no record of a site's branch that every site has. The address of a photo names the site and its commit (`photoSrc`), because a browser keeps a photo by its address and an operator acts as sites that share a path. The route has no whole photo yet: nothing asks for one until the sheet (4.4). The nav learns of a gallery from each read of the site and keeps the answer in memory (`accountHasGallery`), so a slow builder holds no page up for more than three seconds. Who has the site is said above the photos, not over them as on the canvas, since a long gallery would put it off the screen. Tiles are square. From `md` to `lg` the nav shows labels without icons: with five tabs and a draft, the bar ran past a tablet's edge.
- 2026-12-22 (job 2): 4.3 and 4.4 built. What the code settled: the builder did not take a photo the draft added and then removed or replaced (it refuses a file the content doesn't name), so `draftMedia` now sends only what the draft ends with. One save takes 60 ops, a full gallery. Alt text is asked for at about ten words, since asked for 125 characters the model ran over, and an account gets 240 an hour (`ALT_TEXTS_PER_HOUR`). A photo already in the gallery is refused on its tile. The sheet shows a copy of up to 1600 px, and its Done saves the alt text while closing it drops the change. A finger drags a tile after resting on it, or at once from its handle. Checked in headless Chromium and WebKit; a real iPhone and a real Android phone are still to do.
- 2026-12-22 (job 3): 4.5 built. What the code settled: a published photo's cut is made straight from its file, and the whole photo isn't staged beside it (`cropPublished`), since nothing opens it again. A site may hold 120 photos waiting, up from 60: a full gallery added and framed in one draft is 120. The photo route says the size the site keeps a photo at, because the tool's copy is smaller and its zoom stops by the real size. A preset that would leave less than the gallery's floor is off for that photo. Done with nothing changed saves nothing. The low resolution question is asked after a cut only when the photo was above that size before it. A tap that answered that question on a phone closed the photo's sheet too, since job 2; the question now renders inside the sheet. A real publish, to a local bare copy of the demo's repo, put a cut and a replaced photo in the repo and took the two they replaced out.
- 2026-12-22 (later): the help page for 4.3 to 4.5, `content/docs/images.md`, with the lines it changes in `photos.md`, `sites-index.md`, and `editing-together.md`. 4.6 and 4.7 change it again: a page's pictures in the tab, and HEIC in the photo kinds `photos.md` lists.
- 2026-12-23: Michael saw the tab. The count beside the gallery's name moved into a modal behind Add photos, and choosing photos moved there with it (4.3). How photos are saved is unchanged. Later that day: the tool's shapes as icons beside the photo, and the photo tool as a step of Add, each photo picked in turn. The sheet got a Cancel beside Done and shows the whole photo.
