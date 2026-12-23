import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Columns3,
  Lock,
  MessageCircleQuestion,
  Network,
  Play,
  RotateCcw,
  Square,
  Workflow,
} from 'lucide-react';
import type { RunRow } from '../../../electron/shared/types';
import type { ParsedTask } from '../../lib/tasks';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { Avatar, GENERIC, NEUTRAL, agentIcon, agentTones } from './AgentBoard';
import { elapsed, firstLine, type TaskView } from './TaskFlow';

/**
 * Build's lanes: **when** each agent worked. One lane per agent on a shared
 * time line; every run of a task is a bar as long as it took, the running ones
 * growing into "now". The agent board says who takes what; this says in what
 * order it happened, what ran side by side, and how long each thing took.
 *
 * Nothing here is estimated. A finished bar is a row of the run history
 * (`history:list-runs`: its real start and end), a growing one is the live
 * run's own start. A task that never ran has no bar — it waits in its lane's
 * queue on the right. Idle stretches are folded into a marked break, so
 * yesterday's wave does not squeeze today's into a sliver.
 */

/** One run of one task, as the time line draws it. */
interface Span {
  key: string;
  taskId: string;
  agent: string;
  start: number;
  end: number;
  state: 'running' | 'asking' | 'done' | 'failed' | 'stopped';
  /** a re-run of a finished task, or the rewrite of its line */
  kind: 'task' | 'refine' | 'rework';
}

interface Segment {
  start: number;
  end: number;
  /** left edge on the track, px */
  x: number;
  w: number;
}

const LABEL_W = 184;
const QUEUE_W = 208;
/** One row of bars; a lane is as many rows as its agent ran tasks at once. */
const ROW_H = 34;
const BREAK_W = 52;
/** Runs closer than this are one stretch of work; a longer silence is folded. */
const FOLD_MS = 4 * 60_000;
const MIN_BAR = 10;

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** "12s", "4m", "2h 10m", "3d" — a length of time at the precision it deserves. */
function span(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function TaskLanes({
  specId,
  root,
  groups,
  views,
  agentOf,
  now,
  selectedId,
  slotsBusy,
  onSelect,
  onInspect,
  onRun,
  onStop,
  onOpenGraph,
  onOpenColumns,
  onOpenAgents,
}: {
  specId: string;
  /** the workspace the run history is keyed on */
  root: string | null;
  groups: [number, ParsedTask[]][];
  views: Record<string, TaskView>;
  /** task id → the agent on it, or the one the router will pick */
  agentOf: Record<string, string | null>;
  now: number;
  selectedId: string | null;
  slotsBusy: boolean;
  onSelect: (id: string) => void;
  onInspect: (id: string) => void;
  onRun: (task: ParsedTask) => void;
  onStop: (id: string) => void;
  onOpenGraph: () => void;
  onOpenColumns: () => void;
  onOpenAgents: () => void;
  // accepted so the three Build views take the same props
  waveReady?: (num: number) => boolean;
  onRunWave?: (num: number) => void;
}) {
  const t = useT();
  const tasks = useMemo(() => groups.flatMap(([, ts]) => ts), [groups]);
  const byId = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);

  // The finished runs come from the history; re-read whenever a task changes state.
  const stamp = tasks.map((x) => `${x.id}:${views[x.id]?.state ?? ''}`).join('|');
  const [rows, setRows] = useState<RunRow[]>([]);
  useEffect(() => {
    if (!root) return;
    let live = true;
    // A run's row is closed a moment after its task changes state: read twice.
    const read = () =>
      window.octo.history
        .listRuns({ workspacePath: root, specId, limit: 500 })
        .then((r) => live && setRows(r))
        .catch(() => {});
    read();
    const again = window.setTimeout(read, 1500);
    return () => {
      live = false;
      window.clearTimeout(again);
    };
  }, [root, specId, stamp]);

  const spans = useMemo(() => {
    const out: Span[] = [];
    for (const r of rows) {
      const m = /^(task|refine|rework):(.+)$/.exec(r.source);
      if (!m || !byId.has(m[2])) continue;
      const start = Date.parse(r.started_at);
      if (!Number.isFinite(start)) continue;
      // A row still marked running is the live run (drawn from the view below) or a run the app
      // was closed on: neither has an end to draw.
      if (r.status === 'running' || !r.ended_at) continue;
      const end = Math.max(start + 1000, Date.parse(r.ended_at));
      out.push({
        key: r.id,
        taskId: m[2],
        agent: r.agent ?? agentOf[m[2]] ?? GENERIC,
        start,
        end,
        state: r.status === 'done' ? 'done' : r.status === 'error' ? 'failed' : 'stopped',
        kind: m[1] as Span['kind'],
      });
    }
    for (const x of tasks) {
      const v = views[x.id];
      if (v?.state !== 'running' || !v.startedAt) continue;
      out.push({
        key: `live:${x.id}`,
        taskId: x.id,
        agent: v.agent ?? agentOf[x.id] ?? GENERIC,
        start: v.startedAt,
        end: Math.max(now, v.startedAt + 1000),
        state: v.ask ? 'asking' : 'running',
        kind: 'task',
      });
    }
    return out.sort((a, b) => a.start - b.start);
  }, [rows, tasks, byId, views, agentOf, now]);

  // Lanes: every agent a task is routed to, then any other the history names.
  const lanes = useMemo(() => {
    const names: string[] = [];
    const add = (n: string) => !names.includes(n) && names.push(n);
    for (const x of tasks) add(agentOf[x.id] ?? GENERIC);
    for (const s of spans) add(s.agent);
    return agentTones(names);
  }, [tasks, agentOf, spans]);

  // What has no bar: a task that never ran waits in its agent's queue.
  const ran = useMemo(() => new Set(spans.map((s) => s.taskId)), [spans]);
  const queued = tasks.filter((x) => !ran.has(x.id) && views[x.id]?.state !== 'done');
  const byHand = tasks.filter((x) => !ran.has(x.id) && views[x.id]?.state === 'done').length;

  // The room the track has.
  const roomRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(900);
  useLayoutEffect(() => {
    const el = roomRef.current;
    if (!el) return;
    const read = () => setRoom(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const showQueue = queued.length > 0;
  // With nothing run yet there is no time to draw: the queue sits right beside the names.
  const trackW = spans.length === 0 ? 0 : Math.max(240, room - LABEL_W - (showQueue ? QUEUE_W + 16 : 0));

  // Stretches of work, with the silences between them folded to a fixed break.
  const segments = useMemo(() => {
    const merged: { start: number; end: number }[] = [];
    for (const s of spans) {
      const last = merged[merged.length - 1];
      if (last && s.start - last.end <= FOLD_MS) last.end = Math.max(last.end, s.end);
      else merged.push({ start: s.start, end: s.end });
    }
    const busy = merged.reduce((n, g) => n + (g.end - g.start), 0) || 1;
    const free = Math.max(120, trackW - BREAK_W * Math.max(0, merged.length - 1));
    // No stretch narrower than 56px, whatever its share: a 20-second run next to an hour is still a bar.
    const raw = merged.map((g) => Math.max(56, ((g.end - g.start) / busy) * free));
    const scale = free / (raw.reduce((n, w) => n + w, 0) || 1);
    let x = 0;
    return merged.map((g, i): Segment => {
      const w = raw[i] * scale;
      const seg = { ...g, x, w };
      x += w + BREAK_W;
      return seg;
    });
  }, [spans, trackW]);

  const xOf = (ms: number): number => {
    for (const g of segments) {
      if (ms <= g.end) return g.x + (Math.max(0, ms - g.start) / Math.max(1, g.end - g.start)) * g.w;
    }
    const last = segments[segments.length - 1];
    return last ? last.x + last.w : 0;
  };

  const anyLive = spans.some((s) => s.state === 'running' || s.state === 'asking');
  const busyMs = segments.reduce((n, g) => n + (g.end - g.start), 0);
  const peak = useMemo(() => {
    let best = 0;
    for (const a of spans) best = Math.max(best, spans.filter((b) => b.start <= a.start && b.end > a.start).length);
    return best;
  }, [spans]);

  const ink = 'text-[rgb(var(--actbar-ink))]';
  const strong = 'text-[rgb(var(--actbar-ink-strong))]';
  const quiet = cn(
    'inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11.5px] font-medium shrink-0',
    'bg-[rgb(var(--actbar-ink-strong)/0.08)] hover:bg-[rgb(var(--actbar-ink-strong)/0.16)]',
    strong
  );
  const act = cn(
    'inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11.5px] font-semibold shrink-0',
    'bg-[rgb(var(--actbar-ink-strong))] text-[rgb(var(--actbar))] disabled:opacity-40'
  );

  // What is happening now and what waits on you — the bars say when, this row is where you act.
  const nowRows = tasks.filter((x) => {
    const v = views[x.id];
    return v?.state === 'running' || v?.state === 'failed';
  });
  const next = tasks.find((x) => views[x.id]?.state === 'ready');

  return (
    <div className="h-full overflow-auto rounded-xl bg-[rgb(var(--actbar))] p-4">
      <div className="flex items-center gap-1.5 h-6 mb-3">
        <span className={cn('text-[12px] truncate', ink)}>
          {t('When each agent worked, and for how long', 'Cuándo trabajó cada agent, y cuánto')}
        </span>
        {spans.length > 0 && (
          <span className={cn('text-[11.5px] tabular-nums truncate', ink)}>
            · {spans.length} {t(spans.length === 1 ? 'run' : 'runs', spans.length === 1 ? 'run' : 'runs')} · {span(busyMs)}{' '}
            {t('of work', 'de trabajo')}
            {peak > 1 && ` · ${t('up to', 'hasta')} ${peak} ${t('at once', 'a la vez')}`}
          </span>
        )}
        <button
          onClick={onOpenAgents}
          title={t('The agent board: who takes which task, and what comes out', 'El tablero de agentes: quién toma cada tarea y qué sale')}
          className={cn(quiet, 'ml-auto')}
        >
          <Network size={12} /> {t('Agents', 'Agents')}
        </button>
        <button onClick={onOpenColumns} title={t('The tasks sorted by state', 'Las tareas ordenadas por estado')} className={quiet}>
          <Columns3 size={12} /> {t('By state', 'Por estado')}
        </button>
        <button onClick={onOpenGraph} title={t('Which task waits for which', 'Qué tarea espera a cuál')} className={quiet}>
          <Workflow size={12} /> {t('Dependencies', 'Dependencias')}
        </button>
      </div>

      <div ref={roomRef}>
        {/* the time axis */}
        <div className="relative h-6 overflow-hidden" style={{ marginLeft: LABEL_W, width: trackW }}>
          {segments.map((g, i) => (
            <div key={g.start} className="absolute top-0 h-6" style={{ left: g.x, width: g.w }}>
              <span className={cn('absolute left-0 top-0 text-[10.5px] tabular-nums whitespace-nowrap', ink)}>{clock(g.start)}</span>
              {g.w > 190 && !(anyLive && i === segments.length - 1) && (
                <span className={cn('absolute right-0 top-0 text-[10.5px] tabular-nums whitespace-nowrap', ink)}>{clock(g.end)}</span>
              )}
              <span className="absolute left-0 right-0 bottom-0 h-px bg-[rgb(var(--actbar-ink)/0.25)]" />
            </div>
          ))}
          {segments.slice(1).map((g, i) => (
            <span
              key={`gap${g.start}`}
              title={t('Nothing ran in between', 'No corrió nada en el medio')}
              className={cn('absolute top-0 text-[10px] tabular-nums text-center whitespace-nowrap opacity-80', ink)}
              style={{ left: g.x - BREAK_W, width: BREAK_W }}
            >
              +{span(g.start - segments[i].end)}
            </span>
          ))}
          {anyLive && (
            <span
              className="absolute top-0 -translate-x-full pr-1 text-[10.5px] font-semibold text-good whitespace-nowrap"
              style={{ left: xOf(now) }}
            >
              {t('now', 'ahora')}
            </span>
          )}
        </div>

        {/* the lanes */}
        <ol className="relative mt-1">
          {lanes.map((lane) => {
            const Icon = agentIcon(lane.name);
            const mine = spans.filter((s) => s.agent === lane.name);
            const wait = queued.filter((x) => (agentOf[x.id] ?? GENERIC) === lane.name);
            const running = mine.filter((s) => s.state === 'running' || s.state === 'asking').length;
            const tone = `rgb(var(${lane.tone}))`;
            // Two tasks of one agent at the same time go on two rows of its lane.
            const rowEnd: number[] = [];
            const rowOf = new Map<string, number>();
            for (const s of mine) {
              let r = rowEnd.findIndex((end) => end <= s.start);
              if (r < 0) r = rowEnd.length;
              rowEnd[r] = s.end;
              rowOf.set(s.key, r);
            }
            const laneH = Math.max(1, rowEnd.length) * ROW_H + 12;
            return (
              <li key={lane.name} className="flex items-center border-t border-[rgb(var(--actbar-ink)/0.12)]" style={{ height: laneH }}>
                <div className="flex items-center gap-2 shrink-0 pr-3" style={{ width: LABEL_W }}>
                  <Avatar tone={lane.tone} size={26}>
                    <Icon size={13} />
                  </Avatar>
                  <span className="min-w-0">
                    <span className={cn('block text-[12px] font-semibold truncate', strong)}>{lane.name}</span>
                    <span className={cn('block text-[10.5px] truncate', ink)}>
                      {running > 0
                        ? `${running} ${t('running', 'corriendo')}`
                        : mine.length > 0
                          ? `${mine.length} ${t(mine.length === 1 ? 'run' : 'runs', mine.length === 1 ? 'run' : 'runs')}`
                          : t('not started', 'sin empezar')}
                    </span>
                  </span>
                </div>

                <div className="relative shrink-0 h-full" style={{ width: trackW }}>
                  {/* the folded silences, as a hatched strip down every lane */}
                  {segments.slice(1).map((g) => (
                    <span
                      key={g.start}
                      aria-hidden
                      className="absolute top-0 bottom-0 opacity-50"
                      style={{
                        left: g.x - BREAK_W + 8,
                        width: BREAK_W - 16,
                        background:
                          'repeating-linear-gradient(135deg, rgb(var(--actbar-ink) / 0.3) 0 1px, transparent 1px 5px)',
                      }}
                    />
                  ))}
                  {mine.map((s) => {
                    const x = xOf(s.start);
                    const w = Math.max(MIN_BAR, xOf(s.end) - x);
                    const task = byId.get(s.taskId)!;
                    const live = s.state === 'running';
                    const warn = s.state === 'asking';
                    const bad = s.state === 'failed';
                    const hue = bad ? 'rgb(var(--danger))' : warn ? 'rgb(var(--actbar-mark))' : lane.tone === NEUTRAL ? 'rgb(var(--actbar-ink-strong))' : tone;
                    const label =
                      s.state === 'done'
                        ? t('done', 'terminada')
                        : bad
                          ? t('failed', 'falló')
                          : warn
                            ? t('waits for your answer', 'espera tu respuesta')
                            : live
                              ? t('running', 'corriendo')
                              : t('stopped', 'detenida');
                    return (
                      <button
                        key={s.key}
                        onClick={() => onSelect(s.taskId)}
                        onDoubleClick={() => onInspect(s.taskId)}
                        title={`${s.taskId} ${task.description}\n${clock(s.start)} → ${live || warn ? t('now', 'ahora') : clock(s.end)} · ${span(s.end - s.start)} · ${label}${s.kind !== 'task' ? ` · ${s.kind === 'refine' ? t('refine', 'refinado') : t('task changed', 'cambio de tarea')}` : ''}`}
                        className={cn(
                          'absolute h-[28px] rounded-[6px] px-1.5 flex items-center gap-1 overflow-hidden text-left',
                          'text-[11px] font-semibold border',
                          s.state === 'stopped' && 'border-dashed',
                          selectedId === s.taskId && 'outline outline-2 outline-offset-1 outline-[rgb(var(--actbar-ink-strong))]'
                        )}
                        style={{
                          left: x,
                          top: 9 + (rowOf.get(s.key) ?? 0) * ROW_H,
                          width: w,
                          color: hue,
                          borderColor: hue,
                          background: `color-mix(in srgb, ${hue} ${live || warn ? 30 : s.state === 'stopped' ? 6 : 16}%, rgb(var(--actbar)))`,
                        }}
                      >
                        {w > 34 && (
                          <span className="shrink-0">
                            {s.state === 'done' ? (
                              <Check size={11} />
                            ) : bad ? (
                              <AlertTriangle size={11} />
                            ) : warn ? (
                              <MessageCircleQuestion size={11} />
                            ) : live ? (
                              <span className="k-ab-live block size-1.5 rounded-full bg-good" />
                            ) : (
                              <Square size={9} />
                            )}
                          </span>
                        )}
                        {w > 22 && <span className="shrink-0">{s.taskId}</span>}
                        {w > 96 && (
                          <span className="ml-auto shrink-0 font-normal tabular-nums opacity-80">
                            {live || warn ? elapsed(s.end - s.start) : span(s.end - s.start)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {anyLive && (
                    <span aria-hidden className="absolute top-0 bottom-0 w-px bg-good opacity-70" style={{ left: xOf(now) }} />
                  )}
                </div>

                {showQueue && (
                  <div className="flex items-center gap-1.5 pl-4 py-1 min-w-0 overflow-hidden" style={{ width: QUEUE_W + 16 }}>
                    {wait.slice(0, 5).map((x) => {
                      const locked = views[x.id]?.state === 'locked';
                      return (
                        <button
                          key={x.id}
                          onClick={() => onSelect(x.id)}
                          title={`${x.id} ${x.description}${locked && x.dependencies.length ? `\n${t('Waits for', 'Espera a')} ${x.dependencies.join(', ')}` : ''}`}
                          className={cn(
                            'inline-flex items-center gap-1 h-[22px] px-1.5 rounded-[5px] text-[11px] font-medium shrink-0 border',
                            locked ? 'border-dashed border-[rgb(var(--actbar-ink)/0.4)]' : 'border-[rgb(var(--actbar-ink)/0.5)]',
                            locked ? ink : strong,
                            selectedId === x.id && 'outline outline-2 outline-offset-1 outline-[rgb(var(--actbar-ink-strong))]'
                          )}
                        >
                          {locked && <Lock size={9} />}
                          {x.id}
                        </button>
                      );
                    })}
                    {wait.length > 5 && <span className={cn('text-[11px]', ink)}>+{wait.length - 5}</span>}
                  </div>
                )}
              </li>
            );
          })}
          {showQueue && (
            <span
              className={cn('absolute -top-[26px] text-[10.5px] uppercase tracking-[0.08em] whitespace-nowrap', ink)}
              style={{ left: LABEL_W + trackW + 16 }}
            >
              {t('Not run yet', 'Todavía sin correr')}
            </span>
          )}
        </ol>

        {spans.length === 0 && (
          <p className={cn('mt-4 text-[12px]', ink)} style={{ marginLeft: LABEL_W }}>
            {t(
              'No task of this spec has run yet. A bar appears here when one starts, and grows while it runs.',
              'Todavía no corrió ninguna tarea de esta spec. Acá aparece una barra cuando arranca una, y crece mientras corre.'
            )}
          </p>
        )}

        {/* where you act: what runs now, what waits on you, what is next */}
        {(nowRows.length > 0 || next) && (
          <ul className="mt-5 grid gap-1.5">
            {nowRows.map((x) => {
              const v = views[x.id];
              const failed = v.state === 'failed';
              const ask = !!v.ask;
              const last = v.lines[v.lines.length - 1]?.text;
              const note = failed
                ? firstLine(v.error ?? '')
                : ask
                  ? (v.ask?.request.questions[0]?.question ?? '')
                  : (last ?? t('Starting…', 'Arrancando…'));
              return (
                <li
                  key={x.id}
                  className={cn(
                    'k-ab-card flex items-center gap-2.5 h-10 px-3 rounded-[10px] border',
                    failed
                      ? 'border-bad'
                      : ask
                        ? 'border-[rgb(var(--actbar-mark))]'
                        : 'border-[rgb(var(--actbar-ink)/0.2)]'
                  )}
                >
                  <span className={cn('size-1.5 rounded-full shrink-0', failed ? 'bg-bad' : ask ? 'bg-[rgb(var(--actbar-mark))]' : 'k-ab-live bg-good')} />
                  <button onClick={() => onSelect(x.id)} className={cn('text-[12px] font-semibold shrink-0', strong)}>
                    {x.id}
                  </button>
                  <span className={cn('text-[12px] truncate min-w-0 flex-1', failed || ask ? strong : ink)}>{note}</span>
                  {!failed && v.startedAt && <span className={cn('text-[11px] tabular-nums shrink-0', ink)}>{elapsed(now - v.startedAt)}</span>}
                  {failed ? (
                    <button onClick={() => onRun(x)} disabled={slotsBusy} className={act}>
                      <RotateCcw size={11} /> {t('Retry', 'Reintentar')}
                    </button>
                  ) : ask ? (
                    <button onClick={() => onSelect(x.id)} className={act}>
                      <MessageCircleQuestion size={11} /> {t('Answer', 'Responder')}
                    </button>
                  ) : (
                    <button onClick={() => onStop(x.id)} className={quiet}>
                      <Square size={10} /> {t('Stop', 'Detener')}
                    </button>
                  )}
                </li>
              );
            })}
            {next && nowRows.length === 0 && (
              <li className="k-ab-card flex items-center gap-2.5 h-10 px-3 rounded-[10px] border border-[rgb(var(--actbar-ink)/0.2)]">
                <span className={cn('text-[11px] uppercase tracking-[0.08em] shrink-0', ink)}>{t('Next', 'Sigue')}</span>
                <button onClick={() => onSelect(next.id)} className={cn('text-[12px] font-semibold shrink-0', strong)}>
                  {next.id}
                </button>
                <span className={cn('text-[12px] truncate min-w-0 flex-1', ink)}>{next.description}</span>
                <button onClick={() => onRun(next)} disabled={slotsBusy} className={quiet}>
                  <Play size={10} /> {t('Start task', 'Empezar tarea')}
                </button>
              </li>
            )}
          </ul>
        )}

        {byHand > 0 && (
          <p className={cn('mt-3 text-[11px]', ink)}>
            {byHand === 1
              ? t('1 finished task has no run on record (ticked by hand).', '1 tarea terminada no tiene run registrado (marcada a mano).')
              : t(`${byHand} finished tasks have no run on record (ticked by hand).`, `${byHand} tareas terminadas no tienen run registrado (marcadas a mano).`)}
          </p>
        )}
      </div>
    </div>
  );
}
