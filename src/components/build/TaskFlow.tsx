import { ConfirmButton } from '../ConfirmButton';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import { AlertTriangle, Maximize2, Play, RotateCcw, Square, Wand2, X, Ban } from 'lucide-react';
import type { ParsedTask } from '../../lib/tasks';
import type { RunQuestionRequest } from '../../../electron/shared/types';
import { RunQuestionForm } from '../RunQuestionForm';
import { cn } from '../../lib/cn';
import { isMod } from '../../lib/shortcut';
import { useT } from '../../lib/i18n';
import { prefersStill } from '../home/JobScenes';

/**
 * Build's task board as a connected flow: one column per wave, one block per
 * task, one wire per dependency. It speaks the vocabulary of Home's stage
 * (`JobScenes`) — a dot lands on the task an agent takes, the tick pops when it
 * finishes, the wire to whatever waited on it draws itself — but nothing here is
 * a loop: every motion is a real state change of a real run.
 *
 * Colour comes from the activity bar's tokens (`--actbar*`), like the stage.
 */

/** What a task is doing, as the board shows it. `queued` = ready, no free slot. */
export type TaskState = 'done' | 'running' | 'failed' | 'ready' | 'queued' | 'locked';

/** One line of a run's live output: a tool call, or a line Claude wrote. */
export interface PreviewLine {
  n: number;
  kind: 'tool' | 'text';
  text: string;
}

export interface TaskView {
  state: TaskState;
  /** who is on it, while it runs */
  agent: string | null;
  startedAt: number | null;
  /** the run's output so far, oldest first */
  lines: PreviewLine[];
  /** the last run's error, when it failed and nothing has succeeded since */
  error: string | null;
  /** the question its run is paused on: still `running`, but it waits for you */
  ask?: { requestId: string; request: RunQuestionRequest } | null;
  /** the repository it works in — only in a workspace made of several */
  repo?: string | null;
  /** it names no repository of this workspace, so it cannot start */
  needsRepo?: boolean;
}

/** A block's size and the space around it. `COMPACT` is the diagram read for its wires alone. */
interface Dims {
  W: number;
  H: number;
  GAP_X: number;
  GAP_Y: number;
}
const FULL: Dims = { W: 264, H: 172, GAP_X: 64, GAP_Y: 24 };
const COMPACT: Dims = { W: 236, H: 44, GAP_X: 56, GAP_Y: 10 };
const HEAD = 36;

const pop = { duration: 0.34, ease: 'back.out(2.6)' };

const ink = 'text-[rgb(var(--actbar-ink))]';
const strong = 'text-[rgb(var(--actbar-ink-strong))]';

/** 42s · 3m 07s — how long a run has been going. */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

/** The first non-empty line of an error, capped — a block is not a transcript. */
export function firstLine(error: string): string {
  const line = error.split('\n').find((l) => l.trim()) ?? error;
  return line.length > 240 ? `${line.slice(0, 240)}…` : line;
}

interface Placed {
  task: ParsedTask;
  x: number;
  y: number;
}

interface Wire {
  key: string;
  from: string;
  d: string;
}

/** Columns by wave, each centred on the tallest; wires only run forward. */
function layout(groups: [number, ParsedTask[]][], { W, H, GAP_X, GAP_Y }: Dims) {
  const tallest = Math.max(1, ...groups.map(([, ts]) => ts.length));
  const height = HEAD + tallest * H + (tallest - 1) * GAP_Y;
  const width = groups.length * W + Math.max(0, groups.length - 1) * GAP_X;
  const placed = new Map<string, Placed & { col: number }>();
  groups.forEach(([, ts], col) => {
    const colH = ts.length * H + (ts.length - 1) * GAP_Y;
    const top = HEAD + (height - HEAD - colH) / 2;
    ts.forEach((task, i) => {
      placed.set(task.id, { task, col, x: col * (W + GAP_X), y: top + i * (H + GAP_Y) });
    });
  });
  const wires: Wire[] = [];
  for (const to of placed.values()) {
    for (const dep of to.task.dependencies) {
      const from = placed.get(dep);
      if (!from || from.col > to.col) continue;
      const y1 = from.y + H / 2;
      const y2 = to.y + H / 2;
      let d: string;
      if (from.col === to.col) {
        // Same wave: bow out to the left, in the gutter between columns.
        const x = to.x;
        d = `M${x} ${y1} C${x - 30} ${y1} ${x - 30} ${y2} ${x} ${y2}`;
      } else {
        const x1 = from.x + W;
        const x2 = to.x;
        const mid = Math.max(GAP_X / 2, (x2 - x1) / 2);
        d = `M${x1} ${y1} C${x1 + mid} ${y1} ${x2 - mid} ${y2} ${x2} ${y2}`;
      }
      wires.push({ key: `${dep}>${to.task.id}`, from: dep, d });
    }
  }
  return { width, height, placed: Array.from(placed.values()), wires };
}

export function TaskFlow({
  groups,
  views,
  now,
  selectedId,
  slotsBusy,
  waveReady,
  compact = false,
  onSelect,
  onInspect,
  onRun,
  onStop,
  onRunWave,
}: {
  /** one line per block — id, task, state — so a long plan's wires fit on screen */
  compact?: boolean;
  groups: [number, ParsedTask[]][];
  views: Record<string, TaskView>;
  now: number;
  selectedId: string | null;
  /** every parallel slot is taken — nothing new can start */
  slotsBusy: boolean;
  /** wave number → it has a task that could start now */
  waveReady: (num: number) => boolean;
  onSelect: (id: string) => void;
  onInspect: (id: string) => void;
  onRun: (task: ParsedTask) => void;
  onStop: (id: string) => void;
  onRunWave: (num: number) => void;
}) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const dims = compact ? COMPACT : FULL;
  const { W, GAP_X } = dims;
  const { width, height, placed, wires } = useMemo(() => layout(groups, dims), [groups, dims]);

  // The board arrives the way a scene does on Home's stage.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || prefersStill()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.querySelectorAll('[data-node]'),
        { y: 12, scale: 0.97 },
        { y: 0, scale: 1, duration: 0.4, ease: 'power3.out', stagger: 0.03, clearProps: 'transform' }
      );
    }, el);
    return () => ctx.revert();
  }, []);

  // Every change of state plays once. React owns the resting values (opacity,
  // dash offset); the tweens only travel between them, so a remount, a theme
  // switch or reduced motion all land on the same picture.
  const seen = useRef<Map<string, TaskState> | null>(null);
  const stateKey = placed.map((p) => `${p.task.id}:${views[p.task.id]?.state}`).join('|');
  useLayoutEffect(() => {
    const el = rootRef.current;
    const prev = seen.current;
    seen.current = new Map(placed.map((p) => [p.task.id, views[p.task.id]?.state ?? 'locked']));
    if (!el || !prev || prefersStill()) return;
    const q = gsap.utils.selector(el);
    for (const { task } of placed) {
      const was = prev.get(task.id);
      const is = views[task.id]?.state;
      if (was === undefined || was === is) continue;
      const id = CSS.escape(task.id);
      if (is === 'running') gsap.fromTo(q(`[data-dot="${id}"]`), { scale: 0 }, { scale: 1, ...pop });
      if (was === 'running') {
        gsap.fromTo(
          q(`[data-dot="${id}"]`),
          { opacity: 1, scale: 1 },
          { opacity: 0, scale: 2.6, duration: 0.25, ease: 'power1.out' }
        );
      }
      if (is === 'done') {
        gsap.fromTo(q(`[data-ok="${id}"]`), { scale: 0 }, { scale: 1, ...pop });
        gsap.fromTo(
          q(`[data-wire="${id}"]`),
          { strokeDashoffset: 1 },
          { strokeDashoffset: 0, duration: 0.45, ease: 'power2.inOut', stagger: 0.08 }
        );
        gsap.fromTo(
          q(`[data-node="${id}"]`),
          { scale: 1 },
          { scale: 1.02, duration: 0.18, yoyo: true, repeat: 1, ease: 'power1.out', clearProps: 'transform' }
        );
      }
      if (is === 'failed') {
        gsap.fromTo(
          q(`[data-node="${id}"]`),
          { x: 0 },
          { x: 3, duration: 0.05, repeat: 7, yoyo: true, ease: 'none', clearProps: 'transform' }
        );
      }
    }
  }, [stateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="h-full overflow-auto rounded-xl bg-[rgb(var(--actbar))]">
      <div className="inline-grid min-w-full min-h-full place-items-center p-5">
        <div ref={rootRef} className="relative shrink-0" style={{ width, height }}>
          {groups.map(([num, tasks], col) => {
            const done = tasks.filter((x) => x.done).length;
            const running = tasks.filter((x) => views[x.id]?.state === 'running').length;
            const reached = done > 0 || running > 0 || waveReady(num);
            return (
              <div
                key={num}
                className={cn('absolute top-0 flex items-center gap-2 text-[12.5px]', ink, !reached && 'opacity-60')}
                style={{ left: col * (W + GAP_X), width: W, height: HEAD - 10 }}
              >
                <b className={cn('font-semibold', reached && strong)}>Wave {num}</b>
                <span className="tabular-nums">
                  {done}/{tasks.length}
                </span>
                {running > 0 && (
                  <span>
                    · {running} {t('running', 'en curso')}
                  </span>
                )}
                {waveReady(num) && (
                  <button
                    onClick={() => onRunWave(num)}
                    title={t(
                      "Runs this wave's ready tasks in parallel, then stops",
                      'Ejecuta en paralelo las tareas listas de esta wave y se detiene'
                    )}
                    className={cn('ml-auto flex items-center gap-1 rounded-md px-1.5 py-1 text-[11.5px] transition hover:text-[rgb(var(--actbar-ink-strong))]')}
                  >
                    <Play size={10} /> {t('Run wave', 'Ejecutar wave')}
                  </button>
                )}
              </div>
            );
          })}

          <svg className="absolute inset-0 overflow-visible pointer-events-none" width={width} height={height} aria-hidden>
            {wires.map((w) => (
              <g key={w.key} fill="none">
                <path d={w.d} stroke="rgb(var(--actbar-ink) / 0.28)" strokeWidth={1.5} />
                <path
                  data-wire={w.from}
                  d={w.d}
                  pathLength={1}
                  stroke="rgb(var(--good))"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeDasharray={1}
                  style={{ strokeDashoffset: views[w.from]?.state === 'done' ? 0 : 1 }}
                />
              </g>
            ))}
          </svg>

          {placed.map(({ task, x, y }) => (
            <TaskNode
              key={task.id}
              task={task}
              view={views[task.id]}
              x={x}
              y={y}
              now={now}
              dims={dims}
              compact={compact}
              selected={selectedId === task.id}
              slotsBusy={slotsBusy}
              onSelect={() => onSelect(task.id)}
              onInspect={() => onInspect(task.id)}
              onRun={() => onRun(task)}
              onStop={() => onStop(task.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function TaskNode({
  task,
  view,
  x,
  y,
  now,
  dims,
  compact,
  selected,
  slotsBusy,
  onSelect,
  onInspect,
  onRun,
  onStop,
}: {
  task: ParsedTask;
  view: TaskView | undefined;
  x: number;
  y: number;
  now: number;
  dims: Dims;
  compact: boolean;
  selected: boolean;
  slotsBusy: boolean;
  onSelect: () => void;
  onInspect: () => void;
  onRun: () => void;
  onStop: () => void;
}) {
  const t = useT();
  const state = view?.state ?? 'locked';
  const agent = view?.agent ?? task.agent ?? null;
  const tail = (view?.lines ?? []).slice(-3);
  const waits =
    task.dependencies.length > 0
      ? `${t('Waits for', 'Espera a')} ${task.dependencies.join(', ')}`
      : t('Waits for the wave before it', 'Espera a la wave anterior');
  const note =
    state === 'locked'
      ? waits
      : state === 'queued'
        ? t('In line: every parallel slot is busy', 'En cola: todos los lugares en paralelo están ocupados')
        : state === 'ready'
          ? t('Ready to start', 'Lista para empezar')
          : state === 'running'
            ? t('Working…', 'Trabajando…')
            : state === 'done'
              ? t('Completed', 'Completada')
              : '';
  const status = view?.ask
    ? t('Asks you', 'Te pregunta')
    : state === 'running'
      ? view?.startedAt
        ? `${t('Running', 'En curso')} · ${elapsed(now - view.startedAt)}`
        : t('Running', 'En curso')
      : state === 'failed'
        ? t('Failed', 'Falló')
        : state === 'queued'
          ? t('In line', 'En cola')
          : '';
  const act = 'flex items-center gap-1 rounded-md px-1.5 h-6 text-[11.5px] font-semibold transition';

  return (
    <div
      data-node={task.id}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onDoubleClick={onInspect}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      title={t(
        'Select to follow this task — double-click for its run details and transcript',
        'Elegila para seguir esta tarea — doble clic para ver los detalles de la corrida y el transcript'
      )}
      className={cn(
        'group absolute flex flex-col gap-1.5 rounded-[10px] border cursor-pointer outline-none transition-[background-color,border-color,opacity]',
        compact ? 'justify-center px-3' : 'px-3.5 pt-3 pb-2.5',
        'bg-[rgb(var(--actbar-ink-strong)/0.05)] hover:bg-[rgb(var(--actbar-ink-strong)/0.09)]',
        'focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]',
        ink,
        state === 'done'
          ? 'border-good'
          : state === 'failed'
            ? 'border-bad'
            : view?.ask
              ? 'border-[rgb(var(--actbar-mark))]'
              : 'border-[rgb(var(--actbar-ink)/0.25)]',
        state === 'locked' && 'opacity-50',
        selected && 'ring-1 ring-[rgb(var(--actbar-ink-strong))]'
      )}
      style={{ left: x, top: y, width: dims.W, height: dims.H }}
    >
      <span
        data-dot={task.id}
        aria-hidden
        className="absolute left-3 -top-1.5 w-2.5 h-2.5 rounded-full bg-[rgb(var(--actbar-mark))] shadow-[0_0_0_5px_rgb(var(--actbar-mark)/0.22)] pointer-events-none"
        style={{ opacity: state === 'running' ? 1 : 0 }}
      />

      <div className="flex items-center gap-2 min-w-0">
        <span className={cn('font-mono text-[12px] font-semibold', strong)}>{task.id}</span>
        {compact ? (
          <span className={cn('flex-1 min-w-0 truncate text-[12.5px] font-semibold', strong)} title={task.description}>
            {task.description || t('(no description)', '(sin descripción)')}
          </span>
        ) : (
          agent && <span className="font-mono text-[11.5px] truncate">@{agent}</span>
        )}
        <span className="ml-auto flex items-center gap-1.5 shrink-0 text-[11.5px] tabular-nums">
          {state === 'failed' && <AlertTriangle size={12} className={strong} />}
          <span className={cn((state === 'failed' || state === 'running') && strong)}>{status}</span>
          <span
            data-ok={task.id}
            aria-hidden
            className="w-4 h-4 rounded-full bg-good grid place-items-center"
            style={{ display: state === 'done' ? undefined : 'none' }}
          >
            <svg width="9" height="9" viewBox="0 0 8 8" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1.5 4.2 3.3 6 6.5 2" />
            </svg>
          </span>
        </span>
      </div>

      {!compact && (
        <>
      <div className={cn('text-[13.5px] font-semibold truncate', strong)} title={task.description}>
        {task.description || t('(no description)', '(sin descripción)')}
      </div>

      {/* What this instance is doing: the tail of its run. */}
      <div
        className={cn(
          'flex-1 min-h-0 overflow-hidden rounded-md px-2.5 py-1.5 flex flex-col justify-end gap-0.5',
          state === 'failed'
            ? 'bg-bad/25'
            : 'bg-black/40 border border-[rgb(var(--actbar-ink)/0.12)]'
        )}
      >
        {state === 'failed' && view?.error ? (
          <span className={cn('text-[11.5px] leading-4 line-clamp-3 break-words', strong)}>{firstLine(view.error)}</span>
        ) : tail.length > 0 ? (
          tail.map((l) => (
            <span
              key={l.n}
              className={cn(
                'k-flow-line block truncate text-[11.5px] leading-4',
                l.kind === 'tool' ? cn('font-mono', strong) : ink
              )}
            >
              {l.text}
            </span>
          ))
        ) : (
          <span className="block truncate text-[11.5px] leading-4">{note}</span>
        )}
      </div>

      <div className="flex items-center gap-2 h-6">
        <span aria-hidden className="flex-1 h-[3px] rounded-full overflow-hidden bg-[rgb(var(--actbar-ink)/0.16)]">
          {state === 'running' && !view?.ask && <span className="k-flow-sweep block h-full w-1/3 rounded-full bg-[rgb(var(--actbar-mark))]" />}
          {state === 'done' && <span className="block h-full bg-good" />}
        </span>
        {state === 'running' ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onStop();
            }}
            title={t(
              'Stop this task only — the rest of the wave keeps running',
              'Detiene solo esta tarea — el resto de la wave sigue corriendo'
            )}
            className={cn(act, 'hover:text-[rgb(var(--actbar-ink-strong))]')}
          >
            <Square size={10} /> {t('Stop', 'Detener')}
          </button>
        ) : state === 'failed' || state === 'ready' || state === 'queued' ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRun();
            }}
            disabled={slotsBusy}
            title={
              slotsBusy
                ? t('Every parallel slot is busy — wait for a task to finish', 'Todos los lugares en paralelo están ocupados — esperá a que termine una tarea')
                : state === 'failed'
                  ? t('Run this task again', 'Volver a ejecutar esta tarea')
                  : t('Starts one Claude run for this task', 'Inicia una corrida de Claude para esta tarea')
            }
            className={cn(act, strong, 'bg-[rgb(var(--actbar-ink-strong)/0.1)] hover:bg-[rgb(var(--actbar-ink-strong)/0.18)] disabled:opacity-50 disabled:cursor-not-allowed')}
          >
            {state === 'failed' ? (
              <>
                <RotateCcw size={11} /> {t('Retry', 'Reintentar')}
              </>
            ) : (
              <>
                <Play size={10} /> Start task
              </>
            )}
          </button>
        ) : null}
      </div>
        </>
      )}
    </div>
  );
}

/**
 * The task the board is pointed at, read in full: what it is, who is on it, the
 * whole of what its run has said so far, and the actions a block has no room for.
 */
export function TaskFocus({
  task,
  view,
  now,
  pinned,
  slotsBusy,
  refining,
  refineMode = 'refine',
  refineFeedback,
  repoChoices = [],
  onSetRepo,
  onReworkStart,
  onCancelTask,
  onFollow,
  onInspect,
  onRun,
  onStop,
  onRefineStart,
  onRefineChange,
  onRefineSubmit,
  onRefineCancel,
}: {
  task: ParsedTask;
  view: TaskView | undefined;
  now: number;
  /** the user chose this task, so the panel no longer follows the running one */
  pinned: boolean;
  slotsBusy: boolean;
  refining: boolean;
  /** what the feedback box does: adjust finished work, or rewrite the task itself */
  refineMode?: 'refine' | 'rework';
  refineFeedback: string;
  /** the workspace's repository ids, when it is made of several */
  repoChoices?: string[];
  onSetRepo?: (repoId: string) => void;
  onReworkStart?: () => void;
  /** take the task out of the work — offered while it is neither done nor running */
  onCancelTask?: () => void | Promise<void>;
  onFollow: () => void;
  onInspect: () => void;
  onRun: () => void;
  onStop: () => void;
  onRefineStart: () => void;
  onRefineChange: (v: string) => void;
  onRefineSubmit: () => void;
  onRefineCancel: () => void;
}) {
  const t = useT();
  const state = view?.state ?? 'locked';
  const lines = view?.lines ?? [];
  const agent = view?.agent ?? task.agent ?? null;
  const scroller = useRef<HTMLDivElement>(null);
  // Keep the newest line in view while the run talks.
  useEffect(() => {
    const el = scroller.current;
    if (el && state === 'running') el.scrollTop = el.scrollHeight;
  }, [lines.length, state, task.id]);

  const status = view?.ask
    ? t('Waits for your answer', 'Espera tu respuesta')
    : state === 'running'
      ? view?.startedAt
        ? `${t('Running', 'En curso')} · ${elapsed(now - view.startedAt)}`
        : t('Running', 'En curso')
      : state === 'done'
        ? t('Completed', 'Completada')
        : state === 'failed'
          ? t('Failed', 'Falló')
          : state === 'queued'
            ? t('In line', 'En cola')
            : state === 'ready'
              ? t('Ready to start', 'Lista para empezar')
              : t('Not started', 'Sin empezar');
  const quiet = 'flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[12px] bg-elev text-ink-100 hover:bg-line transition disabled:opacity-50';

  return (
    <aside className="h-full min-h-0 overflow-y-auto flex flex-col gap-3 rounded-xl bg-card ring-1 ring-ink-50/[0.08] p-4">
      <div className="flex items-center gap-2 min-w-0">
        <span aria-hidden className={cn('w-2.5 h-2.5 rounded-[2px] shrink-0', state === 'running' ? 'bg-agent' : state === 'done' ? 'bg-good' : state === 'failed' ? 'bg-bad' : 'bg-ink-600')} />
        <span className="font-mono text-[12.5px] font-semibold text-ink-50">{task.id}</span>
        <span className={cn('text-[12px] truncate tabular-nums', state === 'failed' ? 'text-bad font-semibold' : 'text-faint')}>{status}</span>
        {pinned && (
          <button onClick={onFollow} className="ml-auto shrink-0 text-[11.5px] text-faint hover:text-ink-100 transition">
            {t('Follow the running task', 'Seguir la que corre')}
          </button>
        )}
      </div>

      <p className="m-0 text-[14px] font-semibold leading-snug text-ink-50 break-words">
        {task.description || t('(no description)', '(sin descripción)')}
      </p>

      <div className="space-y-0.5 text-[12px]">
        {agent && <div className="font-mono text-ink-200 truncate">@{agent}</div>}
        {view?.repo && !view.needsRepo && (
          <div className="text-ink-200 truncate">
            {t('Repository', 'Repositorio')} <span className="font-mono">{view.repo}</span>
          </div>
        )}
        <div className="text-faint">
          {task.dependencies.length > 0
            ? `${t('Depends on', 'Depende de')} ${task.dependencies.join(', ')}`
            : `${task.waveLabel} · ${t('depends on no task', 'no depende de ninguna tarea')}`}
        </div>
      </div>

      {view?.ask && (
        <RunQuestionForm
          key={view.ask.request.id}
          requestId={view.ask.requestId}
          ask={view.ask.request}
        />
      )}

      {view?.needsRepo && repoChoices.length > 0 && state !== 'running' && (
        <div className="rounded-lg bg-agent-tint/60 ring-1 ring-agent/25 p-2.5 space-y-2">
          <p className="m-0 text-[12px] leading-snug text-ink-50">
            {view.repo
              ? t(
                  `This workspace has no repository called "${view.repo}". Which one does this task work in?`,
                  `Este workspace no tiene un repositorio llamado "${view.repo}". ¿En cuál trabaja esta tarea?`
                )
              : t(
                  'This task does not say which repository it works in, so it cannot start. Pick one.',
                  'Esta tarea no dice en qué repositorio trabaja, así que no puede empezar. Elegí uno.'
                )}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {repoChoices.map((id) => (
              <button
                key={id}
                onClick={() => onSetRepo?.(id)}
                className="h-7 px-2.5 rounded-md bg-elev font-mono text-[12px] text-ink-50 hover:bg-line transition"
              >
                {id}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {state === 'running' && (
          <button
            onClick={onStop}
            title={t('Stop this task only — the rest of the wave keeps running', 'Detiene solo esta tarea — el resto de la wave sigue corriendo')}
            className={quiet}
          >
            <Square size={11} /> {t('Stop', 'Detener')}
          </button>
        )}
        {(state === 'ready' || state === 'queued' || state === 'failed') && !view?.needsRepo && (
          <button
            onClick={onRun}
            disabled={slotsBusy}
            title={
              slotsBusy
                ? t('Every parallel slot is busy — wait for a task to finish', 'Todos los lugares en paralelo están ocupados — esperá a que termine una tarea')
                : undefined
            }
            className={quiet}
          >
            {state === 'failed' ? <RotateCcw size={11} /> : <Play size={11} />}
            {state === 'failed' ? t('Retry', 'Reintentar') : 'Start task'}
          </button>
        )}
        {state === 'done' && !refining && (
          <button
            onClick={onRefineStart}
            disabled={slotsBusy}
            title={t(
              "The output isn't right? Give Claude targeted feedback to adjust this task's work.",
              '¿El resultado no está bien? Dale a Claude feedback puntual para ajustar el trabajo de esta tarea.'
            )}
            className={quiet}
          >
            <Wand2 size={11} /> {t('Refine', 'Refinar')}
          </button>
        )}
        {state !== 'done' && state !== 'running' && !refining && onReworkStart && (
          <button
            onClick={onReworkStart}
            title={t(
              'This task cannot be done as written, or it is the wrong task? Tell Claude what is off and it rewrites the task — reword, split or replace it — without touching the code.',
              '¿Esta tarea no se puede hacer como está escrita, o es la tarea equivocada? Decile a Claude qué está mal y reescribe la tarea — la reformula, la divide o la reemplaza — sin tocar el código.'
            )}
            className={quiet}
          >
            <Wand2 size={11} /> {t('Change the task', 'Cambiar la tarea')}
          </button>
        )}
        {state !== 'done' && state !== 'running' && !refining && onCancelTask && (
          <ConfirmButton
            onConfirm={onCancelTask}
            stack
            confirmLabel={t('Yes, cancel it', 'Sí, cancelarla')}
            detail={t(
              `Cancel ${task.id}? It leaves the flow and nothing waits for it any more. Its line stays in tasks.md marked [-], and you can restore it from the list under the flow.`,
              `¿Cancelar ${task.id}? Sale del flow y ya nada la espera. Su línea queda en tasks.md marcada [-], y la podés restaurar desde la lista debajo del flow.`
            )}
            className={quiet}
          >
            <Ban size={11} /> {t('Cancel task', 'Cancelar tarea')}
          </ConfirmButton>
        )}
        <button
          onClick={onInspect}
          title={t('Agent, run details and the full transcript', 'Agent, detalles de la corrida y el transcript completo')}
          className={quiet}
        >
          <Maximize2 size={11} /> {t('Open the task', 'Abrir la tarea')}
        </button>
      </div>

      {state === 'failed' && view?.error && (
        <div role="alert" className="rounded-lg bg-bad/10 px-2.5 py-2 text-[12px] text-bad break-words">
          {firstLine(view.error)}
        </div>
      )}

      {refining && (
        <div className="rounded-lg bg-panel ring-1 ring-ink-50/[0.08] p-2 space-y-2">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-50">
            <Wand2 size={11} />{' '}
            {refineMode === 'rework' ? t('Change', 'Cambiar') : t('Refine', 'Refinar')} {task.id}
          </div>
          {refineMode === 'rework' && (
            <p className="m-0 text-[11.5px] leading-snug text-faint">
              {t(
                'Claude rewrites this task in tasks.md and notes why in the plan. No code is touched; you start the task afterwards.',
                'Claude reescribe esta tarea en tasks.md y anota el porqué en el plan. No se toca código; la tarea la arrancás vos después.'
              )}
            </p>
          )}
          <textarea
            autoFocus
            value={refineFeedback}
            onChange={(e) => onRefineChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isMod(e.nativeEvent)) onRefineSubmit();
              if (e.key === 'Escape') onRefineCancel();
            }}
            placeholder={
              refineMode === 'rework'
                ? t(
                    "What is wrong with this task? e.g. 'that endpoint does not exist, use the events API', 'too big — split the migration from the UI'…",
                    "¿Qué está mal en esta tarea? ej. 'ese endpoint no existe, usá la API de eventos', 'es muy grande — separá la migración de la UI'…"
                  )
                : t(
                    "What needs to change? e.g. 'use strict TypeScript types', 'add a test for the empty case'…",
                    "¿Qué tiene que cambiar? ej. 'usá tipos estrictos de TypeScript', 'agregá un test para el caso vacío'…"
                  )
            }
            rows={3}
            className="w-full text-[12px] px-2 py-1.5 rounded-md bg-bg focus:ring-1 focus:ring-accent outline-none resize-y"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button onClick={onRefineCancel} className="text-[11.5px] px-2 py-1 rounded-md text-dim hover:bg-elev">
              <X size={11} className="inline -mt-0.5" /> {t('Cancel', 'Cancelar')}
            </button>
            <button
              onClick={onRefineSubmit}
              disabled={!refineFeedback.trim()}
              className="text-[11.5px] flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent text-accent-fg hover:opacity-90 disabled:opacity-40"
            >
              <Wand2 size={11} /> {t('Apply', 'Aplicar')}
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-[140px] flex flex-col rounded-lg bg-panel ring-1 ring-ink-50/[0.08] overflow-hidden">
        <div className="px-3 pt-2.5 pb-1.5 text-[12px] font-semibold text-ink-50">
          {t('What Claude is doing', 'Lo que va haciendo Claude')}
        </div>
        <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto px-3 pb-3 space-y-1.5">
          {lines.length === 0 ? (
            <p className="m-0 text-[12px] leading-snug text-faint">
              {state === 'running'
                ? t('Working… its tool calls and notes appear here as they happen.', 'Trabajando… sus herramientas y notas aparecen acá a medida que pasan.')
                : state === 'done' || state === 'failed'
                  ? t('This run is not on screen any more. Open the task for its full transcript.', 'Esta corrida ya no está en pantalla. Abrí la tarea para ver su transcript completo.')
                  : t('Nothing yet. What the run does shows up here once the task starts.', 'Todavía nada. Lo que haga la corrida aparece acá cuando la tarea empiece.')}
            </p>
          ) : (
            lines.map((l) => (
              <div
                key={l.n}
                className={cn(
                  'k-flow-line break-words leading-snug',
                  l.kind === 'tool' ? 'font-mono text-[11.5px] text-ink-100' : 'text-[12px] text-ink-200'
                )}
              >
                {l.text}
              </div>
            ))
          )}
          {state === 'running' && !view?.ask && <span aria-hidden className="block w-[7px] h-[13px] rounded-[1px] bg-agent animate-pulse-dot" />}
        </div>
      </div>
    </aside>
  );
}
