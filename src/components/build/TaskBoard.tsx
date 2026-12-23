import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, GanttChart, MessageCircleQuestion, Network, Play, RotateCcw, Square, Workflow } from 'lucide-react';
import type { ParsedTask } from '../../lib/tasks';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { elapsed, firstLine, type TaskState, type TaskView } from './TaskFlow';

/**
 * Build's task board, sorted by what each task is doing: Blocked · Ready ·
 * Running · Done. A task is one element for its whole life, placed by
 * arithmetic over the board's width (the one thing measured), so a change of
 * state is a card travelling
 * from one column to the next — the board answers "where am I needed?" before a
 * card is read. Which task waits for which is the connected flow's question
 * (`TaskFlow`), one click away behind **Dependencies**.
 *
 * Colour comes from the activity bar's tokens (`--actbar*`), like Home's stage.
 */

type ColumnId = 'locked' | 'ready' | 'running' | 'done';

const COLUMNS: { id: ColumnId; card: boolean }[] = [
  { id: 'locked', card: false },
  { id: 'ready', card: true },
  { id: 'running', card: true },
  { id: 'done', card: false },
];

/**
 * Each column's share of the board, in %. The two that hold cards split what
 * the chips leave, and an empty one steps aside for the other — with nothing
 * running, *Ready* is where the reading happens.
 */
function shares(counts: Record<ColumnId, number>): Record<ColumnId, number> {
  const ready = counts.ready > 0;
  const running = counts.running > 0;
  const [r, g] = ready === running ? [29, 31] : ready ? [46, 14] : [14, 46];
  return { locked: 20, ready: r, running: g, done: 20 };
}

/** How many chips fit abreast in `inner` px, and whether each has room for words. */
function chipFit(inner: number, ticked: boolean): { across: number; words: boolean } {
  if (inner >= 300) return { across: Math.min(3, Math.floor(inner / 150)), words: true };
  // One abreast: the words stay while there is room for a few of them beside the id (and the tick).
  if (inner - (ticked ? 76 : 56) >= 40) return { across: 1, words: true };
  return { across: Math.max(1, Math.floor((inner + GAP) / (58 + GAP))), words: false };
}

const HEAD = 30;
const PAD = 8;
const GUTTER = 10;
const CARD_H = 64;
const CHIP_H = 28;
const GAP = 6;
const MIN_BODY = 220;

const ink = 'text-[rgb(var(--actbar-ink))]';
const strong = 'text-[rgb(var(--actbar-ink-strong))]';

function columnOf(state: TaskState): ColumnId {
  if (state === 'running') return 'running';
  if (state === 'done') return 'done';
  if (state === 'locked') return 'locked';
  return 'ready'; // ready, queued, and failed — a failed task waits on you
}

interface Slot {
  card: boolean;
  /** a chip with room for the task's words, not just its id */
  words: boolean;
  left: string;
  top: number;
  width: string;
  height: number;
}

function layout(tasks: ParsedTask[], views: Record<string, TaskView>, boardWidth: number) {
  const slots = new Map<string, Slot>();
  const byColumn = {} as Record<ColumnId, ParsedTask[]>;
  const counts = {} as Record<ColumnId, number>;
  for (const col of COLUMNS) {
    byColumn[col.id] = tasks.filter((task) => columnOf(views[task.id]?.state ?? 'locked') === col.id);
    counts[col.id] = byColumn[col.id].length;
  }
  // What failed is what waits on you: it leads its column.
  byColumn.ready.sort((a, b) => Number(views[b.id]?.state === 'failed') - Number(views[a.id]?.state === 'failed'));
  // So does a run paused on a question.
  byColumn.running.sort((a, b) => Number(!!views[b.id]?.ask) - Number(!!views[a.id]?.ask));
  const share = shares(counts);
  let body = MIN_BODY;
  let x = 0;
  for (const col of COLUMNS) {
    const pct = share[col.id];
    const h = col.card ? CARD_H : CHIP_H;
    const fit = col.card ? { across: 1, words: true } : chipFit((pct / 100) * boardWidth - GUTTER - 2 * PAD, col.id === 'done');
    const k = fit.across;
    // The column is `pct`% minus its gutter and padding, split in `k` with GAP between.
    const cut = (GUTTER + 2 * PAD + GAP * (k - 1)) / k;
    byColumn[col.id].forEach((task, i) => {
      const c = i % k;
      slots.set(task.id, {
        card: col.card,
        words: fit.words,
        left: `calc(${x + (c * pct) / k}% + ${PAD + c * (GAP - cut)}px)`,
        top: HEAD + PAD + Math.floor(i / k) * (h + GAP),
        width: `calc(${pct / k}% - ${cut}px)`,
        height: h,
      });
    });
    body = Math.max(body, Math.ceil(counts[col.id] / k) * (h + GAP) - GAP + 2 * PAD);
    x += pct;
  }
  return { slots, counts, share, body };
}

export function TaskBoard({
  groups,
  views,
  now,
  selectedId,
  slotsBusy,
  waveReady,
  onSelect,
  onInspect,
  onRun,
  onStop,
  onRunWave,
  onOpenGraph,
  onOpenAgents,
  onOpenLanes,
}: {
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
  /** open the connected flow: which task waits for which */
  onOpenGraph: () => void;
  /** back to the agent board: who works on what */
  onOpenAgents: () => void;
  /** the lanes: a lane per agent on a time line */
  onOpenLanes: () => void;
}) {
  const t = useT();
  const tasks = useMemo(() => groups.flatMap(([, ts]) => ts), [groups]);
  const stateKey = tasks.map((task) => `${task.id}:${views[task.id]?.state}:${!!views[task.id]?.ask}`).join('|');
  // The board's own width decides how many chips go abreast; everything else is arithmetic.
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardWidth, setBoardWidth] = useState(900);
  useLayoutEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const read = () => setBoardWidth(Math.round(el.clientWidth / 20) * 20);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { slots, counts, share, body } = useMemo(() => layout(tasks, views, boardWidth), [tasks, stateKey, boardWidth]);
  const openWave = groups.find(([num]) => waveReady(num))?.[0];
  const labels: Record<ColumnId, string> = {
    locked: t('Blocked', 'Bloqueadas'),
    ready: t('Ready', 'Listas'),
    running: t('Running', 'En curso'),
    done: t('Done', 'Completas'),
  };
  const quiet = cn(
    'flex items-center gap-1 rounded-md px-1.5 h-6 text-[11.5px] font-semibold transition',
    ink,
    'hover:text-[rgb(var(--actbar-ink-strong))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]'
  );

  let x = 0;
  return (
    <div className="h-full overflow-auto rounded-xl bg-[rgb(var(--actbar))] p-4">
      <div className="min-w-[540px]">
        <div className="flex items-center h-6 mb-1.5">
          <button
            onClick={onOpenAgents}
            title={t(
              'The agent board: who works on which task and what each run wrote, joined by lines',
              'El tablero de agentes: quién trabaja en qué tarea y qué escribió cada corrida, unidos por líneas'
            )}
            className={cn(quiet, 'ml-auto bg-[rgb(var(--actbar-ink-strong)/0.08)] px-2')}
          >
            <Network size={12} /> {t('Agents', 'Agentes')}
          </button>
          <button
            onClick={onOpenLanes}
            title={t('A lane per agent on a time line: when each task ran, for how long, and what is running now', 'Un carril por agent sobre una línea de tiempo: cuándo corrió cada tarea, cuánto tardó y qué corre ahora')}
            className={cn(quiet, 'ml-1.5 bg-[rgb(var(--actbar-ink-strong)/0.08)] px-2')}
          >
            <GanttChart size={12} /> {t('Lanes', 'Carriles')}
          </button>
          <button
            onClick={onOpenGraph}
            title={t(
              'Open the connected flow: one column per wave and a line from each task to the ones that wait for it',
              'Abre el flow conectado: una columna por wave y una línea desde cada tarea hacia las que la esperan'
            )}
            className={cn(quiet, 'ml-1.5 bg-[rgb(var(--actbar-ink-strong)/0.08)] px-2')}
          >
            <Workflow size={12} /> {t('Dependencies', 'Dependencias')}
          </button>
        </div>

        <div ref={boardRef} className="relative" style={{ height: HEAD + body }}>
          {COLUMNS.map((col) => {
            const left = x;
            const pct = share[col.id];
            x += pct;
            return (
              <div key={col.id}>
                <div
                  aria-hidden
                  className="k-board-item absolute rounded-xl border border-[rgb(var(--actbar-ink)/0.16)] bg-[rgb(var(--actbar-ink-strong)/0.03)]"
                  style={{ left: `${left}%`, width: `calc(${pct}% - ${GUTTER}px)`, top: HEAD, height: body }}
                />
                <div
                  className={cn('k-board-item absolute top-0 flex items-center gap-2 text-[12.5px] whitespace-nowrap overflow-hidden', ink)}
                  style={{ left: `calc(${left}% + 2px)`, width: `calc(${pct}% - ${GUTTER + 4}px)`, height: HEAD - 6 }}
                >
                  <b className={cn('font-semibold truncate', strong)}>{labels[col.id]}</b>
                  <span className="tabular-nums">{counts[col.id]}</span>
                  {col.id === 'ready' && openWave !== undefined && (
                    <button
                      onClick={() => onRunWave(openWave)}
                      title={t(
                        "Runs this wave's ready tasks in parallel, then stops",
                        'Ejecuta en paralelo las tareas listas de esta wave y se detiene'
                      )}
                      className={cn(quiet, 'ml-auto')}
                    >
                      <Play size={10} /> {t('Run wave', 'Ejecutar wave')} {openWave}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {tasks.map((task) => {
            const slot = slots.get(task.id);
            if (!slot) return null;
            return (
              <BoardItem
                key={task.id}
                task={task}
                view={views[task.id]}
                slot={slot}
                now={now}
                selected={selectedId === task.id}
                slotsBusy={slotsBusy}
                onSelect={() => onSelect(task.id)}
                onInspect={() => onInspect(task.id)}
                onRun={() => onRun(task)}
                onStop={() => onStop(task.id)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Tick({ size }: { size: number }) {
  return (
    <span
      aria-hidden
      className="k-board-pop shrink-0 rounded-full bg-good grid place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size - 6} height={size - 6} viewBox="0 0 8 8" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1.5 4.2 3.3 6 6.5 2" />
      </svg>
    </span>
  );
}

function BoardItem({
  task,
  view,
  slot,
  now,
  selected,
  slotsBusy,
  onSelect,
  onInspect,
  onRun,
  onStop,
}: {
  task: ParsedTask;
  view: TaskView | undefined;
  slot: Slot;
  now: number;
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
  const last = view?.lines[view.lines.length - 1];
  const ask = view?.ask?.request ?? null;
  const waits =
    task.dependencies.length > 0
      ? `${t('Waits for', 'Espera a')} ${task.dependencies.join(', ')}`
      : t('Waits for the wave before it', 'Espera a la wave anterior');
  const description = task.description || t('(no description)', '(sin descripción)');
  const note =
    state === 'failed'
      ? view?.error
        ? firstLine(view.error)
        : t('Failed', 'Falló')
      : ask
        ? ask.questions[0].question
        : state === 'running'
        ? (last?.text ?? t('Working…', 'Trabajando…'))
        : // The column already says "ready"; the line says who would take it.
          [state === 'queued' && t('In line', 'En cola'), agent ? `@${agent}` : state !== 'queued' && t('Ready to start', 'Lista para empezar')]
            .filter(Boolean)
            .join(' · ');
  const act = cn(
    'shrink-0 flex items-center gap-1 rounded-md px-1.5 h-[22px] text-[11.5px] font-semibold transition',
    strong,
    'bg-[rgb(var(--actbar-ink-strong)/0.1)] hover:bg-[rgb(var(--actbar-ink-strong)/0.18)] disabled:opacity-50 disabled:cursor-not-allowed'
  );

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
      title={
        slot.card
          ? t(
              'Select to follow this task — double-click for its run details and transcript',
              'Elegila para seguir esta tarea — doble clic para ver los detalles de la corrida y el transcript'
            )
          : `${task.id} · ${task.waveLabel} · ${description}${state === 'locked' ? ` — ${waits}` : ''}`
      }
      className={cn(
        'k-board-item absolute cursor-pointer outline-none border',
        'bg-[rgb(var(--actbar-ink-strong)/0.05)] hover:bg-[rgb(var(--actbar-ink-strong)/0.09)]',
        'focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]',
        ink,
        slot.card ? 'rounded-[9px]' : 'rounded-md',
        state === 'done'
          ? 'border-good/60'
          : state === 'failed'
            ? 'k-board-shake border-bad'
            : ask
              ? 'border-[rgb(var(--actbar-mark))]'
              : 'border-[rgb(var(--actbar-ink)/0.25)]',
        state === 'locked' && 'opacity-60',
        selected && 'ring-1 ring-[rgb(var(--actbar-ink-strong))]'
      )}
      style={{ left: slot.left, top: slot.top, width: slot.width, height: slot.height }}
    >
      {slot.card ? (
        <div className="relative h-full overflow-hidden rounded-[8px] px-3 pt-2 pb-1.5 flex flex-col justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className={cn('font-mono text-[12px] font-semibold', strong)}>{task.id}</span>
            <span className={cn('flex-1 min-w-0 truncate text-[13px] font-semibold', strong)}>{description}</span>
            <span className={cn('shrink-0 flex items-center gap-1 text-[11.5px] tabular-nums', strong)}>
              {state === 'failed' && (
                <>
                  <AlertTriangle size={12} /> {t('Failed', 'Falló')}
                </>
              )}
              {ask
                ? t('Asks you', 'Te pregunta')
                : state === 'running' && view?.startedAt
                  ? elapsed(now - view.startedAt)
                  : null}
            </span>
          </div>
          <div className="flex items-center gap-2 min-w-0 h-[22px]">
            <span
              key={ask ? ask.id : state === 'running' ? last?.n : state}
              className={cn(
                'flex-1 min-w-0 truncate text-[11.5px]',
                state === 'running' && 'k-flow-line',
                state === 'running' && !ask && last?.kind === 'tool' && 'font-mono',
                (state === 'running' || state === 'failed') && strong
              )}
            >
              {note}
            </span>
            {ask ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect();
                }}
                title={ask.questions.map((q) => q.question).join('\n')}
                className={act}
              >
                <MessageCircleQuestion size={11} /> {t('Answer', 'Responder')}
              </button>
            ) : state === 'running' ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onStop();
                }}
                title={t(
                  'Stop this task only — the rest of the wave keeps running',
                  'Detiene solo esta tarea — el resto de la wave sigue corriendo'
                )}
                className={act}
              >
                <Square size={10} /> {t('Stop', 'Detener')}
              </button>
            ) : (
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
                className={act}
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
            )}
          </div>
          {state === 'running' && !ask && (
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden">
              <span className="k-flow-sweep block h-full w-1/3 rounded-full bg-[rgb(var(--actbar-mark))]" />
            </span>
          )}
        </div>
      ) : (
        <div className="h-full flex items-center gap-1.5 min-w-0 px-2">
          <span className={cn('font-mono text-[11.5px] font-semibold', strong)}>{task.id}</span>
          {slot.words && <span className="flex-1 min-w-0 truncate text-[11.5px]">{description}</span>}
          {state === 'done' && (
            <span className="ml-auto shrink-0">
              <Tick size={14} />
            </span>
          )}
        </div>
      )}
      {state === 'running' && (
        <span
          aria-hidden
          className="k-board-pop absolute left-3 -top-1.5 w-2.5 h-2.5 rounded-full bg-[rgb(var(--actbar-mark))] shadow-[0_0_0_5px_rgb(var(--actbar-mark)/0.22)] pointer-events-none"
        />
      )}
    </div>
  );
}
