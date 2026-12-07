import { useMemo, useState } from 'react';
import { Zap, Plus, Bot, Terminal } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';
import type { HookConfig } from '../../../electron/shared/types';
import {
  ModuleHeader,
  ModuleSection,
  Explainer,
  ListSearch,
  ListGroupLabel,
  PRIMARY_BTN,
} from '../ModuleShell';
import { HookEditor, hookTriggers } from './HookEditor';

/**
 * Hooks — list on the left, the hook's form on the right, like the other
 * studios. One click selects a hook and its form is the editor: there is no
 * separate read view to double-click out of.
 */
export function HooksStudio() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const hooks = useWorkspace((s) => s.hooks);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const triggers = hookTriggers(t);
  const triggerLabel = (h: HookConfig) =>
    triggers.find((x) => x.trigger === h.trigger)?.label ?? h.trigger;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? hooks.filter(
          (h) =>
            (h.title || h.id).toLowerCase().includes(q) ||
            (h.description ?? '').toLowerCase().includes(q)
        )
      : hooks;
  }, [hooks, query]);

  const selected =
    (!creating && hooks.find((h) => h.id === selectedId)) || (!creating && filtered[0]) || null;
  const showNew = creating || hooks.length === 0;

  const groups = [
    { label: t('Project', 'Proyecto'), items: filtered.filter((h) => h.scope === 'workspace') },
    { label: 'Global', items: filtered.filter((h) => h.scope === 'global') },
  ];

  const explainer = [
    {
      heading: t('What a hook is', 'Qué es un hook'),
      body: t(
        'A small file in .octo/hooks/ that starts a Claude run — or a shell command — on its own when something happens in the app.',
        'Un archivo chico en .octo/hooks/ que arranca un run de Claude — o un comando de shell — por su cuenta cuando pasa algo en la app.'
      ),
    },
    {
      heading: t('When they run', 'Cuándo corren'),
      body: t(
        'When a spec moves to its next phase or is finished, when a task or a whole wave finishes, when you save a spec file in the app — or only when you press Run now.',
        'Cuando un spec pasa de fase o se termina, cuando termina una tarea o una wave entera, cuando guardás un archivo del spec en la app — o solo cuando apretás Correr ahora.'
      ),
    },
    {
      heading: t('Waiting or in the background', 'Esperando o en segundo plano'),
      body: t(
        'A hook marked "wait for it" holds Run all between waves until it finishes — run the tests before going on, for instance. The others run in the background and show up in History.',
        'Un hook marcado "esperarlo" frena Run all entre waves hasta que termina — correr los tests antes de seguir, por ejemplo. Los demás corren en segundo plano y aparecen en History.'
      ),
    },
    {
      heading: t('It cannot loop', 'No puede entrar en loop'),
      body: t(
        'What a hook writes does not count as a save in the app, so a save hook cannot set itself off, and every hook has a short pause before it can run again.',
        'Lo que escribe un hook no cuenta como un guardado en la app, así que un hook de guardado no puede dispararse a sí mismo, y cada hook tiene una pausa corta antes de poder volver a correr.'
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Zap size={18} />}
        title="Hooks"
        subtitle={t(
          `${hooks.length} set up · runs that start on their own`,
          `${hooks.length} configurados · runs que arrancan solos`
        )}
        actions={
          root && (
            <button onClick={() => setCreating(true)} className={PRIMARY_BTN}>
              <Plus size={13} /> {t('New hook', 'Nuevo hook')}
            </button>
          )
        }
      />

      {!root ? (
        <div className="flex-1 grid place-items-center text-[13px] text-faint">
          {t('Open a folder to manage hooks.', 'Abrí una carpeta para administrar hooks.')}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex">
          <div className="k-listpane border-r border-ink-800/40 flex flex-col min-h-0">
            <ListSearch
              value={query}
              onChange={setQuery}
              placeholder={t('Search hooks…', 'Buscar hooks…')}
            />
            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
              {hooks.length === 0 ? (
                <p className="px-2 py-8 text-center text-[12px] text-faint leading-relaxed">
                  {t(
                    "No hooks yet. Install Octo's defaults from the strip above (a check after each wave, a changelog when a spec is finished), or create one on the right.",
                    'Todavía no hay hooks. Instalá los defaults de Octo desde la franja de arriba (un chequeo después de cada wave, un changelog cuando se termina un spec), o creá uno a la derecha.'
                  )}
                </p>
              ) : (
                groups.map(
                  (g) =>
                    g.items.length > 0 && (
                      <div key={g.label}>
                        <ListGroupLabel>
                          {g.label} · {g.items.length}
                        </ListGroupLabel>
                        <div className="space-y-0.5">
                          {g.items.map((h) => (
                            <HookRow
                              key={h.path}
                              hook={h}
                              triggerLabel={triggerLabel(h)}
                              active={selected?.id === h.id}
                              onSelect={() => {
                                setCreating(false);
                                setSelectedId(h.id);
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )
                )
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 overflow-y-auto">
            <div className="k-wide py-6">
              <Explainer points={explainer} />
              {showNew ? (
                <HookEditor
                  key="new"
                  onSaved={(id) => {
                    setCreating(false);
                    setSelectedId(id);
                  }}
                  onCancel={hooks.length > 0 ? () => setCreating(false) : undefined}
                />
              ) : selected ? (
                <HookEditor
                  key={selected.id}
                  hookId={selected.id}
                  onSaved={(id) => setSelectedId(id)}
                  onDeleted={() => setSelectedId(null)}
                />
              ) : null}

              <div className="mt-8">
                <ModuleSection
                  title={t('What can start a hook', 'Qué puede arrancar un hook')}
                  desc={t(
                    'The events a hook can run on. The grey word is the id written in the file.',
                    'Los eventos con los que puede correr un hook. La palabra gris es el id que se escribe en el archivo.'
                  )}
                >
                  <div className="grid sm:grid-cols-2 gap-1.5">
                    {triggers.map((x) => (
                      <div key={x.trigger} className="rounded-lg bg-elev/40 px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <Zap size={11} className="text-accent shrink-0" />
                          <span className="text-[12px] font-medium text-ink-100">{x.label}</span>
                          <code className="ml-auto font-mono text-[10px] text-faint">{x.trigger}</code>
                        </div>
                        <p className="text-[11px] text-faint mt-0.5">{x.desc}</p>
                      </div>
                    ))}
                  </div>
                </ModuleSection>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function HookRow({
  hook,
  triggerLabel,
  active,
  onSelect,
}: {
  hook: HookConfig;
  triggerLabel: string;
  active: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const refreshAll = useWorkspace((s) => s.refreshAll);

  const toggle = async () => {
    if (!root) return;
    await window.octo.hooks.toggle(root, hook.id, !hook.enabled);
    await refreshAll();
  };

  return (
    <div
      className={cn(
        'flex items-start gap-1 rounded-lg transition',
        active ? 'bg-accent/12 ring-1 ring-accent/30' : 'hover:bg-elev/60'
      )}
    >
      <button onClick={onSelect} className="min-w-0 flex-1 flex items-start gap-2 px-2.5 py-2 text-left">
        {hook.actionType === 'run-command' ? (
          <Terminal size={13} className={cn('mt-0.5 shrink-0', active ? 'text-accent' : 'text-dim')} />
        ) : (
          <Bot size={13} className={cn('mt-0.5 shrink-0', active ? 'text-accent' : 'text-dim')} />
        )}
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block text-[12.5px] font-medium truncate',
              hook.enabled ? 'text-ink-100' : 'text-ink-500'
            )}
          >
            {hook.title || hook.id}
          </span>
          <span className="block text-[11px] text-faint leading-snug line-clamp-2">
            {triggerLabel}
            {hook.blocking && ` · ${t('the next wave waits for it', 'la wave siguiente lo espera')}`}
          </span>
        </span>
      </button>
      <button
        onClick={() => void toggle()}
        role="switch"
        aria-checked={hook.enabled}
        aria-label={
          hook.enabled
            ? t(`Turn off ${hook.title || hook.id}`, `Apagar ${hook.title || hook.id}`)
            : t(`Turn on ${hook.title || hook.id}`, `Encender ${hook.title || hook.id}`)
        }
        title={hook.enabled ? t('On — click to turn off', 'Encendido — clic para apagar') : t('Off — click to turn on', 'Apagado — clic para encender')}
        className={cn(
          'w-8 h-[18px] rounded-full p-0.5 transition shrink-0 mt-2.5 mr-2',
          hook.enabled ? 'bg-accent' : 'bg-ink-700'
        )}
      >
        <span
          className={cn(
            'block w-3.5 h-3.5 rounded-full bg-white transition-transform',
            hook.enabled && 'translate-x-3.5'
          )}
        />
      </button>
    </div>
  );
}
