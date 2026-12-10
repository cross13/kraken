import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import path, { isAbsolute } from 'node:path';
import type { BranchCommit, BranchDiff, BranchFile, BranchSummary, CheckpointRestore, FileDiff, PrCheckout, PrFile, WorkspaceSearch } from './shared/types.js';

export interface GitStatus {
  isRepo: boolean;
  branch: string | null;
  hasChanges: boolean;
  staged: number;
  unstaged: number;
  untracked: number;
  ahead: number;
  behind: number;
  upstream: string | null;
  hasOrigin: boolean;
  error?: string;
}

export interface GitOpResult {
  ok: boolean;
  error?: string;
  output: string;
}

function git(cwd: string, args: string[], timeoutMs = 15000) {
  return spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
  });
}

const real = (p: string): string => {
  try {
    return realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/**
 * The top level of the repository `cwd` sits in, or `null` outside one.
 * `--is-inside-work-tree` answers "somewhere under a repo"; this answers
 * "which one", which is what decides whether a path handed to git means what
 * the caller thinks it means.
 */
export function gitTopLevel(cwd: string): string | null {
  if (!cwd || !existsSync(cwd)) return null;
  const res = git(cwd, ['rev-parse', '--show-toplevel']);
  const top = res.status === 0 ? res.stdout.trim() : '';
  return top ? real(top) : null;
}

/** `cwd` is itself the root of a repository — not merely a folder inside one. */
export function gitIsRepoRoot(cwd: string): boolean {
  const top = gitTopLevel(cwd);
  return !!top && top === real(cwd);
}

/**
 * Repositories directly inside `dir` (two levels deep, dot-folders and
 * `node_modules` skipped). A folder that holds repositories is a container:
 * `git init` there would turn every one of them into an embedded gitlink.
 */
export function gitChildRepos(dir: string, depth = 2): string[] {
  const found: string[] = [];
  const walk = (d: string, left: number) => {
    let names: string[] = [];
    try {
      names = readdirSync(d);
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith('.') || name === 'node_modules') continue;
      const child = path.join(d, name);
      try {
        if (!statSync(child).isDirectory()) continue;
      } catch {
        continue;
      }
      if (existsSync(path.join(child, '.git'))) found.push(child);
      else if (left > 1) walk(child, left - 1);
    }
  };
  walk(dir, depth);
  return found;
}

function emptyStatus(): GitStatus {
  return {
    isRepo: false,
    branch: null,
    hasChanges: false,
    staged: 0,
    unstaged: 0,
    untracked: 0,
    ahead: 0,
    behind: 0,
    upstream: null,
    hasOrigin: false,
  };
}

/** Per-file line counts and status for a diff range — what a file list shows. */
function diffFiles(cwd: string, range: string[]): { files: BranchFile[]; added: number; deleted: number } {
  const numstat = git(cwd, ['diff', '--numstat', ...range]);
  const namestat = git(cwd, ['diff', '--name-status', ...range]);
  const statusByPath = new Map<string, string>();
  for (const line of namestat.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [code, ...rest] = line.split('\t');
    // Renames come through as `R100\told\tnew`; key on the destination.
    statusByPath.set(rest[rest.length - 1], (code ?? '').charAt(0));
  }

  const files: BranchFile[] = [];
  let added = 0;
  let deleted = 0;
  for (const line of numstat.stdout.split('\n')) {
    if (!line.trim()) continue;
    const [a, d, ...rest] = line.split('\t');
    let p = rest[rest.length - 1];
    if (p?.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1);
    const binary = a === '-' || d === '-';
    const na = binary ? 0 : Number(a) || 0;
    const nd = binary ? 0 : Number(d) || 0;
    added += na;
    deleted += nd;
    files.push({ path: p, status: statusByPath.get(p) ?? 'M', added: na, deleted: nd, binary });
  }
  return { files, added, deleted };
}

export function gitStatus(cwd: string): GitStatus {
  if (!cwd || !existsSync(cwd)) return emptyStatus();
  const isRepo = git(cwd, ['rev-parse', '--is-inside-work-tree']);
  if (isRepo.status !== 0) return emptyStatus();

  const branch =
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim() || null;

  const upstreamRes = git(cwd, [
    'rev-parse',
    '--abbrev-ref',
    '--symbolic-full-name',
    '@{u}',
  ]);
  const upstream = upstreamRes.status === 0 ? upstreamRes.stdout.trim() : null;

  let ahead = 0;
  let behind = 0;
  if (upstream && branch) {
    const lc = git(cwd, [
      'rev-list',
      '--left-right',
      '--count',
      `${branch}...${upstream}`,
    ]).stdout.trim();
    const [a, b] = lc.split('\t').map((n) => parseInt(n, 10) || 0);
    ahead = a;
    behind = b;
  }

  let staged = 0;
  let unstaged = 0;
  let untracked = 0;
  const status = git(cwd, ['status', '--porcelain']).stdout;
  for (const line of status.split('\n').filter(Boolean)) {
    const code = line.slice(0, 2);
    if (code === '??') untracked++;
    else {
      if (code[0] !== ' ') staged++;
      if (code[1] !== ' ') unstaged++;
    }
  }

  const remotes = git(cwd, ['remote']).stdout
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    isRepo: true,
    branch,
    hasChanges: staged + unstaged + untracked > 0,
    staged,
    unstaged,
    untracked,
    ahead,
    behind,
    upstream,
    hasOrigin: remotes.includes('origin'),
  };
}

export interface ChangedFile {
  path: string;
  /** two-char porcelain code (e.g. " M", "M ", "??", "MM") */
  status: string;
  /** has changes staged in the index */
  staged: boolean;
  /** has changes in the working tree not yet staged */
  unstaged: boolean;
  untracked: boolean;
  /** lines added / deleted against HEAD; absent for untracked and binary files */
  added?: number;
  deleted?: number;
  /**
   * last-modified time (ms). Line counts alone cannot tell that a file moved —
   * an edit that swaps one line for another leaves `+n −n` exactly as it was —
   * so open diff and file tabs re-read on this.
   */
  mtime?: number;
}

export interface ChangesResult {
  ok: boolean;
  files: ChangedFile[];
  /** HEAD's commit time (ISO) — what a change in the working tree must be newer than */
  headAt?: string;
  error?: string;
}

/** Parse `git status --porcelain` into per-file staged/unstaged flags. */
export function gitListChanges(cwd: string): ChangesResult {
  if (!cwd || !existsSync(cwd)) return { ok: false, files: [] };
  if (git(cwd, ['rev-parse', '--is-inside-work-tree']).status !== 0) {
    return { ok: false, files: [], error: 'Not a git repository.' };
  }
  const res = git(cwd, ['status', '--porcelain']);
  if (res.status !== 0) {
    return { ok: false, files: [], error: res.stderr.trim() };
  }
  const files: ChangedFile[] = [];
  for (const line of res.stdout.split('\n')) {
    if (!line) continue;
    const code = line.slice(0, 2);
    const x = code[0];
    const y = code[1];
    let p = line.slice(3);
    // Renames/copies render as "old -> new"; track the destination path.
    const arrow = p.indexOf(' -> ');
    if (arrow !== -1) p = p.slice(arrow + 4);
    // Strip surrounding quotes git adds for paths with special chars.
    if (p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1);
    const untracked = code === '??';
    files.push({
      path: p,
      status: code,
      staged: !untracked && x !== ' ',
      unstaged: untracked || y !== ' ',
      untracked,
    });
  }
  // Line counts against HEAD (staged + unstaged together) — what the Changes
  // list shows beside each file. Binary files report `-` and stay uncounted.
  const numstat = git(cwd, ['diff', 'HEAD', '--numstat']);
  if (numstat.status === 0) {
    const counts = new Map<string, { added: number; deleted: number }>();
    for (const line of numstat.stdout.split('\n')) {
      const [a, d, ...rest] = line.split('\t');
      if (!rest.length || a === '-' || d === '-') continue;
      counts.set(rest[rest.length - 1], { added: Number(a) || 0, deleted: Number(d) || 0 });
    }
    for (const f of files) {
      const c = counts.get(f.path);
      if (c) Object.assign(f, c);
    }
  }
  for (const f of files) {
    try {
      f.mtime = Math.round(statSync(path.join(cwd, f.path)).mtimeMs);
    } catch {
      // deleted, or a path git quoted — no mtime, the counts still apply
    }
  }
  const head = git(cwd, ['log', '-1', '--format=%cI']);
  const headAt = head.status === 0 ? head.stdout.trim() || undefined : undefined;
  return { ok: true, files, headAt };
}

// ---------- One file against HEAD ----------

/** Past this a single file's patch is cut — the diff editor says so. */
const WORKTREE_PATCH_CAP = 400_000;

/**
 * The working-tree diff of ONE file against HEAD — what the diff editor shows.
 * Staged and unstaged changes together, because the question it answers is
 * "what changed in this file since the last commit", not "what is in the index".
 * An untracked file has no HEAD side, so it is diffed against /dev/null.
 * `relPath` is relative to the repository; anything that escapes it is refused.
 */
export function gitFileDiff(cwd: string, relPath: string): FileDiff {
  const fail = (error: string): FileDiff => ({
    ok: false,
    path: relPath,
    status: 'M',
    patch: '',
    added: 0,
    deleted: 0,
    binary: false,
    truncated: false,
    error,
  });
  if (!cwd || !existsSync(cwd)) return fail('No workspace.');
  if (!relPath || isAbsolute(relPath) || relPath.split(/[\\/]/).includes('..')) {
    return fail('Path must be inside the repository.');
  }
  if (git(cwd, ['rev-parse', '--is-inside-work-tree']).status !== 0) {
    return fail('Not a git repository.');
  }
  const porcelain = git(cwd, ['status', '--porcelain', '--', relPath]).stdout;
  const code = porcelain.slice(0, 2);
  const untracked = code === '??';
  const hasHead = git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD']).status === 0;

  // `--no-index` exits 1 when the files differ, which is the expected case.
  const res = untracked
    ? git(cwd, ['diff', '--no-color', '--no-index', '--', '/dev/null', relPath])
    : git(cwd, ['diff', '--no-color', ...(hasHead ? ['HEAD'] : ['--cached']), '--', relPath]);
  if (res.error || (res.status !== 0 && !(untracked && res.status === 1))) {
    return fail((res.stderr || String(res.error ?? '')).trim() || 'git diff failed');
  }

  const full = res.stdout;
  const binary = /^Binary files .* differ$/m.test(full) || full.includes('GIT binary patch');
  // Keep only the hunks: the `diff --git` / `index` / `---` / `+++` header is
  // noise in an editor that already names the file in its tab.
  const at = full.indexOf('\n@@');
  let patch = binary || at === -1 ? '' : full.slice(at + 1);
  const truncated = patch.length > WORKTREE_PATCH_CAP;
  if (truncated) patch = patch.slice(0, patch.lastIndexOf('\n', WORKTREE_PATCH_CAP));

  let added = 0;
  let deleted = 0;
  for (const l of patch.split('\n')) {
    if (l.startsWith('+')) added++;
    else if (l.startsWith('-')) deleted++;
  }
  const status: FileDiff['status'] =
    untracked || code.includes('A') ? 'A' : code.includes('D') ? 'D' : 'M';
  return { ok: true, path: relPath, status, patch, added, deleted, binary, truncated };
}

/** Stage specific paths (git add). */
export function gitStage(cwd: string, paths: string[]): GitOpResult {
  if (!paths.length) return { ok: true, output: '' };
  const res = git(cwd, ['add', '--', ...paths]);
  const output = `$ git add -- ${paths.join(' ')}\n${res.stdout}${res.stderr}`;
  return res.status === 0
    ? { ok: true, output }
    : { ok: false, error: res.stderr.trim() || 'git add failed', output };
}

/** Unstage specific paths — works before the first commit too. */
export function gitUnstage(cwd: string, paths: string[]): GitOpResult {
  if (!paths.length) return { ok: true, output: '' };
  const hasHead = git(cwd, ['rev-parse', '--verify', 'HEAD']).status === 0;
  const args = hasHead
    ? ['reset', '-q', 'HEAD', '--', ...paths]
    : ['rm', '--cached', '-q', '--', ...paths];
  const res = git(cwd, args);
  const output = `$ git ${args.join(' ')}\n${res.stdout}${res.stderr}`;
  return res.status === 0
    ? { ok: true, output }
    : { ok: false, error: res.stderr.trim() || 'git unstage failed', output };
}

/** Stage everything (git add -A). */
export function gitStageAll(cwd: string): GitOpResult {
  const res = git(cwd, ['add', '-A']);
  const output = `$ git add -A\n${res.stdout}${res.stderr}`;
  return res.status === 0
    ? { ok: true, output }
    : { ok: false, error: res.stderr.trim() || 'git add failed', output };
}

/** Unstage everything. */
export function gitUnstageAll(cwd: string): GitOpResult {
  const hasHead = git(cwd, ['rev-parse', '--verify', 'HEAD']).status === 0;
  const args = hasHead ? ['reset', '-q', 'HEAD', '--'] : ['rm', '-r', '--cached', '-q', '--', '.'];
  const res = git(cwd, args);
  const output = `$ git ${args.join(' ')}\n${res.stdout}${res.stderr}`;
  return res.status === 0
    ? { ok: true, output }
    : { ok: false, error: res.stderr.trim() || 'git unstage failed', output };
}

export function gitInit(cwd: string): GitOpResult {
  const res = git(cwd, ['init']);
  return {
    ok: res.status === 0,
    error: res.status !== 0 ? res.stderr.trim() || 'git init failed' : undefined,
    output: `$ git init\n${res.stdout}${res.stderr}`,
  };
}

export interface CreateBranchResult extends GitOpResult {
  branch?: string;
  existed?: boolean;
}

/**
 * The branch releases are cut from: `main`, else `master`, else whatever
 * `origin/HEAD` points at. `null` when the repository has none of them.
 */
export function gitMainBranch(cwd: string): string | null {
  for (const name of ['main', 'master']) {
    if (git(cwd, ['rev-parse', '--verify', `refs/heads/${name}`]).status === 0) return name;
  }
  const head = git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  return head.status === 0 && head.stdout.trim() ? head.stdout.trim() : null;
}

/**
 * Create (or switch to) `name`. With `fromMain` the new branch starts at the
 * main branch instead of HEAD — a hotfix must not carry whatever feature work
 * the current branch holds. Uncommitted changes ride along when they apply
 * cleanly; when they do not, git refuses and nothing moves.
 */
export function gitCreateBranch(
  cwd: string,
  name: string,
  fromMain = false
): CreateBranchResult {
  let output = '';
  // Initialise the repo if missing — but never a folder that holds repositories:
  // `git init` there swallows each of them as an embedded gitlink.
  if (git(cwd, ['rev-parse', '--is-inside-work-tree']).status !== 0) {
    if (gitChildRepos(cwd).length) {
      return {
        ok: false,
        error:
          'This folder is not a git repository, and it contains repositories. Create the branch in one of them.',
        output,
      };
    }
    const init = gitInit(cwd);
    output += init.output + '\n';
    if (!init.ok) return { ok: false, error: init.error, output };
  }

  // Does the branch already exist?
  const exists = git(cwd, ['rev-parse', '--verify', `refs/heads/${name}`]);
  if (exists.status === 0) {
    const sw = git(cwd, ['checkout', name]);
    output += `$ git checkout ${name}\n${sw.stdout}${sw.stderr}\n`;
    if (sw.status !== 0) return { ok: false, error: sw.stderr.trim(), output };
    return { ok: true, output, branch: name, existed: true };
  }

  // Need at least one commit to branch from on some git versions; the user
  // probably has commits already, but if HEAD doesn't resolve we create the
  // branch with --orphan as a fallback.
  const head = git(cwd, ['rev-parse', 'HEAD']);
  let base: string | null = null;
  if (fromMain && head.status === 0) {
    base = gitMainBranch(cwd);
    if (!base)
      return { ok: false, error: 'This repository has no main or master branch to start from.', output };
  }
  const args =
    head.status === 0
      ? ['checkout', '-b', name, ...(base ? [base] : [])]
      : ['checkout', '--orphan', name];
  const create = git(cwd, args);
  output += `$ git ${args.join(' ')}\n${create.stdout}${create.stderr}\n`;
  if (create.status !== 0) return { ok: false, error: create.stderr.trim(), output };
  return { ok: true, output, branch: name, existed: false };
}

export interface BranchInfo {
  name: string;
  current: boolean;
  /** upstream tracking ref, if any */
  upstream?: string;
}

export interface ListBranchesResult {
  ok: boolean;
  branches: BranchInfo[];
  current: string | null;
  error?: string;
}

/** Local branches, current first-class, sorted by most recent commit. */
export function gitListBranches(cwd: string): ListBranchesResult {
  if (!cwd || !existsSync(cwd)) return { ok: false, branches: [], current: null };
  if (git(cwd, ['rev-parse', '--is-inside-work-tree']).status !== 0) {
    return { ok: false, branches: [], current: null, error: 'Not a git repository.' };
  }
  // %(HEAD) is "*" for the current branch; sort newest commit first.
  const res = git(cwd, [
    'for-each-ref',
    '--sort=-committerdate',
    'refs/heads/',
    '--format=%(HEAD)\t%(refname:short)\t%(upstream:short)',
  ]);
  if (res.status !== 0) {
    return { ok: false, branches: [], current: null, error: res.stderr.trim() };
  }
  const branches: BranchInfo[] = [];
  let current: string | null = null;
  for (const line of res.stdout.split('\n').filter(Boolean)) {
    const [head, name, upstream] = line.split('\t');
    if (!name) continue;
    const isCurrent = head === '*';
    if (isCurrent) current = name;
    branches.push({ name, current: isCurrent, upstream: upstream || undefined });
  }
  return { ok: true, branches, current };
}

export interface CheckoutResult extends GitOpResult {
  branch?: string;
}

/** Switch to an existing local branch. */
export function gitCheckoutBranch(cwd: string, name: string): CheckoutResult {
  if (!cwd || !existsSync(cwd)) {
    return { ok: false, error: 'Workspace not found.', output: '' };
  }
  const res = git(cwd, ['checkout', name]);
  const output = `$ git checkout ${name}\n${res.stdout}${res.stderr}`;
  if (res.status !== 0) {
    return {
      ok: false,
      error:
        res.stderr.trim() ||
        `Could not switch to ${name} (you may have uncommitted changes that would be overwritten).`,
      output,
    };
  }
  return { ok: true, output, branch: name };
}

/** Current checked-out branch, or null if detached / not a repo. */
export function gitCurrentBranch(cwd: string): string | null {
  if (!cwd || !existsSync(cwd)) return null;
  const res = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (res.status !== 0) return null;
  const branch = res.stdout.trim();
  return branch && branch !== 'HEAD' ? branch : null;
}

/** URL of the `origin` remote, or null if there is none. */
export function gitRemoteUrl(cwd: string, remote = 'origin'): string | null {
  if (!cwd || !existsSync(cwd)) return null;
  const res = git(cwd, ['remote', 'get-url', remote]);
  if (res.status !== 0) return null;
  return res.stdout.trim() || null;
}

export interface PushResult extends GitOpResult {
  pushed?: boolean;
  branch?: string;
}

/**
 * Push the current branch to origin, setting upstream if missing. Used before
 * opening a PR so the head branch exists on the remote.
 */
export function gitPushCurrent(cwd: string): PushResult {
  const branch = gitCurrentBranch(cwd);
  if (!branch) {
    return { ok: false, error: 'Not on a branch (detached HEAD?).', output: '' };
  }
  const upstream = git(cwd, [
    'rev-parse',
    '--abbrev-ref',
    '--symbolic-full-name',
    '@{u}',
  ]);
  const args =
    upstream.status === 0 ? ['push'] : ['push', '-u', 'origin', branch];
  const res = git(cwd, args, 30000);
  const output = `$ git ${args.join(' ')}\n${res.stdout}${res.stderr}`;
  if (res.status !== 0) {
    return {
      ok: false,
      error: res.stderr.trim() || 'git push failed.',
      output,
      branch,
      pushed: false,
    };
  }
  return { ok: true, output, branch, pushed: true };
}

/** Fetch all remotes and prune deleted refs, to refresh ahead/behind counts. */
export function gitFetch(cwd: string): GitOpResult {
  if (!cwd || !existsSync(cwd)) {
    return { ok: false, error: 'Workspace not found.', output: '' };
  }
  const res = git(cwd, ['fetch', '--all', '--prune'], 30000);
  const output = `$ git fetch --all --prune\n${res.stdout}${res.stderr}`;
  if (res.status !== 0) {
    return { ok: false, error: res.stderr.trim() || 'git fetch failed.', output };
  }
  return { ok: true, output };
}

export interface PullResult extends GitOpResult {
  branch?: string;
}

/** Pull the current branch from its upstream (no-edit so it never opens an editor). */
export function gitPull(cwd: string): PullResult {
  const branch = gitCurrentBranch(cwd);
  if (!branch) {
    return { ok: false, error: 'Not on a branch (detached HEAD?).', output: '' };
  }
  const upstream = git(cwd, [
    'rev-parse',
    '--abbrev-ref',
    '--symbolic-full-name',
    '@{u}',
  ]);
  if (upstream.status !== 0) {
    return {
      ok: false,
      branch,
      error: `No upstream is set for ${branch}. Push it first to create the tracking branch.`,
      output: '',
    };
  }
  const res = git(cwd, ['pull', '--no-edit'], 60000);
  const output = `$ git pull --no-edit\n${res.stdout}${res.stderr}`;
  if (res.status !== 0) {
    return {
      ok: false,
      branch,
      error:
        res.stderr.trim() ||
        'git pull failed (you may have local changes that conflict — commit or stash them first).',
      output,
    };
  }
  return { ok: true, branch, output };
}

export interface CommitPushResult extends GitOpResult {
  commitHash?: string;
  pushed?: boolean;
  nothingToCommit?: boolean;
}

export function gitCommitPush(
  cwd: string,
  message: string,
  opts: { paths?: string[]; push?: boolean; stageAll?: boolean } = {}
): CommitPushResult {
  let output = '';

  // Stage. With explicit paths, add them. With stageAll !== false (default),
  // stage everything. With stageAll === false, commit only what's already staged.
  if (opts.paths && opts.paths.length) {
    const addRes = git(cwd, ['add', ...opts.paths]);
    output += `$ git add ${opts.paths.join(' ')}\n${addRes.stdout}${addRes.stderr}`;
    if (addRes.status !== 0) {
      return { ok: false, error: addRes.stderr.trim() || 'git add failed', output };
    }
  } else if (opts.stageAll !== false) {
    const addRes = git(cwd, ['add', '-A']);
    output += `$ git add -A\n${addRes.stdout}${addRes.stderr}`;
    if (addRes.status !== 0) {
      return { ok: false, error: addRes.stderr.trim() || 'git add failed', output };
    }
  }

  // Anything staged?
  const diff = git(cwd, ['diff', '--cached', '--quiet']);
  if (diff.status === 0) {
    return {
      ok: false,
      nothingToCommit: true,
      error: 'Nothing to commit — no staged changes.',
      output,
    };
  }

  // Commit
  const commitRes = git(cwd, ['commit', '-m', message]);
  output += `$ git commit -m "${message}"\n${commitRes.stdout}${commitRes.stderr}`;
  if (commitRes.status !== 0) {
    return { ok: false, error: commitRes.stderr.trim() || 'git commit failed', output };
  }

  const hash = git(cwd, ['rev-parse', 'HEAD']).stdout.trim().slice(0, 12);

  if (opts.push === false) {
    return { ok: true, output, commitHash: hash, pushed: false };
  }

  // Push — set upstream if missing
  const upstream = git(cwd, [
    'rev-parse',
    '--abbrev-ref',
    '--symbolic-full-name',
    '@{u}',
  ]);
  const pushArgs = upstream.status === 0 ? ['push'] : ['push', '-u', 'origin', 'HEAD'];
  const pushRes = git(cwd, pushArgs, 30000);
  output += `$ git ${pushArgs.join(' ')}\n${pushRes.stdout}${pushRes.stderr}`;
  if (pushRes.status !== 0) {
    return {
      ok: false,
      error:
        pushRes.stderr.trim() ||
        'git push failed (you may need to set an origin remote first).',
      output,
      commitHash: hash,
      pushed: false,
    };
  }

  return { ok: true, output, commitHash: hash, pushed: true };
}

// ---------- Undo one hunk ----------

/** Split a hunks-only patch into its `@@` hunks, each ending in a newline. */
function splitHunks(patch: string): string[] {
  const out: string[] = [];
  for (const line of patch.split('\n')) {
    if (line.startsWith('@@')) out.push(line + '\n');
    else if (out.length && line !== '') out[out.length - 1] += line + '\n';
  }
  return out;
}

/**
 * Put ONE hunk of a file back to what HEAD has (`git apply -R` on the working
 * tree). The caller sends the hunk text it is looking at; if the file moved
 * since, that text no longer matches a current hunk and nothing is applied —
 * reverting "hunk 2" by index would silently undo a different change.
 * Only the working tree is touched: the index and every other hunk stay.
 */
export function gitRevertHunk(cwd: string, relPath: string, hunk: string): GitOpResult {
  const current = gitFileDiff(cwd, relPath);
  if (!current.ok) return { ok: false, error: current.error, output: '' };
  if (current.status === 'A' || current.binary || current.truncated) {
    return { ok: false, error: 'This change cannot be reverted hunk by hunk.', output: '' };
  }
  const want = hunk.replace(/\n+$/, '') + '\n';
  const match = splitHunks(current.patch).find((h) => h === want);
  if (!match) {
    return { ok: false, error: 'The file changed since this diff was read. Nothing was reverted.', output: '' };
  }
  const res = spawnSync('git', ['apply', '-R', '--whitespace=nowarn', '-'], {
    cwd,
    encoding: 'utf8',
    timeout: 15000,
    input: `--- a/${relPath}\n+++ b/${relPath}\n${match}`,
  });
  if (res.status !== 0) {
    return { ok: false, error: res.stderr.trim() || 'git apply failed', output: res.stdout };
  }
  return { ok: true, output: res.stdout };
}

// ---------- Checkpoints: the working tree before a run ----------

const checkpointRef = (runId: string) =>
  `refs/octo/checkpoints/${runId.replace(/[^A-Za-z0-9_-]/g, '_')}`;

/** How many checkpoints a repository keeps; older ones are dropped on create. */
const CHECKPOINT_KEEP = 60;

/**
 * Snapshot the working tree as it is right now — tracked AND untracked files,
 * `.gitignore` honoured — into a commit under `refs/octo/checkpoints/<runId>`.
 * Nothing the user can see moves: the snapshot is built in a **temporary
 * index**, so the real index, HEAD, the stash and the working tree are
 * untouched. Called before every run that can write, so "what did this run
 * change, and can I have it back" always has an answer.
 */
export function gitCheckpointCreate(cwd: string, runId: string): { ok: boolean; sha?: string } {
  if (!cwd || !existsSync(cwd)) return { ok: false };
  const dir = git(cwd, ['rev-parse', '--absolute-git-dir']);
  if (dir.status !== 0) return { ok: false };
  const gitDir = dir.stdout.trim();
  const tmpIndex = path.join(gitDir, `octo-checkpoint-${process.pid}-${Date.now()}.index`);
  const env = {
    ...process.env,
    GIT_INDEX_FILE: tmpIndex,
    // A commit object needs an identity; the user may not have set one.
    GIT_AUTHOR_NAME: 'Octo',
    GIT_AUTHOR_EMAIL: 'checkpoint@octo.local',
    GIT_COMMITTER_NAME: 'Octo',
    GIT_COMMITTER_EMAIL: 'checkpoint@octo.local',
  };
  const run = (args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 60000, env });
  try {
    // Start from the real index so git reuses its stat cache instead of
    // re-hashing every file in the repository on every run.
    const realIndex = path.join(gitDir, 'index');
    if (existsSync(realIndex)) copyFileSync(realIndex, tmpIndex);
    if (run(['add', '-A']).status !== 0) return { ok: false };
    const tree = run(['write-tree']);
    if (tree.status !== 0) return { ok: false };
    const hasHead = git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD']).status === 0;
    const commit = run([
      'commit-tree',
      tree.stdout.trim(),
      ...(hasHead ? ['-p', 'HEAD'] : []),
      '-m',
      `octo checkpoint before run ${runId}`,
    ]);
    if (commit.status !== 0) return { ok: false };
    const sha = commit.stdout.trim();
    if (git(cwd, ['update-ref', checkpointRef(runId), sha]).status !== 0) return { ok: false };

    // Keep the newest few; a ref per run forever would never let git collect.
    const refs = git(cwd, ['for-each-ref', '--sort=-creatordate', '--format=%(refname)', 'refs/octo/checkpoints/']);
    for (const old of refs.stdout.split('\n').filter(Boolean).slice(CHECKPOINT_KEEP)) {
      git(cwd, ['update-ref', '-d', old]);
    }
    return { ok: true, sha };
  } catch {
    return { ok: false };
  } finally {
    rmSync(tmpIndex, { force: true });
  }
}

/** Does this run have a checkpoint, and when was it taken? */
export function gitCheckpointInfo(cwd: string, runId: string): { exists: boolean; at?: string } {
  if (!cwd || !existsSync(cwd)) return { exists: false };
  const res = git(cwd, ['log', '-1', '--format=%cI', checkpointRef(runId)]);
  return res.status === 0 ? { exists: true, at: res.stdout.trim() } : { exists: false };
}

/**
 * Put `paths` back to how they were at this run's checkpoint. Deliberately
 * narrow: only the files handed in (the ones runs wrote since) are touched, so
 * anything you edited elsewhere by hand stays. A file that was in the snapshot
 * is restored; one that was not existed only because a run created it, and is
 * deleted — unless it is git-ignored, where "not in the snapshot" proves
 * nothing (ignored files are never snapshotted), so it is left and reported.
 */
export function gitCheckpointRestore(cwd: string, runId: string, paths: string[]): CheckpointRestore {
  const out: CheckpointRestore = { ok: false, restored: [], removed: [], skipped: [] };
  const ref = checkpointRef(runId);
  if (!cwd || !existsSync(cwd) || git(cwd, ['rev-parse', '--verify', '--quiet', ref]).status !== 0) {
    return { ...out, error: 'This run has no checkpoint.' };
  }
  // The snapshot names files from the repository root. Anywhere else, `rel`
  // would point at a different file than the one the run touched — and "not in
  // the snapshot" would then delete a file the run had merely edited.
  if (!gitIsRepoRoot(cwd)) {
    return { ...out, error: 'A checkpoint can only be restored from the root of its repository.' };
  }
  for (const rel of paths) {
    if (!rel || isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) {
      out.skipped.push({ path: rel, reason: 'outside the repository' });
      continue;
    }
    if (inNestedRepo(cwd, rel)) {
      out.skipped.push({ path: rel, reason: 'belongs to another repository inside this one' });
      continue;
    }
    // `ls-tree` tells "absent" (exit 0, no output) from "could not look"
    // (non-zero) — only the first is a reason to delete anything.
    const tree = git(cwd, ['ls-tree', ref, '--', rel]);
    if (tree.status !== 0) {
      out.skipped.push({ path: rel, reason: tree.stderr.trim() || 'could not read the checkpoint' });
      continue;
    }
    if (tree.stdout.trim()) {
      const res = git(cwd, ['restore', `--source=${ref}`, '--worktree', '--', rel]);
      if (res.status === 0) out.restored.push(rel);
      else out.skipped.push({ path: rel, reason: res.stderr.trim() || 'git restore failed' });
    } else if (existsSync(path.join(cwd, rel))) {
      if (git(cwd, ['check-ignore', '-q', '--', rel]).status === 0) {
        out.skipped.push({ path: rel, reason: 'git-ignored, so it was never in the checkpoint' });
      } else {
        rmSync(path.join(cwd, rel), { force: true });
        out.removed.push(rel);
      }
    }
  }
  return { ...out, ok: true };
}

/** Is `rel` inside a repository nested under `cwd`? Its files are not this repo's to restore. */
function inNestedRepo(cwd: string, rel: string): boolean {
  const parts = rel.split(/[\\/]/).filter(Boolean);
  let dir = cwd;
  for (const part of parts.slice(0, -1)) {
    dir = path.join(dir, part);
    if (existsSync(path.join(dir, '.git'))) return true;
  }
  return false;
}

// ---------- Search the workspace ----------

/** Past this many matches the search stops — the UI says the list is partial. */
const SEARCH_CAP = 500;

/**
 * Text search across the workspace, through `git grep`: tracked AND untracked
 * files, `.gitignore` respected, binaries skipped. Fixed-string by default —
 * a search box is not a regex prompt. Outside a repository there is no cheap,
 * ignore-aware way to do this, so it reports that instead of walking
 * `node_modules`.
 */
export function gitSearch(
  cwd: string,
  query: string,
  opts: { caseSensitive?: boolean; regex?: boolean } = {}
): WorkspaceSearch {
  const empty = (error?: string): WorkspaceSearch => ({ ok: !error, matches: [], truncated: false, error });
  if (!cwd || !existsSync(cwd)) return empty('No workspace.');
  if (!query.trim()) return empty();
  if (git(cwd, ['rev-parse', '--is-inside-work-tree']).status !== 0) {
    return empty('Search needs a git repository.');
  }
  const args = ['grep', '-n', '-I', '--untracked', '--no-color', '--full-name'];
  if (!opts.caseSensitive) args.push('-i');
  args.push(opts.regex ? '-E' : '-F', '-e', query);
  const res = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 20000, maxBuffer: 32 * 1024 * 1024 });
  // 1 = no matches. Anything else non-zero is a real failure (bad regex, …).
  if (res.status !== 0 && res.status !== 1) {
    return empty((res.stderr || String(res.error ?? '')).trim() || 'Search failed.');
  }
  const matches: WorkspaceSearch['matches'] = [];
  let truncated = false;
  for (const line of res.stdout.split('\n')) {
    const m = line.match(/^(.+?):(\d+):(.*)$/);
    if (!m) continue;
    if (matches.length >= SEARCH_CAP) {
      truncated = true;
      break;
    }
    // A minified bundle is one 2 MB line; keep what a row can show.
    matches.push({ path: m[1], line: Number(m[2]), text: m[3].length > 400 ? m[3].slice(0, 400) : m[3] });
  }
  return { ok: true, matches, truncated };
}

// ---------- What a branch actually contains ----------


function emptyBranchSummary(error?: string): BranchSummary {
  return {
    ok: false,
    branch: null,
    base: null,
    baseGuessed: false,
    commits: [],
    files: [],
    added: 0,
    deleted: 0,
    dirty: false,
    error,
  };
}

/**
 * Resolve the branch this one should be compared against.
 *
 * `origin/HEAD` is the honest answer when it is set, because it is what the
 * remote itself calls default. It frequently isn't set on a fresh clone, so we
 * fall back to the usual names and say so via `baseGuessed` rather than
 * pretending we know.
 */
function resolveBase(cwd: string, preferred?: string): { base: string | null; guessed: boolean } {
  const exists = (ref: string) => git(cwd, ['rev-parse', '--verify', '--quiet', ref]).status === 0;

  if (preferred && exists(preferred)) return { base: preferred, guessed: false };

  const head = git(cwd, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
  if (head.status === 0) {
    const ref = head.stdout.trim().replace('refs/remotes/', '');
    if (ref && exists(ref)) return { base: ref, guessed: false };
  }
  for (const ref of ['origin/main', 'origin/master', 'main', 'master']) {
    if (exists(ref)) return { base: ref, guessed: true };
  }
  return { base: null, guessed: false };
}

/**
 * Everything the current branch adds on top of its base: the commits, and the
 * per-file line counts.
 *
 * The diff uses three dots (`base...HEAD`), i.e. against the merge base — the
 * changes *this branch introduced*, not the ones that happened on the base
 * meanwhile. That is the difference between a PR description and a diff against
 * whatever main looks like today.
 */
export function gitBranchSummary(cwd: string, preferredBase?: string): BranchSummary {
  if (!cwd || !existsSync(cwd)) return emptyBranchSummary();
  if (git(cwd, ['rev-parse', '--is-inside-work-tree']).status !== 0) {
    return emptyBranchSummary('Not a git repository.');
  }

  const branch = gitCurrentBranch(cwd);
  const { base, guessed } = resolveBase(cwd, preferredBase);
  const dirty = git(cwd, ['status', '--porcelain']).stdout.trim().length > 0;

  if (!base) {
    return {
      ...emptyBranchSummary('No base branch to compare against (no origin/HEAD, main or master).'),
      branch,
      dirty,
    };
  }
  // A branch that has never diverged (or a repo with no commits) is not an error.
  const range = `${base}...HEAD`;

  // Unit separator between fields, record separator between commits: a commit
  // subject can contain anything, tabs and newlines included.
  const log = git(cwd, ['log', `--format=%H%x1f%s%x1f%an%x1f%aI%x1e`, `${base}..HEAD`]);
  if (log.status !== 0) {
    return { ...emptyBranchSummary(log.stderr.trim() || 'Could not read the branch log.'), branch, dirty };
  }
  const commits: BranchCommit[] = log.stdout
    .split('\x1e')
    .map((rec) => rec.replace(/^\n/, ''))
    .filter((rec) => rec.trim())
    .map((rec) => {
      const [hash, subject, author, date] = rec.split('\x1f');
      return { hash: hash ?? '', subject: subject ?? '', author: author ?? '', date: date ?? '' };
    });

  const { files, added, deleted } = diffFiles(cwd, [range]);
  files.sort((x, y) => y.added + y.deleted - (x.added + x.deleted));

  return { ok: true, branch, base, baseGuessed: guessed, commits, files, added, deleted, dirty };
}

/** Roughly 60k tokens of patch — past that a review reads the file list, not the code. */
const REVIEW_PATCH_CAP = 240_000;

/**
 * The patch text `gitBranchSummary` only counts: what a code review reads.
 *
 * Same base resolution and the same three-dot range, so the review and the PR
 * description describe the same change. The patch is cut at a byte cap and says
 * so (`truncated`) — a review that silently saw half a diff would report a clean
 * bill of health for code it never read.
 */
export function gitBranchDiff(cwd: string, preferredBase?: string): BranchDiff {
  const summary = gitBranchSummary(cwd, preferredBase);
  const empty: BranchDiff = {
    ok: false,
    base: summary.base,
    baseGuessed: summary.baseGuessed,
    head: null,
    files: summary.files,
    patch: '',
    truncated: false,
    error: summary.error,
  };
  if (!summary.ok || !summary.base) return empty;

  const head = git(cwd, ['rev-parse', 'HEAD']).stdout.trim() || null;
  // Node's default maxBuffer (1 MB) is far below a real branch's diff.
  const diff = spawnSync('git', ['diff', '--no-color', '--unified=3', `${summary.base}...HEAD`], {
    cwd,
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (diff.status !== 0) {
    return { ...empty, head, error: diff.stderr?.trim() || 'Could not read the branch diff.' };
  }
  const full = diff.stdout ?? '';
  const truncated = full.length > REVIEW_PATCH_CAP;
  return {
    ok: true,
    base: summary.base,
    baseGuessed: summary.baseGuessed,
    head,
    files: summary.files,
    patch: truncated ? full.slice(0, REVIEW_PATCH_CAP) : full,
    truncated,
  };
}

// ---------- Pull request checkout (local review) ----------

/**
 * Async git for the slow, networked steps. `GIT_TERMINAL_PROMPT=0` turns a
 * missing credential into an error instead of a prompt nobody can answer, and
 * it settles on 'exit' rather than 'close': a helper that inherits the pipes
 * (an ssh master, a credential daemon) can hold them open past git's own exit.
 */
function gitAsync(
  cwd: string,
  args: string[],
  timeoutMs = 120_000
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      stderr += `\ngit ${args[0]} timed out after ${Math.round(timeoutMs / 1000)}s`;
      child.kill('SIGTERM');
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ status: null, stdout, stderr: err.message });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      // let the last buffered chunk land before resolving
      setImmediate(() => resolve({ status: code, stdout, stderr }));
    });
  });
}

export interface FastForwardResult extends PullResult {
  /** commits the pull brought in */
  commits?: number;
}

/**
 * Bring the current branch up to date before work starts on it: fast-forward
 * only, so it either moves the branch or changes nothing — never a merge
 * commit, never a conflict left in the tree. Async: it waits on the network.
 */
export async function gitPullFastForward(cwd: string): Promise<FastForwardResult> {
  const branch = gitCurrentBranch(cwd);
  if (!branch) return { ok: false, error: 'Not on a branch (detached HEAD?).', output: '' };
  const before = git(cwd, ['rev-parse', 'HEAD']).stdout.trim();
  const res = await gitAsync(cwd, ['pull', '--ff-only'], 60_000);
  const output = `$ git pull --ff-only\n${res.stdout}${res.stderr}`;
  if (res.status !== 0) {
    // Say why, without the fetch log and git's multi-line hints around it.
    const why = res.stderr
      .split('\n')
      .filter((l) => l.trim() && !/^hint:|^From |\s->\s/.test(l))
      .join('\n')
      .trim();
    const error = /not possible to fast-forward/i.test(res.stderr)
      ? `${branch} and its remote branch have both moved on, so it cannot be fast-forwarded. Merge or rebase it first.`
      : why || 'git pull failed.';
    return { ok: false, branch, error, output };
  }
  const count = git(cwd, ['rev-list', '--count', `${before}..HEAD`]);
  return { ok: true, branch, output, commits: Number(count.stdout.trim()) || 0 };
}

/** Past this a file's diff is listed but not inlined — same rule GitHub applies. */
const FILE_PATCH_CAP = 400_000;

/** Split a unified diff into each file's hunks (from the first `@@`), keyed by new path. */
function splitPatch(full: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const chunk of full.split(/^(?=diff --git )/m)) {
    if (!chunk.startsWith('diff --git ')) continue;
    const plus = chunk.match(/^\+\+\+ b\/(.+)$/m)?.[1];
    const minus = chunk.match(/^--- a\/(.+)$/m)?.[1];
    const file = plus ?? minus;
    if (!file) continue;
    const hunks = chunk.indexOf('\n@@');
    if (hunks < 0) continue;
    out.set(file.replace(/\t$/, ''), chunk.slice(hunks + 1).replace(/\n$/, ''));
  }
  return out;
}

const prRefs = (n: number) => ({ head: `refs/octo/pr/${n}/head`, base: `refs/octo/pr/${n}/base` });

/**
 * Check a pull request out locally so it can be read like any other code: the
 * PR head and its base are fetched into private refs (`refs/octo/pr/<n>/*`,
 * never a branch the user sees) and the head is checked out, detached, into
 * its own worktree at `dir`. The workspace's own checkout is never touched.
 *
 * The diff is `merge-base..head` — the same three-dot comparison GitHub shows
 * — with renames off, so every path is a plain added/modified/deleted file.
 */
export async function gitPrCheckout(
  cwd: string,
  number: number,
  baseBranch: string,
  dir: string
): Promise<PrCheckout> {
  const fail = (error: string): PrCheckout => ({ ok: false, dir: null, head: null, base: null, files: [], error });
  if (!cwd || !existsSync(cwd)) return fail('Workspace not found.');
  const refs = prRefs(number);

  const fetch = await gitAsync(cwd, [
    'fetch',
    '--no-tags',
    'origin',
    `+refs/pull/${number}/head:${refs.head}`,
    `+refs/heads/${baseBranch}:${refs.base}`,
  ]);
  if (fetch.status !== 0) return fail(fetch.stderr.trim() || `Could not fetch pull request #${number}.`);

  const head = git(cwd, ['rev-parse', refs.head]).stdout.trim();
  const mb = git(cwd, ['merge-base', refs.base, refs.head]);
  const base = mb.stdout.trim();
  if (!head || mb.status !== 0 || !base) return fail(mb.stderr.trim() || 'The pull request has no common history with its base.');

  // Reuse the PR's worktree when it is still one; otherwise start it over.
  let ready = false;
  if (existsSync(path.join(dir, '.git'))) {
    const co = await gitAsync(dir, ['checkout', '--detach', '--force', head]);
    ready = co.status === 0;
  }
  if (!ready) {
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
    git(cwd, ['worktree', 'prune']);
    mkdirSync(path.dirname(dir), { recursive: true });
    const add = await gitAsync(cwd, ['worktree', 'add', '--detach', '--force', dir, head]);
    if (add.status !== 0) return fail(add.stderr.trim() || 'Could not create the review worktree.');
  }

  const { files } = diffFiles(cwd, ['--no-renames', base, head]);
  const diff = await gitAsync(cwd, ['diff', '--no-color', '--no-renames', '--unified=3', base, head], 60_000);
  if (diff.status !== 0) return fail(diff.stderr.trim() || 'Could not read the pull request diff.');
  const patches = splitPatch(diff.stdout);
  const out: PrFile[] = files.map((f) => {
    const patch = f.binary ? undefined : patches.get(f.path);
    return {
      path: f.path,
      status: f.status,
      added: f.added,
      deleted: f.deleted,
      patch: patch && patch.length <= FILE_PATCH_CAP ? patch : undefined,
    };
  });
  return { ok: true, dir, head, base, files: out };
}

/**
 * Drop the review worktrees (and private refs) of pull requests that are no
 * longer open. `root` holds one `pr-<n>` directory per checked-out PR.
 */
export function gitPrCheckoutPrune(cwd: string, root: string, keep: number[]): void {
  if (!cwd || !existsSync(cwd) || !existsSync(root)) return;
  const keepSet = new Set(keep);
  for (const name of readdirSync(root)) {
    const n = Number(name.match(/^pr-(\d+)$/)?.[1]);
    if (!n || keepSet.has(n)) continue;
    const dir = path.join(root, name);
    if (git(cwd, ['worktree', 'remove', '--force', dir], 60_000).status !== 0) {
      rmSync(dir, { recursive: true, force: true });
    }
    const refs = prRefs(n);
    git(cwd, ['update-ref', '-d', refs.head]);
    git(cwd, ['update-ref', '-d', refs.base]);
  }
  git(cwd, ['worktree', 'prune']);
}
