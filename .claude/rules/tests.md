---
paths:
  - "apps/portal/**/*.test.ts"
  - "apps/portal/test/**"
  - "apps/portal/vitest.config.mts"
  - ".github/workflows/**"
---

# Tests

`npm test` runs Vitest in `apps/portal` (config `vitest.config.mts`). `*.test.ts` beside the code are unit tests with no database or network. `*.db.test.ts` run against a `*_test` database that `test/db-global-setup.ts` creates and migrates with `prisma migrate deploy`; `test/db.ts` has `resetDatabase` and factories, and every helper refuses a database whose name does not end in `_test`. Run tests in the container (`docker exec canopy-portal npm test`), where the Postgres host resolves. CI (`.github/workflows/ci.yml`) runs the same suite on GitHub against a Postgres service, on every push to `dev` and every pull request to `main`, with the contract's tests and the builder's. It has no `.env`, no dev database, and none of the container's host names, so a test that passes in the container and fails there leaned on one of them: fix the test, never skip it. Never mock Prisma: the bugs worth catching are in queries, constraints, and cascades. What must have a test: session and sign-in decisions, account resolution and membership, entitlements, deletion cascades, and every guardrail in the tool layer. A bug fix in those areas lands with the test that reproduces it. Vitest 5 clears every mock's recorded calls before each test (`clearMocks` is on by default), so a test never asserts on a call made in `beforeAll`, in a setup file, or at a module's top level: make the call inside the test or in `beforeEach`.
