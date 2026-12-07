import { ConfirmButton } from '../ConfirmButton';
import { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Plus,
  Pin,
  PinOff,
  FileCode2,
  ExternalLink,
  Lock,
  Library,
  Eye,
  Trash2,
  Save,
  Globe,
  Briefcase,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { Markdown } from '../Markdown';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import type {
  SteeringFile,
  SteeringInclusion,
  SteeringWriteInput,
} from '../../../electron/shared/types';
import {
  ModuleHeader,
  ModuleTabs,
  ModuleSection,
  Explainer,
  Callout,
  ScopeChip,
  ListSearch,
  ListGroupLabel,
  VERB_BTN_DANGER,
  PRIMARY_BTN,
} from '../ModuleShell';

const explainer = (t: Translate) => [
  {
    heading: t('What steering is', 'Qué es steering'),
    body: t(
      'Markdown docs in .octo/steering/ that carry what Claude should know about the project — product, stack, conventions. Octo puts the ones that apply at the start of every run (Assistant, spec drafting, tasks, hooks).',
      'Docs markdown en .octo/steering/ con lo que Claude tiene que saber del proyecto — producto, stack, convenciones. Octo pone los que corresponden al principio de cada run (Assistant, redacción del spec, tareas, hooks).'
    ),
  },
  {
    heading: t('Always included', 'Siempre incluido'),
    body: t(
      '"Always" puts the doc in every run. Keep it for the handful of facts no run should miss. CLAUDE.md and AGENTS.md at the project root are treated this way on their own.',
      '"Siempre" pone el doc en todos los runs. Reservalo para el puñado de datos que ningún run puede saltearse. CLAUDE.md y AGENTS.md en la raíz del proyecto se tratan así solos.'
    ),
  },
  {
    heading: t('Included only when relevant', 'Incluido solo cuando viene al caso'),
    body: t(
      '"For matching files" includes a doc only when the run touches files that match a path pattern. "Claude decides" lists the doc by name and lets Claude read it if it helps. Both keep the prompt short until the doc is needed.',
      '"Para archivos que coincidan" incluye un doc solo cuando el run toca archivos que coinciden con un patrón de ruta. "Claude decide" lista el doc por nombre y deja que Claude lo lea si le sirve. Los dos mantienen el prompt corto hasta que el doc hace falta.'
    ),
  },
  {
    heading: t('Pin to include it now', 'Fijalo para incluirlo ya'),
    body: t(
      'Pin any doc to put it in every run from now on, whatever its setting. Use it to hand Claude a reference for the work at hand, then unpin when done.',
      'Fijá cualquier doc para ponerlo en todos los runs desde ahora, tenga el ajuste que tenga. Sirve para darle a Claude una referencia para el trabajo del momento; después lo desfijás.'
    ),
  },
];

const inclusionMeta = (
  t: Translate
): Record<SteeringInclusion, { label: string; blurb: string }> => ({
  always: {
    label: t('Always', 'Siempre'),
    blurb: t('Included in every run.', 'Incluido en todos los runs.'),
  },
  fileMatch: {
    label: t('For matching files', 'Para archivos que coincidan'),
    blurb: t(
      'Included when the run touches files that match the pattern.',
      'Incluido cuando el run toca archivos que coinciden con el patrón.'
    ),
  },
  manual: {
    label: t('Only when asked', 'Solo si se pide'),
    blurb: t(
      'Only when pinned, or named with #name in the Assistant.',
      'Solo si está fijado, o nombrado con #name en el Assistant.'
    ),
  },
  auto: {
    label: t('Claude decides', 'Claude decide'),
    blurb: t(
      'Listed by name; Claude reads it if it looks relevant.',
      'Listado por nombre; Claude lo lee si le parece relevante.'
    ),
  },
});

const BLANK: SteeringWriteInput = {
  name: '',
  description: '',
  inclusion: 'always',
  fileMatch: '',
  body: '',
  scope: 'workspace',
};

export function SteeringStudio() {
  const root = useWorkspace((s) => s.root);
  const steering = useWorkspace((s) => s.steering);
  const t = useT();
  const [tab, setTab] = useState<'library' | 'preview'>('library');
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return steering;
    return steering.filter(
      (s) => s.name.toLowerCase().includes(q) || (s.description ?? '').toLowerCase().includes(q)
    );
  }, [steering, query]);

  const workspaceDocs = filtered.filter((s) => s.scope === 'workspace');
  const globalDocs = filtered.filter((s) => s.scope === 'global');

  const selected =
    (!creating && steering.find((s) => s.path === selectedPath)) || filtered[0] || null;

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Compass size={18} />}
        title="Steering"
        subtitle={t(
          `${steering.length} docs · what Claude knows about the project in every run`,
          `${steering.length} docs · lo que Claude sabe del proyecto en cada run`
        )}
        actions={
          root && (
            <button
              onClick={() => {
                setCreating(true);
                setTab('library');
              }}
              className={PRIMARY_BTN}
            >
              <Plus size={13} /> {t('New doc', 'Nuevo doc')}
            </button>
          )
        }
      />

      {!root ? (
        <div className="flex-1 grid place-items-center text-[13px] text-faint">
          {t('Open a folder to manage steering.', 'Abrí una carpeta para administrar steering.')}
        </div>
      ) : (
        <>
          <ModuleTabs
            tabs={[
              { key: 'library', label: t('Docs', 'Docs'), icon: <Library size={13} /> },
              { key: 'preview', label: t('What a run receives', 'Qué recibe un run'), icon: <Eye size={13} /> },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'library' ? (
            <div className="flex-1 min-h-0 flex">
              {/* list */}
              <div className="k-listpane border-r border-ink-800/40 flex flex-col min-h-0">
                <ListSearch
                  value={query}
                  onChange={setQuery}
                  placeholder={t('Search steering…', 'Buscar steering…')}
                />
                <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
                  {steering.length === 0 ? (
                    <p className="px-2 py-8 text-center text-[12px] text-faint leading-relaxed">
                      {t(
                        "No steering docs yet. Install Octo's defaults from the strip above, or create one with New doc.",
                        'Todavía no hay docs de steering. Instalá los defaults de Octo desde la franja de arriba, o creá uno con Nuevo doc.'
                      )}
                    </p>
                  ) : (
                    <>
                      <DocGroup
                        label={t('Project', 'Proyecto')}
                        docs={workspaceDocs}
                        selected={selected}
                        creating={creating}
                        onSelect={(s) => {
                          setCreating(false);
                          setSelectedPath(s.path);
                        }}
                      />
                      <DocGroup
                        label="Global"
                        docs={globalDocs}
                        selected={selected}
                        creating={creating}
                        onSelect={(s) => {
                          setCreating(false);
                          setSelectedPath(s.path);
                        }}
                      />
                    </>
                  )}
                </div>
              </div>

              {/* detail / editor */}
              <div className="flex-1 min-w-0 overflow-y-auto">
                <div className="k-wide py-6">
                  <Explainer points={explainer(t)} />
                  {creating ? (
                    <SteeringEditor
                      key="new"
                      initial={BLANK}
                      isNew
                      onSaved={(p) => {
                        setCreating(false);
                        setSelectedPath(p);
                      }}
                      onCancel={() => setCreating(false)}
                    />
                  ) : selected ? (
                    selected.editable === false ? (
                      <RootDocDetail doc={selected} />
                    ) : (
                      <SteeringEditor
                        key={selected.path}
                        initial={{
                          name: selected.name,
                          description: selected.description ?? '',
                          inclusion: selected.inclusion,
                          fileMatch: selected.fileMatch ?? '',
                          body: selected.body,
                          scope: selected.scope,
                          prevPath: selected.path,
                        }}
                        onSaved={(p) => setSelectedPath(p)}
                      />
                    )
                  ) : (
                    <div className="text-[13px] text-faint">
                      {t('Select a doc, or create a new one.', 'Elegí un doc, o creá uno nuevo.')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <PreviewPane />
          )}
        </>
      )}

    </div>
  );
}

function DocGroup({
  label,
  docs,
  selected,
  creating,
  onSelect,
}: {
  label: string;
  docs: SteeringFile[];
  selected: SteeringFile | null;
  creating: boolean;
  onSelect: (s: SteeringFile) => void;
}) {
  const pins = useWorkspace((s) => s.steeringPins);
  const t = useT();
  const meta = inclusionMeta(t);
  if (docs.length === 0) return null;
  return (
    <div>
      <ListGroupLabel>
        {label} · {docs.length}
      </ListGroupLabel>
      <div className="space-y-0.5">
        {docs.map((s) => {
          const active = !creating && selected?.path === s.path;
          const pinned = pins.includes(s.name);
          return (
            <button
              key={s.path}
              onClick={() => onSelect(s)}
              className={cn(
                'w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left transition',
                active ? 'bg-accent/12 ring-1 ring-accent/30' : 'hover:bg-elev/60'
              )}
            >
              <Compass
                size={13}
                className={cn('mt-0.5 shrink-0', active ? 'text-accent' : 'text-dim')}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12.5px] text-ink-100 font-medium truncate">{s.name}</span>
                  {pinned && <Pin size={10} className="text-accent shrink-0" />}
                  {s.editable === false && <Lock size={10} className="text-faint shrink-0" />}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded uppercase tracking-wide bg-ink-800/70 text-ink-300">
                    {meta[s.inclusion].label}
                  </span>
                  {s.description && (
                    <span className="text-[11px] text-faint leading-snug line-clamp-1">
                      {s.description}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Read-only detail for the implicit root CLAUDE.md / AGENTS.md. */
function RootDocDetail({ doc }: { doc: SteeringFile }) {
  const openFile = useUi((s) => s.openFile);
  const t = useT();
  return (
    <div>
      <div className="flex items-start gap-3 mb-4">
        <div className="w-11 h-11 grid place-items-center rounded-xl bg-accent/12 text-accent shrink-0">
          <Compass size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[19px] font-bold text-ink-50 truncate">{doc.name}</h2>
            <ScopeChip scope={doc.scope} />
            <span className="flex items-center gap-1 text-[10px] font-mono text-faint px-1.5 py-0.5 rounded bg-ink-800/70 uppercase">
              <Lock size={10} /> {t('not managed here', 'no se administra acá')}
            </span>
          </div>
          <p className="text-[13px] text-dim mt-0.5 leading-relaxed">{doc.description}</p>
        </div>
      </div>
      <Callout>
        {t(
          'This file sits at the project root and is included in every run. It is not a steering doc, so it has no settings here — edit the file itself.',
          'Este archivo está en la raíz del proyecto y se incluye en todos los runs. No es un doc de steering, así que acá no tiene ajustes — editá el archivo.'
        )}{' '}
        <button
          onClick={() => openFile(doc.path)}
          className="text-accent hover:underline inline-flex items-center gap-1"
        >
          {t('Edit file', 'Editar archivo')} <ExternalLink size={10} />
        </button>
      </Callout>
      <ModuleSection
        title={t('Content', 'Contenido')}
        desc={t('Included word for word in every run.', 'Incluido palabra por palabra en todos los runs.')}
      >
        <div className="rounded-xl bg-ink-950 ring-1 ring-ink-800/40 px-5 py-4">
          <Markdown source={doc.body} />
        </div>
      </ModuleSection>
    </div>
  );
}

function SteeringEditor({
  initial,
  isNew = false,
  onSaved,
  onCancel,
}: {
  initial: SteeringWriteInput;
  isNew?: boolean;
  onSaved: (path: string) => void;
  onCancel?: () => void;
}) {
  const saveSteering = useWorkspace((s) => s.saveSteering);
  const deleteSteering = useWorkspace((s) => s.deleteSteering);
  const togglePin = useWorkspace((s) => s.togglePin);
  const pins = useWorkspace((s) => s.steeringPins);
  const steering = useWorkspace((s) => s.steering);
  const t = useT();
  const meta = inclusionMeta(t);

  const [draft, setDraft] = useState<SteeringWriteInput>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setDraft(initial);
    setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.prevPath, isNew]);

  const set = (patch: Partial<SteeringWriteInput>) => setDraft((d) => ({ ...d, ...patch }));

  const trimmedName = draft.name.trim();
  const nameConflict =
    isNew && steering.some((s) => s.name.toLowerCase() === trimmedName.toLowerCase());
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const pinned = pins.includes(initial.name);
  const canSave =
    !!trimmedName &&
    !nameConflict &&
    !(draft.inclusion === 'fileMatch' && !draft.fileMatch?.trim());

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setErr(null);
    try {
      const saved = await saveSteering({ ...draft, name: trimmedName });
      onSaved(saved.path);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!initial.prevPath) return;
    setBusy(true);
    try {
      await deleteSteering(initial.prevPath);
      onCancel?.();
      onSaved('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-[19px] font-bold text-ink-50">
          {isNew ? t('New steering doc', 'Nuevo doc de steering') : trimmedName || t('Untitled', 'Sin título')}
        </h2>
        <div className="flex items-center gap-2">
          {!isNew && draft.inclusion !== 'always' && (
            <button
              onClick={() => togglePin(initial.name)}
              aria-pressed={pinned}
              className={cn(
                'flex items-center gap-1.5 text-[11.5px] px-2.5 h-8 rounded-lg font-medium transition',
                pinned ? 'bg-accent/12 text-accent ring-1 ring-accent/30' : 'bg-elev text-dim hover:text-ink-50'
              )}
              title={t(
                'Include this doc in every run from now on, whatever its setting',
                'Incluir este doc en todos los runs desde ahora, tenga el ajuste que tenga'
              )}
            >
              {pinned ? <PinOff size={12} /> : <Pin size={12} />}
              {pinned ? t('Unpin', 'Desfijar') : t('Pin to every run', 'Fijar a todos los runs')}
            </button>
          )}
          {!isNew && (
            <ConfirmButton
              onConfirm={remove}
              disabled={busy}
              detail={t(
                `Delete ${initial.prevPath}? The file is removed and no run gets this context again.`,
                `¿Borrar ${initial.prevPath}? El archivo se elimina y ningún run vuelve a recibir este contexto.`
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

      <div className="grid sm:grid-cols-2 gap-4 mb-4">
        <Field label={t('Name', 'Nombre')}>
          <input
            autoFocus={isNew}
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder={t('e.g. api-conventions', 'ej. api-conventions')}
            className="lib-input"
          />
          {nameConflict && (
            <p className="text-[11px] text-bad mt-1">
              {t('A doc with this name exists.', 'Ya existe un doc con este nombre.')}
            </p>
          )}
        </Field>
        <Field label={t('Where it lives', 'Dónde vive')} group>
          <div className="flex gap-1.5">
            {(['workspace', 'global'] as const).map((sc) => (
              <button
                key={sc}
                onClick={() => set({ scope: sc })}
                aria-pressed={draft.scope === sc}
                title={
                  sc === 'workspace'
                    ? t('.octo/steering/ in this project', '.octo/steering/ en este proyecto')
                    : t('~/.octo/steering/ — every project gets it', '~/.octo/steering/ — lo reciben todos los proyectos')
                }
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 h-9 rounded-lg text-[12px] font-medium transition',
                  draft.scope === sc
                    ? 'bg-accent/12 text-accent ring-1 ring-accent/30'
                    : 'bg-elev/60 text-dim hover:text-ink-50'
                )}
              >
                {sc === 'workspace' ? <Briefcase size={13} /> : <Globe size={13} />}
                {sc === 'workspace' ? t('This project', 'Este proyecto') : t('All my projects', 'Todos mis proyectos')}
              </button>
            ))}
          </div>
        </Field>
      </div>

      <Field label={t('Description', 'Descripción')}>
        <input
          value={draft.description ?? ''}
          onChange={(e) => set({ description: e.target.value })}
          placeholder={t('One line — what this doc covers', 'Una línea — qué cubre este doc')}
          className="lib-input"
        />
      </Field>

      <Field label={t('When a run gets it', 'Cuándo lo recibe un run')} group>
        <div className="grid sm:grid-cols-2 gap-1.5">
          {(Object.keys(meta) as SteeringInclusion[]).map((mode) => {
            const active = draft.inclusion === mode;
            return (
              <button
                key={mode}
                onClick={() => set({ inclusion: mode })}
                aria-pressed={active}
                className={cn(
                  'flex flex-col items-start gap-0.5 px-3 py-2 rounded-lg text-left transition',
                  active ? 'bg-accent/12 ring-1 ring-accent/30' : 'bg-elev/60 hover:bg-elev'
                )}
              >
                <span
                  className={cn(
                    'text-[12px] font-medium',
                    active ? 'text-accent' : 'text-ink-100'
                  )}
                >
                  {meta[mode].label}
                </span>
                <span className="text-[10.5px] text-faint leading-snug">
                  {meta[mode].blurb}
                </span>
              </button>
            );
          })}
        </div>
      </Field>

      {draft.inclusion === 'fileMatch' && (
        <Field label={t('Path pattern', 'Patrón de ruta')}>
          <input
            value={draft.fileMatch ?? ''}
            onChange={(e) => set({ fileMatch: e.target.value })}
            placeholder={t('e.g. src/**/*.tsx', 'ej. src/**/*.tsx')}
            className="lib-input font-mono"
          />
          <p className="text-[11px] text-faint mt-1">
            {t(
              '* matches within a folder, ** across folders. The doc is included when a run touches a file that matches.',
              '* coincide dentro de una carpeta, ** a través de carpetas. El doc se incluye cuando un run toca un archivo que coincide.'
            )}
          </p>
        </Field>
      )}

      <Field label={t('Content (markdown)', 'Contenido (markdown)')}>
        <textarea
          value={draft.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder={t('# Title\n\nWhat Claude should know about the project…', '# Título\n\nLo que Claude tiene que saber del proyecto…')}
          className="lib-input min-h-[280px] resize-y font-mono text-[12px] leading-relaxed"
        />
      </Field>

      {err && <p className="text-[12px] text-bad mb-3">{err}</p>}

      <div className="flex items-center justify-end gap-2">
        {isNew && onCancel && (
          <button
            onClick={onCancel}
            className="text-[12px] px-3 h-8 rounded-lg text-dim hover:text-ink-50"
          >
            {t('Cancel', 'Cancelar')}
          </button>
        )}
        <button
          onClick={save}
          disabled={!canSave || busy || (!isNew && !dirty)}
          className={PRIMARY_BTN}
        >
          <Save size={13} />
          {busy
            ? t('Saving…', 'Guardando…')
            : isNew
              ? t('Create doc', 'Crear doc')
              : dirty
                ? t('Save changes', 'Guardar cambios')
                : t('Saved', 'Guardado')}
        </button>
      </div>
    </div>
  );
}

function PreviewPane() {
  const root = useWorkspace((s) => s.root);
  const steering = useWorkspace((s) => s.steering);
  const pins = useWorkspace((s) => s.steeringPins);
  const [testPath, setTestPath] = useState('');
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const t = useT();

  const hasFileMatch = steering.some((s) => s.inclusion === 'fileMatch');

  useEffect(() => {
    if (!root) return;
    setLoading(true);
    const files = testPath.trim() ? [testPath.trim()] : [];
    window.octo.steering
      .preview(root, { files, manualRefs: [] })
      .then(setPreview)
      .finally(() => setLoading(false));
  }, [root, testPath, pins, steering]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="k-wide py-6">
        <ModuleSection
          title={t('What a run receives', 'Qué recibe un run')}
          desc={t(
            'The exact steering text placed at the start of a run, given the docs set to Always, your pins, and any file the run touches.',
            'El texto exacto de steering que se pone al principio de un run, según los docs en Siempre, tus pins y cualquier archivo que el run toque.'
          )}
        >
          {hasFileMatch && (
            <div className="mb-3">
              <label
                htmlFor="steering-test-path"
                className="block text-[11px] uppercase tracking-wide text-faint mb-1.5"
              >
                {t(
                  'Pretend the run touches this file (tries your path patterns)',
                  'Suponé que el run toca este archivo (prueba tus patrones de ruta)'
                )}
              </label>
              <input
                id="steering-test-path"
                value={testPath}
                onChange={(e) => setTestPath(e.target.value)}
                placeholder={t('e.g. src/components/Button.tsx', 'ej. src/components/Button.tsx')}
                className="lib-input font-mono"
              />
            </div>
          )}
          {pins.length > 0 && (
            <Callout>
              {t('Pinned — included in every run:', 'Fijados — incluidos en todos los runs:')}{' '}
              {pins.map((p) => `#${p}`).join(', ')}
            </Callout>
          )}
        </ModuleSection>

        <div className="rounded-xl bg-ink-950 ring-1 ring-ink-800/40 px-5 py-4 min-h-[200px]">
          {loading ? (
            <div className="text-[12px] text-faint">{t('Working it out…', 'Calculando…')}</div>
          ) : preview ? (
            <pre className="text-[12px] text-dim whitespace-pre-wrap font-mono leading-relaxed">
              {preview}
            </pre>
          ) : (
            <div className="text-[12px] text-faint">
              {t(
                'A run gets no steering in this case. Set a doc to Always, pin one, or enter a file path that matches a pattern above.',
                'En este caso un run no recibe steering. Poné un doc en Siempre, fijá uno, o ingresá arriba una ruta que coincida con un patrón.'
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A labelled field. `group` = the children are buttons, so the caption must not be a <label>. */
function Field({
  label,
  children,
  group,
}: {
  label: string;
  children: React.ReactNode;
  group?: boolean;
}) {
  const Caption = group ? 'div' : 'label';
  return (
    <div className="mb-4" role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
      <Caption className="block text-[11px] uppercase tracking-wide text-faint mb-1.5">{label}</Caption>
      {children}
    </div>
  );
}
