import { useEffect, useState, useCallback } from 'react';
import {
  GitPullRequest,
  GitMerge,
  GitBranch,
  GitCommit,
  ExternalLink,
  Plus,
  RefreshCw,
  Check,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  Search,
  X,
  ChevronRight,
  ArrowDownToLine,
  ArrowUpFromLine,
} from 'lucide-react';
import { ConfirmButton } from '../ConfirmButton';
import { CommitBox } from '../CommitBox';
import { PrComposer } from '../views/PrComposer';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useGit, useGitRoot, gitTarget } from '../../stores/git';
import { RepoSwitcher } from '../RepoSwitcher';
import { specRepoState } from '../../../electron/shared/repos';
import type {
  GitHubRepoInfo,
  GitHubAuthStatus,
  PullRequestMeta,
  SpecMeta,
} from '../../../electron/shared/types';

interface GitStatus {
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
}

type Filter = 'open' | 'all';

/** The spec you're working on — the spec surface's active spec. */
function useActiveSpec(): SpecMeta | null {
  const id = useUi((s) => s.activeSpecId);
  const specs = useWorkspace((s) => s.specs);
  if (!id) return null;
  return specs.find((s) => s.id === id) ?? null;
}

/**
 * **Repository** — the overlay behind the branch control. It leads with what
 * only it does: sync with the remote, switch and create branches, list, open
 * and merge pull requests, and say whether GitHub is connected.
 *
 * What it deliberately does *not* have is a second change list. Reading and
 * staging files is the Changes side view; here the working tree is one line
 * and the same `CommitBox` Changes and Ship use, so a commit behaves the same
 * wherever it is made. Opening a PR is the same `PrComposer` Ship uses.
 */
export function SourceControlView(_props: { variant?: 'panel' | 'page' } = {}) {
  const t = useT();
  // Git runs in the active repository — the workspace folder itself unless the
  // workspace is made of several, where the switcher under the title picks one.
  const root = useGitRoot();
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const refreshGit = useGit((s) => s.refresh);
  const spec = useActiveSpec();

  const [status, setStatus] = useState<GitStatus | null>(null);
  const [tokenStatus, setTokenStatus] = useState<GitHubAuthStatus | null>(null);
  const [repo, setRepo] = useState<GitHubRepoInfo | null>(null);
  const [prs, setPrs] = useState<PullRequestMeta[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [loadingPrs, setLoadingPrs] = useState(false);
  const [creating, setCreating] = useState(false);

  const refreshStatus = useCallback(async () => {
    if (!root) {
      setStatus(null);
      return;
    }
    try {
      setStatus(await window.octo.git.status(root));
    } catch {
      setStatus(null);
    }
  }, [root]);

  const refreshToken = useCallback(async () => {
    const s = await window.octo.github.status();
    setTokenStatus(s);
    return s;
  }, []);

  const loadPrs = useCallback(
    async (f: Filter) => {
      if (!root) return;
      setLoadingPrs(true);
      try {
        const info = await window.octo.github.repoInfo(root);
        setRepo(info);
        if (!info.ok) {
          setPrs([]);
          return;
        }
        const res = await window.octo.github.listPrs({ cwd: root, state: f });
        setPrs(res.ok ? res.data ?? [] : []);
      } finally {
        setLoadingPrs(false);
      }
    },
    [root]
  );

  useEffect(() => {
    refreshStatus();
    const timer = setInterval(refreshStatus, 5000);
    return () => clearInterval(timer);
  }, [refreshStatus]);

  useEffect(() => {
    refreshToken()
      .then((s) => {
        if (s.loggedIn) loadPrs(filter);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken, loadPrs]);

  if (!root) {
    return (
      <div className="h-full grid place-items-center bg-ink-950 px-6">
        <div className="text-center max-w-sm">
          <div className="w-12 h-12 mx-auto grid place-items-center rounded-2xl bg-elev text-dim mb-4">
            <GitBranch size={22} />
          </div>
          <h3 className="font-display text-base font-semibold text-ink-50 mb-1.5">
            {t('No project open', 'No hay proyecto abierto')}
          </h3>
          <p className="text-[13px] text-dim leading-relaxed">
            {t(
              'Open a project directory to sync, switch branches and manage pull requests.',
              'Abrí la carpeta de un proyecto para sincronizar, cambiar de branch y manejar pull requests.'
            )}
          </p>
        </div>
      </div>
    );
  }

  const doRefresh = () => {
    refreshStatus();
    void refreshGit();
    refreshToken().catch(() => undefined);
    loadPrs(filter);
  };
  const onChanged = () => {
    refreshStatus();
    void refreshGit();
    refreshAll();
  };

  const repoLabel = repo?.ok ? `${repo.owner}/${repo.repo}` : root.split('/').filter(Boolean).pop();

  return (
    <div className="h-full overflow-y-auto bg-ink-950">
      <div className="k-wide py-6">
        {/* The overlay's own bar already says REPOSITORY; this line says which. */}
        <div className="flex items-center gap-3 mb-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[20px] font-semibold text-ink-50 leading-tight truncate">
              {repoLabel}
            </h1>
            {spec && (
              <p className="text-[11.5px] text-faint truncate">
                {t('Working on spec', 'Trabajando en el spec')} · {spec.name}
              </p>
            )}
            <RepoSwitcher className="mt-2" />
          </div>
          <button
            type="button"
            onClick={doRefresh}
            className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg bg-elev text-ink-100 hover:bg-line transition shrink-0"
          >
            <RefreshCw size={13} className={loadingPrs ? 'animate-spin' : ''} /> {t('Refresh', 'Actualizar')}
          </button>
        </div>

        <div className="rounded-2xl bg-card overflow-hidden mb-5">
          <StatusStrip status={status} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <div className="rounded-2xl bg-card overflow-hidden">
            <SyncSection root={root} status={status} onChanged={onChanged} />
            <BranchSection root={root} spec={spec} status={status} onChanged={onChanged} />
            <WorkingTreeSection spec={spec} status={status} onChanged={onChanged} />
          </div>
          <div className="rounded-2xl bg-card overflow-hidden">
            <PullRequestSection
              root={root}
              spec={spec}
              repo={repo}
              tokenStatus={tokenStatus}
              prs={prs}
              filter={filter}
              loading={loadingPrs}
              creating={creating}
              onFilter={(f) => {
                setFilter(f);
                loadPrs(f);
              }}
              onTokenSaved={() =>
                refreshToken()
                  .then(() => loadPrs(filter))
                  .catch(() => undefined)
              }
              onCreating={setCreating}
              onChanged={() => {
                loadPrs(filter);
                refreshAll();
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusStrip({ status }: { status: GitStatus | null }) {
  const t = useT();
  const changed = status ? status.staged + status.unstaged + status.untracked : 0;
  return (
    <div className="px-3 py-2.5 flex items-center gap-1.5 flex-wrap">
      {!status || !status.isRepo ? (
        <span className="text-[11px] px-1.5 py-0.5 rounded bg-warn/15 text-warn">
          {t(
            'not a git repository — creating a branch initialises one',
            'no es un repositorio git — al crear un branch se inicializa uno'
          )}
        </span>
      ) : (
        <>
          {status.branch && (
            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-ink-800 text-ink-200 flex items-center gap-1">
              <GitBranch size={10} />
              {status.branch}
            </span>
          )}
          {status.hasChanges && (
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-warn/15 text-warn">
              {changed === 1 ? t('1 changed file', '1 archivo cambiado') : t(`${changed} changed files`, `${changed} archivos cambiados`)}
            </span>
          )}
          {status.ahead > 0 && (
            <span
              title={t('Commits not pushed yet', 'Commits sin pushear')}
              className="text-[11px] px-1.5 py-0.5 rounded bg-ink-800 text-ink-100"
            >
              ↑{status.ahead}
            </span>
          )}
          {status.behind > 0 && (
            <span
              title={t('Commits on the remote you do not have', 'Commits del remote que no tenés')}
              className="text-[11px] px-1.5 py-0.5 rounded bg-bad/15 text-bad"
            >
              ↓{status.behind}
            </span>
          )}
          {!status.hasOrigin && (
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-ink-800 text-ink-400">
              {t('no origin remote', 'sin remote origin')}
            </span>
          )}
        </>
      )}
    </div>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="px-3 py-3 border-b border-ink-800/60">
      <h3 className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-ink-300 font-semibold mb-2">
        {icon} {title}
      </h3>
      {children}
    </section>
  );
}

function SyncSection({
  root,
  status,
  onChanged,
}: {
  root: string;
  status: GitStatus | null;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<'pull' | 'push' | 'fetch' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const t = useT();

  if (!status?.isRepo) return null;

  const hasOrigin = status.hasOrigin;
  const { ahead, behind, upstream } = status;

  const run = async (
    kind: 'pull' | 'push' | 'fetch',
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okNote: string
  ) => {
    setBusy(kind);
    setErr(null);
    setNote(null);
    let res: { ok: boolean; error?: string };
    try {
      res = await fn();
    } catch (e) {
      res = { ok: false, error: String(e) };
    }
    setBusy(null);
    if (!res.ok) {
      setErr(res.error ?? t(`git ${kind} failed.`, `Falló git ${kind}.`));
      return;
    }
    setNote(okNote);
    onChanged();
  };

  return (
    <Section icon={<RefreshCw size={12} />} title="Sync">
      {!hasOrigin ? (
        <p className="text-[11px] text-ink-500 leading-snug">
          {t(
            'No origin remote. Add one from a terminal to pull and push.',
            'No hay remote origin. Agregá uno desde una terminal para hacer pull y push.'
          )}
        </p>
      ) : (
        <>
          <div className="flex items-center gap-2 text-[11px] mb-2">
            {upstream ? (
              <span className="text-ink-400 font-mono truncate">{upstream}</span>
            ) : (
              <span className="text-ink-500">{t('no upstream yet', 'todavía sin upstream')}</span>
            )}
            <span className="ml-auto flex items-center gap-1.5">
              {behind > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-bad/15 text-bad">↓{behind}</span>
              )}
              {ahead > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-ink-800 text-ink-100">↑{ahead}</span>
              )}
              {upstream && ahead === 0 && behind === 0 && (
                <span className="flex items-center gap-1 text-ok">
                  <Check size={11} /> {t('up to date', 'al día')}
                </span>
              )}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <SyncButton
              onClick={() => run('pull', () => window.octo.git.pull(root), t('Pulled.', 'Pull hecho.'))}
              busy={busy === 'pull'}
              disabled={!!busy}
              primary={behind > 0}
              icon={<ArrowDownToLine size={12} />}
              label="Pull"
              count={behind}
            />
            <SyncButton
              onClick={() => run('push', () => window.octo.git.push(root), t('Pushed.', 'Push hecho.'))}
              busy={busy === 'push'}
              disabled={!!busy}
              primary={ahead > 0 && behind === 0}
              icon={<ArrowUpFromLine size={12} />}
              label="Push"
              count={ahead}
            />
            <SyncButton
              onClick={() =>
                run('fetch', () => window.octo.git.fetch(root), t('Fetched.', 'Fetch hecho.'))
              }
              busy={busy === 'fetch'}
              disabled={!!busy}
              icon={<RefreshCw size={12} />}
              label="Fetch"
            />
          </div>
        </>
      )}

      {note && !err && (
        <div className="mt-1.5 text-[10px] text-ok flex items-center gap-1">
          <Check size={10} /> {note}
        </div>
      )}
      {err && (
        <div className="mt-1.5 text-[10px] text-bad flex items-start gap-1">
          <AlertCircle size={11} className="mt-0.5 shrink-0" />
          <span className="leading-snug">{err}</span>
        </div>
      )}
    </Section>
  );
}

function SyncButton({
  onClick,
  busy,
  disabled,
  primary,
  icon,
  label,
  count,
}: {
  onClick: () => void;
  busy: boolean;
  disabled: boolean;
  primary?: boolean;
  icon: React.ReactNode;
  label: string;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition disabled:opacity-40',
        primary
          ? 'bg-accent text-accent-fg hover:opacity-90'
          : 'bg-ink-800 text-ink-100 hover:bg-ink-700'
      )}
    >
      {busy ? <Loader2 size={12} className="animate-spin" /> : icon}
      {label}
      {!!count && count > 0 && (
        <span className={cn('font-mono', primary ? 'opacity-90' : 'text-ink-400')}>
          {count}
        </span>
      )}
    </button>
  );
}

interface BranchInfo {
  name: string;
  current: boolean;
  upstream?: string;
}

function BranchSection({
  root,
  spec,
  status,
  onChanged,
}: {
  root: string;
  spec: SpecMeta | null;
  status: GitStatus | null;
  onChanged: () => void;
}) {
  const [branches, setBranches] = useState<BranchInfo[]>([]);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null); // branch name being switched, or '__new__'
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const t = useT();

  const onBranch = status?.branch ?? null;

  const loadBranches = useCallback(async () => {
    try {
      const res = await window.octo.git.listBranches(root);
      setBranches(res.ok ? res.branches : []);
    } catch {
      setBranches([]);
    }
  }, [root]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches, onBranch]);

  const suggestedNew = spec ? `octo/${spec.id}` : '';

  const switchTo = async (name: string) => {
    if (name === onBranch) return;
    setBusy(name);
    setErr(null);
    const where = gitTarget();
    const res = await window.octo.git.checkout({
      workspacePath: root,
      specId: spec?.id,
      branch: name,
      specRoot: where.specRoot,
      repoId: where.repoId,
    });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error ?? t('Could not switch branch.', 'No se pudo cambiar de branch.'));
      return;
    }
    await loadBranches();
    onChanged();
  };

  const createBranch = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy('__new__');
    setErr(null);
    const where = gitTarget();
    const res = await window.octo.git.createBranch({
      workspacePath: root,
      specId: spec?.id,
      branch: name,
      specRoot: where.specRoot,
      repoId: where.repoId,
    });
    setBusy(null);
    if (!res.ok) {
      setErr(res.error ?? t('Could not create the branch.', 'No se pudo crear el branch.'));
      return;
    }
    setCreating(false);
    setNewName('');
    await loadBranches();
    onChanged();
  };

  const filtered = branches.filter((b) =>
    b.name.toLowerCase().includes(filter.trim().toLowerCase())
  );

  return (
    <Section icon={<GitBranch size={12} />} title="Branches">
      {onBranch ? (
        <div className="flex items-center gap-1.5 text-[11px] text-ink-300 mb-2">
          <CheckCircle2 size={12} className="text-ok shrink-0" />
          <span className="text-ink-400">{t('On', 'En')}</span>
          <code className="font-mono text-ink-100 truncate">{onBranch}</code>
        </div>
      ) : (
        <div className="text-[11px] text-ink-500 mb-2">
          {status?.isRepo === false
            ? t(
                'Not a git repository yet — create a branch to initialise one.',
                'Todavía no es un repositorio git — creá un branch para inicializar uno.'
              )
            : t('Detached HEAD.', 'HEAD suelto (detached).')}
        </div>
      )}

      {branches.length > 5 && (
        <div className="relative mb-1.5">
          <Search
            size={11}
            className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-500"
          />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('Filter branches…', 'Filtrar branches…')}
            aria-label={t('Filter branches', 'Filtrar branches')}
            className="w-full text-[11px] pl-6 pr-2 py-1 rounded-md bg-ink-950 border border-ink-800 focus:border-accent outline-none"
          />
        </div>
      )}

      {branches.length > 0 && (
        <div className="rounded-md border border-ink-800 bg-ink-950/60 max-h-48 overflow-y-auto divide-y divide-ink-800/60">
          {filtered.length === 0 ? (
            <div className="text-[11px] text-ink-500 px-2 py-2">{t('No matches.', 'Sin coincidencias.')}</div>
          ) : (
            filtered.map((b) => (
              <button
                key={b.name}
                onClick={() => switchTo(b.name)}
                disabled={!!busy || b.current}
                title={b.current ? t('Current branch', 'Branch actual') : t(`Switch to ${b.name}`, `Cambiar a ${b.name}`)}
                className={cn(
                  'w-full flex items-center gap-2 px-2 py-1.5 text-left text-[12px] transition group',
                  b.current
                    ? 'bg-ink-50/[0.06] text-ink-50 cursor-default'
                    : 'text-ink-200 hover:bg-ink-800/60 disabled:opacity-50'
                )}
              >
                <GitBranch
                  size={11}
                  className={cn('shrink-0', b.current ? 'text-ink-50' : 'text-ink-500')}
                />
                <span className="font-mono truncate flex-1 min-w-0">{b.name}</span>
                {b.upstream && (
                  <span className="text-[9px] text-ink-600 truncate shrink-0">
                    {b.upstream}
                  </span>
                )}
                {busy === b.name ? (
                  <Loader2 size={11} className="animate-spin text-dim shrink-0" />
                ) : b.current ? (
                  <Check size={12} className="text-ink-50 shrink-0" />
                ) : (
                  <ChevronRight
                    size={12}
                    className="text-ink-600 opacity-0 group-hover:opacity-100 shrink-0"
                  />
                )}
              </button>
            ))
          )}
        </div>
      )}

      {/* Create new branch */}
      {creating ? (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') createBranch();
              if (e.key === 'Escape') {
                setCreating(false);
                setNewName('');
              }
            }}
            placeholder={suggestedNew || 'feature/branch-name'}
            aria-label={t('New branch name', 'Nombre del branch nuevo')}
            className="flex-1 min-w-0 text-[12px] font-mono px-2 py-1 rounded-md bg-ink-950 border border-ink-800 focus:border-accent outline-none"
          />
          <button
            onClick={createBranch}
            disabled={!newName.trim() || busy === '__new__'}
            className="shrink-0 text-[11px] flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent text-accent-fg hover:opacity-90 disabled:opacity-40"
          >
            {busy === '__new__' ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <Plus size={11} />
            )}
            {t('Create', 'Crear')}
          </button>
          <button
            onClick={() => {
              setCreating(false);
              setNewName('');
            }}
            aria-label={t('Cancel', 'Cancelar')}
            className="shrink-0 text-ink-500 hover:text-ink-100 p-1"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <button
          onClick={() => {
            setCreating(true);
            setNewName(suggestedNew);
          }}
          className="mt-2 w-full text-[11px] flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md border border-dashed border-ink-700 text-ink-300 hover:text-ink-50 hover:border-ink-600 hover:bg-ink-800/40 transition"
        >
          <Plus size={11} /> {t('New branch', 'Branch nuevo')}
        </button>
      )}

      {err && (
        <div className="mt-1.5 text-[10px] text-bad flex items-start gap-1">
          <AlertCircle size={11} className="mt-0.5 shrink-0" />
          {err}
        </div>
      )}
    </Section>
  );
}

/**
 * The working tree, as far as this panel goes: how much changed, a way to the
 * Changes view where files are read and staged, and the shared commit box.
 */
function WorkingTreeSection({
  spec,
  status,
  onChanged,
}: {
  spec: SpecMeta | null;
  status: GitStatus | null;
  onChanged: () => void;
}) {
  const t = useT();
  const openSide = useUi((s) => s.openSide);
  const closeOverlay = useUi((s) => s.closeOverlay);

  if (status?.isRepo === false) return null;

  return (
    <Section icon={<GitCommit size={12} />} title={t('Working tree', 'Árbol de trabajo')}>
      <CommitBox
        specId={spec?.id}
        defaultMessage={spec ? `${spec.kind === 'bugfix' ? 'fix' : 'feat'}: ${spec.name}` : ''}
        primary={false}
        onCommitted={onChanged}
      />
      <button
        type="button"
        onClick={() => {
          closeOverlay();
          openSide('changes');
        }}
        className="mt-2.5 text-[11.5px] text-dim hover:text-ink-50 hover:underline underline-offset-2 transition"
      >
        {t('Read the diffs and choose files in Changes', 'Leer los diffs y elegir archivos en Changes')} →
      </button>
    </Section>
  );
}

function PullRequestSection({
  root,
  spec,
  repo,
  tokenStatus,
  prs,
  filter,
  loading,
  creating,
  onFilter,
  onTokenSaved,
  onCreating,
  onChanged,
}: {
  root: string;
  spec: SpecMeta | null;
  repo: GitHubRepoInfo | null;
  tokenStatus: GitHubAuthStatus | null;
  prs: PullRequestMeta[];
  filter: Filter;
  loading: boolean;
  creating: boolean;
  onFilter: (f: Filter) => void;
  onTokenSaved: () => void;
  onCreating: (b: boolean) => void;
  onChanged: () => void;
}) {
  const t = useT();
  // Highlight the PR matching the active spec / current branch.
  const activeRepo = useGit((s) => s.activeRepoId);
  const activeBranch = (spec ? specRepoState(spec, activeRepo).branch : undefined) ?? repo?.branch ?? null;

  return (
    <Section icon={<GitPullRequest size={12} />} title="Pull requests">
      {!tokenStatus ? (
        <div className="text-[11px] text-ink-500 flex items-center gap-1.5">
          <Loader2 size={11} className="animate-spin" /> {t('Checking GitHub…', 'Comprobando GitHub…')}
        </div>
      ) : !tokenStatus.loggedIn ? (
        <GhSetup status={tokenStatus} onRecheck={onTokenSaved} />
      ) : repo && !repo.ok ? (
        <p className="text-[11px] text-ink-400 leading-snug">
          {repo.error}{' '}
          {t(
            'Add a github.com origin remote to open pull requests.',
            'Agregá un remote origin de github.com para abrir pull requests.'
          )}
        </p>
      ) : (
        <>
          {/* GitHub sign-in, stated: whose account every call here acts as. */}
          <div className="flex items-center gap-1.5 text-[11px] text-ink-400 mb-2.5">
            <CheckCircle2 size={12} className="text-ok shrink-0" />
            <span className="truncate">
              {tokenStatus.login
                ? t(`GitHub connected through gh as @${tokenStatus.login}`, `GitHub conectado por gh como @${tokenStatus.login}`)
                : t('GitHub connected through gh', 'GitHub conectado por gh')}
            </span>
          </div>

          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1" role="group" aria-label={t('Filter pull requests', 'Filtrar pull requests')}>
              {(['open', 'all'] as Filter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => onFilter(f)}
                  className={cn(
                    'text-[11px] px-2 py-0.5 rounded-md',
                    filter === f
                      ? 'bg-ink-50/[0.08] text-ink-50'
                      : 'text-ink-400 hover:bg-ink-800/60'
                  )}
                >
                  {f === 'open' ? t('Open', 'Abiertos') : t('All', 'Todos')}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onCreating(!creating)}
              aria-expanded={creating}
              className="text-[11px] flex items-center gap-1 px-2 py-0.5 rounded-md bg-ink-800 text-ink-100 hover:bg-ink-700"
            >
              {creating ? <X size={11} /> : <Plus size={11} />}
              {creating ? t('Cancel', 'Cancelar') : t('New PR', 'PR nuevo')}
            </button>
          </div>

          {creating && (
            <div className="mb-3 rounded-lg ring-1 ring-ink-700 p-3">
              <NewPr
                root={root}
                spec={spec}
                onOpened={() => {
                  onCreating(false);
                  onChanged();
                }}
              />
            </div>
          )}

          {loading && prs.length === 0 ? (
            <div className="text-[11px] text-ink-400 flex items-center gap-1.5 py-2">
              <Loader2 size={11} className="animate-spin" /> {t('Loading…', 'Cargando…')}
            </div>
          ) : prs.length === 0 ? (
            <p className="text-[11px] text-ink-500 py-1">
              {filter === 'open'
                ? t('No open pull requests.', 'No hay pull requests abiertos.')
                : t('No pull requests.', 'No hay pull requests.')}
            </p>
          ) : (
            <div className="space-y-1">
              {prs.map((pr) => (
                <PrCard
                  key={pr.number}
                  pr={pr}
                  cwd={root}
                  specId={spec?.id}
                  highlight={!!activeBranch && pr.head === activeBranch}
                  onChanged={onChanged}
                />
              ))}
            </div>
          )}
        </>
      )}
    </Section>
  );
}

/**
 * *New PR* is the same composer Ship uses — described from the branch, base
 * selectable, draft optional — given the active spec when there is one.
 */
function NewPr({
  root,
  spec,
  onOpened,
}: {
  root: string;
  spec: SpecMeta | null;
  onOpened: () => void;
}) {
  const [requirementsMd, setRequirementsMd] = useState<string | undefined>(undefined);
  const specId = spec?.id;
  // The spec lives in the workspace folder, wherever git is running.
  const wsRoot = useWorkspace((s) => s.root) ?? root;

  useEffect(() => {
    if (!specId) return;
    let alive = true;
    window.octo.specs
      .read(wsRoot, specId)
      .then((res) => alive && setRequirementsMd(res.files.requirements ?? res.files.bugfix))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [wsRoot, specId]);

  return (
    <PrComposer
      meta={spec}
      specRel={spec ? spec.path.replace(wsRoot + '/', '') : undefined}
      requirementsMd={spec ? requirementsMd : undefined}
      onOpened={onOpened}
      bare
    />
  );
}

function PrCard({
  pr,
  cwd,
  specId,
  highlight,
  onChanged,
}: {
  pr: PullRequestMeta;
  cwd: string;
  specId?: string;
  highlight?: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = useT();

  const state = pr.merged ? 'merged' : pr.state;
  const stateStyle =
    state === 'merged'
      ? 'bg-agent/15 text-agent-text'
      : state === 'open'
        ? 'bg-ok/15 text-ok'
        : 'bg-ink-700 text-ink-300';

  const merge = async () => {
    setBusy(true);
    setErr(null);
    const where = gitTarget();
    const res = await window.octo.github.mergePr({
      cwd,
      specId,
      number: pr.number,
      method: 'squash',
      specRoot: where.specRoot,
      repoId: where.repoId,
    });
    setBusy(false);
    if (!res.ok) {
      setErr(res.error ?? t('The merge failed.', 'Falló el merge.'));
      return;
    }
    onChanged();
  };

  return (
    <div
      className={cn(
        'rounded-md border bg-ink-900/40 p-2.5 transition',
        highlight ? 'border-ink-400' : 'border-ink-800 hover:border-ink-700'
      )}
    >
      <div className="flex items-start gap-2">
        <GitPullRequest
          size={13}
          className={cn('mt-0.5 shrink-0', state === 'open' ? 'text-ok' : 'text-ink-400')}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-ink-500 font-mono">#{pr.number}</span>
            <span className={cn('text-[9px] px-1 py-0.5 rounded', stateStyle)}>
              {state === 'merged'
                ? t('Merged', 'Mergeado')
                : state === 'open'
                  ? t('Open', 'Abierto')
                  : t('Closed', 'Cerrado')}
            </span>
            {pr.draft && (
              <span className="text-[9px] px-1 py-0.5 rounded bg-ink-700 text-ink-300">
                {t('draft', 'borrador')}
              </span>
            )}
          </div>
          <div className="text-xs text-ink-100 font-medium leading-snug mt-0.5 truncate">
            {pr.title}
          </div>
          <div className="text-[10px] text-ink-500 font-mono mt-1 truncate">
            {pr.head} → {pr.base}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-2 pl-5">
        <button
          type="button"
          onClick={() => void window.octo.shell.openUrl(pr.url)}
          className="text-[10px] text-ink-200 hover:text-ink-50 hover:underline inline-flex items-center gap-0.5"
        >
          {t('Open on GitHub', 'Abrir en GitHub')} <ExternalLink size={9} />
        </button>
        {state === 'open' && !pr.draft && (
          <ConfirmButton
            onConfirm={merge}
            disabled={busy}
            detail={t(
              `Squash and merge #${pr.number} on GitHub? A merge cannot be undone from here.`,
              `¿Hacer squash y merge de #${pr.number} en GitHub? Un merge no se puede deshacer desde acá.`
            )}
            confirmLabel={t('Yes, merge', 'Sí, mergear')}
            className="text-[10px] inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-agent/20 text-agent-text hover:bg-agent/30 disabled:opacity-40"
          >
            {busy ? (
              <Loader2 size={10} className="animate-spin" />
            ) : (
              <GitMerge size={10} />
            )}
            {t('Squash & merge', 'Squash y merge')}
          </ConfirmButton>
        )}
      </div>
      {err && (
        <div className="mt-1.5 pl-5 text-[10px] text-bad flex items-start gap-1">
          <AlertCircle size={10} className="mt-0.5 shrink-0" />
          {err}
        </div>
      )}
    </div>
  );
}

/** GitHub runs through the local `gh` CLI; this says what is missing and re-checks. */
function GhSetup({ status, onRecheck }: { status: GitHubAuthStatus; onRecheck: () => void }) {
  const t = useT();
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2 text-[11px] text-ink-400 leading-snug">
        <KeyRound size={13} className="text-dim mt-0.5 shrink-0" />
        <span>
          {status.installed ? (
            <>
              {t(
                'GitHub is not connected. Pull requests go through your local gh CLI — run ',
                'GitHub no está conectado. Los pull requests pasan por tu CLI local gh — corré '
              )}
              <code className="text-ink-200">gh auth login</code>
              {t(' in a terminal to sign in.', ' en una terminal para iniciar sesión.')}
            </>
          ) : (
            <>
              {t(
                'GitHub is not connected. Pull requests go through the gh CLI, which is not installed — get it from ',
                'GitHub no está conectado. Los pull requests pasan por el CLI gh, que no está instalado — bajalo de '
              )}
              <button
                type="button"
                onClick={() => void window.octo.shell.openUrl('https://cli.github.com')}
                className="text-ink-100 hover:underline inline-flex items-center gap-0.5"
              >
                cli.github.com <ExternalLink size={9} />
              </button>
              {t(' and run ', ' y corré ')}
              <code className="text-ink-200">gh auth login</code>.
            </>
          )}
        </span>
      </div>
      <button
        type="button"
        onClick={onRecheck}
        className="w-full text-xs flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-ink-800 text-ink-100 hover:bg-ink-700"
      >
        <Check size={12} /> {t('Check again', 'Volver a comprobar')}
      </button>
    </div>
  );
}
