import { useState } from 'react';
import { GitBranch, Ticket, Map, Play, Wrench } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * Home's four jobs, as the app lays them out: one block headed by the branch
 * picker, a tab per job, and exactly one filled button per job. Clickable —
 * each tab says what the job really does.
 */

interface Job {
  id: string;
  icon: LucideIcon;
  tab: string;
  title: string;
  body: string;
  primary: string;
  secondary: string[];
  outcome: string;
}

const JOBS: Job[] = [
  {
    id: 'ticket',
    icon: Ticket,
    tab: 'Create a ticket',
    title: 'File the work before anyone writes code.',
    body: 'Describe it in a sentence. A read-only run drafts the ticket, you edit it, and the app shows the literal tracker call before sending it. Nothing is written to Jira or your tracker until you press the button.',
    primary: 'Create ticket',
    secondary: ['Draft with Claude', 'Show the call'],
    outcome: 'A ticket in your tracker — no spec yet.',
  },
  {
    id: 'plan',
    icon: Map,
    tab: 'Make a plan',
    title: 'From a ticket or a written requirement to an approved plan.',
    body: 'Make the plan drafts the requirements and the plan with no stops, then stops at the plan’s approval bar. Or pick a lighter path: draft only the first document, a hands-off Quick plan, a spec with no run at all, or just Ask.',
    primary: 'Make the plan',
    secondary: ['Create and draft', 'Quick plan', 'Create spec', 'Ask'],
    outcome: 'A spec waiting on one approval: the plan.',
  },
  {
    id: 'run',
    icon: Play,
    tab: 'Run a plan',
    title: 'Hand an approved plan to the agents.',
    body: 'Lists the specs in Build with their task counts and how many agents run at once. Or start From a ticket: if the tracker already carries a plan, it is copied into a linked spec and run without drafting it again.',
    primary: 'Run passwordless-auth',
    secondary: ['From a ticket', 'Agents at once: 3'],
    outcome: 'Build opens and Run all starts on its own.',
  },
  {
    id: 'fix',
    icon: Wrench,
    tab: 'Bugfix / Hotfix',
    title: 'The short path for something broken.',
    body: 'Always a bugfix spec — one bugfix.md instead of requirements — and both documents drafted with no stops, landing on Build. Hotfix first cuts hotfix/<slug> from the branch picked above and records it as the base for the PR.',
    primary: 'Start the fix',
    secondary: ['Hotfix'],
    outcome: 'A drafted fix on Build, on its own branch.',
  },
];

export function JobLauncher() {
  const [active, setActive] = useState('plan');
  const job = JOBS.find((j) => j.id === active)!;
  return (
    <div className="panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-5 py-3 text-sm text-ink-400">
        Work on
        <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 font-mono text-[12.5px] text-ink-50">
          <GitBranch size={13} /> main ▾
        </span>
        <span className="text-xs text-ink-500">— every job asks for its base branch, and whether to pull, before it starts</span>
      </div>
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line px-3">
        {JOBS.map((j) => (
          <button
            key={j.id}
            role="tab"
            aria-selected={j.id === active}
            onClick={() => setActive(j.id)}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
              j.id === active ? 'border-ink-50 text-ink-50' : 'border-transparent text-ink-500 hover:text-ink-50'
            }`}
          >
            <j.icon size={15} strokeWidth={1.75} />
            {j.tab}
          </button>
        ))}
      </div>
      <div className="grid gap-6 p-6 lg:grid-cols-[1.3fr_1fr] lg:gap-10">
        <div>
          <h3 className="text-xl font-semibold tracking-tight text-ink-50">{job.title}</h3>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-400">{job.body}</p>
        </div>
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
          <span className="w-fit rounded-md bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg">{job.primary}</span>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-400">
            {job.secondary.map((s) => (
              <span key={s} className="underline decoration-line underline-offset-4">
                {s}
              </span>
            ))}
          </div>
          <div className="mt-auto border-t border-line pt-3 text-[13px] text-ink-500">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-500">Ends with · </span>
            {job.outcome}
          </div>
        </div>
      </div>
    </div>
  );
}
