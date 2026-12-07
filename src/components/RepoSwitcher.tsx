import { useGit } from '../stores/git';
import { useIsMultiRepo } from '../stores/workspace';
import { useT } from '../lib/i18n';
import { cn } from '../lib/cn';

/**
 * Which repository the git views are looking at — only drawn in a workspace
 * made of several. One choice for the whole shell: the Changes list, the commit
 * box, the status bar's branch and the Repository panel all follow it, so the
 * branch you read and the files you commit are never from different places.
 * Each repository shows how many files it has uncommitted.
 */
export function RepoSwitcher({ className }: { className?: string }) {
  const t = useT();
  const multi = useIsMultiRepo();
  const order = useGit((s) => s.order);
  const repos = useGit((s) => s.repos);
  const active = useGit((s) => s.activeRepoId);
  const setActive = useGit((s) => s.setActiveRepo);
  if (!multi || order.length === 0) return null;

  return (
    <div
      role="group"
      aria-label={t('Repository', 'Repositorio')}
      className={cn('flex flex-wrap gap-1', className)}
    >
      {order.map((id) => {
        const r = repos[id];
        const n = r?.files.length ?? 0;
        const on = id === active;
        return (
          <button
            key={id}
            aria-pressed={on}
            onClick={() => setActive(id)}
            title={
              r?.isRepo
                ? `${r.path}${r.branch ? ` · ${r.branch}` : ''}`
                : t(`${r?.path ?? id} — not a git repository`, `${r?.path ?? id} — no es un repositorio git`)
            }
            className={cn(
              'flex items-center gap-1.5 h-6 px-2 rounded-md font-mono text-[11.5px] transition',
              on
                ? 'bg-ink-950 text-ink-50 font-semibold ring-1 ring-ink-700'
                : 'bg-elev text-dim hover:text-ink-50'
            )}
          >
            <span className="truncate max-w-[140px]">{id}</span>
            {n > 0 && <span className="tabular-nums text-agent">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}
