# Epic 48: Deploys and checks

**Status:** ✅ Complete (2026-12-07). The deploy gate shipped in 5.26.0 (2026-12-05); CI, Node 24, and the dependencies in 5.27.0 (2026-12-07). `main` is protected since 2026-12-07. Section 8 says what is true now and what was left as it is.
**Phase:** 8, Launch readiness (`docs/canopy-sites/ROADMAP.md`, E48); the first item of "The MVP"
**Successor:** E49 (alerting and records).

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/docker.md`, `.claude/rules/prisma.md` ("Schema changes" and "When a migration fails on deploy"), `.claude/rules/tests.md`, `apps/portal/Dockerfile`, `apps/portal/scripts/start.sh`, and the Nextcloud Engineering page `Platforms/Coolify.md` (the "Behavioral model" entries on health checks and failed builds, and "Deployed apps").

---

## 1. Goal

A release that fails to start leaves the one before it serving, and a change is checked by something other than the session that wrote it.

An agent session writes, pushes, and releases every change in this repo; Michael decides and is told (section 6). So each control here is a machine that refuses or reports, and none waits on a person: no approval, no reviewer, no sign-off. A rule that would lean on a session remembering it is a command with an exit code or a check that fails, wherever the failure is worth a check. The migration rule is the one left as a rule (section 6, 2026-12-05).

What happens today (as of 2026-12-03):

- **A deploy doesn't ask whether the new portal is up.** Coolify starts the new container and stops the old one. Both portal apps have `health_check_enabled: false` and `custom_healthcheck_found: false` (read from Coolify's API), and with both false Coolify counts the new container as healthy the moment it exists (Coolify 4.7.5, `ApplicationDeploymentJob::health_check`, read on Webber).
- **So every release drops requests for a few seconds.** The new container runs migrations before it serves (`scripts/start.sh`); a start with nothing to migrate took about 3 seconds on dev (the container started 2026-11-25). The proxy sends requests to it during that time. Measured on dev 2026-12-04 with no gate: about every other request got a 502 for a little over a second (section 9).
- **A migration that fails takes the portal down.** `start.sh` stops, the container never serves, and the old one is already gone. The portal is down until someone repairs the database by hand. It happened on the v5.1.0 deploy (`.claude/rules/prisma.md`).
- **A build that fails is already safe.** Coolify builds the image first and swaps only when it has one.
- **Nothing but the session that wrote a change runs its build, lint, or tests.** The repo has no `.github/` directory, and `main` has no branch protection and no rulesets (GitHub's API).
- **The portal runs a Node version that gets no fixes.** Its images are `node:20-alpine`; Node 20 left maintenance on 2026-04-30. The builder is on `node:24-slim`.
- **`npm audit` reports 28 advisories**, 18 without dev dependencies. Of those 18, 15 are packages the Prisma CLI installs, and the CLI is in the production image because `start.sh` runs it.

This epic is three jobs that share a purpose and no code:

1. **The deploy gate** (4.1, 4.2). Coolify starts the new portal, waits until it answers, and only then switches. If it never answers, the old portal keeps serving.
2. **CI** (4.3). GitHub runs the build, the lint, and the tests on its own machine, on every push to `dev` and every release PR.
3. **Upkeep** (4.4). Node 24, and the dependencies past their advisories.

## 2. Scope

### In

- **A health route (4.1)**: `/healthz` says this container is serving, and which commit it is.
- **The deploy gate (4.2)**: a `HEALTHCHECK` in the portal's Dockerfile, which Coolify adopts; the rule that a migration leaves the release before it working; a command that says whether a deploy landed; a test on dev with a migration made to fail.
- **CI (4.3)**: one workflow of two jobs, and `main` requiring the jobs.
- **Upkeep (4.4)**: Node 24 with Vitest 5, Prisma within 7, the lockfile fixes, `uuid` removed.
- **Docs (4.5)**: section 10.

### Out

| Not here | Why / where |
|---|---|
| A health answer that asks the database, the builder, or mail | E49. The deploy check decides routing: the proxy sends nothing to a container whose check is failing (4.2). A check that asked the builder would take Forms off the air whenever the builder stopped. The outside monitor reads a deeper answer on a path of its own |
| Being told that a deploy was rolled back, or that anything is down | E49. Coolify on Webber has its deployment-failure email switched on (read 2026-12-03), and who reads that mail is in E49's brief. A session knows from 4.2's command |
| Approvals, reviewers, code owners | They let one person check another's work. An agent opens and merges each release PR, so the checks are the gate (section 6) |
| The builder's deploys | Its queue and its nightly timers live in one process's memory, and one process writes its sites volume. A gate would make two builders overlap for longer than they do today. E36 decides how a builder is replaced, since it puts one on each box |
| Undoing a release that started and is wrong | A revert and a redeploy, as today: Coolify's deploy API builds the branch tip. The gate catches a release that doesn't start, and nothing else |
| CI holding back the dev deploy | Coolify deploys `dev` on the push, before the workflow finishes. Dev is where a bad commit is meant to show, and the workflow says so within minutes |
| The private-terms check in CI | The list is private (CLAUDE.md, Client information). The git hooks stay the check |
| Prisma 8, the `prisma-client` generator, any other major | Each its own piece of work. 4.4 stays inside the majors the repo is on, except Vitest, whose 5.x is what runs on Node 24 |

## 3. Order

- **4.1 and 4.2 together, first.** On dev, proved with a migration made to fail (4.2), then to production in a release with no migration in it, so the gate's first production deploy tests the gate alone.
- **4.3 next.** It needs nothing from 4.1 or 4.2. `main` requires it once it has passed on one real release PR (section 6, 2026-12-05).
- **4.4 last**, once 4.1 to 4.3 are released: they are what catches an upgrade that breaks the start or a test. Inside it, smallest first: `uuid`, the lockfile fixes, Prisma, then Node 24 with Vitest 5. It comes ahead of E49's alerting (section 6, 2026-12-05); nothing in it depends on E49.

About three sessions: 4.1 with 4.2; 4.3; 4.4.

## 4. Requirements

### 4.1 The health route

- `src/app/healthz/route.ts`. `GET` answers 200 with `{ "ok": true, "commit": "<sha>" }` and `Cache-Control: no-store`.
- `commit` is the container's `SOURCE_COMMIT`, which Coolify sets to the commit it built (seen in the dev portal's container, 2026-12-03), and `null` where it is unset, as on a local stack.
- **It asks nothing but itself**: no database, no builder, no session, no rate limiter. A 200 means the server took a request and ran a route handler, which a container that crashed or is still migrating can't do. The reason it stops there is section 2's first row.
- It is never prerendered (`export const dynamic = "force-dynamic"`), or the answer would be a file written at build.
- A unit test beside it (`route.test.ts`, the `unit` project, which has no database to ask): the status, the body with `SOURCE_COMMIT` set and unset, and the header.

### 4.2 The deploy gate

How the pieces behave, each read on 2026-12-03:

- **Coolify adopts a Dockerfile's `HEALTHCHECK`** when its own check is off for the app. It reads the last stage's instruction, copies the flags it carries onto the app (a missing flag keeps the app's value), and sets `custom_healthcheck_found` (`Application::parseHealthcheckFromDockerfile` and `dockerfileHealthcheckInstruction` in Coolify 4.7.5, reread 2026-12-04).
- **Docker marks a container unhealthy the moment it exits**, whatever the window, and `starting` again each time its restart policy starts it. A start that fails outright, as when a migration error stops `start.sh`, is seen on one of Coolify's first reads after the start period (the second on dev, 15 seconds after the container started). The window is for a container that is running and not answering yet, as during a long migration (seen 2026-12-04 on a local build of the image and on dev).
- **On a deploy** it starts the new container, sleeps the whole start period, then reads the container's health up to `retries` times, `interval` apart. On `healthy` it waits five seconds and stops the old container. On `unhealthy`, or when the tries run out, it marks the deployment failed, logs "New container is not healthy, rolling back to the old container.", copies the new container's log into the deployment's, and removes it.
- **Traefik sends nothing to a container whose health is `starting` or `unhealthy`** (`keepContainer` in its Docker provider; `coolify-proxy` runs `traefik:v3.7` without `allowEmptyServices`). This is what ends the failures at the new container's start: while it migrates, the old one takes everything.
- **Traefik learns that a container has stopped from Docker's event, after it has stopped**, and a request already under way keeps the list of containers it started with. So for a second or two it still sends some requests to the stopped container's address, where each is refused (a 502) or waits out Traefik's 30-second connect timeout (a 504). The gate doesn't touch this: it was there before, and it is what a deploy that lands can still cost (seen on dev 2026-12-04, in the proxy's own connections; left alone, section 6).

Requirements:

- **A `HEALTHCHECK` in the runner stage of `apps/portal/Dockerfile`** that asks `http://127.0.0.1:3000/healthz` with what the image already has (Node's `fetch`, or the `wget` Alpine ships) and carries its flags. Coolify's own check stays off on both apps: turned on, it replaces the Dockerfile's.
- **The window covers a start that migrates.** The window is the start period plus retries times interval. A container still migrating when it ends is stopped mid-migration: Postgres rolls the migration back, `_prisma_migrations` keeps the started row, and every later start stops at `P3009` until the Prisma rule's recovery is run. Make the window at least 2 minutes. Keep the start period short and get the length from retries, since Coolify sleeps the full start period on every deploy. A migration expected to run longer widens the window in the release that carries it.
- **A migration leaves the release before it working.** With the gate, the old container serves against the new schema: for seconds on every deploy, and for as long as a repair takes when the new container's migration applied and its server then failed. So one release only adds: a table, a nullable column, a column with a default, an index. A rename, a type change, a new `NOT NULL` without a default, and a drop are each split over two releases, as dropping a column already is. `.claude/rules/prisma.md` says so under "Schema changes", in place of the sentences saying a failed migration takes the app down. It is a rule a session follows when it reads the generated SQL, with no check behind it (section 6, 2026-12-05).
- **One command says whether a deploy landed.** After the gate a failed deploy is quiet: the old release serves and nothing looks wrong. `scripts/deploy-landed.sh <dev|prod> [commit]` fetches, then asks that environment's `/healthz` until the commit it names is the target or contains it, and exits 0. The target defaults to the tip of the environment's branch on `origin`. It exits 0 at once when nothing between the serving commit and the target touches the deploy's watch paths (CLAUDE.md, Environments), and non-zero when its wait runs out, printing the commit that is serving. The wait covers a build and the gate's window. A session reports a deploy as landed on that exit code and on nothing else. It replaces the Prisma rule's "tell the user to check the Coolify logs", and CLAUDE.md's Push and Release steps run it. Why a deploy didn't land is read in `application_deployment_queues` (the Coolify page).

Proved on dev on 2026-12-04 (the counts are in section 9):

1. **Before the gate**, requests to `https://forms-dev.canopyds.com/login` through a deploy failed in two places: 502s for about a second while the new container started, and a few more as the old one stopped.
2. **With 4.1 and 4.2 deployed**, the app shows `custom_healthcheck_found: true`, the deployment's log shows the wait and "New container is healthy.", and no request fails at the start. The failures as the old container stops are unchanged.
3. **A migration made to fail**, on a throwaway branch the dev app's `git_branch` was pointed at (never `dev`, whose migrations are append only): the deployment `failed`, `/healthz` still named the commit from before, and no request failed. Putting it back was the app's branch to `dev`, the started row deleted from the dev database's `_prisma_migrations`, a redeploy, and the branch deleted.
4. **A server that starts and can't answer**, the same way with `/healthz` made to answer 500: rolled back when the window ended, with no request failed.

To measure a deploy again: one request every tenth of a second, each its own process with a 40-second limit, so a hung one neither stops the count nor is cut short, and `curl --resolve` so no request looks the name up (section 9 says why). Run the same loop on Webber against the proxy as well (`curl -H 'Host: forms-dev.canopyds.com' http://127.0.0.1/...`), with a POST among the GETs: it is the count that says what the proxy did. From a workstation some requests hang on the way to Cloudflare; a request that hung and reached Webber leaves a "canceled by remote" line in `journalctl -u cloudflared` when the client gives up, and one that never arrived leaves none.

Production adopted the check on 5.26.0's deploy (2026-12-05), from the same Dockerfile. Fox's stopped copies of both apps read it too and need nothing.

### 4.3 CI

- **One workflow, `.github/workflows/ci.yml`**, on `pull_request` to `main` and on `push` to `dev`. A newer push cancels the run before it.
- **A portal job**, on the Node major the portal's Dockerfile names (the workflow reads it from the file, and the builder's from its own, so neither is written twice): `npm ci` with `node apps/portal/scripts/check-optional-packages.mjs`, `npm run contract:build`, `npm run db:generate`, then the three commands CLAUDE.md says must pass: `npm run lint`, `npm run build`, `npm test`. The database tests get a `postgres:17` service through `DATABASE_URL`; `test/db-url.ts` turns that into `canopy_test` and global setup creates it.
- **A builder job**, on the Node its Dockerfile names (24): `@canopy/builder`'s `test` and `typecheck`. The root `npm test` runs the portal and the contract only, so nothing runs the builder's today.
- **It holds no secret.** The repo is public, so anyone can open a pull request and run the workflow. It uses no repository secret, declares `permissions: contents: read`, triggers on `pull_request` and never `pull_request_target`, and pins each action to a commit. What the build wants from the environment (`NEXT_PUBLIC_APP_URL`, and whatever else running it turns up) is a placeholder written in the file.
- **A test that passes in the container and fails in CI is fixed, not skipped.** It leaned on something the dev container has (a host name, a mounted file, `.env`), and that assumption is the bug. Any test left skipped in CI is named in the progress log with its reason.
- **`main` requires both jobs**, through a pull request, with administrators included and no approval, once the workflow has passed on one real release PR (section 6, 2026-12-05). `gh pr merge` then refuses a release PR whose checks are red or unfinished, and CLAUDE.md's Release steps say to wait for them.
- How long a run takes goes in the progress log.

### 4.4 Upkeep

Where each stands (as of 2026-12-03, from `npm audit`, `npm view`, and the lockfile):

- **Node**: `node:20-alpine` in `apps/portal/Dockerfile` and `Dockerfile.dev`; the dev app's container reports v20.20.2. To `node:24-alpine`.
- **Vitest**: `^4.1.11`, declared in the portal alone; the contract and the builder run the same hoisted copy. 5.x needs Node 22.12 or 24, which is why it moves with Node (`.claude/rules/tests.md`).
- **Prisma**: 7.3.0 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`). The CLI's advisory covers every 7.x release through 7.10.0, and 7.10.1 is outside it. The 15 advisories in its tree are in `@prisma/config` and `@prisma/dev`, so the bump is checked with `npm audit`, not assumed.
- **`js-yaml` 3.14.2** under `gray-matter`, which reads the help pages' front matter and nothing a visitor or owner writes (`src/lib/docs.ts`). 3.15.2 is inside `gray-matter`'s range: a lockfile change.
- **`cross-spawn`** (under ESLint and the Prisma CLI): one advisory, Windows only, fixed inside its range: a lockfile change.
- **`uuid` and `@types/uuid`**: declared in `apps/portal/package.json`, imported nowhere.
- **`@types/node`**: `^25` in the portal and `^24` in the contract, against a Node 20 runtime.

Requirements:

- **One commit each, smallest first**: `uuid` and its types removed; the lockfile fixes (`npm audit fix`, never `--force`); Prisma; Node 24 with Vitest 5 and `@types/node` at 24 in each workspace.
- **Prisma**: before the bump, read its release notes from 7.3 to the target for the two things this repo leans on, the `prisma-client-js` generator with no `output` and the `pg` driver adapter (`.claude/rules/prisma.md`, "Prisma 7", checked there on 7.3.0). If the old generator is gone, stop and report: moving generators is section 2's last row.
- **Node 24**: both Dockerfiles in one commit; the workflow's portal job follows `apps/portal/Dockerfile`. The dev image is rebuilt and its `node_modules` volume reinstalled with the Docker rule's Dependencies recipe, since what is in the volume was installed under Node 20.
- **After the dev deploy, check what Node touches and a test doesn't reach**: a sign-in (`bcrypt`, a native module, in `src/lib/password.ts`), the claim page's picture (`sharp`, another, in `src/lib/claim-image.tsx`), and a submission email.
- **`npm audit --omit=dev` ends with nothing high or critical.** Anything left is named in the progress log with why it stays.

### 4.5 Docs

Section 10, each with the change that causes it.

## 5. Acceptance

- [x] `GET /healthz` on dev and on production answers 200 with the commit that is serving.
- [x] Both portal apps show `custom_healthcheck_found: true` with `health_check_enabled: false`, and a deploy's log shows the wait and "New container is healthy."
- [x] No request fails while the new container starts, through a dev deploy with the gate. The counts from before the gate are in the progress log beside it.
- [x] A migration made to fail, deployed to dev from a throwaway branch: the deployment is `failed`, `/healthz` names the commit from before, the request loop has no failure, and afterwards dev is on `dev` again with `_prisma_migrations` clean.
- [x] A build whose `/healthz` answers 500, deployed the same way, is rolled back.
- [x] `scripts/deploy-landed.sh dev` exits 0 after a deploy that landed, non-zero after the failed-migration deploy, and 0 at once after a push that touches no watch path. The first two were seen on dev 2026-12-04, the third on 2026-12-05.
- [x] Production's first deploy through the gate is confirmed by `scripts/deploy-landed.sh prod`.
- [x] A pull request to `main` with a failing test shows a failed check; a push to `dev` runs the same jobs. Once `main` is protected, that pull request can't be merged. Seen on 2026-12-07 on pull request 76, from a throwaway branch with one test that fails on purpose: `portal` failed in its Test step naming that test, `builder` passed, and the merge read `BLOCKED`. It was closed unmerged and its branch deleted.
- [x] The workflow uses no secret, its token is read-only, and its actions are pinned to commits. Read in the file on 2026-12-07: no `secrets.` outside its comment, `permissions: contents: read`, `pull_request` alone, and each of its four `uses:` lines at a 40-character commit.
- [x] The portal's images and the workflow run Node 24, `node -v` in the dev app's container says so, and Vitest 5 runs the portal's, the contract's, and the builder's tests. The dev app's container and production's both answered `v24.23.0` on 2026-12-07, and CI's log shows Vitest 5.1.2 running all three.
- [x] `npm audit --omit=dev` reports nothing high or critical, or the progress log names what is left and why. `uuid` is gone from `apps/portal/package.json`. One package is left, `effect`, with its reason in the log (2026-12-05, later) and in `.claude/rules/prisma.md`.
- [x] The release that carries 4.4 goes through the gate on dev and on production with CI green. 5.27.0, 2026-12-07.
- [x] `.claude/rules/prisma.md` no longer says a failed migration takes the portal down, and says what one release's migration may not do.
- [x] Every migration read (none is expected); `npm run build`, `lint`, and `test` pass; each new test fails with its guard removed. Neither release carried a migration. The tests of `/healthz` and the changed test of the zone list were each run with their guard taken out, and failed.

## 6. Decisions

### From the ROADMAP's brief (as of 2026-12-01)

- A `/healthz` route, a Dockerfile `HEALTHCHECK`, and health-gated deploys on the portal apps.
- A migration is written so the release before it can run against it.
- A workflow on pull requests to `main`: build, lint, and the suite against a Postgres service.
- Node 24 with Vitest 5; the Prisma CLI and `js-yaml` past their advisories; `uuid` dropped.

### Michael (2026-12-03)

Asked for this epic with the changes a review of the E48 and E49 briefs proposed that day:

- **The deploy check asks nothing but the portal**, and the health answer that covers the builder is a second one, E49's.
- **CI runs on pushes to `dev` too**, and is meant to be required on `main` (he said when on 2026-12-05, below).
- **The order**: the gate, CI, E49's alerting, then upkeep.

On reading the draft:

- **This repo is developed by agents, and its operations are set up for that.** A practice that exists for a team of human developers stays out when all it adds here is a roadblock.

### Michael (2026-12-05)

- **The requests a deploy fails as the old container stops are left alone.** He said yes to trying a retry at the proxy on dev, and once it worked asked whether it was more than the portal needs. It was. The measurement that found the failures ran at ten requests a second; at a request every ten seconds the same window is about one failed request in thirty deploys. The retry asked for a file in the proxy's config that Coolify doesn't write, without which the app answers 503, and for the app's proxy labels to be kept by hand. It came off dev the same day (section 9). The Docker rule says what a deploy can cost and when to look again.
- **The migration rule is a rule in `.claude/rules/prisma.md`, with no script behind it.** The draft had CI refuse a migration that drops, renames, or retypes. Put to him as what an owner would see, he chose the rule alone. Broken, it costs a save that fails in the seconds of a swap and works when tried again, and every query on what changed for as long as a repair takes if the new container then fails to start. Of the 61 migrations so far (counted that day), six drop a column, which already takes two releases, one renames and retypes, and one sets a column `NOT NULL`: too rare for a script and its test to earn their keep.
- **`main` is protected once CI has passed on one real release PR**: a pull request and both jobs required, administrators included, no approval.
- **The upkeep (4.4) comes now**, ahead of E49's alerting.
- **A session merges each of this epic's release PRs** once build, lint, the tests, and the release smoke on dev pass, and stops and tells him when anything fails.

### Agent calls inside scope

- **A rule a session would have to remember is a command or a check.** Whether a deploy landed is an exit code (4.2), and whether the build, the lint, and the tests pass is CI's answer (4.3). A session's own report of either is what this epic stops relying on, and the next session reads the result without being told.
- **`main` is protected by checks, with no approval.** A reviewer is one person checking another, and here an agent opens and merges the PR. The protection stays: CLAUDE.md's "never pushed to directly" is a rule a session follows, GitHub refusing is one it can't break, and a push to `main` deploys production.

- **The Dockerfile's check, not Coolify's own.** It is in the repo, one line serves both apps and Fox's copies, and it is the path the Coolify page records as working.
- **`/healthz` names the commit.** Without it a rolled-back deploy and a finished one look the same from outside. It tells a visitor nothing `main` doesn't: the repo is public.
- **No rate limit on `/healthz`.** Docker calls it from inside the container every few seconds with no client address, so a limit keyed on the address would fail the check that keeps the portal routed. It does no work to protect.
- **The failing-migration test runs from a throwaway branch**, since a failing file committed to `dev` and reverted would break the rule that migrations are append only.
- **The builder's tests join CI.** It is the service that pushes to client repos, and nothing runs its tests today.
- **The window's length comes from retries, not the start period**, because Coolify sleeps the start period on every deploy.

## 7. Open

Nothing.

## 8. Completion report

Shipped in two releases: 5.26.0 (2026-12-05) and 5.27.0 (2026-12-07). No migration in either.

**What is true now**

- **A release that fails to start is rolled back, and the one before it keeps serving.** Both portal apps deploy through the `HEALTHCHECK` in `apps/portal/Dockerfile`, which asks `/healthz`. Proved on dev with a migration made to fail and with a server that could not answer, with no request failed either time. `scripts/deploy-landed.sh <dev|prod>` says by its exit code whether a deploy landed.
- **GitHub runs the build, the lint, and every test** on each push to `dev` and each pull request to `main` (`.github/workflows/ci.yml`, jobs `portal` and `builder`). A run takes about three minutes. The builder's tests run somewhere for the first time.
- **`main` takes only a pull request whose two checks passed**, from administrators too, with no approval. A session can no longer release past a red check or push to `main`.
- **The portal runs Node 24.** With it: Vitest 5, Prisma 7.10.1, `js-yaml` and `cross-spawn` past their advisories, and `uuid` gone. The dev image, the production image, and CI follow one Dockerfile line each.

**What changed from the first draft**

- **The migration rule is a rule, with no CI check** (Michael, 2026-12-05): too rare a mistake for a script and its test.
- **The upkeep came ahead of E49** (Michael, 2026-12-05).
- **A retry at the proxy was tried on dev and taken off the same day.** It worked, and it was more than this traffic needs (section 6, 2026-12-05).
- **The lockfile fixes were `npm update`**, since `npm audit fix` stops on npm 10.8.2 and moves everything on npm 11.

**Left as it is, and where an agent finds it**

- **A deploy that lands can fail a request as the old container stops**: about one request in thirty deploys at a request every ten seconds. `.claude/rules/docker.md`, "Deployed apps".
- **`effect` 3.20.0, one high advisory**, pinned by `@prisma/config` until Prisma 8. `.claude/rules/prisma.md`, "Prisma 7".
- **npm 12 skips install scripts**, and the start script needs one of them. Nothing here runs npm 12 yet. `.claude/rules/docker.md`, "After a change in dev".
- **CI's Node shares the image's major, not its patch.** A Node change is run in the rebuilt dev image before the push. Same place.
- **While GitHub Actions is down, no release can be merged.** It happened the evening `main` was protected. CLAUDE.md, Release, step 7.
- **Whether a failed deploy's mail reaches Michael** is E49's.

**Not done**

- **A submission email through the real mail server from a Node 24 deploy.** It spends the shared daily quota, so it is Michael's call. The same code sent one from the Node 24 dev container to a local stand-in over STARTTLS with a password login, and sign-in and the claim picture were checked on dev and on production.

**What it took that the plan didn't expect**

- **Two things outside the repo held it for two days**: the workstation's GitHub sign-in lacked the `workflow` scope, and Docker Desktop's containers had no internet.
- **Node 24.23.0's time zone data moved Vancouver**, which failed one test in the image and nowhere else. The test was wrong, not the list.
- **Two deploys failed during the gate's proof** because the measuring loop overloaded the name resolver both machines use (2026-12-04).
- **GitHub Actions went down minutes after `main` was protected**, which held the last proof.

## 9. Progress log

- 2026-12-03: Drafted from the ROADMAP's brief after its claims were checked. Read that day: both portal apps' health settings from Coolify's API (off, no adopted check); Coolify 4.7.5's deploy job and `Application` model in the `coolify` container on Webber (the adoption rule, the wait, the rollback); Traefik's Docker provider source and `coolify-proxy`'s flags; the dev portal container's start times, its `SOURCE_COMMIT`, its `wget`, and its Node version; GitHub's API for the repo (public, Actions on, `main` unprotected); `npm audit` and `npm view` for the versions in 4.4; the portal's code for `/healthz` (none), request hooks (none), and `uuid` imports (none). Not measured: the requests a deploy drops today (4.2's first step).
- 2026-12-03, later: Revised on Michael's direction that the repo is developed by agents (section 6). The draft held no approval or review step to take out. The deploy confirmation became a command, the migration rule gained a check, and `main`'s protection says it needs no approval. Read for it: Coolify 4.7.5 sends a notification on a failed deployment (`handleFailedDeployment` in its deploy job), by email on Webber, with its Pushover, Telegram, Slack, Discord, and webhook channels off (its settings tables).
- 2026-12-04: Built 4.1 and 4.2. `src/app/healthz/route.ts` with its test (each test fails with its guard removed), with `.claude/rules/public-api.md` and `SOURCE_COMMIT` in `.claude/rules/env.md`. The `HEALTHCHECK` in `apps/portal/Dockerfile`: interval 5 seconds, timeout 3, start period 10, 24 retries, so a window of 130 seconds. `scripts/deploy-landed.sh`, tried against a stand-in for each outcome: the target, a later commit, behind with nothing watched in between, behind with a portal change, no `/healthz`, a null commit, a bad environment, an unknown commit. On a local build of the image against an empty database: every migration applied and the server answering in 2 seconds, `healthy` at the first probe (5 seconds), `/healthz` naming the `SOURCE_COMMIT` it was given. With a database it could not sign in to: `unhealthy` within 2 seconds, and again on every restart. Lint and the suite pass in the dev container, and the image build is the production build. Not done: the push, the four steps on dev, and the docs of section 10 that say what a failed migration now does (`.claude/rules/prisma.md`, `.claude/rules/docker.md`, `start.sh`'s header, CLAUDE.md's Push and Release steps, the verification checklist, the Coolify page). Those wait for the proof on dev, so that no rule says the portal survives a failed migration before a deploy has shown it.
- 2026-12-04, later: Pushed, and proved on dev.
  - **Before the gate** (a redeploy of dev, one request loop at about two a second): 2 of 598 requests got a 502, about two seconds after the new container started.
  - **The gate's first deploy** (the push): "Using the custom healthcheck from the Dockerfile.", the 10-second start period, `healthy` on the first read, "New container is healthy."; the app shows `custom_healthcheck_found: true` with interval 5, timeout 3, 24 retries, start period 10; `/healthz` named the pushed commit and `scripts/deploy-landed.sh dev` exited 0. No request failed at the start. One of 440 timed out as the old container stopped, which is what led to the measuring below.
  - **A migration made to fail** (a `DO` block that raises): the container exited and restarted every two seconds, Coolify read `starting` at 10 seconds and `unhealthy` at 15, and the deployment was `failed`. Its log holds the container's: `P3018` with the migration's name and the database's error, then `P3009` for each restart. 1,205 requests, none failed. `/healthz` still named the commit from before, and `deploy-landed.sh dev <the branch's commit>` exited 1 naming it. The started row was deleted from `_prisma_migrations`, which then held its 61 rows, none unfinished.
  - **`/healthz` answering 500**: `starting` for 23 reads and `unhealthy` on the 24th, 130 seconds after the start; `failed`, with wget's "server returned error: HTTP/1.1 500" in the log. 2,291 requests, none failed.
  - **What a deploy that lands fails**, measured with one request every tenth of a second, each its own process: with the gate, 3 of 986 and 3 of 458, all as the old container stopped (a 502 at once, or a 504 after 30 seconds), and none at the start. On a control, the same image with the `HEALTHCHECK` taken out, deployed twice from a third throwaway branch: 6 and 7 at the start (every other request a 502 for a little over a second), and 0 and 4 as the old container stopped. During the 30 seconds the proxy held two or three connections in `SYN_SENT` to the stopped container's address (`netstat` in `coolify-proxy`). So the gate ends the failures at the start, and the ones at the stop are Coolify's and Traefik's, with or without it.
  - **Dev afterwards**: on `dev`, `custom_healthcheck_found: true` again (Coolify had set it false for the control's image), `/healthz` naming the pushed commit, `deploy-landed.sh dev` exiting 0, the three branches deleted.
  - **Two deploys failed that were not part of the plan**, at Coolify's `git ls-remote` with "Could not resolve host: github.com", and changed nothing. Both ran while the sampler was looking the name up ten times a second, and this machine's own lookups were timing out then too; the deploy after `curl --resolve` was added went through. The sampler very likely overloaded the resolver both machines use, which is why 4.2 says to pin the address.
  - **A push followed at once by pointing an app at the pushed branch deploys twice**: the webhook arrived after the branch change, so Coolify deployed on it and again on the API call. That is how the control came to be two deploys.
  - Coolify mailed "Deployment failed" for all four failed deployments. Docs written with this entry: `.claude/rules/prisma.md`, `.claude/rules/docker.md`, `start.sh`'s header, CLAUDE.md's Push and Release steps, the verification checklist, and the Coolify page.
- 2026-12-05: A retry at the proxy, tried on dev on Michael's yes and taken off the same day.
  - **What was tried.** On Webber, `connect-retry.yaml` in the proxy's dynamic config: a retry of 8 attempts starting 200 ms apart, and a transport with a 500 ms connect timeout. On the dev app, Coolify's "Readonly labels" off and its own labels, which are Coolify's with the two named and the routers and services under new names with a priority.
  - **On a made-up hostname first**, with one live address, one that refuses and one that never answers: with the two, 12 GETs, 6 POSTs and 3 POSTs of 5 MB all reached the live address; without them 6 of 9 requests got a 502. A route naming a middleware or a transport that doesn't exist answered 503.
  - **Three ordinary deploys of dev**, ten requests a second from outside and ten from Webber, GETs and POSTs: none failed of 1,384 and 1,939. On each the proxy held connections in `SYN_SENT` to the stopped container's address for two to five seconds, and up to five requests in a count answered late, the slowest after 4.9 seconds with a one-second connect timeout and 3.5 with half a second.
  - **Two deploys that changed the labels**, the first sampled from outside only and the second from both. From Webber, none failed of 647 and the slowest took 0.4 seconds: the new routers take every request once their container is healthy, so the stopped one is sent nothing. From outside, 20 requests hung past 40 seconds on the first and 5 on the second, and they were this machine's connection, not dev: the 5 came before the new container had started, cloudflared logged no cancelled request for dev in either run though it logs them for other hosts, and a minute of sampling with no deploy had 10 slow requests from outside against none from Webber.
  - **Taken off** on Michael's decision (section 6). The dev app's labels are Coolify's again with "Readonly labels" on, one deploy put them on the container, and the file was deleted from the proxy once no container named it. Dev afterwards: healthy on `dev` with the gate adopted, both hostnames answering, `deploy-landed.sh dev` exiting 0, and production's two hostnames answering through the proxy. Six deployments that day, all finished, so no mail.
- 2026-12-05, later: Michael's decisions, 4.3 written, and 4.1 and 4.2 released.
  - **Decisions** (section 6): the migration rule stays a rule with no script, `main` is protected after one green release PR, the upkeep comes ahead of E49, and a session merges this epic's release PRs when the checks and the smoke pass. The check on migrations left 4.3, its acceptance line, and the Prisma rule's promise of it.
  - **4.3's workflow** is `.github/workflows/ci.yml`: the `portal` and `builder` jobs, each on the Node its Dockerfile names (read from the file), `actions/checkout` and `actions/setup-node` pinned to commits, a read-only token, no secret. Rehearsed before any push on a clean checkout (`git archive`) with an empty environment and a scratch `postgres:17-alpine`: the install with its check, the contract build, `db:generate`, lint, the build, and the suite passed, as did the builder's typecheck and its 25 tests. No test leaned on the dev container. The rehearsal ran on the workstation's Node 24, since containers there had no internet that day.
  - **The push was refused**: "refusing to allow an OAuth App to create or update workflow `.github/workflows/ci.yml` without `workflow` scope". The commit, with the lines it adds to CLAUDE.md, the tests rule, the builder's README, and the checklist, waits on the branch `epic-48-ci`. Not done: a run on GitHub and its time, the pull request with a failing test, `main`'s protection.
  - **5.26.0** took 4.1 and 4.2 to production with three Editor fixes from other sessions and no migration. The release smoke passed on dev at `f57551cc`. Production's deployment used "the custom healthcheck from the Dockerfile", waited the 10-second start period, read `healthy` on the first try, logged "New container is healthy.", and removed the old container 5 seconds later. `scripts/deploy-landed.sh prod` exited 0, `/healthz` on both hostnames named the merge commit, and both apps read `custom_healthcheck_found: true` with `health_check_enabled: false`.
  - **A push with no watch path in it** (a docs commit, that day): `scripts/deploy-landed.sh dev` exited 0 at once, saying no deploy was coming.
  - **4.4 prepared, not landed.** On the branch `epic-48-upkeep`, on top of `epic-48-ci`, one commit each: `uuid` and its types removed; `js-yaml` to 3.15.2 and 4.3.2 and `cross-spawn` to 7.1.2; Prisma 7.10.1; Node 24 in both Dockerfiles with Vitest 5.1.2 and `@types/node` 24 in the portal and the contract. Checked there on the workstation's Node 24 with a clean install, an empty environment, and a scratch Postgres: lint, `tsc`, the build, the portal's 66 test files and the contract's 3 under Vitest 5.1.2, and the builder's typecheck and tests all pass, with no test changed. The tree after the Prisma commit passed the same checks under Vitest 4. Prisma's release notes from 7.4.0 to 7.10.1 name nothing breaking: the `prisma-client-js` generator with no `output` generates as before, with no warning, and the `pg` adapter stands.
  - **What the preparation turned up**, each now in `.claude/rules/docker.md` on that branch: `npm audit fix` stops on npm 10.8.2 ("Cannot read properties of null (reading 'edgesOut')") and under npm 11 moves Prisma along with everything else, so the two lockfile fixes were `npm update`; an install of Prisma 7.10.1 over the lockfile nested it under `apps/portal/node_modules`, which `hoisted-dependencies.test.ts` refused, and `@types/node` 25 stayed at the root until its lockfile entries were deleted.
  - **`npm audit --omit=dev` on that branch** reports one package, `effect` 3.20.0 (high: a ReDoS in `Schema.TemplateLiteral`). `@prisma/config` pins it exactly and no release of Prisma 7 moves it. It stays: the config loader runs it on this repo's own `prisma.config.ts` at container start, on nothing a visitor or owner sends, and Prisma 8 is outside this epic (section 2).
  - **Not done for 4.4**: anything on `dev`; the dev image rebuilt on Node 24 and its volume reinstalled; the dev deploy with its three checks (a sign-in, the claim page's picture, a submission email); the release.
- 2026-12-07: CI on GitHub, and 4.4 on `dev`. The two things that held them on 2026-12-05 were in place: the workstation's GitHub sign-in has the `workflow` scope, and Docker Desktop's containers reach the internet again.
  - **CI's first runs.** The workflow went to `dev` and passed on its first run: `portal` in 2 minutes 51 seconds, `builder` in 34 seconds. The push after it took the same. No test was changed or skipped for it.
  - **`uuid`, the two lockfile fixes, and Prisma 7.10.1** went to `dev` together. Before the push, in the dev container on Node 20 with the volume reinstalled: every optional package present, lint, the portal's 588 tests and the contract's 54. CI passed, dev deployed it through the gate, and `scripts/deploy-landed.sh dev` exited 0.
  - **Node 24 with Vitest 5.** The dev image was rebuilt (Node 24.23.0, npm 11.21.3) and its volume reinstalled with the Docker rule's recipe. Lint, `tsc`, the portal's 588 tests and the contract's 54 pass there.
  - **One test failed on the first run, and it was the test.** Node 24.23.0 carries time zone data 2026e, in which Vancouver keeps GMT-7 all year. The test of the Account page's zone list expected Vancouver beside Los Angeles on a winter day. It had passed on the workstation's Node 24.13.1, whose data is 2025c, which is why the preparation on 2026-12-05 missed it. It now reads Palau and Tokyo, which keep one offset all year and whose zone names sort the other way round from their places, and it fails with the sort by place taken out. The list itself was right throughout.
  - **npm 11 ends the install with a notice** that five packages' install scripts are not covered by `allowScripts` (`bcrypt`, `esbuild`, `prisma`, `@prisma/engines`, `unrs-resolver`). They ran. npm 12 skips them, and `@prisma/engines`' script is what downloads the schema engine `start.sh` migrates with. Both were tried in the Node 24 image that day, and the Docker rule says what the change that brings npm 12 does first.
  - **A submission email on Node 24**, from the dev container to a local stand-in for the mail server, over STARTTLS with a password login: accepted, with the sender, the reply-to, and both bodies as before. Not done: a send through the real mail server from the deployed dev, which spends the shared daily quota and is Michael's call.
- 2026-12-07, later: 5.27.0 released and `main` protected; the proof of the protection waits on GitHub.
  - **Dev on Node 24.** CI passed on the push, dev deployed it through the gate, and `scripts/deploy-landed.sh dev` exited 0. The dev app's container answers `v24.23.0`, its start log shows the migrate step finding nothing to apply, and the claim page's picture, asked for through Webber's proxy on both hostnames, is a JPEG both times. The release smoke passed, which signs up and signs in.
  - **5.27.0.** Ten commits, all this epic's, no migration. Two Editor fixes from other sessions sat unpushed on the workstation's `dev` and were left out. The pull request's two checks passed (`portal` in 2 minutes 27 seconds, `builder` in 42), the smoke passed on the deployed release commit, and the merge named that commit. Production's deployment read `healthy` on the first try and logged "New container is healthy."; `scripts/deploy-landed.sh prod` exited 0, both hostnames' `/healthz` name the merge commit, the container answers `v24.23.0`, and the claim picture is a JPEG on both.
  - **CI's runner had Node 24.22.3** while the image had 24.23.0: the workflow follows the Dockerfile's major. The Docker rule now says a Node change is run in the rebuilt dev image before the push.
  - **`main` protected** through GitHub's API once that pull request was merged: a pull request required with no approval, the checks `portal` and `builder` from GitHub Actions, administrators included, no force push, no deletion. Read back the same.
  - **The proof is half seen.** A pull request to `main` from a throwaway branch with one failing test reads `BLOCKED`, which is the protection refusing a pull request whose checks have not passed. Its failed check is not seen: no run started for it, for the push that put `main`'s merge on `dev`, or for the next docs push, whose run then sat queued. GitHub's status page called it a major outage of Actions at 19:29 UTC. A rerun of the release commit's green push run, made to tell a dropped event from an outage, ended in "startup failure" with GitHub's "An unexpected error has occurred", so that run now reads failed on its second attempt; its first passed, and the pull request's own run is untouched.
  - **What the outage shows about the protection**: while Actions is down no release can be merged, by anyone. CLAUDE.md says a release waits and that lifting the protection is Michael's call.
  - **Docs with this entry**: CLAUDE.md (`main`'s rule is GitHub's, and a release waits for its checks), the Prisma rule (the advisory that stays), the Docker rule (a Node change), the ROADMAP's pointer.
- 2026-12-07: the proof seen, and the epic closed.
  - **The pull request with a failing test.** GitHub called its outage mitigated at 19:58 UTC. The events sent during it never produced a run, so an empty commit went to the branch. That run failed in `portal`'s Test step on `src/lib/ci-proof.test.ts > fails on purpose` (1 failed, 588 passed) with `builder` green, `gh pr checks 76` showed the failed check, and `gh pr view 76 --json mergeStateStatus` read `BLOCKED`. The pull request was closed unmerged and the branch deleted. Nobody tried the merge or a push to `main`: the settings read back from GitHub and the blocked state are the evidence.
  - **What the outage left behind.** CI passed on the docs push made as it ended. Two runs on `dev` are stuck as `queued` and GitHub refuses to cancel either: the push run for a docs commit made during the outage, and the rerun of the release commit's push run described above. Neither is a required check on anything open.
  - **Closed**: this doc to the Epic Archive, its line out of `docs/epics/README.md`, and its brief and its item out of the ROADMAP, where E49's three mentions of it now say what they mean.

## 10. Docs this makes stale

Each lands with the change that causes it, never in a later pass.

**This repo**

Everything this epic made stale is written, each with its change (the progress log names them).

**Nextcloud (Engineering collective)**

- **Platforms/Coolify**: "Deployed apps" says both portal apps are gated (written 2026-12-05). Nothing is left to change there.
