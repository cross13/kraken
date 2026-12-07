// The arithmetic behind Activity › Context: what each step of the loop carries
// (the fixed load from `context:inventory` plus the agent and skills the router
// would pick), what the measured runs actually peaked at, and the deterministic
// advice that follows. Pure functions — the view only draws what these return.

import type { AgentMeta, SkillMeta } from '../../electron/shared/types';
import {
  estimateTokens,
  type ContextInventory,
  type ContextSource,
  type RunUsageRow,
} from '../../electron/shared/context';
import { explainRoute, routeAgent, routeReviewSkill, skillSystemBlock } from './agentRouter';
import type { Translate } from './i18n';

/** Used when no run has reported its model's window yet. */
export const DEFAULT_WINDOW = 200_000;
/** Past this share of the window a run is close to compaction. */
export const TIGHT = 0.75;

export const STEP_IDS = ['chat', 'requirements', 'plan', 'task', 'review'] as const;
export type StepId = (typeof STEP_IDS)[number];

/** The steps keep their document names; they are domain words, not translated. */
export const STEP_LABEL: Record<StepId, string> = {
  chat: 'Chat',
  requirements: 'Requirements',
  plan: 'Plan',
  task: 'Task',
  review: 'Review',
};

export interface SizedPart {
  name: string;
  tokens: number;
  path?: string;
}

export interface StepLoad {
  id: StepId;
  agent: SizedPart | null;
  skills: SizedPart[];
  /** Agent + skills: what this step adds to the fixed load. */
  stepTokens: number;
  /** Fixed load + `stepTokens`. Octo's own instructions and your prompt come on top. */
  total: number;
}

/** Sources in the prompt of every run, duplicates included (they are paid twice). */
export const alwaysSources = (inv: ContextInventory): ContextSource[] =>
  inv.sources.filter((s) => s.load === 'always');

export const fixedTokens = (inv: ContextInventory): number =>
  alwaysSources(inv).reduce((n, s) => n + s.tokens, 0);

/**
 * What each step would carry right now, resolved by the same router a real run
 * uses. A task's agent depends on the task's own text; with no text this is the
 * agent a task with no domain signal lands on.
 */
export function stepLoads(inv: ContextInventory, agents: AgentMeta[], skills: SkillMeta[]): StepLoad[] {
  const fixed = fixedTokens(inv);
  const agentPart = (name: string | null): SizedPart | null => {
    if (!name) return null;
    const a = agents.find((x) => x.name === name);
    return a ? { name: a.name, tokens: estimateTokens(a.body), path: a.path } : null;
  };
  const skillPart = (s: SkillMeta | null): SizedPart | null =>
    s ? { name: s.name, tokens: estimateTokens(skillSystemBlock(s)), path: s.path } : null;
  const build = (id: StepId, agent: SizedPart | null, list: (SizedPart | null)[]): StepLoad => {
    const seen = new Set<string>();
    const sk = list.filter((s): s is SizedPart => !!s && !seen.has(s.name) && !!seen.add(s.name));
    const stepTokens = (agent?.tokens ?? 0) + sk.reduce((n, s) => n + s.tokens, 0);
    return { id, agent, skills: sk, stepTokens, total: fixed + stepTokens };
  };
  const spec = (file: 'requirements' | 'plan') =>
    explainRoute({ kind: 'spec-file', file, specKind: 'feature' }, agents, skills, 'feature');
  const req = spec('requirements');
  const plan = spec('plan');
  const task = explainRoute({ kind: 'task-execute' }, agents, skills, 'feature');
  return [
    build('chat', null, []),
    build('requirements', agentPart(req.agent.name), [skillPart(req.governingSkill), skillPart(req.formatSkill)]),
    build('plan', agentPart(plan.agent.name), [skillPart(plan.governingSkill), skillPart(plan.formatSkill)]),
    build('task', agentPart(task.agent.name), [skillPart(task.governingSkill), skillPart(task.formatSkill)]),
    build('review', agentPart(routeAgent({ kind: 'review' }, agents).name), [skillPart(routeReviewSkill(skills))]),
  ];
}

// ---------------------------------------------------------------------------
// Measured
// ---------------------------------------------------------------------------

/** Which step a recorded run belongs to, from the `source` its caller stamped on it. */
export function stepOfRun(r: Pick<RunUsageRow, 'source' | 'kind'>): StepId | null {
  const s = r.source ?? '';
  if (s === 'chat') return 'chat';
  if (s === 'spec:requirements' || s === 'spec:bugfix') return 'requirements';
  if (s === 'spec:plan' || s === 'spec:tasks') return 'plan';
  if (s.startsWith('task:') || r.kind === 'task') return 'task';
  if (s === 'review' || r.kind === 'review') return 'review';
  return null;
}

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

export interface StepMeasure {
  runs: number;
  /** Median of the runs' peak context. */
  peak: number;
  max: number;
}

export interface Measured {
  /** Runs that reported a context peak. */
  runs: RunUsageRow[];
  window: number;
  byStep: Partial<Record<StepId, StepMeasure>>;
  /** The smallest peak on record — an upper bound on the true fixed load. */
  lightest: number | null;
  /** Runs past `TIGHT` of their window. */
  tight: RunUsageRow[];
  /** Share of all prompt tokens that were read from the cache (0–1), or null with no data. */
  cacheShare: number | null;
  /** Largest peaks first. */
  heaviest: RunUsageRow[];
}

export function measure(rows: RunUsageRow[]): Measured {
  const runs = rows.filter((r) => (r.context_tokens ?? 0) > 0);
  const window = Math.max(DEFAULT_WINDOW, ...runs.map((r) => r.context_window ?? 0));
  const byStep: Measured['byStep'] = {};
  for (const id of STEP_IDS) {
    const peaks = runs.filter((r) => stepOfRun(r) === id).map((r) => r.context_tokens ?? 0);
    if (peaks.length) byStep[id] = { runs: peaks.length, peak: median(peaks), max: Math.max(...peaks) };
  }
  let read = 0;
  let prompt = 0;
  for (const r of rows) {
    read += r.cache_read_tokens ?? 0;
    prompt += (r.input_tokens ?? 0) + (r.cache_read_tokens ?? 0) + (r.cache_write_tokens ?? 0);
  }
  return {
    runs,
    window,
    byStep,
    lightest: runs.length ? Math.min(...runs.map((r) => r.context_tokens ?? 0)) : null,
    tight: runs.filter((r) => (r.context_tokens ?? 0) / (r.context_window || window) >= TIGHT),
    cacheShare: prompt > 0 ? read / prompt : null,
    heaviest: [...runs].sort((a, b) => (b.context_tokens ?? 0) - (a.context_tokens ?? 0)).slice(0, 8),
  };
}

// ---------------------------------------------------------------------------
// Advice
// ---------------------------------------------------------------------------

export type AdviceAction =
  | { kind: 'file'; path: string }
  | { kind: 'library'; section: 'steering' | 'settings' | 'agents' | 'skills' };

/** The kinds of thing that fill a run's window — each has its own colour and icon in the view. */
export type CtxType = 'cli' | 'memory' | 'steering' | 'agent' | 'skills' | 'mcp';

export const typeOfSource = (s: Pick<ContextSource, 'group'>): CtxType =>
  s.group === 'base' ? 'cli' : s.group;

/** The fixed load split by type, plus what one step adds — the segments every chart stacks. */
export function loadByType(inv: ContextInventory, step?: StepLoad): Record<Exclude<CtxType, 'mcp'>, number> {
  const sum = (t: CtxType) =>
    alwaysSources(inv).filter((s) => typeOfSource(s) === t).reduce((n, s) => n + s.tokens, 0);
  return {
    cli: sum('cli'),
    memory: sum('memory'),
    steering: sum('steering'),
    agent: step?.agent?.tokens ?? 0,
    skills: step?.skills.reduce((n, s) => n + s.tokens, 0) ?? 0,
  };
}

export interface Advice {
  id: string;
  /** What kind of context the advice is about (null: the measured runs). */
  type: CtxType | null;
  /** `act` waits on the user (the one orange on the screen); `note` is information. */
  tone: 'act' | 'note';
  title: string;
  body: string;
  /** Tokens it could take off a run, when that can be put in a number. */
  saves?: number;
  /** What the saving is per: every run, or one kind of run. */
  per?: string;
  action?: AdviceAction & { label: string };
}

/** A single always-on file this large is worth splitting. */
const HEAVY_MEMORY = 4_000;
const HEAVY_STEERING = 2_000;
const HEAVY_AGENT = 2_000;
const HEAVY_SKILL = 4_000;

const k = (n: number): string =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);

/**
 * Deterministic advice, largest saving first. Every rule reads a number that is
 * on the screen; none of it calls a model.
 */
export function advise(
  inv: ContextInventory,
  steps: StepLoad[],
  measured: Measured,
  skills: SkillMeta[],
  t: Translate
): Advice[] {
  const out: Advice[] = [];
  const always = alwaysSources(inv);
  const base = inv.sources.find((s) => s.reason === 'cli-base')?.tokens ?? 0;
  const everyRun = t('per run', 'por run');

  for (const s of always.filter((x) => x.duplicateOf)) {
    out.push({
      id: `dup:${s.id}`,
      type: typeOfSource(s),
      tone: 'act',
      title: t(`${s.label} is loaded twice`, `${s.label} se carga dos veces`),
      body: t(
        'The CLI reads it through an @import and Octo injects it again as steering. Drop the import, or rename the file so only one of them picks it up.',
        'El CLI lo lee por un @import y Octo lo vuelve a inyectar como steering. Sacá el import, o renombrá el archivo para que lo tome uno solo.'
      ),
      saves: s.tokens,
      per: everyRun,
      action: s.path ? { kind: 'file', path: s.path, label: t(`Open ${s.label}`, `Abrir ${s.label}`) } : undefined,
    });
  }

  for (const s of always.filter((x) => x.group === 'memory' && !x.duplicateOf && x.tokens >= HEAVY_MEMORY)) {
    const overBase = base > 0 && s.tokens > base;
    out.push({
      id: `heavy:${s.id}`,
      type: 'memory',
      tone: 'act',
      title: overBase
        ? t(`${s.label} weighs more than the whole CLI`, `${s.label} pesa más que el CLI entero`)
        : t(`${s.label} rides on every run`, `${s.label} viaja en cada run`),
      body: t(
        `≈ ${k(s.tokens)} tokens in every run, from chat to the last task. Keep commands and rules there; move reference material into steering docs set to "Claude decides", which cost one line each until they are needed.`,
        `≈ ${k(s.tokens)} tokens en cada run, del chat a la última tarea. Dejá ahí comandos y reglas; pasá el material de referencia a docs de steering «Claude decides», que cuestan una línea cada uno hasta que hacen falta.`
      ),
      // What is left after trimming to the threshold — a ceiling, not a promise.
      saves: s.tokens - HEAVY_MEMORY,
      per: everyRun,
      action: s.path ? { kind: 'file', path: s.path, label: t(`Open ${s.label}`, `Abrir ${s.label}`) } : undefined,
    });
  }

  const heavySteering = always.filter(
    (x) => x.group === 'steering' && !x.duplicateOf && x.reason !== 'steering-auto' && x.tokens >= HEAVY_STEERING
  );
  if (heavySteering.length) {
    const sum = heavySteering.reduce((n, s) => n + s.tokens, 0);
    out.push({
      id: 'steering:heavy',
      type: 'steering',
      tone: 'act',
      title: t(
        `${heavySteering.length} steering doc${heavySteering.length === 1 ? '' : 's'} always on: ${heavySteering.map((s) => s.label).join(', ')}`,
        `${heavySteering.length} doc${heavySteering.length === 1 ? '' : 's'} de steering siempre presente${heavySteering.length === 1 ? '' : 's'}: ${heavySteering.map((s) => s.label).join(', ')}`
      ),
      body: t(
        'Each one is in every prompt. A doc that only matters for part of the code can be "For matching files" or "Claude decides" instead.',
        'Cada uno está en todos los prompts. Un doc que sólo importa para una parte del código puede ser «For matching files» o «Claude decides».'
      ),
      saves: sum,
      per: everyRun,
      action: { kind: 'library', section: 'steering', label: 'Library › Steering' },
    });
  }

  const pinned = always.filter((x) => x.reason === 'steering-pinned');
  if (pinned.length) {
    out.push({
      id: 'steering:pins',
      type: 'steering',
      tone: 'act',
      title: t(
        `${pinned.length} pinned doc${pinned.length === 1 ? '' : 's'} still in every run`,
        `${pinned.length} doc${pinned.length === 1 ? '' : 's'} fijado${pinned.length === 1 ? '' : 's'} sigue${pinned.length === 1 ? '' : 'n'} en cada run`
      ),
      body: t(
        `${pinned.map((s) => s.label).join(', ')}. A pin is meant for a stretch of work; unpin when that work is done.`,
        `${pinned.map((s) => s.label).join(', ')}. Un pin es para un tramo de trabajo; sacalo cuando ese trabajo termina.`
      ),
      saves: pinned.reduce((n, s) => n + s.tokens, 0),
      per: everyRun,
      action: { kind: 'library', section: 'steering', label: 'Library › Steering' },
    });
  }

  const heavyAgents = new Map<string, { part: SizedPart; steps: StepId[] }>();
  for (const st of steps) {
    if (!st.agent || st.agent.tokens < HEAVY_AGENT) continue;
    const e = heavyAgents.get(st.agent.name) ?? { part: st.agent, steps: [] };
    e.steps.push(st.id);
    heavyAgents.set(st.agent.name, e);
  }
  for (const { part, steps: on } of heavyAgents.values()) {
    const where = on.map((id) => STEP_LABEL[id]).join(', ');
    out.push({
      id: `agent:${part.name}`,
      type: 'agent',
      tone: 'act',
      title: t(`${part.name} carries ≈ ${k(part.tokens)} into ${where}`, `${part.name} lleva ≈ ${k(part.tokens)} a ${where}`),
      body: t(
        'Its whole body enters the prompt whenever the router picks it. Routing reads only its name and description, so usage examples and long checklists in the body cost tokens without helping it get picked.',
        'Su cuerpo entero entra al prompt cada vez que el router lo elige. El routing sólo lee su nombre y su descripción, así que los ejemplos de uso y las listas largas del cuerpo cuestan tokens sin ayudar a que lo elijan.'
      ),
      saves: part.tokens - HEAVY_AGENT,
      per: t(`per ${where} run`, `por run de ${where}`),
      action: part.path ? { kind: 'file', path: part.path, label: t('Edit agent', 'Editar agent') } : undefined,
    });
  }

  for (const s of skills) {
    const tokens = estimateTokens(skillSystemBlock(s));
    if (tokens < HEAVY_SKILL) continue;
    out.push({
      id: `skill:${s.name}`,
      type: 'skills',
      tone: 'note',
      title: t(`Skill ${s.name} is ≈ ${k(tokens)}`, `La skill ${s.name} pesa ≈ ${k(tokens)}`),
      body: t(
        'It only loads when a run injects it — /skill in chat, or a task it matches. When it does, all of it goes in.',
        'Sólo se carga cuando un run la inyecta: /skill en el chat, o una tarea con la que coincide. Cuando pasa, entra entera.'
      ),
      action: { kind: 'file', path: s.path, label: t('Open skill', 'Abrir skill') },
    });
  }

  if (measured.tight.length) {
    out.push({
      id: 'measured:tight',
      type: null,
      tone: 'act',
      title: t(
        `${measured.tight.length} of ${measured.runs.length} measured runs passed ${Math.round(TIGHT * 100)}% of the window`,
        `${measured.tight.length} de ${measured.runs.length} runs medidos pasaron el ${Math.round(TIGHT * 100)}% de la ventana`
      ),
      body: t(
        'That close to the limit the CLI compacts and the run forgets its early reading. Those tasks are too large for one run: split them in the plan.',
        'Tan cerca del límite el CLI compacta y el run olvida lo que leyó al principio. Esas tareas son demasiado grandes para un run: partilas en el plan.'
      ),
    });
  }

  const mcp = inv.sources.find((s) => s.group === 'mcp');
  if (mcp) {
    const n = inv.mcpServers.length;
    out.push(
      mcp.load === 'always'
        ? {
            id: 'mcp:on',
            type: 'mcp',
            tone: 'act',
            title: t(`${n} MCP server${n === 1 ? '' : 's'} load into every run`, `${n} servidor${n === 1 ? '' : 'es'} MCP se cargan en cada run`),
            body: t(
              `${mcp.detail}. Their tool schemas go into the prompt before the task, and their size cannot be known without starting them. Turn them off for runs unless tasks call them.`,
              `${mcp.detail}. Los esquemas de sus tools entran al prompt antes de la tarea, y su tamaño no se puede saber sin arrancarlos. Apagalos para los runs salvo que las tareas los usen.`
            ),
            action: { kind: 'library', section: 'settings', label: 'Library › Settings' },
          }
        : {
            id: 'mcp:off',
            type: 'mcp',
            tone: 'note',
            title: t('MCP is off for runs', 'MCP apagado en los runs'),
            body: t(
              `Nothing to trim: runs start with --strict-mcp-config, so ${n} configured server${n === 1 ? ' stays' : 's stay'} out of the prompt.`,
              `Nada que recortar: los runs arrancan con --strict-mcp-config, así que ${n === 1 ? 'el servidor configurado queda' : `los ${n} servidores configurados quedan`} fuera del prompt.`
            ),
          }
    );
  }

  if (inv.backend === 'cli' && !inv.sources.some((s) => s.group === 'steering' && s.reason !== 'steering-root')) {
    out.push({
      id: 'steering:none',
      type: 'steering',
      tone: 'note',
      title: t('No steering installed', 'Sin steering instalado'),
      body: t(
        'There are no docs in .octo/steering, so all project context lives in CLAUDE.md — which cannot be made conditional.',
        'No hay docs en .octo/steering, así que todo el contexto del proyecto vive en CLAUDE.md, que no se puede condicionar.'
      ),
      action: { kind: 'library', section: 'steering', label: 'Library › Steering' },
    });
  }

  // A measured floor well above the inventory means something loads that these files do not explain.
  const fixed = fixedTokens(inv);
  if (measured.lightest != null && measured.lightest > fixed * 1.5 + 8_000) {
    out.push({
      id: 'measured:floor',
      type: null,
      tone: 'note',
      title: t(
        `The lightest run on record peaked at ${k(measured.lightest)}, against ≈ ${k(fixed)} listed here`,
        `El run más liviano registrado llegó a ${k(measured.lightest)}, contra ≈ ${k(fixed)} listados acá`
      ),
      body: t(
        'Either every run reads a lot before it answers, or something outside this inventory is in the prompt (plugins, MCP servers enabled when those runs were made).',
        'O todos los runs leen mucho antes de responder, o hay algo fuera de este inventario en el prompt (plugins, servidores MCP activos cuando se hicieron esos runs).'
      ),
    });
  }

  const rank = (a: Advice) => (a.tone === 'act' ? 1_000_000 : 0) + (a.saves ?? 0);
  return out.sort((a, b) => rank(b) - rank(a));
}
