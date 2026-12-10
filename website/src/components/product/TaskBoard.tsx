import { useEffect, useState } from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import { STILL } from '../site';

/**
 * Build's board by state, drawn on the activity bar's charcoal the way the app
 * draws it: four columns — Blocked · Ready · Running · Done — and each task one
 * card placed by arithmetic, so a change of state is the card travelling to the
 * next column. The simulation is the real scheduling rule: a task is ready when
 * everything it depends on is done, and at most `CAP` run at once.
 */

interface Task {
  id: string;
  title: string;
  deps: string[];
  agent: string;
  doing: string;
}

const TASKS: Task[] = [
  { id: 'T1', title: 'Token table + index', deps: [], agent: 'database-expert', doing: 'Edit migrations/0042_tokens.sql' },
  { id: 'T2', title: 'Magic-link mailer', deps: [], agent: 'backend-expert', doing: 'Write src/mail/magicLink.ts' },
  { id: 'T3', title: 'Session store', deps: ['T1'], agent: 'backend-expert', doing: 'Run npm test -- session' },
  { id: 'T4', title: 'Callback route', deps: ['T1', 'T2'], agent: 'backend-expert', doing: 'Edit src/routes/callback.ts' },
  { id: 'T5', title: 'Sign-in screen', deps: ['T4'], agent: 'frontend-expert', doing: 'Edit src/pages/SignIn.tsx' },
  { id: 'T6', title: 'Docs: auth flow', deps: ['T4'], agent: 'docs-expert', doing: 'Write docs/auth.md' },
];

const CAP = 2;
type State = 'blocked' | 'ready' | 'running' | 'done';
const COLS: { id: State; label: string }[] = [
  { id: 'blocked', label: 'Blocked' },
  { id: 'ready', label: 'Ready' },
  { id: 'running', label: 'Running' },
  { id: 'done', label: 'Done' },
];

/** One scheduling tick: the oldest running task finishes, then the queue refills. */
function step(prev: Record<string, State>): Record<string, State> {
  const next = { ...prev };
  const running = TASKS.filter((t) => next[t.id] === 'running');
  if (running.length) next[running[0].id] = 'done';
  for (const t of TASKS) {
    if (next[t.id] === 'blocked' && t.deps.every((d) => next[d] === 'done')) next[t.id] = 'ready';
  }
  let slots = CAP - TASKS.filter((t) => next[t.id] === 'running').length;
  for (const t of TASKS) {
    if (slots > 0 && next[t.id] === 'ready') {
      next[t.id] = 'running';
      slots--;
    }
  }
  return next;
}

const initial = (): Record<string, State> =>
  Object.fromEntries(TASKS.map((t) => [t.id, t.deps.length ? 'blocked' : 'ready'])) as Record<string, State>;

export function TaskBoard() {
  const [state, setState] = useState<Record<string, State>>(() => (STILL ? step(step(initial())) : initial()));

  useEffect(() => {
    if (STILL || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setState(step(step(initial())));
      return;
    }
    const id = window.setInterval(() => {
      setState((s) => (TASKS.every((t) => s[t.id] === 'done') ? initial() : step(s)));
    }, 1900);
    return () => window.clearInterval(id);
  }, []);

  const done = TASKS.filter((t) => state[t.id] === 'done').length;

  return (
    <div className="overflow-hidden rounded-xl bg-actbar p-4 text-actbar-ink sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-actbar-strong">passwordless-auth</span>
        <span className="font-mono text-[11px] text-actbar-ink/60">
          {done} / {TASKS.length} done · {CAP} agents at once
        </span>
        <span className="ml-auto rounded-md bg-actbar-strong px-3 py-1.5 text-xs font-semibold text-actbar">Run all</span>
        <span className="rounded-md border border-actbar-line px-3 py-1.5 text-xs text-actbar-ink">Dependencies</span>
      </div>
      <LayoutGroup>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {COLS.map((col) => {
            const tasks = TASKS.filter((t) => state[t.id] === col.id);
            return (
              <div key={col.id} className="min-h-[150px] rounded-lg bg-actbar-raised p-2">
                <div className="mb-2 flex items-center justify-between px-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-actbar-ink/60">
                  <span className="flex items-center gap-1.5">
                    {col.id === 'running' && <span className="h-1.5 w-1.5 animate-pulse2 rounded-full bg-agent-signal" />}
                    {col.label}
                  </span>
                  <span>{tasks.length}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {tasks.map((t) => (
                    <motion.div
                      key={t.id}
                      layoutId={t.id}
                      layout
                      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
                      className={`rounded-md border px-2.5 py-2 ${
                        col.id === 'running' ? 'border-agent-signal/60 bg-actbar' : 'border-actbar-line bg-actbar'
                      }`}
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-[10.5px] text-actbar-ink/60">{t.id}</span>
                        <span className={`text-[12.5px] font-medium ${col.id === 'done' ? 'text-actbar-ink/60' : 'text-actbar-strong'}`}>
                          {t.title}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[10px] text-actbar-ink/55">
                        {col.id === 'running'
                          ? `↳ ${t.doing}`
                          : col.id === 'blocked'
                            ? `waits on ${t.deps.filter((d) => state[d] !== 'done').join(', ')}`
                            : `@${t.agent}`}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </LayoutGroup>
    </div>
  );
}
