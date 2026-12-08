// Pure helpers over a workspace's repositories. Dependency-free: imported by
// the main process, the renderer and the node scripts alike.
import type { SpecMeta, SpecRepoState, WorkspaceRepo } from './types.js';

/** The id of the one repository a workspace without a manifest has: the folder itself. */
export const IMPLICIT_REPO_ID = '.';

/** What a repo id may look like — it is written into task lines, spec.json and tab ids. */
export const REPO_ID_RE = /^[a-z0-9][a-z0-9._-]*$/;

/** Ids that would read as something else on a task line (`[x]` is a ticked box). */
export function repoIdProblem(id: string): string | null {
  if (!REPO_ID_RE.test(id)) return 'Use lowercase letters, digits, dots, dashes or underscores.';
  if (id === 'x' || /^t\d+$/.test(id)) return `"${id}" would read as a checkbox or a task id.`;
  return null;
}

/** Turn a folder name into a usable id. */
export function repoIdFrom(name: string, taken: Iterable<string> = []): string {
  let base = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/-+$/, '');
  if (!base || repoIdProblem(base)) base = `repo-${base || '1'}`.replace(/-+$/, '');
  const used = new Set(taken);
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/**
 * The workspace is made of named repositories (it has a manifest). `false` is
 * the classic shape — one folder, one repo — where nothing below applies.
 */
export const isMultiRepo = (repos: readonly WorkspaceRepo[]): boolean =>
  repos.some((r) => r.id !== IMPLICIT_REPO_ID);

export const repoById = (repos: readonly WorkspaceRepo[], id: string | null | undefined) =>
  repos.find((r) => r.id === (id ?? IMPLICIT_REPO_ID)) ?? null;

const under = (dir: string, abs: string): string | null => {
  if (!dir) return null;
  if (abs === dir) return '';
  const prefix = dir.endsWith('/') ? dir : `${dir}/`;
  return abs.startsWith(prefix) ? abs.slice(prefix.length) : null;
};

/**
 * Which repository owns an absolute path, and the path inside it. The deepest
 * repository wins, so a repo nested in another keeps its own files.
 */
export function repoForPath(
  repos: readonly WorkspaceRepo[],
  abs: string
): { repo: WorkspaceRepo; rel: string } | null {
  let best: { repo: WorkspaceRepo; rel: string; depth: number } | null = null;
  for (const repo of repos) {
    for (const dir of repo.realPath === repo.path ? [repo.path] : [repo.path, repo.realPath]) {
      const rel = under(dir, abs);
      if (rel !== null && (!best || dir.length > best.depth)) best = { repo, rel, depth: dir.length };
    }
  }
  return best ? { repo: best.repo, rel: best.rel } : null;
}

/**
 * How a path is written for a person or a prompt: `<repo-id>/<rel>` in a
 * multi-repo workspace, the bare relative path otherwise. Paths outside every
 * repository stay absolute.
 */
export function displayPath(repos: readonly WorkspaceRepo[], abs: string): string {
  const hit = repoForPath(repos, abs);
  if (!hit) return abs;
  return hit.repo.id === IMPLICIT_REPO_ID ? hit.rel : `${hit.repo.id}/${hit.rel}`;
}

/** A spec's git / PR / review state in one repository, wherever it is stored. */
export function specRepoState(meta: SpecMeta, repoId: string | null | undefined): SpecRepoState {
  if (!repoId || repoId === IMPLICIT_REPO_ID) {
    return {
      branch: meta.branch,
      baseBranch: meta.baseBranch,
      committedAt: meta.committedAt,
      lastCommitHash: meta.lastCommitHash,
      lastCommitPushed: meta.lastCommitPushed,
      prNumber: meta.prNumber,
      prUrl: meta.prUrl,
      prState: meta.prState,
      review: meta.review,
    };
  }
  return meta.repos?.[repoId] ?? {};
}

/** The same as a patch to `SpecMeta`: top-level for the implicit repo, under `repos` otherwise. */
export function specRepoPatch(
  meta: SpecMeta,
  repoId: string | null | undefined,
  patch: SpecRepoState
): Partial<SpecMeta> {
  if (!repoId || repoId === IMPLICIT_REPO_ID) return patch;
  return { repos: { ...(meta.repos ?? {}), [repoId]: { ...(meta.repos?.[repoId] ?? {}), ...patch } } };
}

/**
 * The agents or skills a run inside `repoId` sees: that repository's own first,
 * then the workspace's, then the global ones — one per name, the way Claude
 * Code itself would shadow them from that folder. With no repository (a
 * workspace-level run) the repositories' own are left out entirely.
 */
export function resolveForRepo<T extends { name: string; scope: 'workspace' | 'global'; repo?: string }>(
  items: readonly T[],
  repoId: string | null | undefined
): T[] {
  const rank = (i: T) => (i.repo ? 0 : i.scope === 'workspace' ? 1 : 2);
  const byName = new Map<string, T>();
  for (const item of items) {
    if (item.repo && item.repo !== repoId) continue;
    const held = byName.get(item.name);
    if (!held || rank(item) < rank(held)) byName.set(item.name, item);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
