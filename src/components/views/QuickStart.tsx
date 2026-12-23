import { useEffect, useState } from 'react';
import {
  X,
  Check,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Sparkles,
  FolderOpen,
  Plug,
  Compass,
  CircleDashed,
  GraduationCap,
  Ticket,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useQuickStartDock } from '../../stores/quickStartDock';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { OctoMascot } from '../wide/OctoMascot';
import { useSetupSteps } from '../../lib/useSetupSteps';
import type { Step, StepId } from '../../lib/quickStart';

/**
 * Quick Start — the setup checklist, and nothing else.
 *
 * A full-window mode rather than a surface, for the same reason Zen is one:
 * the surfaces are singletons and this is a thing you finish and leave. How
 * the loop works, the tips, the guides and the skill workshop live in Learn —
 * this screen is only "is Octo ready to work here?".
 *
 * Every step is **verified against real state**, never asserted. A checklist
 * that tells someone to open a workspace they already have open is a checklist
 * they stop reading, and the whole value here is that the green checks mean
 * something.
 *
 * Three rows are setup and fill the meter; the rest are tagged recommended or
 * optional and do not count, so the meter can be finished in one sitting. A
 * step that has to be done on another screen **docks** Quick Start instead of
 * closing it: the checklist steps aside and a "Back to Quick Start" pill stays
 * on top of the app until the user returns or dismisses it.
 */
export function QuickStart({ onClose }: { onClose: () => void }) {
  const t = useT();
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const seedDefaults = useWorkspace((s) => s.seedDefaults);
  const openLibrary = useUi((s) => s.openLibrary);
  const setSurface = useUi((s) => s.setSurface);
  const focusComposer = useUi((s) => s.focusComposer);
  const away = useQuickStartDock((s) => s.away);
  const setAway = useQuickStartDock((s) => s.setAway);
  const { steps, refresh } = useSetupSteps();
  const [busy, setBusy] = useState<StepId | null>(null);

  // A closed Quick Start is never left docked for the next time it opens.
  useEffect(() => () => useQuickStartDock.getState().setAway(null), []);

  // Captured, so leaving this mode never also closes whatever is behind it.
  // Not while docked: then Escape belongs to the screen the user is on.
  useEffect(() => {
    if (away) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, away]);

  const required = steps.filter((s) => !s.optional);
  const extras = steps.filter((s) => s.optional);
  const doneCount = required.filter((s) => s.done).length;
  const allDone = doneCount === required.length;
  // The one filled button on the screen: the next thing setup needs.
  const nextId = required.find((s) => !s.done)?.id ?? null;

  const act = async (id: StepId) => {
    setBusy(id);
    try {
      if (id === 'workspace') await pickWorkspace();
      else if (id === 'library') await seedDefaults();
      else {
        if (id === 'backend') useUi.getState().openSettings('connection');
        else if (id === 'steering') openLibrary('steering');
        else if (id === 'spec') focusComposer();
        else if (id === 'tracker') openLibrary('tickets');
        setAway(id);
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const comeBack = () => {
    setAway(null);
    void refresh();
  };

  if (away) {
    const step = steps.find((s) => s.id === away);
    return (
      <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-1 pl-1 pr-1 py-1 rounded-full bg-elev ring-1 ring-ink-700 shadow-card animate-rise">
        <button
          type="button"
          onClick={comeBack}
          title={step ? step.title : undefined}
          className="flex items-center gap-1.5 h-7 pl-2.5 pr-3 rounded-full text-[12px] font-semibold text-ink-50 hover:bg-line transition"
        >
          <ArrowLeft size={13} />
          {t('Back to Quick Start', 'Volver a Quick Start')}
          <span className="font-normal text-faint tabular-nums">
            {t(`${doneCount} of ${required.length}`, `${doneCount} de ${required.length}`)}
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close Quick Start', 'Cerrar Quick Start')}
          title={t('Close Quick Start', 'Cerrar Quick Start')}
          className="w-7 h-7 grid place-items-center rounded-full text-faint hover:text-ink-50 hover:bg-line transition"
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-ink-950">
      {/* This mode covers the whole window, title bar included, so this strip
          *is* the title bar: draggable, with room left for the traffic lights.
          A button floated over this area instead would look clickable and do
          nothing — macOS swallows the click as a window drag. */}
      <header className="titlebar-drag flex items-center gap-2 h-[52px] px-4 shrink-0 border-b border-ink-800/60">
        <div className="w-16 shrink-0" />
        <span className="text-[12px] text-faint">Quick Start</span>
        <div className="flex-1" />
        <button
          onClick={onClose}
          title={t('Close  (Esc)', 'Cerrar  (Esc)')}
          aria-label={t('Close Quick Start', 'Cerrar Quick Start')}
          className="titlebar-nodrag w-8 h-8 grid place-items-center rounded-lg text-faint hover:text-ink-50 hover:bg-elev transition"
        >
          <X size={15} />
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="k-wide py-10 space-y-8">
          <header className="flex items-start gap-5">
            <div className="w-[76px] shrink-0 k-mascot-work">
              <div className="k-mascot-bob">
                <OctoMascot state="work" seed={1} />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink-50">
                {t('Set up Octo', 'Dejá Octo listo')}
              </h1>
              <p className="mt-1.5 text-[13px] text-dim leading-relaxed max-w-[62ch]">
                {t(
                  'You describe a piece of work, Claude writes it down as a spec — what it must do, then how — you approve each document, and then Claude builds it as tasks. Three things have to be in place first; each row is checked against what is really configured right now.',
                  'Describís un trabajo, Claude lo pone por escrito como un spec — qué tiene que hacer, después cómo — vos aprobás cada documento, y recién ahí Claude lo construye como tareas. Antes hacen falta tres cosas; cada fila se verifica contra lo que está configurado de verdad en este momento.'
                )}
              </p>
              <div className="mt-3 flex items-center gap-2.5">
                <div className="h-1.5 w-[180px] rounded-full bg-elev overflow-hidden">
                  <div
                    className="h-full bg-accent transition-[width] duration-bar"
                    style={{ width: `${(doneCount / Math.max(1, required.length)) * 100}%` }}
                  />
                </div>
                <span className="text-[11.5px] text-faint tabular-nums">
                  {allDone
                    ? t('Setup complete', 'Configuración completa')
                    : t(
                        `${doneCount} of ${required.length} set up`,
                        `${doneCount} de ${required.length} listos`
                      )}
                </span>
              </div>
            </div>
          </header>

          <section>
            <SectionTitle>{t('Setup', 'Configuración')}</SectionTitle>
            <ol className="space-y-2">
              {required.map((s) => (
                <StepRow
                  key={s.id}
                  step={s}
                  busy={busy === s.id}
                  primary={s.id === nextId}
                  onAct={() => void act(s.id)}
                  t={t}
                />
              ))}
            </ol>
          </section>

          <section>
            <SectionTitle>
              {t('After setup — not counted above', 'Después — no cuentan arriba')}
            </SectionTitle>
            <ol className="space-y-2">
              {extras.map((s) => (
                <StepRow
                  key={s.id}
                  step={s}
                  busy={busy === s.id}
                  primary={false}
                  onAct={() => void act(s.id)}
                  t={t}
                />
              ))}
            </ol>
          </section>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-ink-800/60">
            <button
              onClick={onClose}
              className={cn(
                'flex items-center gap-1.5 text-[13px] px-4 py-2 rounded-lg font-semibold transition',
                allDone
                  ? 'bg-accent text-accent-fg hover:opacity-90 shadow-glow'
                  : 'bg-elev text-ink-100 hover:bg-line'
              )}
            >
              {allDone ? t('Start building', 'Empezar a construir') : t('Close', 'Cerrar')}
              {allDone && <ArrowRight size={13} />}
            </button>
            <button
              onClick={() => {
                setSurface('learn');
                onClose();
              }}
              className="flex items-center gap-1.5 text-[12.5px] px-3 py-2 rounded-lg text-dim hover:text-ink-50 hover:bg-elev transition"
            >
              <GraduationCap size={13} />
              {t(
                'How the loop works, tips and guides — in Learn',
                'Cómo funciona el loop, tips y guías — en Learn'
              )}
            </button>
            <span className="ml-auto text-[11.5px] text-faint">
              {t('Reopen any time from ⌘K.', 'Lo reabrís cuando quieras desde ⌘K.')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

const STEP_ICON: Record<StepId, React.ReactNode> = {
  workspace: <FolderOpen size={13} />,
  backend: <Plug size={13} />,
  library: <Sparkles size={13} />,
  steering: <Compass size={13} />,
  spec: <ArrowRight size={13} />,
  tracker: <Ticket size={13} />,
};

function stepCta(id: StepId, t: Translate): string {
  switch (id) {
    case 'workspace':
      return t('Open a folder', 'Abrir una carpeta');
    case 'backend':
      return t('Open Settings', 'Abrir Settings');
    case 'library':
      return t('Install defaults', 'Instalar defaults');
    case 'steering':
      return t('Write them', 'Escribirlas');
    case 'spec':
      return t('Start one', 'Empezar uno');
    case 'tracker':
      return t('Connect', 'Conectar');
  }
}

function StepRow({
  step,
  busy,
  primary,
  onAct,
  t,
}: {
  step: Step;
  busy: boolean;
  /** the next thing setup needs — the screen's one filled button */
  primary: boolean;
  onAct: () => void;
  t: Translate;
}) {
  return (
    <li
      className={cn(
        'flex items-start gap-3.5 rounded-[13px] border p-4 transition',
        step.done ? 'border-ink-800 bg-card/50' : 'border-ink-700 bg-card'
      )}
    >
      <span
        className={cn(
          'shrink-0 w-6 h-6 grid place-items-center rounded-full mt-px',
          step.done ? 'bg-good/15 text-ok' : 'bg-elev text-faint'
        )}
      >
        {step.done ? <Check size={13} /> : STEP_ICON[step.id]}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className={cn('text-[13px] font-medium', step.done ? 'text-dim' : 'text-ink-50')}>
            {step.title}
          </h3>
          {step.tag && (
            <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-ink-800 text-ink-400">
              {step.tag === 'recommended' ? t('recommended', 'recomendado') : t('optional', 'opcional')}
            </span>
          )}
        </div>
        <p className="mt-1 text-[12px] text-dim leading-relaxed max-w-[70ch]">
          {step.done && step.detail ? <span className="text-ok">{step.detail}</span> : step.why}
        </p>
      </div>
      {!step.done && (
        <button
          onClick={onAct}
          disabled={busy}
          className={cn(
            'shrink-0 flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg transition disabled:opacity-50',
            primary
              ? 'bg-accent text-accent-fg font-semibold hover:opacity-90'
              : 'bg-elev text-ink-100 hover:bg-line'
          )}
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <CircleDashed size={12} />}
          {stepCta(step.id, t)}
        </button>
      )}
    </li>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[11px] uppercase tracking-[0.07em] text-ink-500 font-semibold mb-3">
      {children}
    </h2>
  );
}
