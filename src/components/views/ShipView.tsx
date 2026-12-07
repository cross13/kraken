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
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useGit } from '../../stores/git';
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
export function ShipView({ meta, onReopen }: { meta: SpecMeta; onReopen: () => void }) {
  const t = useT();
  const root = useWorkspace((s) => s.root)!;
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const openOverlay = useUi((s) => s.openOverlay);
  const openSide = useUi((s) => s.openSide);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);

  const gitReady = useGit((s) => s.ready);
  const isRepo = useGit((s) => s.isRepo);
  const branch = useGit((s) => s.branch);
  const changed = useGit((s) => s.files.length);
  const hasOrigin = useGit((s) => s.hasOrigin);
  const refreshGit = useGit((s) => s.refresh);

  const specRel = meta.path.replace(root + '/', '');
  const [summaryText, setSummaryText] = useState('');
  const [busy, setBusy] = useState<null | 'branch' | 'polish'>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [prUrl, setPrUrl] = useState<string | null>(meta.prUrl ?? null);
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
    setPrUrl(meta.prUrl ?? null);
  }, [meta.prUrl]);

  useEffect(() => {
    window.octo.specs
      .read(root, meta.id)
      .then((res) => setRequirementsMd(res.files.requirements ?? res.files.bugfix))
      .catch(() => setRequirementsMd(undefined));
  }, [root, meta.id]);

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
        .listProviders(root)
        .then((list) => setTrackerConfigured(list.some((p) => p.enabled)))
        .catch(() => setTrackerConfigured(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  const targetBranch = meta.branch ?? `feat/${meta.id}`;
  const onProtectedBranch = branch === 'main' || branch === 'master';
  const specDone = meta.phase === 'done';

  const createBranch = async () => {
    setBusy('branch');
    setBranchError(null);
    try {
      const res = await window.octo.git.createBranch({
        workspacePath: root,
        specId: meta.id,
        branch: targetBranch,
      });
      if (!res.ok)
        setBranchError(res.error ?? t('Could not create the branch.', 'No se pudo crear el branch.'));
      else setStayOnBase(false);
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
    if (!meta.prNumber) return;
    setMergeError(null);
    const res = await window.octo.github.mergePr({
      cwd: root,
      specId: meta.id,
      number: meta.prNumber,
      method: 'squash',
    });
    if (!res.ok) setMergeError(res.error ?? t('The merge failed.', 'Falló el merge.'));
    await refreshAll();
  };

  // ── where each step stands ────────────────────────────────────────────────
  const branchDone = isRepo && !!branch && (!onProtectedBranch || stayOnBase);
  const commitDone = isRepo && changed === 0;
  const prAvailable = isRepo && hasOrigin && hasGithub === true;
  const prDone = !!prUrl;
  const reviewed = review ? review.reviewed : !!meta.review;
  const reviewFresh = reviewed && !review?.stale;
  const reviewCounts = review?.counts ?? meta.review?.counts ?? null;
  const pending = pendingEvents(meta, { requirements: requirementsMd }, summaryText);
  const trackerShown = !!meta.ticket || trackerConfigured;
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

  const commitRefresh = `${branch}:${meta.lastCommitHash}:${changed}`;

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
                ` · ${t('shipping from the default branch', 'se entrega desde el branch por defecto')}`}
            </>
          );
        return !isRepo
          ? t(
              'This folder is not a git repository yet — creating the branch initialises one.',
              'Esta carpeta todavía no es un repositorio git — al crear el branch se inicializa uno.'
            )
          : branch
            ? t(
                `You are on ${branch}. Give this spec its own branch before committing.`,
                `Estás en ${branch}. Dale a este spec su propio branch antes de commitear.`
              )
            : t(
                'HEAD is detached. Create the branch to commit onto.',
                'HEAD está suelto (detached). Creá el branch sobre el que commitear.'
              );
      case 'commit':
        if (state === 'done')
          return meta.lastCommitHash ? (
            <>
              <code className="font-mono text-ink-100">{meta.lastCommitHash.slice(0, 7)}</code> ·{' '}
              {meta.lastCommitPushed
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
              {meta.prNumber ? `PR #${meta.prNumber}` : 'PR'}
              {meta.prState === 'merged'
                ? ` · ${t('merged', 'mergeado')}`
                : meta.prState === 'closed'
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
            {(!branchDone || onProtectedBranch) && (
              <button
                type="button"
                onClick={createBranch}
                disabled={!!busy}
                className={cn(
                  'inline-flex items-center gap-1.5 text-[12px] px-3.5 py-2 rounded-lg font-semibold transition disabled:opacity-50',
                  current === 'branch'
                    ? 'bg-accent text-accent-fg hover:opacity-90'
                    : 'bg-elev text-ink-100 hover:bg-line'
                )}
              >
                {busy === 'branch' ? <Loader2 size={12} className="animate-spin" /> : <GitBranch size={12} />}
                {t('Create branch', 'Crear branch')} <span className="font-mono font-normal">{targetBranch}</span>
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
            {meta.prNumber && meta.prState !== 'merged' && meta.prState !== 'closed' && (
              <ConfirmButton
                onConfirm={merge}
                detail={t(
                  `Squash and merge #${meta.prNumber} on GitHub? A merge cannot be undone from here.`,
                  `¿Hacer squash y merge de #${meta.prNumber} en GitHub? Un merge no se puede deshacer desde acá.`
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

          {/* Not a step: it feeds the commit message and the PR body. Generated
              on arrival only once the spec is done — earlier it would describe
              half the work and cost a run nobody asked for. */}
          <CompletionSummary meta={meta} specRel={specRel} auto={specDone} onSummary={setSummaryText} />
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
