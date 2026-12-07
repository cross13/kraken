import { useEffect, useMemo, useState } from 'react';
import { Bot, Plus, Cpu, Wrench, MessageSquarePlus, Check, Pin, Pencil, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useChat } from '../../stores/chat';
import { useUi } from '../../stores/ui';
import { useModuleConfig, ROUTABLE_ACTIONS } from '../../stores/moduleConfig';
import { Markdown } from '../Markdown';
import { ConfirmButton } from '../ConfirmButton';
import { agentScaffold, agentPath, slugify, actionsRoutingTo } from '../../lib/library';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';
import type { AgentMeta } from '../../../electron/shared/types';
import {
  ModuleHeader,
  ModuleSection,
  Explainer,
  Callout,
  ScopeChip,
  ListSearch,
  ListGroupLabel,
  VERB_BTN,
  VERB_BTN_DANGER,
  PRIMARY_BTN,
} from '../ModuleShell';

export function AgentsStudio() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const agents = useWorkspace((s) => s.allAgents);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // An agent is edited in a file tab, outside this screen: re-read the library
  // when coming back so the list shows what is on disk.
  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? agents.filter(
          (a) => a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)
        )
      : agents;
  }, [agents, query]);

  const workspaceAgents = filtered.filter((a) => a.scope === 'workspace' && !a.repo);
  // Agents a repository of the workspace brings: they route only for that repository's tasks.
  const repoIds = [...new Set(filtered.map((a) => a.repo).filter(Boolean) as string[])];
  const globalAgents = filtered.filter((a) => a.scope === 'global');

  const selected =
    (!creating && agents.find((a) => a.path === selectedPath)) || filtered[0] || null;

  const select = (a: AgentMeta) => {
    setCreating(false);
    setSelectedPath(a.path);
  };

  const explainer = [
    {
      heading: t('What an agent is', 'Qué es un agent'),
      body: t(
        'A markdown file in .claude/agents/ — a header (name, description, model, tools) and a body that becomes the instructions Claude runs with. Agents in this project win over the ones in ~/.claude with the same name.',
        'Un archivo markdown en .claude/agents/ — un encabezado (name, description, model, tools) y un cuerpo que pasa a ser las instrucciones con las que corre Claude. Los agents de este proyecto le ganan a los de ~/.claude con el mismo nombre.'
      ),
    },
    {
      heading: t('How one gets picked', 'Cómo se elige uno'),
      body: t(
        'Automatically. An @agent written on a task wins, then the one chosen in the Assistant, then a pin, then the agent whose name and description best fit the work (this project\'s agents first). With nothing installed, plain Claude does it.',
        'Solo. Gana un @agent escrito en la tarea, después el elegido en el Assistant, después un pin, después el agent cuyo nombre y descripción mejor encajan con el trabajo (primero los de este proyecto). Sin nada instalado, lo hace Claude sin agent.'
      ),
    },
    {
      heading: t('Why the description matters', 'Por qué importa la descripción'),
      body: t(
        'Only the name and the description are compared with the work, so a "frontend" agent takes UI tasks. Library › Routing shows the choice for any task text; pins are there too.',
        'Solo el nombre y la descripción se comparan con el trabajo, así que un agent "frontend" se queda con las tareas de UI. Library › Routing muestra la elección para cualquier texto de tarea; los pins también están ahí.'
      ),
    },
    {
      heading: t('Making your own', 'Crear el tuyo'),
      body: t(
        'New agent writes a file in the right format; Edit file opens it in an editor tab. Octo\'s own agents are installed from the strip above.',
        'Nuevo agent escribe un archivo con el formato correcto; Editar archivo lo abre en una pestaña del editor. Los agents de Octo se instalan desde la franja de arriba.'
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Bot size={18} />}
        title="Agents"
        subtitle={t(
          `${agents.length} installed · specialists that carry out the work`,
          `${agents.length} instalados · especialistas que hacen el trabajo`
        )}
        actions={
          root && (
            <button onClick={() => setCreating(true)} className={PRIMARY_BTN}>
              <Plus size={13} /> {t('New agent', 'Nuevo agent')}
            </button>
          )
        }
      />

      {!root ? (
        <div className="flex-1 grid place-items-center text-[13px] text-faint">
          {t('Open a folder to manage agents.', 'Abrí una carpeta para administrar agents.')}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex">
          <div className="k-listpane border-r border-ink-800/40 flex flex-col min-h-0">
            <ListSearch
              value={query}
              onChange={setQuery}
              placeholder={t('Search agents…', 'Buscar agents…')}
            />
            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
              {agents.length === 0 ? (
                <p className="px-2 py-8 text-center text-[12px] text-faint leading-relaxed">
                  {t(
                    "No agents installed. Install Octo's defaults from the strip above, or create one with New agent.",
                    'No hay agents instalados. Instalá los defaults de Octo desde la franja de arriba, o creá uno con Nuevo agent.'
                  )}
                </p>
              ) : (
                <>
                  <AgentGroup
                    label={t('Project', 'Proyecto')}
                    agents={workspaceAgents}
                    selected={selected}
                    onSelect={select}
                  />
                  {repoIds.map((repo) => (
                    <AgentGroup
                      key={repo}
                      label={t(`Repository · ${repo}`, `Repositorio · ${repo}`)}
                      agents={filtered.filter((a) => a.repo === repo)}
                      selected={selected}
                      onSelect={select}
                    />
                  ))}
                  <AgentGroup
                    label="Global"
                    agents={globalAgents}
                    selected={selected}
                    onSelect={select}
                  />
                </>
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 overflow-y-auto">
            <div className="k-wide py-6">
              <Explainer points={explainer} />
              {creating ? (
                <NewAgentForm
                  onCancel={() => setCreating(false)}
                  onCreated={(p) => {
                    setSelectedPath(p);
                    setCreating(false);
                  }}
                />
              ) : selected ? (
                <AgentDetail key={selected.path} agent={selected} agents={agents} />
              ) : (
                <div className="text-[13px] text-faint">
                  {t('Select an agent, or create a new one.', 'Elegí un agent, o creá uno nuevo.')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AgentGroup({
  label,
  agents,
  selected,
  onSelect,
}: {
  label: string;
  agents: AgentMeta[];
  selected: AgentMeta | null;
  onSelect: (a: AgentMeta) => void;
}) {
  const t = useT();
  const pinnedAgents = useModuleConfig((s) => s.config.pinnedAgents);
  const pinnedNames = new Set(Object.values(pinnedAgents));
  if (agents.length === 0) return null;
  return (
    <div>
      <ListGroupLabel>
        {label} · {agents.length}
      </ListGroupLabel>
      <div className="space-y-0.5">
        {agents.map((a) => {
          const active = selected?.path === a.path;
          return (
            <button
              key={a.path}
              onClick={() => onSelect(a)}
              className={cn(
                'w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left transition',
                active ? 'bg-accent/12 ring-1 ring-accent/30' : 'hover:bg-elev/60'
              )}
            >
              <Bot size={13} className={cn('mt-0.5 shrink-0', active ? 'text-accent' : 'text-dim')} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12.5px] text-ink-100 font-medium truncate">{a.name}</span>
                  {pinnedNames.has(a.name) && (
                    <span title={t('Pinned to a step', 'Fijado a un paso')} className="shrink-0">
                      <Pin size={10} className="text-accent" />
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-faint leading-snug line-clamp-2">{a.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AgentDetail({ agent, agents }: { agent: AgentMeta; agents: AgentMeta[] }) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const selectedAgent = useChat((s) => s.selectedAgent);
  const setSelectedAgent = useChat((s) => s.setSelectedAgent);
  const openFile = useUi((s) => s.openFile);
  const openLibrary = useUi((s) => s.openLibrary);
  const pinned = useModuleConfig((s) => s.config.pinnedAgents);
  const pinAgent = useModuleConfig((s) => s.pinAgent);

  useEffect(() => {
    window.octo.agents.read(agent.path).then(setBody, () => setBody(''));
    // `agent.body` changes when the file was edited in a tab and the library re-read.
  }, [agent.path, agent.body]);

  const isChatAgent = selectedAgent === agent.name;
  const bestFor = useMemo(() => actionsRoutingTo(agent.name, agents), [agent.name, agents]);
  const pinnedActions = ROUTABLE_ACTIONS.filter((a) => pinned[a.key] === agent.name);

  const remove = async () => {
    if (!root) return;
    setErr(null);
    try {
      await window.octo.agents.delete(root, agent.path);
      // A pin or an Assistant choice naming a file that is gone would route to nothing.
      for (const a of pinnedActions) pinAgent(a.key, null);
      if (isChatAgent) setSelectedAgent(null);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      <div className="flex items-start gap-3 mb-4">
        <div className="w-11 h-11 grid place-items-center rounded-xl bg-accent/12 text-accent shrink-0">
          <Bot size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[19px] font-bold text-ink-50 truncate">{agent.name}</h2>
            <ScopeChip scope={agent.scope} />
          </div>
          <p className="text-[13px] text-dim mt-0.5 leading-relaxed">{agent.description}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          <button onClick={() => openFile(agent.path)} className={VERB_BTN}>
            <Pencil size={12} /> {t('Edit file', 'Editar archivo')}
          </button>
          <ConfirmButton
            onConfirm={remove}
            detail={t(
              `Delete ${agent.path}? The file is removed from disk and no run can use this agent again.`,
              `¿Borrar ${agent.path}? El archivo se elimina del disco y ningún run puede volver a usar este agent.`
            )}
            confirmLabel={t('Yes, delete', 'Sí, borrar')}
            className={VERB_BTN_DANGER}
            stack
          >
            <Trash2 size={12} /> {t('Delete', 'Borrar')}
          </ConfirmButton>
        </div>
      </div>

      {err && <p className="text-[12px] text-bad mb-3">{err}</p>}

      <div className="flex flex-wrap items-center gap-2 mb-5">
        {agent.model && (
          <span
            title={t('The model this agent asks for', 'El modelo que pide este agent')}
            className="flex items-center gap-1.5 text-[11.5px] text-dim px-2.5 py-1 rounded-lg bg-elev"
          >
            <Cpu size={12} className="text-accent" /> {agent.model}
          </span>
        )}
        {agent.tools && agent.tools.length > 0 && (
          <span
            title={agent.tools.join(', ')}
            className="flex items-center gap-1.5 text-[11.5px] text-dim px-2.5 py-1 rounded-lg bg-elev"
          >
            <Wrench size={12} className="text-accent" />{' '}
            {t(`${agent.tools.length} tools`, `${agent.tools.length} herramientas`)}
          </span>
        )}
        <button
          onClick={() => setSelectedAgent(isChatAgent ? null : agent.name)}
          aria-pressed={isChatAgent}
          title={t(
            'Have the Assistant answer as this agent',
            'Que el Assistant responda como este agent'
          )}
          className={cn(
            'flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-lg font-medium transition',
            isChatAgent ? 'bg-accent/12 text-accent ring-1 ring-accent/30' : 'bg-elev text-dim hover:text-ink-50'
          )}
        >
          {isChatAgent ? <Check size={12} /> : <MessageSquarePlus size={12} />}
          {isChatAgent
            ? t('Used in the Assistant', 'En uso en el Assistant')
            : t('Use in the Assistant', 'Usar en el Assistant')}
        </button>
      </div>

      <ModuleSection
        title={t('Picked for', 'Se elige para')}
        desc={t(
          'The steps this agent is chosen for automatically, with the agents installed right now.',
          'Los pasos para los que este agent se elige solo, con los agents instalados ahora.'
        )}
      >
        {bestFor.length === 0 ? (
          <Callout>
            {t(
              `No step picks it on its own — it runs when you name it (@${agent.name} on a task, or in the Assistant) or pin it.`,
              `Ningún paso lo elige solo — corre cuando lo nombrás (@${agent.name} en una tarea, o en el Assistant) o lo fijás.`
            )}
          </Callout>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {bestFor.map((a) => (
              <span
                key={a.key}
                className="text-[11.5px] px-2.5 py-1 rounded-lg bg-good/12 text-good font-medium"
              >
                {a.label}
              </span>
            ))}
          </div>
        )}
        <p className="text-[11.5px] text-faint mt-2.5">
          {pinnedActions.length > 0
            ? t(
                `Pinned to: ${pinnedActions.map((a) => a.label).join(', ')} — `,
                `Fijado a: ${pinnedActions.map((a) => a.label).join(', ')} — `
              )
            : t('Not pinned to any step — ', 'No está fijado a ningún paso — ')}
          <button onClick={() => openLibrary('routing')} className="text-accent hover:underline">
            {t('change in Routing', 'cambiar en Routing')}
          </button>
        </p>
      </ModuleSection>

      <ModuleSection
        title={t('Instructions', 'Instrucciones')}
        desc={t(
          'The file as it is on disk — what Claude runs with when this agent is picked.',
          'El archivo tal como está en disco — con lo que corre Claude cuando se elige este agent.'
        )}
      >
        <div className="rounded-xl bg-ink-950 ring-1 ring-ink-800/40 px-5 py-4">
          <Markdown source={body} />
        </div>
      </ModuleSection>
    </div>
  );
}

/** Inline create form — same place and shape as Steering's "New doc". */
function NewAgentForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (path: string) => void;
}) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const agents = useWorkspace((s) => s.agents);
  const openFile = useUi((s) => s.openFile);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const slug = slugify(name);
  const exists = agents.some((a) => a.name === slug || a.name === name.trim());

  const create = async (thenEdit: boolean) => {
    if (!root || !name.trim() || exists) return;
    setBusy(true);
    setErr(null);
    try {
      const path = agentPath(root, slug);
      await window.octo.fs.write(path, agentScaffold(slug, description.trim()));
      await refreshAll();
      onCreated(path);
      if (thenEdit) openFile(path);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 className="font-display text-[19px] font-bold text-ink-50 mb-1">
        {t('New agent', 'Nuevo agent')}
      </h2>
      <p className="text-[12px] text-dim mb-4">
        {t(
          'Writes a starter file in Claude Code\'s format. The name and description decide when it is picked; the body — which you write next, in the editor — decides how it behaves.',
          'Escribe un archivo inicial con el formato de Claude Code. El nombre y la descripción deciden cuándo se elige; el cuerpo — que escribís después, en el editor — decide cómo se comporta.'
        )}
      </p>
      <LibField label={t('Name', 'Nombre')}>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('e.g. frontend-specialist', 'ej. frontend-specialist')}
          className="lib-input"
        />
        {name.trim() && (
          <p className="text-[11px] text-faint mt-1">
            → <span className="font-mono text-dim">.claude/agents/{slug}.md</span>
            {exists && (
              <span className="text-bad ml-2">
                {t('an agent with this name exists', 'ya existe un agent con este nombre')}
              </span>
            )}
          </p>
        )}
      </LibField>
      <LibField label={t('Description — when to use it', 'Descripción — cuándo usarlo')}>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t(
            'Use for React/Tailwind UI work — components, styling, accessibility…',
            'Para trabajo de UI con React/Tailwind — componentes, estilos, accesibilidad…'
          )}
          className="lib-input min-h-[80px] resize-none"
        />
      </LibField>
      {err && <p className="text-[12px] text-bad mb-3">{err}</p>}
      <div className="flex items-center justify-end gap-2">
        <button onClick={onCancel} className="text-[12px] px-3 h-8 rounded-lg text-dim hover:text-ink-50">
          {t('Cancel', 'Cancelar')}
        </button>
        <button
          onClick={() => void create(false)}
          disabled={!name.trim() || exists || busy}
          className={VERB_BTN}
        >
          {t('Create', 'Crear')}
        </button>
        <button
          onClick={() => void create(true)}
          disabled={!name.trim() || exists || busy}
          className={PRIMARY_BTN}
        >
          <Pencil size={13} />
          {busy ? t('Creating…', 'Creando…') : t('Create and edit', 'Crear y editar')}
        </button>
      </div>
    </div>
  );
}

// Shared dialog chrome + fields (also used by the Appearance studio).
export function LibDialogShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[14vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className="w-full max-w-[460px] rounded-2xl bg-panel shadow-card ring-1 ring-ink-50/[0.06] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-[16px] font-bold text-ink-50 mb-4">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function LibField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <div className="block text-[11px] uppercase tracking-wide text-faint mb-1.5">{label}</div>
      {children}
    </div>
  );
}
