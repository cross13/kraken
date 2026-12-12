import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RotateCcw, AlertTriangle, ChevronRight, Link2, Eye, Zap, Search, X } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi, stageForPhase } from '../../stores/ui';
import { cn } from '../../lib/cn';
import { tr, useT } from '../../lib/i18n';
import { TrackerMark } from '../../lib/trackerBrand';
import { bridgeReady, staleBridge } from '../../lib/bridge';
import type { SpecMeta, TicketProviderConfig, TicketSummary } from '../../../electron/shared/types';

export interface TicketGroup {
  provider: TicketProviderConfig;
  tickets: TicketSummary[];
  error?: string;
}

/**
 * Loading the open work out of every configured tracker.
 *
 * Lifted out of the component because Home decides the *layout* from the
 * answer: with no tracker configured there is no inbox pane at all and the
 * board takes the whole width, which the pane cannot decide from inside itself.
 */
export function useTicketGroups(root: string | null) {
  const [groups, setGroups] = useState<TicketGroup[]>([]);
  const [hasProviders, setHasProviders] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(false);
  // A failed load is not "no open tickets": the pane has to be able to tell
  // the two apart, or an unreachable tracker reads as an empty one.
  const [error, setError] = useState<string | null>(null);

  // Two reads, on purpose. `listProviders` is a local config read and answers
  // *whether there is an inbox pane at all*; `listOpen` talks to every
  // tracker over MCP and can take seconds. Deciding the layout from the slow
  // one makes the board jump sideways once the network answers.
  useEffect(() => {
    if (!root || !bridgeReady('tickets', 'listProviders')) {
      setHasProviders(false);
      return;
    }
    let live = true;
    window.octo.tickets
      .listProviders(root)
      .then((list) => live && setHasProviders(list.some((p) => p.enabled)))
      .catch(() => live && setHasProviders(false));
    return () => {
      live = false;
    };
  }, [root]);

  const reload = useCallback(async () => {
    if (!root) return;
    if (!bridgeReady('tickets', 'listOpen')) {
      setStale(true);
      setGroups([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setGroups(await window.octo.tickets.listOpen({ root, limit: 100 }));
    } catch (e) {
      setGroups([]);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [root]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { groups, hasProviders, loading, stale, error, reload };
}

export interface TicketHit {
  tk: TicketSummary;
  provider: TicketProviderConfig;
}

/**
 * Finding a ticket the open list does not hold.
 *
 * The list is a capped page of what is open, so filtering it can only find what
 * already arrived. Typing asks the trackers themselves (`tickets.search`, by
 * key or words, in any state), debounced, and the answer is merged *after* the
 * local matches — the rows already on screen do not move when it lands.
 */
export function useTicketSearch(root: string | null, query: string, local: TicketHit[]) {
  const q = query.trim();
  const [remote, setRemote] = useState<{ q: string; hits: TicketHit[] }>({ q: '', hits: [] });
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!root || q.length < 2 || !bridgeReady('tickets', 'search')) {
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const timer = setTimeout(() => {
      window.octo.tickets
        .search({ root, query: q })
        .then((groups) => {
          if (!live) return;
          setRemote({ q, hits: groups.flatMap((g) => g.tickets.map((tk) => ({ tk, provider: g.provider }))) });
        })
        .catch(() => live && setRemote({ q, hits: [] }))
        .finally(() => live && setSearching(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [root, q]);

  const hits = useMemo(() => {
    if (!q) return local;
    const needle = q.toLowerCase();
    const mine = local.filter(({ tk }) => `${tk.key} ${tk.title}`.toLowerCase().includes(needle));
    if (remote.q !== q) return mine;
    const seen = new Set(mine.map(({ tk }) => `${tk.provider}:${tk.key}`));
    return [...mine, ...remote.hits.filter(({ tk }) => !seen.has(`${tk.provider}:${tk.key}`))];
  }, [local, remote, q]);

  return { hits, searching };
}

interface Lane {
  id: string;
  label: string;
  /** the tracker this lane draws from — absent on the *Already has a spec* lane */
  provider?: TicketProviderConfig;
  /** tickets nothing covers yet — the ones a spec can be started from */
  open: TicketSummary[];
  /** tickets a spec already covers, paired with it and with their tracker */
  linked: { ticket: TicketSummary; spec: SpecMeta; provider: TicketProviderConfig }[];
  error?: string;
}

/**
 * Builds the pane's lanes: **one per tracker**, plus a separate lane for the
 * tickets a spec already covers.
 *
 * The third lane exists because "already has a spec" is the answer to a
 * question people actually ask ("did we start PROJ-205?"). Filtering those rows
 * out — what this pane used to do — answers it by making the evidence vanish.
 */
function buildLanes(groups: TicketGroup[], specs: SpecMeta[]): Lane[] {
  const specByKey = new Map<string, SpecMeta>();
  for (const s of specs) if (s.ticket?.key) specByKey.set(s.ticket.key, s);

  const lanes: Lane[] = [];
  const linked: Lane['linked'] = [];

  for (const g of groups) {
    const open: TicketSummary[] = [];
    for (const t of g.tickets) {
      const spec = specByKey.get(t.key);
      if (spec) linked.push({ ticket: t, spec, provider: g.provider });
      else open.push(t);
    }
    lanes.push({
      id: g.provider.id,
      label: g.provider.label,
      provider: g.provider,
      open,
      linked: [],
      error: g.error,
    });
  }

  if (linked.length) {
    lanes.push({
      id: '__linked',
      label: tr('Already has a spec', 'Ya con spec'),
      open: [],
      linked,
    });
  }
  return lanes;
}

// ---------- reading a ticket's own vocabulary ----------

/**
 * How loud a priority is, from whatever word the tracker used for it.
 *
 * No two trackers agree — `Urgente`, `Highest`, `Blocker`, `P1` — and none of
 * them says where that sits on a scale. Substring matching against the words
 * that actually recur is the honest amount of inference; anything unrecognised
 * gets no colour rather than a wrong one.
 */
const P_HOT = /urgen|highest|critical|blocker|\bp0\b/i;
const P_WARM = /high|alta|major|\bp1\b/i;

function priorityTone(p: string): string {
  if (P_HOT.test(p)) return 'text-danger-text';
  if (P_WARM.test(p)) return 'text-warn';
  return 'text-ink-600';
}

/** `12m` · `4h` · `3d` — how long the ticket has sat since anyone touched it. */
function age(iso: string | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const mins = Math.round((Date.now() - t) / 60_000);
  if (mins < 1) return tr('now', 'ahora');
  if (mins < 60) return `${mins}m`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d` : `${Math.round(d / 30)}${tr('mo', 'me')}`;
}

/**
 * The one line under a ticket's title: where it lives, who has it, how old it
 * is, and whatever the tracker chose to label it with.
 *
 * Every part is optional and simply absent when the tracker sent nothing —
 * padding the line with `—` would make an empty field look like an answer.
 */
function metaLine(t: TicketSummary): string[] {
  return [t.group, t.assignee, age(t.updated), ...(t.labels ?? []).slice(0, 2)].filter(
    (x): x is string => Boolean(x)
  );
}

export type TicketStart = 'plan' | 'quick';

interface Props {
  groups: TicketGroup[];
  loading: boolean;
  stale: boolean;
  /** why the last load failed, when it did */
  error: string | null;
  reload: () => void;
  /** start a spec from a ticket: stop at each approval, or draft both documents */
  onStart: (ticket: TicketSummary, how: TicketStart) => void;
  /** the ticket a spec is being created from right now, and how */
  starting: { key: string; how: TicketStart } | null;
}

/**
 * **Inbox** — the board's left pane: the open work already sitting in your
 * trackers, one lane per source.
 *
 * Most specs do not start from a blank prompt; they start from a ticket
 * somebody already wrote. A row does two things and shows both: clicking it
 * *reads* the ticket (the slide-over, which writes nothing), and its two
 * buttons *start* a spec from it — the same **Plan** and **Quick plan** the
 * slide-over ends with. There is no intermediate "armed" state to discover.
 */
export function TicketInbox({ groups, loading, stale, error, reload, onStart, starting }: Props) {
  const t = useT();
  const specs = useWorkspace((s) => s.specs);
  const lang = useUi((s) => s.guideLang);
  const openSpec = useUi((s) => s.openSpec);
  const openLibrary = useUi((s) => s.openLibrary);
  const openOverlay = useUi((s) => s.openOverlay);

  // The pane holds a capped page of what is open, so its search field also asks
  // the trackers (`useTicketSearch`) — the hits come back regrouped per tracker
  // and go through the same lanes, covered ones included.
  const root = useWorkspace((s) => s.root);
  const [query, setQuery] = useState('');
  const q = query.trim();
  const listed = useMemo(
    () => groups.flatMap((g) => g.tickets.map((tk) => ({ tk, provider: g.provider }))),
    [groups]
  );
  const found = useTicketSearch(root, query, listed);
  const shown = useMemo(
    () =>
      q
        ? groups.map((g) => ({
            ...g,
            tickets: found.hits.filter((h) => h.provider.id === g.provider.id).map((h) => h.tk),
          }))
        : groups,
    [groups, found.hits, q]
  );

  // `lang` is a dependency because the covered-tickets lane is labelled here.
  // While searching, a lane with no match and no error is only noise.
  const lanes = useMemo(
    () =>
      buildLanes(shown, specs).filter((l) => !q || l.error || l.open.length + l.linked.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, specs, lang, q]
  );
  const matches = lanes.reduce((n, l) => n + l.open.length + l.linked.length, 0);

  const onInspect = (ticket: TicketSummary) =>
    openOverlay({
      kind: 'ticket',
      ticket,
      provider: groups.find((g) => g.provider.id === ticket.provider)?.provider,
    });
  // Every tracker open, the "already covered" lane closed: it is evidence, not
  // work, and it should not compete for height with what you can act on.
  const [closed, setClosed] = useState<Record<string, boolean>>({ __linked: true });
  const toggle = (id: string) => setClosed((c) => ({ ...c, [id]: !c[id] }));

  const openCount = lanes.reduce((n, l) => n + l.open.length, 0);
  const errors = lanes.filter((l) => l.error);
  const busy = starting !== null;

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex items-center gap-2.5 h-[26px] mb-3 shrink-0">
        <h2 className="m-0 font-display text-[13px] font-semibold text-ink-50 tracking-[0.01em]">
          {t('Inbox', 'Entrada')}
        </h2>
        <span className="text-[11.5px] text-ink-600">
          {q
            ? t(`${matches} found`, `${matches} encontrados`)
            : t(`${openCount} not started`, `${openCount} sin empezar`)}
        </span>
        <div className="flex-1" />
        <button
          onClick={reload}
          disabled={loading}
          title={t('Sync with the trackers', 'Sincronizar con los trackers')}
          aria-label={t('Sync with the trackers', 'Sincronizar con los trackers')}
          className="w-6 h-6 grid place-items-center text-ink-600 hover:text-ink-200 transition disabled:opacity-50"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
        </button>
      </div>

      <div className="relative mb-3 shrink-0">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
        <input
          className="w-full h-8 rounded-[8px] border border-ink-800 bg-ink-950 pl-8 pr-8 text-[12.5px] text-ink-50 placeholder:text-faint outline-none focus:border-accent/60 transition"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && query && (e.stopPropagation(), setQuery(''))}
          aria-label={t('Find a ticket', 'Buscar un ticket')}
          placeholder={t('Find a ticket — key or words…', 'Buscar un ticket — clave o palabras…')}
        />
        {found.searching ? (
          <Loader2 size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint animate-spin" />
        ) : (
          query && (
            <button
              onClick={() => setQuery('')}
              title={t('Clear the search', 'Limpiar la búsqueda')}
              aria-label={t('Clear the search', 'Limpiar la búsqueda')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 grid place-items-center text-ink-600 hover:text-ink-200 transition"
            >
              <X size={12} />
            </button>
          )
        )}
      </div>

      {stale && (
        <p className="flex gap-2 text-[11.5px] text-warn leading-snug mb-3">
          <AlertTriangle size={12} className="shrink-0 mt-0.5" />
          {t('Tickets cannot be listed', 'Los tickets no se pueden listar')}: {staleBridge()}
        </p>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3.5 -mr-2 pr-2">
        {lanes.map((lane) => {
          const isLinked = lane.id === '__linked';
          const count = isLinked ? lane.linked.length : lane.open.length;
          const shut = !q && !!closed[lane.id];
          return (
            <div key={lane.id} className="flex flex-col shrink-0">
              <button
                onClick={() => toggle(lane.id)}
                aria-expanded={!shut}
                className={cn(
                  'flex items-center gap-2 h-10 px-2.5 border-l-2 transition text-left w-full shrink-0',
                  isLinked
                    ? 'bg-accent/[0.08] border-l-accent text-accent-text'
                    : 'bg-raised border-l-ink-700 text-dim hover:text-ink-50'
                )}
              >
                <ChevronRight
                  size={12}
                  strokeWidth={2.2}
                  className={cn('shrink-0 transition-transform', !shut && 'rotate-90')}
                />
                {/* the tracker's own mark, so a lane is identifiable before its
                    name is read — the inbox is the one place several sit stacked */}
                {lane.provider ? (
                  <TrackerMark provider={lane.provider} size={12} className="shrink-0" />
                ) : (
                  <Link2 size={12} className="shrink-0" />
                )}
                <span className="font-mono text-[10px] tracking-[0.1em] font-medium truncate">
                  {lane.label.toUpperCase()}
                </span>
                <div className="flex-1" />
                <span
                  className={cn(
                    'font-mono text-[11px]',
                    isLinked ? 'text-accent-text' : 'text-ink-600'
                  )}
                >
                  {count}
                </span>
              </button>

              {!shut && (
                <div className="flex flex-col">
                  {lane.open.map((tk) => {
                    const status = tk.statusLabel ?? tk.status;
                    const meta = metaLine(tk);
                    const mine = starting?.key === tk.key ? starting.how : null;
                    return (
                      // A wrapper, because the row carries three actions and a
                      // button cannot nest inside a button: reading the ticket
                      // (the row), and the two ways of starting a spec from it.
                      <div
                        key={`${tk.provider}-${tk.key}`}
                        className="flex border-b border-ink-850 hover:bg-raised transition"
                      >
                        <button
                          onClick={() => onInspect(tk)}
                          title={t(
                            `Read ${tk.key} — nothing is created`,
                            `Leer ${tk.key} — no se crea nada`
                          )}
                          className="flex-1 min-w-0 flex flex-col gap-1 justify-center pl-2.5 pr-2 py-2 min-h-[58px] text-left"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-[11px] text-accent-text shrink-0">
                              {tk.key}
                            </span>
                            {tk.type && (
                              <span className="text-[10.5px] text-ink-600 shrink-0">{tk.type}</span>
                            )}
                            {status && (
                              <span className="text-[10.5px] text-ink-600 px-1.5 py-px bg-raised truncate max-w-[100px]">
                                {status}
                              </span>
                            )}
                          </div>

                          <div className="text-[12.5px] text-ink-200 leading-snug line-clamp-2">
                            {tk.title || tk.key}
                          </div>

                          {(tk.priority || meta.length > 0) && (
                            <div className="flex items-center gap-1.5 text-[10.5px] text-ink-600 min-w-0">
                              {tk.priority && (
                                <span
                                  className={cn(
                                    'flex items-center gap-1 shrink-0',
                                    priorityTone(tk.priority)
                                  )}
                                >
                                  <span className="w-1 h-1 rounded-full bg-current" />
                                  {tk.priority}
                                </span>
                              )}
                              {tk.priority && meta.length > 0 && <span className="shrink-0">·</span>}
                              <span className="truncate">{meta.join(' · ')}</span>
                            </div>
                          )}
                        </button>

                        <div className="shrink-0 flex flex-col justify-center gap-1 pr-2 py-2">
                          <button
                            onClick={() => onStart(tk, 'plan')}
                            disabled={busy}
                            title={t(
                              `Create a spec from ${tk.key} and stop at each approval`,
                              `Crea un spec desde ${tk.key} y para en cada aprobación`
                            )}
                            className="flex items-center justify-center gap-1 h-6 px-2 border border-ink-800 text-[10.5px] font-semibold text-dim hover:border-accent/50 hover:text-accent-text transition disabled:opacity-50"
                          >
                            {mine === 'plan' && <Loader2 size={10} className="animate-spin" />}
                            Plan
                          </button>
                          <button
                            onClick={() => onStart(tk, 'quick')}
                            disabled={busy}
                            title={t(
                              `Create a spec from ${tk.key} and draft requirements and plan with no stops`,
                              `Crea un spec desde ${tk.key} y redacta requirements y plan sin paradas`
                            )}
                            className="flex items-center justify-center gap-1 h-6 px-2 border border-ink-800 text-[10.5px] font-semibold text-dim hover:border-accent/50 hover:text-accent-text transition disabled:opacity-50 whitespace-nowrap"
                          >
                            {mine === 'quick' ? (
                              <Loader2 size={10} className="animate-spin" />
                            ) : (
                              <Zap size={10} />
                            )}
                            {t('Quick plan', 'Plan rápido')}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {lane.linked.map(({ ticket, spec, provider }) => (
                    <div
                      key={`${ticket.provider}-${ticket.key}`}
                      className="flex border-b border-ink-850 hover:bg-raised transition"
                    >
                      <button
                        onClick={() => openSpec(spec.id, stageForPhase(spec.phase))}
                        title={t(
                          `${ticket.key} already has a spec — open ${spec.name}`,
                          `${ticket.key} ya tiene spec — abrir ${spec.name}`
                        )}
                        className="flex-1 min-w-0 flex flex-col gap-0.5 justify-center pl-2.5 pr-2 py-2 min-h-[52px] text-left"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {/* this lane is the one place two trackers interleave,
                              so each row says which one it came from */}
                          <TrackerMark provider={provider} size={11} className="shrink-0" />
                          <span className="font-mono text-[11px] text-ink-600 shrink-0">
                            {ticket.key}
                          </span>
                          {/* the ticket's own title, so the row still says what
                              the work is and not only which spec swallowed it */}
                          {ticket.title && (
                            <span className="text-[11.5px] text-faint truncate">{ticket.title}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[12.5px] text-dim leading-snug min-w-0">
                          <Link2 size={11} className="text-accent shrink-0" />
                          <span className="truncate">
                            {spec.name} · {spec.phase}
                          </span>
                          <div className="flex-1" />
                          <span className="flex items-center gap-0.5 text-[10.5px] text-accent-text shrink-0">
                            {t('open spec', 'ir al spec')}
                            <ChevronRight size={11} strokeWidth={2.4} />
                          </span>
                        </div>
                      </button>
                      <button
                        onClick={() => onInspect(ticket)}
                        title={t(`Read ticket ${ticket.key}`, `Leer el ticket ${ticket.key}`)}
                        aria-label={t(`Read ticket ${ticket.key}`, `Leer el ticket ${ticket.key}`)}
                        className="shrink-0 w-9 grid place-items-center border-l border-ink-800 text-dim hover:bg-accent/[0.14] hover:text-accent-text transition"
                      >
                        <Eye size={14} />
                      </button>
                    </div>
                  ))}

                  {count === 0 && (
                    <div className="px-2.5 py-3 text-[11.5px] text-ink-600">
                      {t('Nothing open here.', 'Nada abierto acá.')}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {error && (
          <div role="alert" className="flex gap-2 text-[11.5px] text-dim leading-snug shrink-0">
            <AlertTriangle size={12} className="text-warn shrink-0 mt-0.5" />
            <span className="min-w-0 break-words">
              <b className="text-ink-200 font-medium">
                {t('The trackers could not be read', 'No se pudieron leer los trackers')}
              </b>
              : {error}{' '}
              <button onClick={reload} disabled={loading} className="underline hover:text-ink-100">
                {t('Retry', 'Reintentar')}
              </button>
            </span>
          </div>
        )}

        {lanes.length === 0 && !error && !stale && (
          <p className="text-[11.5px] text-ink-600 shrink-0" aria-live="polite">
            {loading || found.searching
              ? q
                ? t('Searching the trackers…', 'Buscando en los trackers…')
                : t('Looking for tickets…', 'Buscando tickets…')
              : q
                ? t('No ticket matches in the trackers.', 'Ningún ticket coincide en los trackers.')
                : t('No tracker returned open tickets.', 'Ningún tracker devolvió tickets abiertos.')}
          </p>
        )}

        {errors.map((l) => (
          <p key={l.id} className="flex gap-2 text-[11.5px] text-dim leading-snug shrink-0">
            <AlertTriangle size={12} className="text-warn shrink-0 mt-0.5" />
            <span className="min-w-0 break-words">
              <b className="text-ink-200 font-medium">{l.label}</b>: {l.error}{' '}
              <button onClick={reload} disabled={loading} className="underline hover:text-ink-100">
                {t('Retry', 'Reintentar')}
              </button>
              {' · '}
              <button onClick={() => openLibrary('tickets')} className="underline hover:text-ink-100">
                {t('Configure', 'Configurar')}
              </button>
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}
