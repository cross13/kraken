import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, GitPullRequest, RefreshCw } from 'lucide-react';
import { useWorkspace, useIsMultiRepo } from '../../stores/workspace';
import { RepoSwitcher } from '../RepoSwitcher';
import { useUi, tabId } from '../../stores/ui';
import { useGit, useGitRoot, statusLetter, type ChangedFile } from '../../stores/git';
import { SidebarHeader, SidebarButton, SidebarEmpty } from '../SidebarShell';
import { cn } from '../../lib/cn';
import { parseTasks } from '../../lib/tasks';
import { groupByFolder, groupByTask, type TaskTitles } from '../../lib/changeGroups';
import { CommitBox } from '../CommitBox';
import { useT } from '../../lib/i18n';

type Grouping = 'task' | 'folder';

/**
 * The Changes side view — what differs from HEAD, one row per file. **By task**
 * (the default) groups the files under the run that last wrote them — `T3` of a
 * spec, a plan draft, the Assistant — with whatever no run wrote under *Edited
 * by hand*; **By folder** is the plain tree order. Clicking a row opens that file's diff as an editor tab; the checkbox
 * is the index (checked = staged), so the shared `CommitBox` above the list
 * takes exactly what is ticked — and says so in words, including when nothing
 * is ticked and it will take everything. Branches, sync and pull requests stay
 * in the Repository panel — this view answers one question: *what changed?*
 */
export function ChangesView() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  // Where git runs for the repository on screen, and its id for the diff tabs.
  const gitRoot = useGitRoot();
  const multi = useIsMultiRepo();
  const activeRepo = useGit((s) => s.activeRepoId);
  const diffRepo = multi ? activeRepo : undefined;
  const isRepo = useGit((s) => s.isRepo);
  const files = useGit((s) => s.files);
  const refresh = useGit((s) => s.refresh);
  const openDiff = useUi((s) => s.openDiff);
  const openOverlay = useUi((s) => s.openOverlay);
  const activeTabId = useUi((s) => s.activeTabId);
  // Group titles are translated at call time, so the language is an input.
  const lang = useUi((s) => s.guideLang);

  const [stageError, setStageError] = useState<string | null>(null);

  const authors = useGit((s) => s.authors);
  const specs = useWorkspace((s) => s.specs);
  const [grouping, setGroupingState] = useState<Grouping>(() => {
    try {
      return localStorage.getItem('octo.changesGrouping') === 'folder' ? 'folder' : 'task';
    } catch {
      return 'task';
    }
  });
  const setGrouping = (g: Grouping) => {
    setGroupingState(g);
    try {
      localStorage.setItem('octo.changesGrouping', g);
    } catch {
      // ignore (e.g. storage disabled)
    }
  };

  // A task group is titled with the task's own sentence, read from tasks.md of
  // each spec that has a task run among the authors.
  const taskSpecs = useMemo(
    () =>
      [...new Set(Object.values(authors).filter((a) => a.task_id && a.spec_id).map((a) => a.spec_id!))]
        .sort()
        .join('\n'),
    [authors]
  );
  const [titles, setTitles] = useState<TaskTitles>({});
  useEffect(() => {
    if (!root || !taskSpecs) return;
    let cancelled = false;
    void Promise.all(
      taskSpecs.split('\n').map(async (id) => {
        try {
          const spec = await window.octo.specs.read(root, id);
          const doc = parseTasks(spec.files['tasks'] ?? '');
          return [id, Object.fromEntries(doc.tasks.map((t) => [t.id, t.description]))] as const;
        } catch {
          return [id, {}] as const;
        }
      })
    ).then((entries) => {
      if (!cancelled) setTitles(Object.fromEntries(entries));
    });
    return () => {
      cancelled = true;
    };
  }, [root, taskSpecs]);

  const groups = useMemo(
    () => (grouping === 'task' ? groupByTask(files, authors, specs, titles) : groupByFolder(files)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grouping, files, authors, specs, titles, lang]
  );

  const toggle = async (f: ChangedFile) => {
    if (!gitRoot) return;
    setStageError(null);
    const args = { workspacePath: gitRoot, paths: [f.path] };
    try {
      const res = await (f.staged ? window.octo.git.unstage(args) : window.octo.git.stage(args));
      if (!res.ok) {
        setStageError(
          res.error ??
            (f.staged
              ? t(`Could not unstage ${f.path}.`, `No se pudo sacar ${f.path} del stage.`)
              : t(`Could not stage ${f.path}.`, `No se pudo poner ${f.path} en stage.`))
        );
      }
    } catch (e) {
      setStageError(String(e));
    }
    await refresh();
  };

  return (
    <>
      <SidebarHeader
        title="Changes"
        actions={
          <>
            <SidebarButton
              onClick={() => openOverlay({ kind: 'repo' })}
              title={t('Repository — branches, sync and pull requests', 'Repository — branches, sync y pull requests')}
            >
              <GitPullRequest size={13} />
            </SidebarButton>
            <SidebarButton onClick={() => void refresh()} title={t('Refresh', 'Actualizar')}>
              <RefreshCw size={13} />
            </SidebarButton>
          </>
        }
      />

      {!root ? (
        <SidebarEmpty
          title={t('No workspace', 'Sin workspace')}
          description={t('Open a folder to begin.', 'Abrí una carpeta para empezar.')}
        />
      ) : !isRepo ? (
        <>
        <RepoSwitcher className="px-2.5 pt-2.5" />
        <SidebarEmpty
          title={t('Not a git repository', 'No es un repositorio git')}
          description={t(
            'Changes are read from git. Create a branch in Repository to initialise one.',
            'Los cambios se leen de git. Creá un branch en Repository para inicializar uno.'
          )}
          action={
            <button
              onClick={() => openOverlay({ kind: 'repo' })}
              className="text-xs px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
            >
              {t('Open Repository', 'Abrir Repository')}
            </button>
          }
        />
        </>
      ) : (
        <>
          <div className="p-2.5 border-b border-ink-50/[0.06] space-y-2">
            <RepoSwitcher />
            <CommitBox />
          </div>

          {stageError && (
            <p
              role="alert"
              className="mx-2.5 mt-2 flex items-start gap-1.5 text-[11.5px] leading-snug text-danger-text"
            >
              <AlertCircle size={12} className="shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{stageError}</span>
            </p>
          )}

          <div role="group" aria-label={t('Group changes', 'Agrupar cambios')} className="flex mx-2.5 mt-2 p-0.5 rounded-lg bg-elev">
            {(['task', 'folder'] as Grouping[]).map((g) => (
              <button
                key={g}
                aria-pressed={grouping === g}
                onClick={() => setGrouping(g)}
                className={cn(
                  'flex-1 h-6 rounded-md text-[12px] transition',
                  grouping === g
                    ? 'bg-ink-950 text-ink-50 font-semibold ring-1 ring-ink-700'
                    : 'text-dim hover:text-ink-50'
                )}
              >
                {g === 'task' ? t('By task', 'Por tarea') : t('By folder', 'Por carpeta')}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto py-1.5">
            {files.length === 0 ? (
              <SidebarEmpty
                title={t('Nothing changed', 'No cambió nada')}
                description={t(
                  'The working tree matches the last commit.',
                  'El árbol de trabajo coincide con el último commit.'
                )}
              />
            ) : (
              groups.map((g) => (
                <section key={g.key || 'hand'} className="px-1.5 pb-1.5">
                  {grouping === 'folder' ? (
                    <div className="px-2 py-1 font-mono text-[11px] text-faint truncate" title={g.title}>
                      {g.title}
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 px-2 pt-1.5 pb-1">
                      <div className="flex-1 min-w-0">
                        <div
                          className={cn(
                            'flex items-baseline gap-1.5 text-[12px] font-semibold',
                            g.key ? 'text-ink-50' : 'text-faint'
                          )}
                        >
                          {g.id && <span className="font-mono shrink-0">{g.id}</span>}
                          <span className="truncate" title={g.title}>
                            {g.title}
                          </span>
                        </div>
                        {g.agent && (
                          <div className="font-mono text-[11px] text-faint truncate">@{g.agent}</div>
                        )}
                      </div>
                      {g.runId && (
                        <button
                          onClick={() => openOverlay({ kind: 'run', runId: g.runId! })}
                          title={t('Open the run that last wrote these files', 'Abrir el run que escribió estos archivos por última vez')}
                          className="shrink-0 text-[11px] text-faint hover:text-ink-50"
                        >
                          {t('Run', 'Run')}
                        </button>
                      )}
                    </div>
                  )}
                  {g.files.map((f) => {
                    // By task the folder is no longer the heading, so the row
                    // carries the whole path.
                    const name =
                      grouping === 'task' ? f.path : f.path.slice(f.path.lastIndexOf('/') + 1);
                    const active = activeTabId === tabId('diff', f.path, diffRepo);
                    return (
                      <div
                        key={f.path}
                        className={cn(
                          'flex items-center gap-2 rounded-md pl-2 pr-1.5',
                          active ? 'bg-ink-50/[0.07]' : 'hover:bg-ink-50/[0.04]'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={f.staged && !f.unstaged}
                          ref={(el) => {
                            // Partly staged: some of the file is in the index.
                            if (el) el.indeterminate = f.staged && f.unstaged;
                          }}
                          onChange={() => void toggle(f)}
                          aria-label={t(`Stage ${f.path}`, `Poner ${f.path} en stage`)}
                          title={
                            f.staged
                              ? t('Staged — untick to unstage', 'En stage — destildá para sacarlo')
                              : t('Tick to stage', 'Tildá para poner en stage')
                          }
                          className="shrink-0"
                        />
                        <button
                          onClick={() => openDiff(f.path, diffRepo)}
                          title={t(`${f.path} — open the diff against HEAD`, `${f.path} — abrir el diff contra HEAD`)}
                          className="flex-1 min-w-0 flex items-center gap-2 py-1.5 text-left"
                        >
                          <span
                            className={cn(
                              'flex-1 truncate font-mono text-[12px]',
                              active ? 'text-ink-50 font-medium' : 'text-ink-200',
                              statusLetter(f) === 'D' && 'line-through'
                            )}
                          >
                            {name}
                          </span>
                          {(f.added !== undefined || f.deleted !== undefined) && (
                            <span className="font-mono text-[11px] tabular-nums shrink-0">
                              {!!f.added && <span style={{ color: 'var(--diff-add-text)' }}>+{f.added}</span>}
                              {!!f.added && !!f.deleted && ' '}
                              {!!f.deleted && <span style={{ color: 'var(--diff-del-text)' }}>−{f.deleted}</span>}
                            </span>
                          )}
                          <StatusMark file={f} />
                        </button>
                      </div>
                    );
                  })}
                </section>
              ))
            )}
          </div>
        </>
      )}
    </>
  );
}

/** The git status letter — green for new, red for deleted, ink for modified. */
export function StatusMark({ file }: { file: ChangedFile }) {
  const t = useT();
  const l = statusLetter(file);
  const title =
    l === 'A' ? t('Added', 'Agregado') : l === 'D' ? t('Deleted', 'Borrado') : t('Modified', 'Modificado');
  return (
    <span
      title={title}
      className="w-3 text-center font-mono text-[11.5px] font-semibold shrink-0 text-ink-50"
      style={
        l === 'A'
          ? { color: 'var(--diff-add-text)' }
          : l === 'D'
            ? { color: 'var(--diff-del-text)' }
            : undefined
      }
    >
      {l}
    </span>
  );
}
