---
paths:
  - "apps/portal/content/**"
---

# The in-app help

`apps/portal/content/docs/*.md` is user-facing help served at `/docs`. Registered in `content/docs/meta.ts`, which has one list for Forms accounts and one for Sites accounts (`docsNavFor` in `src/lib/docs.ts`); a page opens only for an account whose list has it. A Sites account's owner doesn't build forms, so everything it needs about forms is in the one page `site-forms.md`, and the builder's pages are only in the Forms list. `/docs` itself is `index.md` or `sites-index.md`.

It is written for owners: plain steps, the portal's own labels, no internals.
