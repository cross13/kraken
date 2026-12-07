import { useState } from 'react';
import { ArrowRight, BookOpen, Check, Lightbulb, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useOrchestrator } from '../../stores/orchestrator';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { Markdown } from '../Markdown';
import { GUIDES, GUIDE_CHROME } from '../../lib/guides';
import { AREA_LABELS, GUIDE_AREAS } from '../../../guides/guides';
import {
  TIPS,
  SKILL_REVIEW_SYSTEM,
  skillReviewPrompt,
  type Step,
} from '../../lib/quickStart';
import type { SkillMeta } from '../../../electron/shared/types';

/**
 * Learn's reference half: what you read once the question at the top has been
 * answered — how the loop works, every guide, the tips, and the skill workshop.
 *
 * All of it used to sit under Quick Start's checklist, which made a setup
 * screen five screens long. Quick Start is the checklist now; this is where
 * the reading lives, next to the guide paths it belongs with.
 */
export function LearnReference({ setup }: { setup: Step[] }) {
  const t = useT();
  const lang = useUi((s) => s.guideLang);
  const root = useWorkspace((s) => s.root);
  const skills = useWorkspace((s) => s.skills);

  return (
    <>
      <section>
        <SectionTitle icon={<ArrowRight size={13} />}>
          {t('How the loop works', 'Cómo funciona el loop')}
        </SectionTitle>
        <div className="k-cards">
          <Card
            n="1"
            title="Requirements"
            body={t(
              'You describe the work; Claude writes user stories and acceptance criteria — each one a testable sentence in a fixed WHEN … THE SYSTEM SHALL … form (called EARS). Approving the document is the only way forward: it is you saying the criteria are right.',
              'Describís el trabajo; Claude escribe historias de usuario y criterios de aceptación — cada uno una oración testeable con forma fija WHEN … THE SYSTEM SHALL … (se llama EARS). Aprobar el documento es la única forma de avanzar: es vos diciendo que los criterios están bien.'
            )}
          />
          <Card
            n="2"
            title="Plan"
            body={t(
              'Clarify settles the decisions that would change the plan, then Claude writes the approach, the affected files with real paths, the exact shapes of the data, and the tasks grouped into waves. Approving it derives tasks.md.',
              'Clarify cierra las decisiones que cambiarían el plan, y después Claude escribe el enfoque, los archivos afectados con rutas reales, la forma exacta de los datos y las tareas agrupadas en waves. Aprobarlo deriva tasks.md.'
            )}
          />
          <Card
            n="3"
            title="Build"
            body={t(
              'Each task runs as its own agent — in parallel inside a wave — picking the specialist that fits its text. When the last one finishes the spec is ready to ship: summary, branch, commit, PR.',
              'Cada tarea corre con su propio agent — en paralelo dentro de una wave — y elige el especialista que encaja con su texto. Cuando termina la última, el spec queda listo para entregar: resumen, branch, commit, PR.'
            )}
          />
        </div>
      </section>

      <GuideIndex steps={setup} />

      <section>
        <SectionTitle icon={<Lightbulb size={13} />}>
          {t('Tips that actually change the output', 'Tips que de verdad cambian el resultado')}
        </SectionTitle>
        <div className="k-cards">
          {TIPS.map((tip) => (
            <div key={tip.title.en} className="rounded-[13px] bg-card border border-ink-800 p-4">
              <h3 className="text-[13px] font-medium text-ink-50 mb-1.5">{tip.title[lang]}</h3>
              {/* Through Markdown, not a bare <p>: these name files and task
                  lines, and backticks rendered literally read as typos. */}
              <Markdown source={tip.body[lang]} className="text-[12px] text-dim leading-relaxed" />
            </div>
          ))}
        </div>
      </section>

      <SkillWorkshop skills={skills} root={root} />
    </>
  );
}

/**
 * Point Claude at the user's own skills.
 *
 * A skill is prose that gets injected into every run it matches, which makes a
 * vague one actively expensive. Octo already knows where they live and already
 * runs Claude against the repository — so the one thing it can offer that a
 * text editor cannot is a review that has read the code the skill claims to be
 * about.
 */
function SkillWorkshop({ skills, root }: { skills: SkillMeta[]; root: string | null }) {
  const t = useT();
  const startRun = useOrchestrator((s) => s.startRun);
  const finishRun = useOrchestrator((s) => s.finishRun);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const openOverlay = useUi((s) => s.openOverlay);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const [running, setRunning] = useState<string | null>(null);

  // The bundled ones are Octo's to maintain — reviewing them would just fight
  // the next upgrade, which rewrites any default the user never edited.
  const own = skills.filter((s) => !/^(sdd-|spec-)/.test(s.name));

  const improve = (skill: SkillMeta) => {
    if (!root || running) return;
    const relPath = skill.path.startsWith(root) ? skill.path.slice(root.length + 1) : skill.path;
    const requestId = crypto.randomUUID();
    setRunning(skill.name);
    setAssistantOpen(true);

    startRun({
      requestId,
      agent: null,
      source: 'skill:improve',
      kind: 'spec',
      title: `Improve skill · ${skill.name}`,
      startedAt: Date.now(),
      status: 'running',
    });

    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      if (ev.type === 'done' || ev.type === 'error') {
        off();
        finishRun(requestId, ev.type === 'done' ? 'done' : 'error');
        setRunning(null);
        void refreshAll();
      }
    });

    window.octo.claude.stream({
      requestId,
      system: SKILL_REVIEW_SYSTEM,
      messages: [{ role: 'user', content: skillReviewPrompt(skill, relPath) }],
      cwd: root,
      source: 'skill:improve',
      kind: 'spec',
    });
  };

  return (
    <section>
      <SectionTitle icon={<Wand2 size={13} />}>
        {t('Sharpen your own skills', 'Afilá tus propias skills')}
      </SectionTitle>
      <p className="text-[12.5px] text-dim leading-relaxed max-w-[68ch] mb-4">
        {t(
          'A skill is a page of instructions added to every run it matches, so a vague one costs you on every single call. Claude can review yours against this repository — checking that the advice is true here, that the description will trigger when it should, and that the body earns its length — and rewrite it in place. It reports what it changed, and says so if it thinks a skill should be deleted rather than improved.',
          'Una skill es una página de instrucciones que se suma a cada run con el que coincide, así que una vaga te cuesta en cada llamada. Claude puede revisar las tuyas contra este repositorio — que el consejo sea cierto acá, que la descripción se dispare cuando debe y que el cuerpo justifique su largo — y reescribirlas en el lugar. Te cuenta qué cambió, y te dice si cree que una skill hay que borrarla en vez de mejorarla.'
        )}
      </p>

      {!root && (
        <p className="text-[12px] text-faint">
          {t('Open a workspace to see your skills.', 'Abrí un workspace para ver tus skills.')}
        </p>
      )}

      {root && own.length === 0 && (
        <p className="text-[12px] text-faint">
          {t(
            'Only Octo’s bundled skills are installed. Add your own under',
            'Solo están instaladas las skills que trae Octo. Sumá las tuyas en'
          )}{' '}
          <code className="font-mono text-[11.5px]">.claude/skills/</code>{' '}
          {t(
            'and they will show up here — the bundled ones are left alone, since the next library upgrade rewrites them.',
            'y aparecen acá — las que trae Octo no se tocan, porque la próxima actualización de la librería las reescribe.'
          )}
        </p>
      )}

      <div className="k-cards">
        {own.map((s) => (
          <div key={s.name} className="rounded-[13px] bg-card border border-ink-800 p-4">
            <div className="flex items-center gap-2 mb-1.5">
              <Sparkles size={12} className="text-accent shrink-0" />
              <button
                onClick={() => openOverlay({ kind: 'skill', path: s.path })}
                className="font-mono text-[12px] text-ink-50 truncate hover:text-accent transition"
              >
                {s.name}
              </button>
              {s.scope === 'global' && (
                <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-ink-800 text-ink-400">
                  global
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-dim leading-snug line-clamp-3 mb-3">{s.description}</p>
            <button
              onClick={() => improve(s)}
              disabled={Boolean(running)}
              className="flex items-center gap-1.5 text-[11.5px] px-2.5 py-1.5 rounded-lg bg-accent/12 text-accent hover:bg-accent/20 transition disabled:opacity-50"
            >
              {running === s.name ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Wand2 size={11} />
              )}
              {t('Review & improve', 'Revisar y mejorar')}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Every guide — the same content as the public site's /guides. */
function GuideIndex({ steps }: { steps: Step[] }) {
  const lang = useUi((s) => s.guideLang);
  const openOverlay = useUi((s) => s.openOverlay);
  const chrome = GUIDE_CHROME[lang];
  const list = GUIDES.byLang[lang];
  const open = (id: string) => openOverlay({ kind: 'guide', id });

  return (
    <section>
      <SectionTitle icon={<BookOpen size={13} />}>{chrome.guides}</SectionTitle>
      <ol className="k-cards">
        {list
          .filter((g) => g.track === 'start')
          .map((g) => {
            const done = g.check ? steps.find((s) => s.id === g.check)?.done : false;
            return (
              <li key={g.id}>
                <button
                  onClick={() => open(g.id)}
                  className="w-full h-full text-left rounded-[13px] bg-card border border-ink-800 hover:border-ink-600 p-4 transition"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span
                      className={cn(
                        'w-5 h-5 grid place-items-center rounded-full text-[10.5px] tabular-nums',
                        done ? 'bg-good/15 text-ok' : 'bg-accent/12 text-accent'
                      )}
                    >
                      {done ? <Check size={11} /> : g.order}
                    </span>
                    <span className="text-[10.5px] text-faint">
                      {g.minutes} {chrome.min}
                    </span>
                  </div>
                  <h3 className="text-[13px] font-medium text-ink-50 mb-1">{g.title}</h3>
                  <p className="text-[11.5px] text-dim leading-snug">{g.summary}</p>
                </button>
              </li>
            );
          })}
      </ol>
      <div className="mt-5 grid gap-x-6 gap-y-4 grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
        {GUIDE_AREAS.map((area) => {
          const items = list.filter((g) => g.track === 'howto' && g.area === area);
          if (!items.length) return null;
          return (
            <div key={area}>
              <h4 className="text-[11px] font-semibold text-ink-400 mb-1.5">
                {AREA_LABELS[area][lang]}
              </h4>
              <ul className="space-y-0.5">
                {items.map((g) => (
                  <li key={g.id}>
                    <button
                      onClick={() => open(g.id)}
                      className="text-left text-[12px] text-dim hover:text-accent transition"
                    >
                      {g.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-[11px] uppercase tracking-[0.07em] text-ink-500 font-semibold mb-3">
      <span className="text-accent">{icon}</span>
      {children}
    </h2>
  );
}

function Card({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="rounded-[13px] bg-card border border-ink-800 p-4">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="w-5 h-5 grid place-items-center rounded-full bg-accent/15 text-accent text-[11px] font-mono">
          {n}
        </span>
        <h3 className="text-[13px] font-medium text-ink-50">{title}</h3>
      </div>
      <p className="text-[12px] text-dim leading-relaxed">{body}</p>
    </div>
  );
}
