import { useEffect, useState } from 'react';
import { AlertCircle, FolderGit2, FolderPlus, Search, Trash2 } from 'lucide-react';
import { useWorkspace } from '../stores/workspace';
import { useGit } from '../stores/git';
import { useT } from '../lib/i18n';
import { ConfirmButton } from './ConfirmButton';
import { bridgeReady, staleBridge } from '../lib/bridge';
import { IMPLICIT_REPO_ID, isMultiRepo, repoIdProblem } from '../../electron/shared/repos';
import type { RepoCandidate, WorkspaceRepo } from '../../electron/shared/types';

/**
 * The repositories this workspace is made of — `.octo/workspace.json`.
 *
 * A workspace starts as one folder that is its own repository, and stays that
 * way until a repository is added here. From then on the folder is a
 * **container**: its specs, hooks and steering cover every repository listed,
 * each task of a plan names the one it works in, and Ship opens a branch and a
 * pull request in each one a spec touched.
 *
 * An id is written into task lines (`- [ ] T1 [api]: …`) and into each spec's
 * record, so it is chosen once and never renamed here.
 */
export function WorkspaceRepos() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const repos = useWorkspace((s) => s.repos);
  const addRepo = useWorkspace((s) => s.addRepo);
  const removeRepo = useWorkspace((s) => s.removeRepo);
  const setRepoRole = useWorkspace((s) => s.setRepoRole);
  const refreshGit = useGit((s) => s.refresh);
  const multi = isMultiRepo(repos);

  const [found, setFound] = useState<RepoCandidate[]>([]);
  const [ids, setIds] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = bridgeReady('workspace', 'detectRepos');
  const detect = () => {
    if (!root || !ready) return;
    window.octo.workspace
      .detectRepos(root)
      .then(setFound)
      .catch(() => setFound([]));
  };
  useEffect(detect, [root, repos, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!root) return null;
  if (!ready) return <p className="text-[11.5px] text-faint">{staleBridge()}</p>;

  const add = async (path: string, id?: string) => {
    setBusy(true);
    setError(null);
    const res = await addRepo(path, id?.trim() || undefined);
    setBusy(false);
    if (!res.ok) setError(res.error ?? t('Could not add that repository.', 'No se pudo agregar ese repositorio.'));
    else void refreshGit();
  };

  const pick = async () => {
    const path = await window.octo.workspace.pickRepo();
    if (path) await add(path);
  };

  const remove = async (id: string) => {
    setError(null);
    const res = await removeRepo(id);
    if (!res.ok) setError(res.error ?? t('Could not remove it.', 'No se pudo quitar.'));
    else void refreshGit();
  };

  return (
    <div className="space-y-2.5">
      <p className="text-[11.5px] leading-snug text-faint">
        {multi
          ? t(
              'This workspace is made of the repositories below. A spec covers all of them: each task of its plan names one, and Ship opens a branch and a pull request in every one it touched.',
              'Este workspace está formado por los repositorios de abajo. Un spec los abarca a todos: cada tarea de su plan nombra uno, y Ship abre un branch y un pull request en cada uno que tocó.'
            )
          : t(
              'This workspace is one repository: the folder itself. Add another to work on several at once — one spec, one plan, a branch and a pull request in each repository it touches.',
              'Este workspace es un solo repositorio: la carpeta misma. Agregá otro para trabajar en varios a la vez — un spec, un plan, un branch y un pull request en cada repositorio que toque.'
            )}
      </p>

      {multi && (
        <ul className="rounded-md border border-ink-800 bg-ink-900/40 divide-y divide-ink-800">
          {repos.map((r) => (
            <RepoRow key={r.id} repo={r} onRole={(role) => void setRepoRole(r.id, role)} onRemove={() => void remove(r.id)} />
          ))}
        </ul>
      )}

      {found.length > 0 && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-ink-400 mb-1">
            {t('Found in this folder', 'Encontrados en esta carpeta')}
          </div>
          <ul className="rounded-md border border-ink-800 bg-ink-900/40 divide-y divide-ink-800">
            {found.map((c) => {
              const id = ids[c.path] ?? c.id;
              const problem = repoIdProblem(id);
              return (
                <li key={c.path} className="flex items-center gap-2 px-2 py-1.5">
                  <FolderGit2 size={12} className="text-ink-500 shrink-0" />
                  <span className="flex-1 min-w-0 truncate font-mono text-[11.5px] text-ink-200" title={c.path}>
                    {c.path.startsWith(`${root}/`) ? c.path.slice(root.length + 1) : c.path}
                  </span>
                  <input
                    value={id}
                    onChange={(e) => setIds((m) => ({ ...m, [c.path]: e.target.value }))}
                    aria-label={t(`Id for ${c.path}`, `Id para ${c.path}`)}
                    title={problem ?? t('The name tasks use for this repository. It cannot be changed later.', 'El nombre con que las tareas nombran este repositorio. No se puede cambiar después.')}
                    className="w-24 h-6 px-1.5 rounded bg-bg font-mono text-[11.5px] outline-none focus:ring-1 focus:ring-accent"
                  />
                  <button
                    onClick={() => void add(c.path, id)}
                    disabled={busy || !!problem}
                    className="h-6 px-2 rounded-md bg-elev text-[11.5px] text-ink-50 hover:bg-line disabled:opacity-40"
                  >
                    {t('Add', 'Agregar')}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex gap-1.5">
        <button
          onClick={() => void pick()}
          disabled={busy}
          className="flex-1 text-xs flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-ink-800 hover:bg-ink-700 text-ink-100 disabled:opacity-50"
        >
          <FolderPlus size={12} /> {t('Add a repository…', 'Agregar un repositorio…')}
        </button>
        <button
          onClick={detect}
          title={t('Look for git repositories inside this folder', 'Buscar repositorios git dentro de esta carpeta')}
          className="text-xs flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink-800 hover:bg-ink-700 text-ink-100"
        >
          <Search size={12} /> {t('Detect', 'Detectar')}
        </button>
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-[11.5px] leading-snug text-danger-text">
          <AlertCircle size={12} className="shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      )}
    </div>
  );
}

function RepoRow({
  repo,
  onRole,
  onRemove,
}: {
  repo: WorkspaceRepo;
  onRole: (role: string) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const [role, setRole] = useState(repo.role ?? '');
  useEffect(() => setRole(repo.role ?? ''), [repo.role]);
  if (repo.id === IMPLICIT_REPO_ID) return null;

  const state = repo.missing
    ? t('folder missing', 'falta la carpeta')
    : !repo.isGit
      ? t('not a git repository', 'no es un repositorio git')
      : repo.external
        ? t('outside this folder', 'fuera de esta carpeta')
        : null;

  return (
    <li className="px-2 py-1.5 space-y-1">
      <div className="flex items-center gap-2">
        <FolderGit2 size={12} className="text-ink-500 shrink-0" />
        <span className="font-mono text-[12px] font-semibold text-ink-50 shrink-0">{repo.id}</span>
        <span className="flex-1 min-w-0 truncate font-mono text-[11px] text-faint" title={repo.path}>
          {repo.path}
        </span>
        {state && (
          <span className={repo.missing || !repo.isGit ? 'text-[11px] text-danger-text shrink-0' : 'text-[11px] text-faint shrink-0'}>
            {state}
          </span>
        )}
        <ConfirmButton
          onConfirm={onRemove}
          confirmLabel={t('Yes, remove', 'Sí, quitar')}
          stack
          title={t(`Remove ${repo.id} from this workspace`, `Quitar ${repo.id} de este workspace`)}
          detail={t(
            `Remove "${repo.id}" from this workspace? The folder and its git history are not touched; tasks tagged [${repo.id}] stop being runnable.`,
            `¿Quitar "${repo.id}" de este workspace? La carpeta y su historial de git no se tocan; las tareas con [${repo.id}] dejan de poder correr.`
          )}
          className="shrink-0 h-6 w-6 grid place-items-center rounded text-faint hover:text-ink-50"
        >
          <Trash2 size={12} />
        </ConfirmButton>
      </div>
      <input
        value={role}
        onChange={(e) => setRole(e.target.value)}
        onBlur={() => role.trim() !== (repo.role ?? '') && onRole(role)}
        placeholder={t(
          'What is this repository? e.g. "REST API (NestJS)" — Claude reads it to place the work.',
          '¿Qué es este repositorio? ej. "API REST (NestJS)" — Claude lo lee para ubicar el trabajo.'
        )}
        className="w-full h-6 px-1.5 rounded bg-bg text-[11.5px] outline-none focus:ring-1 focus:ring-accent"
      />
    </li>
  );
}
