import { create } from 'zustand';
import { useWorkspace } from './workspace';
import type { FileAuthor, WorkspaceRepo } from '../../electron/shared/types';
import { IMPLICIT_REPO_ID, isMultiRepo, repoForPath } from '../../electron/shared/repos';

/** One row of `git status`, with line counts against HEAD when git has them. */
export type ChangedFile = Awaited<
  ReturnType<typeof window.octo.git.listChanges>
>['files'][number];

/**
 * The working tree as the shell sees it: the branch and the files that differ
 * from HEAD. One store so the activity-bar badge, the Changes side view, the
 * Explorer's decorations and the status bar can never disagree about what
 * changed — they used to each ask git on their own schedule.
 */
export interface RepoGit {
  /** `WorkspaceRepo.id` */
  id: string;
  name: string;
  /** where git runs for this repository */
  path: string;
  isRepo: boolean;
  branch: string | null;
  files: ChangedFile[];
  authors: Record<string, FileAuthor>;
  hasOrigin: boolean;
  ahead: number;
  behind: number;
  upstream: string | null;
  error: string | null;
}

/**
 * A workspace may be made of several repositories. `repos` holds each one's
 * working tree; the fields below it are **the active repository's** — the one
 * the Changes view, the status bar, the commit box and the Repository panel
 * are looking at. With a single repository that is simply the workspace, as it
 * always was.
 */
interface GitStore {
  repos: Record<string, RepoGit>;
  /** repository ids, in manifest order */
  order: string[];
  activeRepoId: string;
  setActiveRepo: (id: string) => void;
  isRepo: boolean;
  branch: string | null;
  files: ChangedFile[];
  /**
   * The run that last wrote each changed file, by repository-relative path —
   * only when that run is newer than HEAD. A file committed after its run and
   * then edited by hand is yours, not the run's.
   */
  authors: Record<string, FileAuthor>;
  /** an `origin` remote exists — what makes "push after commit" possible at all */
  hasOrigin: boolean;
  /** commits not on the upstream yet / on the upstream and not here */
  ahead: number;
  behind: number;
  upstream: string | null;
  /** git has answered at least once for this workspace */
  ready: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const EMPTY = {
  isRepo: false,
  branch: null,
  files: [] as ChangedFile[],
  authors: {} as Record<string, FileAuthor>,
  hasOrigin: false,
  ahead: 0,
  behind: 0,
  upstream: null,
  error: null,
};

function authorsOf(
  root: string,
  files: ChangedFile[],
  written: FileAuthor[],
  headAt?: string
): Record<string, FileAuthor> {
  const changed = new Set(files.map((f) => f.path));
  const since = headAt ? Date.parse(headAt) : 0;
  const out: Record<string, FileAuthor> = {};
  for (const a of written) {
    // Tool calls name files absolutely; git names them from the repository.
    const rel = a.path.startsWith(`${root}/`) ? a.path.slice(root.length + 1) : a.path;
    if (!changed.has(rel) || Date.parse(a.last_at) < since) continue;
    const prev = out[rel];
    if (!prev || prev.last_at < a.last_at) out[rel] = a;
  }
  return out;
}

const EMPTY_ALL = { ...EMPTY, repos: {} as Record<string, RepoGit>, order: [] as string[] };

/** The single-repo fields, taken from one repository. */
const mirror = (r: RepoGit | undefined) =>
  r
    ? {
        isRepo: r.isRepo,
        branch: r.branch,
        files: r.files,
        authors: r.authors,
        hasOrigin: r.hasOrigin,
        ahead: r.ahead,
        behind: r.behind,
        upstream: r.upstream,
        error: r.error,
      }
    : EMPTY;

async function readRepo(repo: WorkspaceRepo, written: FileAuthor[]): Promise<RepoGit> {
  const base = { id: repo.id, name: repo.id === IMPLICIT_REPO_ID ? repo.name : repo.id, path: repo.path };
  if (repo.missing) return { ...base, ...EMPTY, error: 'The folder is missing.' };
  const [status, changes] = await Promise.all([
    window.octo.git.status(repo.path),
    window.octo.git.listChanges(repo.path),
  ]);
  return {
    ...base,
    isRepo: status.isRepo,
    branch: status.isRepo ? status.branch : null,
    files: changes.ok ? changes.files : [],
    authors: changes.ok ? authorsOf(repo.path, changes.files, written, changes.headAt) : {},
    hasOrigin: status.isRepo && status.hasOrigin,
    ahead: status.ahead ?? 0,
    behind: status.behind ?? 0,
    upstream: status.upstream ?? null,
    error: changes.ok ? null : (changes.error ?? null),
  };
}

let inflight: Promise<void> | null = null;
// A refresh asked for while one is running must not be answered with the older
// read: a commit that lands mid-flight would leave its own files listed.
let queued = false;

async function readOnce(
  set: (p: Partial<GitStore>) => void,
  get: () => GitStore
): Promise<void> {
  const ws = useWorkspace.getState();
  const root = ws.root;
  if (!root) {
    set({ ...EMPTY_ALL, ready: false });
    return;
  }
  // Before the workspace has listed its repositories there is still the folder.
  const list: WorkspaceRepo[] = ws.repos.length
    ? ws.repos
    : [{ id: IMPLICIT_REPO_ID, name: root.split('/').pop() ?? root, path: root, realPath: root, isGit: true, external: false, missing: false }];
  try {
    // History is a mirror, never a dependency: without it the list is
    // simply ungrouped.
    const written = await window.octo.history.fileAuthors(root).catch(() => [] as FileAuthor[]);
    const read = await Promise.all(list.map((r) => readRepo(r, written)));
    // The workspace may have changed while git was running.
    if (useWorkspace.getState().root !== root) return;
    const repos = Object.fromEntries(read.map((r) => [r.id, r]));
    const order = read.map((r) => r.id);
    const activeRepoId = order.includes(get().activeRepoId) ? get().activeRepoId : (order[0] ?? IMPLICIT_REPO_ID);
    set({ repos, order, activeRepoId, ...mirror(repos[activeRepoId]), ready: true });
  } catch (e) {
    set({ error: String(e) });
  }
}

export const useGit = create<GitStore>((set, get) => ({
  ...EMPTY_ALL,
  activeRepoId: IMPLICIT_REPO_ID,
  setActiveRepo: (id) => {
    const r = get().repos[id];
    if (r) set({ activeRepoId: id, ...mirror(r) });
  },
  ready: false,
  refresh: () => {
    // Callers are a poll, a focus listener and a dozen buttons: collapse them.
    if (inflight) {
      queued = true;
      return inflight;
    }
    inflight = (async () => {
      try {
        do {
          queued = false;
          await readOnce(set, get);
        } while (queued);
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  },
}));

/** Single-letter status for a file row: A(dded) · M(odified) · D(eleted). */
export function statusLetter(f: ChangedFile): 'A' | 'M' | 'D' {
  if (f.untracked || f.status.includes('A')) return 'A';
  if (f.status.includes('D')) return 'D';
  return 'M';
}

/**
 * Where git runs for the active repository — the folder to hand to every
 * `git:*` / `github:*` call and to join a git-relative path onto. The workspace
 * folder itself when there is a single repository.
 */
export function useGitRoot(): string | null {
  const root = useWorkspace((s) => s.root);
  const path = useGit((s) => s.repos[s.activeRepoId]?.path);
  return path ?? root;
}

/** The same outside React, with what a spec-aware call needs to record its result. */
export function gitTarget(repoId?: string | null): {
  cwd: string | null;
  repoId: string | undefined;
  specRoot: string | undefined;
} {
  const ws = useWorkspace.getState();
  const g = useGit.getState();
  const id = repoId ?? g.activeRepoId;
  const multi = isMultiRepo(ws.repos);
  return {
    cwd: g.repos[id]?.path ?? ws.repos.find((r) => r.id === id)?.path ?? ws.root,
    repoId: multi ? id : undefined,
    specRoot: multi ? (ws.root ?? undefined) : undefined,
  };
}

/**
 * A file on disk, as git sees it: which repository owns it, its path there,
 * and its change against HEAD if it has one.
 */
export function useFileChange(abs: string | null | undefined): {
  repoId: string | null;
  rel: string | null;
  change: ChangedFile | undefined;
} {
  const repos = useWorkspace((s) => s.repos);
  const hit = abs ? repoForPath(repos, abs) : null;
  const repoId = hit?.repo.id ?? null;
  const rel = hit?.rel || null;
  const change = useGit((s) =>
    repoId && rel ? s.repos[repoId]?.files.find((f) => f.path === rel) : undefined
  );
  return { repoId: rel ? repoId : null, rel, change };
}

/** Does anything under this folder differ from HEAD, in whichever repository holds it? */
export function useDirChanged(abs: string): boolean {
  return useGit((s) => {
    for (const id of s.order) {
      const r = s.repos[id];
      if (!r || r.files.length === 0) continue;
      // The repository sits inside the folder: any change counts.
      if (r.path === abs || r.path.startsWith(`${abs}/`)) return true;
      if (abs.startsWith(`${r.path}/`)) {
        const rel = abs.slice(r.path.length + 1);
        if (r.files.some((f) => f.path.startsWith(`${rel}/`))) return true;
      }
    }
    return false;
  });
}

/** Files that differ from HEAD across every repository of the workspace. */
export const useChangeCount = () =>
  useGit((s) => s.order.reduce((n, id) => n + (s.repos[id]?.files.length ?? 0), 0));

/** Is this absolute path changed, and how? Looks in whichever repository owns it. */
export function changedFileAt(abs: string): ChangedFile | null {
  const hit = repoForPath(useWorkspace.getState().repos, abs);
  if (!hit) return null;
  return useGit.getState().repos[hit.repo.id]?.files.find((f) => f.path === hit.rel) ?? null;
}
