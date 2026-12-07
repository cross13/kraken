import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  ChevronDown,
  Compass,
  FileText,
  Gauge,
  Plug,
  RefreshCw,
  Terminal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { bridgeReady, staleBridge } from '../../lib/bridge';
import { ModuleHeader, VERB_BTN } from '../ModuleShell';
import {
  splitSystemPrompt,
  estimateTokens,
  type ContextInventory,
  type ContextSource,
  type PromptPart,
  type RunUsageRow,
} from '../../../electron/shared/context';
import {
  advise,
  alwaysSources,
  fixedTokens,
  loadByType,
  typeOfSource,
  measure,
  stepLoads,
  stepOfRun,
  STEP_IDS,
  STEP_LABEL,
  TIGHT,
  type Advice,
  type CtxType,
  type Measured,
  type StepId,
  type StepLoad,
} from '../../lib/contextBudget';

/** `13.2k`, `104` — one decimal under 100k so close sizes stay comparable. */
const k = (n: number): string =>
  n >= 100_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
const pct = (n: number, of: number): string => `${of > 0 ? Math.min(100, (n / of) * 100) : 0}%`;

/**
 * One colour and one icon per kind of context, the same wherever that kind
 * appears — the window, a step's bar, a suggestion, a source row. The hues are
 * the `--ctx-*` tokens (light/dark only, never the palette's accent: orange is
 * spent on what waits on the user); the CLI is ink and MCP grey. Identity never
 * rests on the hue alone: every use carries the icon or the name with it.
 */
const CTX: Record<CtxType, { icon: LucideIcon; fill: string; tint: string; text: string }> = {
  cli: {
    icon: Terminal,
    fill: 'bg-ink-50',
    tint: 'bg-elev',
    text: 'text-ink-50',
  },
  memory: {
    icon: FileText,
    fill: 'bg-ctx-memory',
    tint: 'bg-ctx-memory/[0.12]',
    text: 'text-ctx-memory-text',
  },
  steering: {
    icon: Compass,
    fill: 'bg-ctx-steering',
    tint: 'bg-ctx-steering/[0.12]',
    text: 'text-ctx-steering-text',
  },
  agent: {
    icon: Bot,
    fill: 'bg-ctx-agent',
    tint: 'bg-ctx-agent/[0.12]',
    text: 'text-ctx-agent-text',
  },
  skills: {
    icon: Zap,
    fill: 'bg-ctx-skills',
    tint: 'bg-ctx-skills/[0.12]',
    text: 'text-ctx-skills-text',
  },
  mcp: { icon: Plug, fill: 'bg-ink-600', tint: 'bg-elev', text: 'text-dim' },
};
const STACK = ['cli', 'memory', 'steering', 'agent', 'skills'] as const;

/** A type's name as the screen shows it; only *memory* is a plain word to translate. */
const typeName = (ty: CtxType, t: Translate): string =>
  ty === 'cli'
    ? 'Claude CLI'
    : ty === 'memory'
      ? t('Memory', 'Memoria')
      : ty === 'mcp'
        ? 'MCP'
        : ty[0].toUpperCase() + ty.slice(1);

/** The type's icon on its own tint — the mark beside a suggestion or a source. */
function TypeTile({ type, size = 'md' }: { type: CtxType; size?: 'sm' | 'md' }) {
  const c = CTX[type];
  const Icon = c.icon;
  return (
    <span
      aria-hidden
      className={cn(
        'grid place-items-center rounded-lg shrink-0',
        c.tint,
        c.text,
        size === 'md' ? 'w-8 h-8' : 'w-7 h-7',
      )}
    >
      <Icon size={size === 'md' ? 17 : 15} />
    </span>
  );
}

const CARD = 'rounded-2xl bg-card ring-1 ring-ink-700 p-6';
const H2 = 'm-0 text-[14px] font-semibold text-ink-50';

interface Segment {
  key: string;
  type: CtxType;
  loader: 'CLI' | 'Octo';
  name: string;
  tokens: number;
  who: string;
}

/** Who loads a source and when, as one short phrase. */
function whenOf(s: ContextSource, t: Translate): string {
  switch (s.reason) {
    case 'cli-base':
      return t('Always · system prompt + tools', 'Siempre · prompt del sistema + tools');
    case 'project-memory':
      return t('Always · project memory', 'Siempre · memoria del proyecto');
    case 'parent-memory':
      return t('Always · found in a parent folder', 'Siempre · está en una carpeta superior');
    case 'user-memory':
      return t('Always · your memory, every project', 'Siempre · tu memoria, en todos los proyectos');
    case 'local-memory':
      return t('Always · local, not committed', 'Siempre · local, sin commitear');
    case 'rule':
      return t('Always · rule', 'Siempre · regla');
    case 'rule-scoped':
      return t(`Beside files matching ${s.detail}`, `Junto a archivos que coinciden con ${s.detail}`);
    case 'import':
      return t(`Always · imported by ${s.detail}`, `Siempre · importado por ${s.detail}`);
    case 'auto-memory':
      return t('Always · first 200 lines', 'Siempre · primeras 200 líneas');
    case 'steering-root':
      return t('Always · injected as steering', 'Siempre · inyectado como steering');
    case 'steering-always':
      return t('Always', 'Siempre');
    case 'steering-pinned':
      return t('Always · pinned', 'Siempre · fijado');
    case 'steering-filematch':
      return t(`When a run is handed ${s.detail}`, `Cuando un run recibe ${s.detail}`);
    case 'steering-manual':
      return t('Only when named with #name', 'Sólo cuando se lo nombra con #name');
    case 'steering-auto':
      return t('Always · one menu line, not the body', 'Siempre · una línea del menú, no el cuerpo');
    case 'mcp-on':
      return t('Always · tool schemas of every server', 'Siempre · esquemas de tools de cada servidor');
    case 'mcp-off':
      return t('Off for runs', 'Apagado en los runs');
  }
}

/**
 * Activity › **Context** — what every run carries before its prompt, set
 * against what the measured runs actually used, and where to cut.
 *
 * The estimate side reads files (`context:inventory`) and resolves agents and
 * skills with the real router; the measured side is the usage each run's
 * backend reported (`history:run-usage`). Nothing here starts a run.
 */
export function ContextStudio() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const agents = useWorkspace((s) => s.agents);
  const skills = useWorkspace((s) => s.skills);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const [inv, setInv] = useState<ContextInventory | null>(null);
  const [rows, setRows] = useState<RunUsageRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<StepId>('task');

  const load = useCallback(() => {
    if (!root) return;
    if (!bridgeReady('context', 'inventory')) {
      setError(staleBridge());
      return;
    }
    setLoading(true);
    Promise.all([window.octo.context.inventory(root), window.octo.history.runUsage(root, 300)])
      .then(([i, r]) => {
        setInv(i);
        setRows(r);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [root]);

  // Files change outside the app (an editor, a run): re-read when the window is looked at again.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const steps = useMemo(() => (inv ? stepLoads(inv, agents, skills) : []), [inv, agents, skills]);
  const measured = useMemo(() => measure(rows), [rows]);
  const advice = useMemo(
    () => (inv ? advise(inv, steps, measured, skills, t) : []),
    [inv, steps, measured, skills, t],
  );

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Gauge size={18} />}
        title={t('Context', 'Contexto')}
        subtitle={t(
          'What every run carries before your prompt, and what the runs really used',
          'Qué lleva cada run antes de tu prompt, y qué usaron los runs de verdad',
        )}
        actions={
          root && (
            <button onClick={load} disabled={loading} className={VERB_BTN}>
              <RefreshCw size={13} className={cn(loading && 'animate-spin')} />
              {t('Refresh', 'Actualizar')}
            </button>
          )
        }
      />

      {!root ? (
        <div className="flex-1 grid place-items-center text-center">
          <div>
            <p className="text-[13px] text-dim mb-3">
              {t(
                'Open a folder to see what its runs carry.',
                'Abrí una carpeta para ver qué llevan sus runs.',
              )}
            </p>
            <button
              onClick={pickWorkspace}
              className="text-[12.5px] px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
            >
              {t('Open folder', 'Abrir carpeta')}
            </button>
          </div>
        </div>
      ) : error ? (
        <div className="flex-1 grid place-items-center px-8">
          <p className="text-[13px] text-bad max-w-xl text-center">{error}</p>
        </div>
      ) : !inv ? (
        <div className="flex-1 grid place-items-center text-[13px] text-faint">
          {t('Measuring…', 'Midiendo…')}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="k-wide py-6 space-y-6">
            <WindowCard inv={inv} steps={steps} step={step} onStep={setStep} measured={measured} />
            <div className="k-split" style={{ ['--k-aside' as string]: '440px' }}>
              <StepsCard inv={inv} steps={steps} measured={measured} active={step} onStep={setStep} />
              <AdviceCard advice={advice} />
            </div>
            <SourcesCard inv={inv} steps={steps} />
            <RunsCard measured={measured} />
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------

function WindowCard({
  inv,
  steps,
  step,
  onStep,
  measured,
}: {
  inv: ContextInventory;
  steps: StepLoad[];
  step: StepId;
  onStep: (s: StepId) => void;
  measured: Measured;
}) {
  const t = useT();
  const cur = steps.find((s) => s.id === step) ?? steps[0];
  const window = measured.window;

  // The fixed load by who carries it, then what the chosen step adds.
  const segments = useMemo<Segment[]>(() => {
    const always = alwaysSources(inv);
    const sum = (f: (s: ContextSource) => boolean) => always.filter(f).reduce((n, s) => n + s.tokens, 0);
    const names = (f: (s: ContextSource) => boolean) =>
      always
        .filter(f)
        .map((s) => s.label)
        .join(', ');
    const memory = (s: ContextSource) => s.group === 'memory';
    const steering = (s: ContextSource) => s.group === 'steering';
    const skillTokens = cur.skills.reduce((n, s) => n + s.tokens, 0);
    return [
      {
        key: 'base',
        type: 'cli' as const,
        loader: 'CLI' as const,
        name: 'Claude CLI',
        tokens: sum((s) => s.group === 'base'),
        who: t(`System prompt + ${inv.tools.length} tools`, `Prompt del sistema + ${inv.tools.length} tools`),
      },
      {
        key: 'memory',
        type: 'memory' as const,
        loader: 'CLI' as const,
        name: t('Memory', 'Memoria'),
        tokens: sum(memory),
        who: names(memory) || t('No memory files', 'Sin archivos de memoria'),
      },
      {
        key: 'steering',
        type: 'steering' as const,
        loader: 'Octo' as const,
        name: 'Steering',
        tokens: sum(steering),
        who: names(steering) || t('No docs in .octo/steering', 'Sin docs en .octo/steering'),
      },
      {
        key: 'agent',
        type: 'agent' as const,
        loader: 'Octo' as const,
        name: 'Agent',
        tokens: cur.agent?.tokens ?? 0,
        who: cur.agent?.name ?? t('None for this step', 'Ninguno en este paso'),
      },
      {
        key: 'skills',
        type: 'skills' as const,
        loader: 'Octo' as const,
        name: 'Skills',
        tokens: skillTokens,
        who: cur.skills.map((s) => s.name).join(', ') || t('None for this step', 'Ninguna en este paso'),
      },
    ].filter((s) => inv.backend === 'cli' || s.key !== 'base');
  }, [inv, cur, t]);

  const loaded = cur.total;
  const ticks = [0.25, 0.5];

  return (
    <section aria-label={t('The window', 'La ventana')} className={cn(CARD, 'space-y-5')}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[280px]">
          <h2 className={H2}>{t('The window', 'La ventana')}</h2>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
            <span className="font-display text-[32px] leading-tight font-bold tracking-tight text-ink-50 tabular-nums">
              ≈ {k(loaded)}
            </span>
            <span className="text-[13px] text-dim tabular-nums">
              {t(
                `tokens loaded · ${((loaded / window) * 100).toFixed(1)}% of ${k(window)} · ${k(window - loaded)} left for the work`,
                `tokens cargados · ${((loaded / window) * 100).toFixed(1)}% de ${k(window)} · quedan ${k(window - loaded)} para el trabajo`,
              )}
            </span>
          </div>
        </div>
        <div
          role="group"
          aria-label={t('Step', 'Paso')}
          className="flex flex-wrap gap-1 p-1 rounded-xl bg-elev"
        >
          {STEP_IDS.map((id) => (
            <button
              key={id}
              aria-pressed={step === id}
              onClick={() => onStep(id)}
              className={cn(
                'h-8 px-3.5 rounded-lg text-[12.5px] font-medium transition',
                step === id ? 'bg-card text-ink-50 ring-1 ring-ink-700' : 'text-dim hover:text-ink-50',
              )}
            >
              {STEP_LABEL[id]}
            </button>
          ))}
        </div>
      </div>

      <div>
        {/* The whole window, to scale. */}
        <div className="relative h-11 rounded-lg bg-raised ring-1 ring-inset ring-ink-700 overflow-hidden flex">
          {segments.map((s) => (
            <div
              key={s.key}
              title={`${s.name} ≈ ${k(s.tokens)}`}
              className={cn(CTX[s.type].fill, 'h-full border-r border-card last:border-r-0')}
              style={{ width: pct(s.tokens, window) }}
            />
          ))}
          <div
            aria-hidden
            className="absolute inset-y-0 w-0 border-l-[1.5px] border-dashed border-agent"
            style={{ left: `${TIGHT * 100}%` }}
          />
        </div>
        <div className="relative h-5 mt-1 text-[11.5px] text-faint tabular-nums">
          <span className="absolute left-0">0</span>
          {ticks.map((f) => (
            <span key={f} className="absolute -translate-x-1/2" style={{ left: `${f * 100}%` }}>
              {k(window * f)}
            </span>
          ))}
          <span
            className="absolute -translate-x-1/2 text-agent-text font-medium whitespace-nowrap"
            style={{ left: `${TIGHT * 100}%` }}
          >
            {k(window * TIGHT)} · {t('close to compaction', 'cerca de compactar')}
          </span>
          <span className="absolute right-0">{k(window)}</span>
        </div>
        {/* The lens: the loaded sliver of the window, opened to full width. */}
        <div
          aria-hidden
          className="h-8 bg-raised"
          style={{
            clipPath: `polygon(0 0, ${pct(loaded, window)} 0, 100% 100%, 0 100%)`,
          }}
        />
        <div className="flex h-14 rounded-lg overflow-hidden">
          {segments.map((s) => {
            const Icon = CTX[s.type].icon;
            return (
              <div
                key={s.key}
                className={cn(
                  CTX[s.type].fill,
                  'h-full border-r-2 border-card last:border-r-0 flex items-center overflow-hidden text-ink-950',
                )}
                style={{ width: pct(s.tokens, loaded) }}
              >
                {/* Only where the segment is wide enough to hold it whole. */}
                {s.tokens / loaded > 0.04 && <Icon aria-hidden size={19} className="ml-3.5 shrink-0" />}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {segments.map((s) => {
          const c = CTX[s.type];
          const Icon = c.icon;
          return (
            <div key={s.key} className={cn('rounded-xl p-3.5 space-y-2.5 min-w-0', c.tint)}>
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className={cn('w-8 h-8 rounded-lg grid place-items-center shrink-0 text-ink-950', c.fill)}
                >
                  <Icon size={17} />
                </span>
                <div className="min-w-0">
                  <div className={cn('text-[13px] font-semibold', c.text)}>{s.name}</div>
                  <div className={cn('font-mono text-[11.5px]', c.text)}>{s.loader}</div>
                </div>
                <span className={cn('ml-auto text-[12.5px] font-semibold tabular-nums', c.text)}>
                  {Math.round((s.tokens / loaded) * 100)}%
                </span>
              </div>
              <div className="font-display text-[24px] leading-none font-bold tracking-tight text-ink-50 tabular-nums">
                {s.tokens ? `≈ ${k(s.tokens)}` : '0'}
              </div>
              <div className="text-[12.5px] text-ink-200 break-words">{s.who}</div>
            </div>
          );
        })}
      </div>

      <p className="m-0 text-[12px] text-faint leading-relaxed">
        {t(
          'Sizes are estimates (characters ÷ 3.5); the CLI figure is a rule of thumb. On top come the step’s own instructions and your prompt.',
          'Los tamaños son estimados (caracteres ÷ 3,5); la cifra del CLI es una regla práctica. Encima van las instrucciones propias del paso y tu prompt.',
        )}
        {measured.lightest != null &&
          ` ${t(
            `The lightest run on record peaked at ${k(measured.lightest)}.`,
            `El run más liviano registrado llegó a ${k(measured.lightest)}.`,
          )}`}
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Per step: loaded against measured
// ---------------------------------------------------------------------------

const HATCH = {
  backgroundImage: 'repeating-linear-gradient(135deg, rgb(var(--ink-600)) 0 1.5px, transparent 1.5px 6px)',
};

function StepsCard({
  inv,
  steps,
  measured,
  active,
  onStep,
}: {
  inv: ContextInventory;
  steps: StepLoad[];
  measured: Measured;
  active: StepId;
  onStep: (s: StepId) => void;
}) {
  const t = useT();
  const top = Math.max(
    ...steps.map((s) => s.total),
    ...Object.values(measured.byStep).map((m) => m?.peak ?? 0),
  );
  // A round ceiling a little past the largest value, so no bar touches the edge.
  const scale = Math.ceil((top * 1.15) / 10_000) * 10_000;
  const anyMeasured = Object.keys(measured.byStep).length > 0;

  return (
    <section aria-label={t('Per step', 'Por paso')} className={cn(CARD, 'space-y-4 min-w-0')}>
      <div>
        <h2 className={H2}>
          {t(
            'Per step: what we load against what the run used',
            'Por paso: lo que cargamos contra lo que el run usó',
          )}
        </h2>
        <p className="m-0 mt-1 text-[12.5px] text-dim leading-relaxed">
          {t(
            'Each bar stacks the five kinds of context. The mark is the measured peak; the hatched stretch is what the run read with its tools.',
            'Cada barra apila los cinco tipos de contexto. La marca es el pico medido; el tramo rayado es lo que el run leyó con sus tools.',
          )}
        </p>
      </div>

      <div className="space-y-1">
        {steps.map((s) => {
          const m = measured.byStep[s.id];
          return (
            <button
              key={s.id}
              onClick={() => onStep(s.id)}
              aria-pressed={active === s.id}
              className={cn(
                'w-full grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1.5 text-left rounded-lg px-2 py-2 transition',
                active === s.id ? 'bg-elev/70' : 'hover:bg-elev/40',
              )}
            >
              <span className="min-w-0 truncate">
                <span className="text-[13px] font-semibold text-ink-50">{STEP_LABEL[s.id]}</span>
                <span className="ml-2 font-mono text-[11.5px] text-faint">
                  {s.agent?.name ?? t('no agent', 'sin agent')}
                </span>
              </span>
              <span className="text-right text-[12.5px] text-dim tabular-nums whitespace-nowrap">
                <span className="font-semibold text-ink-50">≈ {k(s.total)}</span>
                {' · '}
                {m
                  ? t(`peak ${k(m.peak)} (${m.runs})`, `pico ${k(m.peak)} (${m.runs})`)
                  : t('not measured', 'sin medir')}
              </span>
              <span className="relative col-span-2 h-[22px] rounded bg-panel ring-1 ring-inset ring-ink-700/70">
                <span className="absolute inset-0 flex rounded overflow-hidden">
                  {STACK.map((ty) => (
                    <span
                      key={ty}
                      className={CTX[ty].fill}
                      style={{ width: pct(loadByType(inv, s)[ty], scale) }}
                    />
                  ))}
                </span>
                {m && m.peak > s.total && (
                  <span
                    className="absolute inset-y-0"
                    style={{
                      ...HATCH,
                      left: pct(s.total, scale),
                      width: pct(m.peak - s.total, scale),
                    }}
                  />
                )}
                {m && (
                  <span
                    aria-hidden
                    className="absolute -inset-y-1 w-0.5 bg-ink-50"
                    style={{ left: pct(m.peak, scale) }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-dim border-t border-ink-700/70 pt-3.5">
        {STACK.map((ty) => (
          <Key key={ty} swatch={<span className={cn('w-3 h-3 rounded-[3px]', CTX[ty].fill)} />}>
            {typeName(ty, t)}
          </Key>
        ))}
        <Key swatch={<span className="w-3 h-3 ring-1 ring-ink-700" style={HATCH} />}>
          {t('read with tools', 'leído con tools')}
        </Key>
        <Key swatch={<span className="w-0.5 h-3.5 bg-ink-50" />}>
          {t('measured peak (median)', 'pico medido (mediana)')}
        </Key>
        <span className="ml-auto tabular-nums">
          {t('scale', 'escala')} 0 – {k(scale)}
        </span>
      </div>
      {!anyMeasured && (
        <p className="m-0 text-[12px] text-faint">
          {t(
            'No run has reported its usage yet. Usage is recorded from now on: run a step and its mark appears.',
            'Ningún run informó su uso todavía. El uso se registra de ahora en más: corré un paso y aparece su marca.',
          )}
        </p>
      )}
    </section>
  );
}

function Key({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="inline-flex">
        {swatch}
      </span>
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Where to cut
// ---------------------------------------------------------------------------

function AdviceCard({ advice }: { advice: Advice[] }) {
  const t = useT();
  const openFile = useUi((s) => s.openFile);
  const openLibrary = useUi((s) => s.openLibrary);
  return (
    <section aria-label={t('Where to cut', 'Dónde recortar')} className={cn(CARD, 'min-w-0')}>
      <h2 className={H2}>{t('Where to cut', 'Dónde recortar')}</h2>
      {advice.length === 0 ? (
        <p className="m-0 mt-3 text-[12.5px] text-dim">
          {t(
            'Nothing stands out: no source here is large enough to be worth moving.',
            'Nada llama la atención: ninguna fuente es tan grande como para moverla.',
          )}
        </p>
      ) : (
        <ul className="m-0 p-0 list-none divide-y divide-ink-700/70">
          {advice.map((a) => (
            <li key={a.id} className="flex gap-3 py-4 last:pb-0">
              {a.type ? (
                <TypeTile type={a.type} />
              ) : (
                <span
                  aria-hidden
                  className="w-8 h-8 rounded-lg grid place-items-center shrink-0 bg-elev text-dim"
                >
                  <Gauge size={17} />
                </span>
              )}
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ink-50">{a.title}</div>
                <p
                  className={cn(
                    'm-0 mt-0.5 text-[12.5px] leading-relaxed',
                    a.tone === 'act' ? 'text-ink-200' : 'text-dim',
                  )}
                >
                  {a.body}
                </p>
                {(a.saves || a.action) && (
                  <div className="flex flex-wrap items-center gap-2.5 mt-2">
                    {!!a.saves && a.saves > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-agent-tint text-agent-text">
                        {/* The accent is spent only on what waits on the user. */}
                        <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-agent" />
                        {t('up to', 'hasta')} −{k(a.saves)} {a.per}
                      </span>
                    )}
                    {a.action && (
                      <button
                        onClick={() => {
                          const act = a.action!;
                          if (act.kind === 'file') openFile(act.path);
                          else openLibrary(act.section);
                        }}
                        className="text-[12.5px] font-medium text-ink-50 underline underline-offset-2 hover:text-dim"
                      >
                        {a.action.label}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

interface SourceRow {
  key: string;
  type: CtxType;
  name: string;
  sub: string;
  path?: string;
  loader: 'cli' | 'octo';
  when: string;
  tokens: number;
  always: boolean;
  off?: boolean;
  unmeasured?: boolean;
  duplicate?: boolean;
  approximate?: boolean;
}

function SourcesCard({ inv, steps }: { inv: ContextInventory; steps: StepLoad[] }) {
  const t = useT();
  const openFile = useUi((s) => s.openFile);

  const rows = useMemo<SourceRow[]>(() => {
    const rel = (p?: string) =>
      !p
        ? ''
        : p.startsWith(inv.root + '/')
          ? `./${p.slice(inv.root.length + 1)}`
          : p.replace(/^(\/Users|\/home)\/[^/]+\//, '~/').replace(/^[A-Za-z]:\\Users\\[^\\]+\\/, '~\\');
    const out: SourceRow[] = inv.sources.map((s) => ({
      key: s.id,
      type: typeOfSource(s),
      name: s.label,
      sub: s.reason === 'cli-base' ? (s.detail ?? '') : s.path ? rel(s.path) : (s.detail ?? ''),
      path: s.path,
      loader: s.loader,
      when: whenOf(s, t),
      tokens: s.tokens,
      always: s.load === 'always',
      off: s.load === 'off',
      unmeasured: s.unmeasured,
      duplicate: !!s.duplicateOf,
      approximate: s.approximate,
    }));
    // The agents and skills the steps pull in, each once, with the steps that use it.
    const parts = new Map<
      string,
      {
        name: string;
        path?: string;
        tokens: number;
        kind: string;
        steps: StepId[];
      }
    >();
    for (const st of steps) {
      const add = (p: { name: string; path?: string; tokens: number }, kind: string) => {
        const key = `${kind}:${p.name}`;
        const e = parts.get(key) ?? { ...p, kind, steps: [] };
        e.steps.push(st.id);
        parts.set(key, e);
      };
      if (st.agent) add(st.agent, 'agent');
      st.skills.forEach((s) => add(s, 'skill'));
    }
    for (const [key, p] of parts) {
      out.push({
        key,
        type: p.kind === 'agent' ? 'agent' : 'skills',
        name: p.name,
        sub: rel(p.path) || p.kind,
        path: p.path,
        loader: 'octo',
        when: t(
          `When the router picks it: ${p.steps.map((id) => STEP_LABEL[id]).join(', ')}`,
          `Cuando el router lo elige: ${p.steps.map((id) => STEP_LABEL[id]).join(', ')}`,
        ),
        tokens: p.tokens,
        always: false,
      });
    }
    return out.sort((a, b) => Number(b.always) - Number(a.always) || b.tokens - a.tokens);
  }, [inv, steps, t]);

  const max = Math.max(1, ...rows.map((r) => r.tokens));

  return (
    <section aria-label={t('Sources', 'Fuentes')} className={cn(CARD, 'space-y-3')}>
      <h2 className={H2}>{t('Sources', 'Fuentes')}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
          <thead>
            <tr className="text-left text-[12.5px] text-faint">
              <th scope="col" className="font-medium py-2 pr-3">
                {t('Source', 'Fuente')}
              </th>
              <th scope="col" className="font-medium py-2 px-3">
                {t('Type', 'Tipo')}
              </th>
              <th scope="col" className="font-medium py-2 px-3 whitespace-nowrap">
                {t('Loaded by', 'La carga')}
              </th>
              <th scope="col" className="font-medium py-2 px-3">
                {t('When', 'Cuándo')}
              </th>
              <th scope="col" className="font-medium py-2 pl-3 text-right w-[34%]">
                ≈ tokens
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={cn('border-t border-ink-700/70', r.off && 'opacity-60')}>
                <td className="py-2.5 pr-3">
                  <div className="flex items-center gap-2.5">
                    <TypeTile type={r.type} size="sm" />
                    <div className="min-w-0">
                      {r.path ? (
                        <button
                          onClick={() => openFile(r.path!)}
                          className="font-semibold text-ink-50 hover:underline underline-offset-2 text-left"
                        >
                          {r.name}
                        </button>
                      ) : (
                        <span className="font-semibold text-ink-50">{r.name}</span>
                      )}
                      {r.duplicate && (
                        <span className="ml-2 text-[11.5px] font-medium px-1.5 py-0.5 rounded bg-agent-tint text-agent-text">
                          {t('loaded twice', 'cargado dos veces')}
                        </span>
                      )}
                      <div className="font-mono text-[11.5px] text-faint break-all">{r.sub}</div>
                    </div>
                  </div>
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className={cn(
                      'text-[12.5px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap',
                      CTX[r.type].tint,
                      CTX[r.type].text
                    )}
                  >
                    {typeName(r.type, t)}
                  </span>
                </td>
                <td className="py-2.5 px-3">
                  {/* Shape says who: a hard square for the CLI, a rounded tag for Octo. */}
                  <span
                    className={cn(
                      'font-mono text-[11.5px] px-1.5 py-0.5',
                      r.loader === 'cli' ? 'bg-ink-50 text-ink-950' : 'rounded-md bg-elev text-ink-100',
                    )}
                  >
                    {r.loader === 'cli' ? 'CLI' : 'Octo'}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-[12.5px] text-ink-200">{r.when}</td>
                <td className="py-2.5 pl-3">
                  {r.unmeasured ? (
                    <div className="text-right text-[12.5px] text-faint">
                      {t('not measurable without starting it', 'no se puede medir sin arrancarlo')}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 h-2 rounded bg-raised overflow-hidden">
                        <div
                          className={cn('h-full', CTX[r.type].fill, !r.always && 'opacity-55')}
                          style={{ width: pct(r.tokens, max) }}
                        />
                      </div>
                      <span className="w-16 shrink-0 text-right font-semibold text-ink-50 tabular-nums">
                        {r.approximate ? '~' : ''}
                        {k(r.tokens)}
                      </span>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Measured runs
// ---------------------------------------------------------------------------

const PART_LABEL = (p: PromptPart, t: Translate): string =>
  p.kind === 'steering'
    ? `Steering · ${p.name ?? ''}`
    : p.kind === 'steering-menu'
      ? t('Steering · menu of optional docs', 'Steering · menú de docs opcionales')
      : p.kind === 'skill'
        ? `Skill · ${p.name}`
        : p.kind === 'agent'
          ? `Agent · ${p.name}`
          : t('Octo’s instructions for the step', 'Instrucciones de Octo para el paso');

function RunsCard({ measured }: { measured: Measured }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  if (measured.heaviest.length === 0) return null;
  const max = measured.heaviest[0].context_tokens ?? 1;

  return (
    <section aria-label={t('Heaviest runs', 'Runs más pesados')} className={cn(CARD, 'space-y-3')}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className={H2}>{t('Heaviest runs', 'Runs más pesados')}</h2>
        <span className="text-[12.5px] text-dim tabular-nums">
          {t(`${measured.runs.length} measured`, `${measured.runs.length} medidos`)}
          {measured.cacheShare != null &&
            ` · ${t(
              `${Math.round(measured.cacheShare * 100)}% of prompt tokens came from the cache`,
              `${Math.round(measured.cacheShare * 100)}% de los tokens de prompt salieron del caché`,
            )}`}
        </span>
      </div>
      <ul className="m-0 p-0 list-none divide-y divide-ink-700/70">
        {measured.heaviest.map((r) => {
          const peak = r.context_tokens ?? 0;
          const win = r.context_window || measured.window;
          const share = peak / win;
          const stepId = stepOfRun(r);
          const isOpen = open === r.id;
          return (
            <li key={r.id}>
              <button
                onClick={() => setOpen(isOpen ? null : r.id)}
                aria-expanded={isOpen}
                className="w-full flex flex-wrap items-center gap-3 py-2.5 text-left"
              >
                <ChevronDown
                  size={14}
                  className={cn('text-faint transition-transform shrink-0', isOpen && 'rotate-180')}
                />
                <span className="w-[200px] shrink-0 min-w-0">
                  <span className="block text-[13px] font-semibold text-ink-50">
                    {stepId ? STEP_LABEL[stepId] : (r.kind ?? r.source)}
                    {r.task_id ? ` · ${r.task_id}` : ''}
                  </span>
                  <span className="block font-mono text-[11.5px] text-faint truncate">
                    {r.agent ?? t('no agent', 'sin agent')} · {new Date(r.started_at).toLocaleDateString()}
                  </span>
                </span>
                <span className="flex-1 min-w-[200px] h-2 bg-panel ring-1 ring-inset ring-ink-700/70">
                  <span className="block h-full bg-ink-50" style={{ width: pct(peak, max) }} />
                </span>
                <span className="w-[150px] shrink-0 text-right text-[12.5px] tabular-nums">
                  <span className="font-semibold text-ink-50">{k(peak)}</span>
                  <span className={cn('ml-1.5', share >= TIGHT ? 'text-agent-text font-medium' : 'text-dim')}>
                    {Math.round(share * 100)}% {t('of window', 'de la ventana')}
                  </span>
                </span>
              </button>
              {isOpen && <RunBreakdown row={r} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What one recorded run's prompt was assembled from, read back out of its stored text. */
function RunBreakdown({ row }: { row: RunUsageRow }) {
  const t = useT();
  const agents = useWorkspace((s) => s.agents);
  const skills = useWorkspace((s) => s.skills);
  const openOverlay = useUi((s) => s.openOverlay);
  const [parts, setParts] = useState<PromptPart[] | null>(null);
  const [promptTokens, setPromptTokens] = useState(0);

  useEffect(() => {
    let live = true;
    window.octo.history.getRun(row.id).then((run) => {
      if (!live) return;
      const agent = agents.find((a) => a.name === run?.agent);
      setParts(splitSystemPrompt(run?.system, { agent: agent ?? null, skills }));
      setPromptTokens(estimateTokens(run?.prompt));
    });
    return () => {
      live = false;
    };
  }, [row.id, agents, skills]);

  if (!parts) return <p className="m-0 pb-3 pl-7 text-[12.5px] text-faint">{t('Reading…', 'Leyendo…')}</p>;

  const sent = parts.reduce((n, p) => n + p.tokens, 0) + promptTokens;
  const peak = row.context_tokens ?? 0;
  const lines = [
    ...parts.map((p) => ({ label: PART_LABEL(p, t), tokens: p.tokens })),
    { label: t('Your prompt', 'Tu prompt'), tokens: promptTokens },
  ];

  return (
    <div className="pl-7 pb-4 space-y-2.5">
      <table className="w-full max-w-[640px] border-collapse text-[12.5px]">
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="py-1 pr-3 text-ink-200">{l.label}</td>
              <td className="py-1 text-right font-semibold text-ink-50 tabular-nums">≈ {k(l.tokens)}</td>
            </tr>
          ))}
          <tr className="border-t border-ink-700/70">
            <td className="py-1.5 pr-3 text-dim">
              {t(
                'The rest of the peak: the CLI itself, its memory files, and what the run read with tools',
                'El resto del pico: el CLI, sus archivos de memoria, y lo que el run leyó con tools',
              )}
            </td>
            <td className="py-1.5 text-right font-semibold text-ink-50 tabular-nums">
              ≈ {k(Math.max(0, peak - sent))}
            </td>
          </tr>
        </tbody>
      </table>
      <button
        onClick={() => openOverlay({ kind: 'run', runId: row.id })}
        className="text-[12.5px] font-medium text-ink-50 underline underline-offset-2 hover:text-dim"
      >
        {t('Open the run', 'Abrir el run')}
      </button>
    </div>
  );
}
