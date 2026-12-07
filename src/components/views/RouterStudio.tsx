import { useMemo, useState } from 'react';
import {
  Route,
  Bot,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Pin,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import {
  useModuleConfig,
  ROUTABLE_ACTIONS,
  type RoutableAction,
} from '../../stores/moduleConfig';
import { explainRoute, type RouteReason } from '../../lib/agentRouter';
import { buildAction, REASON_LABEL } from '../../lib/library';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { ConfirmButton } from '../ConfirmButton';
import type { SpecKind } from '../../../electron/shared/types';
import { ModuleHeader, ModuleSection, Explainer, Callout, ScopeChip } from '../ModuleShell';

const explainer = (t: Translate) => [
  {
    heading: t('You do not need to set this up', 'No hace falta configurar esto'),
    body: t(
      'For every step Octo picks the installed agent that fits best and adds the right skills on its own. In order: an @agent written on the task, the agent chosen in the Assistant, your pin, the agent whose description best fits the work (this project\'s first), Octo\'s default, plain Claude.',
      'Para cada paso Octo elige el agent instalado que mejor encaja y suma los skills correctos por su cuenta. En orden: un @agent escrito en la tarea, el agent elegido en el Assistant, tu pin, el agent cuya descripción mejor encaja con el trabajo (primero los de este proyecto), el default de Octo, Claude sin agent.'
    ),
  },
  {
    heading: t('See why, before you run', 'Mirá por qué, antes de correr'),
    body: t(
      'This page runs the real choice on any task text, so you can see which agent and skills a run would get and how each candidate scored. The same explanation is shown beside a spec while you work on it.',
      'Esta página corre la elección real sobre cualquier texto de tarea, así ves qué agent y skills recibiría un run y qué puntaje sacó cada candidato. La misma explicación aparece al lado del spec mientras trabajás en él.'
    ),
  },
  {
    heading: t('Override only when it picks wrong', 'Cambialo solo si elige mal'),
    body: t(
      'If a step keeps getting the wrong agent, pin one under Advanced. A pin beats everything except an @agent written on the task.',
      'Si un paso recibe siempre el agent equivocado, fijá uno en Avanzado. Un pin le gana a todo salvo a un @agent escrito en la tarea.'
    ),
  },
];

/**
 * Routing — a read-only "why was this agent chosen" explainer, plus a
 * collapsed Advanced section for per-step agent pins and skill injection.
 * The old tuning knobs (workspace bonus, thresholds, local-first) are
 * invisible defaults now; concurrency lives on the tasks board and Activity.
 */
export function RouterStudio() {
  const t = useT();
  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Route size={18} />}
        title="Routing"
        subtitle={t(
          'Why each step gets the agent and skills it does — nothing here needs setting up',
          'Por qué cada paso recibe el agent y los skills que recibe — acá no hay nada que configurar'
        )}
      />
      <div className="flex-1 min-h-0 overflow-y-auto">
        <RoutingPlayground />
      </div>
    </div>
  );
}

function RoutingPlayground() {
  const agents = useWorkspace((s) => s.agents);
  const skills = useWorkspace((s) => s.skills);
  const [actionKey, setActionKey] = useState<RoutableAction>('task-execute');
  const [taskText, setTaskText] = useState(
    'Build the settings page: React form, Tailwind styling, dark mode toggle'
  );
  const [specKind, setSpecKind] = useState<SpecKind>('feature');
  const t = useT();

  const isTask = actionKey === 'task-execute' || actionKey === 'task-refine';

  const result = useMemo(() => {
    const action = buildAction(actionKey, isTask ? taskText : '');
    return explainRoute(action, agents, skills, specKind, null);
  }, [actionKey, taskText, isTask, agents, skills, specKind]);

  const winner = result.agent;

  return (
    <div className="k-wide py-6">
      <Explainer points={explainer(t)} defaultOpen={agents.length === 0} />

      <div className="grid lg:grid-cols-2 gap-5">
        {/* inputs */}
        <div>
          <ModuleSection
            title={t('Try a step', 'Probá un paso')}
            desc={t(
              'Shows what would be picked. Nothing runs and nothing is changed.',
              'Muestra qué se elegiría. No corre nada ni se cambia nada.'
            )}
          >
            <div className="space-y-3">
              <div role="group" aria-label={t('Step', 'Paso')}>
                <div className="block text-[11px] uppercase tracking-wide text-faint mb-1.5">
                  {t('Step', 'Paso')}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ROUTABLE_ACTIONS.map((a) => (
                    <button
                      key={a.key}
                      onClick={() => setActionKey(a.key)}
                      aria-pressed={actionKey === a.key}
                      className={cn(
                        'px-2.5 py-1.5 rounded-lg text-[12px] text-left transition',
                        actionKey === a.key
                          ? 'bg-accent/12 text-accent ring-1 ring-accent/30'
                          : 'bg-elev/60 text-dim hover:bg-elev'
                      )}
                      title={a.hint}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              {isTask && (
                <div>
                  <label
                    htmlFor="route-task"
                    className="block text-[11px] uppercase tracking-wide text-faint mb-1.5"
                  >
                    {t('Task description', 'Descripción de la tarea')}
                  </label>
                  <textarea
                    id="route-task"
                    value={taskText}
                    onChange={(e) => setTaskText(e.target.value)}
                    className="lib-input min-h-[90px] resize-none font-mono text-[12px]"
                    placeholder={t(
                      'Describe the work — agents are compared with this text.',
                      'Describí el trabajo — los agents se comparan con este texto.'
                    )}
                  />
                </div>
              )}

              <div role="group" aria-label={t('Kind of spec', 'Tipo de spec')}>
                <div className="block text-[11px] uppercase tracking-wide text-faint mb-1.5">
                  {t('Kind of spec', 'Tipo de spec')}
                </div>
                <div className="flex gap-1.5">
                  {(['feature', 'bugfix'] as SpecKind[]).map((k) => (
                    <button
                      key={k}
                      onClick={() => setSpecKind(k)}
                      aria-pressed={specKind === k}
                      className={cn(
                        'flex-1 px-2.5 py-1.5 rounded-lg text-[12px] capitalize transition',
                        specKind === k
                          ? 'bg-accent/12 text-accent ring-1 ring-accent/30'
                          : 'bg-elev/60 text-dim hover:bg-elev'
                      )}
                    >
                      {k === 'feature' ? 'Feature' : 'Bugfix'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </ModuleSection>
        </div>

        {/* outcome */}
        <div>
          <ModuleSection
            title={t('What would run', 'Qué correría')}
            desc={t('The agent and skills this step gets.', 'El agent y los skills que recibe este paso.')}
          >
            <div className="rounded-xl bg-gradient-to-b from-elev to-card p-4 mb-3">
              <div className="flex items-center gap-2 text-[11px] text-faint mb-2">
                <span className="font-mono uppercase tracking-wider">agent</span>
                <ArrowRight size={11} />
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 grid place-items-center rounded-lg bg-accent/12 text-accent shrink-0">
                  <Bot size={17} />
                </div>
                <div className="min-w-0">
                  <div className="text-[15px] font-bold text-ink-50 truncate">
                    {winner.name ?? t('Plain Claude (no agent)', 'Claude sin agent')}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <ReasonBadge reason={winner.reason} />
                  </div>
                </div>
              </div>

              <div className="h-px bg-ink-800/40 my-3" />

              <div className="flex items-center gap-2 text-[11px] text-faint mb-2">
                <span className="font-mono uppercase tracking-wider">
                  {t('skills added to the prompt', 'skills sumados al prompt')}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.governingSkill && (
                  <SkillChip name={result.governingSkill.name} kind="governing" />
                )}
                {result.formatSkill && <SkillChip name={result.formatSkill.name} kind="format" />}
                {result.domainSkill && <SkillChip name={result.domainSkill.name} kind="domain" />}
                {!result.governingSkill && !result.formatSkill && !result.domainSkill && (
                  <span className="text-[12px] text-faint">{t('None', 'Ninguno')}</span>
                )}
              </div>
            </div>
          </ModuleSection>
        </div>
      </div>

      {/* candidate breakdown */}
      <ModuleSection
        title={t('How each agent scored', 'Qué puntaje sacó cada agent')}
        desc={t(
          "Each installed agent's name and description compared with the words below. The highest wins, unless a pin or Octo's default for the step applies.",
          'El nombre y la descripción de cada agent instalado, comparados con las palabras de abajo. Gana el más alto, salvo que aplique un pin o el default de Octo para el paso.'
        )}
      >
        {result.keywords.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {result.keywords.slice(0, 16).map((k) => (
              <span key={k} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-ink-800 text-dim">
                {k}
              </span>
            ))}
          </div>
        )}
        {result.candidates.length === 0 ? (
          <Callout>
            {t(
              "No installed agent matched this step's words.",
              'Ningún agent instalado coincidió con las palabras de este paso.'
            )}{' '}
            {winner.name
              ? t(
                  `${winner.name} was used instead (${REASON_LABEL[winner.reason].toLowerCase()}).`,
                  `Se usó ${winner.name} en su lugar (${REASON_LABEL[winner.reason].toLowerCase()}).`
                )
              : t('Plain Claude would do it.', 'Lo haría Claude sin agent.')}
          </Callout>
        ) : (
          <div className="space-y-1.5">
            {result.candidates.slice(0, 8).map((c) => {
              const isWinner = c.agent.name === winner.name;
              return (
                <div
                  key={c.agent.path}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2 rounded-lg',
                    isWinner ? 'bg-accent/10 ring-1 ring-accent/30' : 'bg-elev/40'
                  )}
                >
                  <Bot size={14} className={isWinner ? 'text-accent' : 'text-dim'} />
                  <span className="text-[12.5px] text-ink-100 font-medium truncate min-w-0 flex-1">
                    {c.agent.name}
                  </span>
                  <ScopeChip scope={c.agent.scope} />
                  <div className="flex flex-wrap gap-1 justify-end max-w-[40%]">
                    {c.hits.slice(0, 4).map((h) => (
                      <span key={h} className="font-mono text-[9.5px] px-1 py-0.5 rounded bg-ink-800 text-faint">
                        {h}
                      </span>
                    ))}
                  </div>
                  <span
                    className={cn(
                      'font-mono text-[12px] tabular-nums w-10 text-right',
                      isWinner ? 'text-accent font-bold' : 'text-dim'
                    )}
                  >
                    {c.score.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </ModuleSection>

      <AdvancedSection />
    </div>
  );
}

/** Pins + skill injection, collapsed by default — overrides, not homework. */
function AdvancedSection() {
  const [open, setOpen] = useState(false);
  const config = useModuleConfig((s) => s.config);
  const set = useModuleConfig((s) => s.set);
  const pinAgent = useModuleConfig((s) => s.pinAgent);
  const reset = useModuleConfig((s) => s.reset);
  const agents = useWorkspace((s) => s.agents);
  const t = useT();

  const pinCount = Object.keys(config.pinnedAgents).length;
  const injectionOn = config.skillInjection && config.domainSkillInjection;

  const setInjection = (v: boolean) => {
    set('skillInjection', v);
    set('domainSkillInjection', v);
  };

  return (
    <div className="mt-6 rounded-xl ring-1 ring-ink-800/50 overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-elev/40 transition"
      >
        {open ? (
          <ChevronDown size={14} className="text-faint" />
        ) : (
          <ChevronRight size={14} className="text-faint" />
        )}
        <span className="text-[13px] font-semibold text-ink-100">{t('Advanced', 'Avanzado')}</span>
        <span className="text-[11px] text-faint">
          {t(
            `agent pins${pinCount > 0 ? ` (${pinCount} set)` : ''} · automatic skills`,
            `pins de agents${pinCount > 0 ? ` (${pinCount} puestos)` : ''} · skills automáticos`
          )}
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4">
          <div>
            <div className="mb-2">
              <div className="text-[12px] font-semibold text-ink-100">
                {t('Agent pins', 'Pins de agents')}
              </div>
              <div className="text-[11px] text-faint">
                {t(
                  'Always use one agent for a step, instead of the automatic choice.',
                  'Usar siempre un agent para un paso, en vez de la elección automática.'
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              {ROUTABLE_ACTIONS.map((a) => (
                <div key={a.key} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-elev/40">
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] text-ink-100">{a.label}</div>
                    <div className="text-[11px] text-faint truncate">{a.hint}</div>
                  </div>
                  <select
                    aria-label={t(`Agent for ${a.label}`, `Agent para ${a.label}`)}
                    value={config.pinnedAgents[a.key] ?? ''}
                    onChange={(e) => pinAgent(a.key as RoutableAction, e.target.value || null)}
                    className="lib-input w-[190px] h-8 py-0"
                  >
                    <option value="">{t('Automatic', 'Automático')}</option>
                    {agents.map((ag) => (
                      <option key={ag.path} value={ag.name}>
                        {ag.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => setInjection(!injectionOn)}
            role="switch"
            aria-checked={injectionOn}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-elev/40 text-left"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] text-ink-100">
                {t('Add skills to runs automatically', 'Sumar skills a los runs automáticamente')}
              </div>
              <div className="text-[11px] text-faint">
                {t(
                  'On every run that writes a spec document: the skill describing the spec workflow and the one with that document\'s format. On task runs, also a skill that clearly fits the task. Turn single skills off in Library › Skills.',
                  'En cada run que escribe un documento del spec: el skill que describe el flujo del spec y el que tiene el formato de ese documento. En runs de tareas, además un skill que encaje claramente con la tarea. Los skills se apagan de a uno en Library › Skills.'
                )}
              </div>
            </div>
            <span
              className={cn(
                'w-9 h-5 rounded-full p-0.5 transition shrink-0',
                injectionOn ? 'bg-accent' : 'bg-ink-700'
              )}
            >
              <span
                className={cn(
                  'block w-4 h-4 rounded-full bg-white transition-transform',
                  injectionOn && 'translate-x-4'
                )}
              />
            </span>
          </button>

          {config.disabledSkills.length > 0 && (
            <div>
              <div className="text-[11px] text-faint mb-1.5">
                {t('Skills turned off:', 'Skills apagados:')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {config.disabledSkills.map((name) => (
                  <span
                    key={name}
                    className="text-[11px] px-2 py-1 rounded-lg bg-ink-800 text-ink-300"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="pt-1">
            <ConfirmButton
              onConfirm={reset}
              detail={t(
                `Reset routing settings? This clears ${pinCount} agent pin(s), turns ${config.disabledSkills.length} switched-off skill(s) back on and turns automatic skills on.`,
                `¿Restablecer los ajustes de routing? Esto borra ${pinCount} pin(s) de agents, vuelve a encender ${config.disabledSkills.length} skill(s) apagados y enciende los skills automáticos.`
              )}
              confirmLabel={t('Yes, reset', 'Sí, restablecer')}
              className="flex items-center gap-1.5 text-[11.5px] text-dim hover:text-ink-50 px-2.5 h-8 rounded-lg bg-elev"
              stack
            >
              <RotateCcw size={11} /> {t('Reset routing settings', 'Restablecer ajustes de routing')}
            </ConfirmButton>
          </div>
        </div>
      )}
    </div>
  );
}

function ReasonBadge({ reason }: { reason: RouteReason }) {
  const tone =
    reason === 'generic'
      ? 'bg-ink-700/60 text-ink-300'
      : reason === 'pinned'
        ? 'bg-accent/15 text-accent'
        : reason === 'specialist'
          ? 'bg-good/12 text-good'
          : 'bg-ink-50/[0.06] text-dim';
  return (
    <span className={cn('text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1', tone)}>
      {reason === 'pinned' && <Pin size={9} />}
      {REASON_LABEL[reason]}
    </span>
  );
}

function SkillChip({ name, kind }: { name: string; kind: 'governing' | 'format' | 'domain' }) {
  const t = useT();
  return (
    <span
      title={
        kind === 'governing'
          ? t(
              'Describes the spec workflow — its stages and where it stops for your approval',
              'Describe el flujo del spec — sus etapas y dónde frena para que apruebes'
            )
          : kind === 'format'
            ? t('The exact shape of the document Octo reads', 'La forma exacta del documento que lee Octo')
            : t('Fits what this task is about', 'Encaja con lo que trata esta tarea')
      }
      className={cn(
        'flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-lg font-medium',
        kind === 'domain'
          ? 'bg-good/12 text-good'
          : kind === 'format'
            ? 'bg-agent/12 text-agent-text'
            : 'bg-ink-50/[0.05] text-dim'
      )}
    >
      <Sparkles size={11} /> {name}
    </span>
  );
}
