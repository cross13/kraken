import {
  FileText,
  HelpCircle,
  Map,
  ListChecks,
  GitPullRequest,
  Terminal,
  Bot,
  Sparkles,
  Webhook,
  Compass,
  Ticket,
  MonitorSmartphone,
  ShieldCheck,
  Cpu,
  Boxes,
  SearchCheck,
  History,
  Layers,
  GitCompare,
  PanelsTopLeft,
  Command,
  BookOpen,
  Gauge,
  Undo2,
  Workflow,
  Pencil,
  Languages,
  GraduationCap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
  tone?: 'accent' | 'agent';
}

export interface FeatureGroup {
  id: string;
  eyebrow: string;
  title: string;
  blurb: string;
  items: Feature[];
}

/** The short grid on the home page — the six things that decide whether you care. */
export const HIGHLIGHTS: Feature[] = [
  {
    icon: Ticket,
    title: 'A ticket is the way in',
    body: 'The inbox lists the open tickets of every tracker you connect. Plan one with a click: the ticket becomes the spec’s brief, and the link back is written at creation — nothing to reconcile later.',
  },
  {
    icon: HelpCircle,
    title: 'It asks before it guesses',
    body: 'A plan run that hits an unsettled decision writes the question down and stops. Clarify turns each one into a card with pre-loaded options you answer with one click — then the plan drafts.',
    tone: 'agent',
  },
  {
    icon: Boxes,
    title: 'A board of parallel agents',
    body: 'Build is a board by state — Blocked · Ready · Running · Done. Each task routes to the agent that fits it, runs as its own Claude process, and shows the last line of what it is doing.',
  },
  {
    icon: Undo2,
    title: 'Every run is undoable',
    body: 'Each writing run takes a checkpoint first, in a private git ref, without moving anything you can see. Restoring touches only the files the runs wrote since.',
  },
  {
    icon: Gauge,
    title: 'You can see the context',
    body: 'Activity › Context shows what every run carries before its prompt — the CLI’s own load, steering, the agent, the skills — against what the runs measured, with advice on where to cut.',
  },
  {
    icon: GitPullRequest,
    title: 'It ends in a pull request',
    body: 'When the last task lands, Ship opens on its own: a branch of the spec’s own, a commit, an optional code review, the PR, and the tracker updated — each previewed before it is sent.',
  },
];

export const GROUPS: FeatureGroup[] = [
  {
    id: 'shell',
    eyebrow: 'The shell',
    title: 'An IDE, not a chat window',
    blurb:
      'Command bar, activity bar, side bar, editor tabs, status bar. The spec is one pinned tab beside your files and diffs; the runs, the terminal and the history live in a panel underneath.',
    items: [
      {
        icon: PanelsTopLeft,
        title: 'Home: four jobs over a board',
        body: 'Create a ticket · Make a plan · Run a plan · Bugfix / Hotfix — one block headed by the branch you work on, one filled button per job. Under it, the ticket inbox beside three phase columns, coloured by what is in them.',
      },
      {
        icon: GitCompare,
        title: 'Files and diffs are tabs',
        body: 'Explorer, git-grep Search, Changes and Specs in the side bar. A diff tab shows one file against HEAD, split or unified, with Revert hunk confirmed in place and the last code review’s findings under the lines they cite.',
      },
      {
        icon: History,
        title: 'Changes, grouped by task',
        body: 'Each changed file sits under the run that last wrote it, with Edited by hand last. Stage with a checkbox and commit in place — the diff tab names the task that wrote the file too.',
      },
      {
        icon: Command,
        title: 'Everything is one ⌘K away',
        body: 'Files, specs, screens, commands and guides from one palette. Every control carries words; shortcuts are printed where the action lives.',
      },
      {
        icon: Terminal,
        title: 'A panel that keeps running',
        body: 'Runs · Terminal · History under the editor, always mounted. Terminals are real PTYs — your shell or the claude CLI — so permission prompts and slash commands work as in your terminal.',
      },
      {
        icon: Languages,
        title: 'English and Spanish',
        body: 'The interface and the guides in both languages. Nothing sent to Claude or written to disk is ever translated, and every irreversible action confirms in place — there is no browser dialog left.',
      },
    ],
  },
  {
    id: 'loop',
    eyebrow: 'The loop',
    title: 'Five steps, two gates',
    blurb:
      'Requirements · Clarify · Plan · Build · Ship. Each step produces a document the next one reads, and you are required in two places. Everything else can move by itself — or by hand, when you say so.',
    items: [
      {
        icon: FileText,
        title: 'Requirements',
        body: 'User stories with EARS-form acceptance criteria. Review groups each criterion under the story it answers, flags untestable wording, and lists the stories nothing covers. A bugfix spec writes one bugfix.md instead.',
      },
      {
        icon: HelpCircle,
        title: 'Clarify',
        body: 'Only when there are open questions. Every question is a card with options — 1–9 from the keyboard, Other… for free text, Ask Claude to pick one. Applying writes ## Resolved Decisions and drafts the plan.',
        tone: 'agent',
      },
      {
        icon: Map,
        title: 'Plan',
        body: 'Diagram → affected files → changes by area with literal contracts → waves. Review puts the criteria beside it: pick one and the sections, tasks and files that satisfy it light up.',
      },
      {
        icon: ListChecks,
        title: 'Build',
        body: 'A board sorted by state, with the dependency flow one click away. Run all is autopilot; a failed task leads Ready with its error and Retry. Change the task rewrites its line and records why.',
      },
      {
        icon: GitPullRequest,
        title: 'Ship',
        body: 'A numbered stepper in the order you act: Branch → Commit → Code review → Pull request → Tracker. On a shared branch it asks for one of the spec’s own first, and records the base the PR targets.',
      },
      {
        icon: Pencil,
        title: 'By hand, when you need it',
        body: 'Move a spec to any step from its ⋯ menu — no document rewritten, no run started. Add a task to a wave, cancel one, restore it; each edit is mirrored into the plan’s ## Tasks.',
      },
    ],
  },
  {
    id: 'trust',
    eyebrow: 'Trust',
    title: 'Nothing happens behind your back',
    blurb:
      'The plan never drifts from the code, every write to an outside service is shown before it is sent, and every change an agent makes can be taken back.',
    items: [
      {
        icon: Undo2,
        title: 'Checkpoints',
        body: 'refs/octo/checkpoints/<runId>, built in a temporary index so your working tree and staging area never move. Restore from the Assistant or the run viewer.',
      },
      {
        icon: Workflow,
        title: 'Critical Decisions',
        body: 'A task that deviates from the plan appends a Critical Decision to plan.md. Check spec against the code runs a drift audit when you want to be sure.',
      },
      {
        icon: SearchCheck,
        title: 'Code review, read-only',
        body: 'Review the spec’s branch before the PR, or any open pull request checked out into a private worktree — your branch is never touched. Posting back only ever sends a COMMENT, shown first.',
      },
      {
        icon: ShieldCheck,
        title: 'Format check',
        body: 'The parsers the app relies on, run as a deterministic check above the gate bar: mechanical findings get Fix with Claude, the rest are left to your judgement.',
      },
      {
        icon: Ticket,
        title: 'Tracker writes are previewed',
        body: 'Every write to Jira or another MCP tracker is a plain action shown before it is sent. What is pending is derived from spec state, so nothing is lost to a closed app and nothing is sent twice.',
        tone: 'agent',
      },
      {
        icon: BookOpen,
        title: 'Zen, for reading',
        body: 'A full-window reading mode: one column, a contents spine that follows the scroll, every id in the left gutter, and Approve at the end of the document instead of in permanent chrome.',
      },
    ],
  },
  {
    id: 'setup',
    eyebrow: 'Your setup',
    title: 'It reads the Claude Code you already have',
    blurb:
      'Agents and skills come from .claude/agents and .claude/skills, workspace and global, in Claude Code’s own format and precedence. Octo’s defaults install beside them and upgrade only what you never edited.',
    items: [
      {
        icon: Bot,
        title: 'Content-aware agent routing',
        body: 'Per-task @agent beats a chat override beats the best-matching installed agent, scored on its name and description. The spec’s briefing aside shows which agent the step will use, and why.',
      },
      {
        icon: Sparkles,
        title: 'Skills are injected, not labelled',
        body: 'The full SKILL.md body is prepended to the run: the SDD skill that frames the step, the format skill that carries the shape the parsers demand, and a confident domain match on task runs.',
      },
      {
        icon: Compass,
        title: 'Steering',
        body: 'Markdown in .octo/steering with inclusion modes — always, fileMatch, manual, auto — composed into every run, chat, task and hook alike. Pin a doc to force it in.',
      },
      {
        icon: Webhook,
        title: 'Event-driven hooks',
        body: 'JSON in .octo/hooks fires a run on app events — spec advanced, file saved, task or wave complete. Autopilot waits for blocking hooks between waves.',
      },
      {
        icon: Layers,
        title: 'Multi-repo workspaces',
        body: 'One folder, several repositories. Each task names its repository and runs inside it with the others in reach; Ship repeats per touched repository and links the pull requests to each other.',
      },
      {
        icon: GraduationCap,
        title: 'Learn and Quick Start',
        body: 'Quick Start is the setup checklist, verified against real state. Learn asks what you want to work on and lays out a path of guides with the action for each step.',
      },
    ],
  },
  {
    id: 'engine',
    eyebrow: 'The engine',
    title: 'Two interchangeable backends',
    blurb:
      'Pick one in Settings; everything user-visible flows through the same event stream either way, so nothing behaves differently because of which one is on.',
    items: [
      {
        icon: Terminal,
        title: 'Local Claude CLI — the default',
        body: 'Runs claude in your workspace so it reads your code and CLAUDE.md. Free if you already pay for Pro or Max. A run loads only the tools it can use — about a third of the fixed context — and chat turns continue one CLI session.',
      },
      {
        icon: Cpu,
        title: 'Anthropic API',
        body: 'The SDK’s streaming API with your own key, encrypted into your OS keychain through Electron safeStorage. A key also unlocks verified model discovery.',
      },
      {
        icon: Boxes,
        title: 'Prompts point, they do not paste',
        body: 'A task run gets its criteria, its plan lines and outlines with line numbers — not the three documents. Short one-shot runs (summaries, PR text, ticket drafts) use a smaller model.',
      },
      {
        icon: Gauge,
        title: 'Models are discovered',
        body: 'The list merges the Models API with the ids in your local Claude Code config, falling back to a bundled catalog — and each entry says where it came from.',
      },
    ],
  },
  {
    id: 'scale',
    eyebrow: 'At scale',
    title: 'Many runs, one place to watch them',
    blurb:
      'Chat, drafting, audits, reviews and tasks all register in one run registry, so the count in the command bar is the truth about what is in flight.',
    items: [
      {
        icon: Boxes,
        title: 'Waves and autopilot',
        body: 'Tasks run concurrently under one cap you set. Run all executes every wave to the end and waits for blocking hooks between them; failures are isolated to their task.',
      },
      {
        icon: History,
        title: 'Analytics per spec',
        body: 'Every run records its tokens, cost and peak context. Activity › Analytics draws them per spec, and the run log is a local SQLite database beside the specs on disk.',
      },
      {
        icon: MonitorSmartphone,
        title: 'The Travel Display',
        body: 'An optional second window for an ultrawide bar display, where every run in flight is a Mochi: its zone is the spec, its leash is what it waits on, and the light behind its visor is the status.',
      },
    ],
  },
];
