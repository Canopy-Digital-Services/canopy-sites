# Epic 49: Alerting and records

**Status:** Draft (2026-12-09). Nothing is built. Section 7 holds what waits on Michael; 4.1, 4.3, and 4.4 wait on nothing in it.
**Phase:** 8, Launch readiness (`docs/canopy-sites/ROADMAP.md`, E49); the first item of "The MVP"
**Predecessor:** Epic 48 (Deploys and checks; Nextcloud Epic Archive), which made `/healthz` and left the deeper answer and every alert to this epic
**Successor:** E36 (production on nginx), which needs alerting in place before the builder's output is what visitors see

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/public-api.md`, `.claude/rules/auth.md`, `.claude/rules/prisma.md` ("Schema changes"), `.claude/rules/tests.md`, `.claude/rules/docker.md`, and `.claude/rules/env.md`. In `apps/portal`: `src/app/healthz/route.ts`, `src/lib/builder-client.ts`, `src/lib/site-tools/builder-failure.ts`, `src/lib/email.ts`, `src/actions/auth.ts`, `src/lib/auth-throttle.ts`, and `clientIPFromHeaders` in `src/lib/validation.ts`. In `apps/builder`: `src/server.ts` and the nightly rebuild at the end of `src/sites.ts`. In Nextcloud (Engineering collective): **Logging and Detection 2026-11-10**, **Platforms/Coolify** (the proxy's configuration, and what a deploy does to requests), **Platforms/Cloudflare** (Monitoring, and "Making changes"), and the Incident Reports page for 2026-09-07.

---

## 1. Goal

Michael is told when the portal or the builder is down, and what happened on the platform can be looked up afterwards.

What happens today (code and Cloudflare's API read 2026-12-09, except where dated):

- **Nothing outside Webber asks whether the portal is up.** Cloudflare's one load balancer monitor asks each box's health service about the client sites every 60 seconds, and the portal is not among them (read 2026-12-04). It must stay out: that monitor moves every client site between boxes. `/healthz` says the portal's process is serving and asks nothing else (`src/app/healthz/route.ts` says why). So a stopped portal, a database that refuses connections, and a stopped builder are each found by whoever next uses them.
- **A failure an owner hits is one line in a container.** A failed publish, preview, build, or content read prints a JSON line (`builderFailure`) and tells the owner to try again. A failed nightly rebuild prints `nightly_rebuild_failed` in the builder. Nobody is told, and a deploy replaces the container that held the line.
- **Operator actions and sign-ins leave almost no record.** An operator action prints a JSON line with the operator's email (`grep -rn actorEmail apps/portal/src` lists them), lost at the next deploy like the rest. A sign-in sets `lastLoginAt` or the failure count on the user's row, and nothing says which sign-ins happened.
- **No request is logged anywhere**: not at the proxy, in the portal, in the builder, or at Cloudflare on this plan (the Logging and Detection page).
- **Alert mail has a reader and no pager.** Cloudflare's tunnel and pool alerts, Coolify's failed deployments, and the boxes' own failure mail all go to Michael's Canopy mailbox, where Claude Duet checks hourly by day (section 6). Nothing reaches his phone on its own.

This epic is five jobs that share a purpose and little code:

1. **The health answer** (4.1). A second path on the portal that says whether the portal, its database, and the builder are each up.
2. **The outside check** (4.2). A small program on Cloudflare, off both boxes, asks that path every minute and sends a push to Michael's phone when production stops answering.
3. **Alert mail** (4.3). A failed publish, a builder error, and a failed nightly rebuild each send one mail to the mailbox the reader watches.
4. **The audit table** (4.4). Operator actions and sign-in events are rows in the database, where a deploy doesn't erase them.
5. **Request logs at the proxy** (4.5). Each box's proxy writes who asked for which path, without query strings, and keeps it for a set time.

## 2. Scope

### In

- **`/healthz/deep` (4.1)** on the portal.
- **`apps/watch` (4.2)**: a Cloudflare Worker on a one-minute schedule, its push through Pushover, and a `watch` job in CI.
- **Alert mail (4.3)**: `sendAlert` in the portal, the builder telling the portal what only it sees, and `ALERT_EMAIL`.
- **`AuditEvent` (4.4)**: the table, its writer, the operator lines and sign-in events moved onto it, and its retention.
- **The proxy's access log (4.5)** on Fox, then Webber.
- **The reader's proof (4.6)** and **docs (4.7)**.

### Out

| Not here | Why / where |
|---|---|
| Any change to `/healthz` | It decides routing during a deploy (Epic 48). The deeper answer is a path of its own so the two can never be confused |
| Client sites being down | Cloudflare's load balancer monitor and its pool alerts already cover both boxes, by mail (Nextcloud, Platforms/Cloudflare) |
| The portal's own mail failing quietly | "Mail that can carry a launch", the MVP's next item. An alert that can't be mailed prints its line, as today |
| An alert on a burst of refused sign-ins | 4.4 makes the rows. An alert on them waits until there is a burst to learn from |
| Container output kept past a deploy (a log drain) | The records that matter move to the audit table, and an alert mail carries a failure's detail out of the container |
| A screen for the audit rows | Section 7, item 4 |
| A gate on the builder's deploys | E36 decides how a builder is replaced (Epic 48, Out) |
| The reader handing a fix to a Claude Code session | Duet's own account, untried (section 6) |
| Coolify's push channels | Off: one switch covers every app, so each failed dev build would reach the phone (section 6) |

## 3. Order

1. **4.1**, released by itself, so production answers `/healthz/deep` before anything asks it.
2. **4.2**: the Worker's code and tests with no secrets, then its proof against dev, then production's two hosts. The proof needs Michael's phone (section 7, item 1).
3. **4.3**, the portal's side and the builder's in one release.
4. **4.4**, its migration in a release of its own.
5. **4.5**, Fox first and Webber after a day, each at a quiet hour with Michael's go-ahead: a proxy restart is a few seconds' blip for every site on the box.
6. **4.6** once 4.3 is on production.

4.1, 4.3, and 4.4 need nothing from Michael and can be built back to back.

## 4. Requirements

### 4.1 The health answer

`GET /healthz/deep` (`src/app/healthz/deep/route.ts`), public, no session.

- It answers `{ ok, commit, database, builder }`. `database` is `"ok"` or `"down"`. `builder` is `"ok"`, `"down"`, or `"off"` where no builder is configured (`builderConfigured()`; the dev deployment has none), and `"off"` doesn't count against `ok`. The status is 200 when `ok`, 503 otherwise, with `Cache-Control: no-store`.
- The database probe is one `SELECT 1` through Prisma. The builder probe is its `/healthz`, the one builder route that takes no token. Each gets 3 seconds, and a probe that runs out is `"down"`.
- **One probe runs at a time and its answer is kept for 10 seconds**, so the path costs the database and the builder at most six probes a minute however often it is asked. That bound is its rate limit: the path is public so that anything can ask it, the check and a person with `curl` alike.
- `/healthz` is untouched, and the Dockerfile's `HEALTHCHECK` never names this path. Both routes say so in their header comments.
- Tests: the decision from two probe results to the answer and its status; the 10-second hold and the shared in-flight probe; the database probe against the test database.

### 4.2 The outside check

A Cloudflare Worker, `canopy-watch`, in `apps/watch`: Cloudflare is already where the tunnels, DNS, and the fleet's other alerts live, it is off both boxes and off both buildings, and a Worker on a schedule costs nothing on this account's plan.

- **Schedule.** A Cron Trigger every minute. No route and no `workers.dev` address, so nothing can reach it from outside.
- **Targets.** `forms.canopyds.com` and `sites.canopyds.com`, each at `/healthz/deep`: one container serves both, but each has its own DNS record and proxy rule, and form submissions arrive on the first. The list is the Worker's `TARGETS` variable.
- **Down.** A target fails when it gives no answer in 8 seconds, a status other than 200, or a body whose `ok` isn't true. Three failures 15 seconds apart inside one run make it down. That rides out the few requests a portal deploy drops and the builder's restart on its own deploy (Platforms/Coolify), and it keeps a run under the minute between runs.
- **State.** One KV key per target (`up` or `down`, since when, and the push's receipt), written only when a target changes state. KV's free allowance is 1,000 writes a day, which is why nothing is written per run. A KV write that fails is logged and the run goes on: the worst case is a repeated push.
- **The push** goes through Pushover (`POST https://api.pushover.net/1/messages.json`). It says which host, what failed (no answer, the status, or which of the database and the builder), and since when. How loud each kind is: section 7, item 2. On recovery the Worker cancels an emergency push's repeats by its receipt and sends one ordinary push saying how long it was down.
- **Pushover's rules for a client** (its API page, read 2026-12-09): a 4xx is never retried; a 5xx or no answer is retried once, 5 seconds later.
- **Secrets.** `PUSHOVER_TOKEN` and `PUSHOVER_USER` are Worker secrets that Michael enters in Cloudflare's dashboard. They are never in the repo and never pass through a session.
- **The code is one ES module with no dependencies** (`apps/watch/src/index.js`), so a deploy is one upload, by `wrangler deploy` or by the Cloudflare connector's API call. What decides (a target's result, down or up, which push) is pure functions with Vitest tests. `apps/watch` is a workspace, so both Dockerfiles copy its `package.json` before `npm ci`, as they do each other's.
- **CI** gets a third job, `watch`, and `main`'s protection requires it beside `portal` and `builder`.
- **Deploying it is not Coolify's.** A change under `apps/watch/` is uploaded by the session that released it, and proved by adding a target that fails and seeing the push arrive at the lowest priority.
- **What it can't see:** trouble between a visitor and Cloudflare's edge, since it runs inside Cloudflare; mail; and the client sites, which the load balancer's monitor covers.

Limits read from Cloudflare's docs on 2026-12-09: Workers Free allows 5 Cron Triggers an account, 10 ms of CPU a run (waiting on a request is not CPU time), 50 requests out a run, and 15 minutes of wall time for a scheduled run; KV's free allowance is 1,000 writes and 100,000 reads a day. The account has one Worker and one KV namespace, neither related to this (Cloudflare's API, 2026-12-09). Which Workers plan the account is on is read at build.

### 4.3 Alert mail

**Whoever sees a failure reports it, and only the portal mails.**

- **`sendAlert(event, fields)`** (`src/lib/alerts.ts`) mails `ALERT_EMAIL`. Unset, as on a local stack, it sends nothing. The subject is `[Canopy alert]`, what failed, and the site's slug. The body is plain text: the event's fields (the builder's own message among them), the time, and the host it came from, so the detail outlives the container.
- **At most one mail for an event and a site in an hour, and ten an hour in all**, the tenth saying that more are being held. The counts are in memory, as the rate limits are. `sendAlert` never throws and never delays its caller.
- **What the portal sees:** every `builderFailure` (read, preview, build, publish) calls it. Each one means an owner was just told something failed. The operator's own Build and publish, and the demo's reset, fail in front of the operator and send nothing.
- **What only the builder sees:** `nightly_rebuild_failed` and `nightly_tick_failed`. The builder posts each to the portal (`apps/builder/src/alert.ts`): `POST {PORTAL_URL}/api/builder/alerts` with the token the two already share, three tries five minutes apart, then a printed line. `PORTAL_URL` unset means it only prints, as today. It is the portal's public address, so a builder on Fox (E36) tells the portal the same way.
- **The portal's route** (`src/app/api/builder/alerts/route.ts`) answers 404 where no builder is configured, compares the bearer token with `BUILDER_TOKEN` in constant time, takes an event from a fixed list and a slug that names a site, caps every field's length, is rate limited by address, and does one thing: `sendAlert`. Holding the token already lets its holder drive the builder, so the route adds nothing to what the token is worth.
- Tests: the hourly limits; the route's refusals (no token, a wrong one, an unknown event, an unknown slug), each failing with its guard removed; the builder's retry.

### 4.4 The audit table

`AuditEvent` (`audit_events`): `id`, `at`, `event`, `actorUserId`, `actorEmail`, `accountId`, `siteId`, `userId`, `ipHash`, and `details` (JSON).

- **No foreign keys.** A row outlives the user, account, or site it names; that is what makes it a record. Indexes on `at`, on `accountId` with `at`, on `actorUserId` with `at`, and on `userId` with `at`.
- **`recordAudit(event, fields)`** (`src/lib/audit.ts`) never throws. A failed insert prints the row as the JSON line it replaced, so a record is never lost quietly and no action fails for its log.
- **Operator actions.** Every line printed with `actorEmail` today becomes a row with the same event name, its ids in the columns and the rest in `details`. The three local `log` helpers go. `actorEmail` is kept beside `actorUserId` so the row still reads after the operator's user is gone.
- **Sign-in events**, from `src/actions/auth.ts`, `src/actions/claim.ts`, and `src/lib/session.ts`: `signIn`, `signInRefused` (with its reason), `signInThrottled`, `signUp`, `passwordResetRequested`, `passwordReset`, `passwordChanged`, `claimAccount`, `signOut`, and `sessionsEnded`. `userId` is the person the event is about. A refused sign-in for an email no user has records no email, and a throttled address writes one row for its window, never one per attempt, so nobody can fill the table by knocking.
- **The address is hashed** (`hashIP(clientIPFromHeaders())`), as the rate limits and submissions hash it. Rows hold no customer's email.
- **Retention.** Sign-in rows are deleted after 90 days; operator rows stay. The writer prunes, at most once a day in each process, so nothing new has to run on a schedule.
- **Reading** is a query on the database (section 7, item 4). `.claude/rules/auth.md` says where the rows are and what each event means.
- Tests, against the database: each sign-in decision writes its row; a refusal for an unknown email holds no email; an operator action's row names its actor; a failed insert doesn't fail the action; the prune deletes only sign-in rows past 90 days.

### 4.5 Request logs at the proxy

Traefik's access log on each box's `coolify-proxy`, as JSON, to a file in the proxy's own directory on the host, rotated daily by `logrotate` (Traefik reopens the file on `USR1`) and kept 30 days.

- **What a line holds:** the time, host, method, path, status, duration, and router, plus the `CF-Connecting-IP` header as the visitor's address. Every other request header is dropped, which is Traefik's default: no cookie, no authorization, no referrer.
- **No query strings.** Claim and reset links carry their token there. Traefik's docs list `accesslog.fields.queryParameters.defaultMode=drop` (read 2026-12-09 on a page that describes 3.8; the boxes run 3.7.19). The first step is to try it on a made-up host on Fox and read a logged line for `?token=`. If 3.7 can't drop it, section 7, item 5.
- **Set through Coolify's proxy configuration**, never the compose file by hand, which Coolify rewrites (Platforms/Coolify). Saving it restarts the proxy.
- **Fox first.** After a day, size the file and read a claim link's line, then Webber.
- The runbook goes on the Nextcloud Coolify page and both server pages, not in this repo.

### 4.6 The reader

Once 4.3 is on production, one real alert (a publish made to fail on the demo) is in the mailbox, the reader's next hourly check reports it to Michael, and he says so. That closes what the brief left open: the test mails of 2026-12-04 came from his own address, and whether the reader reported Coolify's four "Deployment failed" mails that afternoon was never recorded (section 7, item 6).

### 4.7 Docs with the behavior

Section 10, each in the commit that causes it.

## 5. Acceptance

- [ ] On production, `/healthz/deep` answers 200 with `database` and `builder` both `"ok"`; with the builder stopped it answers 503 naming the builder, and `/healthz` still answers 200. On dev it answers 200 with `builder` `"off"`
- [ ] With the check pointed at dev and the dev portal stopped, the push reaches Michael's phone within three minutes, and one more says it is back once the portal is started
- [ ] The same Worker watches production's two hosts, and stopping the production builder for two minutes brings the builder's push and its recovery
- [ ] A portal release and a builder release each go out with no push
- [ ] A publish made to fail on the demo sends one alert mail, and a second failure inside the hour sends none
- [ ] A nightly rebuild made to fail on the local stack reaches the portal's route and sends one alert mail; the route refuses a request with a wrong token
- [ ] An alert mail from the portal reaches Michael through the reader
- [ ] A week after 4.4 is released, an operator action and a sign-in from the week before are found on production with one query each
- [ ] On each box, a request to a client site and a claim link opened on the portal each leave a line with the visitor's address and the path, and no token
- [ ] `npm run build`, `lint`, `test` pass, with the builder's and the Worker's tests; every guard's test fails with the guard removed

## 6. Decisions

### Michael (2026-12-04): who is told, and how

- **Claude Duet reads the alert mail.** It watches Michael's Canopy mailbox, where every source already mails, messages him, and can hand a fix to a Claude Code session. The fleet's 2026-09-07 incident found alert mail unread, which is why the mail gets a reader.
- **Duet is the reader and never the pager.** By its own report (2026-12-03) nothing wakes it when mail arrives, a watch runs hourly at best, and its message is an ordinary push from the Claude app. The watch runs hourly from 7 AM to 9 PM Pacific (set up 2026-12-04), so an alert waits up to an hour by day and until 7 AM overnight. Tried that day with two test mails placed in the mailbox, one in each folder it reads: the next check reported both within a minute and left them unread.
- **One alert goes straight to his phone with nothing deciding in between: the outside check failing on production.** Everything else waits for the reader, a rolled-back deploy included, since the deploy gate leaves the release before it serving.
- **Coolify's own push channels stay off** (Pushover, Telegram, Slack, Discord, a webhook in 4.7.5): one switch covers every app.

### Agent calls inside scope (2026-12-09)

- **The check is a Cloudflare Worker, not a timer on Fox and not a monitoring service.** Fox was unstable for a day and a half before anyone noticed (Platforms/Cloudflare, Monitoring), so a check there would need a check. A service is another account and another login for one URL, which is the reasoning that turned down Uptime Kuma (Fleet Resilience 2026, Decision Log). Cloudflare's own health checks need a paid zone plan.
- **Down is decided inside one run**, by three tries, so the Worker keeps no count between runs and writes to KV only on a change.
- **The builder tells the portal; it doesn't mail.** Mail settings stay in one app, and the service that runs site builds holds no mail password. The route trusts the token the two already share.
- **The audit table has no foreign keys and no customer emails, hashes the address, and keeps sign-ins 90 days.** The proxy's log (4.5) is where a raw address lives, for 30 days.
- **`builderFailure` alerts on every step, reads included.** A builder restart during its own deploy can send one mail for a site whose owner had the portal open. If that turns out to be most of the mail, reads come off.

## 7. Open

For Michael. Each has a recommendation, and 4.1, 4.3, and 4.4 go ahead without any of them.

1. **Pushover for the push.** *Recommendation:* yes. It is one HTTPS request, its emergency level repeats until acknowledged, and it is a one-time $4.99 for the phone app after a 30-day trial, with 10,000 messages a month free (its pricing and API pages, read 2026-12-09). What it takes from Michael: an account, the app on his phone, an application named for Canopy, and the application's token and his user key entered as the Worker's two secrets. Whether its alerts sound through the phone's silent switch and Do Not Disturb is not on those pages: check it in the app when it's installed.
2. **How loud.** *Recommendation:* the portal or the database down is an emergency push, repeating every two minutes until acknowledged, through quiet hours. The builder down by itself is an ordinary push that respects quiet hours: before E36 no visitor depends on the builder, and nobody publishes at 3 AM. E36 revisits it.
3. **Who watches the check.** A Worker that stops running alerts nobody, as the fleet accepted for its timers. *Recommendation:* `/healthz/deep` also says when it was last asked, and the release steps read it after `scripts/deploy-landed.sh prod`, so every release notices a check that has stopped. It is one timestamp in memory and one line in the release steps. Not in the brief: a no drops it.
4. **No screen for the audit rows.** *Recommendation:* none now. The people card already shows who has claimed and when they last signed in, and what the table adds is asked rarely and by Claude, with a query. A screen comes when Michael wants to look for himself.
5. **The proxy's log holds visitors' addresses for every client site for 30 days.** *Recommendation:* go ahead, after reading each site's privacy wording for anything it contradicts. And if Traefik 3.7 can't drop query strings: upgrade the proxy to a version that can before turning the log on, never log tokens and tidy up after.
6. **Did the reader report Coolify's four "Deployment failed" mails on 2026-12-04** (about 4:20 to 4:45 PM Pacific)? A yes is half of 4.6 already.

## 8. Completion report

Not started.

## 9. Progress log

- 2026-12-09: Drafted from the ROADMAP's brief, whose decisions are now section 6, after reading the code, Cloudflare's API and docs, Pushover's pages, and Traefik's docs:
  - Nothing of this epic exists in code: one health route (`/healthz`), no audit model, no alert, and no scheduler in the portal (no `instrumentation.ts`).
  - Cloudflare's account alerts are the tunnel alert and four pool alerts, all by email, with no webhook; the account has one unrelated Worker and one unrelated KV namespace.
  - Both Dockerfiles copy every workspace's `package.json` before `npm ci`, so a new workspace touches both.
  - Traefik's docs name a switch that drops query strings from the access log, on a page describing 3.8; whether 3.7.19 has it is 4.5's first step.

## 10. Docs this makes stale

Each lands with the change that causes it, never in a later pass.

**This repo**

- `.claude/rules/public-api.md`: `/healthz/deep` and its 10-second hold; `/api/builder/alerts` and what it checks.
- `.claude/rules/env.md`: `ALERT_EMAIL` on the portal; `PORTAL_URL` on the builder.
- `.claude/rules/auth.md`: the audit table, its events, what a row never holds, its retention, and that sign-in decisions write a row.
- `.claude/rules/docker.md`: the builder's `PORTAL_URL`; that `apps/watch` deploys to Cloudflare and not through Coolify, and how a deploy of it is proved.
- `.claude/rules/tests.md` and `CLAUDE.md` (Commands, and Git and deployment): the `watch` job and `main` requiring three checks; `apps/watch` beside the portal and the builder in the repo's description; the release steps' read of the check (section 7, item 3, if taken).
- `apps/watch/README.md`: what it watches, its variables and secrets, how to deploy and prove it.
- `apps/portal/src/app/healthz/route.ts`: its header comment names the deeper path.
- `docs/canopy-sites/ROADMAP.md`: E49's brief and the MVP's first item, as each job ships; E36's precondition once alerting is in place.
- `CHANGELOG.md` and `docs/epics/README.md`: each release (CLAUDE.md's release checklist).

**Nextcloud**

- Engineering → **Logging and Detection 2026-11-10**: each gap closed moves to the runbooks, and the page is deleted when nothing is left, as it says of itself.
- Engineering → Platforms → **Cloudflare** (Monitoring): the Worker, its KV namespace, its secrets, and what its push means.
- Engineering → Platforms → **Coolify**, and Servers → **Webber** and **Fox**: the proxy's access log, where it is, its rotation and retention, and how to read it.
- Engineering → **Expirables Register**: Pushover's account, which has nothing that expires, so the register says where its keys live.
- Canopy Sites → **Canopy Sites Security Review 2026-11-09**: what 4.4 and 4.5 close.
