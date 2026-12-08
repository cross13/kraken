import { useEffect, useState, type ReactNode } from 'react';
import {
  GitBranch,
  GitMerge,
  Loader2,
  Sparkles,
  ExternalLink,
  RotateCcw,
  Check,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { useWorkspace, useIsMultiRepo } from '../../stores/workspace';
import { useOrchestrator } from '../../stores/orchestrator';
import { touchedRepos, withRelatedPrs } from '../../lib/shipRepos';
import { branchNameProblem, isSharedBranch } from '../../lib/branches';
import { IMPLICIT_REPO_ID, specRepoState } from '../../../electron/shared/repos';
import { useUi } from '../../stores/ui';
import { useGit, gitTarget } from '../../stores/git';
import { CompletionSummary } from './CompletionSummary';
import { PrComposer } from './PrComposer';
import { TicketPanel } from './TicketPanel';
import { CommitBox } from '../CommitBox';
import { ConfirmButton } from '../ConfirmButton';
import { CodeReviewPanel, type ReviewStepState } from '../review/CodeReviewPanel';
import { countsLabel } from '../review/FindingsList';
import { polishSpec } from '../../lib/specActions';
import { pendingEvents } from '../../lib/ticketSync';
import { bridgeReady } from '../../lib/bridge';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';
import type { SpecMeta } from '../../../electron/shared/types';

type StepId = 'branch' | 'commit' | 'review' | 'pr' | 'tracker';
/** `done` collapses to its result · `current` is the one with the filled button ·
 *  `open` is actionable but not required now · `waiting` says what it waits for. */
type StepState = 'done' | 'current' | 'open' | 'waiting';

/**
 * Ship — the end of a spec, as numbered steps **in the order you act**:
 * Branch → Commit → Code review (optional) → Pull request → Tracker.
 *
 * Exactly one step is *current* — the first required one that is not done — and
 * only it carries a filled button. A finished step collapses to one line that
 * states its result (the branch, the commit hash, the PR number) and opens
 * again on click; a later step stays visible and says in a sentence what it is
 * waiting for, instead of showing a disabled button explained by a tooltip.
 * The auto-generated summary sits beside the steps: it feeds the commit message
 * and the PR body, it is not itself a step.
 */
function ShipSteps({
  meta,
  onReopen,
  repoId,
  summaryIn,
}: {
  meta: SpecMeta;
  onReopen: () => void;
  /**
   * One repository of a multi-repo workspace. The steps then cover that
   * repository alone and are drawn bare: the surrounding `ShipMulti` owns the
   * heading, the summary and the tracker, which belong to the spec as a whole.
   */
  repoId?: string;
  /** the spec's summary, when the caller owns it */
  summaryIn?: string;
}) {
  const t = useT();
  const embedded = !!repoId;
  // `wsRoot` holds the spec; `root` is where git runs — the same folder unless
  // these steps are for one repository of several.
  const wsRoot = useWorkspace((s) => s.root)!;
  const rid = repoId ?? IMPLICIT_REPO_ID;
  const root = useGit((s) => s.repos[rid]?.path) ?? wsRoot;
  const st = specRepoState(meta, repoId);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const openOverlay = useUi((s) => s.openOverlay);
  const openSide = useUi((s) => s.openSide);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);

  const gitReady = useGit((s) => s.ready);
  const isRepo = useGit((s) => s.repos[rid]?.isRepo ?? false);
  const branch = useGit((s) => s.repos[rid]?.branch ?? null);
  const changed = useGit((s) => s.repos[rid]?.files.length ?? 0);
  const hasOrigin = useGit((s) => s.repos[rid]?.hasOrigin ?? false);
  const refreshGit = useGit((s) => s.refresh);

  // Absolute when the runs it is handed to start inside a repository.
  const specRel = embedded ? meta.path : meta.path.replace(wsRoot + '/', '');
  const [ownSummary, setSummaryText] = useState('');
  const summaryText = embedded ? (summaryIn ?? '') : ownSummary;
  const [busy, setBusy] = useState<null | 'branch' | 'polish'>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [prUrl, setPrUrl] = useState<string | null>(st.prUrl ?? null);
  const [hasGithub, setHasGithub] = useState<boolean | null>(null);
  const [requirementsMd, setRequirementsMd] = useState<string | undefined>(undefined);
  const [trackerConfigured, setTrackerConfigured] = useState(false);
  // Shipping straight from main is allowed, but it is a choice, not a default.
  const [stayOnBase, setStayOnBase] = useState(false);
  const [review, setReview] = useState<ReviewStepState | null>(null);
  // What the user opened or closed by hand, keyed by `step:state` so a step
  // that changes state goes back to its default.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPrUrl(st.prUrl ?? null);
  }, [st.prUrl]);

  useEffect(() => {
    window.octo.specs
      .read(wsRoot, meta.id)
      .then((res) => setRequirementsMd(res.files.requirements ?? res.files.bugfix))
      .catch(() => setRequirementsMd(undefined));
  }, [wsRoot, meta.id]);

  const checkGithub = () =>
    window.octo.github
      .status()
      .then((s) => setHasGithub(s.loggedIn))
      .catch(() => setHasGithub(false));

  useEffect(() => {
    void refreshGit();
    void checkGithub();
    if (bridgeReady('tickets', 'listProviders')) {
      window.octo.tickets
        .listProviders(wsRoot)
        .then((list) => setTrackerConfigured(list.some((p) => p.enabled)))
        .catch(() => setTrackerConfigured(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  // One branch name for the whole spec: a repository that has none yet takes
  // the one another repository of this spec already uses.
  const targetBranch =
    st.branch ??
    Object.values(meta.repos ?? {}).find((r) => r.branch)?.branch ??
    meta.branch ??
    `feat/${meta.id}`;
  // A shared branch (main, develop, release/…) is not where one spec's work goes.
  const onProtectedBranch = isSharedBranch(branch);
  const [branchName, setBranchName] = useState(targetBranch);
  const [nameEdited, setNameEdited] = useState(false);
  // The form stays reachable on a branch of your own too — to cut another one.
  const [branchFormOpen, setBranchFormOpen] = useState(false);
  useEffect(() => {
    if (!nameEdited) setBranchName(targetBranch);
  }, [targetBranch, nameEdited]);
  const nameProblem = branchNameProblem(branchName);
  const sameAsCurrent = branchName.trim() === branch;
  const specDone = meta.phase === 'done';

  const createBranch = async () => {
    setBusy('branch');
    setBranchError(null);
    try {
      const res = await window.octo.git.createBranch({
        workspacePath: root,
        specId: meta.id,
        branch: branchName.trim(),
        // Where it is cut from — so the pull request goes back to that branch.
        baseBranch: branch ?? undefined,
        ...(({ specRoot, repoId: r }) => ({ specRoot, repoId: r }))(gitTarget(rid)),
      });
      if (!res.ok)
        setBranchError(res.error ?? t('Could not create the branch.', 'No se pudo crear el branch.'));
      else {
        setStayOnBase(false);
        setBranchFormOpen(false);
      }
      await refreshGit();
      await refreshAll();
    } catch (e) {
      setBranchError(String(e));
    } finally {
      setBusy(null);
    }
  };

  // Sent to git, so it is not translated.
  const commitMessage = () => {
    const firstLine = summaryText
      .split('\n')
      .map((l) => l.replace(/^[#*\-\s]+/, '').trim())
      .find((l) => l.length > 8);
    const prefix = meta.kind === 'feature' ? 'feat' : 'fix';
    return `${prefix}: ${meta.name}${firstLine ? `\n\n${firstLine}` : ''}`;
  };

  const polish = async () => {
    setBusy('polish');
    setAssistantOpen(true);
    try {
      await polishSpec(meta);
    } finally {
      setBusy(null);
    }
  };

  const merge = async () => {
    if (!st.prNumber) return;
    setMergeError(null);
    const res = await window.octo.github.mergePr({
      cwd: root,
      specId: meta.id,
      number: st.prNumber,
      method: 'squash',
      ...(({ specRoot, repoId: r }) => ({ specRoot, repoId: r }))(gitTarget(rid)),
    });
    if (!res.ok) setMergeError(res.error ?? t('The merge failed.', 'Falló el merge.'));
    await refreshAll();
  };

  // ── where each step stands ────────────────────────────────────────────────
  const branchDone = isRepo && !!branch && (!onProtectedBranch || stayOnBase);
  const commitDone = isRepo && changed === 0;
  const prAvailable = isRepo && hasOrigin && hasGithub === true;
  const prDone = !!prUrl;
  const reviewed = review ? review.reviewed : !!st.review;
  const reviewFresh = reviewed && !review?.stale;
  const reviewCounts = review?.counts ?? st.review?.counts ?? null;
  const pending = pendingEvents(meta, { requirements: requirementsMd }, summaryText);
  // The ticket belongs to the spec, not to one of its repositories.
  const trackerShown = !embedded && (!!meta.ticket || trackerConfigured);
  const trackerDone = !!meta.ticket && pending.length === 0;

  // The first required step that is not done. The review only becomes the
  // filled one when nothing required is left for it to stand behind.
  const current: StepId | null = !gitReady
    ? null
    : !branchDone
      ? 'branch'
      : !commitDone
        ? 'commit'
        : // While gh is still answering, hold the place rather than promote the review.
          !prDone && (prAvailable || (hasOrigin && hasGithub === null))
          ? 'pr'
          : !reviewFresh && !review?.running
            ? 'review'
            : trackerShown && !trackerDone
              ? 'tracker'
              : null;

  const stateOf = (id: StepId): StepState => {
    if (current === id) return 'current';
    switch (id) {
      case 'branch':
        return branchDone ? 'done' : 'waiting';
      case 'commit':
        return commitDone && branchDone ? 'done' : 'waiting';
      case 'review':
        return reviewFresh && !review?.running ? 'done' : branchDone && commitDone ? 'open' : 'waiting';
      case 'pr':
        return prDone ? 'done' : 'waiting';
      case 'tracker':
        return trackerDone ? 'done' : 'open';
    }
  };

  const isOpen = (id: StepId, state: StepState) =>
    toggled[`${id}:${state}`] ?? (state === 'current' || (state === 'open' && id === 'review'));
  const toggle = (id: StepId, state: StepState) =>
    setToggled((m) => ({ ...m, [`${id}:${state}`]: !isOpen(id, state) }));

  const commitRefresh = `${branch}:${st.lastCommitHash}:${changed}`;

  // ── the one-line result (done) or what the step waits for ────────────────
  const line = (id: StepId, state: StepState): ReactNode => {
    if (!gitReady && id !== 'tracker') return t('Reading the repository…', 'Leyendo el repositorio…');
    switch (id) {
      case 'branch':
        if (state === 'done')
          return (
            <>
              <code className="font-mono text-ink-100">{branch}</code>
              {onProtectedBranch &&
                ` · ${t('a shared branch — shipping from it', 'un branch compartido — se entrega desde ahí')}`}
            </>
          );
        return !isRepo
          ? t(
              'This folder is not a git repository yet — creating the branch initialises one.',
              'Esta carpeta todavía no es un repositorio git — al crear el branch se inicializa uno.'
            )
          : branch
            ? t(
                `You are on ${branch}, a shared branch. Give this spec its own branch before committing — your uncommitted changes come with you.`,
                `Estás en ${branch}, un branch compartido. Dale a este spec su propio branch antes de commitear — tus cambios sin commitear vienen con vos.`
              )
            : t(
                'HEAD is detached. Create the branch to commit onto.',
                'HEAD está suelto (detached). Creá el branch sobre el que commitear.'
              );
      case 'commit':
        if (state === 'done')
          return st.lastCommitHash ? (
            <>
              <code className="font-mono text-ink-100">{st.lastCommitHash.slice(0, 7)}</code> ·{' '}
              {st.lastCommitPushed
                ? t('pushed', 'pusheado')
                : hasOrigin
                  ? t('not pushed — opening the PR pushes it', 'sin push — al abrir el PR se pushea')
                  : t('local only', 'solo local')}
            </>
          ) : (
            t('Nothing to commit — the working tree is clean.', 'Nada para commitear — el árbol de trabajo está limpio.')
          );
        if (state === 'waiting') return t('Waits for the branch.', 'Espera al branch.');
        return changed === 1
          ? t('1 changed file to commit.', '1 archivo cambiado para commitear.')
          : t(`${changed} changed files to commit.`, `${changed} archivos cambiados para commitear.`);
      case 'review':
        if (review?.running) return t('Reviewing…', 'Revisando…');
        if (reviewed && reviewCounts)
          return (
            <>
              <span className={reviewCounts.blocker ? 'text-bad' : undefined}>
                {countsLabel(reviewCounts)}
              </span>
              {review?.stale
                ? ` · ${t('stale — new commits since', 'desactualizado — hay commits nuevos')}`
                : ''}
              {state === 'done' ? ` · ${t('view', 'ver')}` : ''}
            </>
          );
        return state === 'waiting'
          ? t(
              'Waits for a commit — the review reads what is committed. It never blocks the PR.',
              'Espera a un commit — el review lee lo commiteado. Nunca bloquea el PR.'
            )
          : t(
              'Have the branch read against the spec before anyone else sees it. It never blocks the PR.',
              'Hacé que lean el branch contra el spec antes de que lo vea alguien más. Nunca bloquea el PR.'
            );
      case 'pr':
        if (state === 'done')
          return (
            <>
              {st.prNumber ? `PR #${st.prNumber}` : 'PR'}
              {st.prState === 'merged'
                ? ` · ${t('merged', 'mergeado')}`
                : st.prState === 'closed'
                  ? ` · ${t('closed', 'cerrado')}`
                  : ` · ${t('open', 'abierto')}`}
            </>
          );
        if (isRepo && !hasOrigin)
          return t(
            'No origin remote, so there is nowhere to open a PR. Add one from a terminal, then come back.',
            'No hay remote origin, así que no hay dónde abrir un PR. Agregá uno desde una terminal y volvé.'
          );
        if (hasGithub === false)
          return t(
            'GitHub is not connected. Run gh auth login in a terminal, then check again.',
            'GitHub no está conectado. Corré gh auth login en una terminal y volvé a comprobar.'
          );
        if (state === 'waiting')
          return t(
            'Waits for the commit — a PR is opened from what is committed.',
            'Espera al commit — el PR se abre a partir de lo commiteado.'
          );
        return t(
          'Described from the branch. Edit anything before it is sent.',
          'Descripto desde el branch. Editá lo que quieras antes de enviarlo.'
        );
      case 'tracker':
        if (!meta.ticket) return t('Not linked to a ticket yet.', 'Todavía no está vinculado a un ticket.');
        return (
          <>
            <code className="font-mono text-ink-100">{meta.ticket.key}</code> ·{' '}
            {pending.length === 0
              ? t('up to date', 'al día')
              : pending.length === 1
                ? t('1 update to send', '1 actualización para enviar')
                : t(`${pending.length} updates to send`, `${pending.length} actualizaciones para enviar`)}
          </>
        );
    }
  };

  const openRepo = () => openOverlay({ kind: 'repo' });
  const quietLink = 'text-[11.5px] text-dim hover:text-ink-50 underline-offset-2 hover:underline transition';
  const secondaryBtn =
    'inline-flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg bg-elev text-ink-100 hover:bg-line transition disabled:opacity-50';

  const steps: { id: StepId; title: string; optional?: boolean; actions?: ReactNode; body: ReactNode }[] = [
    {
      id: 'branch',
      title: 'Branch',
      body: (
        <div className="space-y-2.5">
          <div className="flex items-center gap-3 flex-wrap">
            {(!branchDone || onProtectedBranch || branchFormOpen) && (
              <form
                className="flex items-center gap-2 flex-wrap"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nameProblem && !sameAsCurrent && !busy) void createBranch();
                }}
              >
                <label className="sr-only" htmlFor={`ship-branch-${rid}`}>
                  {t('Branch name', 'Nombre del branch')}
                </label>
                <input
                  id={`ship-branch-${rid}`}
                  value={branchName}
                  onChange={(e) => {
                    setBranchName(e.target.value);
                    setNameEdited(true);
                  }}
                  spellCheck={false}
                  autoCapitalize="off"
                  aria-invalid={nameProblem === 'invalid'}
                  className={cn(
                    'h-9 w-[min(100%,22rem)] px-2.5 rounded-lg bg-bg font-mono text-[12.5px] text-ink-50 outline-none focus:ring-1',
                    nameProblem === 'invalid' ? 'ring-1 ring-bad focus:ring-bad' : 'ring-1 ring-ink-50/[0.12] focus:ring-accent'
                  )}
                />
                <button
                  type="submit"
                  disabled={!!busy || !!nameProblem || sameAsCurrent}
                  className={cn(
                    'shrink-0 inline-flex items-center gap-1.5 text-[12px] px-3.5 py-2 rounded-lg font-semibold transition disabled:opacity-50',
                    current === 'branch'
                      ? 'bg-accent text-accent-fg hover:opacity-90'
                      : 'bg-elev text-ink-100 hover:bg-line'
                  )}
                >
                  {busy === 'branch' ? <Loader2 size={12} className="animate-spin" /> : <GitBranch size={12} />}
                  {branch
                    ? t(`Create branch from ${branch}`, `Crear branch desde ${branch}`)
                    : t('Create branch', 'Crear branch')}
                </button>
              </form>
            )}
            {isRepo && branchDone && !onProtectedBranch && !branchFormOpen && (
              <button type="button" onClick={() => setBranchFormOpen(true)} className={quietLink}>
                {t('Create another branch…', 'Crear otro branch…')}
              </button>
            )}
            {isRepo && onProtectedBranch && !stayOnBase && (
              <button type="button" onClick={() => setStayOnBase(true)} className={quietLink}>
                {t(`Ship from ${branch} instead`, `Entregar desde ${branch}`)}
              </button>
            )}
            {isRepo && (
              <button type="button" onClick={openRepo} className={quietLink}>
                {t('Switch branches in Repository', 'Cambiar de branch en Repository')} →
              </button>
            )}
          </div>
          {nameProblem === 'invalid' && (
            <p className="text-[12px] text-bad">
              {t(
                'Git does not accept that name — no spaces, no "..", none of ~ ^ : ? * [ \\, and it cannot end in "/" or ".lock".',
                'Git no acepta ese nombre — sin espacios, sin "..", sin ~ ^ : ? * [ \\, y no puede terminar en "/" ni ".lock".'
              )}
            </p>
          )}
          {branchError && (
            <p role="alert" className="flex items-start gap-1.5 text-[12px] text-bad">
              <AlertCircle size={13} className="shrink-0 mt-0.5" /> {branchError}
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'commit',
      title: 'Commit',
      body: (
        <div className="space-y-2.5">
          <CommitBox
            specId={meta.id}
            repoId={repoId}
            defaultMessage={commitMessage()}
            primary={current === 'commit'}
            onCommitted={() => void refreshAll()}
          />
          <button type="button" onClick={() => openSide('changes')} className={quietLink}>
            {t('Read the diffs and choose files in Changes', 'Leer los diffs y elegir archivos en Changes')} →
          </button>
        </div>
      ),
    },
    {
      id: 'review',
      title: 'Code review',
      optional: true,
      body: isRepo ? (
        <CodeReviewPanel
          meta={meta}
          specRel={specRel}
          repoId={repoId}
          bare
          primary={current === 'review'}
          refreshKey={commitRefresh}
          onState={setReview}
        />
      ) : null,
    },
    {
      id: 'pr',
      title: 'Pull request',
      actions:
        prDone && prUrl ? (
          <>
            <button
              type="button"
              onClick={() => void window.octo.shell.openUrl(prUrl)}
              className={cn(quietLink, 'inline-flex items-center gap-1')}
            >
              {t('Open on GitHub', 'Abrir en GitHub')} <ExternalLink size={11} />
            </button>
            {st.prNumber && st.prState !== 'merged' && st.prState !== 'closed' && (
              <ConfirmButton
                onConfirm={merge}
                detail={t(
                  `Squash and merge #${st.prNumber} on GitHub? A merge cannot be undone from here.`,
                  `¿Hacer squash y merge de #${st.prNumber} en GitHub? Un merge no se puede deshacer desde acá.`
                )}
                confirmLabel={t('Yes, merge', 'Sí, mergear')}
                className={cn(quietLink, 'inline-flex items-center gap-1')}
              >
                <GitMerge size={11} /> {t('Merge…', 'Mergear…')}
              </ConfirmButton>
            )}
          </>
        ) : isRepo && hasOrigin && hasGithub === false ? (
          <button type="button" onClick={() => void checkGithub()} className={secondaryBtn}>
            <Check size={12} /> {t('Check again', 'Volver a comprobar')}
          </button>
        ) : undefined,
      body: (
        <div className="space-y-3">
          {mergeError && (
            <p role="alert" className="flex items-start gap-1.5 text-[12px] text-bad">
              <AlertCircle size={13} className="shrink-0 mt-0.5" /> {mergeError}
            </p>
          )}
          {prAvailable ? (
            <PrComposer
              meta={meta}
              specRel={specRel}
              repoId={repoId}
              requirementsMd={requirementsMd}
              fallbackOverview={summaryText}
              onOpened={setPrUrl}
              bare
              primary={current === 'pr'}
              refreshKey={commitRefresh}
            />
          ) : null}
        </div>
      ),
    },
    ...(trackerShown
      ? [
          {
            id: 'tracker' as const,
            title: 'Tracker',
            // Linking the ticket and keeping it in step is the other half of
            // "done", and it belongs after the PR it links, not in a settings page.
            body: (
              <TicketPanel
                meta={meta}
                files={{ requirements: requirementsMd }}
                summary={summaryText}
                bare
                primary={current === 'tracker'}
              />
            ),
          },
        ]
      : []),
  ];

  const stepList = (
    <ol className="space-y-2 min-w-0">
      {steps.map((s, i) => {
        const state = stateOf(s.id);
        const open = isOpen(s.id, state);
        return (
          <Step
            key={s.id}
            n={i + 1}
            title={s.title}
            optionalLabel={s.optional ? t('optional', 'opcional') : undefined}
            state={state}
            open={open}
            onToggle={() => toggle(s.id, state)}
            line={line(s.id, state)}
            actions={s.actions}
          >
            {s.body}
          </Step>
        );
      })}
    </ol>
  );
  if (embedded) return stepList;

  return (
    <div className="h-full overflow-y-auto">
      <div className="k-wide py-6 space-y-5">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[18px] font-semibold text-ink-50 leading-tight">
              {specDone ? t('All tasks complete', 'Todas las tareas completas') : 'Ship'}
            </h2>
            <p className="text-[12px] text-faint">
              {specDone
                ? t(
                    'Work down the steps. One is yours to do at a time; the rest say what they wait for.',
                    'Bajá por los pasos. Hay uno por vez para hacer; el resto dice qué espera.'
                  )
                : t(
                    'Build still has open tasks. You can ship what exists, or finish them first.',
                    'Build todavía tiene tareas abiertas. Podés entregar lo que hay o terminarlas primero.'
                  )}
            </p>
          </div>
          <button
            type="button"
            onClick={polish}
            disabled={busy === 'polish'}
            title={t(
              'One last critical review pass — genuine problems get fixed directly',
              'Una última pasada crítica — los problemas reales se arreglan directamente'
            )}
            className={cn(secondaryBtn, 'shrink-0')}
          >
            {busy === 'polish' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            Polish
          </button>
          {specDone && (
            <button
              type="button"
              onClick={onReopen}
              title={t(
                'Reopen the Build step to change tasks or re-sync the spec with the code',
                'Reabrir el paso Build para cambiar tareas o resincronizar el spec con el código'
              )}
              className={cn(quietLink, 'shrink-0 inline-flex items-center gap-1.5')}
            >
              <RotateCcw size={12} /> {t('Reopen Build', 'Reabrir Build')}
            </button>
          )}
        </div>

        <div className="k-split">
          {stepList}

          {/* Not a step: it feeds the commit message and the PR body. Generated
              on arrival only once the spec is done — earlier it would describe
              half the work and cost a run nobody asked for. */}
          <CompletionSummary meta={meta} specRel={specRel} auto={specDone} onSummary={setSummaryText} />
        </div>
      </div>
    </div>
  );
}

/**
 * Ship. One repository: the numbered steps above. A workspace made of several:
 * the same steps once per repository this spec touched, under one summary and
 * one tracker step.
 */
export function ShipView(props: { meta: SpecMeta; onReopen: () => void }) {
  const multi = useIsMultiRepo();
  return multi ? <ShipMulti {...props} /> : <ShipSteps {...props} />;
}

function ShipMulti({ meta, onReopen }: { meta: SpecMeta; onReopen: () => void }) {
  const t = useT();
  const root = useWorkspace((s) => s.root)!;
  const repos = useWorkspace((s) => s.repos);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const gitRepos = useGit((s) => s.repos);
  const refreshGit = useGit((s) => s.refresh);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const runs = useOrchestrator((s) => s.log.length);

  const [summaryText, setSummaryText] = useState('');
  const [tasksMd, setTasksMd] = useState('');
  const [requirementsMd, setRequirementsMd] = useState<string | undefined>(undefined);
  const [writes, setWrites] = useState<string[]>([]);
  // Repositories with uncommitted changes this spec did not make — in only when asked.
  const [included, setIncluded] = useState<string[]>([]);
  const [trackerConfigured, setTrackerConfigured] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linkNote, setLinkNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void refreshGit();
    window.octo.specs
      .read(root, meta.id)
      .then((res) => {
        setTasksMd(res.files.tasks ?? '');
        setRequirementsMd(res.files.requirements ?? res.files.bugfix);
      })
      .catch(() => undefined);
    if (bridgeReady('history', 'specWrites'))
      window.octo.history
        .specWrites({ workspacePath: root, specId: meta.id })
        .then(setWrites)
        .catch(() => setWrites([]));
    if (bridgeReady('tickets', 'listProviders'))
      window.octo.tickets
        .listProviders(root)
        .then((list) => setTrackerConfigured(list.some((p) => p.enabled)))
        .catch(() => setTrackerConfigured(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, meta.id, meta.updatedAt, runs]);

  const touched = touchedRepos(repos, meta, tasksMd, writes);
  const touchedIds = new Set(touched.map((x) => x.repo.id));
  const others = repos.filter((r) => !touchedIds.has(r.id));
  const strays = others.filter((r) => (gitRepos[r.id]?.files.length ?? 0) > 0);
  const targets = [
    ...touched.map((x) => x.repo),
    ...others.filter((r) => included.includes(r.id)),
  ];

  const prs = targets
    .map((r) => ({ repo: r, st: specRepoState(meta, r.id) }))
    .filter((x) => x.st.prUrl && x.st.prNumber);
  const pending = pendingEvents(meta, { requirements: requirementsMd }, summaryText);
  const specDone = meta.phase === 'done';

  // Second pass: each PR's description names the others. Shown before it is
  // sent — it rewrites text on GitHub — and safe to run again after another PR opens.
  const linkPrs = async () => {
    setLinking(true);
    setLinkNote(null);
    const failed: string[] = [];
    for (const { repo, st } of prs) {
      const cwd = gitRepos[repo.id]?.path ?? repo.path;
      const current = await window.octo.github.getPr({ cwd, number: st.prNumber! });
      if (!current.ok || !current.data) {
        failed.push(repo.id);
        continue;
      }
      const body = withRelatedPrs(
        current.data.body,
        prs.filter((x) => x.repo.id !== repo.id).map((x) => ({ repo: x.repo.id, url: x.st.prUrl! }))
      );
      const res = await window.octo.github.updatePrBody({ cwd, number: st.prNumber!, body });
      if (!res.ok) failed.push(repo.id);
    }
    setLinking(false);
    setLinkNote(
      failed.length
        ? { ok: false, text: t(`Could not update the PR in ${failed.join(', ')}. The others are linked; try again.`, `No se pudo actualizar el PR en ${failed.join(', ')}. Los demás quedaron enlazados; probá de nuevo.`) }
        : { ok: true, text: t(`${prs.length} pull requests now name each other.`, `Los ${prs.length} pull requests ahora se nombran entre sí.`) }
    );
  };

  const polish = async () => {
    setPolishing(true);
    setAssistantOpen(true);
    try {
      await polishSpec(meta);
    } finally {
      setPolishing(false);
    }
  };

  const quietLink = 'text-[11.5px] text-dim hover:text-ink-50 underline-offset-2 hover:underline transition';
  const secondaryBtn =
    'inline-flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg bg-elev text-ink-100 hover:bg-line transition disabled:opacity-50';
  const whyLabel = (why: ('tasks' | 'writes' | 'branch')[]) =>
    why
      .map((w) =>
        w === 'tasks'
          ? t('its tasks name it', 'sus tareas lo nombran')
          : w === 'writes'
            ? t('its runs wrote here', 'sus corridas escribieron acá')
            : t('it has a branch here', 'tiene un branch acá')
      )
      .join(' · ');

  return (
    <div className="h-full overflow-y-auto">
      <div className="k-wide py-6 space-y-5">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[18px] font-semibold text-ink-50 leading-tight">
              {specDone ? t('All tasks complete', 'Todas las tareas completas') : 'Ship'}
            </h2>
            <p className="text-[12px] text-faint">
              {targets.length === 0
                ? t(
                    'This spec has not touched any repository yet — there is nothing to ship.',
                    'Este spec todavía no tocó ningún repositorio — no hay nada para entregar.'
                  )
                : t(
                    `This spec touched ${targets.length} ${targets.length === 1 ? 'repository' : 'repositories'}. Each gets the same branch, its own commit and its own pull request.`,
                    `Este spec tocó ${targets.length} ${targets.length === 1 ? 'repositorio' : 'repositorios'}. Cada uno recibe el mismo branch, su propio commit y su propio pull request.`
                  )}
            </p>
          </div>
          <button type="button" onClick={polish} disabled={polishing} className={cn(secondaryBtn, 'shrink-0')}>
            {polishing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            Polish
          </button>
          {specDone && (
            <button type="button" onClick={onReopen} className={cn(quietLink, 'shrink-0 inline-flex items-center gap-1.5')}>
              <RotateCcw size={12} /> {t('Reopen Build', 'Reabrir Build')}
            </button>
          )}
        </div>

        <div className="k-split">
          <div className="space-y-5 min-w-0">
            {targets.map((repo) => {
              const why = touched.find((x) => x.repo.id === repo.id)?.why;
              return (
                <section key={repo.id} aria-label={repo.id}>
                  <div className="flex items-baseline gap-2 mb-2 px-1">
                    <h3 className="font-mono text-[13px] font-semibold text-ink-50">{repo.id}</h3>
                    <span className="text-[11.5px] text-faint truncate">
                      {why ? whyLabel(why) : t('included by you', 'incluido por vos')}
                    </span>
                  </div>
                  {repo.missing ? (
                    <p className="rounded-xl bg-card px-3.5 py-3 text-[12px] text-bad">
                      {t(`The folder ${repo.path} is missing.`, `Falta la carpeta ${repo.path}.`)}
                    </p>
                  ) : (
                    <ShipSteps meta={meta} onReopen={onReopen} repoId={repo.id} summaryIn={summaryText} />
                  )}
                </section>
              );
            })}

            {prs.length > 1 && (
              <div className="rounded-xl bg-card px-3.5 py-3 space-y-2">
                <div className="text-[13px] font-semibold text-ink-50">
                  {t('Link the pull requests', 'Enlazar los pull requests')}
                </div>
                <p className="text-[12px] text-dim leading-snug">
                  {t(
                    'Adds a "Related pull requests" block to the description of each one, listing the others:',
                    'Agrega un bloque "Related pull requests" a la descripción de cada uno, listando los demás:'
                  )}{' '}
                  {prs.map((x) => `${x.repo.id} #${x.st.prNumber}`).join(' · ')}
                </p>
                <div className="flex items-center gap-3 flex-wrap">
                  <button type="button" onClick={() => void linkPrs()} disabled={linking} className={secondaryBtn}>
                    {linking ? <Loader2 size={12} className="animate-spin" /> : <ExternalLink size={12} />}
                    {t(`Update ${prs.length} descriptions on GitHub`, `Actualizar ${prs.length} descripciones en GitHub`)}
                  </button>
                  {linkNote && (
                    <span role="status" className={cn('text-[12px]', linkNote.ok ? 'text-ok' : 'text-bad')}>
                      {linkNote.text}
                    </span>
                  )}
                </div>
              </div>
            )}

            {(!!meta.ticket || trackerConfigured) && (
              <section aria-label="Tracker" className="rounded-xl bg-card px-3.5 py-3">
                <div className="flex items-baseline gap-2 mb-2">
                  <h3 className="text-[13px] font-semibold text-ink-50">Tracker</h3>
                  <span className="text-[11.5px] text-faint">
                    {!meta.ticket
                      ? t('Not linked to a ticket yet.', 'Todavía no está vinculado a un ticket.')
                      : pending.length === 0
                        ? t('up to date', 'al día')
                        : t(`${pending.length} to send — one per branch and pull request`, `${pending.length} para enviar — una por branch y pull request`)}
                  </span>
                </div>
                <TicketPanel meta={meta} files={{ requirements: requirementsMd }} summary={summaryText} bare primary={false} />
              </section>
            )}

            {strays.filter((r) => !included.includes(r.id)).length > 0 && (
              <p className="px-1 text-[12px] text-faint leading-relaxed">
                {t('Has uncommitted changes this spec did not make:', 'Tiene cambios sin commitear que este spec no hizo:')}{' '}
                {strays
                  .filter((r) => !included.includes(r.id))
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setIncluded((x) => [...x, r.id])}
                      title={t(`Ship ${r.id} with this spec too`, `Entregar ${r.id} también con este spec`)}
                      className="mr-2 font-mono text-dim hover:text-ink-50 underline underline-offset-2"
                    >
                      {r.id} — {t('include', 'incluir')}
                    </button>
                  ))}
              </p>
            )}
          </div>

          <CompletionSummary meta={meta} specRel={meta.path} auto={specDone} onSummary={setSummaryText} />
        </div>
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  optionalLabel,
  state,
  open,
  onToggle,
  line,
  actions,
  children,
}: {
  n: number;
  title: string;
  optionalLabel?: string;
  state: StepState;
  open: boolean;
  onToggle: () => void;
  line: ReactNode;
  /** controls on the collapsed line — siblings of the toggle, never inside it */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const quiet = state === 'waiting';
  return (
    <li
      aria-current={state === 'current' ? 'step' : undefined}
      className={cn(
        'rounded-xl bg-card',
        state === 'current' && 'ring-1 ring-ink-50/[0.14]',
        quiet && 'opacity-70'
      )}
    >
      <div className="flex items-start gap-2 px-3.5 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex-1 min-w-0 flex items-start gap-3 text-left group"
        >
          <span
            className={cn(
              'mt-px w-[22px] h-[22px] shrink-0 grid place-items-center rounded-full text-[11px] font-semibold tabular-nums',
              state === 'done'
                ? 'bg-good/15 text-ok'
                : state === 'current'
                  ? 'bg-ink-50 text-ink-950'
                  : 'ring-1 ring-ink-600 text-dim'
            )}
          >
            {state === 'done' ? <Check size={12} /> : n}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span
                className={cn(
                  'text-[13px] font-semibold',
                  state === 'current' ? 'text-ink-50' : 'text-ink-200'
                )}
              >
                {title}
              </span>
              {optionalLabel && <span className="text-[11px] text-faint">{optionalLabel}</span>}
            </span>
            <span className="block text-[12px] text-dim leading-snug mt-0.5">{line}</span>
          </span>
          <ChevronRight
            size={13}
            className={cn(
              'mt-1 shrink-0 text-faint group-hover:text-ink-200 transition',
              open && 'rotate-90'
            )}
          />
        </button>
        {actions && <div className="flex items-center gap-3 shrink-0 flex-wrap justify-end pt-0.5">{actions}</div>}
      </div>
      {/* Kept mounted while collapsed: a PR draft, a commit message or a
          running review must survive closing the step. */}
      <div hidden={!open} className="pl-[50px] pr-3.5 pb-3.5">
        {children}
      </div>
    </li>
  );
}
