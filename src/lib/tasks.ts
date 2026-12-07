export interface ParsedTask {
  id: string;
  description: string;
  done: boolean;
  waveNum: number;
  waveLabel: string;
  dependencies: string[];
  /** optional per-task specialized agent, written as `- [ ] T1 @agent-name: ...` */
  agent?: string;
  /**
   * The repository this task works in, written as `- [ ] T1 [api]: …` — only
   * in a workspace made of several. Parsed out of the line, never part of
   * `description`, so it cannot colour agent routing.
   */
  repo?: string;
  lineIndex: number;
  raw: string;
}

export interface ParsedWave {
  num: number;
  label: string;
  dependencies: string[];
}

export interface ParsedTasksDoc {
  tasks: ParsedTask[];
  waves: ParsedWave[];
  /**
   * Tasks taken out of the work — `- [-] T3: …`. Kept apart on purpose: every
   * consumer of `tasks` (the scheduler, the counts, the briefs) goes on as if
   * the line were not there, and only Build lists them, to restore one.
   */
  cancelled: ParsedTask[];
}

// H2 through H4: `tasksTemplate` writes `## Wave 1`, while a tasks.md derived
// from a plan's `## Tasks` section keeps the plan's `### Wave 1`.
const waveRegex = /^#{2,4}\s*Wave\s+(\d+)\s*(?:\(([^)]*)\))?/i;
// - [ ] T1: description...  or  - [ ] T1 @agent-name: description...
// Tolerates markdown emphasis the model often adds around the id, e.g.
// `- [ ] **T1**: …` or `- [ ] **T1:** …` — the `[*_]*` runs absorb the markers
// so the id, agent, and description still parse cleanly (no manual cleanup).
//
// A multi-repo workspace adds the task's repository in brackets, before or
// after the agent: `- [ ] T1 [api] @backend-expert: …`. It is anchored to the
// id — a `[link]` later in the sentence is description, not a repository.
const taskRegex =
  /^(\s*)-\s*\[(\s|x|X)\]\s*[*_]*\s*(T\d+)\s*[*_]*\s*(?:\[([a-z0-9][a-z0-9._-]*)\]\s*)?(?:@([\w-]+)\s*)?(?:\[([a-z0-9][a-z0-9._-]*)\]\s*)?[*_]*\s*[:.\-]?\s*[*_]*\s*(.*)$/;

// A cancelled task: the same line with `-` in the box. No other parser in the
// app (plan section, zen, tickets, main) accepts that box, so to all of them
// the task is simply gone — it blocks nothing and counts for nothing.
const CANCELLED_BOX = /^(\s*-\s*)\[-\]/;

export function parseTasks(md: string): ParsedTasksDoc {
  const lines = md.split('\n');
  const tasks: ParsedTask[] = [];
  const cancelled: ParsedTask[] = [];
  const waves: ParsedWave[] = [];
  let currentWaveNum = 1;
  let currentLabel = 'Wave 1';
  let currentDeps: string[] = [];
  let currentPerTask: Record<string, string[]> = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const wm = line.match(waveRegex);
    if (wm) {
      currentWaveNum = parseInt(wm[1], 10);
      currentLabel = `Wave ${currentWaveNum}`;
      const parsed = parseWaveDeps(wm[2] ?? '');
      currentDeps = parsed.waveDeps;
      currentPerTask = parsed.perTask;
      waves.push({ num: currentWaveNum, label: currentLabel, dependencies: currentDeps });
      continue;
    }
    const isCancelled = CANCELLED_BOX.test(line);
    const tm = (isCancelled ? line.replace(CANCELLED_BOX, '$1[ ]') : line).match(taskRegex);
    if (tm) {
      const id = tm[3];
      const repo = tm[4] ?? tm[6];
      const agent = tm[5];
      const inline = tm[7];
      // Pick up "(depends on T1, T2)" inside the task line too.
      const inlineDeps = Array.from(inline.matchAll(/depends?\s+on\s+([T0-9,\s]+)/gi)).flatMap(
        (m) => Array.from(m[1].matchAll(/T\d+/g)).map((x) => x[0])
      );
      (isCancelled ? cancelled : tasks).push({
        id,
        // Drop emphasis runs that wrap the whole description (e.g. `**build it**`)
        // so the rendered text is clean; inner emphasis is left untouched.
        description: inline.trim().replace(/^[*_]+/, '').replace(/[*_]+$/, '').trim(),
        done: tm[2].toLowerCase() === 'x',
        waveNum: currentWaveNum,
        waveLabel: currentLabel,
        // Wave-level deps + this task's per-task deps + inline deps, minus any
        // self-reference (a task can never depend on itself — that deadlocks).
        dependencies: dedupe([
          ...currentDeps,
          ...(currentPerTask[id] ?? []),
          ...inlineDeps,
        ]).filter((d) => d !== id),
        agent: agent || undefined,
        repo: repo || undefined,
        lineIndex: i,
        raw: line,
      });
    }
  }

  return { tasks, waves, cancelled };
}

/**
 * Parse a wave header's parenthetical dependency note into wave-level deps and
 * per-task deps. Supports:
 *   "depends on T1, T3"                     -> waveDeps [T1, T3]
 *   "depends on T2; T6 also depends on T4"  -> waveDeps [T2], perTask {T6:[T4]}
 *
 * A clause whose "depends on" has a task **subject** (e.g. "T6 also depends on
 * T4") is a per-task dependency — NOT a wave-level one. Treating it as wave-
 * level would make every task in the wave (and the subject task itself) depend
 * on those ids, which permanently blocks the wave.
 */
function parseWaveDeps(text: string): {
  waveDeps: string[];
  perTask: Record<string, string[]>;
} {
  const waveDeps: string[] = [];
  const perTask: Record<string, string[]> = {};
  if (!text.trim()) return { waveDeps, perTask };

  // Clauses are separated by ';' (or newlines). Each clause is examined for a
  // "depends on" phrase, optionally prefixed by a subject task id.
  for (const clause of text.split(/[;\n]+/)) {
    const c = clause.trim();
    if (!c) continue;
    const m = c.match(/(?:(T\d+)\s+(?:\w+\s+)*?)?depends?\s+on\s+(.+)$/i);
    if (m) {
      const subject = m[1];
      const targets = Array.from(m[2].matchAll(/T\d+/g)).map((x) => x[0]);
      if (!targets.length) continue;
      if (subject) {
        perTask[subject] = dedupe([...(perTask[subject] ?? []), ...targets]);
      } else {
        waveDeps.push(...targets);
      }
    } else {
      // No "depends on" keyword — treat bare ids (e.g. "(T1, T3)") as wave deps.
      waveDeps.push(...Array.from(c.matchAll(/T\d+/g)).map((x) => x[0]));
    }
  }

  return { waveDeps: dedupe(waveDeps), perTask };
}

function dedupe<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

export function isTaskRunnable(task: ParsedTask, allTasks: ParsedTask[]): boolean {
  if (task.done) return false;
  // Wave-level: every task in any wave < this one must be done.
  for (const t of allTasks) {
    if (t.waveNum < task.waveNum && !t.done) return false;
  }
  // Explicit dependencies by ID
  for (const depId of task.dependencies) {
    const dep = allTasks.find((t) => t.id === depId);
    if (dep && !dep.done) return false;
  }
  return true;
}

export function summarize(doc: ParsedTasksDoc): {
  total: number;
  done: number;
  pending: number;
  pctDone: number;
  allDone: boolean;
} {
  const total = doc.tasks.length;
  const done = doc.tasks.filter((t) => t.done).length;
  const pending = total - done;
  return {
    total,
    done,
    pending,
    pctDone: total === 0 ? 0 : Math.round((done / total) * 100),
    allDone: total > 0 && pending === 0,
  };
}

/**
 * Write (or replace) the repository tag of the task on `lineIndex`, leaving
 * everything else on the line as it was. Returns the document unchanged when
 * that line is not a task.
 */
export function setTaskRepo(md: string, lineIndex: number, repoId: string): string {
  const lines = md.split('\n');
  const line = lines[lineIndex];
  if (line === undefined || !taskRegex.test(line)) return md;
  // Drop a tag on either side of the agent, then put the new one right after the id.
  const head = /^(\s*-\s*\[(?:\s|x|X)\]\s*[*_]*\s*T\d+[*_]*)\s*(?:\[[a-z0-9][a-z0-9._-]*\]\s*)?((?:@[\w-]+)?)\s*(?:\[[a-z0-9][a-z0-9._-]*\]\s*)?/;
  lines[lineIndex] = line.replace(head, (_m, id: string, agent: string) => {
    return `${id} [${repoId}]${agent ? ` ${agent}` : ''}`;
  });
  return lines.join('\n');
}

// ---------- editing the list by hand: cancel, restore, add ----------
//
// Deterministic text edits — no Claude run. Each also applies to a plan's
// `## Tasks` section (`inPlanTasks`), so the plan keeps naming the same work.

/** Take an unticked task out of the work. A ticked one is history and stays. */
export function cancelTask(md: string, id: string): string {
  const t = parseTasks(md).tasks.find((x) => x.id === id && !x.done);
  if (!t) return md;
  const lines = md.split('\n');
  lines[t.lineIndex] = lines[t.lineIndex].replace(/^(\s*-\s*)\[\s\]/, '$1[-]');
  return lines.join('\n');
}

/** Put a cancelled task back, unticked. */
export function restoreTask(md: string, id: string): string {
  const t = parseTasks(md).cancelled.find((x) => x.id === id);
  if (!t) return md;
  const lines = md.split('\n');
  lines[t.lineIndex] = lines[t.lineIndex].replace(CANCELLED_BOX, '$1[ ]');
  return lines.join('\n');
}

/** The next free id — cancelled tasks keep theirs, so run records never collide. */
export function nextTaskId(md: string): string {
  const doc = parseTasks(md);
  const max = [...doc.tasks, ...doc.cancelled].reduce((m, t) => Math.max(m, parseInt(t.id.slice(1), 10) || 0), 0);
  return `T${max + 1}`;
}

export interface NewTask {
  description: string;
  /** an existing wave's number, or `'new'` for one after the last */
  wave: number | 'new';
  agent?: string;
  repo?: string;
  dependsOn?: string[];
  /** use this id instead of the next free one — to mirror an edit into the plan */
  id?: string;
}

/** One task line, in the shape every parser reads. */
export function taskLine(id: string, t: Omit<NewTask, 'wave' | 'id'>): string {
  const text = t.description.replace(/\s+/g, ' ').trim();
  const deps = (t.dependsOn ?? []).filter((d) => /^T\d+$/.test(d) && d !== id);
  return (
    `- [ ] ${id}` +
    (t.repo ? ` [${t.repo}]` : '') +
    (t.agent ? ` @${t.agent}` : '') +
    `: ${text}` +
    (deps.length ? ` (depends on ${deps.join(', ')})` : '')
  );
}

/**
 * Add a task at the end of a wave, or in a new wave after the last one.
 * Returns `null` when the wave asked for is not in the document.
 */
export function addTask(md: string, input: NewTask): { md: string; id: string; wave: number } | null {
  const id = input.id ?? nextTaskId(md);
  const line = taskLine(id, input);
  const lines = md.split('\n');
  const heads = lines
    .map((l, i) => ({ i, m: l.match(waveRegex), hashes: l.match(/^#+/)?.[0] ?? '##' }))
    .filter((h) => h.m)
    .map((h) => ({ i: h.i, num: parseInt(h.m![1], 10), hashes: h.hashes }));

  if (input.wave === 'new' || heads.length === 0) {
    const num = heads.length ? Math.max(...heads.map((h) => h.num)) + 1 : 1;
    const hashes = heads[heads.length - 1]?.hashes ?? '##';
    const body = md.replace(/\s+$/, '');
    return { md: `${body}${body ? '\n\n' : ''}${hashes} Wave ${num}\n${line}\n`, id, wave: num };
  }

  const at = heads.findIndex((h) => h.num === input.wave);
  if (at === -1) return null;
  // The wave's block runs to the next heading of any kind (or the end).
  let end = lines.length;
  for (let i = heads[at].i + 1; i < lines.length; i++) {
    if (/^#{1,6}\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  // After its last list item (indented continuation lines included), else under the heading.
  let after = heads[at].i;
  for (let i = heads[at].i + 1; i < end; i++) if (lines[i].trim()) after = i;
  lines.splice(after + 1, 0, line);
  return { md: lines.join('\n'), id, wave: heads[at].num };
}

/**
 * Apply a task-list edit to a plan's `## Tasks` section only, leaving the rest
 * of the plan byte-for-byte. Returns the plan unchanged when it has no such
 * section or the edit does not apply there.
 */
export function inPlanTasks(planMd: string, edit: (section: string) => string | null): string {
  const lines = planMd.split('\n');
  const start = lines.findIndex((l) => /^##\s+tasks\b/i.test(l.trim()));
  if (start === -1) return planMd;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const section = lines.slice(start + 1, end).join('\n');
  const next = edit(section);
  if (next === null || next === section) return planMd;
  // Keep the blank line that separated the section from the next heading.
  const tail = end < lines.length && !/\n\s*$/.test(next) ? '\n' : '';
  return [...lines.slice(0, start + 1), next + tail, ...lines.slice(end)].join('\n');
}
