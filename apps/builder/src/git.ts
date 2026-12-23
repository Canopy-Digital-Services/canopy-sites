import { access, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Log, run, StepError } from "./run.ts";
import { AppAccessError, appConfig, repoToken } from "./github-app.ts";

const GITHUB_REPO = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;
export const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;

export interface RepoRef {
  /** What git clones from: a GitHub remote, or a local path in development. */
  remote: string;
  branch: string;
  /** A repo-scoped GitHub token for this site. */
  token?: string;
}

/**
 * Turns the Site row's repo URL into a git remote and the token that reaches
 * it. Only GitHub repos are accepted in production; local paths only with
 * BUILDER_ALLOW_LOCAL_REPOS=1 (development, against a bare repo on disk).
 *
 * The token is the Canopy Sites GitHub App's, limited to this repo
 * (github-app.ts), whichever org or account owns it. A per-site fine-grained
 * token in GIT_TOKEN_<SLUG> is the fallback while sites move to the App, and
 * goes once none needs it.
 */
export async function resolveRepo(slug: string, repoUrl: string, branch: string): Promise<RepoRef> {
  if (!BRANCH.test(branch) || branch.includes("..")) throw new StepError(`"${branch}" is not a branch name the builder accepts`);
  const gh = GITHUB_REPO.exec(repoUrl);
  if (gh) {
    const remote = `https://github.com/${gh[1]}/${gh[2]}.git`;
    const envName = `GIT_TOKEN_${slug.toUpperCase().replace(/-/g, "_")}`;
    const pat = process.env[envName];
    try {
      const app = appConfig();
      if (app) return { remote, branch, token: await repoToken(app, gh[1], gh[2]) };
    } catch (err) {
      if (!(err instanceof AppAccessError) || !pat) throw new StepError((err as Error).message);
      console.warn(JSON.stringify({ event: "github_app_fallback", slug, message: err.message }));
    }
    if (pat) return { remote, branch, token: pat };
    throw new StepError(`No access to ${gh[1]}/${gh[2]}: install the Canopy Sites GitHub App on it`);
  }
  if (process.env.BUILDER_ALLOW_LOCAL_REPOS === "1" && path.isAbsolute(repoUrl) && !repoUrl.includes("..")) {
    return { remote: repoUrl, branch };
  }
  throw new StepError(`"${repoUrl}" is not a GitHub repository URL (https://github.com/owner/repo)`);
}

/**
 * A site's clone: git's own directory kept apart from the working tree, so
 * nothing written into the tree can change what git reads or runs. Every git
 * command names both, and no `.git` is left in the tree.
 */
export interface Clone {
  gitDir: string;
  workTree: string;
}

export function gitEnv(ref: RepoRef, clone?: Clone): Record<string, string> {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    HOME: process.env.HOME ?? "/tmp",
    GIT_TERMINAL_PROMPT: "0",
  };
  // Config through the environment: the token never appears in argv, in the
  // remote URL, in git's config file, or in a log line. Hooks and fsmonitor
  // are off. (Ownership checks are off in the image's system config.)
  const config: Array<[string, string]> = [
    ["core.hooksPath", "/dev/null"],
    ["core.fsmonitor", "false"],
  ];
  if (ref.token) {
    config.push(["http.https://github.com/.extraheader", `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${ref.token}`).toString("base64")}`]);
  }
  env.GIT_CONFIG_COUNT = String(config.length);
  config.forEach(([key, value], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = key;
    env[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  if (clone) {
    env.GIT_DIR = clone.gitDir;
    env.GIT_WORK_TREE = clone.workTree;
  }
  return env;
}

export function git(repoDir: string, env: Record<string, string>, args: string[], log?: Log) {
  return run("git", args, { cwd: repoDir, env, log, timeoutMs: 120_000 });
}

/** Where a staging build's branch is fetched to: a ref of its own, so what the clone holds of the site's branch never moves with it. */
const STAGING_REF = "refs/canopy/staging";

/**
 * Makes the working clone match the remote branch exactly, discarding any
 * leftover edits. Ignored files (node_modules) survive, which is what keeps
 * repeat builds fast.
 *
 * `aside` is for a branch that isn't the one the site publishes from (a
 * staging build): the tree is put at its tip, detached, and `origin/<branch>`
 * and the local branches stay as they were for the next content read,
 * preview, or publish.
 */
export async function syncClone(clone: Clone, ref: RepoRef, env: Record<string, string>, log: Log, opts: { aside?: boolean } = {}): Promise<string> {
  const parent = path.dirname(clone.workTree);
  await mkdir(parent, { recursive: true });
  const fresh = !(await access(path.join(clone.gitDir, "HEAD")).then(
    () => true,
    () => false,
  ));
  if (fresh) {
    // Also replaces a clone from before git's directory moved out of the tree.
    await rm(clone.workTree, { recursive: true, force: true });
    await rm(clone.gitDir, { recursive: true, force: true });
    const { GIT_DIR: _dir, GIT_WORK_TREE: _tree, ...cloneEnv } = env;
    await git(parent, cloneEnv, ["clone", "--separate-git-dir", clone.gitDir, "--branch", ref.branch, "--single-branch", ref.remote, clone.workTree], log);
    await rm(path.join(clone.workTree, ".git"), { force: true });
  } else {
    const tip = opts.aside ? STAGING_REF : `refs/remotes/origin/${ref.branch}`;
    await git(clone.workTree, env, ["remote", "set-url", "origin", ref.remote]);
    await git(clone.workTree, env, ["fetch", "--prune", "origin", `+refs/heads/${ref.branch}:${tip}`], log);
    // --force: edits left by a job that was cut off would stop a move to another branch's files.
    await git(clone.workTree, env, ["checkout", "-q", "--force", ...(opts.aside ? ["--detach"] : ["-B", ref.branch]), tip], log);
    await git(clone.workTree, env, ["reset", "-q", "--hard", tip], log);
    await git(clone.workTree, env, ["clean", "-q", "-fd"], log);
  }
  return (await git(clone.workTree, env, ["rev-parse", "HEAD"])).trim();
}

/** Updates refs/remotes/origin/<branch> from the remote, leaving the working tree alone. */
export async function fetchBranch(repoDir: string, ref: RepoRef, env: Record<string, string>) {
  await git(repoDir, env, ["remote", "set-url", "origin", ref.remote]);
  await git(repoDir, env, ["fetch", "--prune", "origin", `+refs/heads/${ref.branch}:refs/remotes/origin/${ref.branch}`]);
}

/**
 * A file's text at a commit, or null when the commit has no such file. Reads
 * git's objects, never the working tree, so it is safe while a build edits it.
 */
export async function showFile(repoDir: string, env: Record<string, string>, commit: string, file: string): Promise<string | null> {
  const present = await git(repoDir, env, ["cat-file", "-e", `${commit}:${file}`]).then(
    () => true,
    () => false,
  );
  return present ? git(repoDir, env, ["show", `${commit}:${file}`]) : null;
}

/**
 * A file's bytes at a commit, or null when the commit has no such file or it
 * is over `max` bytes. For what isn't text, which `showFile` would garble.
 */
export async function showBytes(repoDir: string, env: Record<string, string>, commit: string, file: string, max: number): Promise<Buffer | null> {
  const size = await git(repoDir, env, ["cat-file", "-s", `${commit}:${file}`]).then(Number, () => NaN);
  if (!(size <= max)) return null;
  const chunks: Buffer[] = [];
  // "blob", so a folder that has an image's name isn't answered with its listing.
  const read = run("git", ["cat-file", "blob", `${commit}:${file}`], { cwd: repoDir, env, timeoutMs: 120_000, stdout: (chunk) => chunks.push(chunk) });
  return read.then(
    () => Buffer.concat(chunks),
    () => null,
  );
}

/** Leaves the working tree exactly at HEAD again after a build's edits. */
export async function resetTree(repoDir: string, env: Record<string, string>) {
  await git(repoDir, env, ["reset", "-q", "--hard", "HEAD"]);
  await git(repoDir, env, ["clean", "-q", "-fd"]);
}
