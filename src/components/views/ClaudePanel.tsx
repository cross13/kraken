import { useEffect, useState } from 'react';
import { History, Loader2, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/cn';
import { isMod } from '../../lib/shortcut';
import { useT } from '../../lib/i18n';
import type { SpecDocVersion, SpecVersionedFile } from '../../../electron/shared/types';

/** The id of the step's prompt box — the empty-document card focuses it. */
export const STEP_PROMPT_ID = 'octo-step-prompt';

/** One Claude action on a step: its own row, its own button, always on screen. */
export interface PanelAction {
  key: string;
  title: string;
  desc: string;
  button: string;
  icon: React.ReactNode;
  run: () => void;
  /** why it cannot run right now; the row stays visible either way */
  disabled?: string | null;
}

export interface PanelPrompt {
  title: string;
  desc: string;
  button: string;
  placeholder: string;
  onSubmit: (text: string) => void;
  disabled?: string | null;
}

/**
 * **Claude in this step** — every Claude action a step offers, as separate
 * options that are always visible.
 *
 * It replaces the *Improve with Claude ▾* menu. Each action is one row with its
 * own button and one run: nothing here approves, and nothing starts another run
 * after it. An action that does not apply right now stays in its place,
 * disabled, with the reason — a button that comes and goes is one the user
 * cannot learn where to find.
 */
export function ClaudePanel({
  heading,
  actions,
  prompt,
  impact,
  history,
  footer,
  live,
}: {
  heading: string;
  actions: PanelAction[];
  prompt: PanelPrompt;
  /** what changing this step does to the later ones */
  impact?: string | null;
  /** the document's version history; omitted on steps that are not a document */
  history?: {
    root: string;
    specId: string;
    file: SpecVersionedFile;
    /** re-read the list when the document changes */
    content: string;
    busy: boolean;
    onRestored: () => void;
  } | null;
  footer?: React.ReactNode;
  /** what the run on this step is doing, drawn — shown above the actions */
  live?: React.ReactNode;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const submit = () => {
    const v = text.trim();
    if (!v || prompt.disabled) return;
    setText('');
    prompt.onSubmit(v);
  };

  return (
    <aside
      aria-label={heading}
      className="w-[300px] shrink-0 h-full overflow-y-auto border-l border-ink-50/[0.05] bg-ink-950"
    >
      <div className="px-4 pt-3.5 pb-2 text-[12.5px] font-semibold text-ink-100">{heading}</div>
      {live}
      <p className="px-4 pb-2 text-[11.5px] leading-snug text-faint">
        {t(
          'Each option is one run of its own. None of them approves anything or starts another.',
          'Cada opción es una corrida aparte. Ninguna aprueba nada ni arranca otra.'
        )}
      </p>

      <ul className="px-2">
        {actions.map((a) => (
          <li
            key={a.key}
            className="flex items-start gap-2.5 px-2 py-2.5 border-t border-ink-50/[0.05]"
            title={a.disabled ?? undefined}
          >
            <span className={cn('mt-0.5 shrink-0', a.disabled ? 'text-ink-600' : 'text-faint')}>{a.icon}</span>
            <span className="flex-1 min-w-0">
              <span className={cn('block text-[12.5px] font-medium', a.disabled ? 'text-dim' : 'text-ink-50')}>
                {a.title}
              </span>
              <span className="block text-[11.5px] leading-snug text-faint mt-0.5">
                {a.disabled ?? a.desc}
              </span>
            </span>
            <button
              type="button"
              onClick={a.run}
              disabled={!!a.disabled}
              className="shrink-0 text-[11.5px] px-2.5 py-1.5 rounded-md bg-elev text-ink-100 hover:bg-line transition disabled:opacity-40 disabled:hover:bg-elev"
            >
              {a.button}
            </button>
          </li>
        ))}
      </ul>

      <div className="mx-2 px-2 pt-3 pb-3 border-t border-ink-50/[0.05] flex flex-col gap-1.5">
        <label htmlFor={STEP_PROMPT_ID} className="text-[12.5px] font-medium text-ink-50">
          {prompt.title}
        </label>
        <span className="text-[11.5px] leading-snug text-faint">{prompt.desc}</span>
        <textarea
          id={STEP_PROMPT_ID}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isMod(e.nativeEvent)) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={prompt.placeholder}
          className="mt-1 text-[12.5px] leading-relaxed px-2.5 py-2 rounded-lg bg-bg resize-y outline-none focus:ring-1 focus:ring-accent"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!text.trim() || !!prompt.disabled}
          title={prompt.disabled ?? `${prompt.button}  (⌘↵)`}
          className="self-start mt-1 text-[11.5px] px-2.5 py-1.5 rounded-md bg-elev text-ink-100 hover:bg-line transition disabled:opacity-40 disabled:hover:bg-elev"
        >
          {prompt.button}
        </button>
      </div>

      {impact && (
        <div className="mx-2 px-2 py-3 border-t border-ink-50/[0.05]">
          <div className="text-[12.5px] font-medium text-ink-50 mb-0.5">
            {t('If this step changes', 'Si cambia este paso')}
          </div>
          <p className="text-[11.5px] leading-snug text-faint">{impact}</p>
        </div>
      )}

      {history && <VersionHistory {...history} />}
      {footer && <div className="mx-2 px-2 py-3 border-t border-ink-50/[0.05]">{footer}</div>}
    </aside>
  );
}

function VersionHistory({
  root,
  specId,
  file,
  content,
  busy,
  onRestored,
}: {
  root: string;
  specId: string;
  file: SpecVersionedFile;
  content: string;
  busy: boolean;
  onRestored: () => void;
}) {
  const t = useT();
  const [versions, setVersions] = useState<SpecDocVersion[] | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);

  // Re-read when the document changes or a run starts or ends: every run saves
  // a version before it writes.
  useEffect(() => {
    let live = true;
    window.octo.specs
      .versions(root, specId, file)
      .then((v) => live && setVersions(v))
      .catch(() => live && setVersions([]));
    return () => {
      live = false;
    };
  }, [root, specId, file, content, busy]);

  const restore = async (v: SpecDocVersion) => {
    setRestoring(v.name);
    try {
      await window.octo.specs.restoreVersion(root, specId, file, v.name);
      onRestored();
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div className="mx-2 px-2 py-3 border-t border-ink-50/[0.05]">
      <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-50 mb-1.5">
        <History size={12} className="text-faint" /> {t('Versions', 'Versiones')}
      </div>
      {versions === null ? null : versions.length === 0 ? (
        <p className="text-[11.5px] leading-snug text-faint">
          {t(
            'None yet. Each Claude run saves the document as it was before it starts.',
            'Todavía ninguna. Cada corrida de Claude guarda el documento como estaba antes de empezar.'
          )}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {versions.map((v) => (
            <li key={v.name} className="flex items-start gap-2 text-[11.5px]">
              <span className="flex-1 min-w-0">
                <span className="block text-ink-200 leading-snug break-words">{v.label}</span>
                <span className="block text-faint">{ago(v.at, t)}</span>
              </span>
              <button
                type="button"
                onClick={() => void restore(v)}
                disabled={busy || restoring !== null}
                title={t(
                  'Put this version back. What is there now is saved as a version first.',
                  'Volver a esta versión. Lo que hay ahora se guarda antes como versión.'
                )}
                className="shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded text-dim hover:text-ink-50 hover:bg-ink-50/[0.06] disabled:opacity-40"
              >
                {restoring === v.name ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}
                {t('Restore', 'Restaurar')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ago(iso: string, t: (en: string, es: string) => string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return t('just now', 'recién');
  const m = Math.round(s / 60);
  if (m < 60) return t(`${m} min ago`, `hace ${m} min`);
  const h = Math.round(m / 60);
  if (h < 24) return t(`${h} h ago`, `hace ${h} h`);
  const d = Math.round(h / 24);
  return t(`${d} d ago`, `hace ${d} d`);
}
