// Renderer-side helpers for a workspace made of several repositories. The pure
// model (ids, path ownership, per-repo spec state) is in
// `electron/shared/repos.ts`; this adds what only the renderer needs: where a
// run starts, and the sentences a prompt carries about it.
import type { ClaudeStreamPayload, WorkspaceRepo } from '../../electron/shared/types';
import { IMPLICIT_REPO_ID, isMultiRepo, repoById } from '../../electron/shared/repos';

/**
 * Where a run starts. A run tied to one repository starts inside it — the CLI
 * then reads that repository's CLAUDE.md, and its checkpoint is that
 * repository's — while its history stays the workspace's. Anything else starts
 * at the workspace folder, exactly as before. The other repositories are made
 * reachable by the main process.
 */
export function runTarget(
  root: string | null,
  repos: readonly WorkspaceRepo[],
  repoId?: string | null
): Pick<ClaudeStreamPayload, 'cwd' | 'workspaceRoot' | 'repoId'> {
  const repo = isMultiRepo(repos) && repoId ? repoById(repos, repoId) : null;
  if (!root || !repo || repo.missing) return { cwd: root };
  return { cwd: repo.path, workspaceRoot: root, repoId: repo.id };
}

const list = (repos: readonly WorkspaceRepo[]) =>
  repos.map((r) => `\`${r.id}\`${r.role ? ` (${r.role})` : ''}`).join(', ');

/** What a plan draft is told on top of the usual contract. Empty for one repo. */
export function multiRepoPlanRule(repos: readonly WorkspaceRepo[]): string {
  if (!isMultiRepo(repos)) return '';
  const a = repos[0].id;
  return `**This workspace is made of several repositories:** ${list(repos)}. Look in each one the work touches before you write.

- In \`## Affected files\`, write every path as \`<repo-id>/<path>:<line>\` — e.g. \`${a}/src/index.ts:42\`.
- **Every task belongs to exactly one repository.** Name it in brackets right after the id: \`- [ ] T1 [${a}]: <description> — _outcome: ..._\`, or \`- [ ] T1 [${a}] @agent-name: …\` with an agent. A task without that tag cannot run.
- A change that spans two repositories is two tasks; the one that depends on the other goes in a later wave (\`### Wave 2 (depends on T1)\`). Tasks in different repositories never collide, so they can share a wave.
- When one repository consumes what another exposes (an endpoint, an event, a package), write that contract once, as code, in the plan — both tasks implement against it.`;
}

/** The same for a tasks.md draft or revision. */
export function multiRepoTasksRule(repos: readonly WorkspaceRepo[]): string {
  if (!isMultiRepo(repos)) return '';
  return `**This workspace is made of several repositories:** ${list(repos)}. Every task belongs to exactly one — keep (or add) its tag in brackets right after the id, \`- [ ] T1 [${repos[0].id}]: …\`. Split a task that would have to change two repositories.`;
}

/** How a repository is named in the interface: its id, or the folder for the implicit one. */
export const repoLabel = (repo: WorkspaceRepo) => (repo.id === IMPLICIT_REPO_ID ? repo.name : repo.id);
