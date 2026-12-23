import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type {
  AgentMeta,
  BranchDiff,
  BranchSummary,
  PrCheckout,
  FileDiff,
  WorkspaceSearch,
  CheckpointInfo,
  CheckpointRestore,
  FileAuthor,
  PrFile,
  PrReviewComment,
  SpecReviewStamp,
  McpCallResult,
  McpToolMeta,
  TicketAction,
  TicketCapability,
  TicketProviderConfig,
  TicketDetail,
  TicketSummary,
  DataResetOptions,
  DataResetReport,
  DataUsage,
  ClaudeStreamEvent,
  ClaudeStreamPayload,
  RunAnswers,
  DirEntry,
  RepoCandidate,
  WorkspaceRepo,
  WorkspaceRepoResult,
  ErrorRow,
  RunRow,
  RunFileRow,
  RunFileCount,
  SpecFileChange,
  SeedReport,
  SkillMeta,
  SpecEventRow,
  SpecRunStat,
  SpecKind,
  SpecMeta,
  SpecPhase,
  SpecFlowPatch,
  SpecVersionedFile,
  SpecDocVersion,
  SteeringFile,
  SteeringWriteInput,
  HookConfig,
  HookRunRow,
  HookFireEvent,
  McpServerMeta,
  ModelDiscovery,
  GitHubRepoInfo,
  GitHubAuthStatus,
  PullRequestMeta,
  GitHubOpResult,
  TerminalCreateOpts,
  VoiceSettings,
  VoiceStatus,
  VoiceSpeech,
  VoiceTranscript,
  TerminalCreateResult,
  TerminalDataEvent,
  TerminalExitEvent,
  FleetSnapshot,
  WideState,
} from './shared/types';
import type { ContextInventory, RunUsageRow } from './shared/context';

type StreamHandler = (event: ClaudeStreamEvent) => void;

const api = {
  workspace: {
    pick: () => ipcRenderer.invoke('workspace:pick') as Promise<string | null>,
    getLast: () => ipcRenderer.invoke('workspace:get-last') as Promise<string | null>,
    getRecents: () => ipcRenderer.invoke('workspace:get-recents') as Promise<string[]>,
    open: (p: string) => ipcRenderer.invoke('workspace:open', p) as Promise<string>,
    /** Upgrade-only re-seed of the bundled library; reports what it changed. */
    seedUpgrade: (root: string) =>
      ipcRenderer.invoke('workspace:seed-upgrade', root) as Promise<SeedReport>,
    listTree: (p: string) => ipcRenderer.invoke('workspace:list-tree', p) as Promise<DirEntry[]>,
    /** The repositories the workspace is made of — one implicit entry without a manifest. */
    repos: (root: string) => ipcRenderer.invoke('workspace:repos', root) as Promise<WorkspaceRepo[]>,
    /** Git repositories under the folder that the manifest does not list yet. */
    detectRepos: (root: string) =>
      ipcRenderer.invoke('workspace:detect-repos', root) as Promise<RepoCandidate[]>,
    pickRepo: () => ipcRenderer.invoke('workspace:pick-repo') as Promise<string | null>,
    addRepo: (args: { root: string; path: string; id?: string; role?: string }) =>
      ipcRenderer.invoke('workspace:add-repo', args) as Promise<WorkspaceRepoResult>,
    removeRepo: (args: { root: string; id: string }) =>
      ipcRenderer.invoke('workspace:remove-repo', args) as Promise<WorkspaceRepoResult>,
    setRepoRole: (args: { root: string; id: string; role: string }) =>
      ipcRenderer.invoke('workspace:set-repo-role', args) as Promise<WorkspaceRepoResult>,
  },
  specs: {
    list: (root: string) => ipcRenderer.invoke('specs:list', root) as Promise<SpecMeta[]>,
    create: (root: string, name: string, kind: SpecKind, brief?: string) =>
      ipcRenderer.invoke('specs:create', root, name, kind, brief) as Promise<SpecMeta>,
    read: (root: string, id: string) =>
      ipcRenderer.invoke('specs:read', root, id) as Promise<{
        meta: SpecMeta;
        files: Record<string, string>;
      }>,
    writeFile: (root: string, id: string, file: string, content: string) =>
      ipcRenderer.invoke('specs:write-file', root, id, file, content) as Promise<SpecMeta>,
    advance: (root: string, id: string) =>
      ipcRenderer.invoke('specs:advance', root, id) as Promise<SpecMeta>,
    setPhase: (root: string, id: string, phase: SpecPhase) =>
      ipcRenderer.invoke('specs:set-phase', root, id, phase) as Promise<SpecMeta>,
    /** The Tasks gate and the documents' bases — the only spec.json keys the flow writes. */
    setFlow: (root: string, id: string, patch: SpecFlowPatch) =>
      ipcRenderer.invoke('specs:set-flow', root, id, patch) as Promise<SpecMeta | null>,
    /** Save a document as it is, before a run replaces it. Null when there was nothing to save. */
    snapshot: (root: string, id: string, file: SpecVersionedFile, label: string) =>
      ipcRenderer.invoke('specs:snapshot', root, id, file, label) as Promise<SpecDocVersion | null>,
    /** A document's saved versions, newest first. */
    versions: (root: string, id: string, file: SpecVersionedFile) =>
      ipcRenderer.invoke('specs:versions', root, id, file) as Promise<SpecDocVersion[]>,
    /** Put a saved version back (the current text is saved first). */
    restoreVersion: (root: string, id: string, file: SpecVersionedFile, name: string) =>
      ipcRenderer.invoke('specs:restore-version', root, id, file, name) as Promise<SpecMeta>,
    delete: (root: string, id: string) =>
      ipcRenderer.invoke('specs:delete', root, id) as Promise<void>,
    /** `review.md` beside the spec, or null when the branch was never reviewed. */
    /** `repoId` picks one repository's review in a multi-repo workspace. */
    readReview: (root: string, id: string, repoId?: string) =>
      ipcRenderer.invoke('specs:read-review', root, id, repoId) as Promise<string | null>,
    saveReview: (args: {
      root: string;
      id: string;
      markdown: string;
      stamp: SpecReviewStamp;
      repoId?: string;
    }) =>
      ipcRenderer.invoke('specs:save-review', args) as Promise<SpecMeta | null>,
  },
  /** Wholesale reset of the SDD data — specs on disk + the history DB. */
  data: {
    usage: (root: string) => ipcRenderer.invoke('data:usage', root) as Promise<DataUsage>,
    reset: (root: string, opts: DataResetOptions) =>
      ipcRenderer.invoke('data:reset', root, opts) as Promise<DataResetReport>,
  },
  skills: {
    list: (root: string) => ipcRenderer.invoke('skills:list', root) as Promise<SkillMeta[]>,
    read: (p: string) => ipcRenderer.invoke('skills:read', p) as Promise<string>,
    seedDefaults: (root: string) =>
      ipcRenderer.invoke('skills:create-default', root) as Promise<SeedReport>,
    /** `p` is the skill's SKILL.md; its whole directory is removed. */
    delete: (root: string, p: string) =>
      ipcRenderer.invoke('skills:delete', root, p) as Promise<void>,
  },
  agents: {
    list: (root: string) => ipcRenderer.invoke('agents:list', root) as Promise<AgentMeta[]>,
    read: (p: string) => ipcRenderer.invoke('agents:read', p) as Promise<string>,
    seedDefaults: (root: string) =>
      ipcRenderer.invoke('agents:create-default', root) as Promise<SeedReport>,
    delete: (root: string, p: string) =>
      ipcRenderer.invoke('agents:delete', root, p) as Promise<void>,
  },
  steering: {
    list: (root: string) =>
      ipcRenderer.invoke('steering:list', root) as Promise<SteeringFile[]>,
    seedDefaults: (root: string) =>
      ipcRenderer.invoke('steering:create-default', root) as Promise<SeedReport>,
    write: (root: string, input: SteeringWriteInput) =>
      ipcRenderer.invoke('steering:write', root, input) as Promise<SteeringFile>,
    remove: (root: string, filePath: string) =>
      ipcRenderer.invoke('steering:delete', root, filePath) as Promise<void>,
    preview: (root: string, opts: { files?: string[]; manualRefs?: string[] }) =>
      ipcRenderer.invoke('steering:preview', root, opts) as Promise<string>,
    getPins: (root: string) =>
      ipcRenderer.invoke('steering:get-pins', root) as Promise<string[]>,
    setPins: (root: string, names: string[]) =>
      ipcRenderer.invoke('steering:set-pins', root, names) as Promise<string[]>,
  },
  context: {
    /** What every run carries before its prompt — files read, nothing started. */
    inventory: (root: string) =>
      ipcRenderer.invoke('context:inventory', root) as Promise<ContextInventory>,
  },
  hooks: {
    list: (root: string) => ipcRenderer.invoke('hooks:list', root) as Promise<HookConfig[]>,
    read: (p: string) => ipcRenderer.invoke('hooks:read', p) as Promise<string>,
    write: (root: string, hook: HookConfig) =>
      ipcRenderer.invoke('hooks:write', root, hook) as Promise<HookConfig>,
    delete: (root: string, id: string) =>
      ipcRenderer.invoke('hooks:delete', root, id) as Promise<void>,
    toggle: (root: string, id: string, enabled: boolean) =>
      ipcRenderer.invoke('hooks:toggle', root, id, enabled) as Promise<void>,
    fire: (
      trigger: HookConfig['trigger'],
      ctx: {
        root: string;
        specId?: string | null;
        specKind?: SpecKind;
        fileHints?: string[];
        taskId?: string | null;
        label?: string;
      }
    ) => ipcRenderer.invoke('hooks:fire', trigger, ctx) as Promise<void>,
    fireOne: (
      root: string,
      id: string,
      ctx: { root?: string; specId?: string | null; fileHints?: string[] }
    ) => ipcRenderer.invoke('hooks:fire-one', root, id, ctx) as Promise<void>,
    seedDefaults: (root: string) =>
      ipcRenderer.invoke('hooks:create-default', root) as Promise<SeedReport>,
    generateFromNl: (root: string, description: string) =>
      ipcRenderer.invoke('hooks:generate-from-nl', root, description) as Promise<void>,
    listRuns: (opts: { workspacePath?: string | null; limit?: number }) =>
      ipcRenderer.invoke('hooks:list-runs', opts) as Promise<HookRunRow[]>,
    onEvent: (handler: (ev: HookFireEvent) => void) => {
      const listener = (_: unknown, ev: HookFireEvent) => handler(ev);
      ipcRenderer.on('hook:event', listener);
      return () => ipcRenderer.removeListener('hook:event', listener);
    },
  },
  fs: {
    read: (p: string) => ipcRenderer.invoke('fs:read', p) as Promise<string>,
    write: (p: string, content: string) =>
      ipcRenderer.invoke('fs:write', p, content) as Promise<void>,
  },
  mcp: {
    list: (root?: string | null) =>
      ipcRenderer.invoke('mcp:list', root) as Promise<McpServerMeta[]>,
    /** Connect, handshake and read `tools/list`, with a suggested capability map. */
    listTools: (args: { root?: string | null; server: string; url?: string }) =>
      ipcRenderer.invoke('mcp:list-tools', args) as Promise<{
        ok: boolean;
        tools: McpToolMeta[];
        map?: Partial<Record<TicketCapability, string>>;
        error?: string;
        authRequired?: boolean;
        /** The exchange that failed — url, status, session state, server's own words. */
        detail?: Record<string, unknown>;
        server?: { name: string; url?: string; type: string; scope: string };
        auth?: 'none' | 'manual' | 'oauth';
      }>,
  },

  // Trackers, over MCP. Every write is planned as explicit tool calls first
  // (`plan`) and only sent once confirmed (`apply`).
  tickets: {
    listProviders: (root: string) =>
      ipcRenderer.invoke('tickets:list-providers', root) as Promise<TicketProviderConfig[]>,
    saveProvider: (args: { root: string; provider: TicketProviderConfig }) =>
      ipcRenderer.invoke('tickets:save-provider', args) as Promise<TicketProviderConfig[]>,
    deleteProvider: (args: { root: string; id: string }) =>
      ipcRenderer.invoke('tickets:delete-provider', args) as Promise<TicketProviderConfig[]>,
    /** Open tickets across every enabled tracker, for seeding a spec from one. */
    listOpen: (args: { root: string; limit?: number }) =>
      ipcRenderer.invoke('tickets:list-open', args) as Promise<
        { provider: TicketProviderConfig; tickets: TicketSummary[]; error?: string }[]
      >,
    /** The tracker's own search, by key or words, in any state — not capped like `listOpen`. */
    search: (args: { root: string; query: string; limit?: number }) =>
      ipcRenderer.invoke('tickets:search', args) as Promise<
        { provider: TicketProviderConfig; tickets: TicketSummary[]; error?: string }[]
      >,
    /** The clients / projects this tracker scopes tickets by. */
    listScopes: (args: { root: string; providerId: string }) =>
      ipcRenderer.invoke('tickets:list-scopes', args) as Promise<{
        ok: boolean;
        scopes: { key: string; label: string }[];
        error?: string;
        /** Present only when the call worked but nothing could be read out of it. */
        raw?: { tool: string; text: string; structured: unknown };
      }>,
    /** The ticket's content, shaped into the documents a spec starts from. */
    seed: (args: {
      root: string;
      providerId: string;
      ticket: TicketSummary;
      kind: 'feature' | 'bugfix';
    }) =>
      ipcRenderer.invoke('tickets:seed', args) as Promise<{
        ok: boolean;
        seed: { brief: string; requirements: string; plan: string | null };
        error?: string;
      }>,
    /**
     * One ticket, read in full — for looking at it before deciding to work on
     * it. Creates nothing; `detail` is filled from the row alone when the
     * tracker has no `get` tool or the call fails.
     */
    detail: (args: { root: string; providerId: string; ticket: TicketSummary }) =>
      ipcRenderer.invoke('tickets:detail', args) as Promise<{
        ok: boolean;
        detail: TicketDetail;
        error?: string;
      }>,
    /** Attach an existing ticket to a spec, without creating anything. */
    link: (args: { root: string; specId: string; ticket: TicketSummary; applied?: string[] }) =>
      ipcRenderer.invoke('tickets:link', args) as Promise<SpecMeta | null>,
    hasToken: (server: string) => ipcRenderer.invoke('tickets:has-token', server) as Promise<boolean>,
    /** How this server is authenticated right now. */
    authStatus: (server: string) =>
      ipcRenderer.invoke('tickets:auth-status', server) as Promise<{
        mode: 'none' | 'manual' | 'oauth';
        account?: string;
        expiresAt?: number;
        issuer?: string;
      }>,
    /**
     * Start the interactive OAuth sign-in. Resolves when the browser redirect
     * lands — the promise is the completion signal, so there is nothing to
     * subscribe to.
     */
    signIn: (args: { root?: string | null; server: string; scope?: string }) =>
      ipcRenderer.invoke('tickets:sign-in', args) as Promise<{
        ok: boolean;
        expiresAt?: number;
        error?: string;
      }>,
    signOut: (server: string) => ipcRenderer.invoke('tickets:sign-out', server) as Promise<void>,
    setToken: (args: { server: string; token: string | null }) =>
      ipcRenderer.invoke('tickets:set-token', args) as Promise<void>,
    plan: (args: { root: string; specId: string; event: unknown }) =>
      ipcRenderer.invoke('tickets:plan', args) as Promise<
        { provider: TicketProviderConfig; actions: TicketAction[] }[]
      >,
    apply: (args: {
      root: string;
      specId: string;
      providerId: string;
      actions: TicketAction[];
      eventId: string;
    }) =>
      ipcRenderer.invoke('tickets:apply', args) as Promise<{
        ok: boolean;
        results: McpCallResult[];
        error?: string;
        meta?: SpecMeta | null;
      }>,
    /** The one call that would file this ticket — shown before `create` sends it. */
    planCreate: (args: {
      root: string;
      providerId: string;
      draft: { title: string; description: string; kind: SpecKind };
    }) =>
      ipcRenderer.invoke('tickets:plan-create', args) as Promise<{
        action?: TicketAction;
        error?: string;
      }>,
    create: (args: { root: string; providerId: string; action: TicketAction }) =>
      ipcRenderer.invoke('tickets:create', args) as Promise<{
        ok: boolean;
        key?: string | null;
        url?: string | null;
        error?: string;
        authRequired?: boolean;
      }>,
    call: (args: { root: string; providerId: string; tool: string; args: Record<string, unknown> }) =>
      ipcRenderer.invoke('tickets:call', args) as Promise<McpCallResult>,
  },
  settings: {
    getModel: () => ipcRenderer.invoke('settings:get-model') as Promise<string>,
    setModel: (m: string) => ipcRenderer.invoke('settings:set-model', m) as Promise<void>,
    hasApiKey: () => ipcRenderer.invoke('settings:has-api-key') as Promise<boolean>,
    setApiKey: (k: string) => ipcRenderer.invoke('settings:set-api-key', k) as Promise<void>,
    clearApiKey: () => ipcRenderer.invoke('settings:clear-api-key') as Promise<void>,
    getBackend: () =>
      ipcRenderer.invoke('settings:get-backend') as Promise<'cli' | 'api'>,
    setBackend: (b: 'cli' | 'api') =>
      ipcRenderer.invoke('settings:set-backend', b) as Promise<void>,
    getMaxConcurrency: () =>
      ipcRenderer.invoke('settings:get-max-concurrency') as Promise<number>,
    setMaxConcurrency: (n: number) =>
      ipcRenderer.invoke('settings:set-max-concurrency', n) as Promise<void>,
    getPermissions: () =>
      ipcRenderer.invoke('settings:get-permissions') as Promise<{
        allowedTools: string[];
        permissionMode: 'default' | 'acceptEdits' | 'bypassPermissions';
        allowBash: boolean;
        runMcp: boolean;
      }>,
    setPermissions: (perms: {
      allowedTools?: string[];
      permissionMode?: 'default' | 'acceptEdits' | 'bypassPermissions';
      allowBash?: boolean;
      /** load the user's MCP servers into every run (off by default) */
      runMcp?: boolean;
    }) => ipcRenderer.invoke('settings:set-permissions', perms) as Promise<void>,
  },
  cli: {
    detect: () =>
      ipcRenderer.invoke('cli:detect') as Promise<{
        found: boolean;
        binary?: string;
        version?: string;
        error?: string;
      }>,
  },
  models: {
    /** Models reachable from this machine — Models API + local Claude config. */
    list: (workspacePath?: string | null) =>
      ipcRenderer.invoke('models:list', workspacePath) as Promise<ModelDiscovery>,
  },
  git: {
    status: (cwd: string) =>
      ipcRenderer.invoke('git:status', cwd) as Promise<{
        isRepo: boolean;
        branch: string | null;
        hasChanges: boolean;
        staged: number;
        unstaged: number;
        untracked: number;
        ahead: number;
        behind: number;
        upstream: string | null;
        hasOrigin: boolean;
      }>,
    /** Commits + per-file line counts this branch adds on top of its base. */
    branchSummary: (args: { cwd: string; base?: string }) =>
      ipcRenderer.invoke('git:branch-summary', args) as Promise<BranchSummary>,
    /** The patch text behind `branchSummary` — what a code review reads. */
    branchDiff: (args: { cwd: string; base?: string }) =>
      ipcRenderer.invoke('git:branch-diff', args) as Promise<BranchDiff>,
    /** Fetch a PR and check its head out into a private worktree (see `PrCheckout`). */
    prCheckout: (args: { cwd: string; number: number; base: string }) =>
      ipcRenderer.invoke('git:pr-checkout', args) as Promise<PrCheckout>,
    /** Remove review worktrees of PRs not in `keep`. */
    prCheckoutPrune: (args: { cwd: string; keep: number[] }) =>
      ipcRenderer.invoke('git:pr-checkout-prune', args) as Promise<void>,
    listChanges: (cwd: string) =>
      ipcRenderer.invoke('git:list-changes', cwd) as Promise<{
        ok: boolean;
        files: {
          path: string;
          status: string;
          staged: boolean;
          unstaged: boolean;
          untracked: boolean;
          added?: number;
          deleted?: number;
          mtime?: number;
        }[];
        /** when HEAD was committed (ISO) — a run older than this is not the author of a change */
        headAt?: string;
        error?: string;
      }>,
    /** One file's working-tree diff against HEAD (staged + unstaged). */
    fileDiff: (args: { cwd: string; path: string }) =>
      ipcRenderer.invoke('git:file-diff', args) as Promise<FileDiff>,
    /** Put ONE hunk back to HEAD; `hunk` is the hunk text on screen (refused if stale). */
    revertHunk: (args: { cwd: string; path: string; hunk: string }) =>
      ipcRenderer.invoke('git:revert-hunk', args) as Promise<{ ok: boolean; error?: string; output: string }>,
    /** Does this run have a checkpoint, and which files would a restore touch? */
    checkpointInfo: (args: { cwd: string; runId: string }) =>
      ipcRenderer.invoke('git:checkpoint-info', args) as Promise<CheckpointInfo>,
    /** Put the files runs wrote since this run started back to its checkpoint. */
    checkpointRestore: (args: { cwd: string; runId: string }) =>
      ipcRenderer.invoke('git:checkpoint-restore', args) as Promise<CheckpointRestore>,
    /** Text search across the workspace (`git grep`, ignore-aware). */
    search: (args: { cwd: string; query: string; caseSensitive?: boolean; regex?: boolean }) =>
      ipcRenderer.invoke('git:search', args) as Promise<WorkspaceSearch>,
    stage: (args: { workspacePath: string; paths: string[] }) =>
      ipcRenderer.invoke('git:stage', args) as Promise<{ ok: boolean; error?: string; output: string }>,
    unstage: (args: { workspacePath: string; paths: string[] }) =>
      ipcRenderer.invoke('git:unstage', args) as Promise<{ ok: boolean; error?: string; output: string }>,
    stageAll: (cwd: string) =>
      ipcRenderer.invoke('git:stage-all', cwd) as Promise<{ ok: boolean; error?: string; output: string }>,
    unstageAll: (cwd: string) =>
      ipcRenderer.invoke('git:unstage-all', cwd) as Promise<{ ok: boolean; error?: string; output: string }>,
    fetch: (cwd: string) =>
      ipcRenderer.invoke('git:fetch', cwd) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
      }>,
    pull: (cwd: string) =>
      ipcRenderer.invoke('git:pull', cwd) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
        branch?: string;
      }>,
    /** Update the current branch or change nothing — what Home asks before a job. */
    pullFastForward: (cwd: string) =>
      ipcRenderer.invoke('git:pull-fast-forward', cwd) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
        branch?: string;
        commits?: number;
      }>,
    push: (cwd: string) =>
      ipcRenderer.invoke('git:push', cwd) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
        pushed?: boolean;
        branch?: string;
      }>,
    listBranches: (cwd: string) =>
      ipcRenderer.invoke('git:list-branches', cwd) as Promise<{
        ok: boolean;
        branches: { name: string; current: boolean; upstream?: string }[];
        current: string | null;
        error?: string;
      }>,
    checkout: (args: {
      workspacePath: string;
      specId?: string;
      branch: string;
      /** multi-repo: the workspace holding the spec, and the repository git ran in */
      specRoot?: string;
      repoId?: string;
    }) =>
      ipcRenderer.invoke('git:checkout', args) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
        branch?: string;
      }>,
    createBranch: (args: {
      workspacePath: string;
      specId?: string;
      branch: string;
      /** start at main / master instead of HEAD — a hotfix */
      fromMain?: boolean;
      /** multi-repo: the workspace holding the spec, and the repository git ran in */
      specRoot?: string;
      repoId?: string;
      /** the branch this one is cut from — recorded on the spec so its PR targets it */
      baseBranch?: string;
    }) =>
      ipcRenderer.invoke('git:create-branch', args) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
        branch?: string;
        existed?: boolean;
      }>,
    commitPush: (args: {
      workspacePath: string;
      specId?: string;
      message: string;
      push?: boolean;
      stageAll?: boolean;
      /** multi-repo: the workspace holding the spec, and the repository git ran in */
      specRoot?: string;
      repoId?: string;
    }) =>
      ipcRenderer.invoke('git:commit-push', args) as Promise<{
        ok: boolean;
        error?: string;
        output: string;
        commitHash?: string;
        pushed?: boolean;
        nothingToCommit?: boolean;
      }>,
  },
  github: {
    /** Is the local `gh` CLI installed and signed in? Octo stores no GitHub token. */
    status: () => ipcRenderer.invoke('github:status') as Promise<GitHubAuthStatus>,
    repoInfo: (cwd: string) =>
      ipcRenderer.invoke('github:repo-info', cwd) as Promise<GitHubRepoInfo>,
    listBranches: (cwd: string) =>
      ipcRenderer.invoke('github:list-branches', cwd) as Promise<
        GitHubOpResult<string[]>
      >,
    listPrs: (args: { cwd: string; state?: 'open' | 'closed' | 'all'; head?: string }) =>
      ipcRenderer.invoke('github:list-prs', args) as Promise<
        GitHubOpResult<PullRequestMeta[]>
      >,
    createPr: (args: {
      cwd: string;
      specId?: string;
      title: string;
      body?: string;
      base?: string;
      head?: string;
      draft?: boolean;
      push?: boolean;
      /** multi-repo: the workspace holding the spec, and the repository git ran in */
      specRoot?: string;
      repoId?: string;
    }) =>
      ipcRenderer.invoke('github:create-pr', args) as Promise<
        GitHubOpResult<PullRequestMeta>
      >,
    mergePr: (args: {
      cwd: string;
      specId?: string;
      number: number;
      method?: 'merge' | 'squash' | 'rebase';
      /** multi-repo: the workspace holding the spec, and the repository git ran in */
      specRoot?: string;
      repoId?: string;
    }) =>
      ipcRenderer.invoke('github:merge-pr', args) as Promise<
        GitHubOpResult<{ merged: boolean; message: string }>
      >,
    /** Replace a PR's description — links the PRs one spec opened across repositories. */
    updatePrBody: (args: { cwd: string; number: number; body: string }) =>
      ipcRenderer.invoke('github:update-pr-body', args) as Promise<GitHubOpResult<PullRequestMeta>>,
    getPr: (args: { cwd: string; number: number }) =>
      ipcRenderer.invoke('github:get-pr', args) as Promise<
        GitHubOpResult<PullRequestMeta & { headSha: string }>
      >,
    prFiles: (args: { cwd: string; number: number }) =>
      ipcRenderer.invoke('github:pr-files', args) as Promise<GitHubOpResult<PrFile[]>>,
    /** Always posts a COMMENT review — never approves or requests changes. */
    prReview: (args: {
      cwd: string;
      number: number;
      body: string;
      commitId?: string;
      comments: PrReviewComment[];
    }) => ipcRenderer.invoke('github:pr-review', args) as Promise<GitHubOpResult<{ url: string }>>,
  },
  history: {
    listRuns: (opts: { workspacePath?: string | null; specId?: string | null; limit?: number }) =>
      ipcRenderer.invoke('history:list-runs', opts) as Promise<RunRow[]>,
    getRun: (id: string) =>
      ipcRenderer.invoke('history:get-run', id) as Promise<RunRow | null>,
    /** Recent runs' measured usage without their text (Activity › Context). */
    runUsage: (workspacePath: string, limit?: number) =>
      ipcRenderer.invoke('history:run-usage', workspacePath, limit) as Promise<RunUsageRow[]>,
    listRunFiles: (runId: string) =>
      ipcRenderer.invoke('history:list-run-files', runId) as Promise<RunFileRow[]>,
    runFileCounts: (opts: { workspacePath?: string | null; specId?: string | null }) =>
      ipcRenderer.invoke('history:run-file-counts', opts) as Promise<RunFileCount[]>,
    listSpecFiles: (opts: { workspacePath?: string | null; specId: string }) =>
      ipcRenderer.invoke('history:list-spec-files', opts) as Promise<SpecFileChange[]>,
    /** Absolute paths a spec's runs wrote — which repositories it touched. */
    specWrites: (args: { workspacePath: string; specId: string }) =>
      ipcRenderer.invoke('history:spec-writes', args) as Promise<string[]>,
    /** The run that last wrote each file in this workspace. */
    fileAuthors: (workspacePath: string) =>
      ipcRenderer.invoke('history:file-authors', workspacePath) as Promise<FileAuthor[]>,
    listErrors: (opts: { workspacePath?: string | null; limit?: number }) =>
      ipcRenderer.invoke('history:list-errors', opts) as Promise<ErrorRow[]>,
    stats: (workspacePath?: string | null) =>
      ipcRenderer.invoke('history:stats', workspacePath) as Promise<{
        total: number;
        errors: number;
        cancelled: number;
        avgDurationMs: number | null;
      }>,
    specRunStats: (workspacePath: string) =>
      ipcRenderer.invoke('history:spec-run-stats', workspacePath) as Promise<SpecRunStat[]>,
    listSpecEvents: (workspacePath: string, specId: string) =>
      ipcRenderer.invoke(
        'history:list-spec-events',
        workspacePath,
        specId
      ) as Promise<SpecEventRow[]>,
  },
  claude: {
    stream: (payload: ClaudeStreamPayload) => ipcRenderer.send('claude:stream', payload),
    cancel: (requestId: string) =>
      ipcRenderer.invoke('claude:cancel', requestId) as Promise<void>,
    /** Answer the question a run is paused on. False when it no longer waits for it. */
    answer: (requestId: string, askId: string, answers: RunAnswers) =>
      ipcRenderer.invoke('claude:answer', requestId, askId, answers) as Promise<boolean>,
    onEvent: (handler: StreamHandler) => {
      const listener = (_: unknown, ev: Parameters<StreamHandler>[0]) => handler(ev);
      ipcRenderer.on('claude:event', listener);
      return () => ipcRenderer.removeListener('claude:event', listener);
    },
  },
  /**
   * Voice mode. Speech becomes text in the main process, through the user's
   * local whisper.cpp CLI; the recording is handed over as WAV bytes and never
   * leaves the machine.
   */
  voice: {
    status: () => ipcRenderer.invoke('voice:status') as Promise<VoiceStatus>,
    setSettings: (patch: Partial<VoiceSettings>) =>
      ipcRenderer.invoke('voice:set-settings', patch) as Promise<VoiceSettings>,
    /** A file dialog for the model. Null when dismissed. */
    pickModel: () => ipcRenderer.invoke('voice:pick-model') as Promise<VoiceSettings | null>,
    /** Ask the OS for the microphone (macOS prompts once). Returns its answer. */
    micAccess: () => ipcRenderer.invoke('voice:mic-access') as Promise<VoiceStatus['mic']>,
    /** 16 kHz mono 16-bit WAV in, the words out. */
    transcribe: (wav: Uint8Array) =>
      ipcRenderer.invoke('voice:transcribe', wav) as Promise<VoiceTranscript>,
    /** One reply through the local Jarvis voice: a 24 kHz WAV, or why there is none. */
    synthesize: (text: string) => ipcRenderer.invoke('voice:synthesize', text) as Promise<VoiceSpeech>,
    /** Load the Jarvis voice's model ahead of the first reply. False when it is not installed. */
    warm: () => ipcRenderer.invoke('voice:warm') as Promise<boolean>,
  },
  terminal: {
    create: (opts: TerminalCreateOpts) =>
      ipcRenderer.invoke('terminal:create', opts) as Promise<TerminalCreateResult>,
    write: (termId: string, data: string) =>
      ipcRenderer.send('terminal:write', { termId, data }),
    resize: (termId: string, cols: number, rows: number) =>
      ipcRenderer.send('terminal:resize', { termId, cols, rows }),
    kill: (termId: string) => ipcRenderer.send('terminal:kill', termId),
    onData: (handler: (ev: TerminalDataEvent) => void) => {
      const listener = (_: unknown, ev: TerminalDataEvent) => handler(ev);
      ipcRenderer.on('terminal:data', listener);
      return () => ipcRenderer.removeListener('terminal:data', listener);
    },
    onExit: (handler: (ev: TerminalExitEvent) => void) => {
      const listener = (_: unknown, ev: TerminalExitEvent) => handler(ev);
      ipcRenderer.on('terminal:exit', listener);
      return () => ipcRenderer.removeListener('terminal:exit', listener);
    },
  },
  shell: {
    /** Electron's clipboard, not the DOM's — it works without a secure context. */
    copy: (text: string) => ipcRenderer.invoke('shell:copy', text) as Promise<void>,
    openUrl: (url: string) => ipcRenderer.invoke('shell:open-url', url) as Promise<void>,
  },
  // Travel Display — the optional wide second window (the fleet monitor).
  win: {
    /** True when THIS renderer is the travel window (loaded with the #wide hash). */
    isWideRenderer: () =>
      (globalThis as { location?: { hash?: string } }).location?.hash === '#wide',
    toggleWide: () => ipcRenderer.invoke('window:toggle-wide') as Promise<void>,
    isWideOpen: () => ipcRenderer.invoke('window:is-wide-open') as Promise<boolean>,
    // Zoom is a renderer concern — set it directly on this frame (no main-process
    // handler needed). setZoomFactor re-rasterizes the page, so it stays crisp.
    setZoom: (z: number) => webFrame.setZoomFactor(z),
    focusMain: () => ipcRenderer.send('window:focus-main'),
    onWideState: (handler: (ev: WideState) => void) => {
      const listener = (_: unknown, ev: WideState) => handler(ev);
      ipcRenderer.on('window:wide-state', listener);
      return () => {
        ipcRenderer.removeListener('window:wide-state', listener);
      };
    },
  },
  // Live-run mirror: the main window pushes, the travel window subscribes.
  fleet: {
    push: (runs: FleetSnapshot) => ipcRenderer.send('fleet:push', runs),
    /** Ask the main process to replay the last snapshot into THIS renderer. */
    request: () => ipcRenderer.send('fleet:request'),
    onSync: (handler: (runs: FleetSnapshot) => void) => {
      const listener = (_: unknown, runs: FleetSnapshot) => handler(runs);
      ipcRenderer.on('fleet:sync', listener);
      return () => {
        ipcRenderer.removeListener('fleet:sync', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('octo', api);

export type OctoApi = typeof api;
