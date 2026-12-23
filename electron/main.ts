import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  dialog,
  shell,
  safeStorage,
  screen,
  session,
  systemPreferences,
} from 'electron';
import { detectVoiceEngine, findVoiceModel, transcribeWav } from './voice.js';
import { JarvisSpeech, detectJarvis } from './voiceSpeech.js';
import { DEFAULT_LOCAL_VOICE, LOCAL_VOICES } from './shared/voices.js';
import { fileURLToPath } from 'node:url';
import { IMPLICIT_REPO_ID, isMultiRepo, repoById, repoForPath, resolveForRepo, specRepoPatch } from './shared/repos.js';
import {
  addWorkspaceRepo,
  detectRepos,
  listWorkspaceRepos,
  removeWorkspaceRepo,
  setWorkspaceRepoRole,
} from './workspaceRepos.js';
import path from 'node:path';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import Anthropic from '@anthropic-ai/sdk';
import Store from 'electron-store';
import matter from 'gray-matter';
import {
  gitStatus,
  gitCreateBranch,
  gitCommitPush,
  gitPushCurrent,
  gitListBranches,
  gitCheckoutBranch,
  gitPull,
  gitPullFastForward,
  gitFetch,
  gitListChanges,
  gitFileDiff,
  gitRevertHunk,
  gitCheckpointCreate,
  gitCheckpointInfo,
  gitCheckpointRestore,
  gitSearch,
  gitStage,
  gitUnstage,
  gitStageAll,
  gitUnstageAll,
  gitBranchSummary,
  gitBranchDiff,
  gitPrCheckout,
  gitPrCheckoutPrune,
} from './git.js';
import {
  resolveRepo,
  ghAuthStatus,
  setGhEnv,
  ghDefaultBranch,
  ghListPullRequests,
  ghCreatePullRequest,
  ghMergePullRequest,
  ghEditPullRequestBody,
  ghListBranches,
  ghGetPullRequest,
  ghPullRequestFiles,
  ghCreateReview,
} from './github.js';
import { TerminalManager } from './terminal.js';
import {
  ASK_TOOL,
  ASK_TOOL_SPEC,
  parseQuestions,
  questionsMarkdown,
  QuestionQueue,
} from './runQuestions.js';
import { buildContextInventory } from './contextInventory.js';
import {
  initDb,
  upsertSpec,
  deleteSpec,
  clearHistory,
  historyCounts,
  recordSpecEvent,
  listSpecEvents,
  beginRun,
  updateRunCommand,
  updateRunResolvedModel,
  updateRunUsage,
  listRunUsage,
  taskFilesSinceHook,
  recordRunFile,
  listRunFiles,
  runFileCounts,
  listSpecFiles,
  listFileAuthors,
  listFilesWrittenSince,
  appendRunResponse,
  finishRun,
  listRuns,
  getRun,
  recordError,
  listErrors,
  getStats,
  specRunStats,
  recordHookRun,
  listHookRuns,
} from './db.js';
import type {
  McpCallResult,
  TicketAction,
  TicketProviderConfig,
  TicketSummary,
  AgentMeta,
  DataResetOptions,
  DataResetReport,
  DataUsage,
  DirEntry,
  FleetSnapshot,
  SkillMeta,
  SpecMeta,
  SpecFlowPatch,
  SpecVersionedFile,
  SpecDocVersion,
  SpecKind,
  SpecPhase,
  SteeringFile,
  SpecRepoState,
  CheckpointRestore,
  ClaudeStreamPayload,
  WorkspaceRepo,
  SteeringInclusion,
  SteeringWriteInput,
  HookConfig,
  HookTrigger,
  HookFireContext,
  HookFireEvent,
  McpServerMeta,
  ModelDiscovery,
  ModelInfo,
  SeedReport,
  StreamChannel,
  ClaudeStreamEvent,
  RunAnswers,
  TerminalCreateOpts,
  VoiceLanguage,
  VoiceSettings,
  VoiceStatus,
  VoiceTranscript,
  TerminalProfile,
  SpecReviewStamp,
  PrReviewComment,
} from './shared/types.js';
import { tasksDocFromPlan } from './shared/planTasks.js';
import { tasksBasis } from './shared/docBasis.js';
import { emptyReport, seedDefaultFile, type SeedLedger } from './seedDefaults.js';
import { McpAuthRequired, McpError, mcpCallTool, mcpListTools } from './mcpClient.js';
import { JIRA_TOOLS, JIRA_TRANSITIONS_TOOL } from './shared/jira.js';
import {
  needsRefresh,
  refresh as refreshOAuth,
  signIn as signInOAuth,
  type OAuthRecord,
} from './mcpAuth.js';
import {
  alreadyApplied,
  discoverToolMap,
  isDoneStatus,
  missingConfig,
  normalizeScopes,
  normalizeTicketList,
  planTicketActions,
  planTicketCreate,
  type TicketDraft,
  parseTicketRef,
  searchArgs,
  type FoundPlan,
  planFromSubtask,
  planInTicket,
  planSubtaskRef,
  ticketDetail,
  ticketReadArgs,
  ticketRefArgs,
  ticketSeed,
  normalizeTransitions,
  type TicketHints,
  type TicketEvent,
} from './tickets.js';
import {
  LIBRARY_VERSION,
  defaultAgentsLibrary,
  defaultHooksLibrary,
  defaultSkillsLibrary,
  defaultSteeringLibrary,
} from './defaultLibrary.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Name the app early so userData (DB, settings) lives in an Octo-named folder
// rather than the default "Electron" directory.
app.setName('Octo');
// `OCTO_USER_DATA` points a run at a different folder — a driver or a second
// instance that must not read or write the real history DB and settings.
// (Chromium's `--user-data-dir` is not enough: the `setPath` below wins.)
const userDataOverride = process.env.OCTO_USER_DATA?.trim();
const userDataDir = userDataOverride || path.join(app.getPath('appData'), 'Octo');
// The app was called Kraken until August 2026. That folder holds the history DB
// and every electron-store setting, so carry it over rather than making a rename
// look like a factory reset. One-shot: only when Octo's folder doesn't exist yet.
const legacyUserDataDir = path.join(app.getPath('appData'), 'Kraken');
if (!userDataOverride && !existsSync(userDataDir) && existsSync(legacyUserDataDir)) {
  try {
    renameSync(legacyUserDataDir, userDataDir);
  } catch {
    // Locked or partially copied — a fresh folder is a worse outcome than a
    // crash here would be, so carry on with an empty one.
  }
}
app.setPath('userData', userDataDir);

type Backend = 'cli' | 'api';
type PermissionMode = 'default' | 'acceptEdits' | 'bypassPermissions';

const DEFAULT_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep'];
const BASH_TOOL = 'Bash';

interface StoreSchema {
  apiKeyEncrypted?: string;
  /** Legacy: GitHub now goes through the local `gh` CLI; this is no longer read. */
  githubTokenEncrypted?: string;
  lastWorkspace?: string;
  model?: string;
  recentWorkspaces?: string[];
  backend?: Backend;
  allowedTools?: string[];
  /**
   * Whether a run loads the user's MCP servers. Off by default: Octo's own
   * prompts never call one, and their tool definitions are paid for on every
   * run whether or not anything uses them.
   */
  runMcp?: boolean;
  permissionMode?: PermissionMode;
  allowBash?: boolean;
  maxConcurrency?: number;
  /** Pinned manual-steering doc names, keyed by workspace path. Force-included in every run. */
  steeringPins?: Record<string, string[]>;
  /**
   * Hash of the bundled default Octo last wrote to a given absolute path. A file
   * that still matches is untouched, so seeding may upgrade it in place; see
   * `seedDefaults.ts`.
   */
  seededDefaults?: Record<string, string>;
  /**
   * `LIBRARY_VERSION` at the last on-open upgrade pass, per workspace root. When
   * it matches, opening the workspace skips the scan entirely — the pass runs
   * unattended on every boot, so it has to cost nothing in the common case.
   */
  seededLibraryVersion?: Record<string, number>;
  /** Tracker providers per workspace — which MCP server, and its tool mapping. */
  ticketProviders?: Record<string, TicketProviderConfig[]>;
  /**
   * Manually-entered credentials for remote MCP servers, encrypted, keyed by
   * server name. The value is an `Authorization` header value: a bare token is
   * sent as Bearer, and one that names its own scheme is sent as-is.
   */
  mcpTokensEncrypted?: Record<string, string>;
  /**
   * OAuth records, encrypted, keyed by server name. Kept apart from
   * `mcpTokensEncrypted` on purpose — that slot is handed straight to the
   * `Authorization` header, so JSON in it would be sent as a bearer token.
   */
  mcpOAuthEncrypted?: Record<string, string>;
  /** Voice mode: the local model, the language and whether replies are spoken. */
  voice?: Partial<VoiceSettings>;
}

const store = new Store<StoreSchema>({
  defaults: {
    model: 'claude-opus-4-7',
    recentWorkspaces: [],
    backend: 'cli',
    allowedTools: DEFAULT_TOOLS,
    permissionMode: 'acceptEdits',
    allowBash: false,
    runMcp: false,
    maxConcurrency: 2,
  },
});

/**
 * The seeding ledger, backed by electron-store: what Octo last wrote to each
 * bundled-default path. Reads/writes the whole map (it holds a handful of
 * entries per workspace).
 */
let seedLedgerCache: Record<string, string> | null = null;
let seedLedgerDirty = false;
const seedLedgerMap = () => (seedLedgerCache ??= { ...(store.get('seededDefaults') ?? {}) });
const seedLedger: SeedLedger = {
  get: (file) => seedLedgerMap()[file],
  // The four seeders run in parallel, so read-modify-write through the shared
  // cache rather than re-reading the store each time (a stale copy would drop
  // whatever a sibling seeder just recorded).
  set: (file, hash) => {
    const all = seedLedgerMap();
    if (all[file] === hash) return;
    all[file] = hash;
    seedLedgerDirty = true;
  },
  flush: () => {
    if (!seedLedgerDirty) return;
    store.set('seededDefaults', seedLedgerMap());
    seedLedgerDirty = false;
  },
};

/**
 * `upgradeOnly` seeding brings untouched defaults up to date but installs
 * nothing new — see `seedDefaultFile`. It is what the on-open upgrade pass uses.
 */
export interface SeedOpts {
  upgradeOnly?: boolean;
}

/** Where a workspace's PR review worktrees live: one folder per repo, outside it. */
function reviewWorktreeRoot(cwd: string): string {
  const id = createHash('sha1').update(path.resolve(cwd)).digest('hex').slice(0, 12);
  return path.join(app.getPath('userData'), 'reviews', id);
}

function getEffectiveTools(): string[] {
  const tools = store.get('allowedTools') ?? DEFAULT_TOOLS;
  const allowBash = store.get('allowBash') ?? false;
  if (allowBash && !tools.includes(BASH_TOOL)) return [...tools, BASH_TOOL];
  if (!allowBash) return tools.filter((t) => t !== BASH_TOOL);
  return tools;
}

let mainWindow: BrowserWindow | null = null;
// The optional "Travel Display" — a second, compact window that mirrors the live
// run registry onto an ultrawide secondary display (e.g. a Corsair Xeneon Edge).
let wideWindow: BrowserWindow | null = null;
// Last fleet snapshot pushed by the main window. The travel window can be opened
// at any moment — long after the runs it should be showing started — and the main
// window only pushes when its registry *changes*. Without this cache a display
// opened mid-run stayed on "No agents in flight" until something started or
// finished. We replay the cache as soon as the new renderer has loaded.
let lastFleet: FleetSnapshot = { runs: [], maxConcurrency: 2 };

const terminals = new TerminalManager();

// Open a URL in Google Chrome when one is requested (e.g. a localhost preview a
// running Claude session emits). Falls back to the OS default browser if Chrome
// isn't installed or the platform launcher fails. Only http(s) is honored.
function openUrlInChrome(rawUrl: string) {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  const href = url.toString();

  const fallback = () => shell.openExternal(href);
  try {
    if (process.platform === 'darwin') {
      const child = spawn('open', ['-a', 'Google Chrome', href], { stdio: 'ignore' });
      child.on('error', fallback);
      child.on('exit', (code) => {
        if (code !== 0) fallback();
      });
    } else if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', 'chrome', href], { stdio: 'ignore' });
      child.on('error', fallback);
    } else {
      const child = spawn('google-chrome', [href], { stdio: 'ignore' });
      child.on('error', fallback);
    }
  } catch {
    fallback();
  }
}

// Brand icon (resources/icon.png, rendered from icon.svg via `npm run icon`).
// Packaged macOS builds get the .icns from electron-builder; this covers the
// dev dock icon and the win/linux window icon.
const brandIconPath = path.join(app.getAppPath(), 'resources', 'icon.png');

function createWindow() {
  if (process.platform === 'darwin' && !app.isPackaged && existsSync(brandIconPath)) {
    app.dock?.setIcon(brandIconPath);
  }
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0c0e16',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    icon: existsSync(brandIconPath) ? brandIconPath : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Voice mode is the only thing here that asks for a device. Electron grants
  // every permission request when no handler is set; this narrows the one that
  // matters to what the app uses — the microphone, alone, from the main window —
  // and leaves the rest as it was.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    if (permission !== 'media') return callback(true);
    const types = (details as { mediaTypes?: string[] }).mediaTypes ?? [];
    const audioOnly = types.length > 0 && types.every((t) => t === 'audio');
    callback(audioOnly && !!mainWindow && wc === mainWindow.webContents);
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openUrlInChrome(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    terminals.killAll();
    // Don't orphan the travel window when the main window goes away.
    if (wideWindow && !wideWindow.isDestroyed()) wideWindow.destroy();
    wideWindow = null;
  });
}

/**
 * Pick a display to host the Travel Display. Prefers a non-primary display,
 * favouring a very-wide bar (the Xeneon Edge is ~2560×720, aspect > 3). Returns
 * null when only the primary display is attached.
 */
function pickTravelDisplay(): Electron.Display | null {
  const primary = screen.getPrimaryDisplay();
  const others = screen.getAllDisplays().filter((d) => d.id !== primary.id);
  if (others.length === 0) return null;
  const wide = others.find((d) => d.bounds.width / Math.max(1, d.bounds.height) > 3);
  return wide ?? others[0];
}

/** Tell the main window whether the travel window is currently open. */
function notifyWideState() {
  const open = !!wideWindow && !wideWindow.isDestroyed();
  mainWindow?.webContents.send('window:wide-state', { open });
}

function createWideWindow() {
  if (wideWindow && !wideWindow.isDestroyed()) {
    wideWindow.focus();
    return;
  }

  const target = pickTravelDisplay();
  // On the travel display, fill its work area; otherwise fall back to a compact
  // wide bar on the primary display so the mode is still usable on one screen.
  let bounds: { x?: number; y?: number; width: number; height: number };
  if (target) {
    const { x, y, width, height } = target.workArea;
    bounds = { x, y, width, height };
  } else {
    const primary = screen.getPrimaryDisplay().workArea;
    const width = Math.min(2560, primary.width);
    const height = 360;
    bounds = {
      x: primary.x + Math.round((primary.width - width) / 2),
      y: primary.y + primary.height - height,
      width,
      height,
    };
  }

  wideWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    backgroundColor: '#0c0e16',
    icon: existsSync(brandIconPath) ? brandIconPath : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  wideWindow.once('ready-to-show', () => wideWindow?.show());

  // Seed the fresh renderer with whatever is already in flight.
  wideWindow.webContents.on('did-finish-load', () => {
    wideWindow?.webContents.send('fleet:sync', lastFleet);
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    wideWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}#wide`);
  } else {
    wideWindow.loadFile(path.join(__dirname, '../renderer/index.html'), { hash: 'wide' });
  }

  wideWindow.webContents.setWindowOpenHandler(({ url }) => {
    openUrlInChrome(url);
    return { action: 'deny' };
  });

  wideWindow.on('closed', () => {
    wideWindow = null;
    notifyWideState();
  });

  notifyWideState();
}

function toggleWideWindow() {
  if (wideWindow && !wideWindow.isDestroyed()) {
    wideWindow.close();
  } else {
    createWideWindow();
  }
}

app.whenReady().then(() => {
  initDb();
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  // If the travel display is unplugged while the window is open, close it cleanly.
  screen.on('display-removed', () => {
    if (wideWindow && !wideWindow.isDestroyed() && !pickTravelDisplay()) {
      wideWindow.close();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---------- IPC ----------

function registerIpc() {
  // `gh` lives in Homebrew / ~/.local more often than not — same PATH as the Claude CLI.
  setGhEnv({ ...process.env, PATH: expandedPath() });
  ipcMain.handle('workspace:pick', pickWorkspace);
  ipcMain.handle('workspace:get-last', () => store.get('lastWorkspace') ?? null);
  ipcMain.handle('workspace:get-recents', () => store.get('recentWorkspaces') ?? []);
  ipcMain.handle('workspace:open', (_e, rootPath: string) => openWorkspace(rootPath));
  // What the on-open upgrade pass changed, so the renderer can say so once.
  ipcMain.handle('workspace:seed-upgrade', (_e, root: string) => upgradeSeededLibrary(root));
  ipcMain.handle('workspace:list-tree', (_e, root: string) => listTree(root));
  // The repositories this workspace is made of (`.octo/workspace.json`).
  ipcMain.handle('workspace:repos', (_e, root: string) => listWorkspaceRepos(root));
  ipcMain.handle('workspace:detect-repos', (_e, root: string) => detectRepos(root));
  ipcMain.handle('workspace:pick-repo', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });
  ipcMain.handle(
    'workspace:add-repo',
    (_e, args: { root: string; path: string; id?: string; role?: string }) =>
      addWorkspaceRepo(args.root, args)
  );
  ipcMain.handle('workspace:remove-repo', (_e, args: { root: string; id: string }) =>
    removeWorkspaceRepo(args.root, args.id)
  );
  ipcMain.handle('workspace:set-repo-role', (_e, args: { root: string; id: string; role: string }) =>
    setWorkspaceRepoRole(args.root, args.id, args.role)
  );

  ipcMain.handle('specs:list', (_e, root: string) => listSpecs(root));
  ipcMain.handle(
    'specs:create',
    (_e, root: string, name: string, kind: SpecKind, brief?: string) =>
      createSpec(root, name, kind, brief)
  );
  ipcMain.handle('specs:read', (_e, root: string, id: string) => readSpec(root, id));
  ipcMain.handle(
    'specs:write-file',
    (_e, root: string, id: string, file: string, content: string) =>
      writeSpecFile(root, id, file, content)
  );
  ipcMain.handle('specs:advance', (_e, root: string, id: string) => advanceSpec(root, id));

  ipcMain.handle('data:usage', (_e, root: string) => dataUsage(root));
  ipcMain.handle('data:reset', (_e, root: string, opts: DataResetOptions) =>
    resetData(root, opts)
  );
  ipcMain.handle('specs:set-phase', (_e, root: string, id: string, phase: SpecPhase) =>
    setSpecPhase(root, id, phase)
  );
  ipcMain.handle('specs:delete', (_e, root: string, id: string) => removeSpec(root, id));
  // The spec flow's own bookkeeping: the Tasks gate and what each document was
  // written from. Only these two keys — nothing else in spec.json is writable here.
  ipcMain.handle('specs:set-flow', (_e, root: string, id: string, patch: SpecFlowPatch) =>
    setSpecFlow(root, id, patch)
  );
  ipcMain.handle(
    'specs:snapshot',
    (_e, root: string, id: string, file: SpecVersionedFile, label: string) =>
      snapshotSpecDoc(root, id, file, label)
  );
  ipcMain.handle('specs:versions', (_e, root: string, id: string, file: SpecVersionedFile) =>
    listSpecDocVersions(root, id, file)
  );
  ipcMain.handle(
    'specs:restore-version',
    (_e, root: string, id: string, file: SpecVersionedFile, name: string) =>
      restoreSpecDocVersion(root, id, file, name)
  );
  // The code review lives beside the spec but is not a phase document: it is
  // written here, not through `writeSpecFile`, so saving one never fires the
  // file-save-in-app hooks and never shows up as a phase file.
  ipcMain.handle('specs:read-review', async (_e, root: string, id: string, repoId?: string) => {
    const fp = path.join(root, '.octo', 'specs', id, reviewFile(repoId));
    return existsSync(fp) ? fs.readFile(fp, 'utf8') : null;
  });
  ipcMain.handle(
    'specs:save-review',
    async (
      _e,
      args: { root: string; id: string; markdown: string; stamp: SpecReviewStamp; repoId?: string }
    ) => {
      const dir = path.join(args.root, '.octo', 'specs', args.id);
      if (!existsSync(dir)) throw new Error(`Spec ${args.id} not found.`);
      await fs.writeFile(path.join(dir, reviewFile(args.repoId)), args.markdown, 'utf8');
      return patchSpecRepo(args.root, args.id, { specRoot: args.root, repoId: args.repoId }, { review: args.stamp });
    }
  );

  ipcMain.handle('skills:list', (_e, root: string) => listSkills(root, { all: true }));
  ipcMain.handle('skills:read', (_e, p: string) => fs.readFile(p, 'utf8'));
  ipcMain.handle('skills:create-default', (_e, root: string) => seedDefaultSkills(root));
  ipcMain.handle('skills:delete', (_e, root: string, p: string) => deleteSkill(root, p));

  ipcMain.handle('agents:list', (_e, root: string) => listAgents(root, { all: true }));
  ipcMain.handle('agents:read', (_e, p: string) => fs.readFile(p, 'utf8'));
  ipcMain.handle('agents:create-default', (_e, root: string) => seedDefaultAgents(root));
  ipcMain.handle('agents:delete', (_e, root: string, p: string) => deleteAgent(root, p));

  ipcMain.handle('steering:list', (_e, root: string) => listSteering(root));
  ipcMain.handle('steering:create-default', (_e, root: string) => seedDefaultSteering(root));
  ipcMain.handle('steering:write', (_e, root: string, input: SteeringWriteInput) =>
    writeSteering(root, input)
  );
  ipcMain.handle('steering:delete', (_e, _root: string, filePath: string) =>
    deleteSteering(filePath)
  );
  ipcMain.handle(
    'steering:preview',
    (_e, root: string, opts: { files?: string[]; manualRefs?: string[] }) =>
      composeSteeringSystem(root, {
        files: opts?.files,
        // The preview shows what Octo adds; on the CLI backend CLAUDE.md is not
        // part of that — the CLI brings it itself.
        cliLoadsClaudeMd: (store.get('backend') ?? 'cli') === 'cli',
        manualRefs: [...getSteeringPins(root), ...(opts?.manualRefs ?? [])],
      })
  );
  // Activity › Context: everything a run carries before its prompt, sized.
  // Reads files only — it never starts a run or an MCP server.
  ipcMain.handle('context:inventory', async (_e, root: string) =>
    buildContextInventory({
      root,
      home: app.getPath('home'),
      backend: store.get('backend') ?? 'cli',
      runMcp: store.get('runMcp') ?? false,
      tools: getEffectiveTools(),
      steering: await listSteering(root).catch(() => []),
      pins: getSteeringPins(root),
    })
  );
  ipcMain.handle('steering:get-pins', (_e, root: string) => getSteeringPins(root));
  ipcMain.handle('steering:set-pins', (_e, root: string, names: string[]) =>
    setSteeringPins(root, names)
  );

  ipcMain.handle('hooks:list', (_e, root: string) => listHooks(root));
  ipcMain.handle('hooks:read', (_e, p: string) => fs.readFile(p, 'utf8'));
  ipcMain.handle('hooks:write', (_e, root: string, hook: HookConfig) => writeHook(root, hook));
  ipcMain.handle('hooks:delete', (_e, root: string, id: string) => deleteHook(root, id));
  ipcMain.handle('hooks:toggle', (_e, root: string, id: string, enabled: boolean) =>
    toggleHook(root, id, enabled)
  );
  ipcMain.handle('hooks:fire', (_e, trigger: HookTrigger, ctx: HookFireContext) =>
    maybeFireHooks(trigger, ctx)
  );
  ipcMain.handle('hooks:fire-one', async (_e, root: string, id: string, ctx: HookFireContext) => {
    const hooks = await listHooks(root);
    const hook = hooks.find((h) => h.id === id);
    if (hook) await fireHook(hook, hook.trigger, { ...ctx, root });
  });
  ipcMain.handle('hooks:create-default', (_e, root: string) => seedDefaultHooks(root));
  ipcMain.handle('hooks:generate-from-nl', (_e, root: string, description: string) =>
    generateHookFromNl(root, description)
  );
  ipcMain.handle('hooks:list-runs', (_e, opts) => listHookRuns(opts ?? {}));

  ipcMain.handle('shell:copy', (_e, text: string) => clipboard.writeText(text));
  ipcMain.handle('mcp:list', (_e, root?: string | null) => listMcpServers(root));
  ipcMain.handle(
    'mcp:list-tools',
    async (_e, args: { root?: string | null; server: string; url?: string }) => {
    const found = (await listMcpServers(args.root)).find((s) => s.name === args.server);
    if (!found) return { ok: false, tools: [], error: `No MCP server named "${args.server}".` };
    const server = args.url ? { ...found, url: args.url, type: 'http' as const } : found;
    try {
      const tools = await mcpListTools({ server, token: await mcpCredential(server) });
      return { ok: true, tools, map: discoverToolMap(tools) };
    } catch (err) {
      return {
        ok: false,
        tools: [],
        ...failure(err),
        server: { name: server.name, url: server.url, type: server.type, scope: server.scope },
        auth: oauthRecord(args.server) ? 'oauth' : mcpToken(args.server) ? 'manual' : 'none',
      };
    }
    }
  );

  // ---- tickets ----
  ipcMain.handle('tickets:list-providers', (_e, root: string) => ticketProviders(root));
  ipcMain.handle('tickets:save-provider', (_e, args: { root: string; provider: TicketProviderConfig }) => {
    const list = ticketProviders(args.root).filter((p) => p.id !== args.provider.id);
    const next = [...list, args.provider].sort((a, b) => a.label.localeCompare(b.label));
    saveTicketProviders(args.root, next);
    return next;
  });
  ipcMain.handle('tickets:delete-provider', (_e, args: { root: string; id: string }) => {
    const next = ticketProviders(args.root).filter((p) => p.id !== args.id);
    saveTicketProviders(args.root, next);
    return next;
  });
  // Everything open across the configured trackers, for starting a spec from.
  ipcMain.handle('tickets:list-open', (_e, args: { root: string; limit?: number }) =>
    listTickets(args.root, args.limit ?? 100)
  );
  // Finding one ticket by key or words, through the tracker's own search — the
  // open list is capped, so filtering it locally cannot find what is past the cap.
  ipcMain.handle('tickets:search', (_e, args: { root: string; query: string; limit?: number }) =>
    listTickets(args.root, args.limit ?? 25, args.query)
  );

  // The clients / projects this tracker scopes tickets by, for the picker.
  ipcMain.handle('tickets:list-scopes', async (_e, args: { root: string; providerId: string }) => {
    try {
      const { cfg, conn } = await ticketConnection(args.root, args.providerId);
      const tool = cfg.tools?.scopes;
      if (!tool) return { ok: false, scopes: [], error: 'No "scopes" tool is mapped for this tracker.' };
      const res = await mcpCallTool(conn, tool, {});
      if (!res.ok) return { ok: false, scopes: [], error: res.text || `${tool} failed.` };
      const scopes = normalizeScopes(res.structured, res.text);
      // Atlassian's own guidance is to pass the site URL as `cloudId`, and
      // `getAccessibleAtlassianResources` returns both that and a UUID id.
      // Prefer the URL, which is also what a human recognises in the picker.
      const out = cfg.preset === 'jira' ? preferUrlKeys(scopes, res.structured) : scopes;
      // An empty list means either the account really has no sites or Octo
      // failed to read the shape it got back. Those need different fixes, so
      // hand the raw answer up rather than reporting "none" and stopping.
      return {
        ok: true,
        scopes: out,
        raw: out.length ? undefined : { tool, text: res.text.slice(0, 800), structured: res.structured },
      };
    } catch (err) {
      return { ok: false, scopes: [], ...failure(err) };
    }
  });

  // The text a spec should start from, fetched and folded here rather than in
  // the renderer: the list row carries a title and maybe a summary, while the
  // ticket itself usually holds the description, an existing plan and criteria.
  // Falls back to the row when there is no `get` tool or the call fails — a
  // thinner brief is still a brief.
  ipcMain.handle(
    'tickets:seed',
    async (
      _e,
      args: { root: string; providerId: string; ticket: TicketSummary; kind: 'feature' | 'bugfix' }
    ) => {
      const fallback = ticketSeed(args.ticket, null, args.kind);
      try {
        const { cfg, conn } = await ticketConnection(args.root, args.providerId);
        const read = await readTicket(cfg, conn, args.ticket.key);
        if (!read.res) return { ok: false, seed: fallback, error: read.error };
        return { ok: true, seed: ticketSeed(args.ticket, read.res, args.kind, read.plan) };
      } catch (err) {
        return { ok: false, seed: fallback, ...failure(err) };
      }
    }
  );

  // One ticket, read in full — for **looking at it without starting anything**.
  // Deliberately separate from `tickets:seed`: that one exists to write
  // documents, this one exists so the answer to "is this the work I think it
  // is?" does not require creating a spec to find out. Home's *Run a plan* asks
  // it the same question about the plan: does this ticket carry one, and where.
  ipcMain.handle(
    'tickets:detail',
    async (_e, args: { root: string; providerId: string; ticket: TicketSummary }) => {
      try {
        const { cfg, conn } = await ticketConnection(args.root, args.providerId);
        const site = cfg.defaults?.cloudId;
        const read = await readTicket(cfg, conn, args.ticket.key);
        // No `get` tool is not an error: the row already holds a title, a status
        // and often a summary, and showing that beats showing a failure.
        if (!read.res) {
          return { ok: !read.error, detail: ticketDetail(args.ticket, null, site), error: read.error };
        }
        return { ok: true, detail: ticketDetail(args.ticket, read.res, site, read.plan) };
      } catch (err) {
        return { ok: false, detail: ticketDetail(args.ticket, null), ...failure(err) };
      }
    }
  );

  // Attach an existing ticket to a spec. `spec-created` is marked applied
  // because the ticket is what the spec came from — creating another would be
  // the duplicate this whole design exists to avoid.
  ipcMain.handle(
    'tickets:link',
    (_e, args: { root: string; specId: string; ticket: TicketSummary; applied?: string[] }) =>
      patchSpecMeta(args.root, args.specId, {
        ticket: {
          provider: args.ticket.provider,
          key: args.ticket.key,
          url: args.ticket.url,
          title: args.ticket.title,
          status: args.ticket.status,
          linkedAt: new Date().toISOString(),
          // `applied` adds to it: a plan that was *read from* the ticket is not
          // news to the ticket, so running it must not offer to post it back.
          applied: [...new Set(['spec-created', ...(args.applied ?? [])])],
        },
      })
  );

  ipcMain.handle('tickets:has-token', (_e, server: string) => Boolean(mcpToken(server)));

  /** How this server is authenticated right now, for the connection panel. */
  ipcMain.handle('tickets:auth-status', (_e, server: string) => {
    const rec = oauthRecord(server);
    if (rec) {
      return {
        mode: 'oauth' as const,
        account: rec.account,
        expiresAt: rec.expiresAt,
        issuer: rec.issuer,
      };
    }
    return { mode: mcpToken(server) ? ('manual' as const) : ('none' as const) };
  });

  /**
   * Start the interactive sign-in. The promise stays pending until the loopback
   * redirect lands, so the renderer just awaits it — no push channel needed.
   */
  ipcMain.handle(
    'tickets:sign-in',
    async (_e, args: { root?: string | null; server: string; scope?: string }) => {
      const server = (await listMcpServers(args.root)).find((s) => s.name === args.server);
      if (!server?.url) {
        return { ok: false, error: `"${args.server}" is not a remote MCP server, so it has no sign-in.` };
      }
      try {
        const existing = oauthRecord(args.server);
        const rec = await signInOAuth(server.url, (url) => void openUrlInChrome(url), {
          // Reuse the registration from a previous sign-in; re-registering on
          // every login would litter the authorization server with clients.
          clientId: existing?.clientId,
          scope: args.scope,
        });
        setOAuthRecord(args.server, rec);
        return { ok: true, expiresAt: rec.expiresAt };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle('tickets:sign-out', (_e, server: string) => setOAuthRecord(server, null));
  ipcMain.handle('tickets:set-token', (_e, args: { server: string; token: string | null }) =>
    setMcpToken(args.server, args.token)
  );
  ipcMain.handle('tickets:plan', (_e, args: { root: string; specId: string; event: TicketEvent }) =>
    planTicketSync(args.root, args.specId, args.event)
  );
  ipcMain.handle(
    'tickets:apply',
    (
      _e,
      args: {
        root: string;
        specId: string;
        providerId: string;
        actions: TicketAction[];
        eventId: string;
      }
    ) => applyTicketSync(args.root, args.specId, args.providerId, args.actions, args.eventId)
  );
  // A ticket with no spec behind it (Home › Create a ticket). Two handlers for
  // the same reason `plan` and `apply` are two: the renderer shows the literal
  // call first, and only what it showed is sent.
  ipcMain.handle(
    'tickets:plan-create',
    (_e, args: { root: string; providerId: string; draft: TicketDraft }) => {
      const cfg = ticketProviders(args.root).find((p) => p.id === args.providerId);
      if (!cfg) return { error: 'That tracker is not configured in this workspace.' };
      return planTicketCreate(cfg, args.draft);
    }
  );
  ipcMain.handle(
    'tickets:create',
    async (_e, args: { root: string; providerId: string; action: TicketAction }) => {
      try {
        if (args.action.capability !== 'create') throw new Error('Not a create action.');
        const { cfg, conn } = await ticketConnection(args.root, args.providerId);
        // The tool has to be the one this tracker maps to "create": the action
        // came back from the renderer, and nothing else may ride this channel.
        const planned = planTicketCreate(cfg, { title: 'x', description: '', kind: 'feature' });
        if (planned.action?.tool !== args.action.tool)
          throw new Error('That is not this tracker’s create tool.');
        const res = await mcpCallTool(conn, args.action.tool, args.action.args);
        if (!res.ok) return { ok: false, error: res.text || `${args.action.tool} failed.` };
        return { ok: true, ...parseTicketRef(res.structured, res.text) };
      } catch (err) {
        return { ok: false, ...failure(err) };
      }
    }
  );
  ipcMain.handle(
    'tickets:call',
    async (_e, args: { root: string; providerId: string; tool: string; args: Record<string, unknown> }) => {
      try {
        const { conn } = await ticketConnection(args.root, args.providerId);
        return await mcpCallTool(conn, args.tool, args.args);
      } catch (err) {
        return { ok: false, text: failure(err).error, structured: null, ...failure(err) };
      }
    }
  );

  ipcMain.handle('fs:read', (_e, p: string) => fs.readFile(p, 'utf8'));
  ipcMain.handle('fs:write', (_e, p: string, content: string) => writeFile(p, content));

  ipcMain.handle('settings:get-model', () => store.get('model'));
  ipcMain.handle('settings:set-model', (_e, model: string) => store.set('model', model));

  ipcMain.handle('settings:has-api-key', () => !!store.get('apiKeyEncrypted'));
  ipcMain.handle('settings:set-api-key', (_e, key: string) => setApiKey(key));
  ipcMain.handle('settings:clear-api-key', () => store.delete('apiKeyEncrypted'));

  ipcMain.handle('settings:get-backend', () => store.get('backend') ?? 'cli');
  ipcMain.handle('settings:set-backend', (_e, b: Backend) => store.set('backend', b));

  ipcMain.handle('settings:get-max-concurrency', () => store.get('maxConcurrency') ?? 2);
  ipcMain.handle('settings:set-max-concurrency', (_e, n: number) =>
    store.set('maxConcurrency', Math.max(1, Math.min(8, Math.floor(n))))
  );

  ipcMain.handle('settings:get-permissions', () => ({
    allowedTools: store.get('allowedTools') ?? DEFAULT_TOOLS,
    permissionMode: store.get('permissionMode') ?? 'acceptEdits',
    allowBash: store.get('allowBash') ?? false,
    runMcp: store.get('runMcp') ?? false,
  }));
  ipcMain.handle(
    'settings:set-permissions',
    (
      _e,
      perms: {
        allowedTools?: string[];
        permissionMode?: PermissionMode;
        allowBash?: boolean;
        runMcp?: boolean;
      }
    ) => {
      if (perms.runMcp !== undefined) store.set('runMcp', perms.runMcp);
      if (perms.allowedTools) store.set('allowedTools', perms.allowedTools);
      if (perms.permissionMode) store.set('permissionMode', perms.permissionMode);
      if (perms.allowBash !== undefined) store.set('allowBash', perms.allowBash);
    }
  );

  ipcMain.handle('cli:detect', detectCli);

  ipcMain.handle('models:list', (_e, workspacePath?: string | null) =>
    discoverModels(workspacePath)
  );

  ipcMain.handle('git:status', (_e, cwd: string) => gitStatus(cwd));
  ipcMain.handle('git:fetch', (_e, cwd: string) => gitFetch(cwd));
  ipcMain.handle('git:pull', (_e, cwd: string) => gitPull(cwd));
  ipcMain.handle('git:pull-fast-forward', (_e, cwd: string) => gitPullFastForward(cwd));
  ipcMain.handle('git:push', (_e, cwd: string) => gitPushCurrent(cwd));
  ipcMain.handle('git:list-changes', (_e, cwd: string) => gitListChanges(cwd));
  // One file against HEAD — the diff editor's source.
  ipcMain.handle('git:file-diff', (_e, args: { cwd: string; path: string }) =>
    gitFileDiff(args.cwd, args.path)
  );
  // Put one hunk back to HEAD. Refuses when the hunk text no longer matches.
  ipcMain.handle('git:revert-hunk', (_e, args: { cwd: string; path: string; hunk: string }) =>
    gitRevertHunk(args.cwd, args.path, args.hunk)
  );
  // Checkpoints: the working tree as it was before a run.
  // `cwd` here is the workspace folder; the repositories are resolved from it,
  // so a run that worked inside one of several is restored where it ran.
  const checkpointPlan = (root: string, runId: string) => {
    const repos = listWorkspaceRepos(root);
    const multi = isMultiRepo(repos);
    const run = getRun(runId);
    const byRepo = new Map<string, { repo: WorkspaceRepo; rels: Set<string>; has: boolean; at?: string }>();
    for (const repo of repos) {
      const info = repo.missing ? { exists: false as const } : gitCheckpointInfo(repo.path, runId);
      byRepo.set(repo.id, { repo, rels: new Set(), has: info.exists, at: info.exists ? info.at : undefined });
    }
    const orphans: string[] = [];
    for (const p of run ? listFilesWrittenSince(root, run.started_at) : []) {
      const hit = path.isAbsolute(p) ? repoForPath(repos, p) : multi ? null : { repo: repos[0], rel: p };
      if (hit && hit.rel) byRepo.get(hit.repo.id)!.rels.add(hit.rel);
      else if (multi) orphans.push(p);
    }
    const show = (repo: WorkspaceRepo, rel: string) => (multi ? `${repo.id}/${rel}` : rel);
    return { groups: [...byRepo.values()], orphans, show };
  };
  ipcMain.handle('git:checkpoint-info', (_e, args: { cwd: string; runId: string }) => {
    const plan = checkpointPlan(args.cwd, args.runId);
    const held = plan.groups.filter((g) => g.has);
    if (!held.length) return { exists: false, files: [] };
    return {
      exists: true,
      at: held[0].at,
      files: held.flatMap((g) => [...g.rels].sort().map((rel) => plan.show(g.repo, rel))),
    };
  });
  ipcMain.handle('git:checkpoint-restore', (_e, args: { cwd: string; runId: string }) => {
    const plan = checkpointPlan(args.cwd, args.runId);
    const out: CheckpointRestore = { ok: false, restored: [], removed: [], skipped: [] };
    if (!plan.groups.some((g) => g.has)) return { ...out, error: 'This run has no checkpoint.' };
    const errors: string[] = [];
    for (const g of plan.groups) {
      const rels = [...g.rels].sort();
      if (!g.has) {
        // Written by a later run in a repository this run never snapshotted.
        out.skipped.push(...rels.map((rel) => ({ path: plan.show(g.repo, rel), reason: `no checkpoint in ${g.repo.name}` })));
        continue;
      }
      const res = gitCheckpointRestore(g.repo.path, args.runId, rels);
      if (!res.ok && res.error) errors.push(res.error);
      out.restored.push(...res.restored.map((rel) => plan.show(g.repo, rel)));
      out.removed.push(...res.removed.map((rel) => plan.show(g.repo, rel)));
      out.skipped.push(...res.skipped.map((k) => ({ path: plan.show(g.repo, k.path), reason: k.reason })));
    }
    out.skipped.push(...plan.orphans.map((p) => ({ path: p, reason: 'outside every repository, so it was never in a checkpoint' })));
    return errors.length && !out.restored.length && !out.removed.length
      ? { ...out, error: errors[0] }
      : { ...out, ok: true };
  });
  ipcMain.handle(
    'git:search',
    (_e, args: { cwd: string; query: string; caseSensitive?: boolean; regex?: boolean }) =>
      gitSearch(args.cwd, args.query, { caseSensitive: args.caseSensitive, regex: args.regex })
  );
  // What this branch adds on top of its base — the PR description's raw material.
  ipcMain.handle('git:branch-summary', (_e, args: { cwd: string; base?: string }) =>
    gitBranchSummary(args.cwd, args.base)
  );
  // ...and the patch text itself, for a code review.
  ipcMain.handle('git:branch-diff', (_e, args: { cwd: string; base?: string }) =>
    gitBranchDiff(args.cwd, args.base)
  );
  // A PR read locally for review: fetched into private refs, checked out into a
  // worktree under userData (never inside the repo, never the user's checkout).
  ipcMain.handle('git:pr-checkout', (_e, args: { cwd: string; number: number; base: string }) =>
    gitPrCheckout(args.cwd, args.number, args.base, path.join(reviewWorktreeRoot(args.cwd), `pr-${args.number}`))
  );
  ipcMain.handle('git:pr-checkout-prune', (_e, args: { cwd: string; keep: number[] }) =>
    gitPrCheckoutPrune(args.cwd, reviewWorktreeRoot(args.cwd), args.keep)
  );
  ipcMain.handle('git:stage', (_e, args: { workspacePath: string; paths: string[] }) =>
    gitStage(args.workspacePath, args.paths)
  );
  ipcMain.handle('git:unstage', (_e, args: { workspacePath: string; paths: string[] }) =>
    gitUnstage(args.workspacePath, args.paths)
  );
  ipcMain.handle('git:stage-all', (_e, cwd: string) => gitStageAll(cwd));
  ipcMain.handle('git:unstage-all', (_e, cwd: string) => gitUnstageAll(cwd));
  ipcMain.handle('git:list-branches', (_e, cwd: string) => gitListBranches(cwd));
  ipcMain.handle(
    'git:checkout',
    async (
      _e,
      args: { workspacePath: string; specId?: string; branch: string; specRoot?: string; repoId?: string }
    ) => {
      const res = gitCheckoutBranch(args.workspacePath, args.branch);
      if (res.ok && args.specId) {
        try {
          patchSpecRepo(args.workspacePath, args.specId, args, { branch: res.branch });
        } catch {
          // non-fatal
        }
      }
      return res;
    }
  );
  ipcMain.handle(
    'git:create-branch',
    async (
      _e,
      args: {
        workspacePath: string;
        specId?: string;
        branch: string;
        fromMain?: boolean;
        specRoot?: string;
        repoId?: string;
        /** the branch this one is cut from — recorded so the PR targets it */
        baseBranch?: string;
      }
    ) => {
      const res = gitCreateBranch(args.workspacePath, args.branch, args.fromMain);
      if (res.ok && args.specId) {
        try {
          patchSpecRepo(args.workspacePath, args.specId, args, {
            branch: res.branch,
            // An existing branch keeps the base it was cut from.
            ...(args.baseBranch && !res.existed && args.baseBranch !== res.branch
              ? { baseBranch: args.baseBranch }
              : {}),
          });
        } catch {
          // non-fatal
        }
      }
      return res;
    }
  );
  ipcMain.handle(
    'git:commit-push',
    async (
      _e,
      args: {
        workspacePath: string;
        specId?: string;
        message: string;
        push?: boolean;
        stageAll?: boolean;
        specRoot?: string;
        repoId?: string;
      }
    ) => {
      const res = gitCommitPush(args.workspacePath, args.message, {
        push: args.push,
        stageAll: args.stageAll,
      });
      if (res.ok && args.specId) {
        try {
          patchSpecRepo(args.workspacePath, args.specId, args, {
            committedAt: new Date().toISOString(),
            lastCommitHash: res.commitHash,
            lastCommitPushed: res.pushed,
          });
        } catch {
          // non-fatal
        }
      }
      return res;
    }
  );

  // ---------- GitHub ----------
  // GitHub goes through the local `gh` CLI — no token is stored by Octo.
  ipcMain.handle('github:status', () => ghAuthStatus());
  ipcMain.handle('github:repo-info', async (_e, cwd: string) => {
    const base = resolveRepo(cwd);
    if (!base.ok) return base;
    let defaultBranch: string | undefined;
    if (base.owner && base.repo) {
      defaultBranch = (await ghDefaultBranch(base.owner, base.repo)) ?? undefined;
    }
    return { ...base, defaultBranch };
  });
  ipcMain.handle('github:list-branches', async (_e, cwd: string) => {
    const repo = resolveRepo(cwd);
    if (!repo.ok || !repo.owner || !repo.repo) {
      return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
    }
    return ghListBranches(repo.owner, repo.repo);
  });
  ipcMain.handle(
    'github:list-prs',
    async (
      _e,
      args: { cwd: string; state?: 'open' | 'closed' | 'all'; head?: string }
    ) => {
      const repo = resolveRepo(args.cwd);
      if (!repo.ok || !repo.owner || !repo.repo) {
        return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
      }
      return ghListPullRequests(repo.owner, repo.repo, {
        state: args.state,
        head: args.head,
      });
    }
  );
  ipcMain.handle(
    'github:create-pr',
    async (
      _e,
      args: {
        cwd: string;
        specId?: string;
        title: string;
        body?: string;
        base?: string;
        head?: string;
        draft?: boolean;
        push?: boolean;
        specRoot?: string;
        repoId?: string;
      }
    ) => {
      const repo = resolveRepo(args.cwd);
      if (!repo.ok || !repo.owner || !repo.repo) {
        return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
      }
      const head = args.head ?? repo.branch;
      if (!head) {
        return { ok: false, error: 'Not on a branch to open a PR from.' };
      }
      // Make sure the head branch exists on the remote first.
      if (args.push !== false) {
        const push = gitPushCurrent(args.cwd);
        if (!push.ok) {
          return { ok: false, error: `Push failed: ${push.error}` };
        }
      }
      let base = args.base;
      if (!base) {
        base = (await ghDefaultBranch(repo.owner, repo.repo)) ?? 'main';
      }
      const res = await ghCreatePullRequest(repo.owner, repo.repo, {
        title: args.title,
        head,
        base,
        body: args.body,
        draft: args.draft,
      });
      if (res.ok && res.data && args.specId) {
        try {
          patchSpecRepo(args.cwd, args.specId, args, {
            prNumber: res.data.number,
            prUrl: res.data.url,
            prState: res.data.merged ? 'merged' : res.data.state,
          });
        } catch {
          // non-fatal
        }
      }
      return res;
    }
  );
  ipcMain.handle(
    'github:merge-pr',
    async (
      _e,
      args: {
        cwd: string;
        specId?: string;
        number: number;
        method?: 'merge' | 'squash' | 'rebase';
        specRoot?: string;
        repoId?: string;
      }
    ) => {
      const repo = resolveRepo(args.cwd);
      if (!repo.ok || !repo.owner || !repo.repo) {
        return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
      }
      const res = await ghMergePullRequest(repo.owner,
        repo.repo,
        args.number,
        args.method
      );
      if (res.ok && args.specId) {
        try {
          patchSpecRepo(args.cwd, args.specId, args, { prState: 'merged' });
        } catch {
          // non-fatal
        }
      }
      return res;
    }
  );

  // Rewrite a PR's description: the second pass that links the PRs one spec
  // opened across several repositories to each other.
  ipcMain.handle(
    'github:update-pr-body',
    async (_e, args: { cwd: string; number: number; body: string }) => {
      const repo = resolveRepo(args.cwd);
      if (!repo.ok || !repo.owner || !repo.repo) {
        return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
      }
      return ghEditPullRequestBody(repo.owner, repo.repo, args.number, args.body);
    }
  );

  ipcMain.handle('github:get-pr', async (_e, args: { cwd: string; number: number }) => {
    const repo = resolveRepo(args.cwd);
    if (!repo.ok || !repo.owner || !repo.repo) {
      return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
    }
    return ghGetPullRequest(repo.owner, repo.repo, args.number);
  });
  ipcMain.handle('github:pr-files', async (_e, args: { cwd: string; number: number }) => {
    const repo = resolveRepo(args.cwd);
    if (!repo.ok || !repo.owner || !repo.repo) {
      return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
    }
    return ghPullRequestFiles(repo.owner, repo.repo, args.number);
  });
  // A write to someone else's PR: the renderer shows the exact body + inline
  // comments before calling this, the same rule as a ticket write.
  ipcMain.handle(
    'github:pr-review',
    async (
      _e,
      args: {
        cwd: string;
        number: number;
        body: string;
        commitId?: string;
        comments: PrReviewComment[];
      }
    ) => {
      const repo = resolveRepo(args.cwd);
      if (!repo.ok || !repo.owner || !repo.repo) {
        return { ok: false, error: repo.error ?? 'Could not resolve repository.' };
      }
      return ghCreateReview(repo.owner, repo.repo, args.number, {
        body: args.body,
        commitId: args.commitId,
        comments: args.comments,
      });
    }
  );

  ipcMain.on('claude:stream', (e, payload) => streamClaude(e.sender, payload));
  ipcMain.handle('claude:cancel', (_e, requestId: string) => cancelClaude(requestId));
  ipcMain.handle(
    'claude:answer',
    (_e, requestId: string, askId: string, answers: RunAnswers) =>
      activeStreams.get(requestId)?.questions?.answer(askId, answers) ?? false
  );

  // ---- Travel Display (the wide second window) ----
  ipcMain.handle('window:toggle-wide', () => toggleWideWindow());
  ipcMain.handle('window:is-wide-open', () => !!wideWindow && !wideWindow.isDestroyed());
  // The main window pushes its live run registry; forward it to the travel window.
  ipcMain.on('fleet:push', (_e, runs: FleetSnapshot) => {
    lastFleet = runs;
    if (wideWindow && !wideWindow.isDestroyed()) {
      wideWindow.webContents.send('fleet:sync', runs);
    }
  });
  // The travel window asks for the cached snapshot the moment it subscribes —
  // `did-finish-load` can beat React's first effect, so the pull is the reliable
  // half of the handshake and the push above is the fallback.
  ipcMain.on('fleet:request', (e) => e.sender.send('fleet:sync', lastFleet));
  // Let the travel window pull focus back to the main window ("reveal in main").
  ipcMain.on('window:focus-main', () => mainWindow?.focus());

  // Interactive PTY terminals — run a shell or the real `claude` CLI so the user
  // can answer AskUserQuestion, run slash commands, etc. exactly as in a terminal.
  ipcMain.handle('terminal:create', (e, opts: TerminalCreateOpts) =>
    createTerminal(e.sender, opts)
  );
  ipcMain.on('terminal:write', (_e, p: { termId: string; data: string }) =>
    terminals.write(p.termId, p.data)
  );
  ipcMain.on('terminal:resize', (_e, p: { termId: string; cols: number; rows: number }) =>
    terminals.resize(p.termId, p.cols, p.rows)
  );
  ipcMain.on('terminal:kill', (_e, termId: string) => terminals.kill(termId));

  // Voice mode — speech to text through the user's local whisper.cpp CLI.
  ipcMain.handle('voice:status', voiceStatus);
  ipcMain.handle('voice:set-settings', (_e, patch: Partial<VoiceSettings>) => setVoiceSettings(patch));
  ipcMain.handle('voice:pick-model', pickVoiceModel);
  ipcMain.handle('voice:mic-access', askMicAccess);
  ipcMain.handle('voice:transcribe', (_e, wav: Uint8Array) => transcribeVoice(wav));
  ipcMain.handle('voice:synthesize', (_e, text: string) => jarvisSpeech.synthesize(text, voiceSettings().localVoice));
  ipcMain.handle('voice:warm', () => jarvisSpeech.warm());

  // Open a URL (typically clicked in terminal output or chat) in Chrome.
  ipcMain.handle('shell:open-url', (_e, url: string) => openUrlInChrome(url));

  ipcMain.handle('history:list-runs', (_e, opts) => listRuns(opts ?? {}));
  ipcMain.handle('history:get-run', (_e, id: string) => getRun(id));
  ipcMain.handle('history:run-usage', (_e, workspacePath: string, limit?: number) =>
    listRunUsage(workspacePath, limit)
  );
  ipcMain.handle('history:list-run-files', (_e, runId: string) => listRunFiles(runId));
  ipcMain.handle('history:run-file-counts', (_e, opts) => runFileCounts(opts ?? {}));
  ipcMain.handle('history:list-spec-files', (_e, opts) => listSpecFiles(opts));
  // The files a spec's runs wrote, as absolute paths — which repositories it touched.
  ipcMain.handle('history:spec-writes', (_e, args: { workspacePath: string; specId: string }) =>
    listSpecFiles(args)
      .filter((f) => (f.ops ?? '').split(',').some((op) => op && op !== 'read'))
      .map((f) => f.path)
  );
  // Which run last wrote each file — the Changes view groups by it.
  ipcMain.handle('history:file-authors', (_e, workspacePath: string) =>
    listFileAuthors(workspacePath)
  );
  ipcMain.handle('history:list-errors', (_e, opts) => listErrors(opts ?? {}));
  ipcMain.handle('history:stats', (_e, workspacePath) => getStats(workspacePath));
  ipcMain.handle('history:spec-run-stats', (_e, workspacePath: string) =>
    specRunStats(workspacePath)
  );
  ipcMain.handle('history:list-spec-events', (_e, workspacePath, specId) =>
    listSpecEvents(workspacePath, specId)
  );
}

// ---------- Workspace ----------

async function pickWorkspace() {
  const res = await dialog.showOpenDialog({
    properties: ['openDirectory', 'createDirectory'],
    title: 'Choose a workspace',
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
}

/**
 * The data directory was `.kraken` until the app was renamed to Octo. Move it
 * rather than leaving the user's specs, hooks and steering docs orphaned.
 * One-shot and non-destructive: it only runs when there is no `.octo` to clobber.
 */
async function migrateLegacyDataDir(current: string, legacy: string) {
  if (existsSync(current) || !existsSync(legacy)) return;
  try {
    await fs.rename(legacy, current);
  } catch {
    // Fall through — ensureDir will create a fresh one.
  }
}

async function openWorkspace(rootPath: string) {
  // Octo-specific
  await migrateLegacyDataDir(path.join(rootPath, '.octo'), path.join(rootPath, '.kraken'));
  await migrateLegacyDataDir(
    path.join(app.getPath('home'), '.octo'),
    path.join(app.getPath('home'), '.kraken')
  );
  await ensureDir(path.join(rootPath, '.octo', 'specs'));
  // Claude Code standard locations — also created so they show up in pickers
  await ensureDir(path.join(rootPath, '.claude', 'agents'));
  await ensureDir(path.join(rootPath, '.claude', 'skills'));

  store.set('lastWorkspace', rootPath);
  const recents = store.get('recentWorkspaces') ?? [];
  const next = [rootPath, ...recents.filter((p) => p !== rootPath)].slice(0, 8);
  store.set('recentWorkspaces', next);

  return rootPath;
}

/**
 * Bring a workspace's bundled library up to date when the app ships a new one.
 *
 * Strictly **upgrade-only**: it rewrites a default the user never edited and
 * installs nothing. That distinction is the whole reason this can run on open —
 * creating the library in someone's tracked tree is a decision, and the
 * first-run card is where it gets asked. A default the user has edited is left
 * alone here exactly as it is on demand.
 *
 * Guarded by a per-root version so the usual case is a single map lookup rather
 * than ~24 file reads on every boot.
 */
async function upgradeSeededLibrary(root: string): Promise<SeedReport> {
  const seen = store.get('seededLibraryVersion') ?? {};
  if (seen[root] === LIBRARY_VERSION) return emptyReport();

  const opts = { upgradeOnly: true } as const;
  const reports = await Promise.all([
    seedDefaultSkills(root, opts),
    seedDefaultAgents(root, opts),
    seedDefaultSteering(root, opts),
    seedDefaultHooks(root, opts),
  ]);
  store.set('seededLibraryVersion', { ...seen, [root]: LIBRARY_VERSION });

  return reports.reduce<SeedReport>(
    (acc, r) => ({
      created: [...acc.created, ...r.created],
      upgraded: [...acc.upgraded, ...r.upgraded],
      kept: [...acc.kept, ...r.kept],
    }),
    emptyReport()
  );
}

async function ensureDir(p: string) {
  await fs.mkdir(p, { recursive: true });
}

async function writeFile(p: string, content: string) {
  await ensureDir(path.dirname(p));
  await fs.writeFile(p, content, 'utf8');
}

async function listTree(root: string): Promise<DirEntry[]> {
  if (!existsSync(root)) return [];
  return readDir(root, 0);
}

async function readDir(dir: string, depth: number): Promise<DirEntry[]> {
  const items = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  // Sibling directories are read concurrently: one at a time, a repository with
  // a few thousand folders took seconds, and every refresh waited on it.
  const out: DirEntry[] = await Promise.all(
    items
      .filter(
        (item) =>
          !(item.name.startsWith('.') && item.name !== '.octo' && item.name !== '.claude') &&
          item.name !== 'node_modules' &&
          item.name !== 'out'
      )
      .map(async (item): Promise<DirEntry> => {
        const p = path.join(dir, item.name);
        return item.isDirectory()
          ? { name: item.name, path: p, type: 'dir', children: depth < 3 ? await readDir(p, depth + 1) : [] }
          : { name: item.name, path: p, type: 'file' };
      })
  );
  return out.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

// ---------- Specs ----------

async function listSpecs(root: string): Promise<SpecMeta[]> {
  const specsDir = path.join(root, '.octo', 'specs');
  await ensureDir(specsDir);
  const items = await fs.readdir(specsDir, { withFileTypes: true });
  const out: SpecMeta[] = [];
  for (const item of items) {
    if (!item.isDirectory()) continue;
    const specPath = path.join(specsDir, item.name);
    const metaPath = path.join(specPath, 'spec.json');
    if (!existsSync(metaPath)) continue;
    await migrateSpecDir(specPath);
    try {
      const meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as SpecMeta;
      const enriched = { ...meta, path: specPath };
      out.push(enriched);
      // Keep DB in sync with disk on every list — cheap given the table is small.
      try {
        upsertSpec(root, enriched);
      } catch {
        // non-fatal
      }
    } catch {
      // skip corrupt
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/** Phase names written by versions before the Definir · Plan · Construir refactor. */
const LEGACY_PHASES: Record<string, SpecPhase> = { design: 'plan', tasks: 'build' };

function normalizePhase(phase: string): SpecPhase {
  return (LEGACY_PHASES[phase] ?? phase) as SpecPhase;
}

/**
 * Lazily migrate one spec directory to the three-stage layout: the `design` /
 * `tasks` phases become `plan` / `build`, and `design.md` becomes `plan.md`.
 * Idempotent and cheap (two existsSync checks on the happy path), so it can run
 * on every list/read. Non-destructive: the rename only happens when there is no
 * `plan.md` to clobber, and nothing is ever deleted — disk is the source of truth.
 */
async function migrateSpecDir(specPath: string): Promise<void> {
  const legacyDoc = path.join(specPath, 'design.md');
  const planDoc = path.join(specPath, 'plan.md');
  if (existsSync(legacyDoc) && !existsSync(planDoc)) {
    await fs.rename(legacyDoc, planDoc);
  }
  const metaPath = path.join(specPath, 'spec.json');
  if (!existsSync(metaPath)) return;
  try {
    const meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as SpecMeta;
    const phase = normalizePhase(meta.phase);
    if (phase === meta.phase) return;
    await fs.writeFile(metaPath, JSON.stringify({ ...meta, phase }, null, 2), 'utf8');
  } catch {
    // corrupt spec.json — listSpecs / readSpec surface it
  }
}

async function createSpec(
  root: string,
  name: string,
  kind: SpecKind,
  brief?: string
): Promise<SpecMeta> {
  const slug = slugify(name) || `spec-${Date.now()}`;
  const specsDir = path.join(root, '.octo', 'specs');
  await ensureDir(specsDir);

  let folder = slug;
  let n = 1;
  while (existsSync(path.join(specsDir, folder))) {
    folder = `${slug}-${++n}`;
  }
  const specPath = path.join(specsDir, folder);
  await ensureDir(specPath);

  const now = new Date().toISOString();
  const meta: SpecMeta = {
    id: folder,
    name,
    kind,
    phase: 'requirements',
    path: specPath,
    createdAt: now,
    updatedAt: now,
    ...(brief?.trim() ? { brief: brief.trim() } : {}),
  };

  // The document starts **empty**, not as a skeleton of `<placeholder>` tokens.
  // A template reads as content the moment it is on screen: it hides whether
  // anything has been written, it is what Claude has to delete before it can
  // write, and its literal tokens were the only thing telling the gate bar
  // "this has not been authored yet". An empty file says all of that plainly,
  // and the format lives where it belongs now — in the drafting prompt and the
  // `spec-*-format` skills.
  const initialFile = kind === 'feature' ? 'requirements.md' : 'bugfix.md';
  await fs.writeFile(path.join(specPath, initialFile), '', 'utf8');
  await fs.writeFile(path.join(specPath, 'spec.json'), JSON.stringify(meta, null, 2), 'utf8');

  try {
    upsertSpec(root, meta);
    recordSpecEvent(root, meta.id, { type: 'created', to_phase: meta.phase });
  } catch (e) {
    recordError({
      workspacePath: root,
      category: 'other',
      message: 'db: failed to record spec creation',
      details: { error: String(e) },
    });
  }

  return meta;
}

/** The spec's `spec.json` as it is on disk right now, or null if there isn't one. */
function readSpecMeta(root: string, id: string): SpecMeta | null {
  const metaPath = path.join(root, '.octo', 'specs', id, 'spec.json');
  if (!existsSync(metaPath)) return null;
  try {
    return JSON.parse(readFileSync(metaPath, 'utf8')) as SpecMeta;
  } catch {
    return null;
  }
}

function patchSpecMeta(root: string, id: string, patch: Partial<SpecMeta>): SpecMeta | null {
  const specPath = path.join(root, '.octo', 'specs', id);
  const metaPath = path.join(specPath, 'spec.json');
  if (!existsSync(metaPath)) return null;
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as SpecMeta;
  const next: SpecMeta = {
    ...meta,
    ...patch,
    path: specPath,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(metaPath, JSON.stringify(next, null, 2), 'utf8');
  try {
    upsertSpec(root, next);
  } catch {
    // non-fatal
  }
  return next;
}

/**
 * Record a spec's git / PR / review state for one repository. `where.specRoot`
 * is the workspace (where `.octo/specs` lives); it falls back to the folder git
 * ran in, which is the same place in a single-repo workspace.
 */
function patchSpecRepo(
  gitCwd: string,
  specId: string,
  where: { specRoot?: string | null; repoId?: string | null },
  patch: SpecRepoState
): SpecMeta | null {
  const root = where.specRoot || gitCwd;
  const metaPath = path.join(root, '.octo', 'specs', specId, 'spec.json');
  if (!existsSync(metaPath)) return null;
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as SpecMeta;
  return patchSpecMeta(root, specId, specRepoPatch(meta, where.repoId, patch));
}

/** `review.md` for the implicit repo, `review-<repo>.md` for a named one. */
const reviewFile = (repoId?: string | null) =>
  repoId && repoId !== IMPLICIT_REPO_ID ? `review-${repoId}.md` : 'review.md';

// ---------------------------------------------------------------------------
// The spec flow's bookkeeping and the document version history.

const VERSIONED: readonly SpecVersionedFile[] = ['requirements', 'bugfix', 'plan', 'tasks'];
/** Per document; the oldest go first. */
const VERSION_CAP = 30;

function setSpecFlow(root: string, id: string, patch: SpecFlowPatch): SpecMeta | null {
  const meta = readSpecMeta(root, id);
  if (!meta) return null;
  const next: Partial<SpecMeta> = {};
  if ('tasksApprovedAt' in patch) next.tasksApprovedAt = patch.tasksApprovedAt ?? undefined;
  if (patch.docBasis) next.docBasis = { ...meta.docBasis, ...patch.docBasis };
  return patchSpecMeta(root, id, next);
}

function versionsDir(root: string, id: string, file: SpecVersionedFile): string {
  if (!VERSIONED.includes(file)) throw new Error(`Not a versioned spec document: ${file}`);
  return path.join(root, '.octo', 'specs', id, 'versions', file);
}

async function readVersionIndex(dir: string): Promise<SpecDocVersion[]> {
  try {
    const list = JSON.parse(await fs.readFile(path.join(dir, 'index.json'), 'utf8'));
    return Array.isArray(list) ? (list as SpecDocVersion[]) : [];
  } catch {
    return [];
  }
}

/**
 * Save the document as it is now, before something replaces it. Nothing is
 * saved for an empty document, or for one identical to the newest version.
 */
async function snapshotSpecDoc(
  root: string,
  id: string,
  file: SpecVersionedFile,
  label: string
): Promise<SpecDocVersion | null> {
  const dir = versionsDir(root, id, file);
  const src = path.join(root, '.octo', 'specs', id, `${file}.md`);
  if (!existsSync(src)) return null;
  const content = await fs.readFile(src, 'utf8');
  if (!content.trim()) return null;
  await ensureDir(dir);
  const index = await readVersionIndex(dir);
  const newest = index[0];
  if (newest && existsSync(path.join(dir, newest.name))) {
    const prev = await fs.readFile(path.join(dir, newest.name), 'utf8');
    if (prev === content) return newest;
  }
  const at = new Date();
  const name = `${at.toISOString().replace(/[:.]/g, '-')}.md`;
  await fs.writeFile(path.join(dir, name), content, 'utf8');
  const entry: SpecDocVersion = { name, file, label: label.slice(0, 200), at: at.toISOString(), size: content.length };
  const kept = [entry, ...index];
  for (const old of kept.slice(VERSION_CAP)) {
    await fs.rm(path.join(dir, old.name), { force: true }).catch(() => undefined);
  }
  await fs.writeFile(path.join(dir, 'index.json'), JSON.stringify(kept.slice(0, VERSION_CAP), null, 2), 'utf8');
  return entry;
}

async function listSpecDocVersions(
  root: string,
  id: string,
  file: SpecVersionedFile
): Promise<SpecDocVersion[]> {
  const dir = versionsDir(root, id, file);
  return (await readVersionIndex(dir)).filter((v) => existsSync(path.join(dir, v.name)));
}

/** Put a saved version back — after saving what it replaces, so a restore is undoable too. */
async function restoreSpecDocVersion(
  root: string,
  id: string,
  file: SpecVersionedFile,
  name: string
): Promise<SpecMeta> {
  if (!/^[\w-]+\.md$/.test(name)) throw new Error('Bad version name.');
  const dir = versionsDir(root, id, file);
  const entry = (await readVersionIndex(dir)).find((v) => v.name === name);
  if (!entry) throw new Error('That version no longer exists.');
  const content = await fs.readFile(path.join(dir, name), 'utf8');
  await snapshotSpecDoc(root, id, file, `Before restoring the version of ${entry.at.slice(0, 16).replace('T', ' ')}`);
  return writeSpecFile(root, id, file, content);
}

async function readSpec(root: string, id: string) {
  const specPath = path.join(root, '.octo', 'specs', id);
  await migrateSpecDir(specPath);
  const meta = JSON.parse(await fs.readFile(path.join(specPath, 'spec.json'), 'utf8')) as SpecMeta;
  const files: Record<string, string> = {};
  for (const f of ['requirements.md', 'bugfix.md', 'plan.md', 'tasks.md']) {
    const fp = path.join(specPath, f);
    if (existsSync(fp)) files[f.replace('.md', '')] = await fs.readFile(fp, 'utf8');
  }
  return { meta, files };
}

async function writeSpecFile(root: string, id: string, file: string, content: string) {
  const specPath = path.join(root, '.octo', 'specs', id);
  const filePath = path.join(specPath, `${file}.md`);
  await fs.writeFile(filePath, content, 'utf8');
  const metaPath = path.join(specPath, 'spec.json');
  const meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as SpecMeta;
  meta.updatedAt = new Date().toISOString();
  meta.path = specPath;
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  try {
    upsertSpec(root, meta);
    recordSpecEvent(root, id, { type: 'edited', file });
  } catch {
    // non-fatal
  }
  void maybeFireHooks('file-save-in-app', {
    root,
    specId: id,
    specKind: meta.kind,
    fileHints: [filePath],
  });
  return meta;
}

async function advanceSpec(root: string, id: string) {
  const specPath = path.join(root, '.octo', 'specs', id);
  const metaPath = path.join(specPath, 'spec.json');
  const meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as SpecMeta;
  const order: SpecPhase[] = ['requirements', 'plan', 'build', 'done'];
  const from = normalizePhase(meta.phase);
  const next = order[Math.min(order.indexOf(from) + 1, order.length - 1)];
  meta.phase = next;
  meta.updatedAt = new Date().toISOString();
  meta.path = specPath;

  // Empty for the same reason requirements.md is — see `createSpec`. The Plan
  // gate already refuses a plan with no usable `## Tasks`, so an empty file
  // cannot be approved by accident either.
  if (next === 'plan' && !existsSync(path.join(specPath, 'plan.md'))) {
    await fs.writeFile(path.join(specPath, 'plan.md'), '', 'utf8');
  }
  if (next === 'build' && (await needsTasksDoc(specPath, meta.name))) {
    // Approving the plan derives tasks.md from its `## Tasks` section: the plan
    // is the intent, tasks.md is the live state the runner ticks. The template
    // is only a fallback for a spec advanced without a usable task list (the
    // Plan gate blocks that in the UI, but hooks and Quick Plan advance too).
    const planPath = path.join(specPath, 'plan.md');
    const planMd = existsSync(planPath) ? await fs.readFile(planPath, 'utf8') : '';
    await fs.writeFile(
      path.join(specPath, 'tasks.md'),
      tasksDocFromPlan(meta.name, planMd) ?? tasksTemplate(meta.name),
      'utf8'
    );
    meta.docBasis = { ...meta.docBasis, tasks: tasksBasis(planMd) };
  }
  // A plan approved (again) has a task list nobody has read yet.
  if (next === 'build') delete meta.tasksApprovedAt;
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  try {
    upsertSpec(root, meta);
    recordSpecEvent(root, id, { type: 'advanced', from_phase: from, to_phase: next });
  } catch {
    // non-fatal
  }
  // Fire hooks: spec-advance always, plus spec-done when the spec is complete.
  void maybeFireHooks('spec-advance', { root, specId: id, specKind: meta.kind });
  if (next === 'done') {
    void maybeFireHooks('spec-done', { root, specId: id, specKind: meta.kind });
  }
  return meta;
}

/**
 * Set a spec to an explicit phase — back (reopen) or forward (skip a gate). A
 * deliberate manual move: it records the event but fires **no hooks**, unlike
 * `advanceSpec`.
 */
async function setSpecPhase(root: string, id: string, phase: SpecPhase) {
  const specPath = path.join(root, '.octo', 'specs', id);
  const metaPath = path.join(specPath, 'spec.json');
  const meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as SpecMeta;
  const order: SpecPhase[] = ['requirements', 'plan', 'build', 'done'];
  const from = normalizePhase(meta.phase);
  meta.phase = phase;
  meta.updatedAt = new Date().toISOString();
  meta.path = specPath;
  // A phase can be reached by hand without passing its gate (the spec's
  // *Move to* menu), so the document that gate would have created is created
  // here too — same rules as `advanceSpec`. Nothing written is overwritten.
  const reaches = (p: SpecPhase) => order.indexOf(phase) >= order.indexOf(p);
  if (reaches('plan') && !existsSync(path.join(specPath, 'plan.md'))) {
    await fs.writeFile(path.join(specPath, 'plan.md'), '', 'utf8');
  }
  if (reaches('build') && (await needsTasksDoc(specPath, meta.name))) {
    const planMd = await fs.readFile(path.join(specPath, 'plan.md'), 'utf8').catch(() => '');
    await fs.writeFile(
      path.join(specPath, 'tasks.md'),
      tasksDocFromPlan(meta.name, planMd) ?? tasksTemplate(meta.name),
      'utf8'
    );
    meta.docBasis = { ...meta.docBasis, tasks: tasksBasis(planMd) };
  }
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  try {
    upsertSpec(root, meta);
    const reverted = order.indexOf(phase) < order.indexOf(from);
    recordSpecEvent(root, id, {
      type: reverted ? 'reverted' : 'advanced',
      from_phase: from,
      to_phase: phase,
    });
  } catch {
    // non-fatal
  }
  return meta;
}

/**
 * Permanently delete a spec: remove its on-disk directory
 * (`.octo/specs/<id>/`) and every mirrored DB row (events, runs + run
 * files/errors, hook runs). Disk is the source of truth; the DB cascade keeps
 * history/analytics from dangling.
 */
async function removeSpec(root: string, id: string): Promise<void> {
  const specPath = path.join(root, '.octo', 'specs', id);
  if (existsSync(specPath)) {
    await fs.rm(specPath, { recursive: true, force: true });
  }
  try {
    deleteSpec(root, id);
  } catch {
    // DB mirror is best-effort; the on-disk removal is what matters.
  }
}

/** The user's own words, quoted at the top of the doc they seed. */
function briefBlock(brief?: string) {
  const t = brief?.trim();
  if (!t) return '';
  return `\n${t
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n')}\n`;
}

// ---------- Wholesale reset (Settings › Danger zone) ----------

/** The two spec roots a workspace can have: the current one and the pre-rename one. */
function specRoots(root: string) {
  return [
    { dir: path.join(root, '.octo', 'specs'), legacy: false },
    { dir: path.join(root, '.kraken', 'specs'), legacy: true },
  ];
}

/** Spec folders on disk + history rows, so the UI can say what a reset removes. */
async function dataUsage(root: string): Promise<DataUsage> {
  const counts = { specsOnDisk: 0, legacySpecsOnDisk: 0 };
  for (const { dir, legacy } of specRoots(root)) {
    if (!existsSync(dir)) continue;
    const items = await fs.readdir(dir, { withFileTypes: true });
    const n = items.filter((i) => i.isDirectory()).length;
    if (legacy) counts.legacySpecsOnDisk += n;
    else counts.specsOnDisk += n;
  }
  return { ...counts, workspace: historyCounts(root), all: historyCounts() };
}

/**
 * Start clean: delete the spec folders on disk and the mirrored history rows.
 *
 * Deliberately scoped to **the data the SDD loop produces**. It never touches
 * settings, the stored API key, agents, skills, hooks or
 * steering — wiping those would cost the user their setup, not their clutter.
 * Refuses while agents are still running, so nothing writes a spec back after
 * the delete.
 */
async function resetData(root: string, opts: DataResetOptions): Promise<DataResetReport> {
  if (activeStreams.size > 0) {
    throw new Error(
      `${activeStreams.size} run(s) still active — stop them from Activity › Runs before resetting.`
    );
  }
  const report: DataResetReport = { specsDeleted: 0, legacySpecsDeleted: 0, history: null };

  if (opts.specs) {
    for (const { dir, legacy } of specRoots(root)) {
      if (!existsSync(dir)) continue;
      const base = path.resolve(dir);
      for (const item of await fs.readdir(dir, { withFileTypes: true })) {
        if (!item.isDirectory()) continue;
        const target = path.resolve(base, item.name);
        // Never rm outside the specs directory, whatever readdir hands back.
        if (!target.startsWith(base + path.sep)) continue;
        await fs.rm(target, { recursive: true, force: true });
        if (legacy) report.legacySpecsDeleted++;
        else report.specsDeleted++;
      }
    }
  }

  if (opts.history) {
    report.history = clearHistory(opts.historyScope === 'all' ? undefined : root);
  }

  return report;
}

/**
 * Should entering Build write `tasks.md`? Yes when it is missing, and when it is
 * still the untouched placeholder: a spec moved to Build before its plan had a
 * `## Tasks` would otherwise keep the placeholder after the plan got one.
 */
async function needsTasksDoc(specPath: string, name: string): Promise<boolean> {
  const tasksPath = path.join(specPath, 'tasks.md');
  if (!existsSync(tasksPath)) return true;
  return (await fs.readFile(tasksPath, 'utf8')).trim() === tasksTemplate(name).trim();
}

function tasksTemplate(name: string) {
  return `# Tasks — ${name}

Tasks with no dependencies run in **Wave 1**. Dependents follow in later waves.

## Wave 1
- [ ] T1: <smallest verifiable change> — _outcome: ..._
- [ ] T2: <independent change> — _outcome: ..._

## Wave 2 (depends on T1)
- [ ] T3: <change> — _outcome: ..._

## Verification
- [ ] All acceptance criteria mapped to at least one task.
- [ ] Tests added or updated.
`;
}

// ---------- Skills (Claude Code compatible) ----------

/**
 * Where a library kind (`agents` / `skills`) is read from, in precedence
 * order. `all` adds each repository's own `.claude/` in a multi-repo workspace —
 * tagged with its repo, never merged by name, because which one applies depends
 * on where a run stands (`resolveForRepo`).
 */
function libraryReadDirs(root: string, kind: 'agents' | 'skills', all?: boolean) {
  const dirs: { dir: string; scope: 'workspace' | 'global'; repo?: string }[] = [
    { dir: path.join(root, '.claude', kind), scope: 'workspace' },
  ];
  if (all) {
    for (const r of listWorkspaceRepos(root)) {
      if (r.id === IMPLICIT_REPO_ID || r.missing || r.path === root) continue;
      dirs.push({ dir: path.join(r.path, '.claude', kind), scope: 'workspace', repo: r.id });
    }
  }
  dirs.push({ dir: path.join(app.getPath('home'), '.claude', kind), scope: 'global' });
  return dirs;
}

async function listSkills(root: string, opts: { all?: boolean } = {}): Promise<SkillMeta[]> {
  const dirs = libraryReadDirs(root, 'skills', opts.all);
  const out: SkillMeta[] = [];
  const seen = new Set<string>();
  for (const { dir, scope, repo } of dirs) {
    if (!existsSync(dir)) continue;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      // Skill managers (`npx skills add`) install into ~/.agents/skills and
      // symlink the entry here, and readdir reports a symlink as neither a
      // directory nor a file — so accept both and let the SKILL.md probe
      // (which follows the link) decide whether it's really a skill.
      if (!e.isDirectory() && !e.isSymbolicLink()) continue;
      const skillFile = path.join(dir, e.name, 'SKILL.md');
      if (!existsSync(skillFile)) continue;
      try {
        const raw = await fs.readFile(skillFile, 'utf8');
        const fm = matter(raw);
        const name = (fm.data.name as string) ?? e.name;
        const key = `${repo ?? ''}\n${name}`;
        if (seen.has(key)) continue; // workspace takes priority
        seen.add(key);
        out.push({
          name,
          description: (fm.data.description as string) ?? '',
          scope,
          ...(repo ? { repo } : {}),
          path: skillFile,
          body: fm.content,
        });
      } catch {
        // skip
      }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Agents (Claude Code compatible) ----------

async function listAgents(root: string, opts: { all?: boolean } = {}): Promise<AgentMeta[]> {
  const dirs = libraryReadDirs(root, 'agents', opts.all);
  const out: AgentMeta[] = [];
  const seen = new Set<string>();
  for (const { dir, scope, repo } of dirs) {
    if (!existsSync(dir)) continue;
    const files = await fs.readdir(dir);
    for (const f of files) {
      if (!f.endsWith('.md')) continue;
      try {
        const raw = await fs.readFile(path.join(dir, f), 'utf8');
        const fm = matter(raw);
        const name = (fm.data.name as string) ?? f.replace('.md', '');
        const key = `${repo ?? ''}\n${name}`;
        if (seen.has(key)) continue; // workspace takes priority
        seen.add(key);
        out.push({
          name,
          description: (fm.data.description as string) ?? '',
          model: fm.data.model as string | undefined,
          tools: Array.isArray(fm.data.tools)
            ? (fm.data.tools as string[])
            : typeof fm.data.tools === 'string'
              ? (fm.data.tools as string).split(',').map((s) => s.trim())
              : undefined,
          scope,
          ...(repo ? { repo } : {}),
          path: path.join(dir, f),
          body: fm.content,
        });
      } catch {
        // skip
      }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The two directories a library item may be deleted from: the workspace's
 * `.claude/<kind>` and the global `~/.claude/<kind>`. The path arrives from the
 * renderer, so it is resolved and compared here rather than trusted.
 */
function libraryDirs(root: string, kind: 'agents' | 'skills'): string[] {
  return libraryReadDirs(root, kind, true).map((d) => path.resolve(d.dir));
}

/** Delete one agent file. Refuses anything that is not `<agents dir>/<name>.md`. */
async function deleteAgent(root: string, filePath: string): Promise<void> {
  const file = path.resolve(filePath);
  if (
    !root ||
    !file.endsWith('.md') ||
    !libraryDirs(root, 'agents').includes(path.dirname(file))
  ) {
    throw new Error('Refusing to delete a file outside .claude/agents');
  }
  if (existsSync(file)) await fs.rm(file);
}

/**
 * Delete one skill — the whole `<skills dir>/<name>/` directory, addressed by
 * its `SKILL.md`. A skill installed by a skill manager is a symlink into
 * `~/.agents/skills`: only the link is removed, never the directory behind it.
 */
async function deleteSkill(root: string, skillFile: string): Promise<void> {
  const file = path.resolve(skillFile);
  const dir = path.dirname(file);
  if (
    !root ||
    path.basename(file) !== 'SKILL.md' ||
    !libraryDirs(root, 'skills').includes(path.dirname(dir))
  ) {
    throw new Error('Refusing to delete a directory outside .claude/skills');
  }
  const stat = await fs.lstat(dir).catch(() => null);
  if (!stat) return;
  if (stat.isSymbolicLink()) await fs.unlink(dir);
  else await fs.rm(dir, { recursive: true });
}

// ---------- Steering files ----------

/** Convert a simple glob (supports ** and *) to a RegExp. */
function globToRegExp(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\0') // placeholder for **
    .replace(/\*/g, '[^/]*')
    .replace(/\0/g, '.*');
  return new RegExp(`(^|/)${escaped}$`);
}

function matchesGlob(filePath: string, glob: string): boolean {
  try {
    return globToRegExp(glob).test(filePath.replace(/\\/g, '/'));
  } catch {
    return false;
  }
}

async function listSteering(root: string): Promise<SteeringFile[]> {
  const dirs = [
    { dir: path.join(root, '.octo', 'steering'), scope: 'workspace' as const },
    { dir: path.join(app.getPath('home'), '.octo', 'steering'), scope: 'global' as const },
  ];
  const out: SteeringFile[] = [];
  const seen = new Set<string>();

  // Implicit AGENTS.md / CLAUDE.md at the workspace root behave as `always` steering.
  for (const implicit of ['AGENTS.md', 'CLAUDE.md']) {
    const fp = path.join(root, implicit);
    if (existsSync(fp)) {
      try {
        const body = await fs.readFile(fp, 'utf8');
        out.push({
          name: implicit,
          description: `Root ${implicit} (always included)`,
          inclusion: 'always',
          scope: 'workspace',
          path: fp,
          body,
          editable: false,
        });
        seen.add(implicit);
      } catch {
        // skip
      }
    }
  }

  for (const { dir, scope } of dirs) {
    if (!existsSync(dir)) continue;
    const files = await fs.readdir(dir);
    for (const f of files) {
      if (!f.endsWith('.md')) continue;
      try {
        const raw = await fs.readFile(path.join(dir, f), 'utf8');
        const fm = matter(raw);
        const name = (fm.data.name as string) ?? f.replace('.md', '');
        if (seen.has(name)) continue; // workspace + earlier scope wins
        seen.add(name);
        const inclusion = (fm.data.inclusion as SteeringInclusion) ?? 'always';
        out.push({
          name,
          description: (fm.data.description as string) ?? '',
          inclusion,
          fileMatch: (fm.data.fileMatch as string) ?? undefined,
          scope,
          path: path.join(dir, f),
          body: fm.content,
          editable: true,
        });
      } catch {
        // skip
      }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Assemble the steering block injected into a run's system prompt.
 * - always: always included
 * - fileMatch: included when any fileHint matches the glob
 * - manual: included when its `#name` appears in manualRefs
 * - auto: surfaced as a name+description menu line (model self-selects)
 */
async function composeSteeringSystem(
  root: string | null | undefined,
  opts: {
    files?: string[];
    manualRefs?: string[];
    cliLoadsClaudeMd?: boolean;
    /** Ready-made blocks to include as well — a repository's own AGENTS.md / CLAUDE.md. */
    extra?: string[];
  } = {}
): Promise<string> {
  if (!root) return '';
  let steering: SteeringFile[];
  try {
    steering = await listSteering(root);
  } catch {
    return '';
  }
  if (steering.length === 0 && !opts.extra?.length) return '';

  const files = opts.files ?? [];
  const manualRefs = (opts.manualRefs ?? []).map((r) => r.replace(/^#/, ''));
  const included: string[] = [];
  const autoMenu: string[] = [];

  for (const s of steering) {
    // The CLI reads the workspace's CLAUDE.md by itself, from the run's cwd.
    // Injecting it here as well sent it twice on every run.
    if (opts.cliLoadsClaudeMd && s.path === path.join(root, 'CLAUDE.md')) continue;
    // A pinned/manual-referenced doc is force-included regardless of its mode —
    // "keep this in context now". This is what the Steering Studio's pin does.
    if (manualRefs.includes(s.name)) {
      included.push(`# Steering: ${s.name}\n\n${s.body.trim()}`);
      continue;
    }
    if (s.inclusion === 'always') {
      included.push(`# Steering: ${s.name}\n\n${s.body.trim()}`);
    } else if (s.inclusion === 'fileMatch' && s.fileMatch) {
      if (files.some((f) => matchesGlob(f, s.fileMatch!))) {
        included.push(`# Steering: ${s.name}\n\n${s.body.trim()}`);
      }
    } else if (s.inclusion === 'manual') {
      if (manualRefs.includes(s.name)) {
        included.push(`# Steering: ${s.name}\n\n${s.body.trim()}`);
      }
    } else if (s.inclusion === 'auto') {
      autoMenu.push(`- #${s.name}: ${s.description ?? ''}`);
    }
  }

  included.push(...(opts.extra ?? []));
  if (autoMenu.length) {
    included.push(
      `# Available steering (reference with #name if relevant)\n\n${autoMenu.join('\n')}`
    );
  }
  if (included.length === 0) return '';
  return `<project-steering>\n${included.join('\n\n---\n\n')}\n</project-steering>`;
}

async function seedDefaultSteering(root: string, opts?: SeedOpts): Promise<SeedReport> {
  const dir = path.join(root, '.octo', 'steering');
  await ensureDir(dir);
  const files = defaultSteeringLibrary();
  const report = emptyReport();
  for (const [name, body] of Object.entries(files)) {
    const fp = path.join(dir, name);
    await seedDefaultFile(fp, `steering/${name}`, body, seedLedger, report, opts);
  }
  seedLedger.flush();
  return report;
}

/** Resolve the `.octo/steering` directory for a scope. */
function steeringDir(root: string, scope: 'workspace' | 'global'): string {
  return scope === 'global'
    ? path.join(app.getPath('home'), '.octo', 'steering')
    : path.join(root, '.octo', 'steering');
}

/** Create or update a steering doc as a frontmatter markdown file. */
async function writeSteering(root: string, input: SteeringWriteInput): Promise<SteeringFile> {
  const scope = input.scope;
  const dir = steeringDir(root, scope);
  await ensureDir(dir);
  const slug = slugify(input.name) || `steering-${Date.now()}`;
  const file = path.join(dir, `${slug}.md`);

  // gray-matter frontmatter; drop empty optional fields for a clean file.
  const data: Record<string, unknown> = { inclusion: input.inclusion };
  if (input.description) data.description = input.description;
  if (input.inclusion === 'fileMatch' && input.fileMatch) data.fileMatch = input.fileMatch;
  if (input.name !== slug) data.name = input.name;
  const contents = matter.stringify(`\n${input.body.trim()}\n`, data);
  await fs.writeFile(file, contents, 'utf8');

  // On rename/scope change, remove the previous file (only within a steering dir).
  if (input.prevPath && input.prevPath !== file && isInSteeringDir(input.prevPath)) {
    if (existsSync(input.prevPath)) await fs.rm(input.prevPath);
  }

  return {
    name: input.name,
    description: input.description ?? '',
    inclusion: input.inclusion,
    fileMatch: input.inclusion === 'fileMatch' ? input.fileMatch : undefined,
    scope,
    path: file,
    body: input.body,
    editable: true,
  };
}

/** True when a path lives under any `.octo/steering` directory (guards deletes). */
function isInSteeringDir(p: string): boolean {
  const norm = p.replace(/\\/g, '/');
  return norm.includes('/.octo/steering/');
}

/** Delete a steering doc. Refuses paths outside `.octo/steering` (e.g. root CLAUDE.md). */
async function deleteSteering(filePath: string): Promise<void> {
  if (!isInSteeringDir(filePath)) {
    throw new Error('Refusing to delete a file outside .octo/steering');
  }
  if (existsSync(filePath)) await fs.rm(filePath);
}

/** Pinned manual-steering doc names for a workspace. */
function getSteeringPins(root: string | null | undefined): string[] {
  if (!root) return [];
  return store.get('steeringPins')?.[root] ?? [];
}

function setSteeringPins(root: string, names: string[]): string[] {
  const all = store.get('steeringPins') ?? {};
  const deduped = Array.from(new Set(names));
  store.set('steeringPins', { ...all, [root]: deduped });
  return deduped;
}

// ---------- Hooks (Octo-native agent hooks) ----------

const HOOK_COOLDOWN_MS = 4000;
const hookCooldown = new Map<string, number>(); // hookId -> last fire ms
// requestId -> info, so emit() can finalize hook runs + notify the renderer.
const hookRequestIds = new Map<
  string,
  { hookId: string; trigger: HookTrigger; specId: string | null; root: string }
>();

function getMainSender(): Electron.WebContents | null {
  return mainWindow?.webContents ?? null;
}

function emitHookEvent(ev: HookFireEvent) {
  getMainSender()?.send('hook:event', ev);
}

/** Called from emit() when a Claude run finishes; records + notifies if it was a hook run. */
function finalizeHookRun(requestId: string, type: 'done' | 'error', error?: string) {
  const info = hookRequestIds.get(requestId);
  if (!info) return;
  hookRequestIds.delete(requestId);
  try {
    recordHookRun({
      workspacePath: info.root,
      hookId: info.hookId,
      trigger: info.trigger,
      runId: requestId,
      specId: info.specId,
      status: type,
    });
  } catch {
    // non-fatal
  }
  emitHookEvent({
    hookId: info.hookId,
    requestId,
    trigger: info.trigger,
    type,
    specId: info.specId,
    error,
  });
}

async function listHooks(root: string): Promise<HookConfig[]> {
  const dirs = [
    { dir: path.join(root, '.octo', 'hooks'), scope: 'workspace' as const },
    { dir: path.join(app.getPath('home'), '.octo', 'hooks'), scope: 'global' as const },
  ];
  const out: HookConfig[] = [];
  const seen = new Set<string>();
  for (const { dir, scope } of dirs) {
    if (!existsSync(dir)) continue;
    const files = await fs.readdir(dir);
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      try {
        const raw = await fs.readFile(path.join(dir, f), 'utf8');
        const parsed = JSON.parse(raw) as HookConfig;
        const id = parsed.id ?? f.replace('.json', '');
        if (seen.has(id)) continue; // workspace wins
        seen.add(id);
        out.push({ ...parsed, id, scope, path: path.join(dir, f) });
      } catch {
        // skip malformed
      }
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

async function writeHook(root: string, hook: HookConfig): Promise<HookConfig> {
  const dir = path.join(root, '.octo', 'hooks');
  await ensureDir(dir);
  const id = hook.id || `hook-${Date.now()}`;
  const file = path.join(dir, `${id}.json`);
  // Persist only the portable fields (drop runtime scope/path).
  const { scope: _s, path: _p, ...rest } = hook;
  const toWrite = { ...rest, id };
  await fs.writeFile(file, JSON.stringify(toWrite, null, 2), 'utf8');
  return { ...toWrite, scope: 'workspace', path: file } as HookConfig;
}

async function deleteHook(root: string, id: string): Promise<void> {
  const file = path.join(root, '.octo', 'hooks', `${id}.json`);
  if (existsSync(file)) await fs.rm(file);
}

async function toggleHook(root: string, id: string, enabled: boolean): Promise<void> {
  const hooks = await listHooks(root);
  const hook = hooks.find((h) => h.id === id);
  if (!hook) return;
  await writeHook(root, { ...hook, enabled });
}

function composeHookSystem(
  hook: HookConfig,
  ctx: HookFireContext,
  agentBody: string,
  multi = false
): string {
  const parts: string[] = [];
  if (agentBody) parts.push(agentBody);
  parts.push(`# Hook: ${hook.title}`);
  if (hook.description) parts.push(hook.description);
  if (ctx.specId) {
    // Absolute in a multi-repo workspace: the run may be standing in one of the
    // repositories, where a path relative to the workspace means nothing.
    const specRel = multi
      ? path.join(ctx.root, '.octo', 'specs', ctx.specId)
      : path.join('.octo', 'specs', ctx.specId);
    parts.push(
      `This hook fired for spec \`${ctx.specId}\`. Relevant files live under \`${specRel}/\` ` +
        `(requirements.md / bugfix.md, plan.md, tasks.md).`
    );
  }
  if (ctx.fileHints && ctx.fileHints.length) {
    parts.push(
      `Changed/relevant files:\n${ctx.fileHints.map((f) => `- ${f}`).join('\n')}\n\n` +
        `Keep to these files. Read something else only when one of them calls into it and you ` +
        `cannot judge the change without it — do not survey the repository.`
    );
  }
  if (hook.instructions) parts.push(`## Instructions\n\n${hook.instructions}`);
  return parts.join('\n\n---\n\n');
}

async function fireHook(hook: HookConfig, trigger: HookTrigger, ctx: HookFireContext) {
  const root = ctx.root;
  if (hook.actionType === 'run-command') {
    if (!hook.command) return;
    const isWin = process.platform === 'win32';
    const shellBin = isWin ? 'cmd' : process.env.SHELL || '/bin/sh';
    const shellArgs = isWin ? ['/c', hook.command] : ['-c', hook.command];
    // One stable requestId for the whole command lifecycle, so started/done
    // pair up for any waiter tracking this hook.
    const cmdReqId = `cmd-${hook.id}-${Date.now()}`;
    try {
      const child = spawn(shellBin, shellArgs, {
        cwd: existsSync(root) ? root : app.getPath('home'),
        env: { ...process.env, PATH: expandedPath() },
      });
      emitHookEvent({
        hookId: hook.id,
        requestId: cmdReqId,
        trigger,
        type: 'started',
        specId: ctx.specId ?? null,
      });
      child.on('close', (code) => {
        recordHookRun({
          workspacePath: root,
          hookId: hook.id,
          trigger,
          specId: ctx.specId ?? null,
          status: code === 0 ? 'done' : 'error',
        });
        emitHookEvent({
          hookId: hook.id,
          requestId: cmdReqId,
          trigger,
          type: code === 0 ? 'done' : 'error',
          specId: ctx.specId ?? null,
          error: code === 0 ? undefined : `command exited with code ${code}`,
        });
      });
    } catch (err) {
      recordHookRun({
        workspacePath: root,
        hookId: hook.id,
        trigger,
        specId: ctx.specId ?? null,
        status: 'error',
      });
      emitHookEvent({
        hookId: hook.id,
        requestId: cmdReqId,
        trigger,
        type: 'error',
        specId: ctx.specId ?? null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  // ask-claude
  const sender = getMainSender();
  if (!sender) return;
  const repos = listWorkspaceRepos(root);
  const multi = isMultiRepo(repos);
  const inSpecs = (rel: string) => rel.startsWith(path.join('.octo', 'specs'));
  const afterWork = trigger === 'wave-complete' || trigger === 'task-complete';

  // In a workspace of several repositories a hook that follows the work runs
  // once per repository that work touched, standing inside it — "run the
  // typecheck", "update the CHANGELOG at the root" only mean something there.
  type Target = { repo: WorkspaceRepo | null; files: string[] };
  let targets: Target[] = [{ repo: null, files: ctx.fileHints ?? [] }];
  if (!ctx.fileHints?.length && ctx.specId && (afterWork || (multi && trigger === 'spec-done'))) {
    try {
      const written = afterWork
        ? taskFilesSinceHook(root, ctx.specId, hook.id)
        : listSpecFiles({ workspacePath: root, specId: ctx.specId })
            .filter((f) => !/^read$/.test(f.ops ?? ''))
            .map((f) => f.path);
      if (!multi) {
        // A hook that follows task work is told which files that work wrote, so it
        // reviews those instead of rediscovering them.
        const files = written
          .map((f) => (path.isAbsolute(f) ? path.relative(root, f) : f))
          .filter((f) => f && !f.startsWith('..') && !inSpecs(f));
        targets = [{ repo: null, files: files.slice(0, 80) }];
      } else {
        const byRepo = new Map<string, Target>();
        for (const f of written) {
          const hit = path.isAbsolute(f) ? repoForPath(repos, f) : null;
          if (!hit || !hit.rel || (hit.repo.path === root && inSpecs(hit.rel))) continue;
          const t = byRepo.get(hit.repo.id) ?? { repo: hit.repo, files: [] };
          t.files.push(hit.rel);
          byRepo.set(hit.repo.id, t);
        }
        if (byRepo.size) targets = [...byRepo.values()].map((t) => ({ ...t, files: t.files.slice(0, 80) }));
      }
    } catch {
      // best-effort: the hook still runs, just without the list
    }
  }

  let agents: AgentMeta[] = [];
  if (hook.agent) {
    try {
      agents = await listAgents(root, { all: true });
    } catch {
      // best-effort
    }
  }
  const userText = hook.instructions ?? hook.title;
  const stamp = Date.now();
  // Announce every run before starting any: a waiter counts `started` against
  // `done`, and must not see the first finish before the last one is known.
  const launches = targets.map((target, i) => {
    const requestId = `hook-${hook.id}-${stamp}${targets.length > 1 ? `-${i}` : ''}`;
    hookRequestIds.set(requestId, { hookId: hook.id, trigger, specId: ctx.specId ?? null, root });
    emitHookEvent({ hookId: hook.id, requestId, trigger, type: 'started', specId: ctx.specId ?? null });
    return { target, requestId };
  });
  for (const { target, requestId } of launches) {
    const repo = target.repo;
    const runCtx: HookFireContext = { ...ctx, fileHints: target.files.length ? target.files : undefined };
    const agentBody = hook.agent
      ? (resolveForRepo(agents, repo?.id ?? null).find((a) => a.name === hook.agent)?.body ?? '')
      : '';
    void streamClaude(sender, {
      requestId,
      source: `hook:${hook.id}:${trigger}`,
      kind: 'hook',
      specId: ctx.specId ?? null,
      agent: hook.agent ?? null,
      cwd: repo ? repo.path : root,
      workspaceRoot: root,
      repoId: repo ? repo.id : null,
      addDirs: runDirs(repos, root, repo),
      fileHints: repo ? target.files.map((f) => path.join(repo.path, f)) : runCtx.fileHints,
      system: composeHookSystem(hook, runCtx, agentBody, multi),
      messages: [{ role: 'user', content: userText }],
    });
  }
}

/**
 * The folders a run needs beyond its cwd, in a workspace of several
 * repositories: every other repository, and the workspace folder itself (the
 * spec documents live there) when the run starts inside one of them.
 */
function runDirs(repos: WorkspaceRepo[], root: string, repo: WorkspaceRepo | null): string[] {
  if (!isMultiRepo(repos)) return [];
  const cwd = repo ? repo.path : root;
  const dirs = repos.filter((r) => !r.missing && r.path !== cwd).map((r) => r.path);
  if (repo) dirs.push(root);
  // A folder already under the cwd is reachable without being named.
  return [...new Set(dirs)].filter((d) => !isInside(cwd, d));
}

/**
 * Loop-guard: hook runs write files through the Claude CLI directly (not via the
 * fs:write IPC), so file-save-in-app cannot be retriggered by a hook's own edits.
 * On top of that we enforce a per-hook cooldown.
 */
async function maybeFireHooks(trigger: HookTrigger, ctx: HookFireContext) {
  let hooks: HookConfig[];
  try {
    hooks = await listHooks(ctx.root);
  } catch {
    return;
  }
  for (const hook of hooks) {
    if (!hook.enabled || hook.trigger !== trigger) continue;
    if (hook.specKind && ctx.specKind && hook.specKind !== ctx.specKind) continue;
    if (hook.fileGlob && ctx.fileHints && ctx.fileHints.length) {
      if (!ctx.fileHints.some((f) => matchesGlob(f, hook.fileGlob!))) continue;
    }
    const last = hookCooldown.get(hook.id) ?? 0;
    if (Date.now() - last < HOOK_COOLDOWN_MS) continue;
    hookCooldown.set(hook.id, Date.now());
    await fireHook(hook, trigger, ctx);
  }
}

/** One-shot Claude call that converts a natural-language description into a HookConfig JSON. */
async function generateHookFromNl(root: string, description: string): Promise<void> {
  const sender = getMainSender();
  if (!sender) return;
  const requestId = `hookgen-${Date.now()}`;
  const system = `You generate a Octo hook config from a description. Reply with ONLY a JSON object (no prose, no code fences) matching:
{"id": "kebab-id", "title": "...", "description": "...", "trigger": "spec-advance|spec-done|task-complete|wave-complete|file-save-in-app|manual", "enabled": true, "actionType": "ask-claude|run-command", "agent": "agent-name-or-null", "instructions": "prompt for ask-claude", "command": "shell for run-command", "blocking": false}
Write the JSON file to .octo/hooks/<id>.json using the Write tool, then stop.`;
  void streamClaude(sender, {
    requestId,
    source: 'hook:generate',
    cwd: root,
    system,
    messages: [{ role: 'user', content: description }],
  });
}

async function seedDefaultHooks(root: string, opts?: SeedOpts): Promise<SeedReport> {
  const dir = path.join(root, '.octo', 'hooks');
  await ensureDir(dir);
  const hooks = defaultHooksLibrary();
  const report = emptyReport();
  for (const hook of hooks) {
    const file = path.join(dir, `${hook.id}.json`);
    const body = JSON.stringify(hook, null, 2);
    await seedDefaultFile(file, `hooks/${hook.id}.json`, body, seedLedger, report, opts);
  }
  seedLedger.flush();
  return report;
}


// ---------- MCP servers ----------

function parseMcpServers(
  obj: unknown,
  scope: 'workspace' | 'global'
): McpServerMeta[] {
  if (!obj || typeof obj !== 'object') return [];
  const servers = (obj as Record<string, unknown>).mcpServers;
  if (!servers || typeof servers !== 'object') return [];
  const out: McpServerMeta[] = [];
  for (const [name, raw] of Object.entries(servers as Record<string, unknown>)) {
    const cfg = (raw ?? {}) as Record<string, unknown>;
    const url = cfg.url as string | undefined;
    const command = cfg.command as string | undefined;
    const type: McpServerMeta['type'] =
      cfg.type === 'sse' ? 'sse' : cfg.type === 'http' || (!command && url) ? 'http' : 'stdio';
    out.push({ name, type, command, url, scope });
  }
  return out;
}

/**
 * Every MCP server this workspace can reach, in precedence order.
 *
 * `~/.claude.json` holds servers in two places: a top-level `mcpServers`, and a
 * per-project one under `projects[<path>].mcpServers`. Claude Code reads both,
 * and a server added with `claude mcp add` inside a repo lands in the second —
 * so reading only the top level meant Octo could not see servers the user had
 * been using in that very directory all along.
 *
 * The project entry is scoped to this workspace, so it outranks the global one
 * and sits with `.mcp.json` at the workspace tier.
 */
async function listMcpServers(root?: string | null): Promise<McpServerMeta[]> {
  const out: McpServerMeta[] = [];
  const seen = new Set<string>();
  const home = app.getPath('home');
  const sources: Array<{ file: string; scope: 'workspace' | 'global'; project?: string }> = [];
  if (root) {
    sources.push({ file: path.join(root, '.mcp.json'), scope: 'workspace' });
    sources.push({ file: path.join(home, '.claude.json'), scope: 'workspace', project: root });
  }
  sources.push({ file: path.join(home, '.claude.json'), scope: 'global' });
  sources.push({ file: path.join(home, '.mcp.json'), scope: 'global' });
  for (const { file, scope, project } of sources) {
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      const node = project
        ? ((parsed as Record<string, unknown>)?.projects as Record<string, unknown>)?.[project]
        : parsed;
      for (const s of parseMcpServers(node, scope)) {
        if (seen.has(s.name)) continue;
        seen.add(s.name);
        out.push(s);
      }
    } catch {
      // skip malformed
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Tickets: MCP-backed trackers ----------

/**
 * One search call per enabled tracker. Per provider, so one unreachable tracker
 * never hides the others. Without `query` it is the open list (done tickets
 * dropped); with one it is whatever the tracker's search matched, in any state.
 */
async function listTickets(root: string, limit: number, query?: string) {
  const q = query?.trim();
  const out: Array<{
    provider: TicketProviderConfig;
    tickets: TicketSummary[];
    error?: string;
  }> = [];
  for (const cfg of ticketProviders(root)) {
    if (!cfg.enabled) continue;
    const gap = missingConfig(cfg);
    if (gap) {
      out.push({ provider: cfg, tickets: [], error: gap });
      continue;
    }
    const tool = cfg.tools?.search ?? JIRA_TOOLS.search!;
    try {
      const { conn } = await ticketConnection(root, cfg.id);
      const res = await mcpCallTool(conn, tool, searchArgs(cfg, limit, q));
      if (!res.ok) {
        out.push({ provider: cfg, tickets: [], error: res.text || `${tool} failed.` });
        continue;
      }
      // `cloudId` is often the site URL itself, which is the only thing on
      // hand that can turn a Jira key into a link — the server sends none.
      const all = normalizeTicketList(res.structured, res.text, {
        id: cfg.id,
        label: cfg.label,
        site: cfg.defaults?.cloudId,
      });
      out.push({ provider: cfg, tickets: q ? all : all.filter((t) => !isDoneStatus(t.status)) });
    } catch (err) {
      out.push({ provider: cfg, tickets: [], ...failure(err) });
    }
  }
  return out;
}

function ticketProviders(root: string): TicketProviderConfig[] {
  return (store.get('ticketProviders') ?? {})[root] ?? [];
}

function saveTicketProviders(root: string, list: TicketProviderConfig[]) {
  const all = store.get('ticketProviders') ?? {};
  store.set('ticketProviders', { ...all, [root]: list });
}

function mcpToken(server: string): string | null {
  return decryptSecret((store.get('mcpTokensEncrypted') ?? {})[server]);
}

function oauthRecord(server: string): OAuthRecord | null {
  const raw = (store.get('mcpOAuthEncrypted') ?? {})[server];
  if (!raw) return null;
  const json = decryptSecret(raw);
  // `decryptSecret` answers null both for "absent" and for "stored but no
  // longer decryptable" (the keychain moved, or the app was renamed). Absent is
  // handled above, so reaching here with null means the record is unreadable —
  // say so rather than reporting a signed-in user as signed out.
  if (!json) {
    console.warn(`Stored OAuth record for "${server}" could not be decrypted; sign in again.`);
    return null;
  }
  try {
    return JSON.parse(json) as OAuthRecord;
  } catch {
    return null;
  }
}

function setOAuthRecord(server: string, record: OAuthRecord | null) {
  const all = { ...(store.get('mcpOAuthEncrypted') ?? {}) };
  if (record) all[server] = encryptSecret(JSON.stringify(record));
  else delete all[server];
  store.set('mcpOAuthEncrypted', all);
}

/**
 * The `Authorization` value to use for a server right now: a live OAuth token
 * when there is one, else whatever was entered by hand.
 *
 * Refreshes only when the token is close to expiry — `ticketConnection` is
 * called in a loop by `tickets:list-open`, and a refresh per provider per
 * listing would be both slow and rude to the authorization server.
 */
async function mcpCredential(server: McpServerMeta): Promise<string | null> {
  const rec = oauthRecord(server.name);
  if (!rec) return mcpToken(server.name);
  if (!needsRefresh(rec) || !rec.refreshToken) return rec.accessToken;
  try {
    const next = await refreshOAuth(server.url ?? '', rec);
    setOAuthRecord(server.name, next);
    return next.accessToken;
  } catch {
    // A failed refresh is not fatal here: the stale token may still work, and
    // if it does not the 401 becomes an McpAuthRequired the UI can act on.
    return rec.accessToken;
  }
}

function setMcpToken(server: string, token: string | null) {
  const all = { ...(store.get('mcpTokensEncrypted') ?? {}) };
  if (token) all[server] = encryptSecret(token);
  else delete all[server];
  store.set('mcpTokensEncrypted', all);
}

/**
 * Swap each scope's key for the site URL when the payload carries one — see the
 * call site. Falls back to whatever the key already was.
 */
function preferUrlKeys(
  scopes: { key: string; label: string }[],
  structured: unknown
): { key: string; label: string }[] {
  const rows = Array.isArray(structured)
    ? structured
    : ((structured as Record<string, unknown>)?.resources as unknown[]) ?? [];
  return scopes.map((sc, i) => {
    const row = (rows[i] ?? {}) as Record<string, unknown>;
    const url = typeof row.url === 'string' ? row.url : null;
    return url ? { key: url, label: sc.label } : sc;
  });
}

/**
 * A failed call as the renderer needs it: the message, plus whether the answer
 * is "sign in" rather than "something went wrong". Every ticket handler returns
 * this shape so the UI never has to pattern-match on error text.
 */
function failure(err: unknown): {
  error: string;
  authRequired?: boolean;
  detail?: Record<string, unknown>;
} {
  if (err instanceof McpAuthRequired) return { error: err.message, authRequired: true };
  if (err instanceof McpError) return { error: err.message, detail: err.detail };
  return { error: err instanceof Error ? err.message : String(err) };
}

/** Resolve a provider to a live connection, or explain why it can't be one. */
async function ticketConnection(root: string, providerId: string) {
  const cfg = ticketProviders(root).find((p) => p.id === providerId);
  if (!cfg) throw new Error('That tracker is not configured in this workspace.');
  const server = (await listMcpServers(root)).find((s) => s.name === cfg.server);
  if (!server) {
    throw new Error(
      `No MCP server named "${cfg.server}" is configured. Add it to .mcp.json or ~/.claude.json.`
    );
  }
  // A provider may point at a different URL than the one its MCP config
  // declares — see `TicketProviderConfig.url`.
  const resolved = cfg.url ? { ...server, url: cfg.url, type: 'http' as const } : server;
  return { cfg, conn: { server: resolved, token: await mcpCredential(resolved) } };
}

/**
 * Read one ticket in full, and its plan from wherever this tracker keeps it.
 *
 * One call for the tracker, whose task carries its plan. Up to two for Jira:
 * an approved plan hangs off the issue as a sub-task, which the first response
 * only names, so that sub-task is read as well. A failed second read costs the
 * plan and nothing else — the ticket is still the ticket.
 */
async function readTicket(
  cfg: TicketProviderConfig,
  conn: Awaited<ReturnType<typeof ticketConnection>>['conn'],
  key: string
): Promise<{ res: McpCallResult | null; plan: FoundPlan | null; error?: string }> {
  const tool = cfg.tools?.get ?? (cfg.preset === 'jira' ? JIRA_TOOLS.get : undefined);
  if (!tool) return { res: null, plan: null };
  const res = await mcpCallTool(conn, tool, ticketReadArgs(cfg, key));
  if (!res.ok) return { res: null, plan: null, error: res.text || `${tool} failed.` };

  const own = planInTicket(res);
  // The tracker's own field wins; a sub-task beats a comment because it is
  // where Octo files the plan by default and the one a person can keep editing.
  if (own?.source === 'ticket') return { res, plan: own };
  const ref = planSubtaskRef(res);
  if (ref && ref !== key) {
    try {
      const sub = await mcpCallTool(conn, tool, ticketReadArgs(cfg, ref));
      const plan = sub.ok ? planFromSubtask(sub, ref) : null;
      if (plan) return { res, plan };
    } catch {
      // fall through to whatever the ticket itself holds
    }
  }
  return { res, plan: own };
}

/**
 * Data an adapter needs but cannot fetch for itself.
 *
 * Only Jira needs any, and only to turn "move it to In Review" into the
 * transition **id** that project's workflow uses. The lookup is read-only and
 * happens while building the preview, so the panel shows the id that will
 * actually be sent — resolving it at send time would break the one promise this
 * whole design rests on.
 */
async function ticketHints(
  root: string,
  cfg: TicketProviderConfig,
  meta: SpecMeta,
  ev: TicketEvent
): Promise<TicketHints | undefined> {
  if (cfg.preset !== 'jira' || ev.kind !== 'spec-done' || !meta.ticket?.key) return undefined;
  try {
    const { conn } = await ticketConnection(root, cfg.id);
    const res = await mcpCallTool(conn, JIRA_TRANSITIONS_TOOL, ticketRefArgs(cfg, meta.ticket.key));
    if (!res.ok) return undefined;
    return { transitions: normalizeTransitions(res.structured, res.text) };
  } catch {
    // A preview that cannot reach the tracker simply offers no transition; the
    // panel says nothing rather than proposing a call with a made-up id.
    return undefined;
  }
}

/**
 * Everything a spec's ticket should have applied for one event, as concrete
 * tool calls. The renderer shows these for confirmation; nothing is sent here.
 */
async function planTicketSync(
  root: string,
  specId: string,
  ev: TicketEvent
): Promise<Array<{ provider: TicketProviderConfig; actions: TicketAction[] }>> {
  const meta = readSpecMeta(root, specId);
  if (!meta) return [];
  const out: Array<{ provider: TicketProviderConfig; actions: TicketAction[] }> = [];
  for (const cfg of ticketProviders(root)) {
    if (!cfg.enabled) continue;
    if (meta.ticket && meta.ticket.provider !== cfg.id && ev.kind !== 'spec-created') continue;
    if (alreadyApplied(meta, ev)) continue;
    const actions = planTicketActions(cfg, meta, ev, await ticketHints(root, cfg, meta, ev));
    if (actions.length) out.push({ provider: cfg, actions });
  }
  return out;
}

/**
 * Send one event's calls, in order, stopping at the first failure — a plan that
 * was written but not approved is a state someone can finish by hand; one where
 * approval ran against a stale plan is not.
 */
async function applyTicketSync(
  root: string,
  specId: string,
  providerId: string,
  actions: TicketAction[],
  appliedId: string
): Promise<{ ok: boolean; results: McpCallResult[]; error?: string; meta?: SpecMeta | null }> {
  const { cfg, conn } = await ticketConnection(root, providerId);
  const results: McpCallResult[] = [];
  const meta = readSpecMeta(root, specId);

  for (const action of actions) {
    let res: McpCallResult;
    try {
      res = await mcpCallTool(conn, action.tool, action.args);
    } catch (err) {
      return { ok: false, results, ...failure(err), meta: readSpecMeta(root, specId) };
    }
    results.push(res);
    if (!res.ok) {
      return { ok: false, results, error: res.text || `${action.tool} failed.`, meta };
    }
    if (action.capability === 'create') {
      const ref = parseTicketRef(res.structured, res.text);
      if (ref.key) {
        patchSpecMeta(root, specId, {
          ticket: {
            provider: cfg.id,
            key: ref.key,
            url: ref.url ?? undefined,
            title: meta?.name,
            linkedAt: new Date().toISOString(),
            applied: [],
          },
        });
      }
    }
  }

  // Record the event only once every call in it landed.
  const current = readSpecMeta(root, specId);
  if (current?.ticket) {
    patchSpecMeta(root, specId, {
      ticket: {
        ...current.ticket,
        applied: [...new Set([...(current.ticket.applied ?? []), appliedId])],
      },
    });
  }
  return { ok: true, results, meta: readSpecMeta(root, specId) };
}

// ---------- Settings / API key ----------

function setApiKey(key: string) {
  if (!safeStorage.isEncryptionAvailable()) {
    store.set('apiKeyEncrypted', Buffer.from(key).toString('base64'));
    return;
  }
  const enc = safeStorage.encryptString(key);
  store.set('apiKeyEncrypted', enc.toString('base64'));
}

function getApiKey(): string | null {
  return decryptSecret(store.get('apiKeyEncrypted'));
}

// Generic secret encryption used for the Anthropic key and MCP credentials.
function encryptSecret(value: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    return Buffer.from(value).toString('base64');
  }
  return safeStorage.encryptString(value).toString('base64');
}

function decryptSecret(stored: string | undefined): string | null {
  if (!stored) return null;
  const buf = Buffer.from(stored, 'base64');
  if (!safeStorage.isEncryptionAvailable()) {
    return buf.toString('utf8');
  }
  try {
    return safeStorage.decryptString(buf);
  } catch {
    // On macOS the safeStorage key lives in the Keychain under the app name, so
    // the Kraken → Octo rename made previously stored secrets undecryptable.
    // Report "no secret" and let the user re-enter it — returning the raw bytes
    // would hand the caller garbage and surface as a confusing 401.
    return null;
  }
}

// ---------- Voice mode ----------

const VOICE_DEFAULTS: VoiceSettings = {
  modelPath: null,
  language: 'auto',
  speak: true,
  speechEngine: 'jarvis',
  voiceName: null,
  localVoice: DEFAULT_LOCAL_VOICE,
  conversation: false,
  honorific: '',
};

/** The Jarvis voice's worker: started on first use, gone after five idle minutes. */
const jarvisSpeech = new JarvisSpeech(
  () => app.getPath('home'),
  () => ({ ...process.env, PATH: expandedPath() })
);
app.on('before-quit', () => jarvisSpeech.stop());
const VOICE_LANGUAGES: VoiceLanguage[] = ['auto', 'en', 'es'];

function voiceSettings(): VoiceSettings {
  return { ...VOICE_DEFAULTS, ...(store.get('voice') ?? {}) };
}

/** Only known keys, only their types: this arrives from the renderer. */
function setVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
  const next = voiceSettings();
  if (patch.modelPath === null || typeof patch.modelPath === 'string') next.modelPath = patch.modelPath || null;
  if (patch.language && VOICE_LANGUAGES.includes(patch.language)) next.language = patch.language;
  if (typeof patch.speak === 'boolean') next.speak = patch.speak;
  if (patch.speechEngine === 'jarvis' || patch.speechEngine === 'system') next.speechEngine = patch.speechEngine;
  if (patch.voiceName === null || typeof patch.voiceName === 'string') next.voiceName = patch.voiceName || null;
  if (typeof patch.localVoice === 'string' && LOCAL_VOICES.some((v) => v.id === patch.localVoice)) next.localVoice = patch.localVoice;
  if (typeof patch.conversation === 'boolean') next.conversation = patch.conversation;
  // It ends up in a prompt and in a spoken line: a word or two of letters, nothing else.
  if (typeof patch.honorific === 'string') next.honorific = patch.honorific.replace(/[^\p{L}' .-]/gu, '').trim().slice(0, 24);
  store.set('voice', next);
  return next;
}

function micAccess(): VoiceStatus['mic'] {
  if (process.platform !== 'darwin' && process.platform !== 'win32') return 'unknown';
  try {
    return systemPreferences.getMediaAccessStatus('microphone');
  } catch {
    return 'unknown';
  }
}

function voiceStatus(): VoiceStatus {
  const settings = voiceSettings();
  return {
    engine: detectVoiceEngine({ ...process.env, PATH: expandedPath() }),
    model: findVoiceModel(app.getPath('home'), settings.modelPath),
    mic: micAccess(),
    jarvis: (({ found, root }) => ({ found, root }))(detectJarvis(app.getPath('home'))),
    settings,
  };
}

/** macOS asks once and remembers; elsewhere the browser-level request is the prompt. */
async function askMicAccess(): Promise<VoiceStatus['mic']> {
  if (process.platform === 'darwin') {
    await systemPreferences.askForMediaAccess('microphone').catch(() => false);
  }
  return micAccess();
}

async function pickVoiceModel(): Promise<VoiceSettings | null> {
  const opts: Electron.OpenDialogOptions = {
    title: 'Choose a whisper.cpp model',
    properties: ['openFile'],
    filters: [{ name: 'whisper.cpp model', extensions: ['bin'] }],
  };
  const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
  if (res.canceled || !res.filePaths[0]) return null;
  return setVoiceSettings({ modelPath: res.filePaths[0] });
}

async function transcribeVoice(wav: Uint8Array): Promise<VoiceTranscript> {
  const env = { ...process.env, PATH: expandedPath() };
  const engine = detectVoiceEngine(env);
  if (!engine.found || !engine.binary) return { ok: false, error: 'whisper.cpp is not installed.' };
  const settings = voiceSettings();
  const model = findVoiceModel(app.getPath('home'), settings.modelPath);
  if (!model.path || !model.exists) return { ok: false, error: 'No transcription model is set.' };
  return transcribeWav({
    binary: engine.binary,
    model: model.path,
    wav,
    language: settings.language,
    env,
    tmpDir: path.join(app.getPath('userData'), 'voice'),
  });
}

// ---------- CLI detection ----------

function expandedPath(): string {
  const home = app.getPath('home');
  const extras = [
    path.join(home, '.claude', 'local'),
    path.join(home, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
  ];
  const current = process.env.PATH ?? '';
  return [current, ...extras].filter(Boolean).join(path.delimiter);
}

function detectCli(): { found: boolean; binary?: string; version?: string; error?: string } {
  const env = { ...process.env, PATH: expandedPath() };
  // Try direct invocation in expanded PATH first.
  const candidates = ['claude', path.join(app.getPath('home'), '.claude', 'local', 'claude')];
  for (const bin of candidates) {
    try {
      const res = spawnSync(bin, ['--version'], { env, encoding: 'utf8', timeout: 5000 });
      if (res.status === 0 && res.stdout) {
        return { found: true, binary: bin, version: res.stdout.trim() };
      }
    } catch {
      // continue
    }
  }
  return { found: false, error: 'Could not find `claude` on PATH.' };
}

// ---------- Model discovery ----------

/**
 * Bundled fallback catalog — the current Claude lineup with ids exactly as the
 * API and the CLI accept them (no date suffixes). Used when the Models API
 * can't be queried (CLI backend with no stored key), and as the source of the
 * price/tier hints the API doesn't return.
 *
 * Keep in sync with docs/backends.md → Models.
 */
const MODEL_CATALOG: ModelInfo[] = [
  {
    id: 'claude-haiku-4-5',
    label: 'Haiku 4.5',
    tier: 'Fastest & cheapest',
    price: '$1 / $5',
    contextWindow: 200_000,
    maxOutput: 64_000,
    source: 'catalog',
  },
  {
    id: 'claude-sonnet-5',
    label: 'Sonnet 5',
    tier: 'Balanced',
    price: '$3 / $15',
    contextWindow: 1_000_000,
    maxOutput: 128_000,
    source: 'catalog',
  },
  {
    id: 'claude-opus-4-8',
    label: 'Opus 4.8',
    tier: 'Previous Opus',
    price: '$5 / $25',
    contextWindow: 1_000_000,
    maxOutput: 128_000,
    source: 'catalog',
  },
  {
    id: 'claude-opus-5',
    label: 'Opus 5',
    tier: 'Most capable',
    price: '$5 / $25',
    contextWindow: 1_000_000,
    maxOutput: 128_000,
    source: 'catalog',
  },
  {
    id: 'claude-fable-5',
    label: 'Fable 5',
    tier: 'Frontier',
    price: '$10 / $50',
    contextWindow: 1_000_000,
    maxOutput: 128_000,
    source: 'catalog',
  },
];

interface ApiModelRow {
  id: string;
  display_name?: string;
  max_input_tokens?: number;
  max_tokens?: number;
}

/**
 * `GET /v1/models` — the authoritative list for the stored key.
 *
 * Called over plain `fetch` rather than through the SDK: the pinned
 * `@anthropic-ai/sdk` predates the `client.models` resource, and this keeps
 * model discovery independent of the SDK version (same reasoning as the
 * dependency-free GitHub client in `github.ts`).
 */
async function fetchApiModels(apiKey: string): Promise<ModelInfo[]> {
  const out: ModelInfo[] = [];
  let afterId: string | null = null;

  // Paginated with `after_id` / `has_more`; bounded so a bad response can't spin.
  for (let page = 0; page < 10; page++) {
    const url = new URL('https://api.anthropic.com/v1/models');
    url.searchParams.set('limit', '100');
    if (afterId) url.searchParams.set('after_id', afterId);

    const res = await fetch(url, {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const body = (await res.json()) as {
      data?: ApiModelRow[];
      has_more?: boolean;
      last_id?: string | null;
    };

    for (const m of body.data ?? []) {
      out.push({
        id: m.id,
        label: m.display_name ?? m.id,
        source: 'api',
        contextWindow: m.max_input_tokens,
        maxOutput: m.max_tokens,
      });
    }

    if (!body.has_more || !body.last_id) break;
    afterId = body.last_id;
  }
  return out;
}

/** Model ids/aliases named in the user's local Claude Code configuration. */
function localClaudeModels(workspacePath?: string | null): ModelInfo[] {
  const found: ModelInfo[] = [];
  const seen = new Set<string>();

  const add = (id: unknown, configuredIn: string) => {
    if (typeof id !== 'string' || !id.trim() || seen.has(id)) return;
    seen.add(id);
    found.push({ id, label: id, source: 'cli-config', configuredIn });
  };

  const home = app.getPath('home');
  const files: [string, string][] = [
    [path.join(home, '.claude', 'settings.json'), '~/.claude/settings.json'],
  ];
  if (workspacePath) {
    files.push(
      [path.join(workspacePath, '.claude', 'settings.json'), '.claude/settings.json'],
      [path.join(workspacePath, '.claude', 'settings.local.json'), '.claude/settings.local.json']
    );
  }

  for (const [file, label] of files) {
    try {
      if (!existsSync(file)) continue;
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as { model?: unknown };
      add(parsed.model, label);
    } catch {
      // malformed settings file — skip it rather than fail discovery
    }
  }

  add(process.env.ANTHROPIC_MODEL, 'ANTHROPIC_MODEL env var');
  return found;
}

/**
 * What models can this machine actually reach?
 *
 * Two honest sources, merged — never a guess:
 *  1. The Anthropic **Models API**, when an API key is stored. This is
 *     authoritative for the user's account and returns real context windows.
 *  2. The local **Claude Code configuration** (`settings.json`, `ANTHROPIC_MODEL`),
 *     which tells us what the installed CLI is set up to use — including aliases
 *     like `opus[1m]` that never appear in a catalog.
 *
 * The bundled catalog fills in anything neither source reported, clearly marked
 * as unverified. There is deliberately no per-model probe: the CLI only
 * validates `--model` by starting a real (billable) run.
 */
async function discoverModels(workspacePath?: string | null): Promise<ModelDiscovery> {
  const byId = new Map<string, ModelInfo>();
  const put = (m: ModelInfo) => {
    const existing = byId.get(m.id);
    // API facts win; catalog only fills gaps it uniquely knows (price/tier).
    if (!existing) byId.set(m.id, m);
    else byId.set(m.id, { ...m, ...existing, price: existing.price ?? m.price, tier: existing.tier ?? m.tier });
  };

  let apiChecked = false;
  let apiError: string | undefined;

  const apiKey = getApiKey();
  if (apiKey) {
    apiChecked = true;
    try {
      for (const m of await fetchApiModels(apiKey)) put(m);
    } catch (err) {
      apiError = err instanceof Error ? err.message : String(err);
    }
  }

  for (const m of localClaudeModels(workspacePath)) put(m);
  for (const m of MODEL_CATALOG) put(m);

  // Enrich API entries with the catalog's price/tier hints where the id matches.
  for (const c of MODEL_CATALOG) {
    const hit = byId.get(c.id);
    if (hit && hit.source !== 'catalog') {
      byId.set(c.id, { ...hit, price: hit.price ?? c.price, tier: hit.tier ?? c.tier });
    }
  }

  const cli = detectCli();
  return {
    models: [...byId.values()],
    apiChecked,
    apiError,
    cli: { found: cli.found, binary: cli.binary, version: cli.version },
    checkedAt: new Date().toISOString(),
  };
}

// ---------- Terminals ----------

function userShell(): string {
  if (process.platform === 'win32') return process.env.COMSPEC || 'powershell.exe';
  return process.env.SHELL || '/bin/zsh';
}

function createTerminal(
  sender: Electron.WebContents,
  opts: TerminalCreateOpts
): { ok: boolean; pid?: number; file?: string; error?: string } {
  const env = { ...process.env, PATH: expandedPath(), TERM: 'xterm-256color' };
  const cwd = opts.cwd && existsSync(opts.cwd) ? opts.cwd : app.getPath('home');

  let file = userShell();
  let args: string[] = [];
  const profile: TerminalProfile = opts.profile ?? 'shell';
  if (profile === 'claude') {
    const detect = detectCli();
    // If `claude` is resolvable, run it directly; otherwise drop the user into a
    // shell (PATH is already expanded) so they can launch it themselves.
    if (detect.found && detect.binary) {
      file = detect.binary;
      args = [];
    }
  }

  try {
    const { pid } = terminals.create(
      { termId: opts.termId, file, args, cwd, env, cols: opts.cols, rows: opts.rows },
      (data) => {
        if (!sender.isDestroyed()) sender.send('terminal:data', { termId: opts.termId, data });
      },
      (exit) => {
        if (!sender.isDestroyed())
          sender.send('terminal:exit', {
            termId: opts.termId,
            exitCode: exit.exitCode,
            signal: exit.signal,
          });
      }
    );
    return { ok: true, pid, file };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ---------- Claude streaming ----------

interface ActiveStream {
  abort?: AbortController;
  kill?: () => void;
  /** what the run asked the user, when it may ask */
  questions?: QuestionQueue;
}

const activeStreams = new Map<string, ActiveStream>();

type ClaudePayload = ClaudeStreamPayload;

/**
 * The workspace a run belongs to. A task runs inside one repository and a PR
 * review inside a worktree, but its history, steering and pins are the
 * workspace's — so nothing here keys on `cwd` alone.
 */
const runRoot = (p: ClaudePayload): string | null => p.workspaceRoot ?? p.cwd ?? null;

/** Is `p` the folder `dir` or somewhere under it? */
const isInside = (dir: string, p: string) => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);

/**
 * What a run is told about a multi-repo workspace: which repositories exist,
 * where, and which one it is standing in. Empty for the classic single-folder
 * workspace, so nothing changes there.
 */
function composeReposSystem(repos: WorkspaceRepo[], root: string, repoId?: string | null): string {
  if (!isMultiRepo(repos)) return '';
  const lines = repos.map(
    (r) => `- \`${r.id}\` — ${r.path}${r.role ? ` — ${r.role}` : ''}${r.missing ? ' (folder missing)' : ''}`
  );
  const here = repoById(repos, repoId ?? null);
  const where =
    repoId && here
      ? `You are working in \`${here.id}\` (${here.path}). Change code only in this repository; the spec documents are the one exception. The other repositories are there to read — when the work needs a change in one of them, say so instead of making it.`
      : `Your working directory is the workspace folder (${root}), which holds the spec documents.`;
  return [
    '<workspace-repositories>',
    'This workspace is made of several git repositories. In the spec documents a path is written `<repo-id>/<path inside that repository>`, and a task line names its repository in brackets after its id (`- [ ] T1 [api]: …`).',
    '',
    ...lines,
    '',
    where,
    '</workspace-repositories>',
  ].join('\n');
}

/**
 * A repository's own AGENTS.md / CLAUDE.md, for a run that works inside it.
 * CLAUDE.md is left to the CLI when the run starts there (it reads the file
 * from its cwd); everything else is injected.
 */
async function repoSteeringBlocks(repo: WorkspaceRepo, root: string, cliReadsCwd: boolean): Promise<string[]> {
  if (repo.path === root) return [];
  const out: string[] = [];
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    if (name === 'CLAUDE.md' && cliReadsCwd) continue;
    const fp = path.join(repo.path, name);
    if (!existsSync(fp)) continue;
    try {
      out.push(`# Steering: ${repo.id}/${name}\n\n${(await fs.readFile(fp, 'utf8')).trim()}`);
    } catch {
      // skip
    }
  }
  return out;
}

/** A workspace-level run snapshots at most this many repositories before it starts. */
const CHECKPOINT_REPO_CAP = 8;

/** The tools a `readOnly` run gets; everything that writes or shells out is refused. */
const READ_ONLY_TOOLS = ['Read', 'Glob', 'Grep'];
const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit', BASH_TOOL];

async function streamClaude(sender: Electron.WebContents, payload: ClaudePayload) {
  const backend = store.get('backend') ?? 'cli';
  const lastUser = [...payload.messages].reverse().find((m) => m.role === 'user');

  const root = runRoot(payload);
  let repos: WorkspaceRepo[] = [];
  try {
    repos = root ? listWorkspaceRepos(root) : [];
  } catch {
    // a broken manifest must not stop a run
  }
  const multi = isMultiRepo(repos);
  const runRepo = multi ? repoById(repos, payload.repoId ?? null) : null;
  // Whatever starts a run, the workspace's other repositories are reachable
  // from it — callers say where a run stands, not what else it may open.
  if (multi && root && !payload.addDirs && (runRepo || payload.cwd === root)) {
    payload = { ...payload, addDirs: runDirs(repos, root, runRepo) };
  }

  // Inject project steering into every run's system prompt (chat, task, hook).
  try {
    // The CLI reads CLAUDE.md from its cwd and every folder above it — so the
    // workspace's own is already there unless the run starts outside it.
    const cliReadsRoot = backend === 'cli' && !!root && (!payload.cwd || isInside(root, payload.cwd));
    // fileMatch globs are written against paths inside a repository; in a
    // multi-repo workspace `<repo-id>/<path>` matches too.
    const hints = (payload.fileHints ?? []).flatMap((f) => {
      const hit = multi && path.isAbsolute(f) ? repoForPath(repos, f) : null;
      return hit ? [f, hit.rel, `${hit.repo.id}/${hit.rel}`] : [f];
    });
    const extra = runRepo
      ? await repoSteeringBlocks(runRepo, root!, backend === 'cli' && payload.cwd === runRepo.path)
      : [];
    const steering = await composeSteeringSystem(root, {
      files: hints,
      cliLoadsClaudeMd: cliReadsRoot,
      // Force-include any docs the user pinned in the Steering Studio, on top of
      // per-run manual refs — so pins apply to every run (chat/task/hook/spec).
      manualRefs: [...getSteeringPins(root), ...(payload.manualRefs ?? [])],
      extra,
    });
    const reposBlock = root ? composeReposSystem(repos, root, payload.repoId) : '';
    if (steering || reposBlock) {
      payload = {
        ...payload,
        system: [reposBlock, steering, payload.system].filter(Boolean).join('\n\n---\n\n'),
      };
    }
  } catch {
    // steering is best-effort; never block a run on it
  }

  // Resolve which model this run will request, and where that came from, so the
  // audit panel can always answer "which model did we use?".
  const settingsModel = store.get('model');
  const resolvedRequestModel = payload.model ?? settingsModel;
  const modelSource: string = payload.model
    ? 'explicit'
    : settingsModel
      ? 'settings-default'
      : backend === 'api'
        ? 'api-default'
        : 'cli-default';

  try {
    beginRun({
      id: payload.requestId,
      workspacePath: root,
      // Recorded only when it says something `workspace_path` does not.
      repoId: runRepo ? runRepo.id : null,
      cwd: payload.cwd && payload.cwd !== root ? payload.cwd : null,
      specId: payload.specId ?? null,
      backend,
      model: resolvedRequestModel,
      agent: payload.agent ?? null,
      source: payload.source ?? 'chat',
      prompt: lastUser?.content ?? null,
      system: payload.system ?? null,
      skill: payload.skill ?? null,
      skillScope: payload.skillScope ?? null,
      routeReason: payload.routeReason ?? null,
      agentScope: payload.agentScope ?? null,
      kind: payload.kind ?? null,
      taskId: payload.taskId ?? null,
      wave: payload.wave ?? null,
      dependsOn: payload.dependsOn ?? null,
      modelSource,
    });
  } catch (err) {
    recordError({
      workspacePath: root,
      category: 'other',
      message: 'db: failed to begin run',
      details: { error: String(err) },
    });
  }

  // Snapshot the working tree before a run that can write to it, so the run
  // can be undone (Restore, on the run and in the Assistant). Read-only runs
  // and the API backend have no tools that touch files. Best-effort: a failed
  // snapshot must never stop the run.
  if (backend === 'cli' && payload.cwd && !payload.readOnly) {
    // One repository, one snapshot. A task works in its own; a run that starts
    // at the workspace folder (chat, drafting, a hook) can reach all of them.
    const targets = !multi
      ? [payload.cwd]
      : runRepo
        ? [runRepo.path]
        : repos.filter((r) => r.isGit).map((r) => r.path).slice(0, CHECKPOINT_REPO_CAP);
    for (const dir of targets) {
      try {
        gitCheckpointCreate(dir, payload.requestId);
      } catch {
        // no checkpoint for this run in this repository
      }
    }
  }

  if (backend === 'cli') {
    return streamViaCli(sender, payload);
  }
  return streamViaApi(sender, payload);
}

/** Put an event on `claude:event`, for the main window and the Travel Display. */
function sendRunEvent(sender: Electron.WebContents, event: ClaudeStreamEvent) {
  // A closed window must not take the run log down with it: `send` on a
  // destroyed sender throws, which used to skip the DB mirror and finishRun
  // and leave the run 'running' forever.
  if (!sender.isDestroyed()) sender.send('claude:event', event);
  // Mirror the live stream to the Travel Display so its run detail can show what
  // each agent is doing in real time (the wide window is a separate renderer).
  if (wideWindow && !wideWindow.isDestroyed() && wideWindow.webContents !== sender) {
    wideWindow.webContents.send('claude:event', event);
  }
}

/** The queue behind one interactive run: what waits on the user is an event like any other. */
const questionQueue = (sender: Electron.WebContents, requestId: string) =>
  new QuestionQueue((ask) => sendRunEvent(sender, { requestId, type: 'question', ask }));

function emit(
  sender: Electron.WebContents,
  requestId: string,
  type: 'delta' | 'done' | 'error',
  text?: string,
  error?: string,
  workspacePath?: string | null,
  channel: StreamChannel = 'text'
) {
  sendRunEvent(sender, { requestId, type, text, error, channel });
  if (type === 'delta' && text) {
    try {
      // Keep the persisted run log readable: set thinking/tool/result blocks off
      // from surrounding prose (the live renderer separates them by channel instead).
      appendRunResponse(requestId, channel === 'text' ? text : `\n\n${text}\n`);
    } catch {
      // non-fatal
    }
    return;
  }
  if (type === 'done' || type === 'error') {
    finalizeHookRun(requestId, type, error);
  }
  if (type === 'done') {
    try {
      finishRun(requestId, 'done');
    } catch {
      // non-fatal
    }
    return;
  }
  if (type === 'error') {
    try {
      finishRun(requestId, 'error', error ?? 'unknown');
      recordError({
        runId: requestId,
        workspacePath: workspacePath ?? null,
        category: 'other',
        message: error ?? 'unknown error',
      });
    } catch {
      // non-fatal
    }
  }
}

/**
 * The CLI session behind each chat thread, by the renderer's thread id. Memory
 * only: after a restart the first turn retells the thread, which is correct.
 */
const chatSessions = new Map<
  string,
  { sessionId: string; cwd: string; dirs: string; systemHash: string; model: string | null; turns: number }
>();

function streamViaCli(sender: Electron.WebContents, payload: ClaudePayload) {
  const detect = detectCli();
  if (!detect.found || !detect.binary) {
    const msg =
      'Claude CLI not found. Install with: npm install -g @anthropic-ai/claude-code, then run `claude` once to authenticate. Or switch to the Anthropic API backend in Settings.';
    recordError({
      runId: payload.requestId,
      workspacePath: runRoot(payload),
      category: 'cli_spawn',
      message: msg,
    });
    emit(sender, payload.requestId, 'error', undefined, msg, runRoot(payload));
    return;
  }

  // A conversation the CLI already holds is continued, not retold: the next
  // turn sends only the new message with `--resume`, so the earlier turns come
  // from the session (and its prompt cache) instead of being pasted again as
  // text. Anything that would make the stored session the wrong one — another
  // system prompt, another folder, a history that is not exactly one exchange
  // longer — starts a fresh one with the whole history, as before.
  const cwd = payload.cwd && existsSync(payload.cwd) ? payload.cwd : app.getPath('home');
  // More folders the run may read and write — the workspace's other
  // repositories, and the spec folder when the run starts inside one of them.
  const addDirs = [...new Set(payload.addDirs ?? [])].filter((d) => d && d !== cwd && existsSync(d)).sort();
  const dirsKey = addDirs.join('\n');
  const systemHash = createHash('sha1').update(payload.system ?? '').digest('hex');
  const held = payload.conversation ? chatSessions.get(payload.conversation) : undefined;
  const last = payload.messages[payload.messages.length - 1];
  const resume =
    held &&
    held.cwd === cwd &&
    held.dirs === dirsKey &&
    held.systemHash === systemHash &&
    held.model === (payload.model ?? null) &&
    payload.messages.length === held.turns + 2 &&
    last?.role === 'user'
      ? held.sessionId
      : null;

  // Otherwise compose a single prompt: system + conversation history.
  const history = payload.messages
    .map((m) => `<${m.role}>\n${m.content}\n</${m.role}>`)
    .join('\n\n');
  const prompt = resume
    ? last.content
    : payload.system
      ? `${payload.system}\n\n---\n\n${history}`
      : history;

  // An interactive run keeps stdin open and speaks the CLI's control protocol:
  // the prompt goes in as a message, AskUserQuestion comes out as a permission
  // request, and the answer goes back the same way — the process waits, with
  // everything it has read, instead of ending on a question nobody can answer.
  const interactive = !!payload.interactive;
  // AskUserQuestion is never pre-approved: approving it is how it is answered.
  const allowedTools = (payload.readOnly ? READ_ONLY_TOOLS : getEffectiveTools()).filter(
    (name) => name !== ASK_TOOL
  );
  // acceptEdits would auto-approve a Write that --allowedTools never listed.
  const permissionMode = payload.readOnly ? 'default' : store.get('permissionMode') ?? 'acceptEdits';
  const args = [
    '-p',
    ...(interactive
      ? ['--input-format', 'stream-json', '--permission-prompt-tool', 'stdio']
      : [prompt]),
    '--output-format',
    'stream-json',
    '--verbose',
    '--permission-mode',
    permissionMode,
    '--allowedTools',
    allowedTools.join(','),
  ];
  // A run is launched with only what it can use. Left to its defaults the CLI
  // loads every MCP server, every built-in tool and every installed skill into
  // the prompt of every run — about 30k tokens before the first word of ours,
  // against about 10k like this. Skills are safe to drop because Octo injects
  // the ones a run needs as text; MCP is the one a user may want back.
  args.push(
    '--tools',
    (interactive ? [...allowedTools, ASK_TOOL] : allowedTools).join(','),
    '--disable-slash-commands'
  );
  if (!(store.get('runMcp') ?? false)) args.push('--strict-mcp-config');
  if (payload.readOnly) args.push('--disallowedTools', WRITE_TOOLS.join(','));
  if (payload.model) {
    args.push('--model', payload.model);
  }

  // One flag per folder: `--add-dir` is variadic and would swallow whatever
  // came after a list of them.
  for (const dir of addDirs) args.push('--add-dir', dir);

  if (resume) args.push('--resume', resume);

  const env = { ...process.env, PATH: expandedPath() };

  let child;
  try {
    child = spawn(detect.binary, args, { env, cwd });
  } catch (err) {
    const msg = `Failed to spawn claude: ${err instanceof Error ? err.message : String(err)}`;
    recordError({
      runId: payload.requestId,
      workspacePath: runRoot(payload),
      category: 'cli_spawn',
      message: msg,
    });
    emit(sender, payload.requestId, 'error', undefined, msg, runRoot(payload));
    return;
  }

  const questions = interactive ? questionQueue(sender, payload.requestId) : undefined;
  activeStreams.set(payload.requestId, { kill: () => child.kill('SIGTERM'), questions });

  const sendLine = (msg: unknown) => {
    if (child.stdin.writable) child.stdin.write(JSON.stringify(msg) + '\n');
  };
  if (interactive) {
    // A CLI that died mid-write is reported by its exit, not by a broken pipe.
    child.stdin.on('error', () => {});
    sendLine({ type: 'user', message: { role: 'user', content: prompt } });
  }
  /** Returns true when the line was the control protocol's, not the run's output. */
  const handleControl = (evt: ClaudeCliEvent): boolean => {
    if (evt.type === 'control_cancel_request' && evt.request_id) {
      questions?.withdraw(evt.request_id);
      return true;
    }
    if (evt.type !== 'control_request') return false;
    const id = evt.request_id;
    const req = evt.request;
    if (!id || req?.subtype !== 'can_use_tool') return true;
    const respond = (response: unknown) =>
      sendLine({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const asked = req.tool_name === ASK_TOOL ? parseQuestions(req.input) : [];
    if (asked.length && questions) {
      questions.add({ id, questions: asked }, (answers) =>
        respond({ behavior: 'allow', updatedInput: { ...req.input, answers } })
      );
    } else {
      // What `-p` does by itself with no one to ask: anything not pre-approved is refused.
      respond({
        behavior: 'deny',
        message: `${req.tool_name ?? 'This tool'} is not allowed in this run. Continue without it.`,
      });
    }
    return true;
  };

  // Record the exact invocation for audit. The prompt is already stored in its
  // own column, so redact the `-p <prompt>` value to avoid duplicating it here.
  try {
    const redactedArgs = args.map((a, i) => (!interactive && args[i - 1] === '-p' ? '<prompt>' : a));
    updateRunCommand(payload.requestId, {
      command: JSON.stringify([detect.binary, ...redactedArgs]),
      tools: allowedTools,
      permissionMode,
    });
  } catch {
    // audit metadata is best-effort
  }

  let buffer = '';
  let stderrBuf = '';
  // Exactly one terminal event per run. The CLI's own `result` event ends the
  // run; the process exiting is only the fallback. Waiting for 'close' alone
  // hung runs whose tools left a grandchild holding stdout open.
  let finished = false;
  let sessionId: string | null = null;
  const finish = (type: 'done' | 'error', error?: string) => {
    if (finished) return;
    finished = true;
    if (payload.conversation) {
      // A failed turn leaves the session in an unknown state: forget it, so the
      // next turn retells the conversation rather than resuming a broken one.
      if (type === 'done' && sessionId) {
        chatSessions.set(payload.conversation, {
          sessionId,
          cwd,
          dirs: dirsKey,
          systemHash,
          model: payload.model ?? null,
          turns: payload.messages.length,
        });
      } else {
        chatSessions.delete(payload.conversation);
      }
    }
    emit(sender, payload.requestId, type, undefined, error, runRoot(payload));
    activeStreams.delete(payload.requestId);
  };
  const handleLine = (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    let evt: ClaudeCliEvent;
    try {
      evt = JSON.parse(line) as ClaudeCliEvent;
    } catch {
      return; // ignore non-JSON lines
    }
    if (handleControl(evt)) return;
    if (evt.session_id) sessionId = evt.session_id;
    const end = forwardCliEvent(sender, payload.requestId, evt, runRoot(payload));
    if (!end) return;
    finish(end.type, end.error);
    // Nothing more to say to it: closing stdin is what lets an interactive CLI exit.
    if (interactive) child.stdin.end();
    // The answer is in; a CLI that lingers past its own result has nothing left to say.
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    }, 5000);
  };

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      handleLine(line);
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderrBuf += chunk;
  });

  child.on('error', (err) => {
    const msg = `claude error: ${err.message}`;
    recordError({
      runId: payload.requestId,
      workspacePath: runRoot(payload),
      category: 'cli_exit',
      message: msg,
    });
    finish('error', msg);
  });

  const finishFromExit = (code: number | null) => {
    if (finished) return;
    if (buffer) handleLine(buffer);
    buffer = '';
    if (code !== 0 && code !== null) {
      const msg = stderrBuf.trim().slice(0, 600) || `claude exited with code ${code}`;
      recordError({
        runId: payload.requestId,
        workspacePath: runRoot(payload),
        category: 'cli_exit',
        message: msg,
        details: { exitCode: code },
      });
      finish('error', msg);
    } else {
      finish('done');
    }
  };
  // 'close' waits for every holder of the pipes; 'exit' is the process itself.
  // Give 'close' a moment to deliver the tail of stdout, then stop waiting.
  let exitTimer: NodeJS.Timeout | null = null;
  child.on('exit', (code) => {
    exitTimer = setTimeout(() => finishFromExit(code), 1500);
  });
  child.on('close', (code) => {
    if (exitTimer) clearTimeout(exitTimer);
    finishFromExit(code);
  });
}

/** Token counts as the Messages API reports them, on a message or on a run's result. */
interface CliUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

interface ClaudeCliEvent {
  type?: string;
  subtype?: string;
  /** the CLI's id for this conversation, on every event — what `--resume` takes */
  session_id?: string;
  /** set on messages that belong to a subagent — their context is not the run's */
  parent_tool_use_id?: string | null;
  /** on `result`: totals for the whole run */
  usage?: CliUsage;
  total_cost_usd?: number;
  num_turns?: number;
  modelUsage?: Record<string, { contextWindow?: number }>;
  /** present on the `system`/`init` event — the model Claude Code actually uses */
  model?: string;
  tools?: string[];
  message?: {
    model?: string;
    usage?: CliUsage;
    content?: Array<{
      type: string;
      text?: string;
      /** extended-thinking block content */
      thinking?: string;
      name?: string;
      input?: Record<string, unknown>;
      /** tool_result block content (string, or an array of text parts) */
      content?: string | Array<{ type?: string; text?: string }>;
      is_error?: boolean;
    }>;
  };
  delta?: { type?: string; text?: string; thinking?: string };
  error?: string | { message?: string };
  /** on `control_request` / `control_cancel_request` (interactive runs) */
  request_id?: string;
  request?: { subtype?: string; tool_name?: string; input?: Record<string, unknown> };
}

function summarizeToolUse(
  name: string | undefined,
  input: Record<string, unknown> | undefined
): string {
  if (!name) return '🔧 (tool)';
  if (name === ASK_TOOL) return questionsMarkdown(parseQuestions(input));
  const file = (input?.file_path ?? input?.path ?? input?.notebook_path) as
    | string
    | undefined;
  const cmd = input?.command as string | undefined;
  const pattern = input?.pattern as string | undefined;

  // Bash commands deserve a real fenced code block so syntax highlighting
  // works in the chat renderer.
  if (name === 'Bash' && cmd) {
    return `🔧 **Bash**\n\n\`\`\`bash\n${cmd}\n\`\`\``;
  }

  // Edit/Write show a unified diff-style header so the path is unambiguous.
  if ((name === 'Edit' || name === 'Write') && file) {
    return `🔧 **${name}** \`${file}\``;
  }

  const detail = file
    ? `\`${file.split('/').slice(-2).join('/')}\``
    : pattern
      ? `\`${pattern}\``
      : cmd
        ? `\`${cmd.slice(0, 80)}${cmd.length > 80 ? '…' : ''}\``
        : '';
  return `🔧 **${name}**${detail ? ` ${detail}` : ''}`;
}

// Tools that create or modify files on disk — the signal for "what did this run
// output?". Map each to a coarse op so the UI can distinguish creates from edits.
const FILE_WRITE_TOOLS: Record<string, 'write' | 'edit'> = {
  Write: 'write',
  Create: 'write',
  Edit: 'edit',
  MultiEdit: 'edit',
  Update: 'edit',
  NotebookEdit: 'edit',
};

/** Extract the file path a write/edit tool acted on, if any. */
function fileFromToolUse(
  name: string | undefined,
  input: Record<string, unknown> | undefined
): { path: string; tool: string; op: 'write' | 'edit' } | null {
  if (!name) return null;
  const op = FILE_WRITE_TOOLS[name];
  if (!op) return null;
  const path = (input?.file_path ?? input?.path ?? input?.notebook_path) as string | undefined;
  if (!path || typeof path !== 'string') return null;
  return { path, tool: name, op };
}

function forwardCliEvent(
  sender: Electron.WebContents,
  requestId: string,
  evt: ClaudeCliEvent,
  workspacePath: string | null
): { type: 'done' | 'error'; error?: string } | void {
  // Claude Code stream-json emits several event shapes. Surface text content
  // and tool use from `assistant` messages, and forward errors verbatim.
  // The init `system` event reports the model Claude Code actually resolved.
  if (evt.type === 'system' && evt.subtype === 'init') {
    const model = evt.model ?? evt.message?.model;
    if (model) {
      try {
        updateRunResolvedModel(requestId, model);
      } catch {
        // best-effort
      }
    }
    return;
  }
  if (evt.type === 'assistant' && evt.message?.content) {
    // The prompt this message was answered from is the context in use at that
    // moment: fresh input plus both cache halves. Subagent messages have their
    // own window, so only the main thread counts.
    const mu = evt.message.usage;
    if (mu && !evt.parent_tool_use_id) {
      const context =
        (mu.input_tokens ?? 0) +
        (mu.cache_read_input_tokens ?? 0) +
        (mu.cache_creation_input_tokens ?? 0);
      if (context > 0) {
        try {
          updateRunUsage(requestId, { contextTokens: context });
        } catch {
          // usage is best-effort
        }
      }
    }
    for (const block of evt.message.content) {
      if (block.type === 'text' && block.text) {
        emit(sender, requestId, 'delta', block.text, undefined, workspacePath, 'text');
      } else if (block.type === 'thinking' && block.thinking) {
        emit(sender, requestId, 'delta', block.thinking, undefined, workspacePath, 'thinking');
      } else if (block.type === 'tool_use') {
        emit(
          sender,
          requestId,
          'delta',
          summarizeToolUse(block.name, block.input),
          undefined,
          workspacePath,
          'tool'
        );
        // Record file output so the run can be matched to what it produced.
        const touched = fileFromToolUse(block.name, block.input);
        if (touched) {
          try {
            recordRunFile({
              runId: requestId,
              workspacePath,
              path: touched.path,
              tool: touched.tool,
              op: touched.op,
            });
          } catch {
            // audit metadata is best-effort
          }
        }
      }
    }
    return;
  }
  // Tool results arrive on `user` events — surface a truncated preview.
  if (evt.type === 'user' && evt.message?.content) {
    for (const block of evt.message.content) {
      if (block.type !== 'tool_result') continue;
      const raw =
        typeof block.content === 'string'
          ? block.content
          : (block.content ?? [])
              .map((p) => p.text ?? '')
              .join('')
              .trim();
      if (!raw) continue;
      const preview = raw.length > 600 ? raw.slice(0, 600) + '\n… (truncated)' : raw;
      emit(sender, requestId, 'delta', preview, undefined, workspacePath, 'tool_result');
    }
    return;
  }
  if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta' && evt.delta.text) {
    emit(sender, requestId, 'delta', evt.delta.text, undefined, workspacePath, 'text');
    return;
  }
  if (evt.type === 'content_block_delta' && evt.delta?.type === 'thinking_delta' && evt.delta.thinking) {
    emit(sender, requestId, 'delta', evt.delta.thinking, undefined, workspacePath, 'thinking');
    return;
  }
  // `result` is the CLI's last word: it ends the run (the caller emits it once).
  if (evt.type === 'result') {
    try {
      const windows = Object.values(evt.modelUsage ?? {})
        .map((m) => m.contextWindow ?? 0)
        .filter(Boolean);
      updateRunUsage(requestId, {
        inputTokens: evt.usage?.input_tokens,
        outputTokens: evt.usage?.output_tokens,
        cacheReadTokens: evt.usage?.cache_read_input_tokens,
        cacheWriteTokens: evt.usage?.cache_creation_input_tokens,
        contextWindow: windows.length ? Math.max(...windows) : undefined,
        costUsd: evt.total_cost_usd,
        numTurns: evt.num_turns,
      });
    } catch {
      // usage is best-effort; a failed write must not fail the run
    }
    if (!evt.subtype || evt.subtype === 'success') return { type: 'done' };
    const msg =
      typeof evt.error === 'string'
        ? evt.error
        : evt.error?.message ?? `claude returned ${evt.subtype}`;
    recordError({
      runId: requestId,
      workspacePath,
      category: 'cli_exit',
      message: msg,
      details: { subtype: evt.subtype },
    });
    return { type: 'error', error: msg };
  }
}

/** Put one tool call's questions to the user and wait — or until the run is stopped. */
function askOverApi(
  sender: Electron.WebContents,
  payload: ClaudePayload,
  questions: QuestionQueue,
  call: Anthropic.ToolUseBlock,
  signal: AbortSignal
): Promise<Anthropic.ToolResultBlockParam> {
  const asked = parseQuestions(call.input);
  if (asked.length === 0) {
    return Promise.resolve({
      type: 'tool_result',
      tool_use_id: call.id,
      content: 'The question could not be read. Ask it again with at least one question.',
      is_error: true,
    });
  }
  emit(sender, payload.requestId, 'delta', questionsMarkdown(asked), undefined, runRoot(payload), 'tool');
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error('Request was aborted.'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    questions.add({ id: call.id, questions: asked }, (answers) => {
      signal.removeEventListener('abort', stop);
      const content = `The user answered: ${asked
        .map((a) => `"${a.question}"="${answers[a.question] ?? ''}"`)
        .join(', ')}`;
      emit(sender, payload.requestId, 'delta', content, undefined, runRoot(payload), 'tool_result');
      resolve({ type: 'tool_result', tool_use_id: call.id, content });
    });
  });
}

async function streamViaApi(sender: Electron.WebContents, payload: ClaudePayload) {
  const apiKey = getApiKey();
  if (!apiKey) {
    const msg =
      'No API key set. Open Settings to add one, or switch the backend to the local Claude CLI.';
    recordError({
      runId: payload.requestId,
      workspacePath: runRoot(payload),
      category: 'api',
      message: msg,
    });
    emit(sender, payload.requestId, 'error', undefined, msg, runRoot(payload));
    return;
  }

  const controller = new AbortController();
  const questions = payload.interactive ? questionQueue(sender, payload.requestId) : undefined;
  activeStreams.set(payload.requestId, { abort: controller, questions });

  const client = new Anthropic({ apiKey });
  // A bare alias (`haiku`) is something only the CLI resolves; this backend
  // needs a full id, so an alias falls back to the default model.
  const asked = payload.model && payload.model.startsWith('claude-') ? payload.model : undefined;
  const model = asked ?? store.get('model') ?? 'claude-opus-4-7';

  // Record the exact invocation for audit (no prompt duplication — it's stored
  // in its own column). The requested model is also the resolved one for the API
  // backend, but we refine it from message_start below.
  try {
    updateRunCommand(payload.requestId, {
      command: 'api:messages.stream',
      permissionMode: 'api',
      modelSource: payload.model ? 'explicit' : store.get('model') ? 'settings-default' : 'api-default',
    });
    updateRunResolvedModel(payload.requestId, model);
  } catch {
    // best-effort
  }

  try {
    const messages: Anthropic.MessageParam[] = [...payload.messages];
    // One request per run — unless the run asks the user something: the answer
    // goes back as that tool's result and the same conversation continues.
    const spent = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, turns: 0 };
    for (;;) {
      const stream = client.messages.stream(
        {
          model,
          max_tokens: payload.maxTokens ?? 4096,
          system: payload.system,
          messages,
          ...(questions ? { tools: [ASK_TOOL_SPEC] } : {}),
        },
        { signal: controller.signal }
      );

      for await (const event of stream) {
        if (event.type === 'message_start' && event.message?.model) {
          try {
            updateRunResolvedModel(payload.requestId, event.message.model);
            const u = event.message.usage as CliUsage | undefined;
            const input =
              (u?.input_tokens ?? 0) +
              (u?.cache_read_input_tokens ?? 0) +
              (u?.cache_creation_input_tokens ?? 0);
            spent.input += u?.input_tokens ?? 0;
            spent.cacheRead += u?.cache_read_input_tokens ?? 0;
            spent.cacheWrite += u?.cache_creation_input_tokens ?? 0;
            spent.turns += 1;
            // The prompt of a request is the context in use at that moment.
            updateRunUsage(payload.requestId, {
              inputTokens: spent.input,
              cacheReadTokens: spent.cacheRead,
              cacheWriteTokens: spent.cacheWrite,
              contextTokens: input || undefined,
              numTurns: spent.turns,
            });
          } catch {
            // best-effort
          }
        }
        if (event.type === 'message_delta') {
          try {
            const out = (event.usage as CliUsage | undefined)?.output_tokens;
            if (out) updateRunUsage(payload.requestId, { outputTokens: spent.output + out });
          } catch {
            // best-effort
          }
        }
        if (event.type === 'content_block_delta') {
          // The SDK delta union varies by version; read channel-relevant fields loosely
          // so extended-thinking deltas surface too without a type-version dependency.
          const delta = event.delta as { type?: string; text?: string; thinking?: string };
          if (delta.type === 'text_delta' && delta.text) {
            emit(sender, payload.requestId, 'delta', delta.text, undefined, runRoot(payload), 'text');
          } else if (delta.type === 'thinking_delta' && delta.thinking) {
            emit(
              sender,
              payload.requestId,
              'delta',
              delta.thinking,
              undefined,
              runRoot(payload),
              'thinking'
            );
          }
        }
      }
      if (!questions) break;
      const reply = await stream.finalMessage();
      spent.output += reply.usage.output_tokens;
      const calls = reply.content.filter((c): c is Anthropic.ToolUseBlock => c.type === 'tool_use');
      if (reply.stop_reason !== 'tool_use' || calls.length === 0) break;
      const results = await Promise.all(
        calls.map((call) => askOverApi(sender, payload, questions, call, controller.signal))
      );
      messages.push({ role: 'assistant', content: reply.content }, { role: 'user', content: results });
    }
    emit(sender, payload.requestId, 'done', undefined, undefined, runRoot(payload));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordError({
      runId: payload.requestId,
      workspacePath: runRoot(payload),
      category: 'api',
      message: msg,
    });
    emit(sender, payload.requestId, 'error', undefined, msg, runRoot(payload));
  } finally {
    activeStreams.delete(payload.requestId);
  }
}

function cancelClaude(requestId: string) {
  const s = activeStreams.get(requestId);
  if (s) {
    s.abort?.abort();
    s.kill?.();
  }
  activeStreams.delete(requestId);
  try {
    finishRun(requestId, 'cancelled', 'cancelled by user');
  } catch {
    // non-fatal
  }
  // If this was a hook run, emit its terminal event NOW so anything waiting on
  // the hook (e.g. autopilot blocking on wave-complete) is released immediately,
  // rather than depending on the killed child's async close. finalizeHookRun is
  // idempotent (it removes the entry), so the later natural close is a no-op.
  finalizeHookRun(requestId, 'error', 'cancelled by user');
}

// ---------- Default content seeding (Claude Code compatible) ----------

async function seedDefaultSkills(root: string, opts?: SeedOpts): Promise<SeedReport> {
  const skillsDir = path.join(root, '.claude', 'skills');
  await ensureDir(skillsDir);

  const skills = defaultSkillsLibrary();

  const report = emptyReport();
  for (const [name, body] of Object.entries(skills)) {
    const dir = path.join(skillsDir, name);
    await ensureDir(dir);
    const file = path.join(dir, 'SKILL.md');
    await seedDefaultFile(file, `skills/${name}/SKILL.md`, body, seedLedger, report, opts);
  }
  seedLedger.flush();
  return report;
}

async function seedDefaultAgents(root: string, opts?: SeedOpts): Promise<SeedReport> {
  const agentsDir = path.join(root, '.claude', 'agents');
  await ensureDir(agentsDir);

  const agents = defaultAgentsLibrary();
  const report = emptyReport();
  for (const [name, body] of Object.entries(agents)) {
    const file = path.join(agentsDir, `${name}.md`);
    await seedDefaultFile(file, `agents/${name}.md`, body, seedLedger, report, opts);
  }
  seedLedger.flush();
  return report;
}

