import { Section, SectionHeading, Reveal, Eyebrow, Panel } from '../components/ui';
import { Button } from '../components/Button';
import { WorkflowFlow } from '../components/flow/WorkflowFlow';
import { StepRow } from '../components/product/SpecSteps';
import { ArrowRight } from 'lucide-react';

const STAGES = [
  {
    n: '01',
    name: 'Requirements',
    file: 'requirements.md',
    body: 'User stories with acceptance criteria in EARS form, drafted from a ticket or a sentence. Review groups each criterion under the story it answers, checks the wording for things no one could test, and lists the stories nothing covers yet. A bugfix spec swaps this for a single bugfix.md.',
    gate: 'Approve — or Improve with Claude: a self-review, a revision with your feedback, or a fix for the format check’s findings.',
  },
  {
    n: '02',
    name: 'Clarify',
    file: '## Open Questions',
    body: 'Approving the requirements lands here only when there are open decisions. Each question is a card with pre-loaded options — one click, 1–9 from the keyboard, Other… for free text, or Ask Claude to pick one. With nothing open, approval goes straight to Plan and starts the draft.',
    gate: 'Apply the decisions: they are written to ## Resolved Decisions and the plan drafts.',
  },
  {
    n: '03',
    name: 'Plan',
    file: 'plan.md',
    body: 'A diagram, the affected files, the changes by area with literal contracts, and the waves. A run that hits an unsettled decision writes it into ## Open Questions and stops instead of guessing — once. Review puts the criteria beside the plan; selecting one lights the sections, tasks and files that satisfy it.',
    gate: 'Approving derives tasks.md from the plan’s ## Tasks section — and refuses when there is not one.',
  },
  {
    n: '04',
    name: 'Build',
    file: 'tasks.md',
    body: 'A board sorted by state — Blocked · Ready · Running · Done — with the dependency flow one click away. Run all is autopilot. Each task runs as its own Claude process on the agent that fits it, behind a checkpoint; one that deviates from the plan appends a Critical Decision to it. Change the task, add one, cancel one — the plan’s ## Tasks follows.',
    gate: 'No gate. When the last task completes the spec advances on its own and Ship opens.',
  },
  {
    n: '05',
    name: 'Ship',
    file: 'summary.md',
    body: 'The summary writes itself. Then Branch → Commit → Code review → Pull request → Tracker, one current step at a time. On main, develop or a release branch it first asks for a branch of the spec’s own and records the base the PR targets. In a multi-repo workspace it repeats per touched repository and links the PRs.',
    gate: 'Every outside write — the PR, the tracker update, a posted review — is shown before it is sent.',
  },
];

const DETOURS = [
  {
    title: 'Move this spec to…',
    body: 'From the spec’s ⋯ menu, put it in any step by hand. Back reopens, forward skips the gates — no document rewritten, no run, no hook.',
  },
  {
    title: 'Edit the task list',
    body: 'New task appends a line to a wave; Cancel marks it - [-] so it stops counting and blocking; Restore brings it back. Change the task rewrites one that cannot be done as written, and records why.',
  },
  {
    title: 'Check spec against the code',
    body: 'A read-only audit that compares what the documents promise with what the code does, so drift is found before review rather than after merge.',
  },
];

export function Workflow() {
  return (
    <>
      <Section className="pt-20 pb-12 sm:pt-24">
        <Reveal>
          <div className="flex max-w-3xl flex-col gap-5">
            <Eyebrow>Methodology</Eyebrow>
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.035em] text-ink-50 sm:text-5xl">
              The loop, and why it is shaped like this.
            </h1>
            <p className="text-[17px] leading-relaxed text-ink-400">
              Most tools collapse the spec into the chat. Here the spec is the artifact and Claude is
              the engine — five steps on one row, each producing a document the next one reads, and
              you required in exactly two places.
            </p>
          </div>
        </Reveal>
      </Section>

      <Section className="py-8">
        <Reveal>
          <WorkflowFlow />
        </Reveal>
        <Reveal delay={0.1} className="mt-4">
          <p className="font-mono text-xs text-ink-500">
            Drag a node. Orange edges wait on you; dashed edges are what feeds a run — tickets,
            steering, skills, agents and hooks.
          </p>
        </Reveal>
      </Section>

      <Section className="py-14">
        <div className="flex flex-col gap-5">
          {STAGES.map((s, i) => (
            <Reveal key={s.n} delay={0.05 * i}>
              <Panel>
                <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[150px_1fr_1fr] lg:gap-10">
                  <div className="flex items-baseline gap-4 lg:flex-col lg:gap-2">
                    <span className="font-mono text-3xl font-medium leading-none text-ink-500">
                      {s.n}
                    </span>
                    <div>
                      <div className="text-lg font-semibold tracking-tight text-ink-50">
                        {s.name}
                      </div>
                      <div className="font-mono text-[11px] text-ink-500">{s.file}</div>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-ink-400">{s.body}</p>
                  <div className="border-l-0 border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-agent-text">
                      What ends the stage
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink-400">{s.gate}</p>
                  </div>
                </div>
              </Panel>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section className="py-14">
        <div className="rule mb-10" />
        <Reveal>
          <SectionHeading
            eyebrow="Off the happy path"
            title={<>The order is fixed. You are not.</>}
            blurb="Every step on the row opens — a step not reached yet says why, and offers to move the spec there now. Nothing below rewrites a document or starts a run unless it says so."
          />
        </Reveal>
        <Reveal delay={0.05} className="mt-8">
          <StepRow current={3} />
        </Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {DETOURS.map((d, i) => (
            <Reveal key={d.title} delay={0.04 * i} className="h-full">
              <div className="card h-full p-5">
                <h3 className="text-[15px] font-semibold tracking-tight text-ink-50">{d.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-400">{d.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section className="py-14">
        <div className="rule mb-10" />
        <div className="grid gap-10 lg:grid-cols-2">
          <Reveal>
            <SectionHeading
              eyebrow="Reading mode"
              title={<>Zen, for the documents you actually have to read.</>}
              blurb="One column at a reading measure, an ambient contents spine that follows the scroll, and every id — AC-3, T1, the story a criterion answers — in an 84px left gutter instead of as a chip inside the sentence. The gate’s Approve sits at the end of the document, not in permanent chrome."
            />
          </Reveal>
          <Reveal delay={0.1}>
            <SectionHeading
              eyebrow="Traceability"
              title={<>Which criterion does this task satisfy?</>}
              blurb="Review puts the acceptance criteria beside the plan. Selecting one lights the sections, tasks and files that satisfy it — read from explicit AC-n citations, falling back to block-level vocabulary matching where there are none. The criteria nothing covers are the point."
              tone="agent"
            />
          </Reveal>
        </div>
      </Section>

      <Section className="py-16">
        <Reveal>
          <div className="rounded-2xl border border-line bg-bg p-10">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="max-w-xl text-2xl font-semibold tracking-tight text-ink-50">
                Run it against a repo you already know.
              </h2>
              <Button to="/download">
                Install <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        </Reveal>
      </Section>
    </>
  );
}
