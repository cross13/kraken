import { WorkspaceRepos } from '../WorkspaceRepos';
import { VoiceSettings } from '../voice/VoiceSettings';
import { ConfirmButton } from '../ConfirmButton';
import { useEffect, useState } from 'react';
import {
  Key,
  Cpu,
  Trash2,
  Check,
  Terminal,
  Cloud,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Shield,
  FileEdit,
  TerminalSquare,
  Github,
  Users,
  Minus,
  Plus,
  Ticket as TicketIcon,
  FolderGit2,
  FolderOpen,
  GitBranch,
  AlertTriangle,
  Database,
  FileText,
  Loader2,
} from 'lucide-react';
import { Settings as SettingsIcon } from 'lucide-react';
import { SidebarHeader } from '../SidebarShell';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { useWorkspace } from '../../stores/workspace';
import { useModels, LIGHT_DEFAULT, LIGHT_INHERIT } from '../../stores/models';
import { useOrchestrator } from '../../stores/orchestrator';
import { useUi, type SettingsSection } from '../../stores/ui';
import { Switch } from '../ui/switch-clean';
import type {
  GitHubAuthStatus,
  ModelInfo,
  DataResetReport,
  DataUsage,
} from '../../../electron/shared/types';

type Backend = 'cli' | 'api';
type PermissionMode = 'default' | 'acceptEdits' | 'bypassPermissions';

interface CliStatus {
  found: boolean;
  binary?: string;
  version?: string;
  error?: string;
}

interface Permissions {
  allowedTools: string[];
  permissionMode: PermissionMode;
  allowBash: boolean;
  runMcp: boolean;
}

export function SettingsView({
  variant = 'panel',
  section,
}: {
  variant?: 'panel' | 'page';
  /** Only this section, with no heading of its own — the Settings page supplies it. */
  section?: SettingsSection;
} = {}) {
  const show = (id: SettingsSection) => !section || section === id;
  const t = useT();
  const planningModel = useModels((s) => s.planningModel);
  const setPlanningModel = useModels((s) => s.setPlanningModel);
  const lightModel = useModels((s) => s.lightModel);
  const setLightModel = useModels((s) => s.setLightModel);
  const available = useModels((s) => s.available);
  const discovery = useModels((s) => s.discovery);
  const modelsLoading = useModels((s) => s.loading);
  const refreshModels = useModels((s) => s.refresh);
  const maxConcurrency = useOrchestrator((s) => s.maxConcurrency);
  const setMaxConcurrency = useOrchestrator((s) => s.setMaxConcurrency);
  const openLibrary = useUi((s) => s.openLibrary);
  const [backend, setBackend] = useState<Backend>('cli');
  const [cli, setCli] = useState<CliStatus | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [editing, setEditing] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [model, setModel] = useState('claude-opus-4-7');
  const [keyCheck, setKeyCheck] = useState<KeyCheck>({ kind: 'idle' });
  const [showApiKeyHelp, setShowApiKeyHelp] = useState(false);
  const [perms, setPerms] = useState<Permissions | null>(null);
  const [github, setGithub] = useState<GitHubAuthStatus | null>(null);
  const root = useWorkspace((s) => s.root);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const openWorkspace = useWorkspace((s) => s.openWorkspace);
  const [recents, setRecents] = useState<string[]>([]);
  const [branch, setBranch] = useState<string | null>(null);

  useEffect(() => {
    window.octo.settings.hasApiKey().then(setHasKey);
    window.octo.settings.getModel().then(setModel);
    window.octo.settings.getBackend().then(setBackend);
    window.octo.settings.getPermissions().then(setPerms);
    window.octo.settings.getMaxConcurrency().then(setMaxConcurrency);
    window.octo.github.status().then(setGithub).catch(() => setGithub(null));
    redetectCli();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Model discovery re-runs when the workspace changes (project settings.json
  // can name a different model) and after the API key is saved or cleared.
  useEffect(() => {
    void refreshModels(root);
  }, [root, hasKey, refreshModels]);

  useEffect(() => {
    window.octo.workspace.getRecents().then(setRecents).catch(() => setRecents([]));
    if (root) {
      window.octo.git
        .status(root)
        .then((s) => setBranch(s.isRepo ? s.branch : null))
        .catch(() => setBranch(null));
    } else {
      setBranch(null);
    }
  }, [root]);

  const recheckGithub = async () => {
    setGithub(null);
    setGithub(await window.octo.github.status());
  };

  const savePerms = async (next: Partial<Permissions>) => {
    if (!perms) return;
    const merged = { ...perms, ...next };
    setPerms(merged);
    await window.octo.settings.setPermissions(next);
  };

  const redetectCli = async () => {
    setCli(null);
    const status = await window.octo.cli.detect();
    setCli(status);
  };

  const changeBackend = async (b: Backend) => {
    setBackend(b);
    await window.octo.settings.setBackend(b);
  };

  // The key is stored unchecked, so a wrong one used to surface only on the
  // first run. Model discovery already calls the Anthropic Models API with the
  // stored key — the same call, read here as the verdict on the key.
  const saveKey = async () => {
    if (!keyInput.trim()) return;
    await window.octo.settings.setApiKey(keyInput.trim());
    setKeyInput('');
    setEditing(false);
    setHasKey(true);
    setKeyCheck({ kind: 'checking' });
    await refreshModels(root);
    const d = useModels.getState().discovery;
    if (d?.apiError) setKeyCheck({ kind: 'rejected', message: d.apiError });
    else if (d?.apiChecked) setKeyCheck({ kind: 'accepted' });
    else setKeyCheck({ kind: 'unknown' });
  };

  const clearKey = async () => {
    await window.octo.settings.clearApiKey();
    setHasKey(false);
    setKeyCheck({ kind: 'idle' });
  };

  const changeModel = async (m: string) => {
    setModel(m);
    await window.octo.settings.setModel(m);
  };

  const changeConcurrency = async (n: number) => {
    const clamped = Math.max(1, Math.min(8, Math.floor(n)));
    setMaxConcurrency(clamped);
    await window.octo.settings.setMaxConcurrency(clamped);
  };

  const page = variant === 'page';
  const box = 'rounded-md border border-ink-800 bg-ink-900/60';

  const keyVerdict =
    keyCheck.kind === 'checking' ? (
      <p role="status" className="flex items-center gap-1.5 text-[11px] text-ink-400">
        <Loader2 size={11} className="animate-spin" />{' '}
        {t('Checking the key with Anthropic…', 'Verificando la clave con Anthropic…')}
      </p>
    ) : keyCheck.kind === 'accepted' ? (
      <p role="status" className="flex items-center gap-1.5 text-[11px] text-ok">
        <Check size={12} /> {t('Key accepted.', 'Clave aceptada.')}
      </p>
    ) : keyCheck.kind === 'rejected' ? (
      <p role="alert" className="flex items-start gap-1.5 text-[11px] text-bad leading-snug">
        <AlertCircle size={12} className="mt-px shrink-0" />
        <span>
          {t(
            `Anthropic did not accept this key (${keyCheck.message}). It is stored, but runs will fail until you replace it.`,
            `Anthropic no aceptó esta clave (${keyCheck.message}). Quedó guardada, pero los runs van a fallar hasta que la reemplaces.`
          )}
        </span>
      </p>
    ) : keyCheck.kind === 'unknown' ? (
      <p role="status" className="text-[11px] text-ink-400">
        {t(
          'Saved. The key could not be checked right now.',
          'Guardada. No se pudo verificar la clave en este momento.'
        )}
      </p>
    ) : null;

  const inner = (
    <div className={page ? 'space-y-10' : 'space-y-7'}>
      {show('connection') && (
      <Group
        page={page}
        bare={!!section}
        title={t('Connection', 'Conexión')}
        hint={t('How Octo reaches Claude.', 'Cómo llega Octo a Claude.')}
      >
        <section>
          <Sub>{t('Run Claude through', 'Correr Claude a través de')}</Sub>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <BackendCard
              selected={backend === 'cli'}
              onClick={() => changeBackend('cli')}
              icon={<Terminal size={15} />}
              title={t('Claude on this computer', 'Claude en esta computadora')}
              description={t(
                'Uses the `claude` command you have installed. No extra cost with a Claude Pro or Max plan.',
                'Usa el comando `claude` que tenés instalado. Sin costo extra con un plan Claude Pro o Max.'
              )}
              recommended
            />
            <BackendCard
              selected={backend === 'api'}
              onClick={() => changeBackend('api')}
              icon={<Cloud size={15} />}
              title="Anthropic API"
              description={t(
                'Pay for what you use, through api.anthropic.com. Needs an API key.',
                'Pagás por lo que usás, a través de api.anthropic.com. Necesita una API key.'
              )}
            />
          </div>
          <p className="text-[10.5px] text-ink-500 leading-snug mb-2">
            {backend === 'api'
              ? t(
                  'The API key is set just below.',
                  'La API key se configura acá abajo.'
                )
              : t(
                  'No key needed here. The API key field appears when you choose Anthropic API.',
                  'Acá no hace falta clave. El campo de la API key aparece cuando elegís Anthropic API.'
                )}
          </p>

          {backend === 'cli' && <CliStatusPanel status={cli} onRedetect={redetectCli} />}
        </section>

        {backend === 'api' && (
          <section>
            <Sub icon={<Key size={12} />}>{t('Anthropic API key', 'API key de Anthropic')}</Sub>
            {hasKey && !editing ? (
              <div className={cn(box, 'p-3 space-y-2')}>
                <div className="flex items-center gap-2 text-xs text-ink-100">
                  <Check size={13} className="text-ok" />{' '}
                  {t('A key is stored, encrypted.', 'Hay una clave guardada, cifrada.')}
                </div>
                {keyVerdict}
                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={() => setEditing(true)}
                    className="text-xs px-2 py-1 rounded-md bg-ink-800 hover:bg-ink-700 text-ink-100"
                  >
                    {t('Replace', 'Reemplazar')}
                  </button>
                  <ConfirmButton
                    onConfirm={clearKey}
                    detail={t(
                      'Delete the stored API key? Runs through the Anthropic API stop working until you paste one again.',
                      '¿Borrar la API key guardada? Los runs por la Anthropic API dejan de funcionar hasta que pegues una de nuevo.'
                    )}
                    confirmLabel={t('Yes, delete', 'Sí, borrar')}
                    className="text-xs px-2 py-1 rounded-md text-bad hover:bg-bad/10 flex items-center gap-1"
                  >
                    <Trash2 size={11} /> {t('Delete key', 'Borrar clave')}
                  </ConfirmButton>
                </div>
              </div>
            ) : (
              <div className={cn(box, 'p-3 space-y-2')}>
                <input
                  type="password"
                  placeholder="sk-ant-..."
                  aria-label={t('Anthropic API key', 'API key de Anthropic')}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveKey();
                  }}
                  className="w-full text-xs px-2 py-1.5 rounded-md bg-ink-950 border border-ink-800 focus:border-accent outline-none font-mono"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => void saveKey()}
                    disabled={!keyInput.trim()}
                    className="text-xs px-3 py-1 rounded-md bg-accent text-accent-fg hover:opacity-90 disabled:opacity-40"
                  >
                    {t('Save and check', 'Guardar y verificar')}
                  </button>
                  {editing && (
                    <button
                      onClick={() => setEditing(false)}
                      className="text-xs px-3 py-1 rounded-md text-ink-300 hover:bg-ink-800"
                    >
                      {t('Cancel', 'Cancelar')}
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-ink-500 leading-snug">
                  {t(
                    "Stored encrypted in your system's keychain. Only ever sent to api.anthropic.com.",
                    'Se guarda cifrada en el llavero de tu sistema. Solo se envía a api.anthropic.com.'
                  )}
                </p>
                <button
                  onClick={() => setShowApiKeyHelp((s) => !s)}
                  aria-expanded={showApiKeyHelp}
                  className="text-[10px] text-accent hover:underline mt-1"
                >
                  {showApiKeyHelp
                    ? t('Hide', 'Ocultar')
                    : t('How do I get an API key?', '¿Cómo consigo una API key?')}
                </button>
                {showApiKeyHelp && <ApiKeyHelp />}
              </div>
            )}
          </section>
        )}
      </Group>
      )}

      {show('models') && (
      <Group
        page={page}
        bare={!!section}
        title={t('Models', 'Modelos')}
        hint={t('Which Claude model does the work.', 'Qué modelo de Claude hace el trabajo.')}
      >
        <section>
          <div className="flex items-center gap-1.5 mb-2">
            <Sub icon={<Cpu size={12} />} flush>
              {t('Model', 'Modelo')}
            </Sub>
            <div className="flex-1" />
            <button
              onClick={() => refreshModels(root)}
              title={t('Look for models again', 'Volver a buscar modelos')}
              aria-label={t('Look for models again', 'Volver a buscar modelos')}
              className="p-1 rounded-md text-ink-400 hover:text-ink-100 hover:bg-ink-800/60 transition"
            >
              <RefreshCw size={12} className={cn(modelsLoading && 'animate-spin')} />
            </button>
          </div>

          <ModelSourceNote discovery={discovery} backend={backend} />

          <div className={cn(box, 'p-1')}>
            {available.map((m) => (
              <ModelRow
                key={m.id}
                model={m}
                selected={model === m.id}
                onSelect={() => changeModel(m.id)}
              />
            ))}
            {available.length === 0 && (
              <p className="text-[11px] text-ink-500 px-2 py-2">
                {modelsLoading
                  ? t('Looking for models…', 'Buscando modelos…')
                  : t('No models found.', 'No se encontraron modelos.')}
              </p>
            )}
          </div>
        </section>

        <section>
          <Sub icon={<Cpu size={12} />}>{t('Planning model', 'Modelo para planificar')}</Sub>
          <p className="text-[10.5px] text-ink-500 leading-snug mb-2">
            {t(
              'Optional: a second model for the steps that are mostly thinking — writing Requirements, the Plan and its tasks, and audits. Running tasks and the Assistant always use the model beside this.',
              'Opcional: un segundo modelo para los pasos que son sobre todo pensar — escribir Requirements, el Plan y sus tareas, y las auditorías. Correr tareas y el Assistant usan siempre el modelo de al lado.'
            )}
          </p>
          <div className={cn(box, 'p-1')}>
            <button
              onClick={() => setPlanningModel('')}
              aria-pressed={!planningModel}
              className={cn(
                'w-full flex items-center justify-between text-xs px-2 py-1.5 rounded',
                !planningModel ? 'bg-accent/20 text-ink-50' : 'text-ink-300 hover:bg-ink-800/60'
              )}
            >
              <span>{t('Same as the model', 'El mismo que el modelo')}</span>
              {!planningModel && <Check size={12} className="text-accent" />}
            </button>
            {available.map((m) => (
              <ModelRow
                key={m.id}
                model={m}
                selected={planningModel === m.id}
                onSelect={() => setPlanningModel(m.id)}
              />
            ))}
          </div>
        </section>

        <section>
          <Sub icon={<Cpu size={12} />}>{t('Model for short runs', 'Modelo para runs cortos')}</Sub>
          <p className="text-[10.5px] text-ink-500 leading-snug mb-2">
            {t(
              'For the runs that write one short thing and stop: the completion summary, a pull request description, a ticket draft, the list of open questions. Haiku is faster and costs a fraction; nothing that writes code or a spec document uses it.',
              'Para los runs que escriben una cosa corta y terminan: el resumen de cierre, la descripción de un pull request, el borrador de un ticket, la lista de preguntas abiertas. Haiku es más rápido y cuesta una fracción; nada que escriba código o un documento del spec lo usa.'
            )}
          </p>
          <div className={cn(box, 'p-1')}>
            <button
              onClick={() => setLightModel(LIGHT_DEFAULT)}
              aria-pressed={lightModel === LIGHT_DEFAULT}
              className={cn(
                'w-full flex items-center justify-between text-xs px-2 py-1.5 rounded',
                lightModel === LIGHT_DEFAULT ? 'bg-accent/20 text-ink-50' : 'text-ink-300 hover:bg-ink-800/60'
              )}
            >
              <span>{t('Haiku (default)', 'Haiku (por defecto)')}</span>
              {lightModel === LIGHT_DEFAULT && <Check size={12} className="text-accent" />}
            </button>
            <button
              onClick={() => setLightModel(LIGHT_INHERIT)}
              aria-pressed={lightModel === LIGHT_INHERIT}
              className={cn(
                'w-full flex items-center justify-between text-xs px-2 py-1.5 rounded',
                lightModel === LIGHT_INHERIT ? 'bg-accent/20 text-ink-50' : 'text-ink-300 hover:bg-ink-800/60'
              )}
            >
              <span>{t('Same as the model', 'El mismo que el modelo')}</span>
              {lightModel === LIGHT_INHERIT && <Check size={12} className="text-accent" />}
            </button>
            {available.map((m) => (
              <ModelRow
                key={m.id}
                model={m}
                selected={lightModel === m.id}
                onSelect={() => setLightModel(m.id)}
              />
            ))}
          </div>
        </section>
      </Group>
      )}

      {show('repository') && (
      <Group
        page={page}
        bare={!!section}
        title={t('Repository', 'Repositorio')}
        hint={t(
          'The project Octo works in, and its link to GitHub.',
          'El proyecto en el que trabaja Octo, y su vínculo con GitHub.'
        )}
      >
        <section>
          <Sub icon={<FolderGit2 size={12} />}>{t('Project folder', 'Carpeta del proyecto')}</Sub>
          <div className={cn(box, 'p-3 space-y-2')}>
            {root ? (
              <>
                <div className="flex items-start gap-2">
                  <FolderGit2 size={13} className="text-accent mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ink-50 truncate">
                      {root.split('/').filter(Boolean).pop()}
                    </div>
                    <div className="text-[10px] text-ink-500 font-mono break-all leading-snug">
                      {root}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-ink-400">
                  <GitBranch size={11} className="shrink-0" />
                  {branch ? (
                    <span className="font-mono text-ink-200">{branch}</span>
                  ) : (
                    <span className="text-ink-500">
                      {t('not a git repository', 'no es un repositorio git')}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p className="text-[11px] text-ink-400">
                {t('No project open.', 'No hay un proyecto abierto.')}
              </p>
            )}
            <button
              onClick={pickWorkspace}
              className="w-full text-xs flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-ink-800 hover:bg-ink-700 text-ink-100"
            >
              <FolderOpen size={12} />{' '}
              {root ? t('Open another folder…', 'Abrir otra carpeta…') : t('Open a folder…', 'Abrir una carpeta…')}
            </button>
          </div>

          {root && (
            <div className="mt-3">
              <div className="text-[10px] uppercase tracking-wider text-ink-400 mb-1">
                {t('Repositories in this workspace', 'Repositorios de este workspace')}
              </div>
              <WorkspaceRepos />
            </div>
          )}

          {recents.filter((p) => p !== root).length > 0 && (
            <div className="mt-2">
              <div className="text-[10px] uppercase tracking-wider text-ink-400 mb-1">
                {t('Recent', 'Recientes')}
              </div>
              <div className="rounded-md border border-ink-800 bg-ink-900/40 p-1 space-y-0.5">
                {recents
                  .filter((p) => p !== root)
                  .slice(0, 6)
                  .map((p) => (
                    <button
                      key={p}
                      onClick={() => openWorkspace(p)}
                      title={p}
                      className="w-full flex items-center gap-2 text-left text-xs px-2 py-1 rounded text-ink-300 hover:bg-ink-800/60"
                    >
                      <FolderGit2 size={11} className="text-ink-500 shrink-0" />
                      <span className="truncate">{p.split('/').filter(Boolean).pop()}</span>
                      <span className="text-[9px] text-ink-600 font-mono truncate ml-auto">
                        {p.split('/').filter(Boolean).slice(-2, -1)[0] ?? ''}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </section>

        <section>
          <Sub icon={<Github size={12} />}>GitHub</Sub>
          <div className={cn(box, 'p-3 space-y-2')}>
            {!github ? (
              <div className="flex items-center gap-2 text-xs text-ink-400">
                <Loader2 size={12} className="animate-spin" />{' '}
                {t('Checking the GitHub CLI…', 'Revisando la CLI de GitHub…')}
              </div>
            ) : github.loggedIn ? (
              <div className="flex items-center gap-2 text-xs text-ok">
                <Check size={13} /> {t('Connected through', 'Conectado a través de')}{' '}
                <code className="text-ink-200">gh</code>
                {github.login && (
                  <span className="text-ink-300">
                    {t('as', 'como')} @{github.login}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-start gap-2 text-xs text-bad">
                <AlertCircle size={13} className="mt-0.5 shrink-0" />
                <span>
                  {github.installed
                    ? t('The GitHub CLI is not signed in.', 'La CLI de GitHub no tiene sesión iniciada.')
                    : t('The GitHub CLI (gh) is not installed.', 'La CLI de GitHub (gh) no está instalada.')}
                </span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                onClick={recheckGithub}
                className="text-xs px-2 py-1 rounded-md bg-ink-800 hover:bg-ink-700 text-ink-100"
              >
                {t('Check again', 'Volver a revisar')}
              </button>
            </div>
            <p className="text-[10px] text-ink-500 leading-snug">
              {t(
                'PRs and reviews go through the `gh` command on this computer, as the account it is signed in to — Octo stores no GitHub token.',
                'Los PRs y las reviews pasan por el comando `gh` de esta computadora, con la cuenta que tenga iniciada — Octo no guarda ningún token de GitHub.'
              )}{' '}
              {github && !github.loggedIn && (
                <>
                  {github.installed
                    ? t('Run', 'Corré')
                    : t('Install it from cli.github.com, then run', 'Instalala desde cli.github.com y después corré')}{' '}
                  <code className="text-ink-300">gh auth login</code>{' '}
                  {t('in a terminal.', 'en una terminal.')}
                </>
              )}
            </p>
          </div>
        </section>
      </Group>
      )}

      {show('advanced') && (
      <Group
        page={page}
        bare={!!section}
        title={t('Advanced', 'Avanzado')}
        hint={t(
          'How much Claude may do on its own. The defaults are fine to start with.',
          'Cuánto puede hacer Claude por su cuenta. Los valores por defecto están bien para empezar.'
        )}
      >
        <section>
          <Sub icon={<Users size={12} />}>
            {t('Agents working at once', 'Agents trabajando a la vez')}
          </Sub>
          <div className={cn(box, 'p-3 flex items-center gap-3')}>
            <p className="flex-1 min-w-0 text-[10.5px] text-ink-400 leading-snug">
              {t(
                'How many tasks may run at the same time when a wave has several. More is faster and uses more of your plan at once. Also in the Runs tab of the panel.',
                'Cuántas tareas pueden correr al mismo tiempo cuando una wave tiene varias. Más es más rápido y gasta más de tu plan a la vez. También está en la pestaña Runs del panel.'
              )}
            </p>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => void changeConcurrency(maxConcurrency - 1)}
                disabled={maxConcurrency <= 1}
                aria-label={t('One fewer', 'Uno menos')}
                className="w-6 h-6 grid place-items-center rounded-md bg-ink-800 text-ink-100 hover:bg-ink-700 disabled:opacity-30"
              >
                <Minus size={12} />
              </button>
              <span
                aria-live="polite"
                className="w-6 text-center text-xs font-mono tabular-nums text-ink-50"
              >
                {maxConcurrency}
              </span>
              <button
                onClick={() => void changeConcurrency(maxConcurrency + 1)}
                disabled={maxConcurrency >= 8}
                aria-label={t('One more', 'Uno más')}
                className="w-6 h-6 grid place-items-center rounded-md bg-ink-800 text-ink-100 hover:bg-ink-700 disabled:opacity-30"
              >
                <Plus size={12} />
              </button>
            </div>
          </div>
        </section>

        {backend === 'cli' && perms && (
          <section>
            <Sub icon={<Shield size={12} />}>{t('What Claude may do', 'Qué puede hacer Claude')}</Sub>
            <div className={cn(box, 'p-3 space-y-3')}>
              <ToggleRow
                icon={<FileEdit size={13} />}
                title={t('Edit and write files', 'Editar y escribir archivos')}
                description={t(
                  'Needed for Claude to write spec documents and code itself. Only inside the project folder.',
                  'Hace falta para que Claude escriba los documentos del spec y el código. Solo dentro de la carpeta del proyecto.'
                )}
                enabled={perms.permissionMode !== 'default'}
                onToggle={(v) => savePerms({ permissionMode: v ? 'acceptEdits' : 'default' })}
              />
              <ToggleRow
                icon={<TerminalSquare size={13} />}
                title={t('Run shell commands', 'Correr comandos de shell')}
                description={t(
                  'Lets Claude run commands such as tests or installs. Off unless you turn it on — a command can change anything your user can.',
                  'Deja que Claude corra comandos como tests o instalaciones. Apagado salvo que lo enciendas — un comando puede cambiar todo lo que puede tu usuario.'
                )}
                enabled={perms.allowBash}
                onToggle={(v) => savePerms({ allowBash: v })}
                tone="warn"
              />
              <ToggleRow
                icon={<TerminalSquare size={13} />}
                title={t('Load my MCP servers in runs', 'Cargar mis servidores MCP en los runs')}
                description={t(
                  'Off by default: every connected server adds its tool definitions to every run, used or not. Turn it on if your tasks need one — a database, a browser.',
                  'Apagado por defecto: cada servidor conectado suma las definiciones de sus herramientas a cada run, se usen o no. Encendelo si tus tareas necesitan alguno — una base de datos, un navegador.'
                )}
                enabled={perms.runMcp}
                onToggle={(v) => savePerms({ runMcp: v })}
              />
              <div>
                <div
                  className="text-[10px] uppercase tracking-wider text-ink-400 mb-1"
                  title={t(
                    'The tools Claude can use in a run, by their names in Claude Code',
                    'Las herramientas que Claude puede usar en un run, con sus nombres en Claude Code'
                  )}
                >
                  {t('Tools Claude may use', 'Herramientas que Claude puede usar')}
                </div>
                <div className="flex flex-wrap gap-1">
                  {perms.allowedTools.map((tool) => (
                    <span
                      key={tool}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-ink-800 text-ink-200"
                    >
                      {tool}
                    </span>
                  ))}
                  {perms.allowBash && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-warn/20 text-warn">
                      Bash
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        <section>
          <Sub icon={<TicketIcon size={12} />}>Trackers</Sub>
          <p className="text-[11px] text-ink-400 leading-snug">
            {t(
              'Jira and other trackers are connected in',
              'Jira y otros trackers se conectan en'
            )}{' '}
            <button onClick={() => openLibrary('tickets')} className="text-accent hover:underline">
              Library › Tickets
            </button>
            .
          </p>
        </section>
      </Group>
      )}

      {show('voice') && (
      <Group
        page={page}
        bare={!!section}
        title={t('Voice', 'Voz')}
        hint={t(
          'Voice mode (⌘⇧V): what it needs to hear you, and how it answers.',
          'Modo voz (⌘⇧V): qué necesita para escucharte y cómo responde.'
        )}
      >
        <VoiceSettings box={box} />
      </Group>
      )}

      {show('danger') && root && <DangerZone root={root} />}
      {section === 'danger' && !root && (
        <p className="text-[12px] text-ink-400">
          {t('Open a project folder first: this section deletes that project\'s specs and run history.', 'Abrí primero una carpeta de proyecto: esta sección borra los specs y el historial de runs de ese proyecto.')}
        </p>
      )}

      {!section && (
      <section className="text-[10px] text-ink-500 leading-relaxed border-t border-ink-800 pt-3">
        <p className="mb-1">
          {t('Specs live in', 'Los specs viven en')} <code className="text-ink-300">.octo/specs/</code>.
        </p>
        <p>
          {t('Agents and skills are read from', 'Los agents y skills se leen de')}{' '}
          <code className="text-ink-300">.claude/agents/</code> {t('and', 'y')}{' '}
          <code className="text-ink-300">.claude/skills/</code>{' '}
          {t(
            '— the same places Claude Code uses, so what you already have works as it is.',
            '— los mismos lugares que usa Claude Code, así que lo que ya tenés funciona tal cual.'
          )}
        </p>
      </section>
      )}
    </div>
  );

  if (section) return inner;

  if (page) {
    return (
      <div className="h-full overflow-y-auto bg-ink-950">
        <div className="k-wide py-8">
          <div className="flex items-center gap-3 mb-7">
            <div className="w-10 h-10 grid place-items-center rounded-xl bg-accent/12 text-accent shrink-0">
              <SettingsIcon size={19} />
            </div>
            <div>
              <h1 className="font-display text-[24px] font-bold text-ink-50 leading-tight">
                {t('Settings', 'Ajustes')}
              </h1>
              <p className="font-mono text-[11px] text-faint">
                {t(
                  'connection · models · repository · advanced',
                  'conexión · modelos · repositorio · avanzado'
                )}
              </p>
            </div>
          </div>
          {inner}
        </div>
      </div>
    );
  }

  return (
    <>
      <SidebarHeader title={t('Settings', 'Ajustes')} />
      <div className="flex-1 overflow-y-auto p-3">{inner}</div>
    </>
  );
}

type KeyCheck =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'accepted' }
  | { kind: 'unknown' }
  | { kind: 'rejected'; message: string };

/**
 * One of the four groups the page promises in its subtitle. As a page its
 * sections sit side by side in an auto-fitting grid — a settings form stretched
 * across an ultrawide window is unreadable, and one narrow column wastes it.
 */
function Group({
  title,
  hint,
  page,
  bare,
  children,
}: {
  title: string;
  hint: string;
  page: boolean;
  /** no heading: the page around it already names the section */
  bare?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      {!bare && (
        <>
          <h2 className="font-display text-[16px] font-bold text-ink-50 leading-tight">{title}</h2>
          <p className="text-[11.5px] text-faint mb-3.5">{hint}</p>
        </>
      )}
      <div
        className={
          page
            ? 'grid gap-5 items-start [grid-template-columns:repeat(auto-fill,minmax(min(100%,400px),1fr))]'
            : 'space-y-5'
        }
      >
        {children}
      </div>
    </section>
  );
}

function Sub({
  icon,
  flush,
  children,
}: {
  icon?: React.ReactNode;
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <h3
      className={cn(
        'flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-ink-300 font-semibold',
        !flush && 'mb-2'
      )}
    >
      {icon}
      {children}
    </h3>
  );
}

/** Chip that says *how* Octo knows about a model — never implies more. */
function SourceChip({ source }: { source: ModelInfo['source'] }) {
  const t = useT();
  const meta = {
    api: {
      label: t('your account', 'tu cuenta'),
      cls: 'bg-good/15 text-ok',
      title: t(
        'Anthropic lists this model for your stored key.',
        'Anthropic lista este modelo para tu clave guardada.'
      ),
    },
    'cli-config': {
      label: t('your Claude Code', 'tu Claude Code'),
      cls: 'bg-accent/15 text-accent',
      title: t(
        'Named in the Claude Code settings on this computer.',
        'Nombrado en los ajustes de Claude Code de esta computadora.'
      ),
    },
    catalog: {
      label: t('not verified', 'sin verificar'),
      cls: 'bg-ink-700/70 text-ink-300',
      title: t(
        'A model Octo knows about. Whether your account can use it has not been checked.',
        'Un modelo que Octo conoce. No se verificó si tu cuenta puede usarlo.'
      ),
    },
  }[source];
  return (
    <span
      title={meta.title}
      className={cn('text-[9px] font-mono px-1.5 py-0.5 rounded uppercase tracking-wide shrink-0', meta.cls)}
    >
      {meta.label}
    </span>
  );
}

function ModelRow({
  model,
  selected,
  onSelect,
}: {
  model: ModelInfo;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const detail =
    model.price ??
    (model.contextWindow
      ? t(
          `${Math.round(model.contextWindow / 1000)}K context`,
          `${Math.round(model.contextWindow / 1000)}K de contexto`
        )
      : null);
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      title={
        model.configuredIn
          ? t(`Set in ${model.configuredIn}`, `Configurado en ${model.configuredIn}`)
          : model.id
      }
      className={cn(
        'w-full flex items-center gap-2 text-xs px-2 py-1.5 rounded text-left',
        selected ? 'bg-accent/20 text-ink-50' : 'text-ink-300 hover:bg-ink-800/60'
      )}
    >
      <span className="flex-1 min-w-0 truncate">
        {model.label}
        {detail && <span className="text-ink-500"> · {detail}</span>}
      </span>
      <SourceChip source={model.source} />
      {selected && <Check size={12} className="text-accent shrink-0" />}
    </button>
  );
}

/** Explains which discovery sources actually answered. */
function ModelSourceNote({
  discovery,
  backend,
}: {
  discovery: ReturnType<typeof useModels.getState>['discovery'];
  backend: Backend;
}) {
  const t = useT();
  if (!discovery) return null;

  if (discovery.apiError) {
    return (
      <p className="text-[10px] text-warn leading-snug mb-2 flex items-start gap-1.5">
        <AlertCircle size={11} className="mt-0.5 shrink-0" />
        <span>
          {t(
            `Anthropic could not be asked which models your key reaches (${discovery.apiError}). Showing the models Octo knows about.`,
            `No se le pudo preguntar a Anthropic qué modelos alcanza tu clave (${discovery.apiError}). Se muestran los modelos que Octo conoce.`
          )}
        </span>
      </p>
    );
  }

  if (discovery.apiChecked) {
    return (
      <p className="text-[10px] text-ink-500 leading-snug mb-2">
        {t(
          'Checked with Anthropic using your stored key. Models marked "not verified" are ones Octo knows about but has not confirmed your account can use.',
          'Verificado con Anthropic usando tu clave guardada. Los modelos marcados "sin verificar" son los que Octo conoce pero no confirmó que tu cuenta pueda usar.'
        )}
      </p>
    );
  }

  return (
    <p className="text-[10px] text-ink-500 leading-snug mb-2">
      {backend === 'cli'
        ? t(
            'From the Claude Code settings on this computer, plus the models Octo knows about. Claude Code cannot list models without starting a paid run, so only an API key can confirm the full list for your account.',
            'De los ajustes de Claude Code de esta computadora, más los modelos que Octo conoce. Claude Code no puede listar modelos sin arrancar un run pago, así que solo una API key puede confirmar la lista completa para tu cuenta.'
          )
        : t(
            'Add an API key to list the models your account can really use.',
            'Sumá una API key para listar los modelos que tu cuenta puede usar de verdad.'
          )}
    </p>
  );
}

function BackendCard({
  selected,
  onClick,
  icon,
  title,
  description,
  recommended,
}: {
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
  recommended?: boolean;
}) {
  const t = useT();
  return (
    <button
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'text-left p-2.5 rounded-lg border transition',
        selected
          ? 'border-accent bg-accent/10'
          : 'border-ink-800 bg-ink-900/40 hover:border-ink-700'
      )}
    >
      <div className="flex items-center gap-1.5 mb-1">
        <span className={selected ? 'text-accent' : 'text-ink-300'}>{icon}</span>
        <span className="text-xs font-medium text-ink-50">{title}</span>
        {recommended && (
          <span className="text-[9px] uppercase tracking-wider text-accent bg-accent/15 px-1 py-0.5 rounded ml-auto">
            {t('Recommended', 'Recomendado')}
          </span>
        )}
      </div>
      <div className="text-[10px] text-ink-400 leading-snug">{description}</div>
    </button>
  );
}

/**
 * Danger zone — start clean.
 *
 * Wipes only what the SDD loop produces: the spec folders on disk (`.octo/specs`
 * plus anything left in a pre-rename `.kraken/specs`) and the mirrored rows in
 * the history DB. Settings, secrets, agents, skills, hooks and steering survive,
 * because losing those is losing your setup, not your clutter.
 *
 * Two locks before anything is deleted: no run may be in flight (the main
 * process refuses too), and the user has to type RESET.
 */
function DangerZone({ root }: { root: string }) {
  const [usage, setUsage] = useState<DataUsage | null>(null);
  const [wipeSpecs, setWipeSpecs] = useState(true);
  const [wipeHistory, setWipeHistory] = useState(true);
  const [allWorkspaces, setAllWorkspaces] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<DataResetReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = useT();

  const refreshAll = useWorkspace((s) => s.refreshAll);
  const clearLog = useOrchestrator((s) => s.clearLog);
  const closeSpec = useUi((s) => s.closeSpec);
  const running = useOrchestrator((s) =>
    Object.values(s.runs).filter((r) => r.status === 'running' || r.status === 'queued').length
  );

  const loadUsage = () => {
    window.octo.data
      .usage(root)
      .then(setUsage)
      .catch(() => setUsage(null));
  };
  useEffect(loadUsage, [root]);

  const scoped = allWorkspaces ? usage?.all : usage?.workspace;
  const nothingSelected = !wipeSpecs && !wipeHistory;
  const armed = confirm.trim().toUpperCase() === 'RESET' && !nothingSelected && !running && !busy;

  const run = async () => {
    if (!armed) return;
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const r = await window.octo.data.reset(root, {
        specs: wipeSpecs,
        history: wipeHistory,
        historyScope: allWorkspaces ? 'all' : 'workspace',
      });
      setReport(r);
      setConfirm('');
      closeSpec();
      clearLog();
      await refreshAll();
      loadUsage();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h3 className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-bad font-semibold mb-2">
        <AlertTriangle size={12} /> {t('Danger zone', 'Zona de peligro')}
      </h3>
      <div className="rounded-md border border-bad/30 bg-bad/[0.05] p-3 space-y-3">
        <p className="text-[10.5px] text-ink-300 leading-snug">
          {t(
            'Start clean: delete the specs on disk and the history of runs. Your settings, API key, agents, skills, hooks and steering are not touched.',
            'Empezar de cero: borra los specs en disco y el historial de runs. Tus ajustes, API key, agents, skills, hooks y steering no se tocan.'
          )}
        </p>

        <div className="space-y-2.5">
          <ToggleRow
            icon={<FileText size={13} />}
            title={t('Spec files', 'Archivos de specs')}
            description={
              usage
                ? t(
                    `${usage.specsOnDisk} spec folder(s) under .octo/specs${
                      usage.legacySpecsOnDisk
                        ? ` + ${usage.legacySpecsOnDisk} left in .kraken/specs`
                        : ''
                    } — deleted from disk, permanently.`,
                    `${usage.specsOnDisk} carpeta(s) de spec en .octo/specs${
                      usage.legacySpecsOnDisk
                        ? ` + ${usage.legacySpecsOnDisk} que quedaron en .kraken/specs`
                        : ''
                    } — se borran del disco, para siempre.`
                  )
                : t(
                    'Every spec folder under .octo/specs — deleted from disk, permanently.',
                    'Todas las carpetas de spec en .octo/specs — se borran del disco, para siempre.'
                  )
            }
            enabled={wipeSpecs}
            onToggle={setWipeSpecs}
            tone="warn"
          />
          <ToggleRow
            icon={<Database size={13} />}
            title={t('Run history', 'Historial de runs')}
            description={
              scoped
                ? t(
                    `${scoped.runs} run(s), ${scoped.specEvents} phase change(s), ${scoped.hookRuns} hook run(s), ${scoped.runFiles} record(s) of files written, ${scoped.errors} error(s).`,
                    `${scoped.runs} run(s), ${scoped.specEvents} cambio(s) de fase, ${scoped.hookRuns} run(s) de hooks, ${scoped.runFiles} registro(s) de archivos escritos, ${scoped.errors} error(es).`
                  )
                : t(
                    'Runs, phase changes, hook runs, records of files written, and errors.',
                    'Runs, cambios de fase, runs de hooks, registros de archivos escritos, y errores.'
                  )
            }
            enabled={wipeHistory}
            onToggle={setWipeHistory}
            tone="warn"
          />
          {wipeHistory && (
            <div className="flex items-center gap-2 pl-[21px]">
              <button
                onClick={() => setAllWorkspaces(false)}
                aria-pressed={!allWorkspaces}
                className={cn(
                  'text-[10px] px-2 py-1 rounded-md border transition',
                  !allWorkspaces
                    ? 'border-warn/50 bg-warn/10 text-warn'
                    : 'border-ink-800 text-ink-400 hover:text-ink-200'
                )}
              >
                {t('This project', 'Este proyecto')}
              </button>
              <button
                onClick={() => setAllWorkspaces(true)}
                aria-pressed={allWorkspaces}
                className={cn(
                  'text-[10px] px-2 py-1 rounded-md border transition',
                  allWorkspaces
                    ? 'border-bad/50 bg-bad/10 text-bad'
                    : 'border-ink-800 text-ink-400 hover:text-ink-200'
                )}
              >
                {t(
                  `Every project (${usage?.all.runs ?? '—'} runs)`,
                  `Todos los proyectos (${usage?.all.runs ?? '—'} runs)`
                )}
              </button>
            </div>
          )}
        </div>

        {running > 0 ? (
          <p className="text-[10px] text-warn leading-snug flex items-start gap-1.5">
            <AlertCircle size={11} className="mt-px shrink-0" />
            {t(
              `${running} run(s) still going — stop them in the Runs tab of the panel first.`,
              `${running} run(s) todavía en curso — primero frenalos en la pestaña Runs del panel.`
            )}
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={t('Type RESET to confirm', 'Escribí RESET para confirmar')}
              aria-label={t('Type RESET to confirm', 'Escribí RESET para confirmar')}
              disabled={nothingSelected}
              className="flex-1 text-xs px-2 py-1.5 rounded-md bg-ink-950 border border-ink-800 focus:border-bad outline-none font-mono disabled:opacity-40"
            />
            <button
              onClick={run}
              disabled={!armed}
              className="text-xs px-3 py-1.5 rounded-md bg-bad/90 text-white font-semibold hover:bg-bad disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {busy ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
              {t('Delete permanently', 'Borrar para siempre')}
            </button>
          </div>
        )}

        {error && (
          <p className="text-[10px] text-bad leading-snug flex items-start gap-1.5">
            <AlertCircle size={11} className="mt-px shrink-0" /> {error}
          </p>
        )}
        {report && (
          <p className="text-[10px] text-ok leading-snug flex items-start gap-1.5">
            <Check size={11} className="mt-px shrink-0" />
            {(() => {
              const folders = report.specsDeleted + report.legacySpecsDeleted;
              const rows = report.history
                ? report.history.runs +
                  report.history.specEvents +
                  report.history.hookRuns +
                  report.history.runFiles +
                  report.history.errors +
                  report.history.specs
                : null;
              return rows === null
                ? t(
                    `Removed ${folders} spec folder(s). Clean slate.`,
                    `Se borraron ${folders} carpeta(s) de spec. Empezás de cero.`
                  )
                : t(
                    `Removed ${folders} spec folder(s) and ${rows} history record(s). Clean slate.`,
                    `Se borraron ${folders} carpeta(s) de spec y ${rows} registro(s) del historial. Empezás de cero.`
                  );
            })()}
          </p>
        )}
      </div>
    </section>
  );
}

function ToggleRow({
  icon,
  title,
  description,
  enabled,
  onToggle,
  tone,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  tone?: 'warn';
}) {
  return (
    <div className="flex items-start gap-2">
      <span className={cn('mt-0.5', tone === 'warn' ? 'text-warn' : 'text-accent')}>{icon}</span>
      <Switch
        className="flex-1 min-w-0"
        placement="end"
        size="sm"
        label={title}
        description={description}
        checked={enabled}
        onChange={(e) => onToggle(e.target.checked)}
      />
    </div>
  );
}

function CliStatusPanel({
  status,
  onRedetect,
}: {
  status: CliStatus | null;
  onRedetect: () => void;
}) {
  const t = useT();
  if (status === null) {
    return (
      <div className="rounded-md border border-ink-800 bg-ink-900/60 p-3 text-xs text-ink-400">
        {t('Looking for claude…', 'Buscando claude…')}
      </div>
    );
  }

  if (status.found) {
    return (
      <div className="rounded-md border border-ink-800 bg-ink-900/60 p-3 space-y-2">
        <div className="flex items-center gap-2 text-xs text-ok">
          <Check size={13} /> {t('Claude CLI found', 'Se encontró la CLI de Claude')}
        </div>
        <div className="text-[10px] text-ink-400 font-mono break-all">
          {status.binary}
          {status.version && (
            <>
              <br />
              <span className="text-ink-500">{status.version}</span>
            </>
          )}
        </div>
        <button
          onClick={onRedetect}
          className="text-[10px] text-accent hover:underline flex items-center gap-1"
        >
          <RefreshCw size={10} /> {t('Look again', 'Buscar de nuevo')}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-warn/30 bg-warn/5 p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs text-warn">
        <AlertCircle size={13} /> {t('Claude CLI not found', 'No se encontró la CLI de Claude')}
      </div>
      <p className="text-[10px] text-ink-300 leading-relaxed">
        {t('Install it with npm, then run', 'Instalala con npm y después corré')}{' '}
        <code className="text-ink-100 bg-ink-800 px-1 rounded">claude</code>{' '}
        {t('once to sign in:', 'una vez para iniciar sesión:')}
      </p>
      <pre className="text-[10px] font-mono bg-ink-950 border border-ink-800 rounded p-2 leading-relaxed overflow-x-auto">
{`npm install -g @anthropic-ai/claude-code
claude  # log in interactively`}
      </pre>
      <p className="text-[10px] text-ink-500 leading-relaxed">
        {t(
          'Or choose Anthropic API above. After installing, press Look again.',
          'O elegí Anthropic API arriba. Después de instalar, apretá Buscar de nuevo.'
        )}
      </p>
      <button
        onClick={onRedetect}
        className="text-[10px] text-accent hover:underline flex items-center gap-1"
      >
        <RefreshCw size={10} /> {t('Look again', 'Buscar de nuevo')}
      </button>
    </div>
  );
}

function ApiKeyHelp() {
  const t = useT();
  return (
    <div className="text-[10px] text-ink-300 leading-relaxed bg-ink-950/60 border border-ink-800 rounded-md p-2.5 space-y-2 mt-2">
      <ol className="list-decimal ml-4 space-y-1">
        <li>
          {t('Open', 'Abrí')}{' '}
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline inline-flex items-center gap-0.5"
          >
            console.anthropic.com/settings/keys <ExternalLink size={9} />
          </a>
          .
        </li>
        <li>{t('Sign in or create an account.', 'Iniciá sesión o creá una cuenta.')}</li>
        <li>
          {t('Click', 'Hacé clic en')} <b>Create Key</b>
          {t(', give it a name, and copy the', ', ponele un nombre y copiá el valor')}{' '}
          <code className="text-ink-100 bg-ink-800 px-1 rounded">sk-ant-…</code>
          {t(' value.', '.')}
        </li>
        <li>
          {t(
            "Paste it above. It is stored encrypted in your system's keychain and only leaves this computer to call Claude.",
            'Pegalo arriba. Se guarda cifrado en el llavero de tu sistema y solo sale de esta computadora para llamar a Claude.'
          )}
        </li>
      </ol>
      <p className="text-ink-500">
        {t(
          'Anthropic charges for what you use. For most people, Claude on this computer costs less.',
          'Anthropic cobra por lo que usás. Para la mayoría, Claude en esta computadora sale menos.'
        )}
      </p>
    </div>
  );
}
