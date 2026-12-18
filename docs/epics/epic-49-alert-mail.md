# Epic 49: Alert mail

**Status:** Built (2026-12-17), trimmed to the lean version (section 6, Michael 2026-12-17). Waiting on its release, then 4.2 on production.
**Phase:** 8, Launch readiness (`docs/canopy-sites/ROADMAP.md`, E49); the first item of "The MVP"
**Predecessor:** Epic 48 (Deploys and checks; Nextcloud Epic Archive)
**Successor:** E65 (the outside check and records, `docs/epics/epic-65-outside-check-and-records.md`), after the MVP

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/public-api.md`, `.claude/rules/tests.md`, `.claude/rules/docker.md`, and `.claude/rules/env.md`. In `apps/portal`: `src/lib/builder-client.ts`, `src/lib/site-tools/builder-failure.ts`, and `src/lib/email.ts`. In `apps/builder`: `src/server.ts` and the nightly rebuild at the end of `src/sites.ts`.

---

## 1. Goal

A failure an owner hits, and a nightly rebuild that fails, each send one mail to the mailbox the reader watches.

What happens today (code read 2026-12-09):

- **A failure an owner hits is one line in a container.** A failed publish, preview, build, or content read prints a JSON line (`builderFailure`) and tells the owner to try again. A failed nightly rebuild prints `nightly_rebuild_failed` in the builder. Nobody is told, and a deploy replaces the container that held the line.
- **Alert mail has a reader and no pager.** Cloudflare's tunnel and pool alerts, Coolify's failed deployments, and the boxes' own failure mail all go to Michael's Canopy mailbox, where Claude Duet checks hourly by day (section 6). Nothing reaches his phone on its own.

## 2. Scope

### In

- **Alert mail (4.1)**: `sendAlert` in the portal with one hourly hold, the builder telling the portal about a failed nightly rebuild, and `ALERT_EMAIL`.
- **The reader's proof (4.2)** and **docs (4.3)**.

### Out

| Not here | Why / where |
|---|---|
| A check from outside that the portal, its database, and the builder are up, and a push to Michael's phone | After the MVP (Michael, 2026-12-14): E65 |
| The audit table, and request logs at the proxy | After the first claims (Michael, 2026-12-14): E65 |
| Client sites being down | Cloudflare's load balancer monitor and its pool alerts already cover both boxes, by mail (Nextcloud, Platforms/Cloudflare) |
| The portal's own mail failing quietly | "Mail that can carry a launch", the MVP's next item. An alert that can't be mailed prints its line, as today |
| Container output kept past a deploy (a log drain) | An alert mail carries a failure's detail out of the container |
| The reader handing a fix to a Claude Code session | Duet's own account, untried (section 6) |
| Coolify's push channels | Off: one switch covers every app, so each failed dev build would reach the phone (section 6) |
| A cap on all alerts in an hour, retries from the builder, a rate limit on the alert route | Cut 2026-12-17 (section 6): four sites, and the hold for an event and a site already bounds the mail |

## 3. Order

4.1, the portal's side and the builder's in one release, then 4.2 once it is on production.

## 4. Requirements

### 4.1 Alert mail

**Whoever sees a failure reports it, and only the portal mails.**

- **`sendAlert(event, fields)`** (`src/lib/alerts.ts`) mails `ALERT_EMAIL`. Unset, as on a local stack, it sends nothing. The subject is `[Canopy alert]`, what failed, and the site's slug. The body is plain text: the event's fields (the builder's own message among them), the time, and the portal it came from, so the detail outlives the container.
- **At most one mail for an event and a site in an hour.** The count is in memory, as the rate limits are. `sendAlert` never throws and never delays its caller.
- **What the portal sees:** every `builderFailure` (read, preview, build, publish) calls it. Each one means an owner was just told something failed, and a builder that is down is seen only here. The operator's own Build and publish, and the demo's reset, fail in front of the operator and send nothing.
- **What only the builder sees:** `nightly_rebuild_failed` and `nightly_tick_failed`. The builder posts each to the portal (`apps/builder/src/alert.ts`): `POST {PORTAL_URL}/api/builder/alerts` with the token the two already share, once, and prints a line if that fails. `PORTAL_URL` unset means it only prints, as before.
- **The portal's route** (`src/app/api/builder/alerts/route.ts`) answers 404 where no builder is configured, compares the bearer token with `BUILDER_TOKEN` in constant time, takes an event from a fixed list and a slug that names a site, caps every field's length, and does one thing: `sendAlert`.
- Tests: the hourly hold; `builderFailure` alerting; the route's refusals (no token, a wrong one, an unknown event, an unknown slug, no builder); the builder's post and its quiet failure.

### 4.2 The reader

Once 4.1 is on production, one real alert (a publish made to fail on the demo) is in the mailbox, the reader's next hourly check reports it to Michael, and he says so. The test mails of 2026-12-04 came from his own address, and whether the reader reported Coolify's four "Deployment failed" mails that afternoon was never recorded (section 7).

### 4.3 Docs with the behavior

Section 10, each in the commit that causes it.

## 5. Acceptance

- [ ] A publish made to fail on the demo sends one alert mail, and a second failure inside the hour sends none (the hold is unit-tested; the mail itself waits for production)
- [ ] A nightly rebuild reaches the portal's route and sends one alert mail; the route refuses a request with a wrong token (both tested against the route and the builder's client; the real path waits for production)
- [ ] An alert mail from the portal reaches Michael through the reader
- [ ] `npm run build`, `lint`, `test` pass, with the builder's tests; every guard's test fails with the guard removed

## 6. Decisions

### Michael (2026-12-04): who is told, and how

- **Claude Duet reads the alert mail.** It watches Michael's Canopy mailbox, where every source already mails, messages him, and can hand a fix to a Claude Code session. The fleet's 2026-09-07 incident found alert mail unread, which is why the mail gets a reader.
- **Duet is the reader and never the pager.** By its own report (2026-12-03) nothing wakes it when mail arrives, a watch runs hourly at best, and its message is an ordinary push from the Claude app. The watch runs hourly from 7 AM to 9 PM Pacific (set up 2026-12-04), so an alert waits up to an hour by day and until 7 AM overnight. Tried that day with two test mails placed in the mailbox, one in each folder it reads: the next check reported both within a minute and left them unread.
- **Everything but the outside check (E65) waits for the reader**, a rolled-back deploy included, since the deploy gate leaves the release before it serving.
- **Coolify's own push channels stay off** (Pushover, Telegram, Slack, Discord, a webhook in 4.7.5): one switch covers every app.

### Michael (2026-12-14)

- **The MVP's alerting is this mail.** The outside check with its push, the audit table, and the proxy's request logs are E65, after the MVP.

### Michael (2026-12-17): the lean version

- **Trimmed before building.** For four sites, the cap of ten alerts an hour, the builder's three tries five minutes apart, and the route's own rate limit are cut. One mail for an event and a site in an hour stays, since a builder that is down fails every request the same way.
- **The builder still tells the portal rather than mailing.** Mailing from the builder was the first idea; it would have needed SMTP settings and a mail library on the builder, and a builder that is down could not report itself. The portal already mails and already sees every failure an owner hits, so the builder's one route is the smaller change.

### Agent calls inside scope (2026-12-09)

- **The builder tells the portal; it doesn't mail.** Mail settings stay in one app, and the service that runs site builds holds no mail password. The route trusts the token the two already share.
- **`builderFailure` alerts on every step, reads included.** A builder restart during its own deploy can send one mail for a site whose owner had the portal open. If that turns out to be most of the mail, reads come off.

## 7. Open

For Michael:

- **Did the reader report Coolify's four "Deployment failed" mails on 2026-12-04** (about 4:20 to 4:45 PM Pacific)? A yes is half of 4.2 already.

## 8. Completion report

Not started.

## 9. Progress log

- 2026-12-09: Drafted from the ROADMAP's brief as five jobs, after reading the code: no alert exists, and the portal has no scheduler (no `instrumentation.ts`).
- 2026-12-14: Michael cut the epic to alert mail. The health answer, the outside check and its push, the audit table, and the proxy's logs moved to E65 with their design.
- 2026-12-17: Michael asked for the lean version and to build it. Built on a branch: `src/lib/alerts.ts`, `builderFailure` calling it, the route, and `apps/builder/src/alert.ts`. Docs in section 10 updated with it.

## 10. Docs this makes stale

Each lands with the change that causes it, never in a later pass.

- `.claude/rules/public-api.md`: `/api/builder/alerts` and what it checks.
- `.claude/rules/env.md`: `ALERT_EMAIL` on the portal; `PORTAL_URL` on the builder.
- `apps/builder/README.md`: the builder's `PORTAL_URL` (its variables live there, not in `.claude/rules/docker.md`).
- `docs/canopy-sites/ROADMAP.md`: E49's brief and the MVP's first item.
- `CHANGELOG.md` and `docs/epics/README.md`: the release (CLAUDE.md's release checklist).
