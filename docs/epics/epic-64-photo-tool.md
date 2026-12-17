# Epic 64: The photo tool

**Status:** Draft (2026-12-11). In the MVP, by Michael's decision that day. Nothing is built.
**Phase:** 9, The suite (`docs/canopy-sites/ROADMAP.md`, E64)
**Predecessor:** E50's media pipeline (built 2026-12-11): photo uploads in Quick Edit and on the Editor's canvas, and contract 0.8.0's images on a page
**Successor:** the original of a cropped image kept past its publish (ROADMAP E50, after the MVP)

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/quick-edit.md` (Photos), `.claude/rules/site-tools.md`, `.claude/rules/ui.md`, `docs/canopy-sites/PRD.md` (D33, D41, D50), and `docs/epics/epic-33-visual-editor.md` (the canvas and its bridge).

---

## 1. Goal

An owner replaces a photo and it sits wrong in its spot: a head cut off at the top, a group photo showing the wrong third. They fix it themselves, in a few seconds, on a phone.

Three jobs, in build order:

1. **A best-effort start.** When a photo is placed, a small model looks at it and says where its subject is, and the photo is framed round that. Most photos then need no adjusting at all.
2. **The tool.** The owner moves and zooms the photo inside a frame the shape of its spot on the page, and can turn it a quarter turn. One tool, opened from the Editor's image panel and from Quick Edit. Built first, since job 1 stands on its server half.
3. **Quick Edit.** A plain instruction that names its result ("rotate it clockwise", "keep the space above her head") is done by the model. Anything judged by eye ("it's a little tilted") gets a card that opens the tool.

## 2. What Michael decided (2026-12-11)

- The idea is simple editing of a photo inside a fixed container, as a profile picture is set. A reference screenshot of another product's photo editor showed that idea only: its layout (a side panel, tabs, flip buttons, filters) is not ours. Design for our owners, their task, and the space we have.
- A phone is where most owners use Quick Edit, and Quick Edit on a phone is in the MVP (ROADMAP, The MVP). The tool is designed and checked at a phone's width first, with touch, then widened for a desktop.
- Quick Edit takes simple instructions about cropping and turning, and offers the tool for what words don't settle.
- The tool is in the MVP.
- The start is a best-effort automatic framing by a small model through the API, not a fixed rule. A rule such as "a headshot keeps the top" is too broad and would confuse owners when it guesses wrong, and hard-coded rules have consequences nobody intended.
- A spot's shape is declared by the site, in its guide, as part of the Invisible CMS: what a page's elements are is defined with the site, starting from the page (PRD D48 and section 4.4; the Nextcloud page "Invisible CMS", which gets the rule for shapes when this ships). Open with him: what a spot that has one shape on a desktop and another on a phone declares (section 6).
- Quick Edit runs on the least costly model that passes its eval. Its default has been `claude-opus-5-5` since it was first built, which is too much for the job (section 6).
- Keeping the original of a published photo is after the MVP. Until then a published photo can be cropped tighter or turned, never widened: the owner picks the file again to start over.
- An owner must not be able to make their site ugly by themselves (his words, on heroes). The tool has no way to leave a gap in the frame or to zoom a photo until it is blurry.

## 3. The tool

What the owner sees, phone first:

- The photo fills the screen (a full-screen sheet on a phone, a dialog over the canvas on a desktop). A frame in the shape of the photo's spot sits over it; the photo outside the frame is dimmed.
- The photo is the main control: drag to move, pinch or scroll to zoom.
- Under it, in thumb reach: a quarter-turn button, one zoom slider (also the keyboard's way to zoom), Cancel, Done. Nothing else. Tap targets are 44 px on a phone.
- No crop step unless the owner asks for one. A picked photo goes in with job 1's framing; the tool opens from "Adjust" in the Editor's image panel, or from Quick Edit's card.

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

### 5.1 The tool, from the Editor

- The tool as section 3 has it, as one component under `src/components/sites/`, used by both surfaces.
- The Editor's image panel (`FieldPanel` in `src/app/(admin)/(sites)/editor/canvas-editor.tsx`, mode `image`) offers Adjust once a photo is picked, and the canvas shows the result in place (the bridge's `image` message) as it shows a picked photo today.
- The frame's shape is the one the site's guide declares for the field's address: a new map in the guide's front matter beside `limits` (`packages/site-contract/src/guide.ts`), by address pattern, holding the proportions and whether the spot is round. That is a contract release, a line for each site's guide, and a line in the Nextcloud "Site Build Checklist". A spot with no declared shape gets no Adjust and no automatic framing: the site's CSS crops it, as today.
- Done when: an owner picks a tall photo for a wide spot and a round one, adjusts each, and the preview and the published page show what the frame showed. Checked in headless Chromium and WebKit at 390 px and on a desktop, then on a real iPhone and a real Android phone (pinch and drag can't be judged headless).

### 5.2 A best-effort start

- When a photo is placed in a spot with a declared shape, one call to a small model (`claude-haiku-5-5` unless the eval says otherwise) with the 1024 px copy (`modelView`) asks one thing: the box round the photo's subject. Code, not the model, fits the spot's shape round that box, using the same server function as the tool. The model returns a box and nothing else; no rule about faces, tops, or kinds of photo is written into code or the prompt.
- Best effort: if the call fails, is slow, or returns nothing usable, the photo is framed from its center and nothing is said. The owner's own framing in the tool always wins and is never redone.
- In Quick Edit the model already sees the photo, so it gives the box with the change it proposes and no second call is made. On the canvas it is one call per picked photo, behind the same rate limit as the upload.
- Done when: a set of real photos (a head near the top edge, a subject off to one side, a group, a photo with no clear subject) is framed acceptably in a square, a round, and a wide spot, the cost of a call is recorded with Quick Edit's, and a failed call leaves a centered photo.

### 5.3 Quick Edit

- Quick Edit offers framing and the tool only for a spot with a declared shape.
- `propose_change` (or a tool beside it in `src/lib/quick-edit/index.ts`) takes a framing for a photo it places: which part to keep (top, middle, bottom, left, right), tighter or wider, and quarter turns. The model picks from those; it never writes numbers. It sees a 1024 px copy of the photo, so it can also notice a head near the top edge.
- A new tool offers the photo tool, drawn as a card with one button in the chat, as `HelpRequestCard` is drawn in `quick-edit-workspace.tsx`. The runbook (`BASE_RUNBOOK`) says when: an instruction that names its result is done; one judged by eye, or one the model is unsure of, gets the card.
- Today the model answers a cropping request by drafting a request to Michael, because a site's guide says how a photo is cropped is Canopy's (Client 3's does, 2026-12-11). Each site's guide changes that sentence when it declares its shapes.
- Done when: the Quick Edit Eval Runbook (Nextcloud) has cases for a quarter turn, "keep the top", a tilt (the card), and a request the model should still send to Michael, and they pass on dev; and the whole flow is done once on a real phone.

### 5.4 Docs

`content/docs/photos.md` (the in-app help), `.claude/rules/quick-edit.md` (Photos), `.claude/rules/site-tools.md`, the ROADMAP's E50 and E64 entries, and the editor demo on canopyds.com (`.claude/rules/canopyds-demo.md`), since owners see this.

## 6. Decisions that are Michael's

1. **A spot with two shapes.** A design can give a spot one shape on a desktop and another on a phone. On Client 3's site one kind of spot in five does (the photo under a page's heading is 21:8 on a desktop and 3:2 on a phone; headshots, section photos, and cards keep one shape), and the other sites are unchecked. Recommended: a spot the owner can swap keeps one shape on every screen where the design allows, as a build rule; where it can't, the guide declares both, the photo is cut to the wider one, and the tool draws the part a phone shows as a second outline inside the frame, which the automatic framing keeps the subject inside.
2. **Quick Edit's model.** `QUICK_EDIT_MODEL` is an environment variable, so changing it is a setting on each app and no code. Recommended: run the Quick Edit Eval Runbook (Nextcloud) on dev with `claude-haiku-5-5`, and with `claude-sonnet-5-5` only for the cases Haiku fails; then change the default in code and `.claude/rules/env.md` to what passed. By the cost table in `src/lib/quick-edit/index.ts`, Haiku's input and output cost a fortieth of Opus's and Sonnet's cost half.

## 7. Not here

| Not here | Where |
|---|---|
| A fixed rule for where a kind of photo is cropped (a headshot keeps the top) | Refused (section 2): the automatic framing looks at the photo |
| Keeping the original past a publish | ROADMAP E50, after the MVP |
| HEIC, a tab for images, a request card that carries a photo | ROADMAP E50 |
| Quick Edit's tap targets and the rest of its phone check | ROADMAP, The MVP |
| Adding a photo where a page has none, or taking one away | Canopy's (PRD D50) |
| Straightening, flip, filters | Left out on purpose (section 3) |

## 8. Known facts that save time

- Sorting an instruction into a few named choices, and boxing a photo's subject, are small jobs for a model: check them on the least costly one first (section 6).
- The preflight already applies a phone photo's EXIF orientation, so a sideways photo is rarer than it sounds.
- The Editor's canvas has no test harness. A fix there in December 2026 was checked with a headless browser script; a stale save turned up only when keystrokes and a commit arrived together, so drive the tool at machine speed as well as by hand.
- A production build while `:3006` is in use needs its own container: the command is in `.claude/rules/docker.md` (The dev stack).
