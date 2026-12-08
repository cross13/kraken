import { useGit } from '../../stores/git';
import { IMPLICIT_REPO_ID, specRepoState } from '../../../electron/shared/repos';
import { useEffect, useState } from 'react';
import { FileSearch, Loader2, AlertCircle } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import {
  localReviewPrompt,
  parseReview,
  reviewCounts,
  reviewHeadFromMarkdown,
  reviewToMarkdown,
  runReview,
} from '../../lib/codeReview';
import { FindingsList, countsLabel } from './FindingsList';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import type { CodeReview, ReviewSeverity, SpecMeta } from '../../../electron/shared/types';

/** What the Ship stepper needs to write the review step's one-line result. */
export interface ReviewStepState {
  /** a review exists (finished, saved) */
  reviewed: boolean;
  /** commits landed after it */
  stale: boolean;
  running: boolean;
  counts: Record<ReviewSeverity, number> | null;
}

/**
 * Code review — the optional step between Commit and Pull request. Reviews the
 * branch's committed diff against its base (the same range the PR will show),
 * writes the result to the spec's `review.md` and stamps `SpecMeta.review` with
 * HEAD so a later commit marks it stale. Advisory: it never blocks the PR.
 */
export function CodeReviewPanel({
  meta,
  specRel,
  bare = false,
  primary = false,
  refreshKey,
  onState,
  repoId,
}: {
  meta: SpecMeta;
  specRel: string;
  /** review this repository's branch — a multi-repo workspace has one review per repository */
  repoId?: string;
  /** no card and no heading — the caller (a Ship step) already frames it */
  bare?: boolean;
  /** filled action — only where the review is the one thing left to do */
  primary?: boolean;
  /** re-read HEAD when this changes, so a new commit shows as stale at once */
  refreshKey?: unknown;
  onState?: (s: ReviewStepState) => void;
}) {
  const t = useT();
  // `root` holds the spec (and its review file); `gitRoot` is the repository read.
  const root = useWorkspace((s) => s.root)!;
  const gitRoot = useGit((s) => s.repos[repoId ?? IMPLICIT_REPO_ID]?.path) ?? root;
  const st = specRepoState(meta, repoId);
  // The branch this one was cut from, when Ship recorded it — else git's default base.
  const reviewBase = st.baseBranch;
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const [review, setReview] = useState<CodeReview | null>(null);
  const [reviewedHead, setReviewedHead] = useState<string | null>(st.review?.sha ?? null);
  const [head, setHead] = useState<string | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    window.octo.specs
      .readReview(root, meta.id, repoId)
      .then((md) => {
        if (!alive || !md) return;
        setReview(parseReview(md, `branch:${st.branch ?? ''}`));
        setReviewedHead(reviewHeadFromMarkdown(md));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [root, meta.id, st.branch, repoId]);

  useEffect(() => {
    let alive = true;
    window.octo.git
      .branchDiff({ cwd: gitRoot, base: reviewBase })
      .then((d) => alive && setHead(d.head))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [gitRoot, st.branch, refreshKey]);

  const start = async () => {
    setError(null);
    const diff = await window.octo.git.branchDiff({ cwd: gitRoot, base: reviewBase });
    if (!diff.ok)
      return setError(diff.error ?? t('Could not read the branch diff.', 'No se pudo leer el diff del branch.'));
    if (!diff.patch.trim())
      return setError(
        t(
          `Nothing committed on this branch yet against ${diff.base}.`,
          `Todavía no hay nada commiteado en este branch contra ${diff.base}.`
        )
      );
    setHead(diff.head);
    setLive('');
    const run = runReview({
      target: `branch:${st.branch ?? diff.head ?? ''}`,
      title: `Code review · ${meta.name}${repoId ? ` · ${repoId}` : ''}`,
      repoId,
      prompt: localReviewPrompt(meta, diff, specRel),
      specId: meta.id,
      onDelta: setLive,
    });
    setRunning(run.requestId);
    const result = await run.done;
    setRunning(null);
    if (!result)
      return setError(
        t(
          'The review did not finish — see History in the panel (⌘⇧J).',
          'El review no terminó — mirá History en el panel (⌘⇧J).'
        )
      );
    setReview(result);
    setReviewedHead(diff.head);
    await window.octo.specs.saveReview({
      root,
      id: meta.id,
      repoId,
      markdown: reviewToMarkdown(result, diff.head),
      stamp: { at: result.createdAt, sha: diff.head ?? '', counts: reviewCounts(result.findings) },
    });
    refreshAll();
  };

  const stale = !!review && !!head && !!reviewedHead && head !== reviewedHead;
  const counts = review ? reviewCounts(review.findings) : null;

  const isRunning = !!running;
  const reviewed = !!review;
  const countsKey = counts ? JSON.stringify(counts) : '';
  useEffect(() => {
    onState?.({ reviewed, stale, running: isRunning, counts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewed, stale, isRunning, countsKey]);

  const action = running ? (
    <button
      type="button"
      onClick={() => void window.octo.claude.cancel(running)}
      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] text-dim hover:text-ink-50"
    >
      <Loader2 size={12} className="animate-spin" /> {t('Reviewing… stop', 'Revisando… detener')}
    </button>
  ) : (
    <button
      type="button"
      onClick={start}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition',
        primary ? 'bg-accent text-accent-fg hover:opacity-90' : 'bg-elev text-ink-100 hover:bg-line'
      )}
    >
      <FileSearch size={12} />{' '}
      {review ? t('Review again', 'Revisar de nuevo') : t('Review changes', 'Revisar cambios')}
    </button>
  );

  const staleTag = stale && (
    <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold text-warn">
      {t('stale — new commits since', 'desactualizado — hay commits nuevos')}
    </span>
  );

  const content = (
    <>
      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-[12px] text-bad">
          <AlertCircle size={12} /> {error}
        </p>
      )}

      {running && (
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-raised p-2 font-mono text-[11px] text-dim">
          {live || t('Reading the diff…', 'Leyendo el diff…')}
        </pre>
      )}

      {!running && review && (
        <>
          {review.summary && <p className="whitespace-pre-wrap text-[12.5px] text-ink-200">{review.summary}</p>}
          <FindingsList findings={review.findings} />
        </>
      )}

      {!running && !review && !error && (
        <p className="text-[12px] text-dim leading-relaxed">
          {t(
            "Reviews the committed diff of this branch against its base — the same range the PR will show — and checks it against the spec's criteria. Read-only; fixes are one click per finding.",
            'Revisa el diff commiteado de este branch contra su base — el mismo rango que va a mostrar el PR — y lo contrasta con los criterios del spec. Solo lectura; cada hallazgo se arregla con un clic.'
          )}
        </p>
      )}
    </>
  );

  if (bare) {
    return (
      <div className="space-y-3">
        {content}
        <div className="flex items-center gap-2.5 flex-wrap">
          {action}
          {staleTag}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-card p-4 space-y-3">
      <div className="flex items-center gap-2">
        <FileSearch size={13} className="text-dim" />
        <h3 className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Code review</h3>
        {counts && (
          <span className={cn('text-[11px]', counts.blocker ? 'text-bad' : 'text-dim')}>{countsLabel(counts)}</span>
        )}
        {staleTag}
        <div className="ml-auto flex gap-2">{action}</div>
      </div>
      {content}
    </div>
  );
}
