// The repositories a workspace is made of — `.octo/workspace.json`.
//
// A workspace with no manifest is the classic shape: the folder is the one
// repository (id `IMPLICIT_REPO_ID`). Everything multi-repo keys off the
// manifest existing, so a workspace that never asks for it sees no change.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { gitChildRepos, gitIsRepoRoot } from './git.js';
import { IMPLICIT_REPO_ID, repoIdFrom, repoIdProblem } from './shared/repos.js';
import type {
  RepoCandidate,
  WorkspaceManifest,
  WorkspaceRepo,
  WorkspaceRepoEntry,
  WorkspaceRepoResult,
} from './shared/types.js';

const manifestPath = (root: string) => path.join(root, '.octo', 'workspace.json');

const real = (p: string): string => {
  try {
    return realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

const inside = (dir: string, p: string) => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);

export function readManifest(root: string): WorkspaceManifest | null {
  try {
    const raw = JSON.parse(readFileSync(manifestPath(root), 'utf8')) as Partial<WorkspaceManifest>;
    if (!raw || !Array.isArray(raw.repos)) return null;
    const seen = new Set<string>();
    const repos: WorkspaceRepoEntry[] = [];
    for (const r of raw.repos) {
      if (!r || typeof r.id !== 'string' || typeof r.path !== 'string') continue;
      if (repoIdProblem(r.id) || seen.has(r.id)) continue;
      seen.add(r.id);
      repos.push({ id: r.id, path: r.path, ...(typeof r.role === 'string' && r.role.trim() ? { role: r.role.trim() } : {}) });
    }
    return repos.length ? { version: 1, repos } : null;
  } catch {
    return null;
  }
}

function writeManifest(root: string, repos: WorkspaceRepoEntry[]) {
  mkdirSync(path.join(root, '.octo'), { recursive: true });
  const manifest: WorkspaceManifest = { version: 1, repos };
  writeFileSync(manifestPath(root), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

function resolveEntry(root: string, entry: WorkspaceRepoEntry): WorkspaceRepo {
  const abs = path.isAbsolute(entry.path) ? path.normalize(entry.path) : path.resolve(root, entry.path);
  const missing = !existsSync(abs);
  return {
    id: entry.id,
    name: entry.id,
    path: abs,
    realPath: missing ? abs : real(abs),
    role: entry.role,
    isGit: !missing && gitIsRepoRoot(abs),
    external: !inside(real(root), missing ? abs : real(abs)),
    missing,
  };
}

/** The workspace's repositories — always at least one. */
export function listWorkspaceRepos(root: string): WorkspaceRepo[] {
  const manifest = readManifest(root);
  if (manifest) return manifest.repos.map((e) => resolveEntry(root, e));
  return [
    {
      id: IMPLICIT_REPO_ID,
      name: path.basename(root),
      path: root,
      realPath: real(root),
      isGit: gitIsRepoRoot(root),
      external: false,
      missing: !existsSync(root),
    },
  ];
}

/** Git repositories under the workspace folder that the manifest does not list yet. */
export function detectRepos(root: string): RepoCandidate[] {
  const listed = listWorkspaceRepos(root);
  const known = new Set(listed.filter((r) => r.id !== IMPLICIT_REPO_ID).map((r) => r.realPath));
  const taken = new Set(listed.map((r) => r.id));
  const out: RepoCandidate[] = [];
  for (const dir of gitChildRepos(root).sort()) {
    if (known.has(real(dir))) continue;
    const id = repoIdFrom(path.basename(dir), taken);
    taken.add(id);
    out.push({ path: dir, id });
  }
  return out;
}

/**
 * A repository inside another one must be invisible to its parent — git-ignored
 * or a registered submodule. Otherwise the parent's `git add -A` records it as
 * an embedded gitlink and every commit of the parent drags it along.
 */
function nestingProblem(root: string, abs: string): string | null {
  const parents = [root, ...listWorkspaceRepos(root).map((r) => r.path)];
  for (const parent of new Set(parents)) {
    if (real(parent) === real(abs) || !inside(real(parent), real(abs)) || !gitIsRepoRoot(parent)) continue;
    const rel = path.relative(real(parent), real(abs));
    const git = (args: string[]) => spawnSync('git', args, { cwd: parent, encoding: 'utf8', timeout: 15000 });
    const ignored = git(['check-ignore', '-q', '--', rel]).status === 0;
    const submodule = git(['ls-files', '-s', '--', rel]).stdout.startsWith('160000');
    if (!ignored && !submodule) {
      return `${path.basename(parent)} is a git repository and would record ${rel}/ as an embedded repository. Add ${rel}/ to its .gitignore (or register it as a submodule) first.`;
    }
  }
  return null;
}

export function addWorkspaceRepo(
  root: string,
  input: { path: string; id?: string; role?: string }
): WorkspaceRepoResult {
  const fail = (error: string): WorkspaceRepoResult => ({ ok: false, error, repos: listWorkspaceRepos(root) });
  const abs = path.isAbsolute(input.path) ? path.normalize(input.path) : path.resolve(root, input.path);
  if (!existsSync(abs)) return fail('That folder does not exist.');
  if (!gitIsRepoRoot(abs)) return fail('That folder is not the root of a git repository.');

  const entries = readManifest(root)?.repos ?? [];
  // The workspace folder is itself a repository: the first repository added
  // beside it must not make its own code disappear from the workspace, so the
  // folder is listed too — an ordinary entry, removable like any other.
  if (!entries.length && gitIsRepoRoot(root) && real(abs) !== real(root)) {
    const own = repoIdFrom(path.basename(real(root)), input.id?.trim() ? [input.id.trim()] : [repoIdFrom(path.basename(abs), [])]);
    entries.push({ id: own, path: '.' });
  }
  const existing = entries.map((e) => resolveEntry(root, e));
  if (existing.some((r) => r.realPath === real(abs))) return fail('That repository is already in the workspace.');

  const id = input.id?.trim() || repoIdFrom(path.basename(abs), entries.map((e) => e.id));
  const problem = repoIdProblem(id);
  if (problem) return fail(problem);
  if (entries.some((e) => e.id === id)) return fail(`There is already a repository called "${id}".`);

  const nested = nestingProblem(root, abs);
  if (nested) return fail(nested);

  const rel = path.relative(real(root), real(abs));
  const stored = rel === '' ? '.' : rel.startsWith('..') || path.isAbsolute(rel) ? abs : rel.split(path.sep).join('/');
  writeManifest(root, [...entries, { id, path: stored, ...(input.role?.trim() ? { role: input.role.trim() } : {}) }]);
  return { ok: true, repos: listWorkspaceRepos(root) };
}

export function removeWorkspaceRepo(root: string, id: string): WorkspaceRepoResult {
  const entries = readManifest(root)?.repos ?? [];
  const next = entries.filter((e) => e.id !== id);
  if (next.length === entries.length) return { ok: false, error: 'No such repository.', repos: listWorkspaceRepos(root) };
  if (!next.length) {
    // The last one out: back to the classic single-folder workspace.
    try {
      writeFileSync(manifestPath(root), JSON.stringify({ version: 1, repos: [] }, null, 2) + '\n', 'utf8');
    } catch {
      // nothing to do — the next read treats an empty manifest as none
    }
  } else writeManifest(root, next);
  return { ok: true, repos: listWorkspaceRepos(root) };
}

export function setWorkspaceRepoRole(root: string, id: string, role: string): WorkspaceRepoResult {
  const entries = readManifest(root)?.repos ?? [];
  if (!entries.some((e) => e.id === id)) return { ok: false, error: 'No such repository.', repos: listWorkspaceRepos(root) };
  writeManifest(
    root,
    entries.map((e) => (e.id === id ? { id: e.id, path: e.path, ...(role.trim() ? { role: role.trim() } : {}) } : e))
  );
  return { ok: true, repos: listWorkspaceRepos(root) };
}
