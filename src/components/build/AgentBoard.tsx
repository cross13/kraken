import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CircleDashed,
  Columns3,
  Database,
  FileText,
  FlaskConical,
  Folder,
  GanttChart,
  Hourglass,
  Loader2,
  Lock,
  MessageCircleQuestion,
  PanelsTopLeft,
  Play,
  RotateCcw,
  SearchCheck,
  Server,
  ShieldCheck,
  Square,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { ParsedTask } from '../../lib/tasks';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { useGit } from '../../stores/git';
import { elapsed, firstLine, type TaskView } from './TaskFlow';

/**
 * Build's agent board: who works (agents), on what (the tasks, one row per
 * wave) and what comes out (the folders their runs wrote), joined by lines.
 * A solid line in the agent's hue = "this agent takes this task"; a dashed one
 * = "this task waits for that one"; a spark travels a line only while its run
 * is live. Hovering or focusing a card keeps what it is joined to and fades
 * the rest. What waits on you (a question, a failure) is the one framed card
 * with a button.
 *
 * Every card is placed by the browser's grid; the lines are drawn from the
 * measured boxes, behind the cards. Colour comes from the theme: the ground is
 * `--actbar*`, the agents' hues are the `--ctx-*` tokens.
 */

export const GENERIC = 'spec-task-executor';
const HUES = ['--ctx-agent', '--ctx-memory', '--ctx-steering', '--ctx-skills'];
export const NEUTRAL = '--actbar-ink-strong';
const BAR = 16;
const MAX_OUTPUTS = 6;
/** A card is never narrower than this, nor wider than `CARD_MAX`. */
const CARD_MIN = 212;
const CARD_MAX = 340;

const ink = 'text-[rgb(var(--actbar-ink))]';
const strong = 'text-[rgb(var(--actbar-ink-strong))]';

/** Each agent's hue, in the order given: the `--ctx-*` tokens in turn, the generic executor in neutral ink. */
export function agentTones(names: string[]): { name: string; tone: string }[] {
  let hue = 0;
  return names.map((name) => ({ name, tone: name === GENERIC ? NEUTRAL : HUES[hue++ % HUES.length] }));
}

export function agentIcon(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (/front|ui|react|web|css|design/.test(n)) return PanelsTopLeft;
  if (/data|sql|db|migrat/.test(n)) return Database;
  if (/back|api|server|service/.test(n)) return Server;
  if (/doc|writer|changelog/.test(n)) return FileText;
  if (/test|qa/.test(n)) return FlaskConical;
  if (/secur/.test(n)) return ShieldCheck;
  if (/review|doctor|audit/.test(n)) return SearchCheck;
  return Bot;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Edge {
  key: string;
  from: string;
  to: string;
  /** a CSS variable holding an `r g b` triple */
  tone: string;
  kind: 'agent' | 'dep' | 'out';
  /** its run is going right now */
  live: boolean;
  /** nothing more will travel it: the task is done */
  settled: boolean;
  /** drawn at rest; the others appear only while a card they touch is pointed at */
  rest: boolean;
  lane: number;
}

/** A path through `pts` (axis-aligned turns only) with the corners rounded. */
function roundPath(pts: [number, number][]): string {
  // Drop zero-length legs first, so a straight drop stays one line.
  const p = pts.filter((q, i) => i === 0 || Math.abs(q[0] - pts[i - 1][0]) > 0.5 || Math.abs(q[1] - pts[i - 1][1]) > 0.5);
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [px, py] = p[i - 1];
    const [x, y] = p[i];
    const [nx, ny] = p[i + 1];
    const r = Math.min(6, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const ax = x - Math.sign(x - px) * r;
    const ay = y - Math.sign(y - py) * r;
    const bx = x + Math.sign(nx - x) * r;
    const by = y + Math.sign(ny - y) * r;
    d += `L${ax} ${ay}Q${x} ${y} ${bx} ${by}`;
  }
  const end = p[p.length - 1];
  return `${d}L${end[0]} ${end[1]}`;
}

/** Rows further apart than this have a row of cards between them. */
const ADJACENT = 110;
const GAP = 20;

/** Room kept free on each side of the block for the lines that go round the rows. */
const MARGIN = 34;

/**
 * From a card's foot to another's head. Between neighbouring rows: down, across
 * in the gap, down. Past a row of cards the line goes **round the block**, down
 * the free margin on the side its target is nearer to — a line that came out
 * from under a card would read as that card's, and rows are centred, so no
 * column gutter lines up from one row to the next.
 */
function route(kind: Edge['kind'], lane: number, x1: number, y1: number, x2: number, y2: number, blockW: number): string {
  if (y2 - y1 <= ADJACENT) {
    const ym = kind === 'agent' ? y1 + 14 + (lane % 5) * 6 : kind === 'dep' ? y2 - 28 - (lane % 3) * 5 : y2 - 10 - (lane % 3) * 5;
    return roundPath([[x1, y1], [x1, ym], [x2, ym], [x2, y2]]);
  }
  const out = y1 + 10 + (lane % 5) * 5;
  const into = y2 - 8 - (lane % 5) * 4;
  const gx = x2 < blockW / 2 ? -10 - (lane % 5) * 5 : blockW + 10 + (lane % 5) * 5;
  return roundPath([[x1, y1], [x1, out], [gx, out], [gx, into], [x2, into], [x2, y2]]);
}

interface Output {
  id: string;
  dir: string;
  files: number;
  tasks: string[];
}

export function AgentBoard({
  specId,
  groups,
  views,
  agentOf,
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
  onOpenColumns,
  onOpenLanes,
}: {
  specId: string;
  groups: [number, ParsedTask[]][];
  views: Record<string, TaskView>;
  /** task id → the agent on it, or the one the router will pick */
  agentOf: Record<string, string | null>;
  now: number;
  selectedId: string | null;
  slotsBusy: boolean;
  waveReady: (num: number) => boolean;
  onSelect: (id: string) => void;
  onInspect: (id: string) => void;
  onRun: (task: ParsedTask) => void;
  onStop: (id: string) => void;
  onRunWave: (num: number) => void;
  onOpenGraph: () => void;
  onOpenColumns: () => void;
  onOpenLanes: () => void;
}) {
  const t = useT();
  const tasks = useMemo(() => groups.flatMap(([, ts]) => ts), [groups]);
  const taskIds = useMemo(() => new Set(tasks.map((x) => x.id)), [tasks]);
  const repos = useGit((s) => s.repos);

  // Who is on the board, in the order their first task appears.
  const agents = useMemo(() => {
    const names: string[] = [];
    for (const task of tasks) {
      const name = agentOf[task.id] ?? GENERIC;
      if (!names.includes(name)) names.push(name);
    }
    return agentTones(names);
  }, [tasks, agentOf]);
  const toneOf = (taskId: string) => agents.find((a) => a.name === (agentOf[taskId] ?? GENERIC))?.tone ?? NEUTRAL;

  // What came out: the folders this spec's task runs wrote, among what differs from HEAD.
  const outputs = useMemo(() => {
    const many = Object.keys(repos).length > 1;
    const byDir = new Map<string, Output>();
    for (const [repoId, repo] of Object.entries(repos)) {
      for (const [path, author] of Object.entries(repo.authors)) {
        if (author.spec_id !== specId || !author.task_id || !taskIds.has(author.task_id)) continue;
        const parts = path.split('/');
        const local = parts.length > 2 ? parts.slice(0, 2).join('/') : parts.length === 2 ? parts[0] : '.';
        const dir = many ? `${repoId}: ${local}` : local;
        const out = byDir.get(dir) ?? { id: `o:${dir}`, dir, files: 0, tasks: [] };
        out.files += 1;
        if (!out.tasks.includes(author.task_id)) out.tasks.push(author.task_id);
        byDir.set(dir, out);
      }
    }
    return [...byDir.values()].sort((a, b) => b.files - a.files).slice(0, MAX_OUTPUTS);
  }, [repos, specId, taskIds]);

  const edges = useMemo(() => {
    const list: Edge[] = [];
    let depLane = 0;
    // An agent's line is drawn at rest only where work is: the wave in turn, and
    // any task that runs, asks or failed. The rest would be a web over the board.
    const turn = groups.find(([, wave]) => wave.some((x) => views[x.id]?.state !== 'done'))?.[0];
    tasks.forEach((task) => {
      const view = views[task.id];
      const name = agentOf[task.id] ?? GENERIC;
      const idx = agents.findIndex((a) => a.name === name);
      const live = view?.state === 'running' && !view.ask;
      list.push({
        key: `a:${name}>${task.id}`,
        from: `a:${name}`,
        to: `t:${task.id}`,
        tone: agents[idx]?.tone ?? NEUTRAL,
        kind: 'agent',
        live,
        settled: view?.state === 'done',
        rest: task.waveNum === turn || view?.state === 'running' || view?.state === 'failed',
        lane: idx,
      });
      task.dependencies.forEach((dep) => {
        if (!taskIds.has(dep)) return;
        list.push({
          key: `d:${dep}>${task.id}`,
          from: `t:${dep}`,
          to: `t:${task.id}`,
          tone: '--actbar-ink',
          kind: 'dep',
          live: false,
          settled: views[dep]?.state === 'done',
          rest: true,
          lane: depLane++,
        });
      });
    });
    outputs.forEach((out, i) => {
      for (const id of out.tasks) {
        list.push({
          key: `o:${id}>${out.dir}`,
          from: `t:${id}`,
          to: out.id,
          tone: agents.find((a) => a.name === (agentOf[id] ?? GENERIC))?.tone ?? NEUTRAL,
          kind: 'out',
          live: views[id]?.state === 'running' && !views[id]?.ask,
          settled: views[id]?.state === 'done',
          rest: true,
          lane: i,
        });
      }
    });
    return list;
  }, [tasks, groups, views, agentOf, agents, outputs, taskIds]);

  // Hovering or focusing a card traces its work.
  const [hl, setHl] = useState<string | null>(null);
  const related = useMemo(() => {
    if (!hl) return null;
    const set = new Set<string>([hl]);
    for (const e of edges) {
      if (e.from === hl || e.to === hl) {
        set.add(e.from);
        set.add(e.to);
      }
    }
    return set;
  }, [hl, edges]);
  const trace = (id: string) => ({
    onMouseEnter: () => setHl(id),
    onMouseLeave: () => setHl((cur) => (cur === id ? null : cur)),
    onFocus: () => setHl(id),
    onBlur: () => setHl((cur) => (cur === id ? null : cur)),
  });
  const faded = (id: string) => !!related && !related.has(id);

  // The board is as many columns as its widest row needs (or as fit), every card
  // the same measured width, and the whole block centred in the room it has — so
  // three agents over five tasks sit over the middle of them, not against the left edge.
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
  const widest = Math.max(1, agents.length, outputs.length, ...groups.map(([, wave]) => wave.length));
  const free = room - 2 * MARGIN;
  const cols = Math.max(1, Math.min(widest, Math.floor((free + GAP) / (CARD_MIN + GAP))));
  const cardW = Math.max(160, Math.min(CARD_MAX, Math.floor((free - GAP * (cols - 1)) / cols)));
  const blockW = cols * cardW + GAP * (cols - 1);
  const cell = { width: cardW };

  // The lines are drawn from the boxes the cards actually got.
  const rootRef = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<Record<string, Rect>>({});
  const shape = `${agents.map((a) => a.name).join(',')}|${tasks.map((x) => x.id).join(',')}|${outputs.map((o) => o.id).join(',')}`;
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const read = () => {
      const base = el.getBoundingClientRect();
      const next: Record<string, Rect> = {};
      el.querySelectorAll<HTMLElement>('[data-ab]').forEach((node) => {
        const r = node.getBoundingClientRect();
        next[node.dataset.ab!] = {
          x: Math.round(r.left - base.left),
          y: Math.round(r.top - base.top),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      });
      setRects((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shape, cardW, cols]);

  const drawn = edges.flatMap((e) => {
    const a = rects[e.from];
    const b = rects[e.to];
    if (!a || !b || b.y <= a.y + a.h) return [];
    if (!e.rest && !(hl && (e.from === hl || e.to === hl))) return [];
    const y1 = a.y + a.h;
    const y2 = b.y;
    // Agents arrive on a task's left shoulder and dependencies on its right, so the two never share a port.
    const x1 = e.kind === 'agent' ? a.x + a.w / 2 : a.x + a.w * (e.kind === 'dep' ? 0.72 : 0.28);
    const x2 = e.kind === 'out' ? b.x + b.w / 2 : b.x + b.w * (e.kind === 'dep' ? 0.72 : 0.28);
    return [{ ...e, x1, y1, x2, y2, d: route(e.kind, e.lane, x1, y1, x2, y2, blockW) }];
  });

  const openWave = groups.find(([num]) => waveReady(num))?.[0];
  const quiet = cn(
    'flex items-center gap-1 rounded-md px-2 h-6 text-[11.5px] font-semibold transition',
    ink,
    'bg-[rgb(var(--actbar-ink-strong)/0.08)] hover:text-[rgb(var(--actbar-ink-strong))]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]'
  );
  const grid = 'flex flex-wrap justify-center gap-x-5 gap-y-10';
  const caption = cn('mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider', ink);

  return (
    <div className="h-full overflow-auto rounded-xl bg-[rgb(var(--actbar))] p-4">
      <div className="flex items-center gap-1.5 h-6 mb-3">
        <span className={cn('text-[12px] truncate', ink)}>
          {t('Who works on what, and what comes out', 'Quién trabaja en qué, y qué sale')}
        </span>
        {openWave != null && (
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
        <button
          onClick={onOpenLanes}
          title={t('A lane per agent on a time line: when each task ran, for how long, and what is running now', 'Un carril por agent sobre una línea de tiempo: cuándo corrió cada tarea, cuánto tardó y qué corre ahora')}
          className={cn(quiet, openWave == null && 'ml-auto')}
        >
          <GanttChart size={12} /> {t('Lanes', 'Carriles')}
        </button>
        <button
          onClick={onOpenColumns}
          title={t('The same tasks sorted by state: Blocked · Ready · Running · Done', 'Las mismas tareas ordenadas por estado: Bloqueadas · Listas · En curso · Completas')}
          className={quiet}
        >
          <Columns3 size={12} /> {t('By state', 'Por estado')}
        </button>
        <button
          onClick={onOpenGraph}
          title={t(
            'Open the connected flow: one column per wave and a line from each task to the ones that wait for it',
            'Abre el flow conectado: una columna por wave y una línea desde cada tarea hacia las que la esperan'
          )}
          className={quiet}
        >
          <Workflow size={12} /> {t('Dependencies', 'Dependencias')}
        </button>
      </div>

      <div ref={roomRef}>
      <div ref={rootRef} className="relative mx-auto" style={{ width: blockW }}>
        <svg aria-hidden className="absolute inset-0 w-full h-full overflow-visible pointer-events-none">
          {drawn.map((e) => {
            const on = !hl || e.from === hl || e.to === hl;
            const stroke = `rgb(var(${e.tone}))`;
            return (
              <g key={e.key} opacity={on ? 1 : 0.12} style={{ transition: 'opacity 0.2s' }}>
                <path
                  d={e.d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={1.5}
                  strokeOpacity={e.live || (hl && on) ? 0.95 : e.settled ? 0.3 : 0.55}
                  strokeDasharray={e.kind === 'dep' && !e.settled ? '3 4' : undefined}
                />
                {e.live && (
                  <path
                    className="k-ab-spark"
                    d={e.d}
                    pathLength={100}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeDasharray="9 91"
                  />
                )}
                <circle cx={e.x1} cy={e.y1} r={3.5} fill="rgb(var(--actbar))" stroke={stroke} strokeWidth={1.5} />
                <circle cx={e.x2} cy={e.y2} r={3.5} fill="rgb(var(--actbar))" stroke={stroke} strokeWidth={1.5} />
              </g>
            );
          })}
        </svg>

        <ul aria-label={t('Agents', 'Agentes')} className={cn(grid, 'relative')}>
          {agents.map((agent) => {
            const mine = tasks.filter((x) => (agentOf[x.id] ?? GENERIC) === agent.name);
            const running = mine.filter((x) => views[x.id]?.state === 'running').length;
            const done = mine.filter((x) => views[x.id]?.state === 'done').length;
            const Icon = agentIcon(agent.name);
            const id = `a:${agent.name}`;
            return (
              <li
                key={agent.name}
                data-ab={id}
                style={cell}
                tabIndex={0}
                {...trace(id)}
                aria-label={`${agent.name}: ${running ? t('working', 'trabajando') : t('idle', 'en espera')}, ${mine.length} ${t('tasks', 'tareas')}`}
                className={cn(
                  'k-ab-card shrink-0 flex items-center gap-2.5 h-[52px] px-3 rounded-[10px] border border-[rgb(var(--actbar-ink)/0.2)] outline-none transition-opacity',
                  'focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]',
                  faded(id) && 'opacity-30'
                )}
              >
                <Avatar tone={agent.tone} size={28}>
                  <Icon size={15} />
                </Avatar>
                <span className="flex-1 min-w-0">
                  <span className={cn('block truncate text-[13px] font-semibold', strong)} title={agent.name}>
                    {agent.name}
                  </span>
                  <span className={cn('block truncate text-[11.5px] tabular-nums', ink)}>
                    {done}/{mine.length} {t('tasks', 'tareas')}
                    {running > 0 && ` · ${running} ${t('running', 'en curso')}`}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'shrink-0 w-2 h-2 rounded-full',
                    running ? 'k-ab-live bg-good shadow-[0_0_0_4px_rgb(var(--good)/0.25)]' : 'bg-[rgb(var(--actbar-ink)/0.4)]'
                  )}
                />
              </li>
            );
          })}
        </ul>

        {groups.map(([num, wave]) => (
          <section key={num} className="relative mt-12">
            <h4 className={caption}>
              <span className="relative bg-[rgb(var(--actbar))] pr-2">{wave[0]?.waveLabel || `Wave ${num}`}</span>
            </h4>
            <ul aria-label={wave[0]?.waveLabel || `Wave ${num}`} className={grid}>
              {wave.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  view={views[task.id]}
                  agent={agentOf[task.id] ?? GENERIC}
                  tone={toneOf(task.id)}
                  now={now}
                  selected={selectedId === task.id}
                  faded={faded(`t:${task.id}`)}
                  width={cardW}
                  slotsBusy={slotsBusy}
                  trace={trace(`t:${task.id}`)}
                  onSelect={() => onSelect(task.id)}
                  onInspect={() => onInspect(task.id)}
                  onRun={() => onRun(task)}
                  onStop={() => onStop(task.id)}
                />
              ))}
            </ul>
          </section>
        ))}

        {outputs.length > 0 && (
          <section className="relative mt-12">
            <h4 className={caption}>
              <span className="relative bg-[rgb(var(--actbar))] pr-2">
                {t('Written, not committed yet', 'Escrito, todavía sin commit')}
              </span>
            </h4>
            <ul aria-label={t('Files written', 'Archivos escritos')} className={grid}>
              {outputs.map((out) => (
                <li
                  key={out.id}
                  data-ab={out.id}
                  style={cell}
                  tabIndex={0}
                  {...trace(out.id)}
                  className={cn(
                    'k-ab-card shrink-0 flex items-center gap-2.5 h-[52px] px-3 rounded-[10px] border border-[rgb(var(--actbar-ink)/0.2)] outline-none transition-opacity',
                    'focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]',
                    faded(out.id) && 'opacity-30'
                  )}
                >
                  <Folder size={22} className="shrink-0 text-[rgb(var(--ctx-memory))]" fill="currentColor" fillOpacity={0.35} />
                  <span className="flex-1 min-w-0">
                    <span className={cn('block truncate text-[13px] font-semibold font-mono', strong)} title={out.dir}>
                      {out.dir}
                    </span>
                    <span className={cn('block truncate text-[11.5px] tabular-nums', ink)}>
                      {out.files} {out.files === 1 ? t('file', 'archivo') : t('files', 'archivos')} · {out.tasks.join(', ')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      </div>
    </div>
  );
}

export function Avatar({ tone, size, children }: { tone: string; size: number; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="shrink-0 grid place-items-center rounded-full"
      style={{ width: size, height: size, color: `rgb(var(${tone}))`, background: `rgb(var(${tone}) / 0.16)` }}
    >
      {children}
    </span>
  );
}

function TaskCard({
  task,
  view,
  agent,
  tone,
  now,
  selected,
  faded,
  width,
  slotsBusy,
  trace,
  onSelect,
  onInspect,
  onRun,
  onStop,
}: {
  task: ParsedTask;
  view: TaskView | undefined;
  agent: string;
  tone: string;
  now: number;
  selected: boolean;
  faded: boolean;
  width: number;
  slotsBusy: boolean;
  trace: Record<string, () => void>;
  onSelect: () => void;
  onInspect: () => void;
  onRun: () => void;
  onStop: () => void;
}) {
  const t = useT();
  const state = view?.state ?? 'locked';
  const ask = view?.ask?.request ?? null;
  const failed = state === 'failed';
  const needsYou = failed || !!ask;
  const lines = view?.lines ?? [];
  const last = lines[lines.length - 1];
  const description = task.description || t('(no description)', '(sin descripción)');
  const waits =
    task.dependencies.length > 0
      ? `${t('Waits for', 'Espera a')} ${task.dependencies.join(', ')}`
      : t('Waits for the wave before it', 'Espera a la wave anterior');
  const note = failed
    ? view?.error
      ? firstLine(view.error)
      : t('Failed', 'Falló')
    : ask
      ? ask.questions[0].question
      : state === 'running'
        ? (last?.text ?? t('Working…', 'Trabajando…'))
        : state === 'done'
          ? t('Done', 'Completa')
          : state === 'locked'
            ? waits
            : state === 'queued'
              ? t('In line — every slot is busy', 'En cola — todos los lugares ocupados')
              : t('Ready to start', 'Lista para empezar');
  const StateIcon = ask
    ? MessageCircleQuestion
    : { done: CheckCircle2, running: Loader2, failed: AlertTriangle, ready: CircleDashed, queued: Hourglass, locked: Lock }[state];
  const AgentIcon = agentIcon(agent);
  // The bar is the run itself: its last lines, a tool call brighter than a line of text.
  const recent = lines.slice(-BAR);
  const act = cn(
    'shrink-0 flex items-center gap-1 rounded-md px-2 h-[24px] text-[11.5px] font-semibold transition',
    needsYou
      ? 'bg-[rgb(var(--actbar-ink-strong))] text-[rgb(var(--actbar))] hover:opacity-90'
      : cn(strong, 'bg-[rgb(var(--actbar-ink-strong)/0.1)] hover:bg-[rgb(var(--actbar-ink-strong)/0.18)]'),
    'disabled:opacity-50 disabled:cursor-not-allowed'
  );
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <li
      data-ab={`t:${task.id}`}
      data-node={task.id}
      style={{ width }}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${task.id}: ${description} — ${note}`}
      {...trace}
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
        'k-ab-card shrink-0 relative flex flex-col gap-2 h-[176px] p-2.5 rounded-[12px] border cursor-pointer outline-none transition-opacity',
        'focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))]',
        ink,
        failed
          ? 'k-board-shake border-bad'
          : ask
            ? 'border-[rgb(var(--actbar-mark))]'
            : state === 'done'
              ? 'border-good/50'
              : 'border-[rgb(var(--actbar-ink)/0.2)]',
        selected && 'ring-1 ring-[rgb(var(--actbar-ink-strong))]',
        faded && 'opacity-30',
        state === 'locked' && 'border-dashed'
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <StateIcon
          size={16}
          className={cn(
            'shrink-0',
            state === 'running' && !ask && 'animate-spin',
            state === 'done' ? 'text-good' : failed ? 'text-bad' : strong
          )}
        />
        <span className="flex-1 min-w-0">
          <span className={cn('block truncate text-[13px] font-semibold', strong)} title={description}>
            <span className="font-mono">{task.id}</span> {description}
          </span>
          <span className="block truncate text-[11px]">
            {[view?.repo, task.dependencies.length ? `← ${task.dependencies.join(', ')}` : null].filter(Boolean).join(' · ') ||
              (task.waveLabel || '')}
          </span>
        </span>
        {(needsYou || (state === 'running' && view?.startedAt)) && (
          <span
            aria-hidden
            className={cn(
              'shrink-0 w-2 h-2 rounded-full',
              failed ? 'bg-bad' : ask ? 'bg-[rgb(var(--actbar-mark))]' : 'k-ab-live bg-good shadow-[0_0_0_4px_rgb(var(--good)/0.25)]'
            )}
          />
        )}
      </div>

      <div
        className={cn(
          'flex-1 min-h-0 rounded-lg border px-2.5 py-1.5 overflow-hidden',
          failed
            ? 'border-bad/50 bg-bad/10'
            : ask
              ? 'border-[rgb(var(--actbar-mark)/0.5)] bg-[rgb(var(--actbar-mark)/0.1)]'
              : 'border-[rgb(var(--actbar-ink)/0.16)] bg-[rgb(var(--actbar-ink-strong)/0.04)]'
        )}
      >
        <span className="block truncate text-[11.5px] font-semibold" style={{ color: `rgb(var(${tone}))` }}>
          {agent}
          {ask && ` ${t('asks', 'pregunta')}`}
          {failed && ` · ${t('failed', 'falló')}`}
        </span>
        <span
          key={state === 'running' && !ask ? last?.n : state}
          className={cn(
            'block text-[12px] leading-[1.35] line-clamp-2',
            (state === 'running' || needsYou) && strong,
            state === 'running' && !ask && 'k-flow-line',
            state === 'running' && !ask && last?.kind === 'tool' && 'font-mono text-[11.5px] break-all'
          )}
        >
          {note}
        </span>
      </div>

      <div
        aria-hidden
        className="flex gap-[3px] h-[10px]"
        title={t('The last lines of its run — a tool call is brighter', 'Las últimas líneas de su corrida — una llamada a herramienta se ve más fuerte')}
      >
        {Array.from({ length: BAR }, (_, i) => {
          const line = recent[i - (BAR - recent.length)];
          return (
            <span
              key={i}
              className="flex-1 rounded-[2px]"
              style={{
                background: line
                  ? `rgb(var(${tone}) / ${line.kind === 'tool' ? 0.9 : 0.45})`
                  : state === 'done'
                    ? 'rgb(var(--good) / 0.3)'
                    : 'rgb(var(--actbar-ink-strong) / 0.08)',
              }}
            />
          );
        })}
      </div>

      <div className="flex items-center gap-2 min-w-0 h-[24px]">
        {needsYou ? (
          <span className={cn('flex-1 min-w-0 truncate text-[12px] font-semibold', failed ? 'text-bad' : strong)}>
            {t('Needs you', 'Te necesita')}
          </span>
        ) : (
          <>
            <Avatar tone={tone} size={22}>
              <AgentIcon size={12} />
            </Avatar>
            <span className="flex-1 min-w-0 truncate text-[11.5px] tabular-nums">
              {state === 'running' && view?.startedAt
                ? elapsed(now - view.startedAt)
                : lines.length > 0
                  ? `${lines.length} ${lines.length === 1 ? t('step', 'paso') : t('steps', 'pasos')}`
                  : ''}
            </span>
          </>
        )}
        {ask ? (
          <button onClick={stop(onSelect)} title={ask.questions.map((q) => q.question).join('\n')} className={act}>
            <MessageCircleQuestion size={11} /> {t('Answer', 'Responder')}
          </button>
        ) : state === 'running' ? (
          <button
            onClick={stop(onStop)}
            title={t('Stop this task only — the rest of the wave keeps running', 'Detiene solo esta tarea — el resto de la wave sigue corriendo')}
            className={act}
          >
            <Square size={10} /> {t('Stop', 'Detener')}
          </button>
        ) : state === 'done' || state === 'locked' ? (
          <span className="shrink-0 text-[11.5px]">{state === 'done' ? t('Done', 'Completa') : t('Blocked', 'Bloqueada')}</span>
        ) : (
          <button
            onClick={stop(onRun)}
            disabled={slotsBusy}
            title={
              slotsBusy
                ? t('Every parallel slot is busy — wait for a task to finish', 'Todos los lugares en paralelo están ocupados — esperá a que termine una tarea')
                : failed
                  ? t('Run this task again', 'Volver a ejecutar esta tarea')
                  : t('Starts one Claude run for this task', 'Inicia una corrida de Claude para esta tarea')
            }
            className={act}
          >
            {failed ? (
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
    </li>
  );
}
