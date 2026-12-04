#!/usr/bin/env bash
# Says whether a deploy landed.
#
#   scripts/deploy-landed.sh <dev|prod> [commit]
#
# Exits 0 when the environment's /healthz names the target commit, or a commit
# that contains it, and non-zero when the wait runs out. A deploy that fails
# is quiet: the release before it keeps serving and nothing looks wrong. So
# this exit code is the proof that a push is live, and nothing else is.
#
# The target defaults to the tip of the environment's branch on origin. When
# nothing between the serving commit and the target touches a path Coolify
# watches, no deploy is coming, and it exits 0 at once.
#
# DEPLOY_LANDED_WAIT is the wait in seconds (default 900: the queue, a build,
# and the health check's window). DEPLOY_LANDED_URL replaces the address, for
# trying the script against a stand-in.
set -euo pipefail

usage() {
  echo "usage: scripts/deploy-landed.sh <dev|prod> [commit]" >&2
  exit 2
}

[ $# -ge 1 ] && [ $# -le 2 ] || usage
case "$1" in
  dev)
    url=https://forms-dev.canopyds.com/healthz
    branch=dev
    ;;
  prod)
    url=https://forms.canopyds.com/healthz
    branch=main
    ;;
  *) usage ;;
esac
url=${DEPLOY_LANDED_URL:-$url}
wait_seconds=${DEPLOY_LANDED_WAIT:-900}

# The paths Coolify watches on both portal apps (CLAUDE.md, Environments).
watch_paths=(apps/portal packages/site-contract package.json package-lock.json)

cd "$(git rev-parse --show-toplevel)"
git fetch --quiet origin "$branch"

wanted=${2:-origin/$branch}
if ! target=$(git rev-parse --verify --quiet "$wanted^{commit}"); then
  echo "deploy-landed: no such commit: $wanted" >&2
  exit 2
fi

# The commit /healthz names, or nothing: the address doesn't answer, the
# release serving has no /healthz, or its container has no commit to name.
serving() {
  curl --silent --fail --max-time 10 "$url" 2>/dev/null |
    sed -n 's/.*"commit":"\([0-9a-f]\{40\}\)".*/\1/p'
}

known() {
  git cat-file -e "$1^{commit}" 2>/dev/null
}

deadline=$(($(date +%s) + wait_seconds))
last=""
while :; do
  now=$(serving || true)
  if [ -n "$now" ]; then
    last=$now
    # A commit this clone hasn't seen was pushed by someone else since.
    known "$now" || git fetch --quiet origin || true
    if known "$now"; then
      if git merge-base --is-ancestor "$target" "$now"; then
        echo "deploy-landed: $1 is serving ${now:0:8}, which has ${target:0:8}"
        exit 0
      fi
      if git merge-base --is-ancestor "$now" "$target" &&
        git diff --quiet "$now" "$target" -- "${watch_paths[@]}"; then
        echo "deploy-landed: $1 is serving ${now:0:8}, and nothing from there to ${target:0:8} touches a watched path, so no deploy is coming"
        exit 0
      fi
    fi
  fi
  [ "$(date +%s)" -lt "$deadline" ] || break
  sleep 10
done

last=${last:0:8}
echo "deploy-landed: $1 did not reach ${target:0:8} in ${wait_seconds}s. Serving: ${last:-nothing /healthz names}" >&2
exit 1
