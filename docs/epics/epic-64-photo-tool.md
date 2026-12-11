# Epic 64: The photo tool

**Status:** Draft (2026-12-11). Michael asked for it to be built now. Nothing is built. Section 6 has two decisions that are his, and job 3 waits on the first.
**Phase:** 9, The suite (`docs/canopy-sites/ROADMAP.md`, E64)
**Predecessor:** E50's media pipeline (built 2026-12-11): photo uploads in Quick Edit and on the Editor's canvas, and contract 0.8.0's images on a page
**Successor:** the original of a cropped image kept past its publish (ROADMAP E50, after the MVP)

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/quick-edit.md` (Photos), `.claude/rules/site-tools.md`, `.claude/rules/ui.md`, `docs/canopy-sites/PRD.md` (D33, D41, D50), and `docs/epics/epic-33-visual-editor.md` (the canvas and its bridge).

---

## 1. Goal

An owner replaces a photo and it sits wrong in its spot: a head cut off at the top, a group photo showing the wrong third. They fix it themselves, in a few seconds, on a phone.

Three jobs, in build order:

1. **A sensible start.** A new headshot keeps the top of the photo, so most photos need no adjusting at all.
2. **The tool.** The owner moves and zooms the photo inside a frame the shape of its spot on the page, and can turn it a quarter turn. One tool, opened from the Editor's image panel and from Quick Edit.
3. **Quick Edit.** A plain instruction that names its result ("rotate it clockwise", "keep the space above her head") is done by the model. Anything judged by eye ("it's a little tilted") gets a card that opens the tool.

## 2. What Michael decided (2026-12-11)

- The idea is simple editing of a photo inside a fixed container, as a profile picture is set. A reference screenshot of another product's photo editor showed that idea only: its layout (a side panel, tabs, flip buttons, filters) is not ours. Design for our owners, their task, and the space we have.
- A phone is where most owners use Quick Edit, and Quick Edit on a phone is in the MVP (ROADMAP, The MVP). The tool is designed and checked at a phone's width first, with touch, then widened for a desktop.
- Quick Edit takes simple instructions about cropping and turning, and offers the tool for what words don't settle.
- Keeping the original of a published photo is after the MVP. Until then a published photo can be cropped tighter or turned, never widened: the owner picks the file again to start over.
- An owner must not be able to make their site ugly by themselves (his words, on heroes). The tool has no way to leave a gap in the frame or to zoom a photo until it is blurry.

## 3. The tool

What the owner sees, phone first:

- The photo fills the screen (a full-screen sheet on a phone, a dialog over the canvas on a desktop). A frame in the shape of the photo's spot sits over it; the photo outside the frame is dimmed.
- The photo is the main control: drag to move, pinch or scroll to zoom.
- Under it, in thumb reach: a quarter-turn button, one zoom slider (also the keyboard's way to zoom), Cancel, Done. Nothing else. Tap targets are 44 px on a phone.
- No crop step unless the owner asks for one. A picked photo goes in with job 1's default; the tool opens from "Adjust" in the Editor's image panel, or from Quick Edit's card.

What it can't do:

- The photo always covers the frame. A drag stops at the photo's edge, and a quarter turn re-fits it.
- Zoom stops where the result would fall under the spot's floor in `SLOTS` (`src/lib/site-media/preflight.ts`).
- No free rotation, flip, filters, or adjustments. Straightening a slight tilt is left out of the first version: say so in the completion report if owners ask for it.

## 4. How a crop is stored

The crop is baked into the file. The site gets a photo that already fits its spot, so no site template and no content field changes.

- A picked photo is already uploaded and staged before the owner sees it (`uploadPhoto`, `POST /site-photos`, `stagePhoto` in `src/lib/site-tools/media.ts`). The tool sends numbers, never pixels: the part of the staged photo to keep (as fractions of its width and height) and the quarter turns.
- The server cuts a new staged photo from the staged one with `sharp` and the change names the new one as `"upload:<id>"`, like any other photo. It is a write: `requireEdit`, a rate limit, a database test for each guard (`.claude/rules/site-tools.md`).
- The size check (`sizeVerdict`) runs on the cropped result, so the low-resolution question still works.
- Until its change is published the staged original is still in `site_media`, so the tool reopens on the whole photo. After publish only the cropped file exists (section 2).
- Quick Edit's instructions use the same server function: "keep the top" and "a quarter turn clockwise" become the same numbers the tool would send.

## 5. The jobs

Build one job, then stop for Michael's check on `http://sites.localhost:3006` before the next. Propose each job's screen in a few lines with one picture before building it.

### 5.1 A sensible start

A site's CSS crops a photo that doesn't match its spot, from the center unless the template says otherwise. For a headshot, the template keeps the top (`object-position` toward the top). This is per site, in its template, and a line in the Nextcloud "Site Build Checklist" under "Images the owner can swap". Client 3's template crops a replaced photo from its center (its `focusStyle`); the other sites are unchecked.

### 5.2 The tool, from the Editor

- The tool as section 3 has it, as one component under `src/components/sites/`, used by both surfaces.
- The Editor's image panel (`FieldPanel` in `src/app/(admin)/(sites)/editor/canvas-editor.tsx`, mode `image`) offers Adjust once a photo is picked, and the canvas shows the result in place (the bridge's `image` message) as it shows a picked photo today.
- The frame's shape: section 6, decision 1. On the canvas the bridge can report it, since it already reports the field's rectangle.
- Done when: an owner picks a tall photo for a wide spot and a round one, adjusts each, and the preview and the published page show what the frame showed. Checked in headless Chromium and WebKit at 390 px and on a desktop, then on a real iPhone and a real Android phone (pinch and drag can't be judged headless).

### 5.3 Quick Edit

- `propose_change` (or a tool beside it in `src/lib/quick-edit/index.ts`) takes a framing for a photo it places: which part to keep (top, middle, bottom, left, right), tighter or wider, and quarter turns. The model picks from those; it never writes numbers. It sees a 1024 px copy of the photo, so it can also notice a head near the top edge.
- A new tool offers the photo tool, drawn as a card with one button in the chat, as `HelpRequestCard` is drawn in `quick-edit-workspace.tsx`. The runbook (`BASE_RUNBOOK`) says when: an instruction that names its result is done; one judged by eye, or one the model is unsure of, gets the card.
- Today the model answers a cropping request by drafting a request to Michael, because a site's guide says how a photo is cropped is Canopy's (Client 3's does, 2026-12-11). Each site's guide changes that sentence when its spots have shapes.
- Done when: the Quick Edit Eval Runbook (Nextcloud) has cases for a quarter turn, "keep the top", a tilt (the card), and a request the model should still send to Michael, and they pass on dev; and the whole flow is done once on a real phone.

### 5.4 Docs

`content/docs/photos.md` (the in-app help), `.claude/rules/quick-edit.md` (Photos), `.claude/rules/site-tools.md`, the ROADMAP's E50 and E64 entries, and the editor demo on canopyds.com (`.claude/rules/canopyds-demo.md`), since owners see this.

## 6. Decisions that are Michael's

1. **Where a spot's shape comes from.** On the canvas it can be measured. Quick Edit has no page to measure. Recommended: the site guide's front matter declares it by address pattern beside `limits` (`packages/site-contract/src/guide.ts`), for example a headshot as `1:1` and round, a page's main photo as `21:8`; the canvas uses the declared shape and measures only where none is declared; Quick Edit offers framing and the tool only for a spot with a declared shape. That is a contract release and a line for each site's guide. The other way is measuring a hidden copy of the page from Quick Edit, which needs to know which page shows the field.
2. **Whether this is in the MVP.** Michael asked for it now; the ROADMAP's MVP list doesn't carry it.

## 7. Not here

| Not here | Where |
|---|---|
| Keeping the original past a publish | ROADMAP E50, after the MVP |
| HEIC, a tab for images, a request card that carries a photo | ROADMAP E50 |
| Quick Edit's tap targets and the rest of its phone check | ROADMAP, The MVP |
| Adding a photo where a page has none, or taking one away | Canopy's (PRD D50) |
| Straightening, flip, filters | Left out on purpose (section 3) |

## 8. Known facts that save time

- Quick Edit's model is `QUICK_EDIT_MODEL` (`src/lib/quick-edit/index.ts`). Sorting an instruction into a few named choices is well within it.
- The preflight already applies a phone photo's EXIF orientation, so a sideways photo is rarer than it sounds.
- The Editor's canvas has no test harness. A fix there in December 2026 was checked with a headless browser script; a stale save turned up only when keystrokes and a commit arrived together, so drive the tool at machine speed as well as by hand.
- A production build while `:3006` is in use needs its own container: the command is in `.claude/rules/docker.md` (The dev stack).
