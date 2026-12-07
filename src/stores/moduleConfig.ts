import { create } from 'zustand';
import { setRouterConfig, type RouterConfig } from '../lib/agentRouter';
import { tr } from '../lib/i18n';

// User-tunable configuration for Library › Agents / Skills / Routing.
// Purely renderer-side and persisted to localStorage (same pattern as
// `models.ts`). The routing-relevant subset is pushed into the agent router via
// `setRouterConfig`, so every run (chat, task, hook) picks it up automatically
// without touching the IPC boundary.

/** Actions the router can be configured for — used by per-action agent pins. */
export type RoutableAction =
  | 'requirements'
  | 'bugfix'
  | 'plan'
  | 'task-execute'
  | 'task-refine'
  | 'polish'
  | 'audit'
  | 'review';

// `label` / `hint` are getters so they are read at render time and follow the
// interface language; the array keeps the shape every caller already uses.
const action = (key: RoutableAction, label: [string, string], hint: [string, string]) => ({
  key,
  get label() {
    return tr(label[0], label[1]);
  },
  get hint() {
    return tr(hint[0], hint[1]);
  },
});

export const ROUTABLE_ACTIONS: { key: RoutableAction; label: string; hint: string }[] = [
  action(
    'requirements',
    ['Requirements', 'Requirements'],
    ['Draft and refine a feature\'s requirements', 'Redactar y ajustar los requirements de una feature']
  ),
  action(
    'bugfix',
    ['Bug analysis', 'Análisis de bug'],
    ['Analyse a bug report', 'Analizar un reporte de bug']
  ),
  action(
    'plan',
    ['Plan', 'Plan'],
    ['Draft the technical plan and its tasks', 'Redactar el plan técnico y sus tareas']
  ),
  action(
    'task-execute',
    ['Running a task', 'Ejecutar una tarea'],
    ['Do the work of one task', 'Hacer el trabajo de una tarea']
  ),
  action(
    'task-refine',
    ['Adjusting a task', 'Ajustar una tarea'],
    ['Change a finished task from your feedback', 'Cambiar una tarea terminada según tu feedback']
  ),
  action(
    'polish',
    ['Polish', 'Pulido'],
    ['Final pass when every task is done', 'Pasada final cuando todas las tareas terminaron']
  ),
  action(
    'audit',
    ['Audit', 'Auditoría'],
    [
      'Check that the spec and the code still agree (reads only)',
      'Revisar que el spec y el código sigan coincidiendo (solo lectura)',
    ]
  ),
  action(
    'review',
    ['Code review', 'Code review'],
    ['Review a branch or PR diff (reads only)', 'Revisar el diff de una branch o PR (solo lectura)']
  ),
];

export interface ModuleConfig extends RouterConfig {
  /** action key → pinned agent name (empty = auto-route) */
  pinnedAgents: Partial<Record<RoutableAction, string>>;
}

export const DEFAULTS: ModuleConfig = {
  workspaceBonus: 0.5,
  specialistThreshold: 2,
  localFirst: true,
  pinnedAgents: {},
  skillInjection: true,
  domainSkillInjection: true,
  domainSkillThreshold: 2,
  disabledSkills: [],
};

const KEY = 'octo.moduleConfig';

function load(): ModuleConfig {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return migrate({ ...DEFAULTS, ...(JSON.parse(v) as Partial<ModuleConfig>) });
  } catch {
    // ignore
  }
  return { ...DEFAULTS };
}

/**
 * Pins used to be keyed by the `design` and `tasks` actions; both collapsed into
 * `plan` when the design and task documents merged. Carry a pinned agent over
 * rather than silently dropping the user's choice.
 */
function migrate(c: ModuleConfig): ModuleConfig {
  const pins = c.pinnedAgents as Record<string, string>;
  if (!pins.plan && (pins.design || pins.tasks)) pins.plan = pins.design ?? pins.tasks;
  delete pins.design;
  delete pins.tasks;
  return c;
}
function save(c: ModuleConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // ignore
  }
}

/** Push the routing-relevant slice into the pure router module. */
function syncRouter(c: ModuleConfig) {
  setRouterConfig({
    workspaceBonus: c.workspaceBonus,
    specialistThreshold: c.specialistThreshold,
    localFirst: c.localFirst,
    pinnedAgents: c.pinnedAgents as Record<string, string>,
    skillInjection: c.skillInjection,
    domainSkillInjection: c.domainSkillInjection,
    domainSkillThreshold: c.domainSkillThreshold,
    disabledSkills: c.disabledSkills,
  });
}

interface ModuleConfigStore {
  config: ModuleConfig;
  set: <K extends keyof ModuleConfig>(key: K, value: ModuleConfig[K]) => void;
  pinAgent: (action: RoutableAction, agent: string | null) => void;
  toggleSkill: (name: string, enabled: boolean) => void;
  reset: () => void;
}

// Prime the router with persisted config before any run happens.
const initial = load();
syncRouter(initial);

export const useModuleConfig = create<ModuleConfigStore>((set, get) => ({
  config: initial,
  set: (key, value) =>
    set((s) => {
      const config = { ...s.config, [key]: value };
      save(config);
      syncRouter(config);
      return { config };
    }),
  pinAgent: (action, agent) =>
    set((s) => {
      const pinnedAgents = { ...s.config.pinnedAgents };
      if (agent) pinnedAgents[action] = agent;
      else delete pinnedAgents[action];
      const config = { ...s.config, pinnedAgents };
      save(config);
      syncRouter(config);
      return { config };
    }),
  toggleSkill: (name, enabled) =>
    set((s) => {
      const set0 = new Set(s.config.disabledSkills);
      if (enabled) set0.delete(name);
      else set0.add(name);
      const config = { ...s.config, disabledSkills: [...set0] };
      save(config);
      syncRouter(config);
      return { config };
    }),
  reset: () =>
    set(() => {
      const config = { ...DEFAULTS };
      save(config);
      syncRouter(config);
      return { config };
    }),
}));
