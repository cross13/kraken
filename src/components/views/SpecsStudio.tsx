import { ConfirmButton } from '../ConfirmButton';
import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Search,
  Trash2,
  FileCode2,
  Bug,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Activity,
  Timer,
  Hash,
  ExternalLink,
  GitBranch,
  Layers,
  BarChart3,
  Inbox,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { cn } from '../../lib/cn';
import { ContextChart, fmtCost, fmtTokens } from './ContextChart';
import { useT, type Translate } from '../../lib/i18n';
import type {
  SpecMeta,
  SpecPhase,
  SpecRunStat,
  RunRow,
  SpecEventRow,
} from '../../../electron/shared/types';
import { ModuleHeader, ModuleTabs, ModuleSection, Explainer, Callout } from '../ModuleShell';

const explainer = (t: Translate) => [
  {
    heading: t('What this shows', 'Qué muestra'),
    body: t(
      'Every spec is a folder under .octo/specs/ (spec.json + phase markdown). Analytics sets the run history kept in the app database against those specs so you can see where the effort went.',
      'Cada spec es una carpeta en .octo/specs/ (spec.json + el markdown de cada fase). Analíticas cruza el historial de runs guardado en la base de la app con esos specs para que veas a dónde se fue el esfuerzo.'
    ),
  },
  {
    heading: t('The numbers', 'Los números'),
    body: t(
      'Counts by phase and kind, plus run totals, error rate, and time spent — from the runs table (every Claude invocation) grouped per spec.',
      'Cantidades por fase y tipo, más el total de runs, la tasa de error y el tiempo invertido — de la tabla de runs (cada invocación de Claude) agrupada por spec.'
    ),
  },
  {
    heading: t('Reviewing a spec', 'Revisar un spec'),
    body: t(
      'Pick a spec to see its recent runs, the timeline of phase advances, and links into each run. Nothing here changes a spec — it is read and delete only.',
      'Elegí un spec para ver sus runs recientes, la línea de tiempo de avances de fase y los links a cada run. Nada de acá modifica un spec — es solo lectura y borrado.'
    ),
  },
  {
    heading: t('Deleting', 'Borrar'),
    body: t(
      "Delete removes the spec's folder on disk AND its run history (runs, events, file changes). This is permanent. Home's board is the usual place to delete; this one is here for when you are already reading a spec's history.",
      'Borrar elimina la carpeta del spec en disco Y su historial de runs (runs, eventos, cambios de archivos). Es permanente. El board de Home es el lugar habitual para borrar; este está para cuando ya estás leyendo el historial de un spec.'
    ),
  },
];

const PHASE_ORDER: SpecPhase[] = ['requirements', 'plan', 'build', 'done'];
// The phase names are the documents' own names; only "done" is a plain word.
const phaseLabel = (p: SpecPhase, t: Translate) =>
  p === 'requirements' ? 'Requirements' : p === 'plan' ? 'Plan' : p === 'build' ? 'Build' : t('Done', 'Entregado');

function ago(t: Translate, iso?: string | null) {
  if (!iso) return '—';
  const at = new Date(iso).getTime();
  if (!at) return '—';
  const s = Math.max(0, (Date.now() - at) / 1000);
  const back = (n: string) => t(`${n} ago`, `hace ${n}`);
  if (s < 60) return t('just now', 'recién');
  if (s < 3600) return back(`${Math.floor(s / 60)}m`);
  if (s < 86400) return back(`${Math.floor(s / 3600)}h`);
  return back(`${Math.floor(s / 86400)}d`);
}

function fmtDuration(ms?: number | null) {
  if (!ms || ms <= 0) return '0s';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

/**
 * Activity › **Analytics** — where the runs went, per spec. One name for it
 * everywhere: the tab, this header, ⌘K and Home's link.
 */
export function SpecsStudio() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const focusComposer = useUi((s) => s.focusComposer);
  const specs = useWorkspace((s) => s.specs);
  const [tab, setTab] = useState<'overview' | 'specs'>('overview');
  const [statsBySpec, setStatsBySpec] = useState<Record<string, SpecRunStat>>({});
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadStats = () => {
    if (!root) return;
    window.octo.history.specRunStats(root).then((rows) => {
      const map: Record<string, SpecRunStat> = {};
      for (const r of rows) map[r.spec_id] = r;
      setStatsBySpec(map);
    });
  };

  // Refetch aggregates whenever the spec set changes (covers deletes/creates).
  useEffect(loadStats, [root, specs.length]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return specs;
    return specs.filter(
      (s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
    );
  }, [specs, query]);

  const selected = specs.find((s) => s.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<LayoutDashboard size={18} />}
        title={t('Analytics', 'Analíticas')}
        subtitle={t(
          `${specs.length} specs · runs, time and errors per spec`,
          `${specs.length} specs · runs, tiempo y errores por spec`
        )}
      />

      {!root ? (
        <div className="flex-1 grid place-items-center text-center">
          <div>
            <p className="text-[13px] text-dim mb-3">
              {t('Open a folder to see its analytics.', 'Abrí una carpeta para ver sus analíticas.')}
            </p>
            <button
              onClick={pickWorkspace}
              className="text-[12.5px] px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
            >
              {t('Open folder', 'Abrir carpeta')}
            </button>
          </div>
        </div>
      ) : specs.length === 0 ? (
        <div className="flex-1 grid place-items-center text-center">
          <div>
            <Inbox size={30} className="text-faint mx-auto mb-3" />
            <p className="text-[13px] text-dim">{t('No specs yet.', 'Todavía no hay specs.')}</p>
            <p className="text-[12px] text-faint mt-1 mb-3">
              {t(
                'Create one on Home and its runs are counted here.',
                'Creá uno en Home y sus runs se cuentan acá.'
              )}
            </p>
            <button
              onClick={() => focusComposer()}
              className="text-[12.5px] px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
            >
              {t('New spec', 'Nuevo spec')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <ModuleTabs
            tabs={[
              { key: 'overview', label: t('Overview', 'Resumen'), icon: <BarChart3 size={13} /> },
              { key: 'specs', label: 'Specs', icon: <FileCode2 size={13} /> },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'overview' ? (
            <OverviewTab specs={specs} statsBySpec={statsBySpec} onOpenSpec={(id) => {
              setSelectedId(id);
              setTab('specs');
            }} />
          ) : (
            <div className="flex-1 min-h-0 flex">
              {/* list */}
              <div className="k-listpane border-r border-ink-800/40 flex flex-col min-h-0">
                <div className="p-3">
                  <div className="flex items-center gap-2 px-2.5 h-8 rounded-lg bg-elev">
                    <Search size={13} className="text-faint" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t('Search specs…', 'Buscar specs…')}
                      aria-label={t('Search specs', 'Buscar specs')}
                      className="flex-1 bg-transparent text-[12.5px] text-ink-50 outline-none placeholder:text-faint"
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
                  {filtered.map((s) => (
                    <SpecRow
                      key={s.id}
                      spec={s}
                      stat={statsBySpec[s.id]}
                      active={selected?.id === s.id}
                      onSelect={() => setSelectedId(s.id)}
                    />
                  ))}
                </div>
              </div>

              {/* detail */}
              <div className="flex-1 min-w-0 overflow-y-auto">
                <div className="k-wide py-6">
                  <Explainer title={t('How this works', 'Cómo funciona')} points={explainer(t)} />
                  {selected ? (
                    <SpecDetail
                      key={selected.id}
                      spec={selected}
                      stat={statsBySpec[selected.id]}
                      onDeleted={() => {
                        setSelectedId(null);
                        loadStats();
                      }}
                    />
                  ) : (
                    <div className="text-[13px] text-faint">
                      {t('Select a spec to review it.', 'Elegí un spec para revisarlo.')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function OverviewTab({
  specs,
  statsBySpec,
  onOpenSpec,
}: {
  specs: SpecMeta[];
  statsBySpec: Record<string, SpecRunStat>;
  onOpenSpec: (id: string) => void;
}) {
  const t = useT();
  const agg = useMemo(() => {
    const byPhase: Record<SpecPhase, number> = { requirements: 0, plan: 0, build: 0, done: 0 };
    let features = 0;
    let bugfixes = 0;
    for (const s of specs) {
      byPhase[s.phase]++;
      if (s.kind === 'bugfix') bugfixes++;
      else features++;
    }
    let runs = 0;
    let errors = 0;
    let totalMs = 0;
    for (const st of Object.values(statsBySpec)) {
      runs += st.runs;
      errors += st.errors;
      totalMs += st.total_duration_ms;
    }
    return { byPhase, features, bugfixes, runs, errors, totalMs };
  }, [specs, statsBySpec]);

  const errorRate = agg.runs ? Math.round((agg.errors / agg.runs) * 100) : 0;
  const topSpecs = useMemo(
    () =>
      [...specs]
        .map((s) => ({ spec: s, stat: statsBySpec[s.id] }))
        .filter((x) => x.stat && x.stat.runs > 0)
        .sort((a, b) => (b.stat!.runs || 0) - (a.stat!.runs || 0))
        .slice(0, 6),
    [specs, statsBySpec]
  );
  const maxRuns = topSpecs[0]?.stat?.runs ?? 1;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="k-wide py-6">
        <Explainer title={t('How this works', 'Cómo funciona')} points={explainer(t)} />

        {/* stat cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-7">
          <StatCard icon={<Layers size={15} />} label="Specs" value={specs.length} />
          <StatCard
            icon={<CheckCircle2 size={15} />}
            label={t('Done', 'Entregados')}
            value={agg.byPhase.done}
            tone="good"
          />
          <StatCard
            icon={<Clock size={15} />}
            label={t('In progress', 'En curso')}
            value={specs.length - agg.byPhase.done}
          />
          <StatCard icon={<Activity size={15} />} label="Runs" value={agg.runs} />
          <StatCard
            icon={<AlertTriangle size={15} />}
            label={t('Error rate', 'Tasa de error')}
            value={`${errorRate}%`}
            tone={errorRate > 20 ? 'bad' : undefined}
          />
          <StatCard icon={<Timer size={15} />} label={t('Time spent', 'Tiempo invertido')} value={fmtDuration(agg.totalMs)} />
        </div>

        {/* phase distribution */}
        <ModuleSection
          title={t('Pipeline', 'Pipeline')}
          desc={t('Which phase each spec is in.', 'En qué fase está cada spec.')}
        >
          <div className="space-y-2">
            {PHASE_ORDER.map((p) => {
              const n = agg.byPhase[p];
              const pct = specs.length ? Math.round((n / specs.length) * 100) : 0;
              return (
                <div key={p} className="flex items-center gap-3">
                  <div className="w-24 text-[12px] text-dim shrink-0">{phaseLabel(p, t)}</div>
                  <div className="flex-1 h-2.5 rounded-full bg-elev/70 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full', p === 'done' ? 'bg-good' : 'bg-accent')}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="w-16 text-right text-[11.5px] text-faint shrink-0">
                    {n} · {pct}%
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 mt-4 text-[12px] text-dim">
            <span className="flex items-center gap-1.5">
              <FileCode2 size={13} className="text-accent" /> {agg.features} feature
              {agg.features === 1 ? '' : 's'}
            </span>
            <span className="flex items-center gap-1.5">
              <Bug size={13} className="text-accent" /> {agg.bugfixes} bugfix
              {agg.bugfixes === 1 ? '' : 'es'}
            </span>
          </div>
        </ModuleSection>

        {/* most active */}
        <ModuleSection
          title={t('Most active', 'Los más activos')}
          desc={t(
            'Specs that took the most runs. Click one to review it.',
            'Los specs que más runs consumieron. Hacé clic en uno para revisarlo.'
          )}
        >
          {topSpecs.length === 0 ? (
            <Callout>
              {t(
                'No runs recorded yet. Draft or build a spec and the numbers appear here.',
                'Todavía no hay runs registrados. Redactá o construí un spec y los números aparecen acá.'
              )}
            </Callout>
          ) : (
            <div className="space-y-1.5">
              {topSpecs.map(({ spec, stat }) => (
                <button
                  key={spec.id}
                  onClick={() => onOpenSpec(spec.id)}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg bg-elev/50 hover:bg-elev text-left transition"
                >
                  <span className="text-[12.5px] text-ink-100 truncate w-48 shrink-0">
                    {spec.name}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-ink-800/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${Math.round(((stat!.runs || 0) / maxRuns) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[11.5px] text-dim shrink-0 w-24 text-right">
                    {stat!.runs} runs · {fmtDuration(stat!.total_duration_ms)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </ModuleSection>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="rounded-xl bg-elev/50 ring-1 ring-ink-800/40 px-3.5 py-3">
      <div
        className={cn(
          'flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide mb-1.5',
          tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-faint'
        )}
      >
        {icon}
        {label}
      </div>
      <div className="font-display text-[22px] font-bold text-ink-50 leading-none">{value}</div>
    </div>
  );
}

function SpecRow({
  spec,
  stat,
  active,
  onSelect,
}: {
  spec: SpecMeta;
  stat?: SpecRunStat;
  active: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  return (
    <button
      onClick={onSelect}
      className={cn(
        'w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left transition',
        active ? 'bg-accent/12 ring-1 ring-accent/30' : 'hover:bg-elev/60'
      )}
    >
      {spec.kind === 'bugfix' ? (
        <Bug size={13} className={cn('mt-0.5 shrink-0', active ? 'text-accent' : 'text-dim')} />
      ) : (
        <FileCode2 size={13} className={cn('mt-0.5 shrink-0', active ? 'text-accent' : 'text-dim')} />
      )}
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] text-ink-100 font-medium truncate">{spec.name}</div>
        <div className="flex items-center gap-1.5 mt-0.5">
          <PhaseBadge phase={spec.phase} />
          <span className="text-[10.5px] text-faint">
            {stat?.runs ?? 0} runs · {ago(t, spec.updatedAt)}
          </span>
        </div>
      </div>
    </button>
  );
}

function PhaseBadge({ phase }: { phase: SpecPhase }) {
  const t = useT();
  return (
    <span
      className={cn(
        'text-[9.5px] font-mono px-1.5 py-0.5 rounded uppercase tracking-wide',
        phase === 'done' ? 'bg-good/15 text-good' : 'bg-accent/12 text-accent'
      )}
    >
      {phaseLabel(phase, t)}
    </span>
  );
}

function SpecDetail({
  spec,
  stat,
  onDeleted,
}: {
  spec: SpecMeta;
  stat?: SpecRunStat;
  onDeleted: () => void;
}) {
  const t = useT();
  const root = useWorkspace((s) => s.root)!;
  const deleteSpec = useWorkspace((s) => s.deleteSpec);
  const openOverlay = useUi((s) => s.openOverlay);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const closeSpec = useUi((s) => s.closeSpec);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [events, setEvents] = useState<SpecEventRow[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    window.octo.history.listRuns({ workspacePath: root, specId: spec.id, limit: 400 }).then(setRuns);
    window.octo.history.listSpecEvents(root, spec.id).then(setEvents);
  }, [root, spec.id]);

  const remove = async () => {
    setDeleting(true);
    setErr(null);
    try {
      await deleteSpec(spec.id);
      // The Spec surface mounts on `activeSpecId`; deleting the spec it holds
      // would leave it reading a folder that no longer exists.
      if (activeSpecId === spec.id) closeSpec();
      onDeleted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="flex items-start gap-3 mb-4">
        <div className="w-11 h-11 grid place-items-center rounded-xl bg-accent/12 text-accent shrink-0">
          {spec.kind === 'bugfix' ? <Bug size={20} /> : <FileCode2 size={20} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[19px] font-bold text-ink-50 truncate">{spec.name}</h2>
            <PhaseBadge phase={spec.phase} />
          </div>
          <p className="text-[12px] text-faint mt-0.5 font-mono truncate">
            .octo/specs/{spec.id}
          </p>
        </div>
        <ConfirmButton
          onConfirm={remove}
          disabled={deleting}
          stack
          detail={
            <>
              {t('Delete this spec? Its folder', '¿Borrar este spec? Su carpeta')}{' '}
              <code className="font-mono">.octo/specs/{spec.id}</code>{' '}
              {t('and its run history are removed for good.', 'y su historial de runs se eliminan para siempre.')}
            </>
          }
          confirmLabel={t('Yes, delete', 'Sí, borrar')}
          className="flex items-center gap-1.5 text-[12px] font-medium px-3 h-8 rounded-lg bg-bad/10 text-bad hover:bg-bad/20 disabled:opacity-40 shrink-0"
        >
          <Trash2 size={13} /> {deleting ? t('Deleting…', 'Borrando…') : t('Delete', 'Borrar')}
        </ConfirmButton>
      </div>

      {err && <p className="text-[12px] text-bad mb-3">{err}</p>}

      {/* quick stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-6">
        <MiniStat icon={<Activity size={13} />} label="Runs" value={stat?.runs ?? 0} />
        <MiniStat
          icon={<AlertTriangle size={13} />}
          label={t('Errors', 'Errores')}
          value={stat?.errors ?? 0}
          tone={stat && stat.errors > 0 ? 'bad' : undefined}
        />
        <MiniStat icon={<Timer size={13} />} label={t('Time', 'Tiempo')} value={fmtDuration(stat?.total_duration_ms)} />
        <MiniStat icon={<Clock size={13} />} label={t('Last run', 'Último run')} value={ago(t, stat?.last_run_at)} />
      </div>

      {/* meta */}
      <div className="flex flex-wrap items-center gap-2 mb-6 text-[11.5px]">
        <span className="flex items-center gap-1.5 text-dim px-2.5 py-1 rounded-lg bg-elev">
          <Hash size={12} className="text-accent" /> {t('created', 'creado')} {ago(t, spec.createdAt)}
        </span>
        {spec.branch && (
          <span className="flex items-center gap-1.5 text-dim px-2.5 py-1 rounded-lg bg-elev">
            <GitBranch size={12} className="text-accent" /> {spec.branch}
          </span>
        )}
        {spec.prNumber && spec.prUrl && (
          <button
            onClick={() => window.octo.shell.openUrl(spec.prUrl!)}
            className="flex items-center gap-1.5 text-dim px-2.5 py-1 rounded-lg bg-elev hover:text-ink-50"
          >
            PR #{spec.prNumber} <ExternalLink size={10} />
          </button>
        )}
      </div>

      {/* context per task */}
      <ModuleSection
        title={t('Context used per task', 'Contexto usado por tarea')}
        desc={t(
          'How full each task’s run got the model’s window, and what this spec has cost so far.',
          'Cuánto llenó la ventana del modelo el run de cada tarea, y cuánto lleva gastado este spec.'
        )}
      >
        <ContextChart runs={runs} onOpen={(runId) => openOverlay({ kind: 'run', runId })} />
      </ModuleSection>

      {/* recent runs */}
      <ModuleSection
        title={t('Recent runs', 'Runs recientes')}
        desc={t('The latest runs recorded for this spec. Click one to open it.', 'Los últimos runs registrados de este spec. Hacé clic en uno para abrirlo.')}
      >
        {runs.length === 0 ? (
          <Callout>{t('No runs recorded for this spec yet.', 'Todavía no hay runs registrados de este spec.')}</Callout>
        ) : (
          <div className="space-y-1">
            {runs.slice(0, 20).map((r) => (
              <button
                key={r.id}
                onClick={() => openOverlay({ kind: 'run', runId: r.id })}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-elev/40 hover:bg-elev text-left transition"
              >
                <StatusDot status={r.status} />
                <span className="text-[12px] text-ink-100 truncate flex-1">
                  {r.kind ?? 'run'}
                  {r.task_id ? ` · ${r.task_id}` : ''}
                  <span className="text-faint"> · {r.source}</span>
                </span>
                {r.agent && (
                  <span className="text-[10.5px] text-faint truncate max-w-[120px] hidden sm:block">
                    {r.agent}
                  </span>
                )}
                {r.context_tokens != null && r.context_tokens > 0 && (
                  <span
                    className="text-[10.5px] text-faint shrink-0 tabular-nums"
                    title={t('Context used · cost', 'Contexto usado · costo')}
                  >
                    {fmtTokens(r.context_tokens)} · {fmtCost(r.cost_usd)}
                  </span>
                )}
                <span className="text-[10.5px] text-faint shrink-0">{fmtDuration(r.duration_ms)}</span>
                <span className="text-[10.5px] text-faint shrink-0 w-16 text-right">
                  {ago(t, r.started_at)}
                </span>
              </button>
            ))}
          </div>
        )}
      </ModuleSection>

      {/* timeline */}
      <ModuleSection
        title={t('Timeline', 'Línea de tiempo')}
        desc={t('Phase advances and edits recorded for this spec.', 'Avances de fase y ediciones registrados de este spec.')}
      >
        {events.length === 0 ? (
          <Callout>{t('No events recorded.', 'No hay eventos registrados.')}</Callout>
        ) : (
          <div className="space-y-1.5">
            {events.slice(0, 25).map((e) => (
              <div key={e.id} className="flex items-center gap-2.5 text-[12px]">
                <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                <span className="text-ink-100 capitalize">{e.event_type}</span>
                {e.from_phase && e.to_phase && (
                  <span className="text-faint">
                    {e.from_phase} → {e.to_phase}
                  </span>
                )}
                {e.file && <span className="text-faint font-mono">{e.file}</span>}
                <span className="text-faint ml-auto">{ago(t, e.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </ModuleSection>
    </div>
  );
}

function MiniStat({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  tone?: 'bad';
}) {
  return (
    <div className="rounded-lg bg-elev/50 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-faint mb-1">
        {icon}
        {label}
      </div>
      <div className={cn('text-[15px] font-semibold', tone === 'bad' ? 'text-bad' : 'text-ink-50')}>
        {value}
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: RunRow['status'] }) {
  const color =
    status === 'done'
      ? 'bg-good'
      : status === 'error'
        ? 'bg-bad'
        : status === 'running'
          ? 'bg-accent animate-pulse'
          : 'bg-ink-600';
  return <span className={cn('w-2 h-2 rounded-full shrink-0', color)} />;
}
