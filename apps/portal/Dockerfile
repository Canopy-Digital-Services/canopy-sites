# syntax=docker/dockerfile:1
# Build context is the repo root (npm workspaces):
#   docker build -f apps/portal/Dockerfile .

FROM node:24-alpine AS base

# Install dependencies only when needed
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Workspace manifests only, so the install layer caches until a manifest changes
COPY package.json package-lock.json ./
COPY apps/portal/package.json ./apps/portal/
COPY apps/builder/package.json ./apps/builder/
COPY packages/site-contract/package.json ./packages/site-contract/
COPY apps/portal/scripts/check-optional-packages.mjs ./apps/portal/scripts/

# npm exits 0 after an optional package fails to install, and every binary
# built for the platform is one (Next's compiler, Tailwind's, esbuild, sharp).
# Alone, that install is a layer Docker caches as good, and every retry builds
# on it and fails the same way. The check runs in this RUN so the layer fails
# instead, and a retry installs again.
RUN npm ci && node apps/portal/scripts/check-optional-packages.mjs

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Workspace packages the portal imports ship compiled (exports point at dist/)
RUN npm run build -w @canopy/site-contract
WORKDIR /app/apps/portal

# Build embed script first (uses the workspace's node_modules)
RUN npm run embed:build

# Generate Prisma Client
RUN npx prisma generate

# Build Next.js app
# NEXT_PUBLIC_* vars must be set at build time
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL

# Next salts every server action's id with this key. Left unset, each build
# makes a new key, so a page left open across a deploy can no longer call the
# server: its saves fail until it is reloaded. Set as a build arg, the same
# key every build, an action keeps its id for as long as its file and name
# don't change. Base64 of 32 random bytes; one key per environment.
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY

RUN NEXT_SERVER_ACTIONS_ENCRYPTION_KEY="$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY" npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Standalone output mirrors the workspace layout: server.js lands in apps/portal/
COPY --from=builder /app/apps/portal/.next/standalone ./
COPY --from=builder /app/apps/portal/.next/static ./apps/portal/.next/static
COPY --from=builder /app/apps/portal/public ./apps/portal/public
COPY --from=builder /app/apps/portal/prisma ./apps/portal/prisma
COPY --from=builder /app/apps/portal/prisma.config.ts ./apps/portal/prisma.config.ts

# The full node_modules: start.sh runs the Prisma CLI and its engines from here,
# with prisma/ and prisma.config.ts above, before the app starts.
COPY --from=deps /app/node_modules ./node_modules
# Workspace packages, which node_modules links to (built in the builder stage)
COPY --from=builder /app/packages/site-contract ./packages/site-contract

# Entrypoint + post-migration backfills
COPY apps/portal/scripts ./apps/portal/scripts
RUN chmod +x ./apps/portal/scripts/start.sh

# Welcome videos (MEDIA_DIR, ROADMAP E39). Each app mounts a Coolify volume
# here, and a new volume takes this directory's owner when first mounted, so
# the app, which runs as nextjs, can write to it.
RUN mkdir -p /app/media && chown nextjs:nodejs /app/media

USER nextjs
WORKDIR /app/apps/portal

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# The deploy gate. Coolify adopts this check when its own is off for the app
# (switched on, its own replaces this one), starts the new container beside
# the old one, and swaps only once the check passes. A container that never
# passes is stopped and the old one keeps serving. /healthz asks nothing but
# the server; src/app/healthz/route.ts says why.
#
# The window is start-period + retries x interval: 130 seconds. It has to
# cover a start that migrates, because a container still migrating when the
# window ends is stopped mid-migration, and every later start then stops at
# P3009 until the database is repaired (.claude/rules/prisma.md, "When a
# migration fails on deploy"). A migration expected to run longer raises
# --retries in the release that carries it. The length comes from retries and
# not the start period because Coolify sleeps the whole start period on every
# deploy.
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=24 CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || exit 1

CMD ["./scripts/start.sh"]
