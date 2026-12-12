import { create } from 'zustand';
import { bridgeReady } from '../lib/bridge';
import type {
  AgentMeta,
  DirEntry,
  SeedReport,
  SkillMeta,
  SpecMeta,
  SpecKind,
  SteeringFile,
  SteeringWriteInput,
  HookConfig,
  WorkspaceRepo,
  WorkspaceRepoResult,
} from '../../electron/shared/types';
import { isMultiRepo, repoById, resolveForRepo } from '../../electron/shared/repos';

interface WorkspaceStore {
  root: string | null;
  tree: DirEntry[];
  /**
   * The repositories this workspace is made of. Without a manifest it is one
   * implicit entry — the folder itself — and nothing treats it as "multi".
   */
  repos: WorkspaceRepo[];
  /** The file tree of each repository that lives outside the workspace folder, by repo id. */
  repoTrees: Record<string, DirEntry[]>;
  specs: SpecMeta[];
  /**
   * What a run at the workspace level sees: the workspace's own and the global
   * ones, one per name. A repository's own agents and skills are in
   * `allAgents` / `allSkills` — pick with `resolveForRepo(all, repoId)`.
   */
  skills: SkillMeta[];
  agents: AgentMeta[];
  allSkills: SkillMeta[];
  allAgents: AgentMeta[];
  steering: SteeringFile[];
  steeringPins: string[];
  hooks: HookConfig[];
  loading: boolean;
  /**
   * What the on-open upgrade pass rewrote, until dismissed. Only ever set when
   * something actually changed — an up-to-date workspace says nothing.
   */
  libraryUpgrade: SeedReport | null;

  openWorkspace: (path: string) => Promise<void>;
  pickWorkspace: () => Promise<void>;
  restoreLast: () => Promise<void>;
  refreshAll: () => Promise<void>;
  /**
   * Re-read only the spec list. A phase change (approve, move, reopen) changes
   * nothing else, and `refreshAll` walks the file tree and re-reads every agent,
   * skill, steering doc and hook — seconds on a large repository, spent while
   * the user waits on the button they just pressed.
   */
  refreshSpecs: () => Promise<void>;
  createSpec: (name: string, kind: SpecKind, brief?: string) => Promise<SpecMeta>;
  deleteSpec: (id: string) => Promise<void>;
  /** Install/upgrade the bundled library; resolves with what changed. */
  seedDefaults: () => Promise<SeedReport>;
  dismissLibraryUpgrade: () => void;
  saveSteering: (input: SteeringWriteInput) => Promise<SteeringFile>;
  deleteSteering: (filePath: string) => Promise<void>;
  togglePin: (name: string) => Promise<void>;
  addRepo: (path: string, id?: string, role?: string) => Promise<WorkspaceRepoResult>;
  removeRepo: (id: string) => Promise<WorkspaceRepoResult>;
  setRepoRole: (id: string, role: string) => Promise<WorkspaceRepoResult>;
}

const noRepos: WorkspaceRepoResult = { ok: false, error: 'No folder is open.', repos: [] };

export const useWorkspace = create<WorkspaceStore>((set, get) => ({
  root: null,
  tree: [],
  repos: [],
  repoTrees: {},
  specs: [],
  skills: [],
  agents: [],
  allSkills: [],
  allAgents: [],
  steering: [],
  steeringPins: [],
  hooks: [],
  loading: false,
  libraryUpgrade: null,

  pickWorkspace: async () => {
    const p = await window.octo.workspace.pick();
    if (p) await get().openWorkspace(p);
  },

  restoreLast: async () => {
    const last = await window.octo.workspace.getLast();
    if (last) await get().openWorkspace(last);
  },

  openWorkspace: async (path) => {
    set({ loading: true });
    await window.octo.workspace.open(path);
    set({ root: path });
    // Bring an already-seeded library up to date before the first read, so the
    // studios show the new agents and skills straight away. Upgrade-only, and a
    // no-op once this workspace is on the current version.
    // Guarded, not just `.catch`-ed: on a preload that predates this method the
    // property access throws before a promise exists, which would take the whole
    // workspace-open path down with it.
    const upgrade = bridgeReady('workspace', 'seedUpgrade')
      ? await window.octo.workspace.seedUpgrade(path).catch(() => null)
      : null;
    set({ libraryUpgrade: upgrade?.upgraded.length ? upgrade : null });
    await get().refreshAll();
    set({ loading: false });
  },

  dismissLibraryUpgrade: () => set({ libraryUpgrade: null }),

  refreshAll: async () => {
    const root = get().root;
    if (!root) return;
    const [tree, repos, specs, allSkills, allAgents, steering, steeringPins, hooks] = await Promise.all([
      window.octo.workspace.listTree(root),
      bridgeReady('workspace', 'repos')
        ? window.octo.workspace.repos(root).catch(() => [] as WorkspaceRepo[])
        : Promise.resolve([] as WorkspaceRepo[]),
      window.octo.specs.list(root),
      window.octo.skills.list(root),
      window.octo.agents.list(root),
      window.octo.steering.list(root),
      window.octo.steering.getPins(root),
      window.octo.hooks.list(root),
    ]);
    // A repository outside the workspace folder is not in `tree`; read its own.
    const outside = isMultiRepo(repos) ? repos.filter((r) => r.external && !r.missing) : [];
    const repoTrees = Object.fromEntries(
      await Promise.all(
        outside.map(
          async (r) =>
            [r.id, await window.octo.workspace.listTree(r.path).catch(() => [] as DirEntry[])] as const
        )
      )
    );
    set({
      tree,
      repos,
      repoTrees,
      specs,
      allSkills,
      allAgents,
      skills: resolveForRepo(allSkills, null),
      agents: resolveForRepo(allAgents, null),
      steering,
      steeringPins,
      hooks,
    });
  },

  refreshSpecs: async () => {
    const root = get().root;
    if (!root) return;
    const specs = await window.octo.specs.list(root);
    // A workspace switched while the read was in flight keeps its own list.
    if (get().root === root) set({ specs });
  },

  addRepo: async (path, id, role) => {
    const root = get().root;
    if (!root) return noRepos;
    const res = await window.octo.workspace.addRepo({ root, path, id, role });
    if (res.ok) await get().refreshAll();
    return res;
  },

  removeRepo: async (id) => {
    const root = get().root;
    if (!root) return noRepos;
    const res = await window.octo.workspace.removeRepo({ root, id });
    if (res.ok) await get().refreshAll();
    return res;
  },

  setRepoRole: async (id, role) => {
    const root = get().root;
    if (!root) return noRepos;
    const res = await window.octo.workspace.setRepoRole({ root, id, role });
    if (res.ok) set({ repos: res.repos });
    return res;
  },

  createSpec: async (name, kind, brief) => {
    const root = get().root!;
    const spec = await window.octo.specs.create(root, name, kind, brief);
    // The caller opens the spec next: wait for the list it is read from, not for
    // the file tree, which follows behind.
    await get().refreshSpecs();
    void get().refreshAll();
    return spec;
  },

  deleteSpec: async (id) => {
    const root = get().root;
    if (!root) return;
    await window.octo.specs.delete(root, id);
    await get().refreshSpecs();
    void get().refreshAll();
  },

  seedDefaults: async () => {
    const empty: SeedReport = { created: [], upgraded: [], kept: [] };
    const root = get().root;
    if (!root) return empty;
    const reports = await Promise.all([
      window.octo.skills.seedDefaults(root),
      window.octo.agents.seedDefaults(root),
      window.octo.steering.seedDefaults(root),
      window.octo.hooks.seedDefaults(root),
    ]);
    await get().refreshAll();
    // One report for the four namespaces: a shipped default the user never
    // edited is rewritten (`upgraded`); one they edited is left alone (`kept`).
    return reports.reduce<SeedReport>(
      (acc, r) => ({
        created: [...acc.created, ...r.created],
        upgraded: [...acc.upgraded, ...r.upgraded],
        kept: [...acc.kept, ...r.kept],
      }),
      empty
    );
  },

  saveSteering: async (input) => {
    const root = get().root!;
    const saved = await window.octo.steering.write(root, input);
    await get().refreshAll();
    return saved;
  },

  deleteSteering: async (filePath) => {
    const root = get().root!;
    await window.octo.steering.remove(root, filePath);
    await get().refreshAll();
  },

  togglePin: async (name) => {
    const root = get().root;
    if (!root) return;
    const current = get().steeringPins;
    const next = current.includes(name)
      ? current.filter((n) => n !== name)
      : [...current, name];
    const saved = await window.octo.steering.setPins(root, next);
    set({ steeringPins: saved });
  },
}));

/** The workspace has a manifest: its work is spread over named repositories. */
export const useIsMultiRepo = () => useWorkspace((s) => isMultiRepo(s.repos));

/** One repository of the workspace by id (the implicit one for `null`). */
export const useRepo = (id: string | null | undefined) => useWorkspace((s) => repoById(s.repos, id));
