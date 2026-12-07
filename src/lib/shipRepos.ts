// Which repositories a spec has to be shipped in — a multi-repo workspace only.
import type { SpecMeta, WorkspaceRepo } from '../../electron/shared/types';
import { repoForPath } from '../../electron/shared/repos';
import { parseTasks } from './tasks';

export interface ShipRepo {
  repo: WorkspaceRepo;
  /** what makes it part of this spec — shown, so the list is never a mystery */
  why: ('tasks' | 'writes' | 'branch')[];
}

/**
 * The repositories a spec touched: the ones its tasks name, the ones its runs
 * wrote to, and the ones it already has a branch in. Three sources because each
 * misses something — a task can edit a sibling, a history wipe forgets the
 * writes, and a spec reopened after shipping has neither left to do.
 *
 * Deliberately not "every repository with uncommitted changes": that would pull
 * unrelated work into this spec's branch and pull request.
 */
export function touchedRepos(
  repos: readonly WorkspaceRepo[],
  meta: SpecMeta,
  tasksMd: string,
  writes: readonly string[]
): ShipRepo[] {
  const tagged = new Set(parseTasks(tasksMd).tasks.map((t) => t.repo).filter(Boolean) as string[]);
  const wrote = new Set<string>();
  for (const abs of writes) {
    const hit = repoForPath(repos, abs);
    // The spec's own documents are not a change to a repository's code.
    if (hit && !/(^|\/)\.octo\/specs\//.test(hit.rel)) wrote.add(hit.repo.id);
  }
  const out: ShipRepo[] = [];
  for (const repo of repos) {
    const why: ShipRepo['why'] = [];
    if (tagged.has(repo.id)) why.push('tasks');
    if (wrote.has(repo.id)) why.push('writes');
    if (meta.repos?.[repo.id]?.branch) why.push('branch');
    if (why.length) out.push({ repo, why });
  }
  return out;
}

const MARK_OPEN = '<!-- octo:related-prs -->';
const MARK_CLOSE = '<!-- /octo:related-prs -->';

/**
 * A pull request's description with the block naming its sibling PRs — the
 * other repositories' share of the same spec. Replaces a block written before,
 * so linking again after another PR opens does not stack them.
 */
export function withRelatedPrs(body: string, siblings: { repo: string; url: string }[]): string {
  const start = body.indexOf(MARK_OPEN);
  const end = body.indexOf(MARK_CLOSE);
  const base = (start !== -1 && end > start ? body.slice(0, start) + body.slice(end + MARK_CLOSE.length) : body).trimEnd();
  if (!siblings.length) return base;
  const block = [
    MARK_OPEN,
    '### Related pull requests',
    '',
    'This change spans several repositories. Review and merge together:',
    '',
    ...siblings.map((s) => `- \`${s.repo}\` — ${s.url}`),
    MARK_CLOSE,
  ].join('\n');
  return `${base}\n\n${block}\n`;
}
