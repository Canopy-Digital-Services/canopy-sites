# Epic 67: Lists on the canvas

**Status:** In progress (2026-12-25). 4.1 to 4.4 are built. 4.5's sites wait for production's portal to run contract 0.11.0.
**Phase:** 9, The suite (`docs/canopy-sites/ROADMAP.md`, E67)
**Predecessor:** PR #89, "add and remove a line on a list" (open as of 2026-12-25), a first version for lists whose items are one line of text, which 4.3 and 4.4 replace; the Images tab (E50), whose branch lets a save place a photo inside a new entry
**Successor:** E56 (Services), which keeps its tab, its service form, and featured services

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `docs/canopy-sites/PRD.md` (D35, D36, D40, D50, D71), `.claude/rules/site-tools.md`, `.claude/rules/ui.md`, and `packages/site-contract/README.md`. In `apps/portal`: `src/lib/canvas-bridge.ts`, `src/app/(admin)/(sites)/editor/canvas-editor.tsx`, `src/lib/site-tools/index.ts` (`check`, `guideIssues`, `saveDraft`).

---

## 1. Goal

An owner adds, removes, and moves the items of a list where they see it: cards, team, FAQs, reviews, plain bullets. Canopy sets the fewest and the most each list can hold as it builds the site, and the canvas and Quick Edit keep to the same numbers.

## 2. Scope

### In

- **The minimum (4.1)** and **the list mark (4.2)**: the contract and the tool layer
- **The controls on the canvas (4.3)** and **the empty item + drops in (4.4)**
- **The sites and docs (4.5)**

### Out

| Not here | Why / where |
|---|---|
| A tab for lists | Not planned (Michael, 2026-12-23) |
| Dragging to reorder | Arrows instead (section 6). Later, if owners with long lists ask |
| The gallery | The Images tab adds, removes, and reorders photos (E50) |
| Choosing featured services | E56 |
| Paragraphs, and other lists of plain values | Their entries have no ids, so nothing to add or move by address |

## 3. Order

4.1 and 4.2 first: nothing on a site or a screen changes until a guide gives a minimum or a template carries the mark. Then 4.3 and 4.4 together, after E50, then 4.5 site by site, the demo first.

## 4. Requirements

### 4.1 The minimum

- A count in the site guide takes the fewest and the most: `team: 2-6`. One number stays the most, with no fewest. `parseSiteGuide` returns the fewest as `minimums`, beside `counts`, whose shape does not change.
- `minimumIssues` refuses an edit that makes a list shorter than its minimum, including one that takes the whole list away. A list already short never refuses an edit elsewhere, or one that adds to it.
- It runs in the tool layer's `check`, so every source meets it. Quick Edit is refused with the number and tells the owner; it needs no instruction of its own.

### 4.2 The list mark

- `list(address)` in the contract gives the attribute (`data-canopy-list`) a template puts on the element holding the items, beside `field()`.
- Only on an element that shows the whole list. One that shows the first few stays unmarked: an item added at the end wouldn't appear there.

### 4.3 The controls

- They show when the owner points at an item of a marked list, or taps it on a phone. A click on the words still edits them in place.
- **−** at the item's corner asks first ("Remove Wheel truing?"), then removes it from the draft.
- **Arrows** beside it move the item one place a tap: left and right in a row, up and down in a stack. The item moves on the page at once.
- **+** after the last item.
- A control that can't do anything isn't shown: + at the most, − at the fewest, the first item's way back and the last one's way on.
- A list that is fixed or locked gets no controls.
- A list keeps one item whatever its guide says, since a new one is a copy of one that is there. The canvas can't fill a list that is empty; Quick Edit can.

### 4.4 The empty item

- **+** puts a blank copy of an item at the end of the list, with the caret in its first field. Faint prompts name each field by its label. The bridge draws them; they are never content.
- Left empty, it removes itself when the owner clicks away or presses Escape, and nothing is saved. Enter and **Next** go on to its next field, and **Done** saves it.
- With text in it, clicking away saves it. When a field every other item has is still blank, the item stays open and says the field can't be empty.
- A photo field shows an empty frame that opens the photo picker.
- What is Canopy's in an item (a button, an eyebrow) is left out of the copy, since an owner's new item can't have one (PRD D50).
- A list whose entries hold a kind with no input on the canvas (a class's sessions) opens Quick Edit from + instead, as such a field does today.

### 4.5 The sites and docs

- Each site: contract 0.11.0, `list()` on its lists, a count with a minimum for each, checked rendered at the fewest and the most, at 360 and 1440 px. A list that hides its section when empty has a minimum of 1.
- A guide takes a `2-6` count only once production's portal runs 0.11.0: an older one can't read the guide and drops every rule in it.
- A list whose cards need a button is fixed.
- Section 10.

## 5. Acceptance

- [ ] A removal below the minimum is refused on the canvas and in Quick Edit, with the number
- [ ] + then a click away leaves no draft; + then text saves one item, which shows after the build
- [ ] A half-filled item stays open and says why
- [ ] An item moved with the arrows shows in its new place at once and in Preview
- [ ] At each limit the button is gone
- [ ] A fixed list and an unmarked one show no controls
- [ ] All of it on a real phone
- [ ] `npm run build`, `lint`, and `test` pass; each new guard's test fails with the guard removed

## 6. Decisions

### Michael (2026-12-23)

- A list lives in the visual editor with no tab. Quick Edit adds and removes too, and Canopy sets the minimum and maximum.
- + drops in a sample with focus, which removes itself if left empty, over a panel to fill in first.
- Arrows to reorder, over dragging.

### Agent calls inside scope

- **The minimum is its own map**, so nothing that reads `counts` changes.
- **Plain bullets are cards with only a title.** No new content type.
- **Removing asks first**, as the Images tab does.
- **A control that can't act is hidden, not dimmed**, following what Michael asked for on the Images tab (2026-12-25).

## 7. Open

1. PR #89 is replaced by 4.3 and 4.4, which cover its lists once a site marks them. Recommended: close it.

## 8. Completion report

## 9. Progress log

- 2026-12-24: Drafted from the design Michael reviewed on 2026-12-23. Built 4.1 and 4.2 (contract 0.11.0, not released). PR #89 was found open the same day, after the design.
- 2026-12-24: The Nextcloud pages gained the rule that anything repeating is a list, decided as the site is built. The site kit's brief (E41) gained a check for one left undecided.

- 2026-12-25: Built 4.3 and 4.4 after E50 reached `dev`. Checked in Chromium at a desktop and a phone size on a made-up site: move, remove, add, an empty item, a half-filled one, one with a photo, and both limits. Not checked on a real phone.

## 10. Docs this makes stale

Each lands with the change that causes it.

- **This repo**: done 2026-12-25. `docs/UX_PATTERNS.md` section 6, `.claude/rules/ui.md` (rule 2), the in-app help, and E56's 4.5.
- **Nextcloud (Canopy Sites collective)**: done 2026-12-24. Invisible CMS, the Site Build Checklist, and the Sites Onboarding Runbook each say how a site decides about, marks, and counts a list, and that the mark and the minimum wait for production to run 0.11.0. Each is reworded when it does, and Invisible CMS again when 4.3 ships.
