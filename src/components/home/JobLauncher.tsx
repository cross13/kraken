import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowUpRight,
  Check,
  ExternalLink,
  ListChecks,
  Loader2,
  Play,
  Search,
  Ticket,
  X,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { useChat } from '../../stores/chat';
import { useOrchestrator } from '../../stores/orchestrator';
import {
  draftSpecDoc,
  firstStageFile,
  hotfixBranchName,
  makePlan,
  makePlanFromTicket,
  planSpec,
  planSpecFromTicket,
  quickPlanSpec,
  reviewPlanFromTicket,
  runPlanFromTicket,
  specKindFromText,
  startFix,
} from '../../lib/specActions';
import { draftTicket, type DraftedTicket } from '../../lib/ticketDraft';
import { parseTasks, summarize } from '../../lib/tasks';
import { extractTasksSection } from '../../../electron/shared/planTasks';
import { specRepoState } from '../../../electron/shared/repos';
import { useT } from '../../lib/i18n';
import { isMod } from '../../lib/shortcut';
import { cn } from '../../lib/cn';
import { TrackerMark } from '../../lib/trackerBrand';
import { JobScene, prefersStill, type JobId } from './JobScenes';
import { BranchPicker } from './BranchPicker';
import { StartGate, needsStartGate, type StartRequest } from './StartGate';
import { gitTarget, useGit } from '../../stores/git';
import { useTicketSearch, type TicketGroup } from '../views/TicketInbox';
import type {
  SpecKind,
  SpecMeta,
  TicketAction,
  TicketDetail,
  TicketProviderConfig,
  TicketSummary,
} from '../../../electron/shared/types';

const JOB_KEY = 'octo.homeJob';
const JOBS: JobId[] = ['ticket', 'plan', 'run', 'hotfix'];
const MOD_KEY =
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl+';

const label = 'block text-[12px] font-medium text-faint mb-1.5';
const field =
  'w-full rounded-[10px] border border-ink-800 bg-ink-950 px-3 py-2.5 text-[13.5px] text-ink-50 placeholder:text-faint outline-none resize-none focus:border-accent/60 transition';
const primary =
  'w-full h-11 rounded-xl bg-accent text-accent-fg text-[14px] font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed';
const quiet =
  'text-[12.5px] font-semibold text-dim hover:text-ink-50 transition disabled:opacity-40 disabled:hover:text-dim';

function Seg<T extends string | number>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex flex-wrap rounded-[9px] bg-elev p-[3px] gap-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-[30px] px-3 rounded-[7px] text-[12.5px] flex items-center gap-1.5 transition',
            o.value === value
              ? 'bg-card text-ink-50 font-semibold shadow-sm'
              : 'text-dim font-medium hover:text-ink-50'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Every form hands its start to the launcher, which asks for the base first. */
type AskStart = (request: StartRequest) => void;

interface Props {
  /** Home's ticket read — shared with the inbox so the trackers are asked once. */
  tickets: { groups: TicketGroup[]; loading: boolean; reload: () => void | Promise<void> };
  onError: (message: string) => void;
}

/**
 * Home's four jobs — **Create a ticket · Make a plan · Run a plan · Bugfix /
 * Hotfix** — as one stage. The tabs pick the job; the stage shows that job
 * alone: its story on the dark side, its one action on the other. The board
 * under it is where the work then lives.
 */
export function JobLauncher({ tickets, onError }: Props) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const specs = useWorkspace((s) => s.specs);
  const composerNonce = useUi((s) => s.composerNonce);

  const [job, setJobState] = useState<JobId>(() => {
    const saved = localStorage.getItem(JOB_KEY) as JobId | null;
    return saved && JOBS.includes(saved) ? saved : 'plan';
  });
  const setJob = (j: JobId) => {
    localStorage.setItem(JOB_KEY, j);
    setJobState(j);
    setGate(null);
  };

  // What was pressed, held until the base branch and the pull are answered.
  const [gate, setGate] = useState<StartRequest | null>(null);
  useEffect(() => setGate(null), [root]);
  const askStart: AskStart = (request) => {
    if (needsStartGate()) setGate(request);
    else request.run();
  };

  const [providers, setProviders] = useState<TicketProviderConfig[]>([]);
  useEffect(() => {
    if (!root) return;
    let live = true;
    window.octo.tickets
      .listProviders(root)
      .then((list) => live && setProviders(list.filter((p) => p.enabled)))
      .catch(() => live && setProviders([]));
    return () => {
      live = false;
    };
  }, [root]);

  // ⌘K "New spec…" and Learn's examples land on the Plan job's requirement box.
  const [handoff, setHandoff] = useState<{ n: number; text: string | null }>({ n: 0, text: null });
  useEffect(() => {
    if (composerNonce === 0) return;
    setJob('plan');
    setHandoff({ n: composerNonce, text: useUi.getState().takeComposerDraft() });
  }, [composerNonce]);

  // The stage scales its 560×320 drawing to the room it has, and steps aside
  // entirely when the window is too narrow to show both it and the form.
  const hero = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = hero.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      setWide(w >= 780);
      const room = stage.current?.clientWidth ?? 0;
      if (room) setScale(Math.max(0.6, Math.min(1.12, (room - 40) / 560)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Changing job is the one transition on the page: the form's rows step in.
  useLayoutEffect(() => {
    if (!form.current || prefersStill()) return;
    const tween = gsap.fromTo(
      form.current.children,
      { opacity: 0, x: 14 },
      { opacity: 1, x: 0, duration: 0.36, ease: 'power2.out', stagger: 0.05, clearProps: 'transform,opacity' }
    );
    return () => {
      tween.kill();
    };
  }, [job]);

  const tabs: { id: JobId; name: string; sub: string; icon: React.ReactNode }[] = [
    { id: 'ticket', name: t('Create a ticket', 'Crear un ticket'), sub: t('Jira or Tracker', 'Jira o Tracker'), icon: <Ticket size={17} /> },
    { id: 'plan', name: t('Make a plan', 'Hacer un plan'), sub: t('from a ticket', 'desde un ticket'), icon: <ListChecks size={17} /> },
    { id: 'run', name: t('Run a plan', 'Ejecutar un plan'), sub: t('already approved', 'ya aprobado'), icon: <Play size={17} /> },
    { id: 'hotfix', name: 'Bugfix / Hotfix', sub: t('the short path', 'el camino corto'), icon: <Zap size={17} /> },
  ];

  const caption: Record<JobId, [string, string]> = {
    ticket: [
      t('The ticket writes itself', 'El ticket se escribe solo'),
      t('and shows up in the tracker with its criteria.', 'y aparece en el tracker con sus criterios.'),
    ],
    plan: [
      t('The plan comes out of the ticket', 'Del ticket sale el plan'),
      t('and goes back to it once you approve.', 'y vuelve a él cuando lo aprobás.'),
    ],
    run: [t('Wave by wave,', 'Wave por wave,'), t('with several agents at once.', 'con varios agentes a la vez.')],
    hotfix: [
      t('The short path:', 'El camino corto:'),
      t('analysis and plan with no stops, straight to Build.', 'análisis y plan sin paradas, directo a Build.'),
    ],
  };

  if (!root) return null;

  return (
    <div className="shrink-0 mb-5">
      <div role="group" aria-label={t('Pick a job', 'Elegí un trabajo')} className="grid grid-cols-4 max-[1080px]:grid-cols-2 gap-2.5 mb-3">
        {tabs.map((tab, i) => {
          const on = tab.id === job;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={on}
              onClick={() => setJob(tab.id)}
              className={cn(
                'flex items-center gap-3 min-h-[58px] px-3.5 py-2.5 rounded-[14px] border text-left transition',
                on
                  ? 'bg-[rgb(var(--actbar))] border-[rgb(var(--actbar))]'
                  : 'bg-card border-ink-800 hover:border-ink-600 hover:-translate-y-px'
              )}
            >
              <span
                className={cn(
                  'shrink-0 w-[34px] h-[34px] rounded-[10px] grid place-items-center transition',
                  on ? 'bg-[rgb(var(--actbar-mark))] text-white' : 'bg-elev text-ink-50'
                )}
              >
                {tab.icon}
              </span>
              <span className="min-w-0">
                <span className={cn('block text-[14px] font-semibold truncate', on ? 'text-[rgb(var(--actbar-ink-strong))]' : 'text-ink-50')}>
                  {tab.name}
                </span>
                <span className={cn('block text-[11.5px] truncate', on ? 'text-[rgb(var(--actbar-ink))]' : 'text-faint')}>
                  {tab.sub}
                </span>
              </span>
              <span className={cn('ml-auto font-mono text-[10.5px]', on ? 'text-[rgb(var(--actbar-ink))]' : 'text-ink-600')}>
                0{i + 1}
              </span>
            </button>
          );
        })}
      </div>

      <div
        ref={hero}
        className={cn(
          'grid rounded-[18px] overflow-hidden border border-ink-800 bg-card',
          wide ? 'grid-cols-[minmax(0,1.3fr)_minmax(340px,1fr)]' : 'grid-cols-1'
        )}
      >
        {wide && (
          <div
            ref={stage}
            className="relative min-h-[440px] overflow-hidden grid place-items-center bg-[rgb(var(--actbar))]"
          >
            <span
              aria-hidden
              className="absolute -left-28 -top-44 w-[520px] h-[520px] rounded-full pointer-events-none"
              style={{ background: 'radial-gradient(closest-side, rgb(var(--actbar-mark) / 0.2), rgb(var(--actbar-mark) / 0))' }}
            />
            <div style={{ transform: `scale(${scale})` }}>
              <JobScene
                key={job}
                job={job}
                tracker={providers[0]?.label ?? 'Tracker'}
              />
            </div>
            <p className="absolute left-6 right-6 bottom-4 m-0 text-[12.5px] text-[rgb(var(--actbar-ink))]">
              <b className="font-semibold text-[rgb(var(--actbar-ink-strong))]">{caption[job][0]}</b>{' '}
              {caption[job][1]}
            </p>
          </div>
        )}

        <div className="min-w-0 p-6 flex flex-col gap-3.5 min-h-[440px]">
          {gate ? (
            <StartGate
              request={gate}
              onCancel={() => setGate(null)}
              onStart={() => {
                setGate(null);
                gate.run();
              }}
              onError={onError}
            />
          ) : (
            <BranchPicker onError={onError} />
          )}
        {/* Hidden, not unmounted: going back finds the form as it was left. */}
        <div ref={form} key={job} className={cn('flex-1 min-h-0 flex-col gap-3.5', gate ? 'hidden' : 'flex')}>
          {job === 'ticket' && (
            <TicketForm askStart={askStart} root={root} providers={providers} reloadTickets={tickets.reload} onError={onError} />
          )}
          {job === 'plan' && (
            <PlanForm
              askStart={askStart}
              root={root}
              groups={tickets.groups}
              loading={tickets.loading}
              hasProviders={providers.length > 0}
              specs={specs}
              handoff={handoff}
              onError={onError}
            />
          )}
          {job === 'run' && (
            <RunForm
              askStart={askStart}
              root={root}
              specs={specs}
              groups={tickets.groups}
              loading={tickets.loading}
              hasProviders={providers.length > 0}
              goPlan={() => setJob('plan')}
              onError={onError}
            />
          )}
          {job === 'hotfix' && <HotfixForm askStart={askStart} onError={onError} />}
        </div>
        </div>
      </div>
    </div>
  );
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="m-0 font-display text-[20px] font-semibold tracking-[-0.015em] text-ink-50">{title}</h2>
      <p className="m-0 mt-1 text-[13px] leading-relaxed text-dim">{text}</p>
    </div>
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ───────────────────────────── 01 · Create a ticket ─────────────────────────────

function TicketForm({
  askStart,
  root,
  providers,
  reloadTickets,
  onError,
}: {
  askStart: AskStart;
  root: string;
  providers: TicketProviderConfig[];
  reloadTickets: () => void | Promise<void>;
  onError: (m: string) => void;
}) {
  const t = useT();
  const openLibrary = useUi((s) => s.openLibrary);
  const [brief, setBrief] = useState('');
  const [providerId, setProviderId] = useState<string | null>(null);
  const [drafting, setDrafting] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftedTicket | null>(null);
  const [action, setAction] = useState<TicketAction | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [filed, setFiled] = useState<{ ticket: TicketSummary } | null>(null);
  const [planning, setPlanning] = useState(false);

  const provider = providers.find((p) => p.id === providerId) ?? providers[0];

  // The call is rebuilt from what is on screen, so what is shown is what is sent.
  useEffect(() => {
    setAction(null);
    setBlocked(null);
    if (!draft || !provider || !draft.title.trim()) return;
    let live = true;
    const timer = setTimeout(() => {
      window.octo.tickets
        .planCreate({ root, providerId: provider.id, draft })
        .then((res) => {
          if (!live) return;
          setAction(res.action ?? null);
          setBlocked(res.action ? null : (res.error ?? null));
        })
        .catch((e) => live && setBlocked(message(e)));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft, provider, root]);

  const write = () => {
    const text = brief.trim();
    if (!text || drafting) return;
    askStart({ label: t('Draft the ticket', 'Redactar ticket'), run: () => void draftNow(text) });
  };

  const draftNow = async (text: string) => {
    const run = draftTicket(text, root);
    setDrafting(run.requestId);
    try {
      setDraft(await run.done);
    } catch (e) {
      onError(`${t('The ticket could not be drafted', 'No se pudo redactar el ticket')}: ${message(e)}`);
    } finally {
      setDrafting(null);
    }
  };

  const send = async () => {
    if (!action || !provider || !draft || sending) return;
    setSending(true);
    try {
      const res = await window.octo.tickets.create({ root, providerId: provider.id, action });
      if (!res.ok) throw new Error(res.error ?? t('The tracker refused the call', 'El tracker rechazó la llamada'));
      setFiled({
        ticket: {
          key: res.key ?? draft.title,
          title: draft.title,
          description: draft.description,
          url: res.url ?? undefined,
          provider: provider.id,
          providerLabel: provider.label,
        },
      });
      void reloadTickets();
    } catch (e) {
      onError(`${t('The ticket was not created', 'No se creó el ticket')}: ${message(e)}`);
    } finally {
      setSending(false);
    }
  };

  const reset = () => {
    setBrief('');
    setDraft(null);
    setFiled(null);
  };

  if (providers.length === 0)
    return (
      <>
        <Heading
          title={t('Create a ticket', 'Crear un ticket')}
          text={t(
            'Tell it the request the way it was told to you. Claude writes the title, the description and the acceptance criteria, and files it in your tracker.',
            'Contá el pedido como te lo contaron. Claude arma título, descripción y criterios de aceptación, y lo carga en tu tracker.'
          )}
        />
        <p className="m-0 text-[13px] text-dim leading-relaxed">
          {t(
            'No tracker is connected in this workspace yet, so there is nowhere to send a ticket.',
            'Todavía no hay ningún tracker conectado en este workspace, así que no hay dónde mandar un ticket.'
          )}
        </p>
        <button className={cn(primary, 'mt-auto')} onClick={() => openLibrary('tickets')}>
          {t('Connect Jira or Tracker', 'Conectar Jira o Tracker')}
        </button>
      </>
    );

  if (filed)
    return (
      <>
        <Heading
          title={t('Ticket created', 'Ticket creado')}
          text={t('It is in the tracker and in the inbox below.', 'Ya está en el tracker y en la bandeja de abajo.')}
        />
        <div className="flex items-center gap-2.5 rounded-[10px] border border-ink-800 px-3 py-2.5">
          <span className="w-5 h-5 rounded-full bg-good grid place-items-center shrink-0">
            <Check size={12} className="text-white" />
          </span>
          <span className="font-mono text-[12px] text-dim shrink-0">{filed.ticket.key}</span>
          <span className="text-[13.5px] text-ink-50 truncate">{filed.ticket.title}</span>
          {filed.ticket.url && (
            <button
              className={cn(quiet, 'ml-auto flex items-center gap-1 shrink-0')}
              onClick={() => void window.octo.shell.openUrl(filed.ticket.url!)}
            >
              {t('Open', 'Abrir')} <ExternalLink size={12} />
            </button>
          )}
        </div>
        <button
          className={cn(primary, 'mt-auto')}
          disabled={planning}
          onClick={() =>
            askStart({
              label: t(`Make the plan for ${filed.ticket.key}`, `Hacer el plan de ${filed.ticket.key}`),
              run: () => {
                setPlanning(true);
                void makePlanFromTicket(filed.ticket)
                  .catch((e) => onError(`${filed.ticket.key}: ${message(e)}`))
                  .finally(() => setPlanning(false));
              },
            })
          }
        >
          {planning && <Loader2 size={15} className="animate-spin" />}
          {t(`Make the plan for ${filed.ticket.key}`, `Hacer el plan de ${filed.ticket.key}`)}
        </button>
        <button className={cn(quiet, 'self-center')} onClick={reset}>
          {t('Create another ticket', 'Crear otro ticket')}
        </button>
      </>
    );

  if (draft)
    return (
      <>
        <Heading
          title={t('Review the ticket', 'Revisá el ticket')}
          text={t('Edit anything. What you see is what gets sent.', 'Editá lo que quieras. Lo que ves es lo que se envía.')}
        />
        <div>
          <label className={label} htmlFor="tk-title">{t('Title', 'Título')}</label>
          <input
            id="tk-title"
            className={field}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </div>
        <div>
          <label className={label} htmlFor="tk-body">{t('Description and criteria', 'Descripción y criterios')}</label>
          <textarea
            id="tk-body"
            rows={7}
            className={cn(field, 'font-mono text-[12px] leading-relaxed')}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Seg
            ariaLabel={t('Type', 'Tipo')}
            value={draft.kind}
            onChange={(kind: SpecKind) => setDraft({ ...draft, kind })}
            options={[
              { value: 'feature', label: t('Task', 'Tarea') },
              { value: 'bugfix', label: 'Bug' },
            ]}
          />
          {providers.length > 1 && (
            <Seg
              ariaLabel={t('Goes to', 'Va a')}
              value={provider.id}
              onChange={setProviderId}
              options={providers.map((p) => ({ value: p.id, label: p.label }))}
            />
          )}
        </div>
        {action && (
          <details className="text-[12px] text-dim">
            <summary className="cursor-pointer select-none">
              {action.summary} · <span className="font-mono">{action.tool}</span>
            </summary>
            <pre className="mt-1.5 max-h-32 overflow-auto rounded-lg bg-ink-950 border border-ink-800 p-2 font-mono text-[11px] whitespace-pre-wrap break-words">
              {JSON.stringify(action.args, null, 2)}
            </pre>
          </details>
        )}
        {blocked && (
          <p role="alert" className="m-0 text-[12px] text-bad">
            {blocked}
          </p>
        )}
        <button className={cn(primary, 'mt-auto')} disabled={!action || sending} onClick={() => void send()}>
          {sending && <Loader2 size={15} className="animate-spin" />}
          {t(`Create in ${provider.label}`, `Crear en ${provider.label}`)}
        </button>
        <button className={cn(quiet, 'self-center')} onClick={() => setDraft(null)}>
          {t('Back to the request', 'Volver al pedido')}
        </button>
      </>
    );

  return (
    <>
      <Heading
        title={t('Create a ticket', 'Crear un ticket')}
        text={t(
          'Tell it the request the way it was told to you. Claude writes the title, the description and the acceptance criteria.',
          'Contá el pedido como te lo contaron. Claude arma título, descripción y criterios de aceptación.'
        )}
      />
      <div>
        <label className={label} htmlFor="tk-brief">{t('The request', 'El pedido')}</label>
        <textarea
          id="tk-brief"
          rows={4}
          autoFocus
          className={field}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isMod(e.nativeEvent)) write();
          }}
          placeholder={t(
            'Buyers want to export their orders to CSV from “My orders”, filtered by date.',
            'Los compradores piden exportar sus pedidos a CSV desde «Mis pedidos», con filtro por fecha.'
          )}
        />
      </div>
      {providers.length > 1 && (
        <div>
          <span className={label}>{t('Goes to', 'Va a')}</span>
          <Seg
            ariaLabel={t('Goes to', 'Va a')}
            value={provider.id}
            onChange={setProviderId}
            options={providers.map((p) => ({
              value: p.id,
              label: (
                <>
                  <TrackerMark provider={p} size={12} /> {p.label}
                </>
              ),
            }))}
          />
        </div>
      )}
      <button className={cn(primary, 'mt-auto')} disabled={!brief.trim() || !!drafting} onClick={() => write()}>
        {drafting && <Loader2 size={15} className="animate-spin" />}
        {drafting ? t('Claude is writing…', 'Claude está escribiendo…') : t('Draft the ticket', 'Redactar ticket')}
      </button>
      {drafting ? (
        <button className={cn(quiet, 'self-center')} onClick={() => void window.octo.claude.cancel(drafting)}>
          {t('Stop', 'Detener')}
        </button>
      ) : (
        <p className="m-0 text-center text-[12px] text-faint">
          {t(
            `You see the whole ticket before it is sent to ${provider.label}.`,
            `Ves el ticket completo antes de enviarlo a ${provider.label}.`
          )}
        </p>
      )}
    </>
  );
}

// ───────────────────────────── 02 · Make a plan ─────────────────────────────

function PlanForm({
  askStart,
  root,
  groups,
  loading,
  hasProviders,
  specs,
  handoff,
  onError,
}: {
  askStart: AskStart;
  root: string;
  groups: TicketGroup[];
  loading: boolean;
  hasProviders: boolean;
  specs: SpecMeta[];
  handoff: { n: number; text: string | null };
  onError: (m: string) => void;
}) {
  const t = useT();
  const agents = useWorkspace((s) => s.agents);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const setPendingPrompt = useChat((s) => s.setPendingPrompt);
  const selectedAgent = useChat((s) => s.selectedAgent);
  const setSelectedAgent = useChat((s) => s.setSelectedAgent);

  const [from, setFrom] = useState<'ticket' | 'text'>(hasProviders ? 'ticket' : 'text');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [kindOverride, setKindOverride] = useState<SpecKind | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!hasProviders) setFrom('text');
  }, [hasProviders]);

  useEffect(() => {
    if (handoff.n === 0) return;
    setFrom('text');
    if (handoff.text !== null) setText(handoff.text);
    requestAnimationFrame(() => box.current?.focus());
  }, [handoff]);

  // Only tickets nobody has started on: one with a spec is on the board already.
  const taken = useMemo(() => new Set(specs.map((s) => s.ticket?.key).filter(Boolean)), [specs]);
  const listed = useMemo(
    () => groups.flatMap((g) => g.tickets.map((tk) => ({ tk, provider: g.provider }))),
    [groups]
  );
  // Typing also asks the trackers: the list is a capped page of what is open.
  const found = useTicketSearch(root, query, listed);
  const open = useMemo(() => found.hits.filter(({ tk }) => !taken.has(tk.key)), [found.hits, taken]);
  const covered = query.trim() ? found.hits.find(({ tk }) => taken.has(tk.key)) : undefined;
  const chosen = open.find(({ tk }) => tk.key === picked) ?? open[0];

  const kind: SpecKind = kindOverride ?? specKindFromText(text);
  const hasText = Boolean(text.trim());

  const guard = (what: string, name: string, fn: () => Promise<unknown>, clear = true) => {
    if (busy) return;
    askStart({ label: name, run: () => void guarded(what, fn, clear) });
  };
  const guarded = async (what: string, fn: () => Promise<unknown>, clear: boolean) => {
    setBusy(what);
    try {
      await fn();
      if (clear) {
        setText('');
        setKindOverride(null);
      }
    } catch (e) {
      onError(`${t('The spec could not be created', 'No se pudo crear el spec')}: ${message(e)}`);
    } finally {
      setBusy(null);
    }
  };
  /** A drafting chain runs for minutes: release the form once the spec exists. */
  const launch = (what: string, name: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    askStart({ label: name, run: () => launched(what, fn) });
  };
  const launched = (what: string, fn: () => Promise<unknown>) => {
    setBusy(what);
    void fn().catch((e) => onError(message(e)));
    setTimeout(() => setBusy(null), 1200);
    setText('');
    setKindOverride(null);
  };

  const ask = () => {
    if (!hasText) return;
    setAssistantOpen(true);
    setPendingPrompt(text.trim());
    setText('');
  };

  const atMenu = from === 'text' && /(^|\s)@$/.test(text) && agents.length > 0;

  return (
    <>
      <Heading
        title={t('Make a plan', 'Hacer un plan')}
        text={t(
          'It always starts from a ticket or a written requirement. Claude drafts it and stops for your approval.',
          'Siempre parte de un ticket o de un requerimiento escrito. Claude lo redacta y frena a esperar tu aprobación.'
        )}
      />
      {hasProviders && (
        <Seg
          ariaLabel={t('Start from', 'Partir de')}
          value={from}
          onChange={setFrom}
          options={[
            { value: 'ticket', label: t('From a ticket', 'Desde un ticket') },
            { value: 'text', label: t('Write a requirement', 'Escribir un requerimiento') },
          ]}
        />
      )}

      {from === 'ticket' ? (
        <>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className={cn(field, 'pl-8 py-2')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('Find a ticket', 'Buscar un ticket')}
              placeholder={t('Find a ticket…', 'Buscar un ticket…')}
            />
          </div>
          <div className="flex flex-col gap-1.5 max-h-[164px] overflow-y-auto -mr-2 pr-2">
            {open.slice(0, 40).map(({ tk, provider }) => {
              const on = chosen?.tk.key === tk.key;
              return (
                <button
                  key={`${provider.id}:${tk.key}`}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(tk.key)}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-[10px] border text-left transition',
                    on ? 'border-accent bg-elev/60' : 'border-ink-800 hover:border-ink-600'
                  )}
                >
                  <span
                    className={cn(
                      'w-3.5 h-3.5 rounded-full shrink-0',
                      on ? 'border-[4.5px] border-accent' : 'border-[1.5px] border-ink-600'
                    )}
                  />
                  <TrackerMark provider={provider} size={12} />
                  <span className="font-mono text-[11.5px] text-dim shrink-0">{tk.key}</span>
                  <span className="text-[13px] text-ink-50 truncate">{tk.title}</span>
                  <TicketState tk={tk} />
                </button>
              );
            })}
            <PickerNote
              empty={open.length === 0}
              loading={loading}
              searching={found.searching}
              query={query}
              covered={covered?.tk.key}
            />
          </div>
          <button
            className={cn(primary, 'mt-auto')}
            disabled={!chosen || !!busy}
            onClick={() => chosen && launch('plan', t(`Make the plan for ${chosen.tk.key}`, `Hacer el plan de ${chosen.tk.key}`), () => makePlanFromTicket(chosen.tk))}
          >
            {busy === 'plan' && <Loader2 size={15} className="animate-spin" />}
            {chosen
              ? t(`Make the plan for ${chosen.tk.key}`, `Hacer el plan de ${chosen.tk.key}`)
              : t('Make the plan', 'Hacer el plan')}
          </button>
          <div className="flex items-center justify-center gap-4">
            <button
              className={quiet}
              disabled={!chosen || !!busy}
              title={t(
                'Creates the spec from the ticket and opens it. Nothing runs until you ask for a draft.',
                'Crea el spec desde el ticket y lo abre. No corre nada hasta que pidas un borrador.'
              )}
              onClick={() => chosen && guard('open', t('Open without drafting', 'Abrir sin redactar'), () => planSpecFromTicket(chosen.tk), false)}
            >
              {t('Open without drafting', 'Abrir sin redactar')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="relative">
            <textarea
              ref={box}
              rows={4}
              className={field}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isMod(e.nativeEvent)) {
                  e.preventDefault();
                  if (hasText) launch('plan', t('Make the plan', 'Hacer el plan'), () => makePlan(text.trim(), kind));
                }
              }}
              aria-label={t('The requirement', 'El requerimiento')}
              placeholder={t('Describe a feature or paste a bug…', 'Describí una feature o pegá un bug…')}
            />
            {atMenu && (
              <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-lg border border-ink-800 bg-card shadow-lg p-1">
                {agents.slice(0, 6).map((a) => (
                  <button
                    key={a.path}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSelectedAgent(a.name);
                      setText(text.replace(/@$/, ''));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md text-left hover:bg-elev"
                  >
                    <span className="block text-[12.5px] font-medium text-ink-50 truncate">{a.name}</span>
                    <span className="block text-[11px] text-faint truncate">{a.description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 min-h-[30px]">
            {hasText && (
              <Seg
                ariaLabel={t('Kind of spec', 'Tipo de spec')}
                value={kind}
                onChange={setKindOverride}
                options={[
                  { value: 'feature', label: 'feature' },
                  { value: 'bugfix', label: 'bugfix' },
                ]}
              />
            )}
            {selectedAgent && (
              <span className="flex items-center gap-1 h-[30px] pl-2.5 pr-1.5 rounded-[7px] bg-elev text-[12px] font-medium text-ink-50">
                @{selectedAgent}
                <button
                  onClick={() => setSelectedAgent(null)}
                  aria-label={t(`Remove @${selectedAgent}`, `Quitar @${selectedAgent}`)}
                  className="text-dim hover:text-ink-50"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {!hasText && !selectedAgent && (
              <span className="text-[12px] text-faint">
                {t('Type @ to pick the agent that drafts it.', 'Escribí @ para elegir el agent que lo redacta.')}
              </span>
            )}
          </div>
          <button
            className={cn(primary, 'mt-auto')}
            disabled={!hasText || !!busy}
            title={t(
              `Claude writes the requirements and then the plan, and stops for your approval of the plan  (${MOD_KEY}Enter)`,
              `Claude escribe los requirements y después el plan, y frena a esperar tu aprobación del plan  (${MOD_KEY}Enter)`
            )}
            onClick={() => launch('plan', t('Make the plan', 'Hacer el plan'), () => makePlan(text.trim(), kind))}
          >
            {busy === 'plan' ? <Loader2 size={15} className="animate-spin" /> : <ArrowUpRight size={15} />}
            {t('Make the plan', 'Hacer el plan')}
          </button>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <button
              className={quiet}
              disabled={!hasText || !!busy}
              title={t(
                'Creates the spec and has Claude write only the first document, then waits for your approval',
                'Crea el spec y Claude escribe solo el primer documento; después espera tu aprobación'
              )}
              onClick={() =>
                guard('draft', t('Create and draft', 'Crear y redactar'), async () => {
                  const brief = text.trim();
                  const spec = await planSpec(brief, kind);
                  const { meta, files } = await window.octo.specs.read(root, spec.id);
                  void draftSpecDoc({ meta, files, file: firstStageFile(meta.kind), brief }).catch((e) =>
                    onError(message(e))
                  );
                })
              }
            >
              {t('Create and draft', 'Crear y redactar')}
            </button>
            <button
              className={quiet}
              disabled={!hasText || !!busy}
              title={t(
                'Requirements and plan in one go with no stops, landing on Build',
                'Requirements y plan de corrido, sin paradas, hasta Build'
              )}
              onClick={() => launch('quick', t('Quick plan', 'Plan rápido'), () => quickPlanSpec(text.trim(), kind))}
            >
              {t('Quick plan', 'Plan rápido')}
            </button>
            <button
              className={quiet}
              disabled={!hasText || !!busy}
              title={t(
                'Creates the spec and opens it empty. Claude does not run until you ask for a draft.',
                'Crea el spec y lo abre vacío. Claude no corre hasta que pidas un borrador.'
              )}
              onClick={() => guard('create', t('Create spec', 'Crear spec'), () => planSpec(text.trim(), kind))}
            >
              {t('Create spec', 'Crear spec')}
            </button>
            <button
              className={quiet}
              disabled={!hasText}
              title={t(
                'Send this to the Assistant as a question — no spec is created',
                'Mandalo al Assistant como pregunta — no se crea ningún spec'
              )}
              onClick={ask}
            >
              {t('Ask', 'Preguntar')}
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** The ticket's own status word — a search can find a closed one, and the row should say so. */
function TicketState({ tk }: { tk: TicketSummary }) {
  const label = tk.statusLabel ?? tk.status;
  return label ? <span className="ml-auto shrink-0 text-[11.5px] text-faint">{label}</span> : null;
}

/** The line under a ticket picker: still asking, nothing found, or why not. */
function PickerNote({
  empty,
  loading,
  searching,
  query,
  covered,
}: {
  empty: boolean;
  loading: boolean;
  searching: boolean;
  query: string;
  covered?: string;
}) {
  const t = useT();
  const q = query.trim();
  if (searching || (empty && loading))
    return (
      <p className="m-0 py-1.5 flex items-center gap-2 text-[12.5px] text-faint" aria-live="polite">
        <Loader2 size={12} className="animate-spin" />
        {q ? t('Searching the trackers…', 'Buscando en los trackers…') : t('Reading the trackers…', 'Leyendo los trackers…')}
      </p>
    );
  if (!empty) return null;
  return (
    <p className="m-0 py-3 text-[12.5px] text-faint" aria-live="polite">
      {covered
        ? t(`${covered} already has a spec — it is on the board.`, `${covered} ya tiene un spec — está en el tablero.`)
        : q
          ? t('No ticket matches in the trackers.', 'Ningún ticket coincide en los trackers.')
          : t('No open tickets without a spec.', 'No hay tickets abiertos sin spec.')}
    </p>
  );
}

// ───────────────────────────── 03 · Run a plan ─────────────────────────────

/**
 * What one ticket's plan looks like from here: read once per ticket version
 * and kept for the session, so switching jobs and back asks the tracker nothing.
 */
type PlanProbe =
  | { state: 'none' }
  | { state: 'failed'; error: string }
  | { state: 'plan'; detail: TicketDetail; tasks: number; waves: number };

const probeCache = new Map<string, Promise<PlanProbe>>();

function probePlan(root: string, tk: TicketSummary): Promise<PlanProbe> {
  const id = `${root}|${tk.provider}|${tk.key}|${tk.updated ?? ''}`;
  let hit = probeCache.get(id);
  if (!hit) {
    hit = window.octo.tickets
      .detail({ root, providerId: tk.provider, ticket: tk })
      .then((res): PlanProbe => {
        const plan = res.detail.plan?.trim();
        if (!plan) return res.ok ? { state: 'none' } : { state: 'failed', error: res.error ?? '' };
        const section = extractTasksSection(plan);
        const doc = section ? parseTasks(section) : null;
        return {
          state: 'plan',
          detail: res.detail,
          tasks: doc?.tasks.length ?? 0,
          waves: doc ? new Set(doc.tasks.map((x) => x.waveNum)).size : 0,
        };
      })
      .catch((e): PlanProbe => ({ state: 'failed', error: message(e) }));
    probeCache.set(id, hit);
    // A failure is not a fact about the ticket: let the next look ask again.
    void hit.then((r) => r.state === 'failed' && probeCache.delete(id));
  }
  return hit;
}

/** Reads the plan of every listed ticket, three at a time, as rows resolve. */
function usePlanProbes(root: string, items: TicketSummary[], enabled: boolean) {
  const [probes, setProbes] = useState<Record<string, PlanProbe>>({});
  const ids = items.map((tk) => `${tk.provider}:${tk.key}:${tk.updated ?? ''}`).join('|');
  useEffect(() => {
    if (!enabled || items.length === 0) return;
    let live = true;
    const queue = [...items];
    const worker = async () => {
      for (let tk = queue.shift(); tk && live; tk = queue.shift()) {
        const res = await probePlan(root, tk);
        const id = `${tk.provider}:${tk.key}`;
        if (live) setProbes((prev) => ({ ...prev, [id]: res }));
      }
    };
    void Promise.all([worker(), worker(), worker()]);
    return () => {
      live = false;
    };
  }, [root, ids, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return probes;
}

function RunForm({
  askStart,
  root,
  specs,
  groups,
  loading,
  hasProviders,
  goPlan,
  onError,
}: {
  askStart: AskStart;
  root: string;
  specs: SpecMeta[];
  groups: TicketGroup[];
  loading: boolean;
  hasProviders: boolean;
  goPlan: () => void;
  onError: (m: string) => void;
}) {
  const t = useT();
  const openSpec = useUi((s) => s.openSpec);
  const openOverlay = useUi((s) => s.openOverlay);
  const requestAutopilot = useUi((s) => s.requestAutopilot);
  const maxConcurrency = useOrchestrator((s) => s.maxConcurrency);
  const setMaxConcurrency = useOrchestrator((s) => s.setMaxConcurrency);
  const settled = useOrchestrator((s) => s.log.length);
  const [picked, setPicked] = useState<string | null>(null);

  // A plan is runnable once it was approved: the spec is in Build.
  const ready = useMemo(
    () =>
      specs
        .filter((s) => s.phase === 'build')
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [specs]
  );
  const [stats, setStats] = useState<Record<string, { total: number; done: number; waves: number }>>({});
  useEffect(() => {
    let live = true;
    void Promise.all(
      ready.map(async (s) => {
        try {
          const doc = parseTasks(await window.octo.fs.read(`${s.path}/tasks.md`));
          const sum = summarize(doc);
          return [s.id, { total: sum.total, done: sum.done, waves: new Set(doc.tasks.map((x) => x.waveNum)).size }] as const;
        } catch {
          return [s.id, { total: 0, done: 0, waves: 0 }] as const;
        }
      })
    ).then((rows) => live && setStats(Object.fromEntries(rows)));
    return () => {
      live = false;
    };
  }, [ready, settled]);

  const chosen = ready.find((s) => s.id === picked) ?? ready[0];
  const left = chosen ? (stats[chosen.id]?.total ?? 0) - (stats[chosen.id]?.done ?? 0) : 0;

  // ---- the other source: a plan that lives on a ticket ----
  const [from, setFrom] = useState<'specs' | 'tickets'>(
    () => (ready.length === 0 && hasProviders ? 'tickets' : 'specs')
  );
  const source = hasProviders ? from : 'specs';
  const [query, setQuery] = useState('');
  const [pickedTicket, setPickedTicket] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A ticket with a spec is on the board already — and, once approved, in the
  // other list. What is left here is work whose plan exists only in the tracker.
  const taken = useMemo(() => new Set(specs.map((s) => s.ticket?.key).filter(Boolean)), [specs]);
  const listed = useMemo(
    () => groups.flatMap((g) => g.tickets.map((tk) => ({ tk, provider: g.provider }))),
    [groups]
  );
  // Typing also asks the trackers: the list is a capped page of what is open.
  const found = useTicketSearch(root, query, listed);
  const open = useMemo(() => found.hits.filter(({ tk }) => !taken.has(tk.key)), [found.hits, taken]);
  const covered = query.trim() ? found.hits.find(({ tk }) => taken.has(tk.key)) : undefined;
  const probes = usePlanProbes(
    root,
    useMemo(() => open.map((o) => o.tk), [open]),
    source === 'tickets'
  );
  const rows = useMemo(() => {
    const rank = (p?: PlanProbe) => (p?.state === 'plan' ? 0 : p ? 2 : 1);
    return open
      .map((o) => ({ ...o, probe: probes[`${o.tk.provider}:${o.tk.key}`] }))
      .sort((a, b) => rank(a.probe) - rank(b.probe));
  }, [open, probes]);
  const row = rows.find(({ tk }) => `${tk.provider}:${tk.key}` === pickedTicket) ?? rows[0];
  const probe = row?.probe;
  const plan = probe?.state === 'plan' ? probe : null;
  const unapproved = plan?.detail.planApproved === false;

  const launch = (name: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    askStart({ label: name, run: () => launched(fn) });
  };
  const launched = (fn: () => Promise<unknown>) => {
    setBusy(true);
    void fn()
      .catch((e) => onError(message(e)))
      .finally(() => setBusy(false));
  };

  const where = (d: TicketDetail) =>
    d.planSource === 'subtask'
      ? t(`read from its sub-task ${d.planRef ?? ''}`, `leído de su sub-task ${d.planRef ?? ''}`)
      : d.planSource === 'comment'
        ? t('read from a comment', 'leído de un comentario')
        : d.planSource === 'description'
          ? t('read from the description', 'leído de la descripción')
          : t('read from the ticket', 'leído del ticket');

  const concurrency = (
    <div className="flex items-center gap-2.5">
      <span className="text-[12px] font-medium text-faint">{t('Agents at once', 'Agentes a la vez')}</span>
      <Seg
        ariaLabel={t('Agents at once', 'Agentes a la vez')}
        value={Math.min(maxConcurrency, 4)}
        onChange={setMaxConcurrency}
        options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
      />
    </div>
  );

  return (
    <>
      <Heading
        title={t('Run a plan', 'Ejecutar un plan')}
        text={
          source === 'tickets'
            ? t(
                'The plan is read from the ticket — nothing is drafted again. Tasks run wave by wave.',
                'El plan se lee del ticket — no se redacta de nuevo. Las tareas corren wave por wave.'
              )
            : t(
                'Only plans you already approved are listed. Tasks run wave by wave.',
                'Solo aparecen los planes que ya aprobaste. Las tareas corren wave por wave.'
              )
        }
      />
      {hasProviders && (
        <Seg
          ariaLabel={t('Where the plan is', 'Dónde está el plan')}
          value={source}
          onChange={setFrom}
          options={[
            { value: 'specs', label: t(`Approved here (${ready.length})`, `Aprobados acá (${ready.length})`) },
            { value: 'tickets', label: t('From a ticket', 'Desde un ticket') },
          ]}
        />
      )}

      {source === 'tickets' ? (
        <>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className={cn(field, 'pl-8 py-2')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('Find a ticket', 'Buscar un ticket')}
              placeholder={t('Find a ticket…', 'Buscar un ticket…')}
            />
          </div>
          <div className="flex flex-col gap-1.5 max-h-[126px] overflow-y-auto -mr-2 pr-2">
            {rows.slice(0, 40).map(({ tk, provider, probe: p }) => {
              const on = row?.tk.key === tk.key && row?.tk.provider === tk.provider;
              return (
                <button
                  key={`${provider.id}:${tk.key}`}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPickedTicket(`${tk.provider}:${tk.key}`)}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-[10px] border text-left transition',
                    on ? 'border-accent bg-elev/60' : 'border-ink-800 hover:border-ink-600'
                  )}
                >
                  <span
                    className={cn(
                      'w-3.5 h-3.5 rounded-full shrink-0',
                      on ? 'border-[4.5px] border-accent' : 'border-[1.5px] border-ink-600'
                    )}
                  />
                  <TrackerMark provider={provider} size={12} />
                  <span className="font-mono text-[11.5px] text-dim shrink-0">{tk.key}</span>
                  <span className={cn('text-[13px] truncate', p && p.state !== 'plan' ? 'text-dim' : 'text-ink-50')}>
                    {tk.title}
                  </span>
                  <span className="ml-auto shrink-0 text-[11.5px] tabular-nums">
                    {!p ? (
                      <Loader2 size={12} className="animate-spin text-faint" />
                    ) : p.state === 'plan' ? (
                      p.detail.planApproved === false ? (
                        <span className="text-warn">{t('plan not approved', 'plan sin aprobar')}</span>
                      ) : (
                        <span className="text-good">
                          {p.tasks > 0
                            ? `${p.tasks} ${p.tasks === 1 ? 'task' : 'tasks'} · ${p.waves} ${p.waves === 1 ? 'wave' : 'waves'}`
                            : t('plan', 'plan')}
                        </span>
                      )
                    ) : p.state === 'failed' ? (
                      <span className="text-bad">{t('not read', 'no se leyó')}</span>
                    ) : (
                      <span className="text-faint">{t('no plan', 'sin plan')}</span>
                    )}
                  </span>
                </button>
              );
            })}
            <PickerNote
              empty={rows.length === 0}
              loading={loading}
              searching={found.searching}
              query={query}
              covered={covered?.tk.key}
            />
          </div>

          {row && (
            <p className="m-0 text-[12px] leading-relaxed text-dim" aria-live="polite">
              {!probe ? (
                t(`Reading ${row.tk.key}…`, `Leyendo ${row.tk.key}…`)
              ) : probe.state === 'failed' ? (
                <span className="text-bad">
                  {t(`${row.tk.key} could not be read`, `No se pudo leer ${row.tk.key}`)}
                  {probe.error ? `: ${probe.error}` : '.'}
                </span>
              ) : probe.state === 'none' ? (
                t(
                  `${row.tk.key} carries no plan yet. Make one from the ticket and it stops for your approval.`,
                  `${row.tk.key} todavía no trae un plan. Hacelo desde el ticket y frena a esperar tu aprobación.`
                )
              ) : (
                <>
                  {unapproved
                    ? t('The plan is written but not approved in the tracker', 'El plan está escrito pero sin aprobar en el tracker')
                    : probe.detail.planApproved
                      ? t(
                          `Plan approved${probe.detail.planApprovedBy ? ` by ${probe.detail.planApprovedBy}` : ''}`,
                          `Plan aprobado${probe.detail.planApprovedBy ? ` por ${probe.detail.planApprovedBy}` : ''}`
                        )
                      : 'Plan'}
                  {', '}
                  {where(probe.detail)}.{' '}
                  {!unapproved &&
                    probe.tasks === 0 &&
                    t(
                      'It has no task list: Claude adds the waves first, changing nothing else. ',
                      'No tiene lista de tareas: Claude agrega las waves primero, sin cambiar nada más. '
                    )}
                  <button
                    className={cn(quiet, 'text-[12px]')}
                    onClick={() => openOverlay({ kind: 'ticket', ticket: row.tk, provider: row.provider })}
                  >
                    {t('Read the plan', 'Leer el plan')}
                  </button>
                </>
              )}
            </p>
          )}

          {plan && !unapproved && concurrency}

          <button
            className={cn(primary, 'mt-auto')}
            disabled={!row || !probe || probe.state === 'failed' || busy}
            onClick={() => {
              if (!row || !probe) return;
              const { key } = row.tk;
              if (!plan) launch(t(`Make the plan for ${key}`, `Hacer el plan de ${key}`), () => makePlanFromTicket(row.tk));
              else if (unapproved) launch(t(`Review the plan of ${key}`, `Revisar el plan de ${key}`), () => reviewPlanFromTicket(row.tk));
              else launch(t(`Run ${key}`, `Ejecutar ${key}`), () => runPlanFromTicket(row.tk));
            }}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : plan && !unapproved ? <Play size={15} /> : null}
            {!row
              ? t('Run a plan', 'Ejecutar un plan')
              : !probe || probe.state === 'failed'
                ? t(`Run ${row.tk.key}`, `Ejecutar ${row.tk.key}`)
                : !plan
                  ? t(`Make the plan for ${row.tk.key}`, `Hacer el plan de ${row.tk.key}`)
                  : unapproved
                    ? t(`Review the plan of ${row.tk.key}`, `Revisar el plan de ${row.tk.key}`)
                    : t(`Run ${row.tk.key}`, `Ejecutar ${row.tk.key}`)}
          </button>
          <p className="m-0 text-center text-[12px] text-faint">
            {unapproved
              ? t(
                  'It opens on the plan’s approval bar. Nothing runs until you approve.',
                  'Abre en la barra de aprobación del plan. No corre nada hasta que apruebes.'
                )
              : t(
                  'A spec is created from the ticket and linked to it; the plan is not posted back.',
                  'Se crea un spec desde el ticket, vinculado a él; el plan no se vuelve a publicar.'
                )}
          </p>
        </>
      ) : ready.length === 0 ? (
        <>
          <p className="m-0 text-[13px] text-dim leading-relaxed">
            {hasProviders
              ? t(
                  'No plan is approved here yet. Make one and approve it, or run one that is already on a ticket.',
                  'Todavía no hay ningún plan aprobado acá. Hacé uno y aprobalo, o ejecutá uno que ya esté en un ticket.'
                )
              : t(
                  'No plan is approved yet. Make one, approve it, and it shows up here.',
                  'Todavía no hay ningún plan aprobado. Hacé uno, aprobalo, y aparece acá.'
                )}
          </p>
          <button className={cn(primary, 'mt-auto')} onClick={goPlan}>
            {t('Make a plan', 'Hacer un plan')}
          </button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1.5 max-h-[168px] overflow-y-auto -mr-2 pr-2">
            {ready.map((s) => {
              const on = chosen?.id === s.id;
              const st = stats[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(s.id)}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-[10px] border text-left transition',
                    on ? 'border-accent bg-elev/60' : 'border-ink-800 hover:border-ink-600'
                  )}
                >
                  <span
                    className={cn(
                      'w-3.5 h-3.5 rounded-full shrink-0',
                      on ? 'border-[4.5px] border-accent' : 'border-[1.5px] border-ink-600'
                    )}
                  />
                  {s.ticket?.key && <span className="font-mono text-[11.5px] text-dim shrink-0">{s.ticket.key}</span>}
                  <span className="text-[13px] text-ink-50 truncate">{s.name}</span>
                  {st && st.total > 0 && (
                    <span className="ml-auto shrink-0 text-[11.5px] text-faint tabular-nums">
                      {st.done}/{st.total} · {st.waves} {st.waves === 1 ? 'wave' : 'waves'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {concurrency}
          <button
            className={cn(primary, 'mt-auto')}
            disabled={!chosen}
            onClick={() => {
              if (!chosen) return;
              // Nothing left to run: this only opens the board.
              if (left <= 0) return openSpec(chosen.id, 'build');
              const name = chosen.ticket?.key ?? chosen.name;
              askStart({
                label: t(`Run ${name}`, `Ejecutar ${name}`),
                branch: specRepoState(chosen, gitTarget().repoId).branch,
                run: () =>
                  // Specs are files: on another branch this one may not exist.
                  void window.octo.specs.read(root, chosen.id).then(
                    () => {
                      requestAutopilot(chosen.id);
                      openSpec(chosen.id, 'build');
                    },
                    () =>
                      onError(
                        t(
                          `${name} is not on this branch, so it was not run. Pick the branch its spec was written on.`,
                          `${name} no está en esta rama, así que no se ejecutó. Elegí la rama donde se escribió su spec.`
                        )
                      )
                  ),
              });
            }}
          >
            <Play size={15} />
            {left > 0
              ? t(`Run ${chosen?.ticket?.key ?? chosen?.name}`, `Ejecutar ${chosen?.ticket?.key ?? chosen?.name}`)
              : t('Open Build', 'Abrir Build')}
          </button>
          <p className="m-0 text-center text-[12px] text-faint">
            {t(
              'If a task fails, the run stops at that wave and tells you.',
              'Si una tarea falla, se detiene en esa wave y te avisa.'
            )}
          </p>
        </>
      )}
    </>
  );
}

// ───────────────────────────── 04 · Bugfix / Hotfix ─────────────────────────────

function HotfixForm({ askStart, onError }: { askStart: AskStart; onError: (m: string) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [hotfix, setHotfix] = useState(false);
  const [busy, setBusy] = useState(false);
  const branch = useGit((s) => s.branch);
  const hasText = Boolean(text.trim());

  const go = () => {
    const brief = text.trim();
    if (!brief || busy) return;
    askStart({
      label: hotfix ? t('Start the hotfix', 'Arrancar hotfix') : t('Start the bugfix', 'Arrancar bugfix'),
      run: () => startNow(brief),
    });
  };

  const startNow = (brief: string) => {
    setBusy(true);
    void startFix(brief, {
      hotfix,
      onBranchError: (m) =>
        onError(`${t('The hotfix branch was not created', 'No se creó la rama del hotfix')}: ${m}`),
    }).catch((e) => onError(message(e)));
    setTimeout(() => setBusy(false), 1200);
    setText('');
  };

  return (
    <>
      <Heading
        title="Bugfix / Hotfix"
        text={t(
          'For what cannot wait. Claude writes the bug analysis and the fix plan back to back, with no stops, and leaves it on Build ready to run.',
          'Para lo que no puede esperar. Claude escribe el análisis del bug y el plan del arreglo de corrido, sin paradas, y lo deja en Build listo para correr.'
        )}
      />
      <div>
        <label className={label} htmlFor="hf-brief">{t('What broke?', '¿Qué se rompió?')}</label>
        <textarea
          id="hf-brief"
          rows={3}
          autoFocus
          className={field}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isMod(e.nativeEvent)) go();
          }}
          placeholder={t(
            'The cart total ignores quantity: 3 units at $10 show $10.',
            'El total del carrito ignora la cantidad: 3 unidades de $10 muestran $10.'
          )}
        />
      </div>
      <div>
        <span className={label}>{t('Urgency', 'Urgencia')}</span>
        <Seg
          ariaLabel={t('Urgency', 'Urgencia')}
          value={hotfix ? 'hotfix' : 'bugfix'}
          onChange={(v) => setHotfix(v === 'hotfix')}
          options={[
            { value: 'bugfix', label: 'Bugfix' },
            { value: 'hotfix', label: t('Hotfix, on its own branch', 'Hotfix, en su propia rama') },
          ]}
        />
      </div>
      <button className={cn(primary, 'mt-auto')} disabled={!hasText || busy} onClick={go}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
        {hotfix ? t('Start the hotfix', 'Arrancar hotfix') : t('Start the bugfix', 'Arrancar bugfix')}
      </button>
      <p className="m-0 text-center text-[12px] text-faint">
        {hotfix ? (
          <>
            {t('Branch', 'Rama')}{' '}
            <span className="font-mono">{hasText ? hotfixBranchName(text) : 'hotfix/…'}</span>{' '}
            {t('from', 'desde')} <span className="font-mono">{branch ?? 'HEAD'}</span>
            {branch && branch !== 'main' && branch !== 'master'
              ? t(' — hotfixes usually start from main; pick it above.', ' — un hotfix suele salir de main; elegila arriba.')
              : '.'}
          </>
        ) : (
          t('It stays on the branch you are on.', 'Queda en la rama en la que estás.')
        )}
      </p>
    </>
  );
}
