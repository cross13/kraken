import {
  Files,
  Search,
  GitCompare,
  ListTree,
  Home,
  FileText,
  Activity,
  Library,
  GraduationCap,
  Play,
  GitBranch,
  BookOpen,
  MessageSquare,
  Command,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { OctoMark } from '../Octo';

/**
 * The IDE shell, drawn from the app's own tokens — a diagram, not a
 * screenshot. Command bar → activity bar (three captioned groups, a label under
 * every icon) → side bar → editor area with its tabs → status bar. The editor
 * area shows Home: four jobs over the board.
 */

type Item = { icon: LucideIcon; label: string; on?: boolean };

const SIDE: Item[] = [
  { icon: Files, label: 'Explorer' },
  { icon: Search, label: 'Search' },
  { icon: GitCompare, label: 'Changes' },
  { icon: ListTree, label: 'Specs', on: true },
];
const PAGES: Item[] = [
  { icon: Home, label: 'Home', on: true },
  { icon: FileText, label: 'Spec' },
  { icon: Activity, label: 'Activity' },
  { icon: Library, label: 'Library' },
  { icon: GraduationCap, label: 'Learn' },
];

function ActItem({ icon: Icon, label, on }: Item) {
  return (
    <div className="relative flex flex-col items-center gap-1 py-1">
      {on && <span className="absolute left-0 top-1.5 h-6 w-[2px] rounded-full bg-agent-signal" />}
      <Icon size={14} strokeWidth={1.75} className={on ? 'text-actbar-strong' : 'text-actbar-ink/70'} />
      <span className={`text-[8px] leading-none ${on ? 'text-actbar-strong' : 'text-actbar-ink/70'}`}>{label}</span>
    </div>
  );
}

function Caption({ children }: { children: string }) {
  return <div className="px-1 pt-2 text-center font-mono text-[6.5px] uppercase tracking-[0.12em] text-actbar-ink/40">{children}</div>;
}

const SPECS = [
  { name: 'passwordless-auth', phase: 'Build', state: 'run' },
  { name: 'thumbnail-cache-miss', phase: 'Plan', state: 'wait' },
  { name: 'export-csv', phase: 'Requirements', state: 'idle' },
] as const;

const COLS = [
  { name: 'Requirements', tone: 'idle', cards: ['export-csv · not drafted yet'] },
  { name: 'Plan', tone: 'wait', cards: ['thumbnail-cache-miss · approve the plan'] },
  { name: 'Build', tone: 'run', cards: ['passwordless-auth · 3 of 7 tasks'] },
] as const;

export function AppShell() {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-rail shadow-card" aria-label="Diagram of the 0ct0 window">
      {/* command bar */}
      <div className="flex items-center gap-2 border-b border-line bg-bg px-3 py-2">
        <span className="flex gap-1">
          <i className="h-2 w-2 rounded-full bg-line" />
          <i className="h-2 w-2 rounded-full bg-line" />
          <i className="h-2 w-2 rounded-full bg-line" />
        </span>
        <span className="ml-2 text-[10.5px] font-semibold text-ink-50">acme-web</span>
        <span className="mx-auto flex w-[44%] items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-ink-500">
          <Command size={10} /> Search or jump to…
          <span className="ml-auto font-mono text-[9px]">⌘K</span>
        </span>
        <span className="flex items-center gap-1 rounded-full bg-agent-tint px-2 py-0.5 text-[9.5px] font-medium text-agent-text">
          <span className="h-1.5 w-1.5 animate-pulse2 rounded-full bg-agent" /> 2 running
        </span>
        <span className="hidden items-center gap-1 text-[9.5px] text-ink-400 sm:flex">
          <BookOpen size={10} /> Guides
        </span>
        <span className="hidden items-center gap-1 text-[9.5px] text-ink-400 sm:flex">
          <MessageSquare size={10} /> Assistant
        </span>
      </div>

      <div className="flex h-[420px]">
        {/* activity bar */}
        <div className="flex w-[52px] shrink-0 flex-col bg-actbar py-1.5">
          <div className="mb-1 grid place-items-center py-1">
            <OctoMark className="h-[18px] w-[18px]" />
          </div>
          <Caption>Side bar</Caption>
          {SIDE.map((i) => (
            <ActItem key={i.label} {...i} />
          ))}
          <Caption>Pages</Caption>
          {PAGES.map((i) => (
            <ActItem key={i.label} {...i} />
          ))}
          <div className="mt-auto">
            <ActItem icon={Play} label="Runs" />
          </div>
        </div>

        {/* side bar */}
        <div className="hidden w-[150px] shrink-0 flex-col border-r border-line bg-panel md:flex">
          <div className="px-3 pb-1.5 pt-2.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-ink-500">Specs</div>
          {SPECS.map((s) => (
            <div key={s.name} className="flex items-center gap-1.5 px-3 py-1.5">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  s.state === 'run' ? 'animate-pulse2 bg-good' : s.state === 'wait' ? 'bg-agent' : 'bg-ink-600'
                }`}
              />
              <span className="truncate text-[10px] text-ink-200">{s.name}</span>
            </div>
          ))}
        </div>

        {/* editor area */}
        <div className="flex min-w-0 flex-1 flex-col p-2">
          <div className="flex items-end gap-0.5 px-1">
            <span className="rounded-t-md border border-b-0 border-line bg-bg px-2.5 py-1 text-[9.5px] font-medium text-ink-50">Home</span>
            <span className="px-2.5 py-1 font-mono text-[9.5px] text-ink-500">auth.ts</span>
            <span className="px-2.5 py-1 font-mono text-[9.5px] text-ink-500">Δ session.ts</span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-bg p-3">
            {/* job launcher */}
            <div className="flex items-center gap-1.5 text-[9.5px] text-ink-400">
              Work on
              <span className="flex items-center gap-1 rounded border border-line px-1.5 py-0.5 font-mono text-ink-100">
                <GitBranch size={9} /> main ▾
              </span>
            </div>
            <div className="mt-2 flex gap-3 border-b border-line text-[10px]">
              {['Create a ticket', 'Make a plan', 'Run a plan', 'Bugfix / Hotfix'].map((t, i) => (
                <span key={t} className={`pb-1.5 ${i === 1 ? 'border-b-2 border-ink-50 font-semibold text-ink-50' : 'text-ink-500'}`}>
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-2.5 flex gap-2.5">
              <div className="flex-1 rounded-md border border-line bg-panel p-2 text-[9.5px] leading-relaxed text-ink-400">
                Users sign in with a magic link sent by email; the link expires after 15 minutes…
              </div>
              <div className="flex shrink-0 flex-col justify-end">
                <span className="rounded-md bg-accent px-2.5 py-1.5 text-[9.5px] font-semibold text-accent-fg">Make the plan</span>
              </div>
            </div>
            {/* board */}
            <div className="mt-3 grid grid-cols-[1.1fr_1fr_1fr_1fr] gap-2">
              <div>
                <div className="mb-1 border-t-2 border-ink-600 pt-1 font-mono text-[7.5px] uppercase tracking-[0.12em] text-ink-500">Inbox</div>
                {['ACME-212 · CSV export', 'ACME-219 · Rate limits'].map((c) => (
                  <div key={c} className="mb-1 rounded border border-line px-1.5 py-1 text-[8.5px] text-ink-200">
                    {c}
                    <div className="mt-0.5 flex gap-1 text-[7.5px] text-ink-500">
                      <span className="rounded border border-line px-1">Plan</span>
                      <span className="rounded border border-line px-1">Quick plan</span>
                    </div>
                  </div>
                ))}
              </div>
              {COLS.map((c) => (
                <div key={c.name}>
                  <div
                    className={`mb-1 border-t-2 pt-1 font-mono text-[7.5px] uppercase tracking-[0.12em] ${
                      c.tone === 'run' ? 'border-good text-good' : c.tone === 'wait' ? 'border-agent text-agent-text' : 'border-line text-ink-500'
                    }`}
                  >
                    {c.name}
                  </div>
                  {c.cards.map((card) => (
                    <div key={card} className="rounded border border-line px-1.5 py-1 text-[8.5px] leading-snug text-ink-200">
                      {card}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* status bar */}
      <div className="flex items-center gap-3 border-t border-line bg-bg px-3 py-1 font-mono text-[9px] text-ink-500">
        <span className="flex items-center gap-1 text-ink-200">
          <GitBranch size={9} /> feat/passwordless-auth
        </span>
        <span>CLI · sonnet</span>
        <span className="ml-auto">2 / 3 task slots</span>
      </div>
    </div>
  );
}
