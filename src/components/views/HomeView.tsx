import { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  GraduationCap,
  FolderOpen,
  CheckCircle2,
  Check,
  BarChart3,
  ListChecks,
  Loader2,
  Link2,
  MoreHorizontal,
  Trash2,
  AlertTriangle,
  ChevronRight,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi, stageForPhase } from '../../stores/ui';
import { useOrchestrator } from '../../stores/orchestrator';
import { openQuickStart } from '../../stores/quickStartDock';
import {
  planSpecFromTicket,
  quickPlanSpecFromTicket,
  firstStageFile,
} from '../../lib/specActions';
import { tr, useT, type Translate } from '../../lib/i18n';
import { hasBundledLibrary } from '../../lib/quickStart';
import { TicketInbox, useTicketGroups, type TicketStart } from './TicketInbox';
import { ConfirmButton } from '../ConfirmButton';
import { JobLauncher } from '../home/JobLauncher';
import { needsStartGate } from '../home/StartGate';
import { OctoMark } from '../OctoMark';
import { TrackerMark } from '../../lib/trackerBrand';
import { cn } from '../../lib/cn';
import { seedSummary } from '../../lib/library';
import type {
  SpecMeta,
  SpecPhase,
  TicketProviderConfig,
  TicketSummary,
} from '../../../electron/shared/types';

function ago(iso?: string) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return `${Math.floor(s)}s`;
  const m = s / 60;
  if (m < 60) return `${Math.floor(m)}m`;
  const h = m / 60;
  if (h < 24) return `${Math.floor(h)}h`;
  return `${Math.floor(h / 24)}d`;
}

/**
 * The board's columns are the three phases work actually moves through. `done`
 * is deliberately not one: finished specs are reference, and they live on the
 * shelf under the board instead of taking a quarter of its width.
 *
 * `hint` and `empty` are `[en, es]` pairs, resolved where they are rendered.
 */
const COLUMNS: {
  phase: Exclude<SpecPhase, 'done'>;
  label: string;
  hint: [string, string];
  empty: [string, string];
}[] = [
  {
    phase: 'requirements',
    label: 'REQUIREMENTS',
    hint: [
      'What the work must do — being written, or waiting for you to approve it',
      'Qué tiene que hacer el trabajo — en redacción, o esperando que lo apruebes',
    ],
    empty: ['Nothing to define', 'Nada por definir'],
  },
  {
    phase: 'plan',
    label: 'PLAN',
    hint: [
      'How it will be built — being written, or waiting for you to approve it',
      'Cómo se va a construir — en redacción, o esperando que lo apruebes',
    ],
    empty: ['Nothing to plan', 'Nada por planificar'],
  },
  {
    phase: 'build',
    label: 'BUILD',
    hint: [
      'Approved plans: tasks ready to run, or running',
      'Planes aprobados: tareas listas para correr, o corriendo',
    ],
    empty: ['Nothing to build', 'Nada por construir'],
  },
];

/** What a card needs from you — the one thing its footer says. */
type Tone = 'run' | 'ready' | 'wait' | 'draft';

/**
 * `unauthored` — the document of the spec's current phase is still empty. That
 * is not "waiting for your approval": there is nothing to approve yet, and a
 * card that says so sends the user to review a blank page.
 */
function toneOf(
  spec: SpecMeta,
  running: number,
  unauthored: boolean
): { tone: Tone; label: string; cta: string } {
  if (running > 0)
    return {
      tone: 'run',
      label: tr(
        `${running} agent${running === 1 ? '' : 's'} working`,
        `${running} agente${running === 1 ? '' : 's'} trabajando`
      ),
      cta: tr('View', 'Ver'),
    };
  if (spec.phase === 'build')
    return { tone: 'ready', label: tr('ready to run', 'listo para correr'), cta: tr('Run', 'Correr') };
  if (unauthored)
    return spec.phase === 'plan'
      ? { tone: 'draft', label: tr('plan not drafted yet', 'plan sin redactar'), cta: tr('Continue', 'Continuar') }
      : { tone: 'draft', label: tr('not drafted yet', 'sin redactar'), cta: tr('Draft', 'Redactar') };
  return {
    tone: 'wait',
    label: tr('waiting for your approval', 'esperando tu aprobación'),
    cta: tr('Review', 'Revisar'),
  };
}

const FIRST_RUN_KEY = 'octo.firstRunDismissed';

/** What deleting a spec destroys — said the same way by the card and the bulk bar. */
function DeleteDetail({ ids, names, t }: { ids: string[]; names: string; t: Translate }) {
  const one = ids.length === 1;
  return (
    <>
      {t('Deletes', one ? 'Se borra' : 'Se borran')} <b className="text-ink-50">{names}</b>:{' '}
      <code className="font-mono text-[11px] text-danger-text break-all">
        {one ? `.octo/specs/${ids[0]}` : `.octo/specs/{${ids.join(', ')}}`}
      </code>{' '}
      {t(
        one
          ? 'and its run history (every Claude run logged for it). This cannot be undone.'
          : 'and their run history (every Claude run logged for them). This cannot be undone.',
        'y todo su historial de runs (cada ejecución de Claude registrada). No se puede deshacer.'
      )}
    </>
  );
}

/**
 * Home — the board.
 *
 * Everything that starts work is on one screen, in the order it happens: the
 * composer writes a brief and says what each of its buttons will do, the
 * **inbox** holds the tickets somebody already wrote (one lane per tracker,
 * plus the ones a spec already covers), and the three phase columns hold what
 * is in flight. Shipped work sits on a shelf below. A single spec is deleted
 * from its own `⋯` menu, confirmed right there; *Select* turns the board into
 * the selection surface for deleting several at once.
 */
export function HomeView() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const seedDefaults = useWorkspace((s) => s.seedDefaults);
  const deleteSpec = useWorkspace((s) => s.deleteSpec);
  const specs = useWorkspace((s) => s.specs);
  const skills = useWorkspace((s) => s.skills);
  const libraryUpgrade = useWorkspace((s) => s.libraryUpgrade);
  const dismissLibraryUpgrade = useWorkspace((s) => s.dismissLibraryUpgrade);
  const openSpec = useUi((s) => s.openSpec);
  const openLibrary = useUi((s) => s.openLibrary);
  const openActivity = useUi((s) => s.openActivity);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const closeSpec = useUi((s) => s.closeSpec);
  const runs = useOrchestrator((s) => s.runs);
  const runningCount = useOrchestrator((s) => s.runningCount());

  const [starting, setStarting] = useState<{ key: string; how: TicketStart } | null>(null);
  const [manage, setManage] = useState(false);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [confirming, setConfirming] = useState(false);
  const [cardMenu, setCardMenu] = useState<string | null>(null);
  const [shelf, setShelf] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [firstRunDismissed, setFirstRunDismissed] = useState(
    () => localStorage.getItem(FIRST_RUN_KEY) === '1'
  );
  const [seeding, setSeeding] = useState(false);

  const tickets = useTicketGroups(root);
  const hasInbox = tickets.hasProviders || tickets.stale;
  // Which tracker each linked ticket came from, so a board card can wear its
  // mark. `groups` carries the provider even when its fetch failed, so the mark
  // survives a tracker being unreachable — the link is still true.
  const trackerById = useMemo(
    () => new Map(tickets.groups.map((g) => [g.provider.id, g.provider])),
    [tickets.groups]
  );

  const exitManage = () => {
    setManage(false);
    setSel({});
    setConfirming(false);
  };

  // Esc backs out of whatever the board is holding, innermost first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (cardMenu) setCardMenu(null);
      else if (manage) exitManage();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardMenu, manage]);

  // A card's menu closes when the click lands anywhere outside it.
  useEffect(() => {
    if (!cardMenu) return;
    const onDown = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-spec-menu]')) return;
      setCardMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [cardMenu]);

  // A Quick plan started from a ticket keeps drafting for minutes; the row's
  // spinner only has to last until the spec exists and the row has moved to
  // the "already has a spec" lane.
  useEffect(() => {
    if (starting && specs.some((s) => s.ticket?.key === starting.key)) setStarting(null);
  }, [starting, specs]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    return h < 12
      ? t('Good morning', 'Buenos días')
      : h < 18
        ? t('Good afternoon', 'Buenas tardes')
        : t('Good evening', 'Buenas noches');
  }, [t]);

  const runningBySpec = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of Object.values(runs)) {
      if (!r.specId || !(r.status === 'running' || r.status === 'queued')) continue;
      map.set(r.specId, (map.get(r.specId) ?? 0) + 1);
    }
    return map;
  }, [runs]);

  const inFlight = useMemo(
    () =>
      specs
        .filter((s) => s.phase !== 'done')
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [specs]
  );
  const shipped = useMemo(
    () =>
      specs
        .filter((s) => s.phase === 'done')
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [specs]
  );

  // Which in-flight specs still have an empty document for their phase. Read
  // from disk because that is the only place the answer lives; re-read when the
  // list changes or a run settles, which is when a document gets written.
  const [unauthored, setUnauthored] = useState<Set<string>>(new Set());
  const settledRuns = useOrchestrator((s) => s.log.length);
  useEffect(() => {
    let alive = true;
    const pending = inFlight.filter((s) => s.phase !== 'build');
    void Promise.all(
      pending.map(async (s) => {
        const file = s.phase === 'plan' ? 'plan' : firstStageFile(s.kind);
        try {
          return (await window.octo.fs.read(`${s.path}/${file}.md`)).trim() ? null : s.id;
        } catch {
          return s.id; // no file yet is as empty as an empty file
        }
      })
    ).then((ids) => {
      if (alive) setUnauthored(new Set(ids.filter((id): id is string => id !== null)));
    });
    return () => {
      alive = false;
    };
  }, [inFlight, settledRuns]);

  const selIds = useMemo(() => Object.keys(sel).filter((k) => sel[k]), [sel]);
  const selNames = useMemo(
    () =>
      selIds
        .map((id) => specs.find((s) => s.id === id)?.name ?? id)
        .join(', '),
    [selIds, specs]
  );

  // The header counts say what is true, not just how many rows there are.
  const boardSummary = useMemo(() => {
    const waiting = inFlight.filter(
      (s) => (runningBySpec.get(s.id) ?? 0) === 0 && s.phase !== 'build' && !unauthored.has(s.id)
    ).length;
    const running = inFlight.filter((s) => (runningBySpec.get(s.id) ?? 0) > 0).length;
    const parts = [`${inFlight.length} spec${inFlight.length === 1 ? '' : 's'}`];
    if (waiting)
      parts.push(
        t(
          `${waiting} waiting for your approval`,
          `${waiting} espera${waiting === 1 ? '' : 'n'} tu ok`
        )
      );
    if (running) parts.push(t(`${running} running`, `${running} corriendo`));
    return parts.join(' · ');
  }, [inFlight, runningBySpec, unauthored, t]);

  const [createError, setCreateError] = useState<string | null>(null);

  const failCreate = (e: unknown, from?: string) =>
    setCreateError(
      `${
        from
          ? `${t('The spec could not be created from', 'No se pudo crear el spec desde')} ${from}`
          : t('The spec could not be created', 'No se pudo crear el spec')
      }: ${e instanceof Error ? e.message : String(e)}`
    );

  /** A spec from a ticket row: the same two actions the ticket's detail view ends with. */
  const startFromTicket = async (ticket: TicketSummary, how: TicketStart) => {
    if (starting) return;
    // The slide-over asks for the base branch and the pull, then starts.
    if (needsStartGate()) {
      const provider = tickets.groups.find((g) => g.provider.id === ticket.provider)?.provider;
      useUi.getState().openOverlay({ kind: 'ticket', ticket, provider, start: how });
      return;
    }
    setStarting({ key: ticket.key, how });
    setCreateError(null);
    const clear = () => setStarting((cur) => (cur?.key === ticket.key ? null : cur));
    if (how === 'quick') {
      void quickPlanSpecFromTicket(ticket)
        .catch((e) => failCreate(e, ticket.key))
        .finally(clear);
      return;
    }
    try {
      await planSpecFromTicket(ticket);
    } catch (e) {
      failCreate(e, ticket.key);
    } finally {
      clear();
    }
  };

  const toggleSel = (id: string) => {
    setConfirming(false);
    setSel((s) => ({ ...s, [id]: !s[id] }));
  };

  const removeSpecs = async (ids: string[]) => {
    setDeleting(true);
    setDeleteError(null);
    try {
      for (const id of ids) await deleteSpec(id);
      // The Spec surface mounts on `activeSpecId`; deleting the spec it is
      // holding would leave it reading a folder that no longer exists.
      if (activeSpecId && ids.includes(activeSpecId)) closeSpec();
      setCardMenu(null);
      exitManage();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  const dismissFirstRun = () => {
    localStorage.setItem(FIRST_RUN_KEY, '1');
    setFirstRunDismissed(true);
  };

  const seed = async () => {
    setSeeding(true);
    try {
      await seedDefaults();
      dismissFirstRun();
    } finally {
      setSeeding(false);
    }
  };

  // ---- No workspace: focused open-folder hero ----
  if (!root) {
    return (
      <div className="h-full overflow-y-auto bg-ink-950 grid place-items-center px-6">
        <div className="max-w-md w-full text-center">
          <div className="w-16 h-16 mx-auto grid place-items-center rounded-2xl octo-tile">
            <OctoMark animated glow detail="simple" className="w-11" />
          </div>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-ink-50">
            {t('Welcome to Octo', 'Bienvenido a Octo')}
          </h1>
          <p className="mt-2 text-sm text-dim leading-relaxed">
            {t(
              'Open the folder of the project you want to work on. Octo keeps what it writes in',
              'Abrí la carpeta del proyecto en el que querés trabajar. Octo guarda lo que escribe en'
            )}{' '}
            <code className="font-mono text-[12px] text-accent-2 bg-accent/15 px-1.5 py-0.5 rounded">
              .octo/specs/
            </code>
            {t('; the agents and skills you already have in', '; los agents y skills que ya tengas en')}{' '}
            <code className="font-mono text-[12px] text-accent-2 bg-accent/15 px-1.5 py-0.5 rounded">
              .claude/
            </code>{' '}
            {t('load automatically.', 'se cargan solos.')}
          </p>
          <button
            onClick={pickWorkspace}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-br from-accent to-accent-2 text-white text-sm font-semibold shadow-glow hover:opacity-95 transition"
          >
            <FolderOpen size={16} /> {t('Open folder', 'Abrir carpeta')}
          </button>
        </div>
      </div>
    );
  }

  const menuSpec = cardMenu ? shipped.find((s) => s.id === cardMenu) : undefined;
  const shelfOpen = shelf || manage;

  return (
    <div className="h-full bg-ink-950 overflow-y-auto">
      <div className="k-wide min-h-full flex flex-col pt-7 pb-5">
        {/* greeting */}
        <div className="flex items-end justify-between gap-5 mb-3.5 shrink-0">
          <div>
            <div className="text-[12px] text-faint font-medium tracking-[0.02em] mb-1">
              {greeting} ·{' '}
              {t(
                `${inFlight.length} spec${inFlight.length === 1 ? '' : 's'} in flight`,
                `${inFlight.length} spec${inFlight.length === 1 ? '' : 's'} en vuelo`
              )}
            </div>
            <h1 className="m-0 font-display text-[26px] font-semibold tracking-[-0.02em] text-ink-50">
              {t('What are we doing today?', '¿Qué hacemos hoy?')}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0 px-3 py-[7px] bg-card border border-ink-800">
            <span className="relative w-2 h-2">
              <span className="absolute inset-0 bg-good" />
              {runningCount > 0 && <span className="absolute inset-0 bg-good animate-ping2" />}
            </span>
            <span className="text-xs text-dim">
              <b className="text-ink-50 font-semibold">{runningCount}</b>{' '}
              {t(
                runningCount === 1 ? 'agent working' : 'agents working',
                runningCount === 1 ? 'agente trabajando' : 'agentes trabajando'
              )}
            </span>
          </div>
        </div>

        {/* the four jobs — everything that starts work starts here */}
        <JobLauncher tickets={tickets} onError={setCreateError} />

        {createError && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2 px-3 py-2 bg-bad/10 text-bad text-[12px] shrink-0"
          >
            <span className="flex-1 min-w-0 break-words">{createError}</span>
            <button
              onClick={() => setCreateError(null)}
              aria-label={t('Dismiss', 'Descartar')}
              className="shrink-0 text-dim hover:text-ink-50"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* Notices are one line each: they announce, they don't occupy. */}
        {libraryUpgrade && (
          <NoticeStrip
            tone="agent"
            icon={<Sparkles size={13} />}
            text={`${t(
              'Octo’s defaults in this workspace were updated.',
              'Se actualizaron los defaults de Octo en este workspace.'
            )} ${seedSummary(libraryUpgrade)} — ${t(
              'anything you had edited was left alone.',
              'lo que habías editado quedó intacto.'
            )}`}
            action={{ label: t('Review', 'Revisar'), onClick: () => openLibrary('agents') }}
            onDismiss={dismissLibraryUpgrade}
            dismissLabel={t('Dismiss', 'Descartar')}
          />
        )}
        {!hasBundledLibrary(skills) && !firstRunDismissed && (
          <NoticeStrip
            tone="accent"
            icon={<Sparkles size={13} />}
            text={t(
              'Install Octo’s defaults: the roles and instructions Claude works with here. You can edit them later in Library.',
              'Instalá los defaults de Octo: los roles y las instrucciones con los que Claude trabaja acá. Después los editás en Library.'
            )}
            title={t(
              'Agents are Claude with a role (planner, frontend expert…). Skills are instructions added to a run. Steering is notes about your project added to every run. Hooks are runs that start by themselves on an event.',
              'Los agents son Claude con un rol (planner, frontend expert…). Las skills son instrucciones que se suman a un run. Steering son notas sobre tu proyecto que se suman a cada run. Los hooks son runs que arrancan solos ante un evento.'
            )}
            action={{
              label: seeding ? t('Installing…', 'Instalando…') : t('Install defaults', 'Instalar defaults'),
              onClick: seed,
              primary: true,
            }}
            secondary={{
              label: 'Quick Start',
              icon: <GraduationCap size={13} />,
              onClick: openQuickStart,
            }}
            onDismiss={dismissFirstRun}
            dismissLabel={t('Dismiss', 'Descartar')}
          />
        )}

        {/* ============================ the board ============================ */}
        <div className="flex-1 min-h-[540px] h-[calc(100vh-190px)] flex">
          {hasInbox && (
            <div className="w-[366px] max-[1180px]:w-[292px] shrink-0 pr-[22px] border-r border-ink-850">
              <TicketInbox
                groups={tickets.groups}
                loading={tickets.loading}
                stale={tickets.stale}
                error={tickets.error}
                reload={() => void tickets.reload()}
                onStart={(ticket, how) => void startFromTicket(ticket, how)}
                starting={starting}
              />
            </div>
          )}

          <div className={cn('flex-1 min-w-0 flex flex-col min-h-0', hasInbox && 'pl-[22px]')}>
            <div className="flex items-center gap-2.5 h-[26px] mb-3 shrink-0">
              <h2 className="m-0 font-display text-[13px] font-semibold text-ink-50 tracking-[0.01em]">
                {t('In flight', 'En vuelo')}
              </h2>
              {inFlight.length > 0 && (
                <span className="text-[11.5px] text-ink-600 truncate">{boardSummary}</span>
              )}
              <div className="flex-1" />
              {/* With no specs there is nothing to analyse and nothing to select. */}
              {specs.length > 0 && (
                <>
                  <button
                    onClick={() => openActivity('specs')}
                    title={t(
                      'How many Claude runs each spec took, and how long — Activity › Analytics',
                      'Cuántos runs de Claude llevó cada spec, y cuánto tiempo — Activity › Analytics'
                    )}
                    className="flex items-center gap-1.5 h-[26px] px-2.5 text-[12px] text-dim hover:text-ink-50 transition"
                  >
                    <BarChart3 size={13} /> {t('Analytics', 'Analíticas')}
                  </button>
                  <button
                    onClick={() => (manage ? exitManage() : (setCardMenu(null), setManage(true)))}
                    aria-pressed={manage}
                    title={t(
                      'Tick several specs to delete them at once',
                      'Tildá varios specs para borrarlos juntos'
                    )}
                    className={cn(
                      'flex items-center gap-1.5 h-[26px] px-2.5 border text-[12px] font-semibold transition',
                      manage
                        ? 'bg-accent/[0.12] border-accent/45 text-accent-text'
                        : 'bg-transparent border-ink-800 text-dim hover:border-accent/50 hover:text-accent-text'
                    )}
                  >
                    <ListChecks size={13} /> {t('Select', 'Seleccionar')}
                  </button>
                </>
              )}
            </div>

            {inFlight.length === 0 ? (
              // One line instead of three empty boxes: where to start, and the
              // other way in that an empty board gives no hint of.
              <div className="flex-1 min-h-0 flex flex-col items-start gap-2 pt-1">
                <p className="m-0 text-[13px] text-dim leading-relaxed max-w-[62ch]">
                  {t(
                    'Nothing in flight. Pick a job above — a spec appears here and moves through Requirements, Plan and Build as you approve it.',
                    'Nada en vuelo. Elegí un trabajo arriba — acá aparece un spec que pasa por Requirements, Plan y Build a medida que lo aprobás.'
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
                  <button
                    onClick={() => useUi.getState().focusComposer()}
                    className="text-accent-text hover:underline"
                  >
                    {t('Write the first one', 'Escribir el primero')}
                  </button>
                  {!hasInbox && (
                    <button
                      onClick={() => openLibrary('tickets')}
                      title={t(
                        'Jira or another tracker: its open tickets show up here and a spec can start from one',
                        'Jira u otro tracker: sus tickets abiertos aparecen acá y un spec puede arrancar desde uno'
                      )}
                      className="text-dim hover:text-ink-50 hover:underline"
                    >
                      {t('Connect a tracker', 'Conectar un tracker')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 grid grid-cols-3 gap-3">
                {COLUMNS.map((col) => (
                  <BoardColumn
                    key={col.phase}
                    label={col.label}
                    hint={t(...col.hint)}
                    emptyText={t(...col.empty)}
                    cards={inFlight.filter((s) => s.phase === col.phase)}
                    runningBySpec={runningBySpec}
                    unauthored={unauthored}
                    manage={manage}
                    sel={sel}
                    onToggleSel={toggleSel}
                    cardMenu={cardMenu}
                    onCardMenu={setCardMenu}
                    onOpen={(s) => openSpec(s.id, stageForPhase(s.phase))}
                    onRuns={() => openActivity('runs')}
                    trackerById={trackerById}
                    onDeleteOne={(id) => removeSpecs([id])}
                    t={t}
                  />
                ))}
              </div>
            )}

            {/* shelf — shipped work is reference, not workspace */}
            {shipped.length > 0 && (
              <div className="shrink-0 mt-3">
                <button
                  onClick={() => setShelf((v) => !v)}
                  aria-expanded={shelfOpen}
                  className="w-full flex items-center gap-2.5 h-9 px-3 bg-raised border-t border-ink-800 text-dim hover:text-ink-50 transition text-left"
                >
                  <ChevronRight
                    size={12}
                    strokeWidth={2.2}
                    className={cn('shrink-0 transition-transform', shelfOpen && 'rotate-90')}
                  />
                  <span className="font-display text-[11px] font-semibold tracking-[0.06em]">
                    {t('SHIPPED', 'ENTREGADO')}
                  </span>
                  <span className="font-mono text-[11px] text-ink-600">{shipped.length}</span>
                  <div className="flex-1" />
                  {!shelfOpen && (
                    <span className="text-[11px] text-ink-600 truncate max-[1180px]:hidden">
                      {t(
                        'finished work lives here, off the board',
                        'el trabajo entregado vive acá, fuera del board'
                      )}
                    </span>
                  )}
                </button>
                {shelfOpen && (
                  <div className="flex flex-wrap gap-1.5 pt-2.5 max-h-[124px] overflow-y-auto">
                    {shipped.map((s) => {
                      const checked = !!sel[s.id];
                      return (
                        <div
                          key={s.id}
                          data-spec-menu={cardMenu === s.id ? '' : undefined}
                          className={cn(
                            'flex items-center h-7 border transition',
                            checked
                              ? 'bg-accent/[0.10] border-accent/65'
                              : 'bg-raised border-ink-800 hover:border-accent/45'
                          )}
                        >
                          <button
                            onClick={() => (manage ? toggleSel(s.id) : openSpec(s.id, 'build'))}
                            aria-pressed={manage ? checked : undefined}
                            className="flex items-center gap-2 h-full pl-2.5 pr-1.5"
                          >
                            {manage ? (
                              <span
                                className={cn(
                                  'w-3.5 h-3.5 shrink-0 border grid place-items-center',
                                  checked ? 'bg-accent border-accent' : 'border-ink-600'
                                )}
                              >
                                {checked && (
                                  <Check size={10} className="text-accent-fg" strokeWidth={3.5} />
                                )}
                              </span>
                            ) : (
                              <CheckCircle2 size={12} className="text-good shrink-0" />
                            )}
                            <span className="text-[12px] text-dim">{s.name}</span>
                            <span className="font-mono text-[10px] text-ink-600">
                              {ago(s.updatedAt)}
                            </span>
                          </button>
                          {!manage && (
                            <button
                              onClick={() => setCardMenu(cardMenu === s.id ? null : s.id)}
                              aria-label={t(`More actions for ${s.name}`, `Más acciones para ${s.name}`)}
                              aria-expanded={cardMenu === s.id}
                              title={t('More actions', 'Más acciones')}
                              className="w-6 h-full grid place-items-center text-ink-600 hover:text-ink-100 transition"
                            >
                              <MoreHorizontal size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {/* A shelf item's menu sits under the shelf rather than floating
                    over it: the chips scroll, and a popover would be clipped. */}
                {shelfOpen && menuSpec && !manage && (
                  <div
                    data-spec-menu=""
                    className="mt-2 flex flex-wrap items-center gap-2 px-3 py-2 bg-elev ring-1 ring-line"
                  >
                    <span className="text-[12px] text-ink-50 font-semibold truncate">
                      {menuSpec.name}
                    </span>
                    <div className="flex-1" />
                    <button
                      onClick={() => {
                        setCardMenu(null);
                        openSpec(menuSpec.id, 'build');
                      }}
                      className="h-7 px-3 border border-ink-800 text-dim text-[12px] hover:text-ink-50 transition"
                    >
                      {t('Open the spec', 'Abrir el spec')}
                    </button>
                    <ConfirmButton
                      detail={<DeleteDetail ids={[menuSpec.id]} names={menuSpec.name} t={t} />}
                      confirmLabel={t('Yes, delete', 'Sí, borrar')}
                      onConfirm={() => removeSpecs([menuSpec.id])}
                      className="flex items-center gap-1.5 h-7 px-3 border border-bad/45 text-danger-text text-[12px] font-semibold hover:bg-bad/10 transition"
                    >
                      <Trash2 size={13} /> {t('Delete', 'Borrar')}
                    </ConfirmButton>
                  </div>
                )}
              </div>
            )}

            {/* Select mode's bar: the delete lives where the selection is, and
                Cancel puts the board back exactly as it was. */}
            {manage && (
              <div
                className={cn(
                  'shrink-0 mt-2.5 flex items-center gap-3 min-h-12 px-3.5 py-2 bg-card ring-1 ring-inset',
                  confirming ? 'ring-bad/45' : 'ring-ink-50/10'
                )}
              >
                {confirming ? (
                  <>
                    <AlertTriangle size={16} className="text-danger-text shrink-0" />
                    <span role="alert" className="text-[12px] text-ink-200 flex-1 min-w-0">
                      <DeleteDetail ids={selIds} names={selNames} t={t} />
                    </span>
                    <button
                      onClick={exitManage}
                      disabled={deleting}
                      className="h-7 px-3 border border-ink-800 text-dim text-[12px] hover:text-ink-50 transition disabled:opacity-40"
                    >
                      {t('Cancel', 'Cancelar')}
                    </button>
                    <button
                      onClick={() => void removeSpecs(selIds)}
                      disabled={deleting}
                      className="flex items-center gap-1.5 h-7 px-3.5 bg-bad text-white text-[12px] font-bold hover:opacity-90 transition disabled:opacity-50"
                    >
                      {deleting && <Loader2 size={12} className="animate-spin" />}
                      {t(`Yes, delete ${selIds.length}`, `Sí, borrar ${selIds.length}`)}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-[12.5px] text-ink-50 font-semibold shrink-0">
                      {selIds.length === 0
                        ? t('Tick the specs to delete', 'Tildá los specs a borrar')
                        : t(
                            `${selIds.length} selected`,
                            `${selIds.length} seleccionado${selIds.length === 1 ? '' : 's'}`
                          )}
                    </span>
                    <span className="text-[11.5px] text-faint flex-1 min-w-0 truncate">
                      {selNames}
                    </span>
                    <button
                      onClick={exitManage}
                      className="h-7 px-3 border border-ink-800 text-dim text-[12px] hover:text-ink-50 transition"
                    >
                      {t('Cancel', 'Cancelar')}
                    </button>
                    <button
                      onClick={() => setConfirming(true)}
                      disabled={selIds.length === 0}
                      className="flex items-center gap-1.5 h-7 px-3 bg-bad/[0.12] border border-bad/45 text-danger-text text-[12px] font-semibold hover:bg-bad/20 transition disabled:opacity-40"
                    >
                      <Trash2 size={13} /> {t('Delete', 'Borrar')}
                    </button>
                  </>
                )}
              </div>
            )}
            {deleteError && (
              <p role="alert" className="shrink-0 mt-2 text-[12px] text-danger-text">
                {t('Could not delete', 'No se pudo borrar')}: {deleteError}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

/**
 * One phase column. Its rule takes its colour from what is *in* it — violet
 * when something there is waiting on you, green when something is running —
 * so the board says where you are needed before you read a single card.
 */
function BoardColumn({
  label,
  hint,
  emptyText,
  cards,
  runningBySpec,
  manage,
  sel,
  onToggleSel,
  cardMenu,
  onCardMenu,
  onOpen,
  onRuns,
  onDeleteOne,
  trackerById,
  unauthored,
  t,
}: {
  label: string;
  /** what the phase means, in plain words — the label's tooltip */
  hint: string;
  emptyText: string;
  cards: SpecMeta[];
  runningBySpec: Map<string, number>;
  /** ids of the specs whose current document is still empty */
  unauthored: Set<string>;
  /** provider id → its config, so a card can wear its tracker's mark */
  trackerById: Map<string, TicketProviderConfig>;
  manage: boolean;
  sel: Record<string, boolean>;
  onToggleSel: (id: string) => void;
  cardMenu: string | null;
  onCardMenu: (id: string | null) => void;
  onOpen: (spec: SpecMeta) => void;
  onRuns: () => void;
  onDeleteOne: (id: string) => Promise<void>;
  t: Translate;
}) {
  const tones = cards.map(
    (s) => toneOf(s, runningBySpec.get(s.id) ?? 0, unauthored.has(s.id)).tone
  );
  const running = tones.filter((x) => x === 'run').length;
  const waiting = tones.filter((x) => x === 'wait').length;
  const ready = tones.filter((x) => x === 'ready').length;

  const head = running
    ? {
        rule: 'bg-accent',
        name: 'text-accent-text',
        note: t(`${running} running`, `${running} corriendo`),
        noteCls: 'text-accent-num',
      }
    : waiting
      ? {
          rule: 'bg-agent',
          name: 'text-agent-text',
          note: t(`${waiting} waiting on you`, `${waiting} te espera${waiting === 1 ? '' : 'n'}`),
          noteCls: 'text-agent-text',
        }
      : ready
        ? {
            rule: 'bg-accent/40',
            name: 'text-dim',
            note: t(`${ready} ready`, `${ready} listo${ready === 1 ? '' : 's'}`),
            noteCls: 'text-faint',
          }
        : { rule: 'bg-ink-800', name: 'text-ink-600', note: '', noteCls: 'text-ink-600' };

  return (
    <div className="flex flex-col min-w-0 min-h-0">
      <div className="shrink-0 flex items-center gap-2 pb-2">
        <span
          title={hint}
          className={cn('font-display text-[11px] font-semibold tracking-[0.06em]', head.name)}
        >
          {label}
        </span>
        <div className="flex-1" />
        {head.note && <span className={cn('text-[10.5px]', head.noteCls)}>{head.note}</span>}
        <span className="font-mono text-[11px] text-ink-600 min-w-[14px] text-right">
          {cards.length}
        </span>
      </div>
      <div className={cn('h-0.5 shrink-0', head.rule)} />

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pt-2 -mr-2 pr-2">
        {cards.map((spec) => (
          <SpecCard
            key={spec.id}
            spec={spec}
            running={runningBySpec.get(spec.id) ?? 0}
            unauthored={unauthored.has(spec.id)}
            manage={manage}
            checked={!!sel[spec.id]}
            onToggle={() => onToggleSel(spec.id)}
            menuOpen={cardMenu === spec.id}
            onMenu={() => onCardMenu(cardMenu === spec.id ? null : spec.id)}
            onOpen={() => onOpen(spec)}
            onRuns={onRuns}
            onDelete={() => onDeleteOne(spec.id)}
            tracker={spec.ticket ? trackerById.get(spec.ticket.provider) : undefined}
            t={t}
          />
        ))}

        {cards.length === 0 && (
          <div className="shrink-0 px-3 py-4 border border-dashed border-ink-800 text-[11.5px] text-ink-600 text-center">
            {emptyText}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * One spec on the board. Four lines, always the same four, always in the same
 * order — state + kind + ticket + age, the name, what it is, and what it needs
 * from you. There is nothing to re-learn between one card and the next.
 */
function SpecCard({
  spec,
  running,
  manage,
  checked,
  onToggle,
  menuOpen,
  onMenu,
  onOpen,
  onRuns,
  onDelete,
  tracker,
  unauthored,
  t,
}: {
  spec: SpecMeta;
  running: number;
  /** the current phase's document is still empty */
  unauthored: boolean;
  /** the tracker the linked ticket lives in, when it is still configured */
  tracker?: TicketProviderConfig;
  manage: boolean;
  checked: boolean;
  onToggle: () => void;
  menuOpen: boolean;
  onMenu: () => void;
  onOpen: () => void;
  onRuns: () => void;
  onDelete: () => Promise<void>;
  t: Translate;
}) {
  const { tone, label, cta } = toneOf(spec, running, unauthored);
  const isRunning = tone === 'run';

  return (
    <div
      onClick={manage ? onToggle : onOpen}
      className={cn(
        'relative shrink-0 flex flex-col px-3 pt-2.5 pb-2.5 cursor-pointer ring-1 ring-inset transition',
        checked
          ? 'bg-accent/[0.10] ring-accent/65'
          : isRunning
            ? 'bg-raised ring-accent/45 hover:bg-elev'
            : 'bg-card ring-ink-800 hover:bg-elev'
      )}
    >
      {/* 1 — state, kind, ticket, age */}
      <div className="flex items-center gap-2 mb-1.5">
        {manage ? (
          <span
            className={cn(
              'w-4 h-4 shrink-0 border grid place-items-center',
              checked ? 'bg-accent border-accent' : 'border-ink-600'
            )}
          >
            {checked && <Check size={11} className="text-accent-fg" strokeWidth={3.5} />}
          </span>
        ) : (
          <span
            className={cn(
              'w-2 h-2 shrink-0',
              isRunning
                ? 'bg-accent animate-pulse-slow'
                : tone === 'ready'
                  ? 'bg-accent'
                  : 'bg-agent'
            )}
          />
        )}
        <span className="text-[9.5px] text-ink-600 tracking-[0.08em] font-semibold shrink-0">
          {spec.kind === 'bugfix' ? 'BUGFIX' : 'FEATURE'}
        </span>
        <div className="flex-1" />
        {spec.ticket?.key && (
          <span
            className="flex items-center gap-1 font-mono text-[10px] text-ink-600 shrink-0"
            title={`Ticket ${spec.ticket.key}`}
          >
            {/* the tracker's own mark replaces the generic link glyph — same
                width, and it says *where* the ticket lives, not just that
                there is one */}
            {tracker ? <TrackerMark provider={tracker} size={10} /> : <Link2 size={10} />}
            {spec.ticket.key}
          </span>
        )}
        <span className="font-mono text-[10px] text-ink-600 shrink-0">{ago(spec.updatedAt)}</span>
      </div>

      {/* 2 — the name */}
      <div className="text-[14px] font-semibold text-ink-50 tracking-[-0.005em] truncate mb-1">
        {spec.name}
      </div>

      {/* 3 — what it is */}
      <div className="text-[11.5px] text-faint leading-[1.45] h-[33px] line-clamp-2 mb-2">
        {spec.brief || spec.ticket?.title || '—'}
      </div>

      {/* 4 — what it needs from you */}
      <div
        className={cn(
          'flex items-center gap-2 pt-2 border-t',
          isRunning ? 'border-accent/25' : 'border-ink-800'
        )}
      >
        {isRunning ? (
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            <span className="text-[11px] text-accent-num truncate">{label}</span>
            <span className="h-[3px] bg-elev block overflow-hidden">
              <span className="block h-[3px] w-1/3 bg-accent animate-bar origin-left" />
            </span>
          </div>
        ) : (
          <span
            className={cn(
              'flex-1 min-w-0 text-[11px] truncate',
              tone === 'wait' ? 'text-agent-text' : 'text-faint'
            )}
          >
            {label}
          </span>
        )}
        {!manage && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            className="shrink-0 h-6 px-2.5 border border-ink-800 text-dim text-[11px] font-semibold hover:border-accent/45 hover:text-accent-text transition"
          >
            {cta}
          </button>
        )}
        {/* Always visible, only dim: a menu that appears on hover is a menu
            the keyboard and the trackpad-averse never find. */}
        {!manage && (
          <button
            data-spec-menu={menuOpen ? '' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onMenu();
            }}
            title={t('More actions', 'Más acciones')}
            aria-label={t(`More actions for ${spec.name}`, `Más acciones para ${spec.name}`)}
            aria-expanded={menuOpen}
            className={cn(
              'shrink-0 w-[22px] h-[22px] grid place-items-center hover:text-ink-100 transition',
              menuOpen ? 'text-ink-100' : 'text-ink-600'
            )}
          >
            <MoreHorizontal size={14} />
          </button>
        )}
      </div>

      {menuOpen && !manage && (
        <div
          data-spec-menu=""
          onClick={(e) => e.stopPropagation()}
          className="absolute right-2 top-2 w-[232px] max-w-[calc(100%-16px)] bg-elev ring-1 ring-line p-1 z-30 animate-rise cursor-default"
        >
          <MenuItem label={t('Open the spec', 'Abrir el spec')} onClick={onOpen} />
          <MenuItem
            label={t('View its runs in Activity', 'Ver sus runs en Activity')}
            title={t(
              'A run is one time Claude was started for this spec',
              'Un run es cada vez que se arrancó Claude para este spec'
            )}
            onClick={onRuns}
          />
          {/* Confirmed here, in the menu the click came from — not in a bar at
              the far end of the board. */}
          <ConfirmButton
            stack
            detail={<DeleteDetail ids={[spec.id]} names={spec.name} t={t} />}
            confirmLabel={t('Yes, delete', 'Sí, borrar')}
            onConfirm={onDelete}
            className="w-full text-left px-2.5 py-[7px] text-[12px] text-danger-text hover:bg-line transition"
          >
            {t('Delete spec and its history…', 'Borrar spec e historial…')}
          </ConfirmButton>
        </div>
      )}
    </div>
  );
}

function MenuItem({
  label,
  title,
  onClick,
}: {
  label: string;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="w-full text-left px-2.5 py-[7px] text-[12px] text-ink-100 hover:bg-line transition"
    >
      {label}
    </button>
  );
}

/** A notice that announces without occupying: one line, one action, dismissible. */
function NoticeStrip({
  tone,
  icon,
  text,
  title,
  action,
  secondary,
  onDismiss,
  dismissLabel,
}: {
  tone: 'accent' | 'agent';
  icon: React.ReactNode;
  text: string;
  /** the plain-words explanation of any term the one line had no room for */
  title?: string;
  action: { label: string; onClick: () => void; primary?: boolean };
  secondary?: { label: string; icon: React.ReactNode; onClick: () => void };
  onDismiss: () => void;
  dismissLabel: string;
}) {
  return (
    <div
      className={cn(
        'shrink-0 flex items-center gap-2.5 h-[34px] px-3 mb-3.5 border-l-2',
        tone === 'accent' ? 'bg-accent/[0.08] border-l-accent' : 'bg-agent/[0.08] border-l-agent'
      )}
    >
      <span className={cn('shrink-0', tone === 'accent' ? 'text-accent' : 'text-agent-text')}>
        {icon}
      </span>
      <span title={title ?? text} className="flex-1 min-w-0 text-[12px] text-ink-200 truncate">
        {text}
      </span>
      {secondary && (
        <button
          onClick={secondary.onClick}
          className="shrink-0 flex items-center gap-1.5 text-[11.5px] text-dim hover:text-ink-50 transition"
        >
          {secondary.icon}
          {secondary.label}
        </button>
      )}
      <button
        onClick={action.onClick}
        className={cn(
          'shrink-0 h-[24px] px-2.5 text-[11.5px] font-semibold transition',
          action.primary
            ? 'bg-accent text-accent-fg hover:opacity-90'
            : tone === 'accent'
              ? 'text-accent-text hover:text-ink-50'
              : 'text-agent-text hover:text-ink-50'
        )}
      >
        {action.label}
      </button>
      <button
        onClick={onDismiss}
        title={dismissLabel}
        aria-label={dismissLabel}
        className="shrink-0 w-6 h-6 grid place-items-center text-ink-600 hover:text-ink-50 transition"
      >
        <X size={13} />
      </button>
    </div>
  );
}
