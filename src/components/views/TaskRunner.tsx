import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  CheckCircle2,
  Loader2,
  MessageCircleQuestion,
  Unlock,
  ListChecks,
  Square,
  Wand2,
  Rocket,
  ArrowRight,
  AlertTriangle,
  ChevronDown,
  Plus,
  X,
} from 'lucide-react';
import {
  addTask,
  cancelTask,
  inPlanTasks,
  nextTaskId,
  parseTasks,
  isTaskRunnable,
  restoreTask,
  setTaskRepo,
  summarize,
  type NewTask,
  type ParsedTask,
} from '../../lib/tasks';
import { NewTaskForm } from '../build/NewTaskForm';
import { runTarget } from '../../lib/repos';
import { isMultiRepo, repoById, resolveForRepo } from '../../../electron/shared/repos';
import { draftSpecDoc, firstStageFile } from '../../lib/specActions';
import {
  routeAgent,
  routeSkill,
  routeFormatSkill,
  bestSkillByText,
  skillSystemBlocks,
} from '../../lib/agentRouter';
import { resolveAgent, resolveSkill } from '../../lib/verifyLibrary';
import { useChat } from '../../stores/chat';
import { useUi } from '../../stores/ui';
import { taskBrief } from '../../lib/taskContext';
import { useWorkspace } from '../../stores/workspace';
import { useModels } from '../../stores/models';
import { proseLine, toolHeadline } from '../../lib/runFeed';
import { useOrchestrator, isOrchestrated } from '../../stores/orchestrator';
import { cn } from '../../lib/cn';
import { tr, useT } from '../../lib/i18n';
import { TaskInspector } from './TaskInspector';
import { TaskFlow, TaskFocus, type PreviewLine, type TaskView } from '../build/TaskFlow';
import { TaskBoard } from '../build/TaskBoard';
import { AgentBoard } from '../build/AgentBoard';
import { TaskLanes } from '../build/TaskLanes';
import type { SkillMeta, SpecMeta, WorkspaceRepo } from '../../../electron/shared/types';

interface Props {
  meta: SpecMeta;
  tasksMd: string;
  planMd: string;
  requirementsMd: string;
  onReload: () => void;
  /** called when the last task completes and the spec advances to Ship */
  onShip?: () => void;
  /** Build's Tasks | Edit tasks.md switch, drawn in this board's own header */
  headerExtra?: React.ReactNode;
}

const WAVE_HELP = () =>
  tr(
    'A wave is a group of tasks that can run in parallel. Waves run in order: one starts when the wave before it is complete.',
    'Una wave es un grupo de tareas que pueden correr en paralelo. Las waves corren en orden: una empieza cuando la anterior está completa.'
  );

export function TaskRunner({
  meta,
  tasksMd,
  planMd,
  requirementsMd,
  onReload,
  onShip,
  headerExtra,
}: Props) {
  const t = useT();
  const doc = useMemo(() => parseTasks(tasksMd), [tasksMd]);
  const stats = useMemo(() => summarize(doc), [doc]);
  const [refiningTaskId, setRefiningTaskId] = useState<string | null>(null);
  /**
   * What the feedback box is for: `refine` adjusts the work of a finished task,
   * `rework` rewrites a task that has not been done — it cannot be carried out
   * as written, or it turned out to be the wrong task.
   */
  const [refineMode, setRefineMode] = useState<'refine' | 'rework'>('refine');
  const [refineFeedback, setRefineFeedback] = useState('');
  const [inspectId, setInspectId] = useState<string | null>(null);
  // The connected flow (which task waits for which), opened over the board on demand.
  const [graphOpen, setGraphOpen] = useState(false);
  /** Build's view of the tasks: who works on what (`agents`), or sorted by state (`columns`). */
  const [boardView, setBoardViewState] = useState<'agents' | 'columns' | 'lanes'>(() => {
    const v = localStorage.getItem('octo.buildView');
    return v === 'columns' || v === 'lanes' ? v : 'agents';
  });
  const setBoardView = (v: 'agents' | 'columns' | 'lanes') => {
    localStorage.setItem('octo.buildView', v);
    setBoardViewState(v);
  };
  useEffect(() => {
    if (!graphOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setGraphOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [graphOpen]);
  /** The task the side panel is held on; null = it follows whatever is running. */
  const [pinId, setPinId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  /** The new-task form takes the side panel's place while it is open. */
  const [adding, setAdding] = useState(false);

  const push = useChat((s) => s.push);
  const appendDelta = useChat((s) => s.appendDelta);
  const finish = useChat((s) => s.finish);
  const fail = useChat((s) => s.fail);
  const selectedAgent = useChat((s) => s.selectedAgent);
  const root = useWorkspace((s) => s.root);
  const agents = useWorkspace((s) => s.agents);
  const skills = useWorkspace((s) => s.skills);
  // A workspace made of several repositories: a task runs inside its own, with
  // that repository's agents and skills ahead of the workspace's.
  const repos = useWorkspace((s) => s.repos);
  const allAgents = useWorkspace((s) => s.allAgents);
  const allSkills = useWorkspace((s) => s.allSkills);
  const multi = isMultiRepo(repos);
  const agentsFor = (task: ParsedTask) => (multi ? resolveForRepo(allAgents, task.repo) : agents);
  const skillsFor = (task: ParsedTask) => (multi ? resolveForRepo(allSkills, task.repo) : skills);
  /** The task names a repository this workspace has — or the workspace is a single one. */
  const repoOk = (task: ParsedTask) => !multi || !!repoById(repos, task.repo ?? '\u0000');
  const canRun = (task: ParsedTask, all: ParsedTask[]) => repoOk(task) && isTaskRunnable(task, all);
  // The SDD skill governing this spec (sdd-feature / sdd-bugfix); a per-task
  // domain skill (e.g. a frontend skill) is matched at launch time.
  const specSkillMeta = routeSkill(meta.kind, skills);
  // A task run edits two documents whose shape the app parses: it ticks its own
  // line in tasks.md, and records deviations under plan.md's Critical Decisions.
  const tasksFormatSkill = routeFormatSkill('tasks', skills);

  // Orchestration: multiple specialized agents can run in parallel within a wave.
  const runs = useOrchestrator((s) => s.runs);
  const maxConcurrency = useOrchestrator((s) => s.maxConcurrency);
  const setMaxConcurrency = useOrchestrator((s) => s.setMaxConcurrency);
  const startRun = useOrchestrator((s) => s.startRun);
  const finishRun = useOrchestrator((s) => s.finishRun);

  // Only this spec's orchestrated runs (task/refine/polish) drive the wave UI.
  const activeRuns = Object.values(runs).filter(
    (r) =>
      isOrchestrated(r) &&
      r.specId === meta.id &&
      (r.status === 'running' || r.status === 'queued')
  );
  const runningCount = activeRuns.length;
  const runningTaskIds = new Set(
    activeRuns.map((r) => r.taskId).filter(Boolean) as string[]
  );
  const anyRunning = runningCount > 0;

  // What each task's run is doing: its tool calls and the lines Claude writes,
  // read off the stream (the orchestrator's run record does not carry them) and
  // kept per task, so a finished block still shows how it ended. Deltas arrive
  // per token, so they are buffered and flushed a few times a second. Lost on
  // remount — the block then shows its state alone until the next line.
  const [previews, setPreviews] = useState<Record<string, { requestId: string; lines: PreviewLine[] }>>({});
  useEffect(() => {
    const buf = new Map<string, { requestId: string; lines: (PreviewLine & { raw?: string })[] }>();
    let seq = 0;
    let timer: number | null = null;
    const flush = () => {
      timer = null;
      setPreviews((prev) => {
        const next = { ...prev };
        for (const [taskId, p] of buf) next[taskId] = { requestId: p.requestId, lines: p.lines.slice() };
        return next;
      });
    };
    const off = window.octo.claude.onEvent((ev) => {
      if (ev.type !== 'delta' || !ev.text) return;
      const channel = ev.channel ?? 'text';
      if (channel !== 'tool' && channel !== 'text') return;
      const run = useOrchestrator.getState().runs[ev.requestId];
      if (!run || run.specId !== meta.id || !run.taskId) return;
      let p = buf.get(run.taskId);
      if (!p || p.requestId !== ev.requestId) {
        p = { requestId: ev.requestId, lines: [] };
        buf.set(run.taskId, p);
      }
      if (channel === 'tool') {
        const headline = toolHeadline(ev.text);
        if (headline) p.lines.push({ n: seq++, kind: 'tool', text: headline });
      } else {
        // Prose streams in fragments: grow the last line until a newline ends it.
        // `raw` is the unfinished line as it arrived; a finished line has none.
        const last = p.lines[p.lines.length - 1];
        const open = last && last.kind === 'text' && last.raw !== undefined ? last : null;
        const parts = ((open?.raw ?? '') + ev.text).split('\n');
        if (open) p.lines.pop();
        const lines = p.lines;
        parts.forEach((part, i) => {
          const text = proseLine(part);
          if (!text) return;
          lines.push({
            n: open && i === 0 ? open.n : seq++,
            kind: 'text',
            text,
            raw: i < parts.length - 1 ? undefined : part,
          });
        });
      }
      if (p.lines.length > 40) p.lines.splice(0, p.lines.length - 40);
      if (timer === null) timer = window.setTimeout(flush, 120);
    });
    return () => {
      off();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [meta.id]);
  // A clock that only ticks while something is running, for the elapsed time.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!anyRunning) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [anyRunning]);

  // A task whose last run errored. Read from the orchestrator's log rather than
  // kept in local state, so it survives this component remounting (switching
  // sub-tab, leaving the spec and coming back). The log is most-recent-first,
  // so the first entry per task is its latest run; a later success or a ticked
  // box clears the failure by itself.
  const runLog = useOrchestrator((s) => s.log);
  const failedTasks = useMemo(() => {
    const seen = new Set<string>();
    const out = new Map<string, string>();
    for (const r of runLog) {
      if (r.specId !== meta.id || r.kind !== 'task' || !r.taskId || seen.has(r.taskId)) continue;
      seen.add(r.taskId);
      if (r.status === 'error') out.set(r.taskId, r.error ?? tr('The run failed.', 'La corrida falló.'));
    }
    for (const t of doc.tasks) if (t.done) out.delete(t.id);
    return out;
  }, [runLog, meta.id, doc.tasks]);
  /** Why autopilot stopped by itself, so "Run all" turning back on is explained. */
  const [autopilotNote, setAutopilotNote] = useState<string | null>(null);
  /** That note is about a run that *succeeded* without ticking its task — no failure to key it on. */
  const [autopilotStalled, setAutopilotStalled] = useState(false);

  /** Stop one task's run and leave the rest of the wave alone. */
  const stopTask = (taskId: string) => {
    const run = useOrchestrator.getState().activeForTask(taskId);
    if (!run) return;
    void window.octo.claude.cancel(run.requestId);
    useOrchestrator.getState().finishRun(run.requestId, 'cancelled');
    stoppersRef.current.get(run.requestId)?.();
  };
  /** requestId → "this run was stopped by hand": detach, close its message, settle. */
  const stoppersRef = useRef(new Map<string, () => void>());
  /** Tasks the user stopped — a stop is not a failure, so autopilot says nothing. */
  const stoppedTasksRef = useRef(new Set<string>());

  // A live "Improve plan" pass over tasks.md (self-review, streamed like a draft).
  const improvingPlan = Object.values(runs).some(
    (r) =>
      r.specId === meta.id &&
      r.source === 'spec:tasks' &&
      (r.status === 'running' || r.status === 'queued')
  );

  const improvePlan = () => {
    if (improvingPlan || anyRunning) return;
    void draftSpecDoc({
      meta,
      files: {
        [firstStageFile(meta.kind)]: requirementsMd,
        plan: planMd,
        tasks: tasksMd,
      },
      file: 'tasks',
      improve: true,
    }).then(() => onReload());
  };

  // Load the configured concurrency once.
  useEffect(() => {
    window.octo.settings.getMaxConcurrency().then(setMaxConcurrency);
  }, [setMaxConcurrency]);

  // Scheduler state lives in refs so event callbacks see fresh values.
  const waveQueueRef = useRef<ParsedTask[]>([]);
  const waveActiveRef = useRef<Set<string>>(new Set());
  const waveCtxRef = useRef<{ num: number; label: string } | null>(null);
  const waveFailedRef = useRef(false);

  const groups = useMemo(() => {
    const m = new Map<number, ParsedTask[]>();
    for (const t of doc.tasks) {
      if (!m.has(t.waveNum)) m.set(t.waveNum, []);
      m.get(t.waveNum)!.push(t);
    }
    return Array.from(m.entries()).sort((a, b) => a[0] - b[0]);
  }, [doc.tasks]);

  // Relative to the workspace folder — except when runs start inside a
  // repository, where only an absolute path still points at the spec.
  const specRel = root && !multi ? meta.path.replace(root + '/', '') : meta.path;

  /** Start one Claude run, tracked in the orchestrator store (one requestId each). */
  const launchRun = (opts: {
    task?: ParsedTask;
    source: string;
    kind: 'task' | 'refine' | 'polish';
    title: string;
    skill?: string | null;
    skillBlock?: string;
    wave?: string;
    agentName: string | null;
    agentLabel: string;
    agentBody: string;
    systemText: string;
    userText: string;
    model?: string;
    fireComplete?: boolean;
    onSettled?: (ok: boolean) => void;
    // routing/audit metadata for the agent graph
    routeReason?: string | null;
    agentScope?: 'workspace' | 'global' | null;
    skillScope?: 'workspace' | 'global' | null;
    dependsOn?: string[];
  }) => {
    push({
      id: crypto.randomUUID(),
      role: 'user',
      content: opts.userText,
      createdAt: Date.now(),
    });
    const requestId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    push({
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      streaming: true,
      agent: opts.agentName ?? opts.agentLabel,
    });
    startRun({
      requestId,
      taskId: opts.task?.id,
      agent: opts.agentName,
      source: opts.source,
      specId: meta.id,
      status: 'running',
      kind: opts.kind,
      title: opts.title,
      skill: opts.skill,
      wave: opts.wave,
      startedAt: Date.now(),
      model: opts.model,
      routeReason: opts.routeReason ?? null,
      agentScope: opts.agentScope ?? null,
      skillScope: opts.skillScope ?? null,
      dependsOn: opts.dependsOn,
    });

    // Settle exactly once, whichever comes first: the run's own terminal event
    // or the user stopping this one task. A cancel reaches the main process but
    // is not guaranteed to come back as an event, and a wave (or autopilot)
    // waiting on a promise that never resolves is a frozen board.
    let settled = false;
    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      stoppersRef.current.delete(requestId);
      opts.onSettled?.(ok);
    };
    stoppersRef.current.set(requestId, () => {
      off();
      finish(assistantId);
      if (opts.task) stoppedTasksRef.current.add(opts.task.id);
      settle(false);
    });

    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      if (ev.type === 'delta' && ev.text) appendDelta(assistantId, ev.text, ev.channel);
      if (ev.type === 'done') {
        finish(assistantId);
        off();
        finishRun(requestId, 'done');
        onReload();
        if (opts.fireComplete && opts.task && root) {
          void window.octo.hooks.fire('task-complete', {
            root,
            specId: meta.id,
            taskId: opts.task.id,
          });
        }
        settle(true);
      }
      if (ev.type === 'error') {
        fail(assistantId, ev.error ?? 'Unknown error');
        off();
        finishRun(requestId, 'error', ev.error ?? 'Unknown error');
        onReload();
        settle(false);
      }
    });

    // Skill instructions + agent persona + task context, in that order.
    const composedSystem = [opts.skillBlock, opts.agentBody, opts.systemText]
      .filter(Boolean)
      .join('\n\n---\n\n');

    window.octo.claude.stream({
      requestId,
      system: composedSystem,
      messages: [{ role: 'user', content: opts.userText }],
      ...runTarget(root, repos, opts.task?.repo),
      source: opts.source,
      specId: meta.id,
      agent: opts.agentName,
      kind: opts.kind,
      taskId: opts.task?.id,
      wave: opts.wave,
      dependsOn: opts.dependsOn,
      skill: opts.skill,
      skillScope: opts.skillScope,
      routeReason: opts.routeReason,
      agentScope: opts.agentScope,
      model: opts.model,
      // Every run started here has a card, a panel or a Runs entry that can show
      // its question, so it may stop and ask instead of ending on one.
      interactive: true,
    });
  };

  /** Every skill a run injects, comma-joined — Activity would otherwise name one. */
  const skillNames = (list: (SkillMeta | null | undefined)[]) => {
    const names = [...new Set(list.filter(Boolean).map((s) => s!.name))];
    return names.length ? names.join(', ') : null;
  };

  const runTaskInternal = (task: ParsedTask, onSettled?: (ok: boolean) => void) => {
    const agents = agentsFor(task);
    const skills = skillsFor(task);
    const routed = routeAgent(
      { kind: 'task-execute', taskAgent: task.agent, taskText: task.description },
      agents,
      selectedAgent
    );
    const domainSkill = bestSkillByText(task.description, skills);
    const injected = [specSkillMeta, tasksFormatSkill, domainSkill];
    launchRun({
      task,
      source: `task:${task.id}`,
      kind: 'task',
      title: `${task.id}: ${task.description}`,
      skill: skillNames(injected),
      skillBlock: skillSystemBlocks(injected),
      wave: task.waveLabel,
      agentName: routed.name,
      agentLabel: 'spec-task-executor',
      agentBody: routed.body,
      systemText: buildExecutorSystem(meta, specRel, task, requirementsMd, planMd, tasksMd, repoById(repos, task.repo ?? '\u0000')),
      userText: `Execute task **${task.id}**: ${task.description}`,
      model: useModels.getState().modelFor('task'),
      fireComplete: true,
      onSettled,
      routeReason: routed.reason,
      agentScope: resolveAgent(routed.name, agents).scope ?? null,
      skillScope: resolveSkill((domainSkill ?? specSkillMeta)?.name, skills).scope ?? null,
      dependsOn: task.dependencies,
    });
  };

  const runTask = (task: ParsedTask) => {
    if (runningTaskIds.has(task.id) || !repoOk(task)) return;
    runTaskInternal(task);
  };

  /** Top up concurrent slots from the active wave queue. */
  const pump = () => {
    const max = useOrchestrator.getState().maxConcurrency;
    while (
      useOrchestrator.getState().taskRunningCount() < max &&
      waveQueueRef.current.length > 0
    ) {
      const task = waveQueueRef.current.shift()!;
      if (useOrchestrator.getState().activeForTask(task.id)) continue;
      waveActiveRef.current.add(task.id);
      runTaskInternal(task, (ok) => {
        if (!ok) waveFailedRef.current = true;
        waveActiveRef.current.delete(task.id);
        if (waveQueueRef.current.length > 0) {
          pump();
        } else if (waveActiveRef.current.size === 0) {
          const ctx = waveCtxRef.current;
          waveCtxRef.current = null;
          // Only fire wave-complete when every task in the wave succeeded.
          if (ctx && root && !waveFailedRef.current) {
            void window.octo.hooks.fire('wave-complete', {
              root,
              specId: meta.id,
              specKind: meta.kind,
              label: ctx.label,
            });
          }
        }
      });
    }
  };

  const runWave = (num: number) => {
    const wave = doc.tasks.filter((t) => t.waveNum === num);
    const pending = wave.filter(
      (t) => !t.done && canRun(t, doc.tasks) && !runningTaskIds.has(t.id)
    );
    if (pending.length === 0) return;
    waveQueueRef.current = [...waveQueueRef.current, ...pending];
    waveCtxRef.current = { num, label: wave[0]?.waveLabel ?? `Wave ${num}` };
    waveFailedRef.current = false;
    pump();
  };

  const refineTask = (task: ParsedTask, feedback: string) => {
    const agents = agentsFor(task);
    const skills = skillsFor(task);
    const routed = routeAgent(
      { kind: 'task-refine', taskAgent: task.agent, taskText: task.description },
      agents,
      selectedAgent
    );
    const domainSkill = bestSkillByText(task.description, skills);
    const injected = [specSkillMeta, tasksFormatSkill, domainSkill];
    launchRun({
      task,
      source: `refine:${task.id}`,
      kind: 'refine',
      title: `${tr('Refine', 'Refinar')} ${task.id}: ${task.description}`,
      skill: skillNames(injected),
      skillBlock: skillSystemBlocks(injected),
      wave: task.waveLabel,
      agentName: routed.name,
      agentLabel: 'spec-task-executor',
      agentBody: routed.body,
      systemText: buildRefineSystem(meta, specRel, task, feedback, requirementsMd, planMd, tasksMd),
      userText: `Refine task **${task.id}**: ${task.description}\n\n**Feedback:** ${feedback}`,
      model: useModels.getState().modelFor('refine'),
      routeReason: routed.reason,
      agentScope: resolveAgent(routed.name, agents).scope ?? null,
      skillScope: resolveSkill((domainSkill ?? specSkillMeta)?.name, skills).scope ?? null,
      dependsOn: task.dependencies,
    });
  };

  /**
   * Rewrite one task that has not been done: the line itself (and, when the
   * change calls for it, the tasks around it) — never the code. For a task that
   * cannot be carried out as written, or that turned out to be wrong.
   */
  const reworkTask = (task: ParsedTask, feedback: string) => {
    // The planner owns tasks.md; it is the agent that wrote this line.
    const routed = routeAgent({ kind: 'spec-file', file: 'tasks', specKind: meta.kind }, agents, selectedAgent);
    const injected = [specSkillMeta, tasksFormatSkill];
    launchRun({
      // Deliberately no `task`: this run belongs to the document, so it starts
      // at the workspace folder and no task block shows it as "running".
      source: `rework:${task.id}`,
      kind: 'refine',
      title: `${tr('Change', 'Cambiar')} ${task.id}: ${task.description}`,
      skill: skillNames(injected),
      skillBlock: skillSystemBlocks(injected),
      wave: task.waveLabel,
      agentName: routed.name,
      agentLabel: 'spec-planner',
      agentBody: routed.body,
      systemText: buildReworkSystem(
        meta,
        specRel,
        task,
        feedback,
        failedTasks.get(task.id) ?? null,
        tasksMd,
        multi ? repos.map((r) => r.id) : []
      ),
      userText: `Change task **${task.id}**: ${task.description}\n\n**What is wrong with it:** ${feedback}`,
      model: useModels.getState().modelFor('tasks'),
      routeReason: routed.reason,
      agentScope: resolveAgent(routed.name, agents).scope ?? null,
      skillScope: resolveSkill(specSkillMeta?.name, skills).scope ?? null,
    });
  };

  const startRefine = (task: ParsedTask, mode: 'refine' | 'rework' = 'refine') => {
    setRefineMode(mode);
    setRefiningTaskId(task.id);
    setRefineFeedback('');
  };

  /** Write a task's repository into its line — the one-click fix for an untagged task. */
  const setRepo = async (task: ParsedTask, repoId: string) => {
    if (!root) return;
    const next = setTaskRepo(tasksMd, task.lineIndex, repoId);
    if (next === tasksMd) return;
    await window.octo.specs.writeFile(root, meta.id, 'tasks', next);
    onReload();
  };

  /**
   * Edit the task list by hand — cancel, restore, add. Read from disk first: a
   * run may have ticked a box since this screen last loaded, and writing the
   * copy in memory would untick it. The same edit goes into the plan's
   * `## Tasks`, so the plan keeps naming the work that is actually there.
   */
  const editTaskList = async (
    edit: (tasks: string) => string | null,
    opts: { reopen?: boolean } = {}
  ): Promise<boolean> => {
    if (!root) return false;
    const fresh = await window.octo.specs.read(root, meta.id);
    const before = fresh.files.tasks ?? tasksMd;
    const after = edit(before);
    if (after === null || after === before) return false;
    await window.octo.specs.writeFile(root, meta.id, 'tasks', after);
    const plan = fresh.files.plan;
    if (plan) {
      const nextPlan = inPlanTasks(plan, edit);
      if (nextPlan !== plan) await window.octo.specs.writeFile(root, meta.id, 'plan', nextPlan);
    }
    // New work on a shipped spec puts it back in Build — otherwise the board
    // would file a spec with an open task under "delivered".
    if (opts.reopen && meta.phase === 'done') await window.octo.specs.setPhase(root, meta.id, 'build');
    onReload();
    return true;
  };

  const cancelTaskLine = async (task: ParsedTask) => {
    if (runningTaskIds.has(task.id)) return;
    if (pinId === task.id) setPinId(null);
    await editTaskList((md) => cancelTask(md, task.id));
  };

  const restoreTaskLine = (id: string) => editTaskList((md) => restoreTask(md, id), { reopen: true });

  /** Resolves with what went wrong, or null. */
  const addTaskLine = async (input: NewTask): Promise<string | null> => {
    let id: string | null = null;
    const ok = await editTaskList(
      (md) => {
        // The first pass (tasks.md) picks the id; the plan's copy reuses it.
        const res = addTask(md, id ? { ...input, id } : input);
        if (res && !id) id = res.id;
        return res?.md ?? null;
      },
      { reopen: true }
    );
    if (!ok || !id) return t('Could not add the task — that wave is no longer in tasks.md.', 'No se pudo agregar la tarea — esa wave ya no está en tasks.md.');
    setAdding(false);
    setPinId(id);
    return null;
  };

  const cancelRefine = () => {
    setRefiningTaskId(null);
    setRefineFeedback('');
  };

  const submitRefine = (task: ParsedTask) => {
    const feedback = refineFeedback.trim();
    if (!feedback) return;
    setRefiningTaskId(null);
    setRefineFeedback('');
    if (refineMode === 'rework') reworkTask(task, feedback);
    else refineTask(task, feedback);
  };

  const runNext = () => {
    const next = doc.tasks.find(
      (t) => canRun(t, doc.tasks) && !runningTaskIds.has(t.id)
    );
    if (next) runTask(next);
  };

  const cancel = () => {
    waveQueueRef.current = [];
    waveActiveRef.current = new Set();
    waveCtxRef.current = null;
    autopilotCancelRef.current = true;
    unblockHookRef.current = true;
    setWaitingOnHook(false);
    // Cancel this spec's orchestrated runs AND its in-flight hook agents (a
    // blocking hook left running is exactly what freezes everything else) —
    // leave chat / other specs alone.
    const all = useOrchestrator.getState().runs;
    Object.values(all)
      .filter((r) => (isOrchestrated(r) || r.kind === 'hook') && r.specId === meta.id)
      .forEach((r) => {
        void window.octo.claude.cancel(r.requestId);
        useOrchestrator.getState().finishRun(r.requestId, 'cancelled');
      });
  };

  // ---------- Autopilot: run all remaining waves autonomously ----------
  const [autopilotOn, setAutopilotOn] = useState(false);
  const autopilotCancelRef = useRef(false);
  // Blocking-hook wait state, so a stuck hook can never freeze autopilot.
  const [waitingOnHook, setWaitingOnHook] = useState(false);
  const blockingHookReqsRef = useRef<Set<string>>(new Set());
  const unblockHookRef = useRef(false);

  const runTaskAsync = (task: ParsedTask) =>
    new Promise<boolean>((resolve) => runTaskInternal(task, resolve));

  const readFreshTasks = async () => {
    try {
      const md = await window.octo.fs.read(`${meta.path}/tasks.md`);
      return parseTasks(md);
    } catch {
      return parseTasks(tasksMd);
    }
  };

  /**
   * Fire wave-complete and, if a blocking hook is configured, wait for it to
   * finish. Resilient by design — autopilot must never freeze on a stuck hook:
   * the wait resolves when the hook(s) finish, OR autopilot is stopped, OR the
   * user clicks Unblock, OR no hook starts within a few seconds.
   */
  const fireWaveCompleteAndWait = (label: string) =>
    new Promise<void>((resolve) => {
      if (!root) return resolve();
      const hooks = useWorkspace.getState().hooks;
      const blocking = hooks.some(
        (h) => h.enabled && h.trigger === 'wave-complete' && h.blocking
      );
      const fire = () =>
        void window.octo.hooks.fire('wave-complete', {
          root,
          specId: meta.id,
          specKind: meta.kind,
          label,
        });
      if (!blocking) {
        fire();
        return resolve();
      }

      blockingHookReqsRef.current = new Set();
      unblockHookRef.current = false;
      let inflight = 0;
      let sawStart = false;
      let settled = false;
      const startedAt = Date.now();

      const finishWait = () => {
        if (settled) return;
        settled = true;
        off();
        clearInterval(timer);
        setWaitingOnHook(false);
        blockingHookReqsRef.current = new Set();
        unblockHookRef.current = false;
        resolve();
      };

      const off = window.octo.hooks.onEvent((ev) => {
        if (ev.trigger !== 'wave-complete') return;
        if (ev.type === 'started') {
          inflight++;
          sawStart = true;
          setWaitingOnHook(true);
          if (ev.requestId) blockingHookReqsRef.current.add(ev.requestId);
        } else {
          inflight--;
          if (ev.requestId) blockingHookReqsRef.current.delete(ev.requestId);
          if (sawStart && inflight <= 0) finishWait();
        }
      });

      fire();

      // Watchdog: release on stop / explicit unblock, and bail if nothing started.
      const timer = setInterval(() => {
        if (autopilotCancelRef.current || unblockHookRef.current) return finishWait();
        if (!sawStart && Date.now() - startedAt > 4000) return finishWait();
      }, 400);
    });

  /** Release a stuck blocking hook: cancel its run(s) and let autopilot proceed. */
  const unblockHook = () => {
    blockingHookReqsRef.current.forEach((id) => void window.octo.claude.cancel(id));
    unblockHookRef.current = true; // force-resolve even if the terminal event is lost
  };

  const autopilot = async () => {
    if (!root) return;
    setAutopilotOn(true);
    setAutopilotNote(null);
    setAutopilotStalled(false);
    stoppedTasksRef.current.clear();
    autopilotCancelRef.current = false;
    // A task that names no repository would be skipped, its wave left open and
    // every later wave with it — say which ones before spending a run.
    const homeless = doc.tasks.filter((t) => !t.done && !repoOk(t)).map((t) => t.id);
    if (homeless.length) {
      setAutopilotNote(
        tr(
          `Run all did not start: ${homeless.join(', ')} ${homeless.length === 1 ? 'does' : 'do'} not name a repository of this workspace. Pick one on each task first.`,
          `Run all no arrancó: ${homeless.join(', ')} no ${homeless.length === 1 ? 'indica' : 'indican'} un repositorio de este workspace. Elegí uno en cada tarea primero.`
        )
      );
      setAutopilotOn(false);
      return;
    }
    try {
      const waveNums = Array.from(new Set(doc.tasks.map((t) => t.waveNum))).sort((a, b) => a - b);
      for (const num of waveNums) {
        // Drain this wave, re-reading fresh state each round (agents tick boxes).
        for (;;) {
          if (autopilotCancelRef.current) return;
          const fresh = await readFreshTasks();
          const pending = fresh.tasks.filter(
            (t) => t.waveNum === num && !t.done && canRun(t, fresh.tasks)
          );
          if (pending.length === 0) break;
          const max = useOrchestrator.getState().maxConcurrency;
          const batch = pending.slice(0, max);
          const results = await Promise.all(batch.map((t) => runTaskAsync(t)));
          if (results.some((ok) => !ok)) {
            // Stop on failure — and say so. A user-requested stop is not a failure.
            if (!autopilotCancelRef.current) {
              const failed = batch
                .filter((t, i) => !results[i] && !stoppedTasksRef.current.has(t.id))
                .map((t) => t.id);
              if (failed.length > 0)
                setAutopilotNote(
                  failed.length === 1
                    ? tr(
                        `Run all stopped: ${failed[0]} failed. Later waves wait until it finishes.`,
                        `Run all se detuvo: ${failed[0]} falló. Las waves siguientes esperan a que termine.`
                      )
                    : tr(
                        `Run all stopped: ${failed.join(', ')} failed. Later waves wait until they finish.`,
                        `Run all se detuvo: ${failed.join(', ')} fallaron. Las waves siguientes esperan a que terminen.`
                      )
                );
            }
            return;
          }
          // A run can end cleanly and leave its box unticked — it judged the task impossible, or just forgot. The drain
          // loop above would start it again, and again: an unbounded string of
          // billable runs that each end the same way. Finishing without the
          // tick is a stop, and the person decides what it means.
          if (autopilotCancelRef.current) return;
          const after = await readFreshTasks();
          const unticked = batch
            .filter((t) => !after.tasks.find((x) => x.id === t.id)?.done)
            .map((t) => t.id);
          if (unticked.length > 0) {
            setAutopilotStalled(true);
            setAutopilotNote(
              unticked.length === 1
                ? tr(
                    `Run all stopped: ${unticked[0]} finished without ticking its box in tasks.md. Read what it did, then start it again or tick it by hand.`,
                    `Run all se detuvo: ${unticked[0]} terminó sin marcar su casilla en tasks.md. Leé lo que hizo y después arrancala de nuevo o marcala a mano.`
                  )
                : tr(
                    `Run all stopped: ${unticked.join(', ')} finished without ticking their boxes in tasks.md. Read what they did, then start them again or tick them by hand.`,
                    `Run all se detuvo: ${unticked.join(', ')} terminaron sin marcar sus casillas en tasks.md. Leé lo que hicieron y después arrancalas de nuevo o marcalas a mano.`
                  )
            );
            return;
          }
        }
        if (autopilotCancelRef.current) return;
        await fireWaveCompleteAndWait(`Wave ${num}`);
      }
      // All waves done → advance the spec to 'done' (fires spec-done → docs hook).
      const after = await readFreshTasks();
      if (after.tasks.length > 0 && after.tasks.every((t) => t.done) && meta.phase === 'build') {
        await window.octo.specs.advance(root, meta.id);
        onReload();
      }
    } finally {
      setAutopilotOn(false);
    }
  };

  const stopAutopilot = () => {
    autopilotCancelRef.current = true;
    cancel();
    setAutopilotOn(false);
  };

  // The automatic payoff: when the last task completes, the spec advances to
  // `done` and the flow navigates to Ship — no opt-in clicks. (Autopilot's own
  // advance is guarded the same way: once phase is `done` this never re-fires.)
  //
  // Only a completion *seen here* advances. A spec that mounts with every box
  // already ticked was reopened on purpose ("Reopen tasks"), and advancing it
  // again would throw the user straight back to Ship before they could touch a
  // task; that case keeps the explicit "All complete — open Ship" button.
  const advancedRef = useRef(false);
  const sawIncompleteRef = useRef(!stats.allDone);
  if (!stats.allDone) sawIncompleteRef.current = true;
  const shipNow = async () => {
    if (root && meta.phase === 'build' && stats.allDone && stats.total > 0) {
      advancedRef.current = true;
      await window.octo.specs.advance(root, meta.id);
      onReload();
    }
    onShip?.();
  };
  useEffect(() => {
    if (advancedRef.current || !root || !sawIncompleteRef.current) return;
    if (!stats.allDone || stats.total === 0 || anyRunning || autopilotOn) return;
    if (meta.phase !== 'build') return;
    advancedRef.current = true;
    void (async () => {
      await window.octo.specs.advance(root, meta.id);
      onReload();
      onShip?.();
    })();
  });

  // Home's *Run a plan* opens Build and asks for Run all in the same breath.
  // The request is taken once, and only when there is something to run.
  const autopilotRef = useRef(autopilot);
  autopilotRef.current = autopilot;
  const autopilotAsked = useUi((s) => s.autopilotFor === meta.id);
  useEffect(() => {
    if (!autopilotAsked || meta.phase !== 'build' || doc.tasks.length === 0) return;
    if (!useUi.getState().takeAutopilot(meta.id)) return;
    if (!stats.allDone && !anyRunning && !autopilotOn) void autopilotRef.current();
  }, [autopilotAsked, meta.id, meta.phase, doc.tasks.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voice mode's *continue* and *run T3*: one task, asked for from outside.
  // The same rules as the card's own button apply — a task that is done,
  // already running or still blocked is not started.
  const runOneRef = useRef({ runTask, runNext });
  runOneRef.current = { runTask, runNext };
  const taskAsked = useUi((s) => s.taskRequest?.specId === meta.id);
  useEffect(() => {
    if (!taskAsked || meta.phase !== 'build' || doc.tasks.length === 0) return;
    const req = useUi.getState().takeTask(meta.id);
    if (!req) return;
    if (!req.taskId) return runOneRef.current.runNext();
    const task = doc.tasks.find((t) => t.id.toUpperCase() === req.taskId);
    if (task && !task.done && canRun(task, doc.tasks)) runOneRef.current.runTask(task);
  }, [taskAsked, meta.id, meta.phase, doc.tasks.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // When autopilot (or anything else) flips the phase to done, land on Ship.
  const prevPhaseRef = useRef(meta.phase);
  useEffect(() => {
    if (prevPhaseRef.current !== 'done' && meta.phase === 'done') onShip?.();
    prevPhaseRef.current = meta.phase;
  }, [meta.phase, onShip]);

  if (doc.tasks.length === 0) {
    return (
      <div className="h-full flex flex-col bg-ink-950">
        {headerExtra && <div className="px-6 pt-3.5 shrink-0">{headerExtra}</div>}
        <div className="flex-1 grid place-items-center px-6">
          <div className="flex items-start gap-3 max-w-md rounded-xl border border-ink-800/80 bg-ink-900/40 p-5">
            <div className="w-8 h-8 grid place-items-center rounded-lg bg-accent/15 text-accent shrink-0">
              <ListChecks size={16} />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-ink-50 mb-0.5">
                {t('No tasks to run yet', 'Todavía no hay tareas para ejecutar')}
              </h3>
              <p className="text-[12px] text-ink-300 leading-snug">
                {meta.phase === 'build' || meta.phase === 'done'
                  ? t(
                      'tasks.md has no task lines yet. Write them under Edit tasks.md, or let Claude draft them from the plan.',
                      'tasks.md todavía no tiene líneas de tareas. Escribilas en Editar tasks.md, o dejá que Claude las redacte a partir del plan.'
                    )
                  : t(
                      'Tasks are created when the Plan is approved. Approve it, then come back here.',
                      'Las tareas se crean cuando se aprueba el Plan. Aprobalo y volvé acá.'
                    )}
              </p>
              <p className="text-[11px] text-ink-500 mt-2">
                {t('A task is a line like', 'Una tarea es una línea como')}{' '}
                <code className="text-ink-300">- [ ] T1: …</code>
                {t(' — each one gets a Start task button here.', ' — cada una recibe acá un botón Start task.')}
              </p>
              {meta.phase === 'build' && (
                <button
                  onClick={() =>
                    void draftSpecDoc({
                      meta,
                      files: {
                        [firstStageFile(meta.kind)]: requirementsMd,
                        plan: planMd,
                        tasks: tasksMd,
                      },
                      file: 'tasks',
                    }).then(() => onReload())
                  }
                  disabled={improvingPlan}
                  className="mt-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-[12px] font-semibold hover:opacity-90 transition disabled:opacity-50"
                >
                  {improvingPlan ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                  {improvingPlan
                    ? t('Drafting tasks…', 'Redactando tareas…')
                    : t('Draft tasks with Claude', 'Redactar tareas con Claude')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const currentWaveIdx = groups.findIndex(([, tasks]) => tasks.some((t) => !t.done));
  const waveProgress =
    currentWaveIdx === -1 ? groups.length : currentWaveIdx + 1;

  // One picture per task, shared by the flow and the side panel.
  const slotsBusy = runningCount >= maxConcurrency;
  const views: Record<string, TaskView> = {};
  for (const task of doc.tasks) {
    const run = activeRuns.find((r) => r.taskId === task.id) ?? null;
    const error = run ? null : (failedTasks.get(task.id) ?? null);
    const runnable = canRun(task, doc.tasks);
    views[task.id] = {
      state: task.done
        ? 'done'
        : run
          ? 'running'
          : error
            ? 'failed'
            : !runnable
              ? 'locked'
              : slotsBusy
                ? 'queued'
                : 'ready',
      agent: run?.agent ?? null,
      startedAt: run?.startedAt ?? null,
      lines: previews[task.id]?.lines ?? [],
      error,
      ask: run?.ask ? { requestId: run.requestId, request: run.ask } : null,
      repo: multi ? (task.repo ?? null) : undefined,
      needsRepo: !task.done && !repoOk(task),
    };
  }
  // The panel follows the work: what asks you something, else what is running, else what broke, else what is next.
  const autoFocusId =
    (
      doc.tasks.find((x) => views[x.id].ask) ??
      doc.tasks.find((x) => views[x.id].state === 'running') ??
      doc.tasks.find((x) => views[x.id].state === 'failed') ??
      doc.tasks.find((x) => views[x.id].state === 'ready') ??
      doc.tasks[doc.tasks.length - 1]
    )?.id ?? null;
  const focusTask = doc.tasks.find((x) => x.id === (pinId ?? autoFocusId)) ?? doc.tasks.find((x) => x.id === autoFocusId) ?? null;

  /** Tasks paused on a question. A run without a task (a rework) is answered in Runs. */
  const askingIds = doc.tasks.filter((x) => views[x.id].ask).map((x) => x.id);
  const reworkAsks = Object.values(runs).some((r) => r.specId === meta.id && !r.taskId && r.ask);
  const goToQuestion = () => {
    if (askingIds.length === 0) return useUi.getState().openPanel('runs');
    setAdding(false);
    setPinId(askingIds[0]);
  };

  const changeConcurrency = async (n: number) => {
    const clamped = Math.max(1, Math.min(8, n));
    setMaxConcurrency(clamped);
    await window.octo.settings.setMaxConcurrency(clamped);
  };

  return (
    <div className="h-full flex flex-col bg-ink-950">
      {/* Progress header — one filled button (Run all); every other way to
          run, and the concurrency, live in the More menu. */}
      <div className="px-6 pt-3 pb-3 shrink-0 bg-ink-900/40 space-y-2.5">
        <div className="flex items-center gap-4">
          {headerExtra}
          <div className="min-w-0">
            <div className="font-mono text-[12px] text-ink-100 tabular-nums whitespace-nowrap">
              {stats.done}/{stats.total} {t('tasks', 'tareas')} ·{' '}
              <span title={WAVE_HELP()} className="cursor-help underline decoration-dotted decoration-ink-600 underline-offset-2">
                wave
              </span>{' '}
              {waveProgress}/{groups.length}
              {runningCount > 0 && (
                <span className="text-accent">
                  {' '}
                  · {runningCount} {t('running', 'en curso')}
                </span>
              )}
            </div>
            <div className="mt-1.5 w-[220px] max-w-full h-[4px] rounded-full bg-elev overflow-hidden">
              <div
                className={cn('h-full transition-all duration-bar', stats.allDone ? 'bg-good' : 'bg-accent')}
                style={{ width: `${stats.pctDone}%` }}
              />
            </div>
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-1.5 shrink-0">
            {waitingOnHook && (
              <button
                onClick={unblockHook}
                title={t(
                  'A blocking hook is running. Unblock cancels it and lets the run continue.',
                  'Hay un hook bloqueante en curso. Unblock lo cancela y deja seguir la corrida.'
                )}
                className="text-[11px] flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-warn/20 text-warn hover:bg-warn/30"
              >
                <Unlock size={11} /> Unblock
              </button>
            )}

            <button
              onClick={() => setAdding(true)}
              title={t(
                'Add a task to the plan by hand — it is written to tasks.md and the plan, not started',
                'Agregar una tarea al plan a mano — se escribe en tasks.md y en el plan, no se arranca'
              )}
              className="text-[12px] flex items-center gap-1 px-3 py-2 rounded-lg bg-elev text-ink-100 hover:bg-line transition"
            >
              <Plus size={12} /> {t('New task', 'Nueva tarea')}
            </button>

            {/* More — the ways to run that are not Run all, and how many agents
                may work at once. */}
            <div className="relative">
              <button
                onClick={() => setMoreOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                className="text-[12px] flex items-center gap-1 px-3 py-2 rounded-lg bg-elev text-ink-100 hover:bg-line transition"
              >
                {t('More', 'Más')} <ChevronDown size={12} />
              </button>
              {moreOpen && (
                <>
                  <button
                    aria-hidden
                    tabIndex={-1}
                    className="fixed inset-0 z-20 cursor-default"
                    onClick={() => setMoreOpen(false)}
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-10 z-30 w-[300px] rounded-xl bg-elev ring-1 ring-ink-50/[0.07] shadow-card p-1.5"
                  >
                    <MoreItem
                      icon={<Play size={13} />}
                      label={t('Run next task', 'Ejecutar la próxima tarea')}
                      hint={t(
                        'Starts only the first task that is ready, then stops.',
                        'Inicia solo la primera tarea lista y se detiene.'
                      )}
                      disabled={anyRunning || autopilotOn || stats.allDone}
                      onClick={() => {
                        setMoreOpen(false);
                        runNext();
                      }}
                    />
                    <MoreItem
                      icon={
                        improvingPlan ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />
                      }
                      label={
                        improvingPlan
                          ? t('Improving tasks…', 'Mejorando tareas…')
                          : t('Improve tasks with Claude', 'Mejorar tareas con Claude')
                      }
                      hint={t(
                        'Claude reviews tasks.md — coverage, wave order, task size — and fixes it in place.',
                        'Claude revisa tasks.md — cobertura, orden de waves, tamaño de las tareas — y lo corrige en el lugar.'
                      )}
                      disabled={improvingPlan || anyRunning || autopilotOn}
                      onClick={() => {
                        setMoreOpen(false);
                        improvePlan();
                      }}
                    />
                    {/* concurrency — the single control, mirrored in Activity */}
                    <div
                      className="mt-1.5 pt-2 px-2.5 pb-1.5 border-t border-ink-50/[0.06] flex items-center gap-2"
                      title={t(
                        'How many agents may run at once inside a wave',
                        'Cuántos agents pueden correr a la vez dentro de una wave'
                      )}
                    >
                      <span className="flex-1 text-[12px] text-dim">
                        {t('Parallel agents', 'Agents en paralelo')}
                      </span>
                      <button
                        onClick={() => changeConcurrency(maxConcurrency - 1)}
                        disabled={maxConcurrency <= 1}
                        aria-label={t('Fewer parallel agents', 'Menos agents en paralelo')}
                        className="w-6 h-6 grid place-items-center rounded bg-ink-800 text-ink-200 hover:bg-line disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="font-mono text-[12px] text-ink-50 w-4 text-center tabular-nums">
                        {maxConcurrency}
                      </span>
                      <button
                        onClick={() => changeConcurrency(maxConcurrency + 1)}
                        disabled={maxConcurrency >= 8}
                        aria-label={t('More parallel agents', 'Más agents en paralelo')}
                        className="w-6 h-6 grid place-items-center rounded bg-ink-800 text-ink-200 hover:bg-line disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {autopilotOn ? (
              <button
                onClick={stopAutopilot}
                className="text-[12px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-bad/20 text-bad hover:bg-bad/30"
              >
                <Square size={11} /> {t('Stop Run all', 'Detener Run all')}
              </button>
            ) : anyRunning ? (
              <button
                onClick={cancel}
                className="text-[12px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-bad/20 text-bad hover:bg-bad/30"
              >
                <Square size={11} /> {t('Stop', 'Detener')}
                {runningCount > 1 ? ` (${runningCount})` : ''}
              </button>
            ) : stats.allDone ? (
              <button
                onClick={() => void shipNow()}
                className="text-[12px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 shadow-glow transition"
              >
                <CheckCircle2 size={12} /> {t('All complete — open Ship', 'Todo completo — abrir Ship')}{' '}
                <ArrowRight size={11} />
              </button>
            ) : (
              <button
                onClick={autopilot}
                title={t(
                  'Runs every remaining wave in order without stopping, with hooks firing between waves. Each task is one Claude run.',
                  'Ejecuta todas las waves que faltan en orden y sin parar, con los hooks disparándose entre waves. Cada tarea es una corrida de Claude.'
                )}
                className="text-[12px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 shadow-glow transition"
              >
                <Rocket size={12} /> Run all
              </button>
            )}
          </div>
        </div>

        {(askingIds.length > 0 || reworkAsks) && (
          <div
            role="status"
            className="flex items-center gap-2 text-[12px] text-ink-50 bg-agent-tint/60 ring-1 ring-agent/25 rounded-lg px-2.5 py-1.5"
          >
            <MessageCircleQuestion size={13} className="shrink-0 text-agent-text" />
            <span className="flex-1">
              {askingIds.length === 0
                ? t('Changing a task needs your answer to continue.', 'El cambio de una tarea necesita tu respuesta para seguir.')
                : askingIds.length === 1
                  ? t(`${askingIds[0]} is paused: it needs your answer to continue.`, `${askingIds[0]} está en pausa: necesita tu respuesta para seguir.`)
                  : t(
                      `${askingIds.join(', ')} are paused: they need your answers to continue.`,
                      `${askingIds.join(', ')} están en pausa: necesitan tus respuestas para seguir.`
                    )}
            </span>
            <button onClick={goToQuestion} className="text-[12px] font-semibold text-ink-50 hover:underline underline-offset-2">
              {t('Answer', 'Responder')}
            </button>
          </div>
        )}

        {autopilotNote && (failedTasks.size > 0 || autopilotStalled) && !autopilotOn && (
          <div
            role="alert"
            className="flex items-center gap-2 text-[12px] text-bad bg-bad/10 rounded-lg px-2.5 py-1.5"
          >
            <AlertTriangle size={13} className="shrink-0" />
            <span className="flex-1">{autopilotNote}</span>
            <button
              onClick={() => {
                setAutopilotNote(null);
                setAutopilotStalled(false);
              }}
              className="text-[11px] text-dim hover:text-ink-100"
            >
              {t('Dismiss', 'Descartar')}
            </button>
          </div>
        )}

        {waitingOnHook && (
          <div className="flex items-center gap-2 text-[11px] text-warn bg-warn/10 rounded-lg px-2.5 py-1.5">
            <Loader2 size={12} className="animate-spin shrink-0" />
            <span className="flex-1">
              {t(
                'Waiting on a blocking hook to finish before the next wave. If it is stuck, Unblock cancels it and continues; Stop Run all halts everything.',
                'Esperando a que termine un hook bloqueante antes de la próxima wave. Si se trabó, Unblock lo cancela y sigue; Detener Run all frena todo.'
              )}
            </span>
          </div>
        )}
      </div>

      {/* The tasks sorted by state, beside the one the board is pointed at; the
          connected flow of dependencies opens over the board on demand. */}
      <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-3 p-3">
        <div className="flex-1 min-h-[280px] min-w-0 flex flex-col gap-2">
          {(() => {
            // Who is on each task: the run's own agent, or the one the router will pick.
            const agentOf: Record<string, string | null> = Object.fromEntries(
                    doc.tasks.map((x) => [
                      x.id,
                      views[x.id]?.agent ??
                        routeAgent({ kind: 'task-execute', taskAgent: x.agent, taskText: x.description }, agentsFor(x), selectedAgent).name,
                    ])
                  );
            const board = {
              groups,
              views,
              now,
              selectedId: focusTask?.id ?? null,
              slotsBusy,
              waveReady: (num: number) =>
                doc.tasks.some((x) => x.waveNum === num && !x.done && !runningTaskIds.has(x.id) && canRun(x, doc.tasks)),
              onSelect: (id: string) => {
                if (views[id]?.ask) setAdding(false);
                setPinId(id);
              },
              onInspect: setInspectId,
              onRun: runTask,
              onStop: stopTask,
              onRunWave: runWave,
            };
            return graphOpen ? (
              <div className="flex-1 min-h-0 flex flex-col rounded-xl bg-[rgb(var(--actbar))]">
                <div className="shrink-0 flex items-center gap-2 px-4 pt-3 text-[12.5px] text-[rgb(var(--actbar-ink))]">
                  <b className="font-semibold text-[rgb(var(--actbar-ink-strong))]">{t('Dependencies', 'Dependencias')}</b>
                  <span className="truncate">
                    {t('a line runs from each task to the ones that wait for it', 'una línea va de cada tarea a las que la esperan')}
                  </span>
                  <button
                    autoFocus
                    onClick={() => setGraphOpen(false)}
                    className="ml-auto shrink-0 flex items-center gap-1 h-6 px-2 rounded-md text-[11.5px] font-semibold text-[rgb(var(--actbar-ink-strong))] bg-[rgb(var(--actbar-ink-strong)/0.1)] hover:bg-[rgb(var(--actbar-ink-strong)/0.18)] transition"
                  >
                    <X size={12} /> {t('Back to the board', 'Volver al tablero')}
                  </button>
                </div>
                <div className="flex-1 min-h-0">
                  <TaskFlow {...board} compact />
                </div>
              </div>
            ) : boardView === 'agents' ? (
              <div className="flex-1 min-h-0">
                <AgentBoard
                  {...board}
                  specId={meta.id}
                  agentOf={agentOf}
                  onOpenGraph={() => setGraphOpen(true)}
                  onOpenColumns={() => setBoardView('columns')}
                  onOpenLanes={() => setBoardView('lanes')}
                />
              </div>
            ) : boardView === 'lanes' ? (
              <div className="flex-1 min-h-0">
                <TaskLanes
                  {...board}
                  specId={meta.id}
                  root={root}
                  agentOf={agentOf}
                  onOpenGraph={() => setGraphOpen(true)}
                  onOpenColumns={() => setBoardView('columns')}
                  onOpenAgents={() => setBoardView('agents')}
                />
              </div>
            ) : (
              <div className="flex-1 min-h-0">
                <TaskBoard {...board} onOpenGraph={() => setGraphOpen(true)} onOpenAgents={() => setBoardView('agents')} onOpenLanes={() => setBoardView('lanes')} />
              </div>
            );
          })()}
          {doc.cancelled.length > 0 && (
            <ul
              aria-label={t('Cancelled tasks', 'Tareas canceladas')}
              className="shrink-0 max-h-28 overflow-y-auto rounded-lg bg-card px-3 py-2 space-y-1"
            >
              <li className="text-[11px] uppercase tracking-wider text-faint">
                {t('Cancelled', 'Canceladas')} · {doc.cancelled.length}
              </li>
              {doc.cancelled.map((c) => (
                <li key={c.id} className="flex items-baseline gap-2 text-[12px]">
                  <span className="font-mono text-dim shrink-0">{c.id}</span>
                  <span className="flex-1 min-w-0 truncate text-faint line-through" title={c.description}>
                    {c.description}
                  </span>
                  <button
                    onClick={() => void restoreTaskLine(c.id)}
                    className="shrink-0 text-[11.5px] text-dim hover:text-ink-50 underline-offset-2 hover:underline"
                  >
                    {t('Restore', 'Restaurar')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {adding ? (
          <div className="shrink-0 min-h-0 max-h-[60%] xl:max-h-none xl:w-[clamp(300px,26vw,380px)]">
            <NewTaskForm
              doc={doc}
              nextId={nextTaskId(tasksMd)}
              agents={[...new Set(allAgents.map((a) => a.name))].sort()}
              repoChoices={multi ? repos.map((r) => r.id) : []}
              onAdd={addTaskLine}
              onClose={() => setAdding(false)}
            />
          </div>
        ) : focusTask && (
          <div className="shrink-0 min-h-0 max-h-[45%] xl:max-h-none xl:w-[clamp(300px,26vw,380px)]">
            <TaskFocus
              task={focusTask}
              view={views[focusTask.id]}
              now={now}
              pinned={pinId === focusTask.id && autoFocusId !== focusTask.id}
              slotsBusy={slotsBusy && !runningTaskIds.has(focusTask.id)}
              refining={refiningTaskId === focusTask.id}
              refineMode={refineMode}
              refineFeedback={refineFeedback}
              repoChoices={multi ? repos.map((r) => r.id) : []}
              onSetRepo={(id) => void setRepo(focusTask, id)}
              onReworkStart={() => startRefine(focusTask, 'rework')}
              onCancelTask={() => cancelTaskLine(focusTask)}
              onFollow={() => setPinId(null)}
              onInspect={() => setInspectId(focusTask.id)}
              onRun={() => runTask(focusTask)}
              onStop={() => stopTask(focusTask.id)}
              onRefineStart={() => startRefine(focusTask)}
              onRefineChange={setRefineFeedback}
              onRefineSubmit={() => submitRefine(focusTask)}
              onRefineCancel={cancelRefine}
            />
          </div>
        )}
      </div>

      {inspectId &&
        (() => {
          const t = doc.tasks.find((x) => x.id === inspectId);
          return t ? (
            <TaskInspector task={t} meta={meta} onClose={() => setInspectId(null)} />
          ) : null;
        })()}
    </div>
  );
}

function MoreItem({
  icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-ink-100 hover:bg-ink-50/[0.06] transition disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <span className="mt-0.5 text-faint">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[12.5px]">{label}</span>
        <span className="block text-[11px] text-faint leading-snug mt-0.5">{hint}</span>
      </span>
    </button>
  );
}

/** How a run asks: the one channel the app can answer. */
const WHEN_BLOCKED = `## When you are blocked on a decision
If you cannot go on without a decision that belongs to the user — the spec, the plan and the code do not settle it, and a wrong guess would have to be undone — ask with the **AskUserQuestion** tool: the run pauses, the user answers, and you continue from there.
- Offer 2–4 concrete options with what each one implies, the one you recommend first. The user may answer in their own words instead.
- Never end the run on a question written in your reply: nobody can answer it there.
- Do not ask what you can find out by reading, nor for permission to do the task. A small call you can make yourself, you make.
`;

function buildExecutorSystem(
  meta: SpecMeta,
  specRel: string,
  task: ParsedTask,
  requirementsMd: string,
  planMd: string,
  tasksMd: string,
  repo: WorkspaceRepo | null = null
): string {
  const reqLabel = meta.kind === 'feature' ? 'requirements.md' : 'bugfix.md';
  // Only in a workspace of several repositories: where this task's code lives.
  const repoLine = repo
    ? `\n**Repository**: \`${repo.id}\` — ${repo.path}. This task's code change happens here and nowhere else; the plan writes paths as \`${repo.id}/<path>\`. The other repositories are readable for reference.`
    : '';
  return `You are executing exactly one task from a Spec-Driven Development plan.

**Spec**: ${meta.name} (${meta.kind})
**Task**: ${task.id} — ${task.description}${repoLine}
**Wave**: ${task.waveLabel}${
    task.dependencies.length ? ` (depends on ${task.dependencies.join(', ')})` : ''
  }
**Spec files**: \`${specRel}/${reqLabel}\`, \`${specRel}/plan.md\`, \`${specRel}/tasks.md\`

## Before editing
1. Read the section of \`${specRel}/plan.md\` that covers this task — the outline further down has the line numbers. Do not read the documents whole.
2. Locate the target source files in ${repo ? `the \`${repo.id}\` repository (your working directory)` : 'the workspace'} with Glob / Grep.

## To execute
- Use **Read / Edit / Write / Glob / Grep** (and Bash if enabled) to make the change.
- Make only the minimum change required by this task. Don't touch other tasks.
- When the task is implemented, edit \`${specRel}/tasks.md\` to tick this checkbox:
  - Change \`- [ ] ${task.id}\` to \`- [x] ${task.id}\`.
- In your chat reply, briefly list the files you changed and the outcome.

${WHEN_BLOCKED}
## Keep the plan alive
If the implementation **deviated from \`${specRel}/plan.md\`**, or you had to make a non-obvious
call the plan doesn't cover (a different data shape, an extra file, a rejected approach, a
dependency), record it in the plan so it never drifts from the code:

- Append to \`${specRel}/plan.md\` under \`## Critical Decisions\` — create that section at the
  **end** of the file if it isn't there.
- Format: \`### Critical Decision — ${task.id}: <short title>\`, then one line each for **what**
  you decided, **why**, and **what it affects** (files or later tasks).
- Never rewrite the plan's \`## Tasks\` section, and never edit the plan for a decision the plan
  already made. A task that matched the plan appends nothing.

## Hard rules
- Do not start any other task — only ${task.id}.
- Do not invent behaviors that aren't in the spec.
- Bias to the simplest implementation that satisfies the task.

${taskBrief({ task, specRel, reqLabel, requirementsMd, planMd, tasksMd })}`;
}

/**
 * Rewriting a task that has not been done. The run edits the documents, never
 * the code: what comes back is a task (or several) that can actually be run.
 */
function buildReworkSystem(
  meta: SpecMeta,
  specRel: string,
  task: ParsedTask,
  feedback: string,
  lastError: string | null,
  tasksMd: string,
  repoIds: string[]
): string {
  const reqLabel = meta.kind === 'feature' ? 'requirements.md' : 'bugfix.md';
  const taken = parseTasks(tasksMd).tasks.map((t) => t.id);
  return `You are **changing one task** of a Spec-Driven Development plan before it is executed. The task below cannot be carried out as written, or turned out to be the wrong task. You edit the documents only — **do not write, move or delete any code.**

**Spec**: ${meta.name} (${meta.kind})
**Task to change**: \`${task.raw.trim()}\`
**Wave**: ${task.waveLabel}${task.dependencies.length ? ` (depends on ${task.dependencies.join(', ')})` : ''}
**Spec files**: \`${specRel}/${reqLabel}\`, \`${specRel}/plan.md\`, \`${specRel}/tasks.md\`

## What the user says is wrong
> ${feedback.split('\n').join('\n> ')}
${lastError ? `\n## How its last run ended\n> ${lastError.split('\n').slice(0, 12).join('\n> ')}\n` : ''}
## What to do
1. Read \`${specRel}/tasks.md\` and the part of \`${specRel}/plan.md\` that covers ${task.id}. Look at the code only as far as you need to judge what *can* be done — read, never edit.
2. Rewrite the task in \`${specRel}/tasks.md\` so it is one verifiable change an agent can finish in one run. You may reword it, change its \`@agent\`${repoIds.length ? ', its repository tag' : ''} or its dependencies, **split** it into several tasks, or **replace** it with a different one. Remove it only if the user said the work is not needed.
3. Keep \`${task.id}\` as the id of the task that carries on its intent. New tasks take ids that are not in use (in use: ${taken.join(', ')}). Never renumber or reword another task, never touch a ticked \`[x]\` line, and leave the reworked task unticked.
4. Keep the waves sound: a task goes in a wave after everything it depends on; tasks sharing a wave touch disjoint files. Declare a new dependency in the wave heading or as \`depends on Tn\` in the line.
5. Keep any \`AC-n\` the task cited on whichever task now satisfies it — no acceptance criterion may lose its task.${repoIds.length ? `\n6. Every task names exactly one repository in brackets after its id (\`- [ ] ${task.id} [${repoIds[0]}]: …\`). This workspace has: ${repoIds.join(', ')}.` : ''}
- Then append to \`${specRel}/plan.md\` under \`## Critical Decisions\` (create the section at the **end** if missing): \`### Critical Decision — ${task.id}: <short title>\` with one line each for **what** changed in the task, **why**, and **what it affects**. Never rewrite the plan's \`## Tasks\` section.
- In your reply, show the old line, the new line(s), and say in one sentence what is different.

## Hard rules
- Documents only. No code changes, no commands that change the working tree.
- Change ${task.id} (and what its change forces), nothing else.
- If the feedback contradicts the requirements, ask **one** question with the AskUserQuestion tool before editing.`;
}

function buildRefineSystem(
  meta: SpecMeta,
  specRel: string,
  task: ParsedTask,
  feedback: string,
  requirementsMd: string,
  planMd: string,
  tasksMd: string
): string {
  const reqLabel = meta.kind === 'feature' ? 'requirements.md' : 'bugfix.md';
  return `You are **refining** a task you (or a previous run) already completed.

**Spec**: ${meta.name} (${meta.kind})
**Task**: ${task.id} — ${task.description}
**Wave**: ${task.waveLabel}
**Spec files**: \`${specRel}/${reqLabel}\`, \`${specRel}/plan.md\`, \`${specRel}/tasks.md\`

## User feedback on the previous output
> ${feedback.split('\n').join('\n> ')}

## What to do
1. **Read** the current state of the files you changed for this task. Use Grep/Glob if you need to find them.
2. Make **targeted** adjustments that address the feedback — do not redo unrelated work, do not touch other tasks.
3. If the change requires touching tests or docs, do that too. Bias to the smallest correct delta.
4. Keep \`${specRel}/tasks.md\` in sync: the checkbox for ${task.id} should remain \`[x]\` if the task is still complete after your refinement.
5. If the refinement moved the implementation away from \`${specRel}/plan.md\`, append the decision to that file under \`## Critical Decisions\` (create the section at the end if missing) as \`### Critical Decision — ${task.id}: <short title>\` with what / why / what it affects. Never touch the plan's \`## Tasks\` section.
6. In your chat reply, briefly state what you changed and why, and whether the feedback is now fully addressed.

## Hard rules
- Only refine ${task.id}. Do not start or modify other tasks.
- Do not invent behaviors that aren't in the spec.
- If the feedback is ambiguous or contradicts the spec, ask the user **one** clarifying question with the AskUserQuestion tool before editing.

${taskBrief({ task, specRel, reqLabel, requirementsMd, planMd, tasksMd })}`;
}
