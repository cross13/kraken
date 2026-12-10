import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, GitBranch, Loader2, Plus, Search } from 'lucide-react';
import { gitTarget, useGit } from '../../stores/git';
import { RepoSwitcher } from '../RepoSwitcher';
import { branchNameProblem, isSharedBranch } from '../../lib/branches';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';

type Branch = { name: string; current: boolean; upstream?: string };

/**
 * The branch the next job works on — chosen **before** it starts, because
 * every job on Home starts writing (a spec, a draft, a task run) on whatever
 * branch is checked out. Picking one is a real `git checkout` of the active
 * repository (uncommitted changes ride along when git allows it; when it
 * refuses, nothing moves and the reason is shown). *New branch* cuts one from
 * where you are. The same branch the status bar shows — there is one HEAD.
 */
export function BranchPicker({ onError, label }: { onError: (m: string) => void; label?: string }) {
  const t = useT();
  const isRepo = useGit((s) => s.isRepo);
  const ready = useGit((s) => s.ready);
  const current = useGit((s) => s.branch);
  const dirty = useGit((s) => s.files.length);
  const activeRepoId = useGit((s) => s.activeRepoId);
  const refresh = useGit((s) => s.refresh);

  const [open, setOpen] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const { cwd } = gitTarget();
    if (!cwd) return;
    const res = await window.octo.git.listBranches(cwd).catch(() => null);
    setBranches(res?.ok ? res.branches : []);
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load, activeRepoId, current]);

  // Outside click / Esc close it — a popover, not a modal.
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc closes the list, not the panel the picker may be sitting in.
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('mousedown', down);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);

  const q = query.trim();
  const shown = useMemo(
    () => branches.filter((b) => !q || b.name.toLowerCase().includes(q.toLowerCase())),
    [branches, q]
  );
  const canCreate = Boolean(q) && !branches.some((b) => b.name === q) && branchNameProblem(q) === null;

  const finish = async () => {
    setBusy(null);
    setQuery('');
    setOpen(false);
    await refresh();
  };

  const switchTo = async (name: string) => {
    if (name === current || busy) return;
    const where = gitTarget();
    if (!where.cwd) return;
    setBusy(name);
    const res = await window.octo.git
      .checkout({ workspacePath: where.cwd, branch: name })
      .catch((e) => ({ ok: false as const, error: String(e), output: '' }));
    if (!res.ok) {
      setBusy(null);
      onError(`${t('Could not switch to', 'No se pudo cambiar a')} ${name}: ${res.error ?? ''}`);
      return;
    }
    await finish();
  };

  const create = async () => {
    if (!canCreate || busy) return;
    const where = gitTarget();
    if (!where.cwd) return;
    setBusy('__new__');
    const res = await window.octo.git
      .createBranch({ workspacePath: where.cwd, branch: q })
      .catch((e) => ({ ok: false as const, error: String(e), output: '' }));
    if (!res.ok) {
      setBusy(null);
      onError(`${t('The branch was not created', 'No se creó la rama')}: ${res.error ?? ''}`);
      return;
    }
    await finish();
  };

  if (!ready) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 pb-3.5 mb-0.5 border-b border-ink-800">
      <span className="text-[12px] font-medium text-faint">{label ?? t('Work on', 'Trabajar en')}</span>
      <RepoSwitcher />
      {!isRepo ? (
        <span className="text-[12px] text-faint">
          {t('not a git repository', 'no es un repositorio git')}
        </span>
      ) : (
        <div ref={box} className="relative">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="h-8 max-w-[280px] pl-2.5 pr-2 rounded-[9px] border border-ink-800 bg-ink-950 hover:border-ink-600 flex items-center gap-1.5 text-[12.5px] text-ink-50 transition"
          >
            <GitBranch size={13} className="shrink-0 text-dim" />
            <span className="font-mono truncate">{current ?? t('detached HEAD', 'HEAD separado')}</span>
            <ChevronDown size={13} className="shrink-0 text-dim" />
          </button>
          {open && (
            <div className="absolute z-30 left-0 top-full mt-1.5 w-[320px] rounded-xl border border-ink-800 bg-card shadow-xl overflow-hidden">
              <div className="flex items-center gap-2 px-3 h-10 border-b border-ink-800">
                <Search size={13} className="text-faint shrink-0" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    if (shown.length === 1 && !canCreate) void switchTo(shown[0].name);
                    else if (canCreate) void create();
                  }}
                  placeholder={t('Find or name a new branch', 'Buscar o nombrar una rama nueva')}
                  className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px] text-ink-50 placeholder:text-faint"
                />
              </div>
              <ul role="listbox" className="max-h-[260px] overflow-y-auto py-1">
                {shown.map((b) => (
                  <li key={b.name}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={b.name === current}
                      disabled={Boolean(busy)}
                      onClick={() => void switchTo(b.name)}
                      className={cn(
                        'w-full flex items-center gap-2 px-3 h-8 text-left text-[12.5px] transition hover:bg-elev disabled:opacity-60',
                        b.name === current ? 'text-ink-50 font-semibold' : 'text-dim'
                      )}
                    >
                      <span className="w-3.5 shrink-0">
                        {busy === b.name ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : b.name === current ? (
                          <Check size={13} />
                        ) : null}
                      </span>
                      <span className="font-mono truncate">{b.name}</span>
                      {isSharedBranch(b.name) && (
                        <span className="ml-auto shrink-0 text-[10.5px] text-faint">{t('shared', 'compartida')}</span>
                      )}
                    </button>
                  </li>
                ))}
                {shown.length === 0 && !canCreate && (
                  <li className="px-3 py-2 text-[12px] text-faint">{t('No branch matches.', 'Ninguna rama coincide.')}</li>
                )}
              </ul>
              {canCreate && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void create()}
                  className="w-full flex items-center gap-2 px-3 h-9 border-t border-ink-800 text-left text-[12.5px] text-ink-50 hover:bg-elev transition disabled:opacity-60"
                >
                  {busy === '__new__' ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  <span className="truncate">
                    {t('New branch', 'Rama nueva')} <span className="font-mono">{q}</span>{' '}
                    {t('from', 'desde')} <span className="font-mono">{current ?? 'HEAD'}</span>
                  </span>
                </button>
              )}
              {dirty > 0 && (
                <p className="m-0 px-3 py-2 border-t border-ink-800 text-[11.5px] text-faint">
                  {t(
                    `${dirty} uncommitted file(s) come along when git allows it.`,
                    `${dirty} archivo(s) sin commitear vienen con vos si git lo permite.`
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {isRepo && current && isSharedBranch(current) && (
        <span className="text-[11.5px] text-faint">
          {t('shared branch — Ship will ask for one of the spec’s own', 'rama compartida — Ship te va a pedir una propia del spec')}
        </span>
      )}
    </div>
  );
}
