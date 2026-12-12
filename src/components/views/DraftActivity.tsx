import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileText,
  Globe,
  PenLine,
  ScrollText,
  Search,
  Sparkles,
  Square,
  TerminalSquare,
  Wrench,
} from 'lucide-react';
import { OctoMark } from '../OctoMark';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { useRunFeed, type FeedStep, type StepVerb } from '../../lib/runFeed';
import { useModels } from '../../stores/models';
import { useUi } from '../../stores/ui';
import type { ActiveRun } from '../../../electron/shared/types';

/**
 * What a spec drafting run is doing, on the document it is writing — so
 * following a draft no longer means opening the Runs panel. It names who is
 * working (agent, model, skills), how long it has been at it, the phase it is
 * in, and its last steps as they happen.
 *
 * `stage` replaces an empty document while it is being drafted; `strip` sits
 * above a document that already has content (a revision) and opens to the same
 * feed.
 */
export function DraftActivity({
  run,
  fileName,
  variant,
  onStop,
}: {
  run: ActiveRun;
  fileName: string;
  variant: 'stage' | 'strip';
  onStop: () => void;
}) {
  const t = useT();
  const feed = useRunFeed(run.requestId);
  const model = useModelLabel(run.model);
  const now = useTick(1000);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const [open, setOpen] = useState(false);

  const elapsed = clock(now - (run.startedAt ?? now));
  const phase = phaseOf(t, feed.current, fileName, feed.steps.length > 0);
  const skills = (run.skill ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const transcript = () => setAssistantOpen(true);

  const who = (
    <div className="flex flex-wrap items-center gap-1.5">
      <Chip icon={<Bot size={11} />} label={t('Agent', 'Agente')} value={run.agent ?? 'claude'} tone="agent" />
      <Chip icon={<Cpu size={11} />} label={t('Model', 'Modelo')} value={model} />
      {skills.map((s) => (
        <Chip key={s} icon={<Sparkles size={11} />} label="skill" value={s} />
      ))}
    </div>
  );

  if (variant === 'strip') {
    return (
      <div className="shrink-0 border-b border-ink-50/[0.06] bg-accent/[0.05]">
        <div className="flex items-center gap-2.5 px-6 py-2 text-[12px]">
          <OctoMark animated className="w-[18px]" />
          <span className="text-ink-100 font-medium shrink-0">{phase}</span>
          <span className="text-dim shrink-0 tabular-nums">{elapsed}</span>
          <span className="flex-1 min-w-0 truncate text-dim font-mono text-[11.5px]">
            {feed.current?.text ?? ''}
          </span>
          <span className="hidden md:flex items-center gap-1.5 shrink-0 text-[11px] text-dim">
            <Bot size={11} /> {run.agent ?? 'claude'} · <Cpu size={11} /> {model}
          </span>
          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11.5px] text-ink-300 hover:text-ink-50 hover:bg-ink-800 transition"
          >
            {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {open ? t('Hide steps', 'Ocultar pasos') : t('Show steps', 'Ver pasos')}
          </button>
          <StopButton onStop={onStop} />
        </div>
        {open && (
          <div className="px-6 pb-3 space-y-2.5">
            {who}
            <Feed steps={feed.steps} max={8} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="k-read py-10 space-y-6">
        <div className="flex items-start gap-4">
          <OctoMark animated className="w-12 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-display text-[18px] text-ink-50 leading-tight">
              {t(`Claude is writing ${fileName}`, `Claude está escribiendo ${fileName}`)}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[12.5px] text-dim">
              <span className="relative flex w-2 h-2">
                <span className="absolute inset-0 rounded-full bg-good/60 animate-ping motion-reduce:hidden" />
                <span className="relative w-2 h-2 rounded-full bg-good" />
              </span>
              <span className="text-ink-200">{phase}</span>
              <span>·</span>
              <span className="tabular-nums">{elapsed}</span>
            </div>
          </div>
          <StopButton onStop={onStop} />
        </div>

        {who}

        <Counts counts={feed.counts} t={t} />

        <div className="rounded-xl ring-1 ring-ink-50/[0.06] bg-ink-900/40 p-4">
          <div className="text-[11px] uppercase tracking-wide text-dim mb-2.5">
            {t('What it is doing', 'Qué está haciendo')}
          </div>
          {feed.steps.length === 0 ? (
            <div className="text-[12.5px] text-dim">
              {t(
                'Starting — loading the agent, the skills and your project context…',
                'Arrancando — cargando el agente, las skills y el contexto del proyecto…'
              )}
            </div>
          ) : (
            <Feed steps={feed.steps} max={12} />
          )}
        </div>

        <div className="flex items-center justify-between text-[11.5px] text-dim">
          <span>
            {t(
              'The document appears here when the draft finishes.',
              'El documento aparece acá cuando termina el borrador.'
            )}
          </span>
          <button onClick={transcript} className="flex items-center gap-1 underline underline-offset-2 hover:text-ink-100">
            <ScrollText size={12} /> {t('Full transcript', 'Transcript completo')}
          </button>
        </div>
      </div>
    </div>
  );
}

function StopButton({ onStop }: { onStop: () => void }) {
  const t = useT();
  return (
    <button
      onClick={onStop}
      className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-[11.5px] text-dim hover:text-bad hover:bg-bad/10 transition"
    >
      <Square size={10} /> {t('Stop', 'Detener')}
    </button>
  );
}

function Chip({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: 'agent';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11.5px] ring-1',
        tone === 'agent'
          ? 'bg-agent/10 ring-agent/25 text-agent-text'
          : 'bg-ink-800/60 ring-ink-50/[0.06] text-ink-200'
      )}
    >
      {icon}
      <span className="text-dim">{label}</span>
      <span className="font-medium truncate max-w-[220px]">{value}</span>
    </span>
  );
}

const VERB_ICON: Record<StepVerb, React.ReactNode> = {
  read: <FileText size={12} />,
  search: <Search size={12} />,
  write: <PenLine size={12} />,
  run: <TerminalSquare size={12} />,
  web: <Globe size={12} />,
  other: <Wrench size={12} />,
};

function Counts({ counts, t }: { counts: Record<StepVerb, number>; t: Translate }) {
  const items: [StepVerb, string][] = [
    ['read', t('files read', 'archivos leídos')],
    ['search', t('searches', 'búsquedas')],
    ['write', t('writes', 'escrituras')],
    ['run', t('commands', 'comandos')],
  ];
  const shown = items.filter(([v]) => counts[v] > 0);
  if (shown.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-4 text-[12px] text-dim">
      {shown.map(([v, label]) => (
        <span key={v} className="flex items-center gap-1.5">
          {VERB_ICON[v]}
          <span className="text-ink-100 tabular-nums font-medium">{counts[v]}</span> {label}
        </span>
      ))}
    </div>
  );
}

/** The last steps, newest at the bottom and the only one at full strength. */
function Feed({ steps, max }: { steps: FeedStep[]; max: number }) {
  const shown = steps.slice(-max);
  const end = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [shown.length]);
  return (
    <ol className="space-y-1">
      {shown.map((s, i) => {
        const latest = i === shown.length - 1;
        return (
          <li
            key={s.key}
            ref={latest ? end : undefined}
            className={cn(
              'flex items-start gap-2 text-[12px] leading-snug transition-opacity',
              latest ? 'opacity-100' : 'opacity-55'
            )}
          >
            {s.kind === 'tool' ? (
              <>
                <span className={cn('mt-[2px] shrink-0', latest ? 'text-good' : 'text-dim')}>
                  {VERB_ICON[s.verb ?? 'other']}
                </span>
                <span className="text-ink-200 shrink-0">{s.tool}</span>
                {s.target && <span className="font-mono text-[11.5px] text-dim truncate">{s.target}</span>}
              </>
            ) : (
              <>
                <span className="mt-[2px] shrink-0 text-agent-text">
                  <Sparkles size={12} />
                </span>
                <span className={cn('text-ink-300', s.kind === 'thinking' && 'italic')}>{s.text}</span>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The phase a person would name: exploring, writing, running something. */
export function phaseOf(t: Translate, current: FeedStep | null, fileName: string, started: boolean): string {
  if (!current) return started ? t('Thinking', 'Pensando') : t('Starting', 'Arrancando');
  switch (current.verb) {
    case 'read':
    case 'search':
      return t('Exploring your code', 'Explorando tu código');
    case 'write':
      return current.target?.endsWith(fileName)
        ? t(`Writing ${fileName}`, `Escribiendo ${fileName}`)
        : t('Writing', 'Escribiendo');
    case 'run':
      return t('Running a command', 'Ejecutando un comando');
    case 'web':
      return t('Reading the web', 'Leyendo la web');
    default:
      return t('Working', 'Trabajando');
  }
}

/**
 * The model this run uses, by its human label. A run with no model of its own
 * runs on the default in Settings — say which one rather than "default".
 */
function useModelLabel(model: string | null | undefined): string {
  const available = useModels((s) => s.available);
  const [fallback, setFallback] = useState('');
  useEffect(() => {
    if (model) return;
    let live = true;
    void window.octo.settings.getModel().then((m) => live && setFallback(m || ''));
    return () => {
      live = false;
    };
  }, [model]);
  const id = model || fallback;
  if (!id) return 'claude';
  return available.find((m) => m.id === id)?.label ?? id;
}

export function useTick(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(h);
  }, [ms]);
  return now;
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}
