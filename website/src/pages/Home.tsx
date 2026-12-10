import { Link } from 'react-router-dom';
import { ArrowRight, Terminal, Cpu, Github, Undo2 } from 'lucide-react';
import { Button } from '../components/Button';
import { Section, SectionHeading, Reveal, Panel, Dot } from '../components/ui';
import { FeatureCard } from '../components/FeatureCard';
import { Wordmark } from '../components/Octo';
import { SddFlow } from '../components/flow/SddFlow';
import { AppShell } from '../components/product/AppShell';
import { JobLauncher } from '../components/product/JobLauncher';
import { TaskBoard } from '../components/product/TaskBoard';
import { ShipStepper, StepRow } from '../components/product/SpecSteps';
import { HIGHLIGHTS } from '../content/features';
import { GITHUB_URL } from '../components/site';

const CLARIFY = [
  { q: 'Where do magic-link tokens live?', options: ['Postgres table', 'Redis with TTL', 'Signed JWT, stateless'], pick: 0 },
  { q: 'What happens to existing password sessions?', options: ['Keep them', 'Expire on deploy'], pick: -1 },
];

export function Home() {
  return (
    <>
      {/* ── hero ─────────────────────────────────────────────────── */}
      <Section className="pt-16 pb-16 sm:pt-24">
        <div className="flex flex-col items-start gap-7">
          <Reveal>
            <Wordmark size="hero" />
          </Reveal>
          <Reveal delay={0.05} className="max-w-4xl">
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.035em] text-ink-50 sm:text-[3.4rem]">
              From a ticket to a pull request, <span className="text-ink-500">with Claude doing the typing.</span>
            </h1>
          </Reveal>
          <Reveal delay={0.1} className="max-w-2xl">
            <p className="text-[17px] leading-relaxed text-ink-400">
              0ct0 is a desktop IDE for spec-driven development. Pick a ticket, settle the open
              decisions, approve a plan — then watch a board of agents build it in parallel, review
              the diff, and ship the PR. It runs the Claude CLI you already have, with your agents,
              your skills and your <code className="font-mono text-[15px] text-ink-100">CLAUDE.md</code>.
            </p>
          </Reveal>
          <Reveal delay={0.15}>
            <div className="flex flex-wrap items-center gap-3">
              <Button to="/download">
                Get started <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
              </Button>
              <Button to="/workflow" variant="ghost">
                See the loop
              </Button>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-2 py-2.5 text-sm font-medium text-ink-400 transition-colors hover:text-ink-50"
              >
                <Github size={15} /> Source
              </a>
            </div>
          </Reveal>
        </div>
        <Reveal delay={0.2} className="mt-14">
          <AppShell />
          <p className="mt-3 font-mono text-[11px] text-ink-500">
            Diagram of the window, drawn from the app’s own tokens · macOS · Windows · Linux · pre-1.0
          </p>
        </Reveal>
      </Section>

      {/* ── four jobs ───────────────────────────────────────────── */}
      <Section className="py-16">
        <Reveal>
          <SectionHeading
            eyebrow="Home"
            title={<>Four jobs. One place work starts.</>}
            blurb="Home is not a dashboard to admire. It is the four things you come to do, each with exactly one filled button — over a board that says where you are needed before you read a card."
          />
        </Reveal>
        <Reveal delay={0.1} className="mt-10">
          <JobLauncher />
        </Reveal>
      </Section>

      {/* ── the loop ─────────────────────────────────────────────── */}
      <Section className="py-16">
        <Reveal>
          <SectionHeading
            eyebrow="The loop"
            title={<>Five steps. You are needed in two.</>}
            blurb="Every spec carries the same step row. Each step writes a document the next one reads — markdown in .octo/specs/<id>/, next to your code, readable without the app open."
          />
        </Reveal>
        <Reveal delay={0.08} className="mt-8">
          <StepRow current={2} />
        </Reveal>
        <Reveal delay={0.1} className="mt-6">
          <Panel label="requirements → clarify → plan → build → ship">
            <SddFlow />
          </Panel>
        </Reveal>
        <Reveal delay={0.15} className="mt-4">
          <div className="flex flex-wrap items-center gap-x-7 gap-y-2 text-sm text-ink-500">
            <span className="inline-flex items-center gap-2">
              <Dot /> Ink: the machine does this.
            </span>
            <span className="inline-flex items-center gap-2">
              <Dot tone="agent" /> Orange: it waits on you.
            </span>
            <span>One accent, one meaning — here and in the app.</span>
          </div>
        </Reveal>
      </Section>

      {/* ── clarify ─────────────────────────────────────────────── */}
      <Section className="py-16">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <Reveal>
            <SectionHeading
              eyebrow="Clarify"
              tone="agent"
              title={<>It stops and asks instead of guessing.</>}
              blurb="Approving the requirements looks for unsettled decisions first. Each becomes a card with options already filled in — answer with one click, or a number key, or let Claude pick. Applying them writes ## Resolved Decisions and drafts the plan. A plan run that hits a new one writes it down and stops."
            />
          </Reveal>
          <Reveal delay={0.1}>
            <div className="flex flex-col gap-3">
              {CLARIFY.map((c, ci) => (
                <div key={c.q} className="rounded-xl border border-line bg-bg p-4">
                  <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.12em] text-agent-text">
                    <span className="h-1.5 w-1.5 rounded-full bg-agent" /> Open question {ci + 1}
                  </div>
                  <div className="mt-1.5 text-[15px] font-semibold text-ink-50">{c.q}</div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.options.map((o, i) => (
                      <span
                        key={o}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] ${
                          i === c.pick ? 'border-ink-50 bg-accent text-accent-fg' : 'border-line text-ink-200'
                        }`}
                      >
                        <span className="font-mono text-[10.5px] opacity-60">{i + 1}</span> {o}
                      </span>
                    ))}
                    <span className="rounded-full border border-dashed border-line px-3 py-1 text-[13px] text-ink-500">Other…</span>
                    <span className="rounded-full px-2 py-1 text-[13px] text-ink-500 underline decoration-line underline-offset-4">
                      Ask Claude
                    </span>
                  </div>
                </div>
              ))}
              <span className="w-fit rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg">
                Apply 1 decision and draft the plan
              </span>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ── build ───────────────────────────────────────────────── */}
      <Section className="py-16">
        <Reveal>
          <SectionHeading
            eyebrow="Build"
            title={<>A board of agents, sorted by state.</>}
            blurb="Each task is a card that travels Blocked → Ready → Running → Done as the scheduler moves it. It routes to the agent that fits — your frontend agent for the screen, your database agent for the migration — runs as its own Claude process, and shows the last line of what it is doing. Dependencies opens the connected flow, one column per wave."
          />
        </Reveal>
        <Reveal delay={0.1} className="mt-10">
          <TaskBoard />
        </Reveal>
        <Reveal delay={0.15} className="mt-4">
          <div className="flex items-start gap-3 rounded-xl border border-line bg-bg p-4 text-sm leading-relaxed text-ink-400">
            <Undo2 size={16} className="mt-0.5 shrink-0 text-ink-50" />
            <span>
              <b className="font-semibold text-ink-50">Every writing run takes a checkpoint first</b> — a
              private git ref built in a temporary index, so nothing you can see moves. Restore it from
              the Assistant or the run viewer, and only the files runs wrote since are touched.
            </span>
          </div>
        </Reveal>
      </Section>

      {/* ── ship ────────────────────────────────────────────────── */}
      <Section className="py-16">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <Reveal>
            <SectionHeading
              eyebrow="Ship"
              title={<>The last task lands. Ship opens.</>}
              blurb="The spec advances on its own and the summary writes itself. Then a numbered stepper in the order you act, one current step, one filled button. On a shared branch it asks for one of the spec’s own first. The review is advisory; every tracker write is shown before it is sent."
            />
            <div className="mt-6">
              <Button to="/features" variant="ghost">
                All capabilities <ArrowRight size={15} />
              </Button>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <ShipStepper />
          </Reveal>
        </div>
      </Section>

      {/* ── highlights ───────────────────────────────────────────── */}
      <Section className="py-16">
        <Reveal>
          <SectionHeading eyebrow="Why this one" title={<>Six things that are actually different.</>} />
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HIGHLIGHTS.map((f, i) => (
            <Reveal key={f.title} delay={0.04 * i} className="h-full">
              <FeatureCard {...f} />
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ── backends ─────────────────────────────────────────────── */}
      <Section className="py-16">
        <Reveal>
          <SectionHeading
            eyebrow="The engine"
            title={<>Bring your own Claude.</>}
            blurb="Two backends, switchable at runtime, behaviourally interchangeable. Everything you see flows through the same event stream either way."
          />
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <Reveal delay={0.05} className="h-full min-w-0">
            <div className="card h-full p-6">
              <div className="flex items-center gap-2.5 text-ink-50">
                <Terminal size={18} strokeWidth={1.75} />
                <h3 className="text-base font-semibold">Local Claude CLI</h3>
                <span className="chip ml-auto">default</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-400">
                Runs in your workspace so Claude reads your code and your project instructions. Free if
                you already pay for Claude Pro or Max. Each run loads only the tools it can use, and a
                chat thread continues one CLI session.
              </p>
              <pre className="mt-4 overflow-x-auto rounded-md border border-line bg-panel p-4 font-mono text-[12.5px] leading-relaxed text-ink-200">
                <code>
                  <span className="text-ink-500">$</span> npm install -g @anthropic-ai/claude-code{'\n'}
                  <span className="text-ink-500">$</span> claude{'  '}
                  <span className="text-ink-500"># log in once</span>
                </code>
              </pre>
            </div>
          </Reveal>
          <Reveal delay={0.1} className="h-full min-w-0">
            <div className="card h-full p-6">
              <div className="flex items-center gap-2.5 text-ink-50">
                <Cpu size={18} strokeWidth={1.75} />
                <h3 className="text-base font-semibold">Anthropic API</h3>
                <span className="chip ml-auto">per token</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-400">
                Paste a key into Library › Settings › Connection — it is checked on save, encrypted
                with Electron <code className="font-mono text-[13px] text-ink-100">safeStorage</code> into
                your OS keychain, and only ever sent to{' '}
                <code className="font-mono text-[13px] text-ink-100">api.anthropic.com</code>.
              </p>
              <p className="mt-4 rounded-md border border-line bg-panel p-4 text-[13px] leading-relaxed text-ink-500">
                A key also unlocks verified model discovery: the list is merged from the Models API and
                your local CLI config, and each entry shows which.
              </p>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ── cta ──────────────────────────────────────────────────── */}
      <Section className="py-16">
        <Reveal>
          <div className="rounded-2xl bg-actbar p-10 sm:p-14">
            <div className="flex max-w-2xl flex-col gap-5">
              <span className="inline-flex w-fit items-center gap-2 rounded-full border border-actbar-line px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-actbar-ink">
                <span className="h-1.5 w-1.5 rounded-full bg-agent-signal" /> Pre-1.0
              </span>
              <h2 className="text-3xl font-semibold leading-tight tracking-[-0.025em] text-actbar-strong sm:text-4xl">
                Open a repo. Pick a ticket. Approve one plan.
              </h2>
              <p className="text-[17px] leading-relaxed text-actbar-ink">
                No account, no service, no upload. It runs on your machine against the Claude you
                already pay for — and Quick Start checks every step of the setup against real state.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Link
                  to="/download"
                  className="inline-flex items-center gap-2 rounded-md bg-actbar-strong px-4 py-2.5 text-sm font-semibold text-actbar transition-opacity hover:opacity-90"
                >
                  Install <ArrowRight size={16} />
                </Link>
                <Link
                  to="/guides"
                  className="inline-flex items-center gap-2 rounded-md border border-actbar-line px-4 py-2.5 text-sm font-semibold text-actbar-strong hover:border-actbar-ink"
                >
                  Read the guides
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </Section>
    </>
  );
}
