import { Section, SectionHeading, Reveal, Eyebrow } from '../components/ui';
import { FeatureCard } from '../components/FeatureCard';
import { Button } from '../components/Button';
import { GROUPS } from '../content/features';
import { ArrowRight } from 'lucide-react';

export function Features() {
  return (
    <>
      <Section className="pt-20 pb-12 sm:pt-24">
        <Reveal>
          <div className="flex max-w-3xl flex-col gap-5">
            <Eyebrow>Capabilities</Eyebrow>
            <h1 className="text-4xl font-semibold leading-[1.06] tracking-tight text-ink-50 sm:text-5xl">
              Everything the IDE does.
            </h1>
            <p className="text-[17px] leading-relaxed text-ink-400">
              Grouped the way you meet it: the shell you work in, the five-step loop, what keeps it
              trustworthy, the Claude Code setup it reads, the engine underneath, and what happens
              once many runs are in flight.
            </p>
            <div className="flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <a key={g.id} href={`#${g.id}`} className="rounded-full border border-line bg-bg px-3 py-1 text-[13px] text-ink-200 hover:border-ink-600">
                  {g.eyebrow}
                </a>
              ))}
            </div>
          </div>
        </Reveal>
      </Section>

      {GROUPS.map((group) => (
        <Section key={group.id} id={group.id} className="py-14">
          <div className="rule mb-10" />
          <Reveal>
            <SectionHeading
              eyebrow={group.eyebrow}
              title={group.title}
              blurb={group.blurb}
              tone={group.id === 'trust' ? 'agent' : 'accent'}
            />
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.items.map((f, i) => (
              <Reveal key={f.title} delay={0.04 * i} className="h-full">
                <FeatureCard {...f} />
              </Reveal>
            ))}
          </div>
        </Section>
      ))}

      <Section className="py-16">
        <Reveal>
          <div className="rounded-2xl border border-line bg-bg p-10">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <h2 className="text-2xl font-semibold tracking-tight text-ink-50">
                  The full picture is in the repo.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-400">
                  Architecture, the IPC contract, the data model, the backends and every subsystem
                  are documented alongside the code.
                </p>
              </div>
              <Button to="/docs">
                Docs <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        </Reveal>
      </Section>
    </>
  );
}
