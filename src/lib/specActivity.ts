import { useMemo } from 'react';
import { useOrchestrator } from '../stores/orchestrator';
import { useT } from './i18n';
import type { ActiveRun } from '../../electron/shared/types';

/**
 * **Where Claude is working**, for the signals that say so outside the run's own
 * screen: the activity bar, the spec's step row, the Specs side view and the
 * "Claude is elsewhere" strip.
 *
 * One rule runs through all of them: **what moves is Claude working**; still
 * orange waits on you. So these only ever read the orchestrator's live runs —
 * nothing here is guessed from the documents.
 */

/** The spec step a run is working on. */
export type ActivityStep = 'requirements' | 'clarify' | 'plan' | 'tasks' | 'build' | 'ship';

/** Read the step back from what every run already carries: its `source` and `kind`. */
export function stepOfRun(run: Pick<ActiveRun, 'source' | 'kind'>): ActivityStep | null {
  const src = run.source ?? '';
  if (src === 'spec:requirements' || src === 'spec:bugfix') return 'requirements';
  if (src === 'spec:plan') return 'plan';
  if (src === 'spec:tasks') return 'tasks';
  if (src === 'open-questions') return 'clarify';
  if (src === 'summary:completion' || src === 'review') return 'ship';
  if (
    run.kind === 'task' ||
    run.kind === 'refine' ||
    run.kind === 'polish' ||
    /^(task|refine|rework|wave|task-)[:-]/.test(src) ||
    src === 'polish'
  )
    return 'build';
  return null;
}

export const STEP_LABEL: Record<ActivityStep, string> = {
  requirements: 'Requirements',
  clarify: 'Clarify',
  plan: 'Plan',
  tasks: 'Tasks',
  build: 'Build',
  ship: 'Ship',
};

export interface SpecActivity {
  /** live runs of this spec */
  count: number;
  /** how many of those are paused on a question — they wait on you, not the other way round */
  asking: number;
  /** the step of its newest run, when that run is on a step */
  step: ActivityStep | null;
  /** every step with a run going */
  steps: Set<ActivityStep>;
  /** when the oldest live run of this spec started — for "0:42" */
  since: number | null;
}

const LIVE = (r: ActiveRun) => r.status === 'running' || r.status === 'queued';

/** The live runs of one spec (or of all of them, with `specId` undefined), summarized. */
export function useSpecActivity(specId: string | null | undefined): SpecActivity {
  const runs = useOrchestrator((s) => s.runs);
  return useMemo(() => {
    const mine = Object.values(runs).filter((r) => LIVE(r) && (specId === undefined || r.specId === specId));
    const steps = new Set<ActivityStep>();
    let newest: ActiveRun | null = null;
    let since: number | null = null;
    for (const r of mine) {
      if (r.ask) continue; // paused on a question: not moving
      const s = stepOfRun(r);
      if (s) steps.add(s);
      if (s && (!newest || (r.startedAt ?? 0) > (newest.startedAt ?? 0))) newest = r;
      if (r.startedAt && (since === null || r.startedAt < since)) since = r.startedAt;
    }
    return { count: specId === null ? 0 : mine.length, asking: mine.filter((r) => r.ask).length, step: newest ? stepOfRun(newest) : null, steps, since };
  }, [runs, specId]);
}

/** Every spec with a live run, by id → the step its newest run is on. */
export function useWorkingSpecs(): Map<string, { step: ActivityStep | null; count: number; since: number | null }> {
  const runs = useOrchestrator((s) => s.runs);
  return useMemo(() => {
    const out = new Map<string, { step: ActivityStep | null; count: number; since: number | null; at: number }>();
    for (const r of Object.values(runs)) {
      if (!LIVE(r) || r.ask || !r.specId) continue;
      const cur = out.get(r.specId) ?? { step: null, count: 0, since: null, at: -1 };
      cur.count += 1;
      const s = stepOfRun(r);
      if (s && (r.startedAt ?? 0) >= cur.at) {
        cur.step = s;
        cur.at = r.startedAt ?? 0;
      }
      if (r.startedAt && (cur.since === null || r.startedAt < cur.since)) cur.since = r.startedAt;
      out.set(r.specId, cur);
    }
    return out;
  }, [runs]);
}

/** "drafting", "running 3 tasks"… — what the run on a step is doing, in words. */
export function useActivityVerb() {
  const t = useT();
  return (step: ActivityStep | null, count: number) =>
    step === null
      ? t('working', 'trabajando')
      : step === 'build'
      ? count === 1
        ? t('1 task running', '1 tarea corriendo')
        : t(`${count} running`, `${count} corriendo`)
      : step === 'clarify'
        ? t('finding questions', 'buscando preguntas')
        : step === 'ship'
          ? t('writing', 'escribiendo')
          : t('drafting', 'redactando');
}

/** m:ss since a start time. */
export function sinceClock(since: number | null, now: number): string {
  if (!since) return '';
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
