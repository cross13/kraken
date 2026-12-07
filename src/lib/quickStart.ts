// The Quick Start's checklist, and the one action that improves a skill.
//
// Every step here is **verified, not asserted**: it reads the same state the
// rest of the app reads, so a green check means the thing is actually true and
// a step the user already did on their own is already done. A tour that says
// "now open a workspace" to someone with one open is a tour nobody finishes.

import type { AgentMeta, SkillMeta, SpecMeta, SteeringFile } from '../../electron/shared/types';
import { tr } from './i18n';

export type StepId =
  | 'workspace'
  | 'backend'
  | 'library'
  | 'steering'
  | 'spec'
  | 'tracker';

export interface Step {
  id: StepId;
  title: string;
  /** Why it matters for the quality of the code that comes out. */
  why: string;
  done: boolean;
  /** What is true right now — shown instead of the `why` once done. */
  detail?: string;
  /**
   * true when nothing breaks without it. Only the steps without this flag are
   * *setup*, and only they count toward the meter — so the meter can reach the
   * end in one sitting.
   */
  optional?: boolean;
  /** How an optional step is labelled: worth doing soon, or only if it applies. */
  tag?: 'recommended' | 'optional';
}

export interface QuickStartState {
  root: string | null;
  backend: 'cli' | 'api';
  cliFound: boolean;
  cliVersion?: string;
  hasApiKey: boolean;
  agents: AgentMeta[];
  skills: SkillMeta[];
  steering: SteeringFile[];
  specs: SpecMeta[];
  trackers: number;
}

/**
 * Which steering docs actually say something.
 *
 * The bundled ones are seeded as scaffolds — a heading, an italic instruction,
 * and `- **Label**:` bullets with nothing after the colon. Counting those as
 * "done" would tick the highest-leverage step on the list for a workspace where
 * nobody has written a word, which is exactly the lie this checklist exists to
 * avoid. So the test is structural: is there any line left once headings, the
 * italic prompts and the empty label bullets are removed?
 */
export function steeringFilled(files: SteeringFile[]): SteeringFile[] {
  return files.filter((f) => {
    const meaningful = (f.body ?? '')
      .replace(/^---[\s\S]*?---/, '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => !l.startsWith('#'))
      .filter((l) => !/^_.*_$/.test(l))
      .filter((l) => !/^-\s*\*\*.*\*\*[^:]*:\s*$/.test(l));
    return meaningful.length > 0;
  });
}

/**
 * The checklist. Three steps are setup — a folder, a way to reach Claude, the
 * bundled library — and can all be done in one sitting. The rest are worth
 * doing but take real work (writing steering, running a spec) or do not apply
 * to everyone (a tracker), so they are tagged and left out of the meter.
 *
 * Reads the interface language at call time: callers re-run it when the
 * language changes (`useSetupSteps` does).
 */
export function buildSteps(s: QuickStartState): Step[] {
  const ready = s.backend === 'cli' ? s.cliFound : s.hasApiKey;
  const filled = steeringFilled(s.steering);
  const shipped = s.specs.filter((x) => x.phase === 'done').length;

  return [
    {
      id: 'workspace',
      title: tr('Open the folder you want to work in', 'Abrí la carpeta donde vas a trabajar'),
      why: tr(
        'Claude runs inside this folder, so it sees your code, your CLAUDE.md and the agents and skills you already have in .claude/.',
        'Claude corre adentro de esta carpeta, así que ve tu código, tu CLAUDE.md y los agents y skills que ya tengas en .claude/.'
      ),
      done: Boolean(s.root),
      detail: s.root ? s.root.split('/').slice(-2).join('/') : undefined,
    },
    {
      id: 'backend',
      title: tr('Connect Claude', 'Conectá Claude'),
      why: tr(
        'The Claude CLI installed on this machine is the default, and the only option that can edit files. An API key works for chat, but it cannot write a document or change code.',
        'El Claude CLI instalado en esta máquina es la opción por defecto, y la única que puede editar archivos. Una API key sirve para chatear, pero no puede escribir un documento ni cambiar código.'
      ),
      done: ready,
      detail: ready
        ? s.backend === 'cli'
          ? `Claude CLI${s.cliVersion ? ` ${s.cliVersion}` : ''}`
          : tr('Anthropic API key stored', 'API key de Anthropic guardada')
        : undefined,
    },
    {
      id: 'library',
      title: tr('Install the defaults', 'Instalá los defaults'),
      why: tr(
        'Octo’s own agents (Claude with a role), skills (instructions added to a run) and hooks (runs that start by themselves on an event). The format skills are what keep Claude writing documents this app can read.',
        'Los agents de Octo (Claude con un rol), sus skills (instrucciones que se suman a un run) y sus hooks (runs que arrancan solos ante un evento). Las skills de formato son las que hacen que Claude escriba documentos que esta app puede leer.'
      ),
      done: hasBundledLibrary(s.skills),
      detail: hasBundledLibrary(s.skills)
        ? tr(
            `${s.agents.length} agents · ${s.skills.length} skills installed`,
            `${s.agents.length} agents · ${s.skills.length} skills instalados`
          )
        : s.agents.length > 0 || s.skills.length > 0
          ? tr(
              'Your own agents and skills are loaded — Octo’s format skills are not installed yet',
              'Tus agents y skills están cargados — las skills de formato de Octo todavía no'
            )
          : undefined,
    },
    {
      id: 'steering',
      title: tr('Say what this project is', 'Contá qué es este proyecto'),
      why: tr(
        'Steering is a few notes about your project — the stack, the commands, the conventions — that Octo adds to everything it asks Claude. Writing them once is the biggest single improvement to the code you get back.',
        'Steering son unas notas sobre tu proyecto — el stack, los comandos, las convenciones — que Octo le suma a todo lo que le pide a Claude. Escribirlas una vez es lo que más mejora el código que vuelve.'
      ),
      done: filled.length > 0,
      detail: filled.length
        ? tr(
            `${filled.map((f) => f.name).join(', ')} filled in`,
            `${filled.map((f) => f.name).join(', ')} completado${filled.length === 1 ? '' : 's'}`
          )
        : undefined,
      optional: true,
      tag: 'recommended',
    },
    {
      id: 'spec',
      title: tr('Run one spec end to end', 'Corré un spec de punta a punta'),
      why: tr(
        'A spec is one piece of work, written down before it is built: Requirements → Plan → Build. The loop makes sense once you have approved a document and watched the tasks run.',
        'Un spec es un trabajo puesto por escrito antes de construirlo: Requirements → Plan → Build. El loop se entiende cuando aprobaste un documento y viste correr las tareas.'
      ),
      done: s.specs.length > 0,
      detail: s.specs.length
        ? tr(
            `${s.specs.length} spec${s.specs.length === 1 ? '' : 's'}, ${shipped} shipped`,
            `${s.specs.length} spec${s.specs.length === 1 ? '' : 's'}, ${shipped} entregado${shipped === 1 ? '' : 's'}`
          )
        : undefined,
      optional: true,
      tag: 'recommended',
    },
    {
      id: 'tracker',
      title: tr('Connect your tracker', 'Conectá tu tracker'),
      why: tr(
        'Start specs from the Jira or tracker tickets that already exist instead of retyping them, and keep each spec linked to its ticket.',
        'Arrancá specs desde los tickets de Jira o de tu tracker que ya existen en vez de reescribirlos, y dejá cada spec vinculado a su ticket.'
      ),
      done: s.trackers > 0,
      detail: s.trackers
        ? tr(
            `${s.trackers} tracker${s.trackers === 1 ? '' : 's'} enabled`,
            `${s.trackers} tracker${s.trackers === 1 ? '' : 's'} habilitado${s.trackers === 1 ? '' : 's'}`
          )
        : undefined,
      optional: true,
      tag: 'optional',
    },
  ];
}

// ---------- tips ----------

export interface Tip {
  title: Record<'en' | 'es', string>;
  /** Markdown — these name files and task lines. */
  body: Record<'en' | 'es', string>;
}

/**
 * Advice that is specific to how this app actually behaves. Generic prompting
 * tips are a web search away; these are the things you would only learn by
 * reading Octo's source or by losing an afternoon to them. Shown in Learn.
 */
export const TIPS: Tip[] = [
  {
    title: { en: 'Steering beats prompting', es: 'Steering le gana al prompt' },
    body: {
      en: 'Anything you would otherwise repeat in every prompt belongs in `.octo/steering/`. It is prepended to every run — chat, spec drafting, task execution and hooks alike — so it is the one place where writing something once actually changes everything.',
      es: 'Todo lo que repetirías en cada prompt va en `.octo/steering/`. Se antepone a cada run — chat, redacción de specs, tareas y hooks — así que es el único lugar donde escribir algo una vez lo cambia todo.',
    },
  },
  {
    title: { en: 'Let the Plan stage ask you questions', es: 'Dejá que Plan te haga preguntas' },
    body: {
      en: 'A plan run that hits a decision it cannot make writes questions into Open Questions and stops, once. Answering them in Clarify costs a minute and saves the plan from committing to the wrong data shape. Quick plan skips this deliberately — use it when you already know the answer.',
      es: 'Un run de plan que se topa con una decisión que no puede tomar escribe preguntas en Open Questions y frena, una sola vez. Contestarlas en Clarify lleva un minuto y evita que el plan se comprometa con la forma de datos equivocada. Plan rápido se lo saltea a propósito — usalo cuando ya sabés la respuesta.',
    },
  },
  {
    title: {
      en: 'Waves run in parallel, so keep them disjoint',
      es: 'Las waves corren en paralelo: que no se pisen',
    },
    body: {
      en: 'A wave is a group of tasks that run at the same time, each as its own agent. Two tasks touching the same file will fight. If the plan puts them together, move one to the next wave before you press Run all.',
      es: 'Una wave es un grupo de tareas que corren al mismo tiempo, cada una con su agent. Dos tareas que tocan el mismo archivo se pelean. Si el plan las puso juntas, pasá una a la wave siguiente antes de apretar Run all.',
    },
  },
  {
    title: { en: 'Name the specialist when you know it', es: 'Nombrá al especialista si lo sabés' },
    body: {
      en: 'Write `- [ ] T4 @frontend-expert: …` on a task line and that agent runs it. Otherwise routing picks from the task text, and you can see exactly what it would choose in Library › Routing.',
      es: 'Escribí `- [ ] T4 @frontend-expert: …` en la línea de una tarea y la corre ese agent. Si no, el routing elige por el texto de la tarea, y en Library › Routing ves exactamente qué elegiría.',
    },
  },
  {
    title: { en: 'Read the format check, it is free', es: 'Leé el format check, es gratis' },
    body: {
      en: 'The strip above the approval bar is computed from the same parsers the app reads your documents with — no run, no cost. A criterion without SHALL is invisible to the Review view and never gets traced to a task, and it will tell you so.',
      es: 'La franja arriba de la barra de aprobación sale de los mismos parsers con los que la app lee tus documentos — sin run, sin costo. Un criterio sin SHALL es invisible para la vista Review y nunca se traza a una tarea, y te lo dice.',
    },
  },
  {
    title: { en: 'Cite AC-n in the plan', es: 'Citá AC-n en el plan' },
    body: {
      en: '`AC-1`, `AC-2`… are the ids of the acceptance criteria in the requirements. When the plan names the ones it satisfies, the Review view shows confirmed coverage. When it does not, coverage is guessed from word overlap — and guesses wrong. Improve with Claude adds the missing citations.',
      es: '`AC-1`, `AC-2`… son los ids de los criterios de aceptación de los requirements. Cuando el plan nombra los que cumple, la vista Review muestra cobertura confirmada. Cuando no, la cobertura se adivina por coincidencia de palabras — y adivina mal. Improve with Claude agrega las citas que faltan.',
    },
  },
  {
    title: { en: 'The approval is the point', es: 'La aprobación es el punto' },
    body: {
      en: 'Approving a document is what moves the spec to its next stage, and approving the plan derives `tasks.md` from its `## Tasks` section. If you find yourself approving without reading, you are running a very expensive autocomplete.',
      es: 'Aprobar un documento es lo que pasa el spec a la etapa siguiente, y aprobar el plan deriva `tasks.md` de su sección `## Tasks`. Si te encontrás aprobando sin leer, estás corriendo un autocompletado carísimo.',
    },
  },
  {
    title: { en: 'Watch runs on a second screen', es: 'Mirá los runs en otra pantalla' },
    body: {
      en: 'The Travel Display (⌘K → Open Travel Display) puts every in-flight run on a secondary monitor as one colony. The light behind each visor is the status, and the leash is what a task is waiting on.',
      es: 'El Travel Display (⌘K → Open Travel Display) pone cada run en curso en un monitor secundario, como una colonia. La luz detrás de cada visor es el estado, y la correa es lo que una tarea está esperando.',
    },
  },
];

// ---------- improving a skill with Claude ----------

/**
 * The rules a skill is judged against. Anthropic's own skill-authoring guidance,
 * plus the two constraints that are specific to this app: a skill's body is
 * injected verbatim into the system prompt, so length is a real cost; and the
 * front-matter `description` is what routing scores against, so it is
 * load-bearing rather than decorative.
 */
export const SKILL_REVIEW_SYSTEM = `You improve Agent Skills — the SKILL.md files Claude Code loads to learn how to do a specific kind of work.

Judge and rewrite against these rules:

- **The description is the trigger.** It is injected into the system prompt and is what skill routing scores against. Write it in the third person, say both what the skill does and when it applies, and be a little pushy about it — skills under-trigger far more often than they over-trigger. Avoid words that would make it match unrelated work.
- **The body is a cost.** It is prepended verbatim to the system prompt of every run that activates it. Cut anything the model already knows. Keep it under 500 lines; well under, if you can.
- **Imperative, specific, and about *this* project.** "Use the repo's existing error type" beats "handle errors well". Generic advice is noise the model already has.
- **Explain the reasoning, don't just forbid.** A rule with its "because" survives situations the author did not foresee; a bare ALWAYS/NEVER does not.
- **Show, where the shape is subtle.** One input/output example is worth a paragraph of description.

Keep the author's voice and intent. Do not invent facts about the project you cannot verify from the repository. If a section is already good, leave it alone.`;

export function skillReviewPrompt(skill: SkillMeta, relPath: string): string {
  return `Improve the skill **${skill.name}**, at \`${relPath}\`.

Read that file first, and read enough of the surrounding repository to judge whether its advice is true here — a skill that describes a stack this project does not use is worse than no skill.

Then rewrite it in place with the Edit or Write tool. Do not paste the result into chat; edit the file.

Afterwards, reply with a short list of what you changed and why — and say plainly if you think the skill should be deleted rather than improved.`;
}

/** The skills that carry the literal document shapes Octo's parsers read. */
const FORMAT_SKILLS = ['spec-requirements-format', 'spec-plan-format', 'spec-tasks-format'];

/**
 * Is Octo's own library installed — not merely *a* library?
 *
 * Agents and skills are read from `~/.claude` too, so anyone who already uses
 * Claude Code has some. Counting those as "installed" hid the install step
 * from exactly the users most likely to need it, and left their drafts without
 * the format skills the Review views and the gate bar depend on.
 */
export function hasBundledLibrary(skills: { name: string }[]): boolean {
  const names = new Set(skills.map((k) => k.name));
  return FORMAT_SKILLS.every((n) => names.has(n));
}
