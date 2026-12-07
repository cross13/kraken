import { ConfirmButton } from '../ConfirmButton';
import { useCallback, useEffect, useState } from 'react';
import {
  Ticket,
  Plug,
  Loader2,
  Check,
  AlertTriangle,
  Trash2,
  KeyRound,
  Plus,
  RotateCcw,
  LogIn,
  Copy,
  ChevronRight,
  Circle,
  TerminalSquare,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { cn } from '../../lib/cn';
import { useT, tr, type Translate } from '../../lib/i18n';
import { TrackerMark, trackerBrand } from '../../lib/trackerBrand';
import { JIRA_TOOLS } from '../../../electron/shared/jira';
import { ModuleHeader } from '../ModuleShell';
import type {
  McpServerMeta,
  McpToolMeta,
  TicketCapability,
  TicketProviderConfig,
} from '../../../electron/shared/types';

/**
 * Tickets — one tab per tracker, and inside it the setup in the order you do it.
 *
 * The previous version put every control on one flat page: preset, endpoint,
 * sign-in, token, scope, project, enable, remove and a ten-row tool table, with
 * nothing saying which of them was the reason nothing worked. That is fine to
 * build and miserable to use.
 *
 * Two ideas fix it. **One status line per tab** answers the only question
 * anyone actually has — can this list my tickets, and if not what is missing —
 * with the button that fixes it right there. And the rest is **three numbered
 * steps in dependency order**: you cannot pick a project before you have signed
 * in, so the panel stops presenting those as equals. The tool mapping is real
 * but advanced, so it collapses.
 */

/**
 * A first guess at which tracker this is, from what the server calls itself and
 * where it points. Only a guess — the preset is editable, because it decides
 * how every argument is shaped and getting it wrong is a schema rejection with
 * no obvious cause.
 */
function presetFor(server: McpServerMeta): TicketProviderConfig['preset'] {
  const hay = `${server.name} ${server.url ?? ''}`.toLowerCase();
  if (hay.includes('atlassian') || hay.includes('jira')) return 'jira';
  if (server.name === 'tracker') return 'tracker';
  return 'generic';
}

const presets = (
  t: Translate
): { value: TicketProviderConfig['preset']; label: string; hint: string }[] => [
  {
    value: 'jira',
    label: 'Jira',
    hint: t(
      "Atlassian's own server. Octo already knows its tools and how it searches.",
      'El servidor propio de Atlassian. Octo ya conoce sus herramientas y cómo busca.'
    ),
  },
  {
    value: 'tracker',
    label: 'Tracker',
    hint: t(
      'Tasks that carry a plan and a checklist to validate against.',
      'Tareas que llevan un plan y una lista de criterios para validar.'
    ),
  },
  {
    value: 'generic',
    label: t('Other', 'Otro'),
    hint: t(
      'Any other tracker: Octo reads what the server offers and matches it as well as it can.',
      'Cualquier otro tracker: Octo lee lo que ofrece el servidor y lo empareja lo mejor que puede.'
    ),
  },
];

/** Which scope field a preset calls its own, and what a human calls it. */
function scopeField(preset: TicketProviderConfig['preset']): {
  key: string;
  label: string;
  placeholder: string;
} {
  return preset === 'jira'
    ? {
        key: 'cloudId',
        label: tr('Atlassian site', 'Sitio de Atlassian'),
        placeholder: 'https://acme.atlassian.net',
      }
    : {
        key: 'client',
        label: tr('Client / project', 'Cliente / proyecto'),
        placeholder: tr('e.g. aps', 'ej. aps'),
      };
}

/** The capabilities Octo drives, in the order a spec reaches them. */
const capabilities = (t: Translate): { cap: TicketCapability; label: string; when: string }[] => [
  { cap: 'create', label: t('Create ticket', 'Crear ticket'), when: t('when a spec is created', 'cuando se crea un spec') },
  { cap: 'set-plan', label: t('Write plan', 'Escribir el plan'), when: t('when the plan is approved', 'cuando se aprueba el plan') },
  { cap: 'approve-plan', label: t('Approve plan', 'Aprobar el plan'), when: t('when the plan is approved', 'cuando se aprueba el plan') },
  { cap: 'comment', label: t('Comment', 'Comentar'), when: t('when a phase is approved', 'cuando se aprueba una fase') },
  { cap: 'link-branch', label: t('Link branch', 'Vincular branch'), when: t('when a branch is created', 'cuando se crea una branch') },
  { cap: 'link-pr', label: t('Link PR', 'Vincular PR'), when: t('when a PR is opened', 'cuando se abre un PR') },
  { cap: 'transition', label: t('Change status', 'Cambiar estado'), when: t('when every task is done', 'cuando terminan todas las tareas') },
  { cap: 'check-criteria', label: t('Tick criteria', 'Tildar criterios'), when: t('by hand, from the spec', 'a mano, desde el spec') },
  { cap: 'get', label: t('Read ticket', 'Leer ticket'), when: t('when a spec starts from a ticket', 'cuando un spec arranca de un ticket') },
  { cap: 'search', label: t('Search', 'Buscar'), when: t('when Home lists open work', 'cuando Home lista el trabajo abierto') },
  { cap: 'scopes', label: t('List sites / clients', 'Listar sitios / clientes'), when: t('when choosing a site or client', 'cuando elegís un sitio o cliente') },
];

/** The commands the empty state offers — what `claude mcp add` wants, literally. */
const ADD_COMMANDS = {
  jira: 'claude mcp add --transport http atlassian https://mcp.atlassian.com/v1/mcp/authv2',
  other: 'claude mcp add --transport http <name> <url>',
};

export function TicketsStudio() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const [servers, setServers] = useState<McpServerMeta[]>([]);
  const [providers, setProviders] = useState<TicketProviderConfig[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!root) return;
    const [s, p] = await Promise.all([
      window.octo.mcp.list(root),
      window.octo.tickets.listProviders(root),
    ]);
    setServers(s);
    setProviders(p);
    setSelected((cur) => (cur && p.some((x) => x.id === cur) ? cur : (p[0]?.id ?? null)));
  }, [root]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addProvider = async (server: McpServerMeta) => {
    if (!root) return;
    const provider: TicketProviderConfig = {
      id: `${server.name}-${Date.now().toString(36)}`,
      label: server.name,
      server: server.name,
      preset: presetFor(server),
      enabled: false,
      defaults: {},
      tools: {},
    };
    setProviders(await window.octo.tickets.saveProvider({ root, provider }));
    setSelected(provider.id);
  };

  const current = providers.find((p) => p.id === selected) ?? null;
  const unconfigured = servers.filter((s) => !providers.some((p) => p.server === s.name));

  return (
    <div className="h-full flex flex-col">
      <ModuleHeader
        icon={<Ticket size={16} />}
        title="Tickets"
        subtitle={t(
          'Start specs from your tracker and keep each ticket in step with its spec',
          'Arrancá specs desde tu tracker y mantené cada ticket al día con su spec'
        )}
      />

      {!root ? (
        <p className="k-wide py-6 text-[12.5px] text-dim">
          {t('Open a folder first.', 'Primero abrí una carpeta.')}
        </p>
      ) : providers.length === 0 && unconfigured.length === 0 ? (
        <AddTrackerHelp onRecheck={refresh} />
      ) : (
        <>
          {/* One tab per tracker: its own mark says *which* service, the dot
              says whether it works. Two questions, two marks — a single tinted
              dot would have had to answer both and answered neither. */}
          <div className="k-chrome shrink-0 flex items-end gap-1 px-7 border-b border-ink-800/50 overflow-x-auto">
            {providers.map((p) => {
              const active = p.id === selected;
              // The underline takes the service's hue too, so the tab you are
              // on is identifiable from the colour alone at a glance sideways.
              const { color } = trackerBrand(p);
              return (
                <button
                  key={p.id}
                  onClick={() => setSelected(p.id)}
                  aria-pressed={active}
                  className={cn(
                    'relative flex items-center gap-2 px-3.5 pb-2.5 pt-2 text-[12.5px] whitespace-nowrap transition',
                    active ? 'text-ink-50' : 'text-faint hover:text-ink-200'
                  )}
                >
                  <TrackerMark
                    provider={p}
                    size={13}
                    className={cn('shrink-0', !active && 'opacity-70')}
                  />
                  {p.label}
                  <StatusDot provider={p} />
                  {active && (
                    <span
                      className="absolute left-2 right-2 -bottom-px h-[2px] rounded-full bg-accent"
                      style={color ? { backgroundColor: color } : undefined}
                    />
                  )}
                </button>
              );
            })}
            {unconfigured.map((s) => (
              <button
                key={s.name}
                onClick={() => void addProvider(s)}
                title={t(`Add ${s.name} as a tracker`, `Sumar ${s.name} como tracker`)}
                className="flex items-center gap-1.5 px-3 pb-2.5 pt-2 text-[12.5px] text-faint hover:text-accent transition whitespace-nowrap"
              >
                <Plus size={12} />
                {/* the same mark an added tracker will wear, so the row you are
                    about to click already looks like what it becomes */}
                <TrackerMark
                  provider={{ preset: presetFor(s), server: s.name }}
                  size={12}
                  className="shrink-0 opacity-70"
                />
                {s.name}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {current && (
              <ProviderTab
                key={current.id}
                root={root}
                provider={current}
                server={servers.find((s) => s.name === current.server)}
                onChange={setProviders}
                onRemoved={() => setSelected(null)}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Green when this tracker is set up and syncing, amber when something is missing. */
function StatusDot({ provider }: { provider: TicketProviderConfig }) {
  const field = scopeField(provider.preset);
  const configured = Boolean(provider.defaults?.[field.key]);
  const tone = !configured ? 'text-warn' : provider.enabled ? 'text-ok' : 'text-ink-600';
  const label = !configured
    ? tr('Setup not finished', 'Falta terminar la configuración')
    : provider.enabled
      ? tr('Working', 'Funcionando')
      : tr('Set up, sync off', 'Configurado, sincronización apagada');
  return (
    <span title={label} className="shrink-0 grid place-items-center">
      <Circle size={7} aria-label={label} className={cn('fill-current', tone)} />
    </span>
  );
}

function ProviderTab({
  root,
  provider,
  server,
  onChange,
  onRemoved,
}: {
  root: string;
  provider: TicketProviderConfig;
  server?: McpServerMeta;
  onChange: (list: TicketProviderConfig[]) => void;
  onRemoved: () => void;
}) {
  const [draft, setDraft] = useState<TicketProviderConfig>(provider);
  const [tools, setTools] = useState<McpToolMeta[] | null>(null);
  const [probe, setProbe] = useState<{ busy: boolean; error?: string; ok?: boolean; report?: string }>(
    { busy: false }
  );
  const [copied, setCopied] = useState(false);
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [auth, setAuth] = useState<{ mode: 'none' | 'manual' | 'oauth'; account?: string; expiresAt?: number } | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [scopes, setScopes] = useState<{ key: string; label: string }[] | null>(null);
  const [scopeError, setScopeError] = useState<string | null>(null);
  const [scopeRaw, setScopeRaw] = useState<string | null>(null);
  const [loadingScopes, setLoadingScopes] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const t = useT();
  const PRESETS = presets(t);
  const CAPABILITIES = capabilities(t);

  const field = scopeField(draft.preset);
  const endpoint = draft.url ?? server?.url ?? '';

  const readAuth = useCallback(() => {
    window.octo.tickets.hasToken(provider.server).then(setHasToken).catch(() => setHasToken(false));
    window.octo.tickets.authStatus(provider.server).then(setAuth).catch(() => setAuth(null));
  }, [provider.server]);

  useEffect(() => {
    readAuth();
  }, [readAuth]);

  const save = async (next: TicketProviderConfig) => {
    setDraft(next);
    onChange(await window.octo.tickets.saveProvider({ root, provider: next }));
  };

  const connect = async () => {
    setProbe({ busy: true });
    const res = await window.octo.mcp.listTools({
      root,
      server: draft.server,
      url: draft.url || undefined,
    });
    if (!res.ok) {
      setTools(null);
      // Assembled here rather than left for the user to transcribe: the failure
      // is a remote exchange, and its useful parts (which endpoint answered,
      // whether a session existed, what the server actually said) are nowhere
      // on screen.
      const report = [
        'Octo — MCP connection report',
        `when:     ${new Date().toISOString()}`,
        `provider: ${draft.label} (preset: ${draft.preset})`,
        `server:   ${res.server?.name ?? draft.server}`,
        `url:      ${endpoint || '(none)'}`,
        `declared: ${res.server?.type ?? '?'} · scope ${res.server?.scope ?? '?'}`,
        `auth:     ${res.auth ?? 'unknown'}`,
        '',
        `error:    ${res.error ?? '(none)'}`,
        ...Object.entries(res.detail ?? {}).map(([k, v]) => `${(k + ':').padEnd(10)}${String(v)}`),
      ].join('\n');
      setProbe({ busy: false, error: res.error ?? t('Could not reach the server', 'No se pudo llegar al servidor'), report });
      return;
    }
    setTools(res.tools);
    setProbe({ busy: false, ok: true });
    // Discovery fills blanks only; a mapping the user corrected stays corrected.
    // Jira's names are pinned rather than discovered — see `JIRA_TOOLS`.
    const merged =
      draft.preset === 'jira'
        ? { ...JIRA_TOOLS, ...(draft.tools ?? {}) }
        : { ...(res.map ?? {}), ...(draft.tools ?? {}) };
    await save({ ...draft, tools: merged });
    void loadScopes();
  };

  const signIn = async () => {
    setSigningIn(true);
    setProbe({ busy: false });
    try {
      const res = await window.octo.tickets.signIn({ root, server: draft.server });
      if (!res.ok) setProbe({ busy: false, error: res.error ?? t('Sign-in failed', 'Falló el inicio de sesión') });
      else {
        readAuth();
        void connect();
      }
    } finally {
      setSigningIn(false);
    }
  };

  const loadScopes = async () => {
    setLoadingScopes(true);
    setScopeError(null);
    try {
      const res = await window.octo.tickets.listScopes({ root, providerId: draft.id });
      setScopes(res.scopes);
      setScopeRaw(null);
      if (!res.ok) setScopeError(res.error ?? t('Could not read the list', 'No se pudo leer la lista'));
      else if (!res.scopes.length) {
        setScopeError(
          t(
            `${res.raw?.tool ?? 'The server'} answered, but Octo could not read a list out of it — either the account has none, or the answer has a shape Octo does not know. It is below; paste the value you need into the field.`,
            `${res.raw?.tool ?? 'El servidor'} respondió, pero Octo no pudo leer una lista — o la cuenta no tiene ninguno, o la respuesta tiene una forma que Octo no conoce. Está acá abajo; pegá en el campo el valor que necesites.`
          )
        );
        setScopeRaw(
          res.raw
            ? (res.raw.structured
                ? JSON.stringify(res.raw.structured, null, 2)
                : res.raw.text) || t('(the server returned an empty response)', '(el servidor devolvió una respuesta vacía)')
            : null
        );
      }
    } finally {
      setLoadingScopes(false);
    }
  };

  const saveToken = async () => {
    await window.octo.tickets.setToken({ server: draft.server, token: token.trim() || null });
    setToken('');
    readAuth();
  };

  // Atlassian still publishes /v1/sse, the legacy transport, whose POST endpoint
  // is a different path carrying a session id — posting Streamable HTTP at it
  // fails complaining about a missing session, which says nothing about why.
  const suggested = (() => {
    if (!endpoint) return null;
    if (endpoint.includes('mcp.atlassian.com') && !endpoint.includes('/authv2')) {
      return endpoint.replace(/\/v1\/(sse|mcp)\b.*$/, '/v1/mcp/authv2');
    }
    return server?.type === 'sse' && endpoint.includes('/sse')
      ? endpoint.replace(/\/sse\b/, '/mcp')
      : null;
  })();

  const mapped = CAPABILITIES.filter((c) => draft.tools?.[c.cap]).length;
  const scopeSet = Boolean(draft.defaults?.[field.key]);

  const signedOut = auth?.mode === 'none' && !hasToken;
  const signInCta = (
    <Btn primary onClick={() => void signIn()} busy={signingIn} icon={<LogIn size={12} />}>
      {t('Sign in', 'Iniciar sesión')}
    </Btn>
  );

  /**
   * The one line that answers "does this work", and the button for the next
   * step. It is the only place *Sign in* and *Connect & read tools* live — the
   * steps below describe state, they do not repeat the action.
   */
  const status: { tone: 'ok' | 'warn' | 'idle'; line: string; cta?: React.ReactNode } = probe.error
    ? {
        tone: 'warn',
        line: t(
          'The last connection attempt failed — details below.',
          'El último intento de conexión falló — los detalles están abajo.'
        ),
        cta: signedOut ? signInCta : undefined,
      }
    : signedOut
      ? {
          tone: 'idle',
          line: t(
            'Not connected yet. Sign in — or paste a token below if your admin gave you one.',
            'Todavía no está conectado. Iniciá sesión — o pegá un token abajo si tu admin te dio uno.'
          ),
          cta: signInCta,
        }
      : !tools
        ? {
            tone: 'idle',
            line: t(
              'Signed in. Next: ask the tracker what it can do, so Octo knows how to talk to it.',
              'Sesión iniciada. Ahora: preguntarle al tracker qué sabe hacer, para que Octo sepa cómo hablarle.'
            ),
            cta: (
              <Btn primary onClick={connect} busy={probe.busy} icon={<Plug size={12} />}>
                {t('Connect & read tools', 'Conectar y leer herramientas')}
              </Btn>
            ),
          }
        : !scopeSet
          ? {
              tone: 'warn',
              line: t(
                `Choose a ${field.label.toLowerCase()} in step 2 — nothing can be listed without one.`,
                `Elegí un ${field.label.toLowerCase()} en el paso 2 — sin eso no se puede listar nada.`
              ),
            }
          : !draft.enabled
            ? {
                tone: 'idle',
                line: t(
                  'Set up, but sync is off: Octo reads tickets and writes nothing back. Turn it on in step 3.',
                  'Configurado, pero la sincronización está apagada: Octo lee tickets y no escribe nada. Encendela en el paso 3.'
                ),
              }
            : {
                tone: 'ok',
                line: t(
                  `Ready — Octo can do ${mapped} of ${CAPABILITIES.length} things with this tracker.`,
                  `Listo — Octo puede hacer ${mapped} de ${CAPABILITIES.length} cosas con este tracker.`
                ),
              };

  return (
    <div className="k-wide py-6 space-y-7">
      {/* the answer to the only question */}
      <div
        className={cn(
          'flex items-center gap-3 rounded-xl px-4 py-3 ring-1',
          status.tone === 'ok'
            ? 'bg-good/[0.07] ring-good/25'
            : status.tone === 'warn'
              ? 'bg-warn/[0.07] ring-warn/25'
              : 'bg-card ring-ink-700/70'
        )}
      >
        {status.tone === 'ok' ? (
          <Check size={15} className="text-ok shrink-0" />
        ) : status.tone === 'warn' ? (
          <AlertTriangle size={15} className="text-warn shrink-0" />
        ) : (
          <Circle size={13} className="text-faint shrink-0" />
        )}
        <span role="status" className="flex-1 text-[12.5px] text-ink-100">
          {status.line}
        </span>
        {status.cta}
      </div>

      {probe.error && (
        <div className="rounded-xl bg-warn/[0.05] ring-1 ring-warn/20 p-3.5 space-y-2.5">
          <p className="text-[11.5px] text-warn leading-snug select-text">{probe.error}</p>
          {probe.report && (
            <>
              <pre className="select-text overflow-x-auto rounded-lg bg-bg px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-dim whitespace-pre-wrap">
                {probe.report}
              </pre>
              <div className="flex items-center gap-2">
                <Btn
                  onClick={async () => {
                    await window.octo.shell.copy(probe.report!);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  icon={copied ? <Check size={11} /> : <Copy size={11} />}
                >
                  {copied ? t('Copied', 'Copiado') : t('Copy report', 'Copiar reporte')}
                </Btn>
                <Btn onClick={connect} busy={probe.busy} icon={<RotateCcw size={11} />}>
                  {t('Try again', 'Reintentar')}
                </Btn>
              </div>
            </>
          )}
        </div>
      )}

      <Step
        n={1}
        title={t('Connect', 'Conectar')}
        hint={t(
          'Where this tracker lives, and who Octo is when it calls.',
          'Dónde vive este tracker, y quién es Octo cuando lo llama.'
        )}
      >
        <Field
          label={t('What kind of tracker', 'Qué tipo de tracker')}
          hint={PRESETS.find((p) => p.value === draft.preset)?.hint}
        >
          <select
            aria-label={t('What kind of tracker', 'Qué tipo de tracker')}
            value={draft.preset}
            onChange={(e) =>
              void save({
                ...draft,
                preset: e.target.value as TicketProviderConfig['preset'],
                // The scope key differs per preset; carrying the old one over
                // would look configured while being unreadable.
                defaults: {},
                tools: e.target.value === 'jira' ? {} : draft.tools,
              })
            }
            className="lib-input"
          >
            {PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t('Server address', 'Dirección del servidor')}
          hint={
            draft.url
              ? t(
                  'Changed here, for Octo only — your Claude Code configuration is untouched.',
                  'Cambiada acá, solo para Octo — tu configuración de Claude Code queda igual.'
                )
              : t(
                  'Read from your Claude Code configuration (where `claude mcp add` wrote it).',
                  'Leída de tu configuración de Claude Code (donde la escribió `claude mcp add`).'
                )
          }
        >
          <div className="flex gap-1.5">
            <input
              aria-label={t('Server address', 'Dirección del servidor')}
              value={endpoint}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              onBlur={() => void save(draft)}
              spellCheck={false}
              placeholder={server?.url ?? 'https://…/mcp'}
              className="lib-input flex-1 font-mono text-[11.5px]"
            />
            {draft.url && (
              <Btn onClick={() => void save({ ...draft, url: undefined })}>
                {t('Use the configured one', 'Usar la configurada')}
              </Btn>
            )}
          </div>
          {suggested && endpoint !== suggested && (
            <p className="flex gap-1.5 mt-1.5 text-[11px] text-warn leading-snug">
              <AlertTriangle size={11} className="shrink-0 mt-0.5" />
              <span>
                {t(
                  'This is the older address of this server, which works in a way Octo does not support — it fails with a message about a missing session.',
                  'Esta es la dirección vieja de este servidor, que funciona de una manera que Octo no soporta — falla con un mensaje sobre una sesión que falta.'
                )}{' '}
                <button
                  onClick={() => void save({ ...draft, url: suggested })}
                  className="text-accent underline hover:text-accent-2"
                >
                  {t(`Use ${suggested}`, `Usar ${suggested}`)}
                </button>
              </span>
            </p>
          )}
        </Field>

        <Field
          label={t('Account', 'Cuenta')}
          hint={
            auth?.mode === 'oauth'
              ? undefined
              : auth?.mode === 'manual'
                ? t('Using the token below.', 'Usando el token de abajo.')
                : t(
                    'Not signed in. Sign in (the button at the top) opens your browser and comes back on its own.',
                    'Sin sesión. Iniciar sesión (el botón de arriba) abre tu navegador y vuelve solo.'
                  )
          }
        >
          {auth?.mode === 'oauth' && (
            <p className="text-[12.5px] text-ink-100 mb-2">
              {auth.account
                ? t(`Signed in as ${auth.account}`, `Sesión iniciada como ${auth.account}`)
                : t('Signed in', 'Sesión iniciada')}
              {auth.expiresAt && (
                <span className="text-faint">
                  {' '}
                  · {t('renews on its own', 'se renueva sola')}
                </span>
              )}
            </p>
          )}
          {/* Only once the top line no longer offers Sign in — never the same
              action in two places at once. */}
          {!signedOut && (
            <div className="flex items-center gap-2">
              <Btn onClick={() => void signIn()} busy={signingIn} icon={<LogIn size={12} />}>
                {auth?.mode === 'oauth'
                  ? t('Sign in again', 'Volver a iniciar sesión')
                  : t('Sign in with the browser instead', 'Iniciar sesión con el navegador')}
              </Btn>
              {auth?.mode === 'oauth' && (
                <Btn
                  onClick={async () => {
                    await window.octo.tickets.signOut(draft.server);
                    readAuth();
                  }}
                >
                  {t('Sign out', 'Cerrar sesión')}
                </Btn>
              )}
            </div>
          )}
        </Field>

        <Field
          label={
            <>
              <KeyRound size={9} className="inline -mt-px mr-1" />
              {t('Token, if you have one instead', 'Token, si tenés uno en su lugar')}
            </>
          }
          hint={t(
            "Stored encrypted in your system's keychain. Accepts `Bearer …`, `Basic …`, or the token on its own.",
            'Se guarda cifrado en el llavero de tu sistema. Acepta `Bearer …`, `Basic …`, o el token solo.'
          )}
        >
          <div className="flex gap-1.5">
            <input
              type="password"
              aria-label={t('Token', 'Token')}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={hasToken ? t('•••••••• (replace)', '•••••••• (reemplazar)') : t('only for servers reached over the network', 'solo para servidores a los que se llega por red')}
              className="lib-input flex-1"
            />
            <Btn onClick={saveToken}>{t('Save token', 'Guardar token')}</Btn>
          </div>
        </Field>
      </Step>

      <Step
        n={2}
        title={t('Choose where', 'Elegir dónde')}
        hint={t(
          "Which part of the tracker this project's specs belong to.",
          'A qué parte del tracker pertenecen los specs de este proyecto.'
        )}
      >
        <Field
          label={field.label}
          hint={
            !scopeSet
              ? t('Required — nothing can be listed without it.', 'Obligatorio — sin esto no se puede listar nada.')
              : undefined
          }
        >
          <div className="flex gap-1.5">
            {scopes?.length ? (
              <select
                aria-label={field.label}
                value={draft.defaults?.[field.key] ?? ''}
                onChange={(e) =>
                  void save({ ...draft, defaults: { ...draft.defaults, [field.key]: e.target.value } })
                }
                className="lib-input flex-1"
              >
                <option value="">{t('— pick one —', '— elegí uno —')}</option>
                {scopes.map((sc) => (
                  <option key={sc.key} value={sc.key}>
                    {sc.label === sc.key ? sc.key : `${sc.label} (${sc.key})`}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label={field.label}
                value={draft.defaults?.[field.key] ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, defaults: { ...draft.defaults, [field.key]: e.target.value } })
                }
                onBlur={() => void save(draft)}
                placeholder={field.placeholder}
                className="lib-input flex-1"
              />
            )}
            <Btn onClick={() => void loadScopes()} busy={loadingScopes} icon={<RotateCcw size={11} />}>
              {t('Read the list', 'Leer la lista')}
            </Btn>
          </div>
          {scopeError && (
            <div className="mt-1.5 space-y-2">
              <p className="flex gap-1.5 text-[11px] text-warn leading-snug">
                <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                <span className="select-text">{scopeError}</span>
              </p>
              {scopeRaw && (
                <>
                  <pre className="select-text max-h-[220px] overflow-auto rounded-lg bg-bg px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-dim whitespace-pre-wrap">
                    {scopeRaw}
                  </pre>
                  <Btn
                    onClick={async () => {
                      await window.octo.shell.copy(scopeRaw);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    icon={copied ? <Check size={11} /> : <Copy size={11} />}
                  >
                    {copied ? t('Copied', 'Copiado') : t('Copy response', 'Copiar respuesta')}
                  </Btn>
                </>
              )}
            </div>
          )}
        </Field>

        {draft.preset === 'jira' && (
          <Field
            label={t('Project key', 'Clave del proyecto')}
            hint={t(
              'The short code before the number in a ticket (PROJ-12). Only needed to create tickets.',
              'El código corto antes del número de un ticket (PROJ-12). Solo hace falta para crear tickets.'
            )}
          >
            <input
              aria-label={t('Project key', 'Clave del proyecto')}
              value={draft.defaults?.projectKey ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, defaults: { ...draft.defaults, projectKey: e.target.value } })
              }
              onBlur={() => void save(draft)}
              placeholder="PROJ"
              className="lib-input max-w-[200px]"
            />
          </Field>
        )}
      </Step>

      <Step
        n={3}
        title={t('Write back', 'Escribir de vuelta')}
        hint={t(
          'What Octo is allowed to write to the tracker, and when.',
          'Qué puede escribir Octo en el tracker, y cuándo.'
        )}
      >
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => void save({ ...draft, enabled: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <span className="block text-[12.5px] text-ink-100">
              {t('Keep tickets in step with specs', 'Mantener los tickets al día con los specs')}
            </span>
            <span className="block text-[11.5px] text-faint leading-snug max-w-[64ch]">
              {t(
                'Creating a spec, approving a phase, opening a PR and finishing the tasks each propose a change to the ticket. Every one is shown exactly as it would be sent, and nothing is sent until you confirm it.',
                'Crear un spec, aprobar una fase, abrir un PR y terminar las tareas proponen cada uno un cambio en el ticket. Cada uno se muestra tal cual se enviaría, y no se envía nada hasta que lo confirmás.'
              )}
            </span>
          </span>
        </label>
      </Step>

      {/* Real, but advanced: ten rows of selects should not dominate the page. */}
      <div>
        <button
          onClick={() => setShowTools((v) => !v)}
          aria-expanded={showTools}
          title={t(
            'Which of the tracker\'s own tools Octo calls for each thing it does. Filled in automatically — change it only if something goes to the wrong place.',
            'Qué herramienta del tracker llama Octo para cada cosa que hace. Se completa sola — cambiala solo si algo va al lugar equivocado.'
          )}
          className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.07em] text-ink-500 font-semibold hover:text-ink-300 transition"
        >
          <ChevronRight size={12} className={cn('transition', showTools && 'rotate-90')} />
          {t('Advanced: which tool does what', 'Avanzado: qué herramienta hace qué')}
          <span className="normal-case tracking-normal text-faint font-normal">
            {tools
              ? t(`· ${mapped} of ${CAPABILITIES.length} matched`, `· ${mapped} de ${CAPABILITIES.length} emparejadas`)
              : t('· connect first', '· primero conectá')}
          </span>
        </button>
        {showTools && (
          <div className="mt-3 space-y-1">
            {!tools && (
              <p className="text-[12px] text-dim">
                {t(
                  'The list of tools comes from the tracker itself — connect first, with the button at the top.',
                  'La lista de herramientas viene del tracker mismo — primero conectá, con el botón de arriba.'
                )}
              </p>
            )}
            {tools && (
              <div className="pb-1">
                <Btn onClick={connect} busy={probe.busy} icon={<RotateCcw size={11} />}>
                  {t('Read the tools again', 'Volver a leer las herramientas')}
                </Btn>
              </div>
            )}
            {tools &&
              CAPABILITIES.map((c) => (
                <div key={c.cap} className="flex items-center gap-3 py-1">
                  <span className="w-[160px] shrink-0">
                    <span className="block text-[12px] text-ink-100">{c.label}</span>
                    <span className="block text-[10.5px] text-faint">{c.when}</span>
                  </span>
                  <select
                    aria-label={c.label}
                    value={draft.tools?.[c.cap] ?? ''}
                    onChange={(e) =>
                      void save({
                        ...draft,
                        tools: { ...draft.tools, [c.cap]: e.target.value || undefined },
                      })
                    }
                    className="lib-input flex-1 max-w-[340px] font-mono text-[11.5px]"
                  >
                    <option value="">{t('— none —', '— ninguna —')}</option>
                    {tools.map((tool) => (
                      <option key={tool.name} value={tool.name}>
                        {tool.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-[10.5px] text-faint truncate flex-1 min-w-0">
                    {tools.find((tool) => tool.name === draft.tools?.[c.cap])?.description?.split('\n')[0] ??
                      ''}
                  </span>
                </div>
              ))}
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-ink-800/60">
        <ConfirmButton
          onConfirm={async () => {
            onChange(await window.octo.tickets.deleteProvider({ root, id: draft.id }));
            onRemoved();
          }}
          detail={t(
            `Remove ${draft.label} from this project? Its sign-in and its settings here are deleted; specs keep their ticket links, and the server stays in your Claude Code configuration.`,
            `¿Sacar ${draft.label} de este proyecto? Se borran su sesión y sus ajustes acá; los specs conservan sus links a tickets, y el servidor sigue en tu configuración de Claude Code.`
          )}
          confirmLabel={t('Yes, remove', 'Sí, sacar')}
          className="flex items-center gap-1.5 text-[11.5px] text-dim hover:text-danger-text transition"
        >
          <Trash2 size={12} /> {t('Remove this tracker from the project', 'Sacar este tracker del proyecto')}
        </ConfirmButton>
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex gap-4">
      <span className="shrink-0 w-6 h-6 grid place-items-center rounded-full bg-elev text-[11px] font-mono text-faint tabular-nums mt-0.5">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[13px] font-medium text-ink-50">{title}</h3>
        <p className="text-[11.5px] text-faint mb-3">{hint}</p>
        <div className="space-y-3.5">{children}</div>
      </div>
    </section>
  );
}

/**
 * A captioned field. Deliberately not a <label>: several fields hold buttons,
 * and a label forwards a click on its caption or hint to the first control
 * inside it — reading the hint would press the button. Inputs carry their own
 * `aria-label` instead.
 */
function Field({
  label,
  hint,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-[560px]">
      <span className="block text-[10px] uppercase tracking-[0.07em] text-ink-500 font-semibold mb-1">
        {label}
      </span>
      {children}
      {hint && <span className="block text-[11px] text-faint mt-1 leading-snug">{hint}</span>}
    </div>
  );
}

/**
 * The empty state: no MCP server to offer. A tracker is added with Claude
 * Code's own command, so this hands over the command and a terminal to run it
 * in, then re-reads the configuration.
 */
function AddTrackerHelp({ onRecheck }: { onRecheck: () => Promise<void> }) {
  const t = useT();
  const addTerminal = useUi((s) => s.addTerminal);
  const [copied, setCopied] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);

  const copy = async (cmd: string) => {
    await window.octo.shell.copy(cmd);
    setCopied(cmd);
    setTimeout(() => setCopied(null), 2000);
  };

  const rows = [
    { label: 'Jira', cmd: ADD_COMMANDS.jira },
    {
      label: t('Any other tracker — put in its name and address', 'Cualquier otro tracker — poné su nombre y dirección'),
      cmd: ADD_COMMANDS.other,
    },
  ];

  return (
    <div className="k-wide py-6 space-y-5">
      <div>
        <h3 className="text-[14px] font-medium text-ink-50 mb-1">
          {t('No tracker connected yet', 'Todavía no hay un tracker conectado')}
        </h3>
        <p className="text-[12.5px] text-dim leading-relaxed">
          {t(
            'Octo talks to your tracker through a server you add to Claude Code. Run one of these in a terminal, in this project, then check again.',
            'Octo le habla a tu tracker a través de un servidor que sumás a Claude Code. Corré uno de estos comandos en una terminal, en este proyecto, y después volvé a revisar.'
          )}
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.cmd}>
            <div className="text-[11px] text-faint mb-1">{r.label}</div>
            <div className="flex items-center gap-1.5">
              <code className="flex-1 min-w-0 select-text overflow-x-auto whitespace-nowrap rounded-lg bg-elev px-3 py-2 font-mono text-[11.5px] text-ink-100">
                {r.cmd}
              </code>
              <Btn
                onClick={() => void copy(r.cmd)}
                icon={copied === r.cmd ? <Check size={11} /> : <Copy size={11} />}
              >
                {copied === r.cmd ? t('Copied', 'Copiado') : t('Copy', 'Copiar')}
              </Btn>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Btn primary onClick={() => addTerminal('shell')} icon={<TerminalSquare size={12} />}>
          {t('Open a terminal', 'Abrir una terminal')}
        </Btn>
        <Btn
          busy={checking}
          onClick={async () => {
            setChecking(true);
            try {
              await onRecheck();
              setChecked(true);
            } finally {
              setChecking(false);
            }
          }}
          icon={<RotateCcw size={11} />}
        >
          {t('Check again', 'Volver a revisar')}
        </Btn>
        {checked && !checking && (
          <span role="status" className="text-[11.5px] text-faint">
            {t(
              'Still none. Octo looks in .mcp.json and ~/.claude.json.',
              'Sigue sin haber ninguno. Octo mira en .mcp.json y ~/.claude.json.'
            )}
          </span>
        )}
      </div>
    </div>
  );
}

function Btn({
  onClick,
  children,
  icon,
  busy,
  primary,
}: {
  onClick: () => void;
  children: React.ReactNode;
  icon?: React.ReactNode;
  busy?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={cn(
        'shrink-0 flex items-center gap-1.5 text-[12px] px-3 py-2 rounded-lg transition disabled:opacity-50',
        primary
          ? 'bg-accent text-accent-fg font-semibold hover:opacity-90'
          : 'bg-elev text-ink-100 hover:bg-line'
      )}
    >
      {busy ? <Loader2 size={12} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}
