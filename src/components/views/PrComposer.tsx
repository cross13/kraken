import { useGit, gitTarget } from '../../stores/git';
import { specRepoState } from '../../../electron/shared/repos';
import { useModels } from '../../stores/models';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Loader2,
  ExternalLink,
  Sparkles,
  AlertTriangle,
  ChevronRight,
  Check,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useOrchestrator } from '../../stores/orchestrator';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { bridgeReady, staleBridge } from '../../lib/bridge';
import { buildPrBody, branchDigest, prTitle } from '../../lib/prBody';
import type { BranchSummary, SpecMeta } from '../../../electron/shared/types';

/**
 * The pull request, composed from the branch rather than from the spec.
 *
 * The body is assembled from `git log` and `git diff --numstat` against the
 * merge base — so it stays true when the branch carries commits the spec never
 * made — with one AI-written overview grounded in that same digest, and the
 * spec's acceptance criteria as an unticked review checklist.
 *
 * It is the **only** PR form in the app: Ship's *Pull request* step renders it
 * with the spec, and the Repository panel's *New PR* renders it with whatever
 * spec is active, or none (`meta={null}` — the title falls back to the branch
 * and the body carries no spec footer).
 *
 * Everything is editable before it is sent: this composes a draft, it does not
 * publish behind your back.
 */
export function PrComposer({
  meta,
  specRel,
  requirementsMd,
  fallbackOverview,
  onOpened,
  bare = false,
  primary = true,
  refreshKey,
  repoId,
  onCreated,
}: {
  meta: SpecMeta | null;
  /** open the PR from this repository of the workspace instead of the active one */
  repoId?: string;
  /** the PR as GitHub returned it — a multi-repo Ship links siblings with it */
  onCreated?: (pr: { number: number; url: string }) => void;
  specRel?: string;
  /** requirements.md / bugfix.md, for the criteria checklist */
  requirementsMd?: string;
  /** the completion summary, used as the overview until one is written here */
  fallbackOverview?: string;
  onOpened?: (url: string) => void;
  /** no card and no heading — the caller (a Ship step) already frames it */
  bare?: boolean;
  /** false where the create button is not the screen's one filled action */
  primary?: boolean;
  /** re-read the branch when this changes (a commit landed, the branch moved) */
  refreshKey?: unknown;
}) {
  const t = useT();
  // Git and GitHub run in one repository: the one named, else the active one —
  // the workspace folder itself when it is a single repository.
  const wsRoot = useWorkspace((s) => s.root)!;
  const repoKey = useGit((s) => repoId ?? s.activeRepoId);
  const root = useGit((s) => s.repos[repoKey]?.path) ?? wsRoot;
  const lastReview = meta ? specRepoState(meta, repoKey).review : undefined;
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const startRun = useOrchestrator((s) => s.startRun);
  const finishRun = useOrchestrator((s) => s.finishRun);

  const [branch, setBranch] = useState<BranchSummary | null>(null);
  const [overview, setOverview] = useState('');
  const [title, setTitle] = useState(prTitle(meta));
  const [titleEdited, setTitleEdited] = useState(false);
  const [body, setBody] = useState('');
  const [bodyEdited, setBodyEdited] = useState(false);
  // null = let GitHub's default branch decide, as before base could be chosen.
  const [baseChoice, setBaseChoice] = useState<string | null>(
    // The branch Ship cut this one from (develop, say) is where its PR goes back to.
    () => (meta ? specRepoState(meta, repoKey).baseBranch ?? null : null)
  );
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [draft, setDraft] = useState(false);
  const [writing, setWriting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [prUrl, setPrUrl] = useState<string | null>(meta?.prUrl ?? null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  // A base git can compare against: only a branch the remote really has.
  const baseRef = baseChoice && remoteBranches.includes(baseChoice) ? `origin/${baseChoice}` : undefined;

  const readBranch = useCallback(() => {
    if (!bridgeReady('git', 'branchSummary')) {
      setBranch({
        ok: false,
        branch: null,
        base: null,
        baseGuessed: false,
        commits: [],
        files: [],
        added: 0,
        deleted: 0,
        dirty: false,
        error: staleBridge(),
      });
      return;
    }
    window.octo.git
      .branchSummary({ cwd: root, base: baseRef })
      .then(setBranch)
      .catch(() => setBranch(null));
  }, [root, baseRef]);

  useEffect(() => {
    readBranch();
  }, [readBranch, refreshKey]);

  // The remote's branches — the valid targets for the base.
  useEffect(() => {
    if (!bridgeReady('github', 'listBranches')) return;
    let alive = true;
    window.octo.github
      .listBranches(root)
      .then((res) => {
        if (alive && res.ok && res.data) setRemoteBranches(res.data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [root]);

  useEffect(() => {
    if (!titleEdited) setTitle(prTitle(meta, branch?.branch));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.id, meta?.name, branch?.branch, titleEdited]);

  // The body is derived until the moment you touch it, then it is yours.
  useEffect(() => {
    if (!branch || bodyEdited) return;
    setBody(
      buildPrBody({
        meta,
        specRel,
        branch,
        overview: overview || fallbackOverview || '',
        requirementsMd,
      })
    );
  }, [branch, overview, fallbackOverview, bodyEdited, meta, specRel, requirementsMd]);

  const accRef = useRef('');
  const writeOverview = () => {
    if (!branch || writing) return;
    setWriting(true);
    setNotice(null);
    accRef.current = '';
    const requestId = crypto.randomUUID();

    startRun({
      requestId,
      agent: null,
      source: 'pr:overview',
      kind: 'spec',
      title: `PR description · ${meta?.name ?? branch.branch ?? 'branch'}`,
      specId: meta?.id,
      startedAt: Date.now(),
      status: 'running',
    });

    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      if (ev.type === 'delta' && ev.text && (ev.channel ?? 'text') === 'text') {
        accRef.current += ev.text;
        setOverview(accRef.current);
        setBodyEdited(false);
      }
      if (ev.type === 'done' || ev.type === 'error') {
        off();
        finishRun(requestId, ev.type === 'done' ? 'done' : 'error');
        setWriting(false);
        if (ev.type === 'error')
          setNotice({
            tone: 'bad',
            text: ev.error ?? t('Could not write the overview', 'No se pudo escribir el resumen'),
          });
      }
    });

    const grounding =
      meta && specRel
        ? `Ground it in the commits and files below, and in the spec at \`${specRel}\` (read \`${specRel}/plan.md\` for the intent). Describe what a reviewer will find in the diff — do not restate the plan, and do not mention anything that is not in the branch.`
        : 'Ground it in the commits and files below, and read the changed files where a commit subject is not enough. Describe what a reviewer will find in the diff — do not mention anything that is not in the branch.';

    window.octo.claude.stream({
      requestId,
      // a short one-shot write: the light model is enough for it
      model: useModels.getState().modelFor('light'),
      system:
        'You write the opening of a pull request description: what changed and why, for a reviewer who has not seen the spec. Output GitHub-flavored markdown, two short paragraphs at most, no heading, no preamble, no bullet list. Do not edit any files.',
      messages: [
        {
          role: 'user',
          content: `Write the overview for a pull request from this branch.

${grounding}

${branchDigest(branch)}`,
        },
      ],
      cwd: root,
      workspaceRoot: wsRoot,
      source: 'pr:overview',
      specId: meta?.id,
      kind: 'spec',
    });
  };

  const create = async () => {
    setCreating(true);
    setNotice(null);
    try {
      const res = await window.octo.github.createPr({
        cwd: root,
        specId: meta?.id,
        ...(({ specRoot, repoId: rid }) => ({ specRoot, repoId: rid }))(gitTarget(repoKey)),
        title: title.trim() || prTitle(meta, branch?.branch),
        body,
        base: baseChoice?.trim() || undefined,
        draft,
        push: true,
      });
      if (res.ok && res.data) {
        setPrUrl(res.data.url);
        setNotice({
          tone: 'ok',
          text: t(`PR #${res.data.number} opened`, `PR #${res.data.number} abierto`),
        });
        onOpened?.(res.data.url);
        onCreated?.({ number: res.data.number, url: res.data.url });
      } else {
        setNotice({
          tone: 'bad',
          text: res.error ?? t('Could not create the pull request', 'No se pudo crear el pull request'),
        });
      }
      await refreshAll();
    } catch (e) {
      setNotice({ tone: 'bad', text: String(e) });
    } finally {
      setCreating(false);
    }
  };

  const frame = (children: React.ReactNode) =>
    bare ? (
      <div className="space-y-4">{children}</div>
    ) : (
      <section className="rounded-lg border border-ink-700/70 bg-card overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-2.5 border-b border-ink-700/70">
          <GitCommitHorizontal size={14} className="text-dim" />
          <h3 className="text-[12.5px] font-medium text-ink-50">Pull request</h3>
          <span className="text-[11px] text-faint">
            {t('described from the branch', 'descripto desde el branch')}
          </span>
        </header>
        <div className="p-4 space-y-4">{children}</div>
      </section>
    );

  if (!branch) return null;

  if (!branch.ok) {
    return frame(
      <p className="text-[12px] text-dim">
        {branch.error ??
          t(
            'This workspace has no git repository, so there is nothing to open a PR from.',
            'Este workspace no tiene repositorio git, así que no hay desde dónde abrir un PR.'
          )}
      </p>
    );
  }

  const nothingToShip = branch.commits.length === 0;
  const shownBase = baseChoice ?? branch.base?.replace(/^origin\//, '') ?? '';
  const defaultBase = branch.baseGuessed ? '' : (branch.base?.replace(/^origin\//, '') ?? '');
  const nCommits = branch.commits.length;
  const nFiles = branch.files.length;

  return frame(
    <>
      {/* what the branch is, factually */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px]">
        <span className="flex items-center gap-1.5 text-ink-100">
          <GitBranch size={13} className="text-dim" />
          <BranchCombobox
            value={shownBase}
            onChange={setBaseChoice}
            branches={remoteBranches}
            defaultBranch={defaultBase}
            exclude={branch.branch ?? undefined}
          />
          <ChevronRight size={12} className="text-faint" />
          <code className="font-mono text-ink-50">{branch.branch ?? 'HEAD'}</code>
        </span>
        <span className="text-faint">
          {nCommits === 1 ? t('1 commit', '1 commit') : t(`${nCommits} commits`, `${nCommits} commits`)} ·{' '}
          {nFiles === 1 ? t('1 file', '1 archivo') : t(`${nFiles} files`, `${nFiles} archivos`)} ·{' '}
          <span className="text-ok">+{branch.added}</span>{' '}
          <span className="text-danger-text">−{branch.deleted}</span>
        </span>
        {nFiles > 0 && (
          <button
            type="button"
            onClick={() => setFilesOpen((v) => !v)}
            aria-expanded={filesOpen}
            className="text-[11.5px] text-faint hover:text-ink-200 transition"
          >
            {filesOpen ? t('hide files', 'ocultar archivos') : t('show files', 'ver archivos')}
          </button>
        )}
      </div>

      {branch.baseGuessed && !baseRef && (
        <Warn>
          {t('No ', 'No hay ')}
          <code className="font-mono">origin/HEAD</code>
          {t(' is set, so ', ' configurado, así que ')}
          <code className="font-mono">{branch.base}</code>
          {t(
            ' is a guess. If that is the wrong base, pick the right one above — the file list follows it.',
            ' es una suposición. Si no es la base correcta, elegí la que va arriba — la lista de archivos la sigue.'
          )}
        </Warn>
      )}
      {branch.dirty && (
        <Warn>
          {t(
            'The working tree has uncommitted changes — they are not in this description. Commit them first if they belong in the PR.',
            'El árbol de trabajo tiene cambios sin commitear — no están en esta descripción. Commitealos primero si van en el PR.'
          )}
        </Warn>
      )}

      {filesOpen && (
        <ul className="max-h-[190px] overflow-y-auto rounded-lg bg-ink-900/60 p-2 space-y-0.5">
          {branch.files.map((f) => (
            <li key={f.path} className="flex items-baseline gap-2 text-[11.5px] font-mono">
              <span className="w-3 shrink-0 text-faint">{f.status}</span>
              <span className="min-w-0 flex-1 truncate text-ink-200" title={f.path}>
                {f.path}
              </span>
              <span className="shrink-0 tabular-nums text-ok">+{f.added}</span>
              <span className="shrink-0 tabular-nums text-danger-text">−{f.deleted}</span>
            </li>
          ))}
        </ul>
      )}

      {/* the draft */}
      <label className="block">
        <span className="block text-[10px] uppercase tracking-[0.07em] text-ink-500 font-semibold mb-1.5">
          {t('Title', 'Título')}
        </span>
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleEdited(true);
          }}
          className="w-full text-[13px] px-3 py-2 rounded-lg bg-bg text-ink-50 outline-none focus:ring-1 focus:ring-accent"
        />
      </label>

      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[10px] uppercase tracking-[0.07em] text-ink-500 font-semibold">
            {t('Description', 'Descripción')}
          </span>
          {bodyEdited && <span className="text-[10px] text-faint">{t('edited', 'editada')}</span>}
          <div className="flex-1" />
          <button
            type="button"
            onClick={writeOverview}
            disabled={writing || nothingToShip}
            title={t(
              "Claude writes the opening paragraphs from this branch's commits and diff",
              'Claude escribe los primeros párrafos a partir de los commits y el diff de este branch'
            )}
            className="flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-lg bg-elev text-ink-100 hover:bg-line transition disabled:opacity-50"
          >
            {writing ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
            {overview ? t('Rewrite overview', 'Reescribir resumen') : t('Write overview', 'Escribir resumen')}
          </button>
        </div>
        <textarea
          aria-label={t('Description', 'Descripción')}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setBodyEdited(true);
          }}
          rows={bare ? 9 : 12}
          spellCheck={false}
          className="w-full text-[12px] font-mono leading-relaxed px-3 py-2.5 rounded-lg bg-bg text-ink-100 outline-none focus:ring-1 focus:ring-accent resize-y"
        />
      </div>

      <label className="flex items-center gap-2 text-[12px] text-ink-200">
        <input
          type="checkbox"
          checked={draft}
          onChange={(e) => setDraft(e.target.checked)}
          className="shrink-0"
        />
        {t('Create as draft', 'Crear como borrador')}
      </label>

      {notice && (
        <div
          role={notice.tone === 'ok' ? 'status' : 'alert'}
          className={cn('text-[12px]', notice.tone === 'ok' ? 'text-ok' : 'text-danger-text')}
        >
          {notice.text}
        </div>
      )}

      <div className="flex items-center gap-2.5 flex-wrap">
        <button
          type="button"
          onClick={create}
          disabled={creating || nothingToShip}
          className={cn(
            'flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg font-semibold transition disabled:opacity-40',
            primary && !prUrl
              ? 'bg-accent text-accent-fg hover:opacity-90'
              : 'bg-elev text-ink-100 hover:bg-line'
          )}
        >
          {creating ? <Loader2 size={13} className="animate-spin" /> : <GitPullRequest size={13} />}
          {prUrl
            ? t('Open another PR', 'Abrir otro PR')
            : t('Create pull request', 'Crear pull request')}
        </button>
        {prUrl ? (
          <button
            type="button"
            onClick={() => void window.octo.shell.openUrl(prUrl)}
            className="flex items-center gap-1.5 text-[12.5px] px-3.5 py-2 rounded-lg bg-elev text-ink-100 hover:bg-line transition"
          >
            <ExternalLink size={13} /> {t('View pull request', 'Ver pull request')}
          </button>
        ) : null}
        {/* Said in words, not in a tooltip on a disabled button. */}
        <span className="text-[11.5px] text-faint leading-snug">
          {nothingToShip
            ? t(
                'This branch has no commits ahead of its base — commit first.',
                'Este branch no tiene commits por delante de su base — commiteá primero.'
              )
            : t('Pushes the branch, then opens the PR.', 'Pushea el branch y después abre el PR.')}
        </span>
        {/* Advisory only: a review informs the PR, it never blocks it. */}
        {meta && !lastReview ? (
          <span className="text-[11.5px] text-faint">· {t('Not reviewed yet', 'Todavía sin review')}</span>
        ) : lastReview?.counts.blocker ? (
          <span className="text-[11.5px] text-bad">
            ·{' '}
            {lastReview.counts.blocker === 1
              ? t('1 blocker in the last review', '1 blocker en el último review')
              : t(
                  `${lastReview.counts.blocker} blockers in the last review`,
                  `${lastReview.counts.blocker} blockers en el último review`
                )}
          </span>
        ) : null}
      </div>
    </>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-[11.5px] text-dim leading-snug">
      <AlertTriangle size={12} className="text-warn shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

/**
 * Typeahead for the PR base branch. Filters the repo's remote branches as the
 * user types, supports arrow-key/Enter selection, and still allows free text for
 * a branch not in the fetched list. The default branch is tagged.
 */
export function BranchCombobox({
  value,
  onChange,
  branches,
  defaultBranch,
  exclude,
}: {
  value: string;
  onChange: (v: string) => void;
  branches: string[];
  defaultBranch: string;
  exclude?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Typing filters; merely focusing a filled field shows every candidate.
  const [typed, setTyped] = useState(false);

  const candidates = branches.filter((b) => b !== exclude);
  const q = typed ? value.trim().toLowerCase() : '';
  const matches = q ? candidates.filter((b) => b.toLowerCase().includes(q)) : candidates;

  const pick = (b: string) => {
    onChange(b);
    setOpen(false);
    setTyped(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && matches[active]) {
      e.preventDefault();
      pick(matches[active]);
    } else if (e.key === 'Escape' && open) {
      // Swallowed only while the list is open, so a second Escape still closes
      // whatever the field sits in.
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <input
        value={value}
        aria-label={t('Base branch', 'Branch base')}
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls="pr-base-list"
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          window.setTimeout(() => {
            setOpen(false);
            setTyped(false);
          }, 120);
        }}
        onKeyDown={onKeyDown}
        placeholder={t('base branch…', 'branch base…')}
        title={t('The branch this PR merges into', 'El branch al que se mergea este PR')}
        className="px-1.5 py-0.5 rounded bg-bg font-mono text-[12px] text-ink-100 outline-none focus:ring-1 focus:ring-accent w-40"
      />
      {open && matches.length > 0 && (
        <ul
          id="pr-base-list"
          role="listbox"
          className="absolute z-10 left-0 mt-1 w-56 max-h-48 overflow-y-auto rounded-md border border-ink-800 bg-ink-950 shadow-xl py-1"
        >
          {matches.map((b, i) => (
            <li key={b} role="option" aria-selected={b === value}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(b);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'w-full flex items-center gap-1.5 px-2 py-1 text-left text-[11px] font-mono',
                  i === active ? 'bg-ink-800 text-ink-50' : 'text-ink-300'
                )}
              >
                <GitBranch size={10} className="shrink-0 text-ink-500" />
                <span className="truncate flex-1">{b}</span>
                {b === value && <Check size={11} className="text-ink-50 shrink-0" />}
                {b === defaultBranch && (
                  <span className="text-[9px] uppercase tracking-wider text-ink-400 px-1 rounded border border-ink-700">
                    {t('default', 'por defecto')}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
