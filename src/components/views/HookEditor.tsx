import { ConfirmButton } from '../ConfirmButton';
import { useEffect, useRef, useState } from 'react';
import { Zap, Save, Trash2, Play, Sparkles, Loader2, Check, AlertTriangle } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useT, type Translate } from '../../lib/i18n';
import { slugify } from '../../lib/library';
import { ScopeChip, VERB_BTN, VERB_BTN_DANGER, PRIMARY_BTN } from '../ModuleShell';
import type { HookConfig, HookTrigger, HookActionType } from '../../../electron/shared/types';

/** The events a hook can listen for, in the words the list and the editor share. */
export function hookTriggers(t: Translate): { trigger: HookTrigger; label: string; desc: string }[] {
  return [
    {
      trigger: 'spec-advance',
      label: t('A spec moves to its next phase', 'Un spec pasa a la fase siguiente'),
      desc: t('When you approve Requirements or Plan.', 'Cuando aprobás Requirements o Plan.'),
    },
    {
      trigger: 'spec-done',
      label: t('A spec is finished', 'Un spec se termina'),
      desc: t('When its last task completes.', 'Cuando se completa su última tarea.'),
    },
    {
      trigger: 'task-complete',
      label: t('A task finishes', 'Una tarea termina'),
      desc: t('After each single task.', 'Después de cada tarea.'),
    },
    {
      trigger: 'wave-complete',
      label: t('A wave finishes', 'Una wave termina'),
      desc: t(
        'After a whole wave — a group of tasks that run together.',
        'Después de una wave entera — un grupo de tareas que corren juntas.'
      ),
    },
    {
      trigger: 'file-save-in-app',
      label: t('A spec file is saved', 'Se guarda un archivo del spec'),
      desc: t(
        'When you edit a spec document in the app (not when Claude writes it).',
        'Cuando editás un documento del spec en la app (no cuando lo escribe Claude).'
      ),
    },
    {
      trigger: 'manual',
      label: t('Only when I press Run now', 'Solo cuando aprieto Correr ahora'),
      desc: t('Never on its own.', 'Nunca por su cuenta.'),
    },
  ];
}

type Draft = Omit<HookConfig, 'scope' | 'path'>;

const EMPTY: Draft = {
  id: '',
  title: '',
  description: '',
  trigger: 'manual',
  enabled: true,
  actionType: 'ask-claude',
  agent: null,
  instructions: '',
  command: '',
  blocking: false,
};

type RunState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done' }
  | { kind: 'error'; message?: string };

/**
 * The hook form. Rendered inline in Library › Hooks (the studio passes
 * `onSaved` / `onDeleted` to move its selection) and, for older callers, in the
 * `{kind:'hook'}` overlay, where it falls back to driving the overlay itself.
 */
export function HookEditor({
  hookId,
  onSaved,
  onDeleted,
  onCancel,
}: {
  hookId?: string;
  onSaved?: (id: string) => void;
  onDeleted?: () => void;
  onCancel?: () => void;
}) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const hooks = useWorkspace((s) => s.hooks);
  const agents = useWorkspace((s) => s.agents);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const openOverlay = useUi((s) => s.openOverlay);
  const closeOverlay = useUi((s) => s.closeOverlay);

  const existing = hookId ? hooks.find((h) => h.id === hookId) : undefined;
  const [initial, setInitial] = useState<Draft>(EMPTY);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [nl, setNl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [run, setRun] = useState<RunState>({ kind: 'idle' });
  const [gen, setGen] = useState<RunState>({ kind: 'idle' });
  const isNew = !hookId;

  // Reload the form only when the hook on disk changes — not on every list
  // refresh, which would throw away what is being typed.
  const onDisk = existing ? JSON.stringify(existing) : '';
  useEffect(() => {
    if (existing) {
      const { scope: _s, path: _p, ...rest } = existing;
      setInitial(rest);
      setDraft(rest);
    } else {
      setInitial(EMPTY);
      setDraft(EMPTY);
    }
    setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hookId, onDisk]);

  // "Run now" says what happened: the main process announces every hook run.
  useEffect(() => {
    if (!hookId) return;
    setRun({ kind: 'idle' });
    const off = window.octo.hooks.onEvent((ev) => {
      if (ev.hookId !== hookId) return;
      if (ev.type === 'started') setRun({ kind: 'running' });
      else if (ev.type === 'done') setRun({ kind: 'done' });
      else setRun({ kind: 'error', message: ev.error });
    });
    return () => {
      off();
    };
  }, [hookId]);

  // Claude writes a generated hook to disk on its own time. Watch its run and
  // re-read the list when it settles, then land on the hook it wrote.
  const idsBefore = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (gen.kind !== 'running') return;
    const off = window.octo.claude.onEvent((ev) => {
      if (!ev.requestId.startsWith('hookgen-')) return;
      if (ev.type === 'error') return setGen({ kind: 'error', message: ev.error });
      if (ev.type !== 'done') return;
      void (async () => {
        await refreshAll();
        const fresh = useWorkspace.getState().hooks.find((h) => !idsBefore.current.has(h.id));
        if (fresh) {
          setGen({ kind: 'idle' });
          setNl('');
          if (onSaved) onSaved(fresh.id);
          else openOverlay({ kind: 'hook', hookId: fresh.id });
        } else {
          setGen({ kind: 'error' });
        }
      })();
    });
    return () => {
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen.kind]);

  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const title = draft.title.trim();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const idTaken = isNew && !!title && hooks.some((h) => h.id === slugify(title));
  // An ask-claude hook with no instructions still runs (it sends its title); a
  // command hook with no command silently does nothing, so that one is refused.
  const missingBody = draft.actionType === 'run-command' && !draft.command?.trim();
  const canSave = !!title && !idTaken && !missingBody && (isNew || dirty);
  const isGlobal = existing?.scope === 'global';

  const save = async () => {
    if (!root || !canSave) return;
    setBusy(true);
    setErr(null);
    try {
      const id = draft.id || slugify(title);
      await window.octo.hooks.write(root, { ...draft, title, id } as HookConfig);
      await refreshAll();
      if (onSaved) onSaved(id);
      else if (isNew) openOverlay({ kind: 'hook', hookId: id });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!root || !draft.id) return;
    await window.octo.hooks.delete(root, draft.id);
    await refreshAll();
    if (onDeleted) onDeleted();
    else closeOverlay();
  };

  const runNow = async () => {
    if (!root || !draft.id) return;
    setRun({ kind: 'running' });
    try {
      await window.octo.hooks.fireOne(root, draft.id, { root });
    } catch (e) {
      setRun({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const generate = async () => {
    if (!root || !nl.trim()) return;
    idsBefore.current = new Set(hooks.map((h) => h.id));
    setGen({ kind: 'running' });
    try {
      await window.octo.hooks.generateFromNl(root, nl.trim());
    } catch (e) {
      setGen({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const triggers = hookTriggers(t);
  const labelCls = 'block text-[11px] uppercase tracking-wide text-faint mb-1.5';

  return (
    <div className="h-full overflow-y-auto bg-ink-950">
      <div className={onSaved ? '' : 'k-wide py-6'}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Zap size={16} className="text-accent shrink-0" />
            <h2 className="font-display text-[19px] font-bold text-ink-50 truncate">
              {isNew ? t('New hook', 'Nuevo hook') : title || t('Untitled', 'Sin título')}
            </h2>
            {existing && <ScopeChip scope={existing.scope} />}
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {!isNew && (
              <button
                onClick={() => void runNow()}
                disabled={run.kind === 'running' || dirty}
                title={
                  dirty
                    ? t('Save your changes first', 'Guardá los cambios primero')
                    : t('Run this hook once, now', 'Correr este hook una vez, ahora')
                }
                className={VERB_BTN}
              >
                {run.kind === 'running' ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Play size={12} />
                )}
                {run.kind === 'running' ? t('Running…', 'Corriendo…') : t('Run now', 'Correr ahora')}
              </button>
            )}
            {!isNew && !isGlobal && (
              <ConfirmButton
                onConfirm={remove}
                detail={t(
                  `Delete .octo/hooks/${draft.id}.json? The file is removed and the hook stops firing.`,
                  `¿Borrar .octo/hooks/${draft.id}.json? El archivo se elimina y el hook deja de dispararse.`
                )}
                confirmLabel={t('Yes, delete', 'Sí, borrar')}
                className={VERB_BTN_DANGER}
                stack
              >
                <Trash2 size={12} /> {t('Delete', 'Borrar')}
              </ConfirmButton>
            )}
          </div>
        </div>

        {run.kind !== 'idle' && run.kind !== 'running' && (
          <p
            role="status"
            className={
              'flex items-center gap-1.5 text-[12px] mb-4 ' +
              (run.kind === 'done' ? 'text-good' : 'text-bad')
            }
          >
            {run.kind === 'done' ? <Check size={13} /> : <AlertTriangle size={13} />}
            {run.kind === 'done'
              ? t(
                  'The hook ran and finished. Its output is in the History tab of the panel.',
                  'El hook corrió y terminó. Su salida está en la pestaña History del panel.'
                )
              : t('The hook failed', 'El hook falló') + (run.message ? `: ${run.message}` : '.')}
          </p>
        )}
        {run.kind === 'running' && (
          <p role="status" className="text-[12px] text-dim mb-4">
            {t(
              'Running — you can follow it in the Runs tab of the panel.',
              'Corriendo — podés seguirlo en la pestaña Runs del panel.'
            )}
          </p>
        )}

        {isGlobal && (
          <p className="text-[12px] text-dim mb-4">
            {t(
              'This hook lives in ~/.octo/hooks and applies to every project. Saving writes a copy into this project that takes its place here.',
              'Este hook vive en ~/.octo/hooks y aplica a todos los proyectos. Guardar escribe una copia en este proyecto que ocupa su lugar acá.'
            )}
          </p>
        )}

        {isNew && (
          <div className="rounded-xl bg-elev/40 ring-1 ring-ink-800/40 p-3.5 mb-5">
            <div className={labelCls}>{t('Generate with Claude', 'Generar con Claude')}</div>
            <div className="flex gap-2">
              <input
                className="lib-input"
                placeholder={t(
                  'e.g. After a wave, run the tests and fix what fails',
                  'ej. Después de una wave, correr los tests y arreglar lo que falle'
                )}
                aria-label={t('Describe the hook', 'Describí el hook')}
                value={nl}
                disabled={gen.kind === 'running'}
                onChange={(e) => setNl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void generate();
                }}
              />
              <button
                onClick={() => void generate()}
                disabled={!nl.trim() || gen.kind === 'running'}
                className={VERB_BTN + ' shrink-0'}
              >
                {gen.kind === 'running' ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Sparkles size={12} />
                )}
                {gen.kind === 'running' ? t('Writing…', 'Escribiendo…') : t('Generate', 'Generar')}
              </button>
            </div>
            <p role="status" className={'text-[11px] mt-1.5 ' + (gen.kind === 'error' ? 'text-bad' : 'text-faint')}>
              {gen.kind === 'running'
                ? t(
                    'Claude is writing the hook into .octo/hooks/. It opens here when it is done.',
                    'Claude está escribiendo el hook en .octo/hooks/. Se abre acá cuando termina.'
                  )
                : gen.kind === 'error'
                  ? t(
                      'Claude did not write a hook',
                      'Claude no escribió ningún hook'
                    ) + (gen.message ? `: ${gen.message}` : t(' — try describing it differently, or fill the form below.', ' — probá describirlo distinto, o completá el formulario de abajo.'))
                  : t(
                      'Describe the automation in plain words and Claude fills the form for you — or fill it yourself below.',
                      'Describí la automatización con tus palabras y Claude completa el formulario — o completalo vos acá abajo.'
                    )}
            </p>
          </div>
        )}

        <div className="mb-4">
          <label className={labelCls} htmlFor="hook-title">
            {t('Title', 'Título')}
          </label>
          <input
            id="hook-title"
            className="lib-input"
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder={t('e.g. Run tests after each wave', 'ej. Correr los tests después de cada wave')}
          />
          {idTaken && (
            <p className="text-[11px] text-bad mt-1">
              {t('A hook with this title exists.', 'Ya existe un hook con este título.')}
            </p>
          )}
        </div>

        <div className="mb-4">
          <label className={labelCls} htmlFor="hook-desc">
            {t('Description', 'Descripción')}
          </label>
          <input
            id="hook-desc"
            className="lib-input"
            value={draft.description ?? ''}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className={labelCls} htmlFor="hook-trigger">
              {t('When it runs', 'Cuándo corre')}
            </label>
            <select
              id="hook-trigger"
              className="lib-input"
              value={draft.trigger}
              onChange={(e) => patch({ trigger: e.target.value as HookTrigger })}
            >
              {triggers.map((tr) => (
                <option key={tr.trigger} value={tr.trigger}>
                  {tr.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-faint mt-1">
              {triggers.find((x) => x.trigger === draft.trigger)?.desc}
            </p>
          </div>
          <div>
            <label className={labelCls} htmlFor="hook-action">
              {t('What it does', 'Qué hace')}
            </label>
            <select
              id="hook-action"
              className="lib-input"
              value={draft.actionType}
              onChange={(e) => patch({ actionType: e.target.value as HookActionType })}
            >
              <option value="ask-claude">{t('Ask Claude', 'Pedirle a Claude')}</option>
              <option value="run-command">{t('Run a shell command', 'Correr un comando de shell')}</option>
            </select>
          </div>
        </div>

        {draft.trigger === 'file-save-in-app' && (
          <div className="mb-4">
            <label className={labelCls} htmlFor="hook-glob">
              {t('Only for files matching (optional)', 'Solo para archivos que coincidan (opcional)')}
            </label>
            <input
              id="hook-glob"
              className="lib-input font-mono"
              placeholder={t('e.g. **/*.md', 'ej. **/*.md')}
              value={draft.fileGlob ?? ''}
              onChange={(e) => patch({ fileGlob: e.target.value })}
            />
            <p className="text-[11px] text-faint mt-1">
              {t(
                'A path pattern: * matches within a folder, ** across folders.',
                'Un patrón de ruta: * coincide dentro de una carpeta, ** a través de carpetas.'
              )}
            </p>
          </div>
        )}

        {draft.actionType === 'ask-claude' ? (
          <>
            <div className="mb-4">
              <label className={labelCls} htmlFor="hook-agent">
                {t('Agent (optional)', 'Agent (opcional)')}
              </label>
              <select
                id="hook-agent"
                className="lib-input"
                value={draft.agent ?? ''}
                onChange={(e) => patch({ agent: e.target.value || null })}
              >
                <option value="">{t('— none: plain Claude —', '— ninguno: Claude sin agent —')}</option>
                {agents.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-4">
              <label className={labelCls} htmlFor="hook-instructions">
                {t('What to ask Claude', 'Qué pedirle a Claude')}
              </label>
              <textarea
                id="hook-instructions"
                className="lib-input min-h-[160px] resize-y font-mono text-[12px] leading-relaxed"
                value={draft.instructions ?? ''}
                onChange={(e) => patch({ instructions: e.target.value })}
              />
            </div>
          </>
        ) : (
          <div className="mb-4">
            <label className={labelCls} htmlFor="hook-command">
              {t('Shell command', 'Comando de shell')}
            </label>
            <input
              id="hook-command"
              className="lib-input font-mono text-[12px]"
              placeholder={t('e.g. npm run typecheck', 'ej. npm run typecheck')}
              value={draft.command ?? ''}
              onChange={(e) => patch({ command: e.target.value })}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-4">
          <label className="flex items-center gap-2 text-[12px] text-ink-300">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => patch({ enabled: e.target.checked })}
            />
            {t('Enabled', 'Activo')}
          </label>
          <label
            className="flex items-center gap-2 text-[12px] text-ink-300"
            title={t(
              'When "Run all" is working through the waves, it waits for this hook to finish before starting the next wave. Without it the hook runs in the background.',
              'Cuando "Run all" va recorriendo las waves, espera a que este hook termine antes de empezar la siguiente. Sin esto el hook corre en segundo plano.'
            )}
          >
            <input
              type="checkbox"
              checked={!!draft.blocking}
              onChange={(e) => patch({ blocking: e.target.checked })}
            />
            {t(
              'Wait for it before the next wave starts',
              'Esperarlo antes de que empiece la wave siguiente'
            )}
          </label>
        </div>

        {err && <p className="text-[12px] text-bad mb-3">{err}</p>}

        <div className="flex items-center justify-end gap-2">
          {!title && (
            <span className="text-[11.5px] text-faint mr-auto">
              {t('A hook needs a title to be saved.', 'Un hook necesita un título para guardarse.')}
            </span>
          )}
          {!!title && missingBody && (
            <span className="text-[11.5px] text-faint mr-auto">
              {t('Write the command to run.', 'Escribí el comando a correr.')}
            </span>
          )}
          {isNew && onCancel && (
            <button onClick={onCancel} className="text-[12px] px-3 h-8 rounded-lg text-dim hover:text-ink-50">
              {t('Cancel', 'Cancelar')}
            </button>
          )}
          <button onClick={() => void save()} disabled={!canSave || busy} className={PRIMARY_BTN}>
            <Save size={13} />
            {busy
              ? t('Saving…', 'Guardando…')
              : isNew
                ? t('Create hook', 'Crear hook')
                : dirty
                  ? t('Save changes', 'Guardar cambios')
                  : t('Saved', 'Guardado')}
          </button>
        </div>
      </div>
    </div>
  );
}
