import { useEffect, useMemo, useState } from 'react';
import { Sparkles, Plus, Pencil, Trash2, Power, PowerOff } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useModuleConfig } from '../../stores/moduleConfig';
import { Markdown } from '../Markdown';
import { ConfirmButton } from '../ConfirmButton';
import { skillScaffold, skillPath, slugify } from '../../lib/library';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';
import type { SkillMeta } from '../../../electron/shared/types';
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
import { LibField } from './AgentsStudio';

/** The directory a skill is — what Delete removes. */
const skillDir = (skillFile: string) => skillFile.replace(/[\\/]SKILL\.md$/, '');

export function SkillsStudio() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const skills = useWorkspace((s) => s.allSkills);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // A skill is edited in a file tab, outside this screen: re-read on the way back.
  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? skills.filter(
          (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
        )
      : skills;
  }, [skills, query]);

  const selected =
    (!creating && skills.find((s) => s.path === selectedPath)) || filtered[0] || null;

  const groups: { label: string; items: SkillMeta[] }[] = [
    { label: t('Project', 'Proyecto'), items: filtered.filter((s) => s.scope === 'workspace' && !s.repo) },
    // One group per repository of the workspace that brings its own: they apply to that repository's tasks only.
    ...[...new Set(filtered.map((s) => s.repo).filter(Boolean) as string[])].map((repo) => ({
      label: t(`Repository · ${repo}`, `Repositorio · ${repo}`),
      items: filtered.filter((s) => s.repo === repo),
    })),
    { label: 'Global', items: filtered.filter((s) => s.scope === 'global') },
  ];

  const explainer = [
    {
      heading: t('What a skill is', 'Qué es un skill'),
      body: t(
        'A SKILL.md in .claude/skills/<name>/. When a skill is used, its whole text is added to the instructions Claude runs with — it changes what Claude does, it is not a label.',
        'Un SKILL.md en .claude/skills/<name>/. Cuando un skill se usa, todo su texto se suma a las instrucciones con las que corre Claude — cambia lo que Claude hace, no es una etiqueta.'
      ),
    },
    {
      heading: t('Which ones a run gets', 'Cuáles recibe un run'),
      body: t(
        'Every run that writes a spec document gets the workflow skill for that kind of spec (sdd-feature or sdd-bugfix) and the skill with that document\'s format. A task run also gets one more skill when its description clearly fits the task.',
        'Cada run que escribe un documento del spec recibe el skill del flujo de ese tipo de spec (sdd-feature o sdd-bugfix) y el skill con el formato de ese documento. Un run de tarea recibe además un skill más cuando su descripción encaja claramente con la tarea.'
      ),
    },
    {
      heading: t('Nothing to tune', 'Nada que ajustar'),
      body: t(
        'The choice is automatic: a skill is added only on a clear match, so an unrelated one never slips in. Turn any skill off below to keep it out of automatic use.',
        'La elección es automática: un skill se suma solo cuando coincide con claridad, así que uno que no viene al caso nunca se cuela. Apagá cualquier skill acá abajo para dejarlo fuera del uso automático.'
      ),
    },
    {
      heading: t('Making your own', 'Crear el tuyo'),
      body: t(
        'New skill writes a SKILL.md in the right format; Edit file opens it in an editor tab. Octo\'s own skills are installed from the strip above.',
        'Nuevo skill escribe un SKILL.md con el formato correcto; Editar archivo lo abre en una pestaña del editor. Los skills de Octo se instalan desde la franja de arriba.'
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Sparkles size={18} />}
        title="Skills"
        subtitle={t(
          `${skills.length} installed · instructions added to a run's prompt`,
          `${skills.length} instalados · instrucciones que se suman al prompt de un run`
        )}
        actions={
          root && (
            <button onClick={() => setCreating(true)} className={PRIMARY_BTN}>
              <Plus size={13} /> {t('New skill', 'Nuevo skill')}
            </button>
          )
        }
      />

      {!root ? (
        <div className="flex-1 grid place-items-center text-[13px] text-faint">
          {t('Open a folder to manage skills.', 'Abrí una carpeta para administrar skills.')}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex">
          <div className="k-listpane border-r border-ink-800/40 flex flex-col min-h-0">
            <ListSearch
              value={query}
              onChange={setQuery}
              placeholder={t('Search skills…', 'Buscar skills…')}
            />
            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
              {skills.length === 0 ? (
                <p className="px-2 py-8 text-center text-[12px] text-faint leading-relaxed">
                  {t(
                    "No skills installed. Install Octo's defaults from the strip above, or create one with New skill.",
                    'No hay skills instalados. Instalá los defaults de Octo desde la franja de arriba, o creá uno con Nuevo skill.'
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
                          {g.items.map((s) => (
                            <SkillRow
                              key={s.path}
                              skill={s}
                              active={selected?.path === s.path}
                              onSelect={() => {
                                setCreating(false);
                                setSelectedPath(s.path);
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
              {creating ? (
                <NewSkillForm
                  onCancel={() => setCreating(false)}
                  onCreated={(p) => {
                    setSelectedPath(p);
                    setCreating(false);
                  }}
                />
              ) : selected ? (
                <SkillDetail key={selected.path} skill={selected} />
              ) : (
                <div className="text-[13px] text-faint">
                  {t('Select a skill, or create a new one.', 'Elegí un skill, o creá uno nuevo.')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SkillRow({
  skill,
  active,
  onSelect,
}: {
  skill: SkillMeta;
  active: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const disabled = useModuleConfig((s) => s.config.disabledSkills.includes(skill.name));
  return (
    <button
      onClick={onSelect}
      className={cn(
        'w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left transition',
        active ? 'bg-accent/12 ring-1 ring-accent/30' : 'hover:bg-elev/60'
      )}
    >
      <Sparkles
        size={13}
        className={cn('mt-0.5 shrink-0', disabled ? 'text-ink-600' : active ? 'text-accent' : 'text-dim')}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={cn('text-[12.5px] font-medium truncate', disabled ? 'text-ink-500' : 'text-ink-100')}
          >
            {skill.name}
          </span>
          {disabled && (
            <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded uppercase tracking-wide bg-ink-800/70 text-ink-300 shrink-0">
              {t('off', 'apagado')}
            </span>
          )}
        </div>
        <p className="text-[11px] text-faint leading-snug line-clamp-2">{skill.description}</p>
      </div>
    </button>
  );
}

function SkillDetail({ skill }: { skill: SkillMeta }) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const openFile = useUi((s) => s.openFile);
  const disabled = useModuleConfig((s) => s.config.disabledSkills.includes(skill.name));
  const toggleSkill = useModuleConfig((s) => s.toggleSkill);

  useEffect(() => {
    window.octo.skills.read(skill.path).then(setBody, () => setBody(''));
  }, [skill.path, skill.body]);

  const isSdd = skill.name === 'sdd-feature' || skill.name === 'sdd-bugfix';
  const isFormat = /^spec-.*-format$/.test(skill.name) || skill.name === 'code-review-format';
  const dir = skillDir(skill.path);

  const remove = async () => {
    if (!root) return;
    setErr(null);
    try {
      await window.octo.skills.delete(root, skill.path);
      // Leave no "off" entry behind for a skill that no longer exists.
      if (disabled) toggleSkill(skill.name, true);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      <div className="flex items-start gap-3 mb-4">
        <div className="w-11 h-11 grid place-items-center rounded-xl bg-accent/12 text-accent shrink-0">
          <Sparkles size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[19px] font-bold text-ink-50 truncate">{skill.name}</h2>
            <ScopeChip scope={skill.scope} />
            {isSdd && (
              <span
                title={t(
                  'Describes the spec workflow itself — the stages and where it stops for your approval',
                  'Describe el flujo del spec en sí — las etapas y dónde frena para que apruebes'
                )}
                className="text-[9.5px] font-mono px-1.5 py-0.5 rounded uppercase tracking-wide bg-ink-50/[0.06] text-dim"
              >
                {t('workflow', 'flujo')}
              </span>
            )}
          </div>
          <p className="text-[13px] text-dim mt-0.5 leading-relaxed">{skill.description}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          <button onClick={() => openFile(skill.path)} className={VERB_BTN}>
            <Pencil size={12} /> {t('Edit file', 'Editar archivo')}
          </button>
          <ConfirmButton
            onConfirm={remove}
            detail={t(
              `Delete ${dir}? The whole folder is removed from disk — SKILL.md and anything beside it — and no run can use this skill again.`,
              `¿Borrar ${dir}? Se elimina la carpeta entera del disco — SKILL.md y lo que tenga al lado — y ningún run puede volver a usar este skill.`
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
        <button
          onClick={() => toggleSkill(skill.name, disabled)}
          aria-pressed={!disabled}
          title={t(
            'When on, Octo adds this skill to a run on its own whenever it applies. When off, it is only used if you name it (/skill in the Assistant).',
            'Encendido, Octo suma este skill a un run por su cuenta cuando corresponde. Apagado, solo se usa si lo nombrás (/skill en el Assistant).'
          )}
          className={cn(
            'flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-lg font-medium transition',
            disabled ? 'bg-elev text-dim hover:text-ink-50' : 'bg-good/12 text-good'
          )}
        >
          {disabled ? <PowerOff size={12} /> : <Power size={12} />}
          {disabled
            ? t('Automatic use: off', 'Uso automático: apagado')
            : t('Automatic use: on', 'Uso automático: encendido')}
        </button>
      </div>

      <ModuleSection
        title={t('When it is used', 'Cuándo se usa')}
        desc={t('How this skill reaches Claude during a run.', 'Cómo llega este skill a Claude durante un run.')}
      >
        {disabled ? (
          <Callout tone="warn">
            {t(
              'Automatic use is off. No run gets this skill unless you name it.',
              'El uso automático está apagado. Ningún run recibe este skill salvo que lo nombres.'
            )}
          </Callout>
        ) : isSdd ? (
          <Callout>
            {skill.name === 'sdd-feature'
              ? t(
                  'Added to every run that drafts a document or runs a task of a feature spec.',
                  'Se suma a cada run que redacta un documento o corre una tarea de un spec de feature.'
                )
              : t(
                  'Added to every run that drafts a document or runs a task of a bugfix spec.',
                  'Se suma a cada run que redacta un documento o corre una tarea de un spec de bugfix.'
                )}
          </Callout>
        ) : isFormat ? (
          <Callout>
            {t(
              'Added to every run that writes the document it describes, so the result has the shape Octo can read.',
              'Se suma a cada run que escribe el documento que describe, para que el resultado tenga la forma que Octo sabe leer.'
            )}
          </Callout>
        ) : (
          <Callout>
            {t(
              'Added to a task run when its name and description clearly fit the task text. Nothing to configure — write a precise description and it is picked when it applies.',
              'Se suma a un run de tarea cuando su nombre y descripción encajan claramente con el texto de la tarea. No hay nada que configurar — escribí una descripción precisa y se elige cuando corresponde.'
            )}
          </Callout>
        )}
      </ModuleSection>

      <ModuleSection
        title={t('Instructions', 'Instrucciones')}
        desc={t(
          'SKILL.md as it is on disk — the text added to the prompt.',
          'SKILL.md tal como está en disco — el texto que se suma al prompt.'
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
function NewSkillForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (path: string) => void;
}) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const skills = useWorkspace((s) => s.skills);
  const openFile = useUi((s) => s.openFile);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const slug = slugify(name);
  const exists = skills.some((s) => s.name === slug || s.name === name.trim());

  const create = async (thenEdit: boolean) => {
    if (!root || !name.trim() || exists) return;
    setBusy(true);
    setErr(null);
    try {
      const path = skillPath(root, slug);
      await window.octo.fs.write(path, skillScaffold(slug, description.trim()));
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
        {t('New skill', 'Nuevo skill')}
      </h2>
      <p className="text-[12px] text-dim mb-4">
        {t(
          'Writes a starter SKILL.md. The description decides when it is used; the body — which you write next, in the editor — is added to the prompt word for word, so write it as direct instructions.',
          'Escribe un SKILL.md inicial. La descripción decide cuándo se usa; el cuerpo — que escribís después, en el editor — se suma al prompt palabra por palabra, así que escribilo como instrucciones directas.'
        )}
      </p>
      <LibField label={t('Name', 'Nombre')}>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('e.g. tailwind-ui', 'ej. tailwind-ui')}
          className="lib-input"
        />
        {name.trim() && (
          <p className="text-[11px] text-faint mt-1">
            → <span className="font-mono text-dim">.claude/skills/{slug}/SKILL.md</span>
            {exists && (
              <span className="text-bad ml-2">
                {t('a skill with this name exists', 'ya existe un skill con este nombre')}
              </span>
            )}
          </p>
        )}
      </LibField>
      <LibField label={t('Description — when it applies', 'Descripción — cuándo aplica')}>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t(
            'Apply when styling components with Tailwind — spacing, tokens, responsive rules…',
            'Aplicar al dar estilo a componentes con Tailwind — espaciado, tokens, reglas responsive…'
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
