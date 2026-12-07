import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { app } from 'electron';
import type {
  HistoryCounts,
  SpecMeta,
  SpecPhase,
  RunRow,
  ErrorRow,
  SpecEventRow,
  SpecRunStat,
  HookRunRow,
  RunFileRow,
  RunFileCount,
  SpecFileChange,
  FileAuthor,
} from './shared/types.js';
import type { RunUsageRow } from './shared/context.js';

export type {
  RunRow,
  ErrorRow,
  SpecEventRow,
  HookRunRow,
  RunFileRow,
  RunFileCount,
  SpecFileChange,
};

// ---------- Schema ----------

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS specs (
    id TEXT NOT NULL,
    workspace_path TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('feature','bugfix')),
    phase TEXT NOT NULL CHECK (phase IN ('requirements','plan','build','done')),
    fs_path TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace_path, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_specs_workspace ON specs(workspace_path)`,
  `CREATE INDEX IF NOT EXISTS idx_specs_updated ON specs(updated_at DESC)`,

  `CREATE TABLE IF NOT EXISTS spec_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_path TEXT NOT NULL,
    spec_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    from_phase TEXT,
    to_phase TEXT,
    file TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_spec_events_spec ON spec_events(workspace_path, spec_id)`,
  `CREATE INDEX IF NOT EXISTS idx_spec_events_created ON spec_events(created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    workspace_path TEXT,
    spec_id TEXT,
    backend TEXT NOT NULL CHECK (backend IN ('cli','api')),
    model TEXT,
    agent TEXT,
    source TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('running','done','error','cancelled')),
    prompt TEXT,
    system TEXT,
    response TEXT,
    error TEXT,
    duration_ms INTEGER,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    skill TEXT,
    skill_scope TEXT,
    route_reason TEXT,
    agent_scope TEXT,
    kind TEXT,
    task_id TEXT,
    wave TEXT,
    depends_on TEXT,
    command TEXT,
    tools TEXT,
    permission_mode TEXT,
    model_source TEXT,
    resolved_model TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_runs_workspace ON runs(workspace_path)`,
  `CREATE INDEX IF NOT EXISTS idx_runs_spec ON runs(workspace_path, spec_id)`,
  `CREATE INDEX IF NOT EXISTS idx_runs_started ON runs(started_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status)`,

  `CREATE TABLE IF NOT EXISTS errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT,
    workspace_path TEXT,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_errors_run ON errors(run_id)`,
  `CREATE INDEX IF NOT EXISTS idx_errors_workspace ON errors(workspace_path)`,
  `CREATE INDEX IF NOT EXISTS idx_errors_created ON errors(created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS run_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL,
    workspace_path TEXT,
    path TEXT NOT NULL,
    tool TEXT,
    op TEXT,
    count INTEGER NOT NULL DEFAULT 1,
    first_at TEXT NOT NULL,
    last_at TEXT NOT NULL,
    UNIQUE (run_id, path, tool)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_run_files_run ON run_files(run_id)`,
  `CREATE INDEX IF NOT EXISTS idx_run_files_workspace ON run_files(workspace_path)`,

  `CREATE TABLE IF NOT EXISTS hook_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_path TEXT,
    hook_id TEXT NOT NULL,
    trigger TEXT NOT NULL,
    run_id TEXT,
    spec_id TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_hook_runs_workspace ON hook_runs(workspace_path)`,
  `CREATE INDEX IF NOT EXISTS idx_hook_runs_created ON hook_runs(created_at DESC)`,
];

// ---------- Singleton ----------

let db: Database.Database | null = null;

export function initDb(): Database.Database {
  if (db) return db;
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'octo.db');
  // Renamed with the app (Kraken → Octo). main.ts carries the userData folder
  // over, so the database may still be sitting there under its old name — WAL
  // sidecars included, since orphaning those would drop uncommitted pages.
  if (!fs.existsSync(file)) {
    for (const ext of ['', '-wal', '-shm']) {
      const legacy = path.join(dir, `kraken.db${ext}`);
      if (fs.existsSync(legacy)) {
        try {
          fs.renameSync(legacy, `${file}${ext}`);
        } catch {
          // best-effort: a missing sidecar just means a checkpointed database
        }
      }
    }
  }
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  for (const stmt of SCHEMA) db.exec(stmt);
  migrateRuns(db);
  migrateSpecPhases(db);
  reconcileOrphanedRuns(db);
  return db;
}

/**
 * At startup no run can be in flight, so any row still marked `running` was
 * orphaned by a previous app close/crash. Left as-is it lingers forever and the
 * agent graph renders a perpetual spinner for an already-finished task. Settle
 * them as `cancelled` so history reflects reality.
 */
function reconcileOrphanedRuns(d: Database.Database) {
  d.prepare(
    `UPDATE runs
        SET status = 'cancelled',
            error = COALESCE(error, 'Interrupted — app closed during run'),
            ended_at = COALESCE(ended_at, started_at)
      WHERE status = 'running'`
  ).run();
}

/**
 * `runs` uses CREATE TABLE IF NOT EXISTS, so databases created before the
 * routing/audit columns existed won't pick them up. Add each missing column
 * idempotently — `ALTER TABLE ... ADD COLUMN` throws if it already exists, so
 * each is guarded.
 */
function migrateRuns(d: Database.Database) {
  const cols = [
    'skill TEXT',
    'skill_scope TEXT',
    'route_reason TEXT',
    'agent_scope TEXT',
    'kind TEXT',
    'task_id TEXT',
    'wave TEXT',
    'depends_on TEXT',
    'command TEXT',
    'tools TEXT',
    'permission_mode TEXT',
    'model_source TEXT',
    'resolved_model TEXT',
    // What the run cost, as the backend itself reported it (see `RunUsage`).
    'input_tokens INTEGER',
    'output_tokens INTEGER',
    'cache_read_tokens INTEGER',
    'cache_write_tokens INTEGER',
    'context_tokens INTEGER',
    'context_window INTEGER',
    'cost_usd REAL',
    'num_turns INTEGER',
    // Multi-repo workspaces: which repository the run worked in, and where it started.
    // NULL on both is the classic shape — the run ran at `workspace_path`.
    'repo_id TEXT',
    'cwd TEXT',
  ];
  for (const col of cols) {
    try {
      d.exec(`ALTER TABLE runs ADD COLUMN ${col}`);
    } catch {
      // column already exists — expected on up-to-date databases
    }
  }
}

/**
 * v2 — the SDD phases `design` and `tasks` became `plan` and `build`.
 * `specs.phase` carries a CHECK constraint and SQLite cannot alter one in
 * place, so the table is rebuilt and `spec_events` is rewritten in the same
 * transaction. Guarded by `user_version` so it runs exactly once; on a fresh
 * database it rebuilds an empty table, which is harmless.
 */
function migrateSpecPhases(d: Database.Database) {
  if ((d.pragma('user_version', { simple: true }) as number) >= 2) return;
  const renamed = (col: string) =>
    `CASE ${col} WHEN 'design' THEN 'plan' WHEN 'tasks' THEN 'build' ELSE ${col} END`;
  d.transaction(() => {
    d.exec(`CREATE TABLE specs_v2 (
      id TEXT NOT NULL,
      workspace_path TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('feature','bugfix')),
      phase TEXT NOT NULL CHECK (phase IN ('requirements','plan','build','done')),
      fs_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace_path, id)
    )`);
    d.exec(
      `INSERT INTO specs_v2 (id, workspace_path, name, kind, phase, fs_path, created_at, updated_at)
         SELECT id, workspace_path, name, kind, ${renamed('phase')}, fs_path, created_at, updated_at
           FROM specs`
    );
    // DROP takes the old indexes with it, so both are recreated after the swap.
    d.exec(`DROP TABLE specs`);
    d.exec(`ALTER TABLE specs_v2 RENAME TO specs`);
    d.exec(`CREATE INDEX IF NOT EXISTS idx_specs_workspace ON specs(workspace_path)`);
    d.exec(`CREATE INDEX IF NOT EXISTS idx_specs_updated ON specs(updated_at DESC)`);
    d.exec(`UPDATE spec_events SET from_phase = ${renamed('from_phase')}`);
    d.exec(`UPDATE spec_events SET to_phase = ${renamed('to_phase')}`);
  })();
  d.pragma('user_version = 2');
}

function require_db(): Database.Database {
  if (!db) throw new Error('Database not initialized. Call initDb() first.');
  return db;
}

// ---------- Specs ----------

export function upsertSpec(workspacePath: string, meta: SpecMeta) {
  const d = require_db();
  d.prepare(
    `INSERT INTO specs (id, workspace_path, name, kind, phase, fs_path, created_at, updated_at)
     VALUES (@id, @workspace_path, @name, @kind, @phase, @fs_path, @created_at, @updated_at)
     ON CONFLICT(workspace_path, id) DO UPDATE SET
       name = excluded.name,
       phase = excluded.phase,
       fs_path = excluded.fs_path,
       updated_at = excluded.updated_at`
  ).run({
    id: meta.id,
    workspace_path: workspacePath,
    name: meta.name,
    kind: meta.kind,
    phase: meta.phase,
    fs_path: meta.path,
    created_at: meta.createdAt,
    updated_at: meta.updatedAt,
  });
}

/**
 * Delete a spec and every mirrored row that belongs to it — spec_events, runs
 * (+ their run_files/errors), and hook_runs. There are no FK cascades between
 * these tables, so we clear them explicitly inside one transaction.
 */
export function deleteSpec(workspacePath: string, id: string) {
  const d = require_db();
  const runsForSpec = `SELECT id FROM runs WHERE workspace_path IS ? AND spec_id IS ?`;
  const tx = d.transaction(() => {
    d.prepare(`DELETE FROM errors WHERE run_id IN (${runsForSpec})`).run(workspacePath, id);
    d.prepare(`DELETE FROM run_files WHERE run_id IN (${runsForSpec})`).run(workspacePath, id);
    d.prepare(`DELETE FROM runs WHERE workspace_path IS ? AND spec_id IS ?`).run(workspacePath, id);
    d.prepare(`DELETE FROM spec_events WHERE workspace_path IS ? AND spec_id IS ?`).run(
      workspacePath,
      id
    );
    d.prepare(`DELETE FROM hook_runs WHERE workspace_path IS ? AND spec_id IS ?`).run(
      workspacePath,
      id
    );
    d.prepare(`DELETE FROM specs WHERE workspace_path = ? AND id = ?`).run(workspacePath, id);
  });
  tx();
}

// ---------- Wholesale clear (Settings › Danger zone) ----------

/**
 * Every history table, in delete-safe order (children before `runs`), with the
 * where-clause that scopes it to one workspace. `undefined` means "every
 * workspace" — the whole DB.
 *
 * `errors` and `run_files` carry a nullable `workspace_path`, so they are also
 * matched through their `run_id`; otherwise rows written before that column was
 * populated would survive a workspace-scoped clear as orphans.
 */
function historyTargets(workspacePath?: string) {
  const runIds = `SELECT id FROM runs WHERE workspace_path IS ?`;
  const all = workspacePath === undefined;
  const own = () => (all ? { where: '', args: [] as unknown[] } : { where: 'WHERE workspace_path IS ?', args: [workspacePath] as unknown[] });
  const viaRun = () =>
    all
      ? { where: '', args: [] as unknown[] }
      : { where: `WHERE workspace_path IS ? OR run_id IN (${runIds})`, args: [workspacePath, workspacePath] as unknown[] };
  return [
    { key: 'errors' as const, table: 'errors', ...viaRun() },
    { key: 'runFiles' as const, table: 'run_files', ...viaRun() },
    { key: 'runs' as const, table: 'runs', ...own() },
    { key: 'specEvents' as const, table: 'spec_events', ...own() },
    { key: 'hookRuns' as const, table: 'hook_runs', ...own() },
    { key: 'specs' as const, table: 'specs', ...own() },
  ];
}

/** How many rows a clear would remove — shown before asking for confirmation. */
export function historyCounts(workspacePath?: string): HistoryCounts {
  const d = require_db();
  const out: HistoryCounts = { specs: 0, specEvents: 0, runs: 0, runFiles: 0, errors: 0, hookRuns: 0 };
  for (const t of historyTargets(workspacePath)) {
    out[t.key] = (
      d.prepare(`SELECT COUNT(*) AS n FROM ${t.table} ${t.where}`).get(...t.args) as { n: number }
    ).n;
  }
  return out;
}

/**
 * Delete history rows for one workspace, or the whole DB when `workspacePath`
 * is omitted. One transaction; returns what it removed. `VACUUM` runs after it
 * (it cannot run inside a transaction) so the file actually shrinks.
 */
export function clearHistory(workspacePath?: string): HistoryCounts {
  const d = require_db();
  const counts = historyCounts(workspacePath);
  const targets = historyTargets(workspacePath);
  const tx = d.transaction(() => {
    for (const t of targets) d.prepare(`DELETE FROM ${t.table} ${t.where}`).run(...t.args);
  });
  tx();
  d.exec('VACUUM');
  return counts;
}

/** Per-spec run aggregates (runs, errors, cancelled, total time, last activity). */
export function specRunStats(workspacePath: string): SpecRunStat[] {
  const d = require_db();
  return d
    .prepare(
      `SELECT spec_id,
              COUNT(*) AS runs,
              SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS errors,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
              COALESCE(SUM(duration_ms), 0) AS total_duration_ms,
              MAX(started_at) AS last_run_at
         FROM runs
        WHERE workspace_path IS ? AND spec_id IS NOT NULL
        GROUP BY spec_id`
    )
    .all(workspacePath) as SpecRunStat[];
}

export function recordSpecEvent(
  workspacePath: string,
  specId: string,
  event: {
    type: 'created' | 'edited' | 'advanced' | 'reverted';
    from_phase?: SpecPhase | null;
    to_phase?: SpecPhase | null;
    file?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  const d = require_db();
  d.prepare(
    `INSERT INTO spec_events (workspace_path, spec_id, event_type, from_phase, to_phase, file, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    workspacePath,
    specId,
    event.type,
    event.from_phase ?? null,
    event.to_phase ?? null,
    event.file ?? null,
    event.metadata ? JSON.stringify(event.metadata) : null,
    new Date().toISOString()
  );
}

export function listSpecEvents(
  workspacePath: string,
  specId: string,
  limit = 100
): SpecEventRow[] {
  const d = require_db();
  return d
    .prepare(
      `SELECT * FROM spec_events WHERE workspace_path = ? AND spec_id = ?
       ORDER BY created_at DESC LIMIT ?`
    )
    .all(workspacePath, specId, limit) as SpecEventRow[];
}

// ---------- Runs ----------

export interface BeginRunInput {
  id: string;
  workspacePath?: string | null;
  specId?: string | null;
  backend: 'cli' | 'api';
  model?: string;
  agent?: string | null;
  source: string; // 'chat' | 'spec-editor' | etc.
  prompt?: string | null;
  system?: string | null;
  // routing/audit
  skill?: string | null;
  skillScope?: string | null;
  routeReason?: string | null;
  agentScope?: string | null;
  kind?: string | null;
  taskId?: string | null;
  wave?: string | null;
  dependsOn?: string[] | null;
  modelSource?: string | null;
  repoId?: string | null;
  cwd?: string | null;
}

export function beginRun(input: BeginRunInput) {
  const d = require_db();
  d.prepare(
    `INSERT INTO runs (id, workspace_path, spec_id, backend, model, agent, source, status, prompt, system, started_at,
       skill, skill_scope, route_reason, agent_scope, kind, task_id, wave, depends_on, model_source, repo_id, cwd)
     VALUES (@id, @workspace_path, @spec_id, @backend, @model, @agent, @source, 'running', @prompt, @system, @started_at,
       @skill, @skill_scope, @route_reason, @agent_scope, @kind, @task_id, @wave, @depends_on, @model_source, @repo_id, @cwd)`
  ).run({
    id: input.id,
    workspace_path: input.workspacePath ?? null,
    spec_id: input.specId ?? null,
    backend: input.backend,
    model: input.model ?? null,
    agent: input.agent ?? null,
    source: input.source,
    prompt: input.prompt ?? null,
    system: input.system ?? null,
    started_at: new Date().toISOString(),
    skill: input.skill ?? null,
    skill_scope: input.skillScope ?? null,
    route_reason: input.routeReason ?? null,
    agent_scope: input.agentScope ?? null,
    kind: input.kind ?? null,
    task_id: input.taskId ?? null,
    wave: input.wave ?? null,
    depends_on: input.dependsOn && input.dependsOn.length ? JSON.stringify(input.dependsOn) : null,
    model_source: input.modelSource ?? null,
    repo_id: input.repoId ?? null,
    cwd: input.cwd ?? null,
  });
}

/** Record the exact invocation once the backend is dispatched (for audit). */
export function updateRunCommand(
  id: string,
  input: {
    command?: string | null;
    tools?: string[] | null;
    permissionMode?: string | null;
    modelSource?: string | null;
  }
) {
  const d = require_db();
  d.prepare(
    `UPDATE runs SET command = ?, tools = ?, permission_mode = ?,
       model_source = COALESCE(?, model_source) WHERE id = ?`
  ).run(
    input.command ?? null,
    input.tools && input.tools.length ? JSON.stringify(input.tools) : null,
    input.permissionMode ?? null,
    input.modelSource ?? null,
    id
  );
}

/** Record the model the backend actually reported using. */
export function updateRunResolvedModel(id: string, model: string) {
  const d = require_db();
  d.prepare(`UPDATE runs SET resolved_model = ? WHERE id = ?`).run(model, id);
}

/**
 * The files this spec's task runs wrote since `hookId` last ran for it — what a
 * `wave-complete` hook is actually there to look at. Without it a review hook
 * has no way to know what the wave touched and reads its way around the repo.
 */
export function taskFilesSinceHook(workspacePath: string, specId: string, hookId: string): string[] {
  const d = require_db();
  const last = d
    .prepare(
      `SELECT MAX(created_at) AS at FROM hook_runs WHERE workspace_path IS ? AND spec_id IS ? AND hook_id = ?`
    )
    .get(workspacePath, specId, hookId) as { at: string | null } | undefined;
  const rows = d
    .prepare(
      `SELECT DISTINCT f.path AS path FROM run_files f JOIN runs r ON r.id = f.run_id
       WHERE r.workspace_path IS ? AND r.spec_id IS ? AND r.kind IN ('task', 'refine')
         AND f.op IS NOT 'read' AND r.started_at > ?
       ORDER BY f.last_at`
    )
    .all(workspacePath, specId, last?.at ?? '') as { path: string }[];
  return rows.map((r) => r.path);
}

/**
 * What a run consumed. Every field is optional because the two halves arrive at
 * different moments: the context peak while the run is going, the totals with
 * its last event. `contextTokens` only ever grows — it is the largest prompt
 * the model was handed, which is what "how full did the window get" means.
 */
export interface RunUsage {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  contextTokens?: number;
  contextWindow?: number;
  costUsd?: number;
  numTurns?: number;
}

export function updateRunUsage(id: string, u: RunUsage) {
  const d = require_db();
  d.prepare(
    `UPDATE runs SET
       input_tokens = COALESCE(@input, input_tokens),
       output_tokens = COALESCE(@output, output_tokens),
       cache_read_tokens = COALESCE(@cacheRead, cache_read_tokens),
       cache_write_tokens = COALESCE(@cacheWrite, cache_write_tokens),
       context_tokens = MAX(COALESCE(context_tokens, 0), COALESCE(@context, 0)),
       context_window = COALESCE(@window, context_window),
       cost_usd = COALESCE(@cost, cost_usd),
       num_turns = COALESCE(@turns, num_turns)
     WHERE id = @id`
  ).run({
    id,
    input: u.inputTokens ?? null,
    output: u.outputTokens ?? null,
    cacheRead: u.cacheReadTokens ?? null,
    cacheWrite: u.cacheWriteTokens ?? null,
    context: u.contextTokens ?? null,
    window: u.contextWindow ?? null,
    cost: u.costUsd ?? null,
    turns: u.numTurns ?? null,
  });
}

// ---------- Run files (what a run created / edited) ----------

/** Record one file a run touched. Upserts by (run_id, path, tool), bumping count. */
export function recordRunFile(input: {
  runId: string;
  workspacePath?: string | null;
  path: string;
  tool?: string | null;
  op?: string | null;
}) {
  const d = require_db();
  const now = new Date().toISOString();
  d.prepare(
    `INSERT INTO run_files (run_id, workspace_path, path, tool, op, count, first_at, last_at)
     VALUES (@run_id, @workspace_path, @path, @tool, @op, 1, @now, @now)
     ON CONFLICT(run_id, path, tool) DO UPDATE SET
       count = count + 1,
       last_at = excluded.last_at`
  ).run({
    run_id: input.runId,
    workspace_path: input.workspacePath ?? null,
    path: input.path,
    tool: input.tool ?? null,
    op: input.op ?? null,
    now,
  });
}

export function listRunFiles(runId: string): RunFileRow[] {
  const d = require_db();
  return d
    .prepare(`SELECT * FROM run_files WHERE run_id = ? ORDER BY last_at DESC`)
    .all(runId) as RunFileRow[];
}

/**
 * Every distinct file changed across a spec's runs, aggregated for the
 * completion summary (op/tool/touch-count + which tasks touched it).
 */
export function listSpecFiles(opts: {
  workspacePath?: string | null;
  specId: string;
}): SpecFileChange[] {
  const d = require_db();
  const where: string[] = ['r.spec_id IS ?'];
  const params: unknown[] = [opts.specId];
  if (opts.workspacePath !== undefined) {
    where.push('r.workspace_path IS ?');
    params.push(opts.workspacePath);
  }
  const sql = `SELECT rf.path AS path,
       GROUP_CONCAT(DISTINCT rf.op) AS ops,
       GROUP_CONCAT(DISTINCT rf.tool) AS tools,
       SUM(rf.count) AS count,
       GROUP_CONCAT(DISTINCT r.task_id) AS task_ids,
       MAX(rf.last_at) AS last_at
     FROM run_files rf JOIN runs r ON r.id = rf.run_id
     WHERE ${where.join(' AND ')}
     GROUP BY rf.path
     ORDER BY last_at DESC`;
  return d.prepare(sql).all(...params) as SpecFileChange[];
}

/**
 * For every file any run in this workspace wrote: the run that wrote it last.
 * SQLite returns the bare columns from the row that holds MAX(last_at), which is
 * exactly "the latest writer".
 */
export function listFileAuthors(workspacePath: string): FileAuthor[] {
  const d = require_db();
  return d
    .prepare(
      `SELECT rf.path AS path, rf.run_id AS run_id, r.spec_id AS spec_id, r.task_id AS task_id,
              r.agent AS agent, r.kind AS kind, r.source AS source, MAX(rf.last_at) AS last_at
       FROM run_files rf JOIN runs r ON r.id = rf.run_id
       WHERE r.workspace_path IS ?
       GROUP BY rf.path`
    )
    .all(workspacePath) as FileAuthor[];
}

/**
 * Every file any run in this workspace wrote at or after `since` — what
 * restoring the checkpoint of a run that started at `since` has to put back.
 */
export function listFilesWrittenSince(workspacePath: string, since: string): string[] {
  const d = require_db();
  const rows = d
    .prepare(
      `SELECT DISTINCT rf.path AS path
       FROM run_files rf JOIN runs r ON r.id = rf.run_id
       WHERE r.workspace_path IS ? AND rf.last_at >= ?`
    )
    .all(workspacePath, since) as { path: string }[];
  return rows.map((r) => r.path);
}

/** Distinct-file counts per run, for badges. Scoped to a workspace/spec via runs join. */
export function runFileCounts(opts: {
  workspacePath?: string | null;
  specId?: string | null;
}): RunFileCount[] {
  const d = require_db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.workspacePath !== undefined) {
    where.push('r.workspace_path IS ?');
    params.push(opts.workspacePath);
  }
  if (opts.specId !== undefined) {
    where.push('r.spec_id IS ?');
    params.push(opts.specId);
  }
  const sql = `SELECT rf.run_id AS run_id, COUNT(DISTINCT rf.path) AS files
     FROM run_files rf JOIN runs r ON r.id = rf.run_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     GROUP BY rf.run_id`;
  return d.prepare(sql).all(...params) as RunFileCount[];
}

export function appendRunResponse(id: string, chunk: string) {
  const d = require_db();
  d.prepare(`UPDATE runs SET response = COALESCE(response,'') || ? WHERE id = ?`).run(
    chunk,
    id
  );
}

export function finishRun(
  id: string,
  status: 'done' | 'error' | 'cancelled',
  errorMessage?: string
) {
  const d = require_db();
  const row = d.prepare(`SELECT started_at FROM runs WHERE id = ?`).get(id) as
    | { started_at: string }
    | undefined;
  const ended = new Date().toISOString();
  const duration = row ? Date.parse(ended) - Date.parse(row.started_at) : null;
  d.prepare(
    `UPDATE runs SET status = ?, error = ?, ended_at = ?, duration_ms = ? WHERE id = ?`
  ).run(status, errorMessage ?? null, ended, duration, id);
}

export function listRuns(opts: {
  workspacePath?: string | null;
  specId?: string | null;
  limit?: number;
}): RunRow[] {
  const d = require_db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.workspacePath !== undefined) {
    where.push('workspace_path IS ?');
    params.push(opts.workspacePath);
  }
  if (opts.specId !== undefined) {
    where.push('spec_id IS ?');
    params.push(opts.specId);
  }
  const sql = `SELECT * FROM runs ${
    where.length ? 'WHERE ' + where.join(' AND ') : ''
  } ORDER BY started_at DESC LIMIT ?`;
  params.push(opts.limit ?? 100);
  return d.prepare(sql).all(...params) as RunRow[];
}

/**
 * Usage of the most recent runs **without their text** — the Context view reads
 * a few hundred of these at once, and a run's prompt + response can be megabytes.
 */
export function listRunUsage(workspacePath: string, limit = 300): RunUsageRow[] {
  const d = require_db();
  return d
    .prepare(
      `SELECT id, spec_id, kind, source, agent, skill, task_id, status, model, resolved_model,
              started_at, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
              context_tokens, context_window, cost_usd, num_turns,
              LENGTH(system) AS system_chars, LENGTH(prompt) AS prompt_chars
         FROM runs
        WHERE workspace_path IS ?
        ORDER BY started_at DESC
        LIMIT ?`
    )
    .all(workspacePath, Math.max(1, Math.min(2000, Math.floor(limit)))) as RunUsageRow[];
}

export function getRun(id: string): RunRow | null {
  const d = require_db();
  return (d.prepare(`SELECT * FROM runs WHERE id = ?`).get(id) as RunRow | undefined) ?? null;
}

// ---------- Errors ----------

export function recordError(input: {
  runId?: string | null;
  workspacePath?: string | null;
  category: 'cli_spawn' | 'cli_exit' | 'api' | 'parse' | 'fs' | 'other';
  message: string;
  details?: Record<string, unknown>;
}) {
  const d = require_db();
  d.prepare(
    `INSERT INTO errors (run_id, workspace_path, category, message, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    input.runId ?? null,
    input.workspacePath ?? null,
    input.category,
    input.message,
    input.details ? JSON.stringify(input.details) : null,
    new Date().toISOString()
  );
}

export function listErrors(opts: {
  workspacePath?: string | null;
  limit?: number;
}): ErrorRow[] {
  const d = require_db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.workspacePath !== undefined) {
    where.push('workspace_path IS ?');
    params.push(opts.workspacePath);
  }
  const sql = `SELECT * FROM errors ${
    where.length ? 'WHERE ' + where.join(' AND ') : ''
  } ORDER BY created_at DESC LIMIT ?`;
  params.push(opts.limit ?? 100);
  return d.prepare(sql).all(...params) as ErrorRow[];
}

// ---------- Hook runs ----------

export function recordHookRun(input: {
  workspacePath?: string | null;
  hookId: string;
  trigger: string;
  runId?: string | null;
  specId?: string | null;
  status: string;
}) {
  const d = require_db();
  d.prepare(
    `INSERT INTO hook_runs (workspace_path, hook_id, trigger, run_id, spec_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.workspacePath ?? null,
    input.hookId,
    input.trigger,
    input.runId ?? null,
    input.specId ?? null,
    input.status,
    new Date().toISOString()
  );
}

export function listHookRuns(opts: {
  workspacePath?: string | null;
  limit?: number;
}): HookRunRow[] {
  const d = require_db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.workspacePath !== undefined) {
    where.push('workspace_path IS ?');
    params.push(opts.workspacePath);
  }
  const sql = `SELECT * FROM hook_runs ${
    where.length ? 'WHERE ' + where.join(' AND ') : ''
  } ORDER BY created_at DESC LIMIT ?`;
  params.push(opts.limit ?? 100);
  return d.prepare(sql).all(...params) as HookRunRow[];
}

// ---------- Stats ----------

export function getStats(workspacePath?: string | null) {
  const d = require_db();
  const where = workspacePath !== undefined ? 'WHERE workspace_path IS ?' : '';
  const args = workspacePath !== undefined ? [workspacePath] : [];
  const total = (d.prepare(`SELECT COUNT(*) AS n FROM runs ${where}`).get(...args) as {
    n: number;
  }).n;
  const errors = (d
    .prepare(`SELECT COUNT(*) AS n FROM runs ${where} ${where ? 'AND' : 'WHERE'} status = 'error'`)
    .get(...args) as { n: number }).n;
  const cancelled = (d
    .prepare(
      `SELECT COUNT(*) AS n FROM runs ${where} ${where ? 'AND' : 'WHERE'} status = 'cancelled'`
    )
    .get(...args) as { n: number }).n;
  const avgDuration = (d
    .prepare(
      `SELECT AVG(duration_ms) AS avg_ms FROM runs ${where} ${where ? 'AND' : 'WHERE'} status = 'done'`
    )
    .get(...args) as { avg_ms: number | null }).avg_ms;
  return { total, errors, cancelled, avgDurationMs: avgDuration };
}
