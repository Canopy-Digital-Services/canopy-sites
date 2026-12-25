---
paths:
  - "apps/portal/src/lib/quick-edit/**"
  - "apps/portal/src/lib/site-tools/**"
  - "packages/site-contract/src/**"
---

# Quick Edit Guidance

Where a rule for Quick Edit (and later MCP clients) belongs, the rules for photos, and the warnings planned and not built yet. The wording the model runs on is `BASE_RUNBOOK` in `apps/portal/src/lib/quick-edit/runbook.ts`; change it there, then run the Quick Edit Eval Runbook (Nextcloud, Canopy Sites). A field's description, label, and kind are its `.meta()` in `packages/site-contract/src/schemas.ts`. The site guide's front matter syntax is in `packages/site-contract/README.md`; what every guide must cover is the Site Build Checklist (Nextcloud).

## Where a rule lives

Pick the first home that can carry it:

1. **Code.** Anything deterministic: validation, formats, image preflight, locks, publish gating. The model sees the result, never the rule. A site's limits and display formats are code too, with their values in its guide's front matter (PRD D40).
2. **Contract field metadata** (PRD D36): what a field means, what it's called, and what it holds. It reaches every client through the JSON Schema and gives the canvas its labels, and it versions with the contract.
3. **Tool descriptions and tool results.** Every MCP client shows these to its model, so a rule here works for a client's own assistant too. A result says what to tell the owner and what to do next; a warning is data (the field's address and a message), so the canvas shows it as well.
4. **Core guidance** (`BASE_RUNBOOK`): judgment calls. A client may drop server instructions, so nothing a guardrail depends on lives only here.
5. **Quick Edit persona**: the "Replying to the owner" part of `BASE_RUNBOOK`. Portal chat only.
6. **Site guide** (`SITE_GUIDE.md` in the site's repo, PRD D31): what is true of one business. Canopy writes it; the model reads it from the published commit. A client's own assistant can read it, so it holds nothing the client shouldn't see.

Across all six: **content only** (PRD D29). No rule lets an edit reach design, layout, or components. The canvas's own editors run on homes 1 and 2, and every source writes the same draft through the same tool layer (PRD D38), so a rule in code holds everywhere.

Canopy's own copy mechanics (no em dashes, sentence case) are not checks: they govern copy Canopy writes, and owner text is verbatim (PRD D32).

## Photos

An owner attaches a photo in Quick Edit, replaces an image on the Editor's canvas, or adds photos to the site's gallery in the Images tab (PRD D41; what is left is ROADMAP E50). The preflight is `src/lib/site-media/preflight.ts`, and the only code that touches the staged photos is `src/lib/site-tools/media.ts`.

- Accepted: JPEG, PNG, WebP, AVIF, up to 25 MB. Refused with a reason: HEIC (the image's `sharp` can't read it; the file picker's `accept` leaves it out so a phone hands over a JPEG), GIF, SVG, PDF, anything that won't decode.
- Every upload: EXIF orientation applied, then EXIF stripped (phone photos carry GPS); long edge at most 2400 px; re-encoded to 1 MB or less, JPEG, or WebP when the image has transparency. The repo keeps that one master, and the site's template makes the sizes it serves.
- A photo is staged in `site_media` when it is uploaded and named in a change as `"upload:<id>"`, the value of a photo field. `placeUploads` turns that into the file's path under `src/assets`, in the folder of the photo it replaces, with the start of its hash in the name, so a path never changes what it shows. The model never writes a path. The builder is sent the bytes with the preview and puts the file in the commit at publish, where it also removes a photo the content no longer names.
- Size per slot, on the long edge (`SLOTS` in the preflight): refused under the floor, used under the recommended size only if the owner says so. Headshot 400 px; the image at the top of a page (`pages/*/hero/image`) 1200 / 1800 px; gallery photo, and any other photo field, 800 / 1200 px. A new kind of photo field gets its line there.
- The low-resolution question is `LOW_RESOLUTION`, which the tool result has the model ask as written; it proposes the photo again with `allow_low_resolution` only on the owner's yes.
- The model gets a 1024 px copy for alt text, placement, and moderation (PRD D33). It writes alt text of 125 characters or fewer (the contract caps it at 200) and says in its reply what it wrote; it is the one thing the model writes. For a photo from the Images tab, `writeAltText` (`src/lib/quick-edit/alt-text.ts`) asks `claude-haiku-5-5` for it on the same key, in the words of the contract's own field; with none written the photo isn't added, and nothing stands in for it. Its cost is logged as `alt_text`. A photo that fails moderation isn't used: the model drafts a request marked refused.

## Planned, not built

**Warnings in the tool result.** Only "what the copy avoids" (the guide's `avoid`) is built. Planned:

- **Stale mentions**: when a value is replaced, every other place the old value still appears ("$85 also appears in a section on the home page").
- **Dates**: an `endsOn` in the past; a weekday that doesn't match its date ("Monday the 20th" when the 20th is a Tuesday).
- **Duplicates**: a service name that already exists; an announcement already covering that date.
- **Links**: an external link that doesn't answer with a success or a redirect.
- **Housekeeping**: adding an announcement removes expired ones in the same change, before the cap of 5 applies.
