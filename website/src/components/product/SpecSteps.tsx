import { Check, GitBranch, GitCommit, SearchCheck, GitPullRequest, Ticket } from 'lucide-react';

/**
 * The spec's one step row, as the app draws it: done = ✓, current filled,
 * unreached dimmed. `current` is the index of the filled step.
 */
export const STEPS = ['Requirements', 'Clarify', 'Plan', 'Build', 'Ship'] as const;

export function StepRow({ current = 2 }: { current?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {STEPS.map((s, i) => (
        <span key={s} className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium ${
              i < current
                ? 'border border-line bg-bg text-ink-100'
                : i === current
                  ? 'bg-accent text-accent-fg'
                  : 'border border-dashed border-line text-ink-500'
            }`}
          >
            {i < current && <Check size={12} strokeWidth={2.5} />}
            {s}
          </span>
          {i < STEPS.length - 1 && <span className="h-px w-3 bg-line" />}
        </span>
      ))}
    </div>
  );
}

const SHIP = [
  { icon: GitBranch, name: 'Branch', result: 'feat/passwordless-auth, cut from main', state: 'done' },
  { icon: GitCommit, name: 'Commit', result: '14 files · message drafted from summary.md', state: 'done' },
  { icon: SearchCheck, name: 'Code review', result: 'optional · 2 findings, shown under the lines they cite', state: 'done' },
  { icon: GitPullRequest, name: 'Pull request', result: 'Title and body prefilled — targets main', state: 'current' },
  { icon: Ticket, name: 'Tracker', result: 'Link the PR to ACME-207 — previewed before sending', state: 'next' },
] as const;

/** Ship's numbered stepper, in the order you act. One current step, one filled button. */
export function ShipStepper() {
  return (
    <div className="panel">
      <div className="border-b border-line bg-panel px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-500">
        Ship · passwordless-auth
      </div>
      <ol className="divide-y divide-line">
        {SHIP.map((s, i) => (
          <li key={s.name} className={`flex items-start gap-3 px-4 py-3 ${s.state === 'next' ? 'opacity-55' : ''}`}>
            <span
              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                s.state === 'done' ? 'bg-raised text-ink-100' : s.state === 'current' ? 'bg-accent text-accent-fg' : 'border border-line text-ink-500'
              }`}
            >
              {s.state === 'done' ? <Check size={12} strokeWidth={2.5} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <s.icon size={14} strokeWidth={1.75} className="text-ink-400" />
                <span className="text-sm font-semibold text-ink-50">{s.name}</span>
              </div>
              <div className="mt-0.5 text-[13px] text-ink-500">{s.result}</div>
              {s.state === 'current' && (
                <span className="mt-2.5 inline-block rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg">
                  Create pull request
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
