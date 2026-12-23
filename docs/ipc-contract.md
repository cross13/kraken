# The IPC Contract

**The IPC boundary is the contract.** Every interaction between renderer and main goes
through it. This doc is the reference for the existing surface and the recipe for changing it.

## The three-part change

Adding or changing anything that touches the backend means editing **three places**, in order:

1. **`electron/main.ts` → `registerIpc()`** — register the handler:
   ```ts
   ipcMain.handle('specs:rename', (_e, root: string, id: string, name: string) =>
     renameSpec(root, id, name)
   );
   ```
2. **`electron/preload.ts`** — expose a typed method under the right namespace on `window.octo`:
   ```ts
   specs: {
     // …
     rename: (root: string, id: string, name: string) =>
       ipcRenderer.invoke('specs:rename', root, id, name) as Promise<SpecMeta>,
   }
   ```
3. **`src/`** — call it from a store or component: `await window.octo.specs.rename(root, id, name)`.

If a new shared shape is involved, add it to **`electron/shared/types.ts`** first and import it
on both sides. Then run `npm run typecheck`.

### Conventions

- **Channel names** are `'<namespace>:<kebab-action>'` (e.g. `'git:commit-push'`). The preload
  method is usually camelCase (`commitPush`).
- **Request/response** uses `ipcMain.handle` ↔ `ipcRenderer.invoke` (returns a Promise).
- **Streaming / fire-and-forget** uses `ipcRenderer.send` + an `ipcMain.on` (or equivalent) and
  pushes results back on a separate event channel the renderer subscribes to with `.on()`.
  Today only `claude:stream` (events on `claude:event`) and the hook event channel (`hook:event`)
  use this pattern — see their `onEvent` subscribers in preload.
- **Keep both backends interchangeable.** Anything user-visible should flow through the common
  `claude:event` stream, not be special-cased per backend.

## Namespace reference

The full surface, as defined in `electron/preload.ts` (the source of truth — check there for exact
argument and return shapes). Grouped by namespace:

### `workspace`
`pick()`, `getLast()`, `getRecents()`, `open(path)`, `listTree(path)` — choosing and reading the
workspace root and its file tree. `seedUpgrade(root)` → `SeedReport` runs the four seeders in
**upgrade-only** mode (rewrites a default nobody edited, creates nothing) and is called from
`useWorkspace.openWorkspace` right after `open`; a per-root `seededLibraryVersion` makes it a
no-op once the workspace is current.

`repos(root)` → `WorkspaceRepo[]` (always at least the implicit one), `detectRepos(root)` →
`RepoCandidate[]`, `pickRepo()`, `addRepo({root, path, id?, role?})`, `removeRepo({root, id})`,
`setRepoRole({root, id, role})` → `WorkspaceRepoResult` (`{ok, error?, repos}`) read and edit
`.octo/workspace.json`. Removing never touches the folder.

### `specs`
`list(root)`, `create(root, name, kind, brief?)`, `read(root, id)`, `writeFile(root, id, file, content)`,
`advance(root, id)`, `setPhase(root, id, phase)`, `delete(root, id)` — the SDD spec lifecycle.
`readReview(root, id, repoId?)` / `saveReview({root, id, markdown, stamp, repoId?})` read and write the spec's
`review.md` (`review-<repoId>.md` for a named repository) and stamp `SpecMeta.review`; written directly, **not** through `writeFile`, so a saved
review never fires `file-save-in-app` hooks.
`advance` walks `requirements → plan → build → done` and fires the spec hooks; `setPhase` sets any
phase by hand, back or forward — it creates `plan.md` / `tasks.md` when the phase reached needs
one that is missing (same rules as `advance`), records the event and fires **no** hook.
`setFlow(root, id, patch: SpecFlowPatch)` writes the two pieces of flow state that are not a phase
— `tasksApprovedAt` (the Tasks gate; `null` clears it, *Undo approval*) and `docBasis` (merged
key by key) — and nothing else; it returns the new `SpecMeta`, or `null` for a missing spec.
`snapshot(root, id, file, label)` saves a document's current text as a version (skipped when empty
or identical to the newest), `versions(root, id, file)` lists them newest first as
`SpecDocVersion[]`, and `restoreVersion(root, id, file, name)` puts one back — after snapshotting
the current text — through `writeSpecFile`, so file-save hooks see it like any other save. `file`
is `SpecVersionedFile` (`requirements | bugfix | plan | tasks`); `name` must be a bare `*.md` name.
`advance` also records `docBasis.tasks` when it derives `tasks.md`, and clears `tasksApprovedAt`
when it enters `build`.
`create`'s optional `brief` is the text typed on Home (or the ticket's content): it is stored on `SpecMeta` and quoted at
the top of the seeded first document — creating a spec never starts a Claude run.
`delete` permanently removes the on-disk spec folder **and** cascades every mirrored DB row
(`spec_events`, `runs` + their `run_files`/`errors`, `hook_runs`). See
[`data-model.md`](./data-model.md) for the on-disk shape.

### `skills` / `agents`
`list(root)`, `read(path)`, `seedDefaults(root)` each. Read from `.claude/skills` and
`.claude/agents` (workspace + `~/.claude/`). `seedDefaults` writes the bundled SDD library and
resolves with a **`SeedReport`** (`created` / `upgraded` / `kept`): it installs what's missing and
**rewrites a default the user never edited** with the current version, while any file carrying
edits is reported as `kept` and left alone. Same return shape for `steering.seedDefaults` and
`hooks.seedDefaults`. See [`subsystems.md`](./subsystems.md) → Agents & Skills for how "never
edited" is decided.

`agents.delete(root, path)` → `agents:delete` removes one agent file; `skills.delete(root,
skillMdPath)` → `skills:delete` removes the skill's whole directory, addressed by its `SKILL.md`.
Both resolve `void` and **validate the path in the main process before touching anything**: the
file must sit *directly* inside `<root>/.claude/{agents|skills}` or `~/.claude/{agents|skills}`
(an agent must end in `.md`; a skill path must be `<skills dir>/<name>/SKILL.md`), otherwise the
handler throws. A skill that is a **symlink** (installed by a skill manager) is unlinked, never
followed — the target it points at is not ours to delete. A path that is already gone is a no-op.
The renderer refreshes the workspace store afterwards.

### `steering`
`list(root)`, `seedDefaults(root)` — project-context markdown in `.octo/steering/`.
`write(root, input: SteeringWriteInput)` — create/update a doc (frontmatter `.md`; renames via
`input.prevPath`). `remove(root, path)` — delete a doc (rejects paths outside `.octo/steering`).
`preview(root, { files?, manualRefs? })` — returns the exact steering block that would be injected
(pins merged in). `getPins(root)` / `setPins(root, names)` — pinned doc names (force-included in
every run), persisted per workspace in `electron-store`.

### `context`
`inventory(root)` → `ContextInventory` (`electron/shared/context.ts`): everything a run carries
before its prompt, sized — the CLI's own load (its base, `CLAUDE.md` up the tree, `.claude/rules`,
`@imports`, auto memory), Octo's steering as `composeSteeringSystem` would include it, and the
configured MCP servers with the `runMcp` setting. **Reads files only**: it never starts a run or an
MCP server, so MCP tool schemas are reported as unmeasured. Built in `electron/contextInventory.ts`.
Feeds Activity › Context.

### `hooks`
`list`, `read`, `write`, `delete`, `toggle`, `fire(trigger, ctx)`, `fireOne(root, id, ctx)`,
`seedDefaults`, `generateFromNl(root, description)`, `listRuns(opts)`, and `onEvent(handler)`
(subscribes to `hook:event`). See [`subsystems.md`](./subsystems.md).

### `fs`
`read(path)`, `write(path, content)` — raw file IO for the editor. (Hook runs deliberately do
**not** write through `fs:write`, to avoid retriggering file-save hooks.)

### `mcp`
`list(root?)` — discovered MCP servers (read from `.mcp.json` / `~/.claude.json`).
`listTools({root, server})` — actually **connects**: `initialize` → `tools/list`, returning the
tools plus a suggested capability map. Backed by `electron/mcpClient.ts`.

### `tickets`
`listProviders(root)`, `saveProvider`, `deleteProvider` — per-workspace tracker configs
(`ticketProviders` in electron-store). `hasToken(server)` / `setToken` — bearer tokens for remote
MCP servers, encrypted with `safeStorage` like the API key. `plan({root, specId, event})` resolves
an event into the exact `TicketAction[]` it would send, **without sending anything**;
`apply({…, actions, eventId})` sends them in order, stops at the first failure, records the ticket
key on `SpecMeta.ticket` after a create, and marks the event applied only when every call landed.
`planCreate({root, providerId, draft: {title, description, kind}})` → `{action?, error?}` builds
the **one** `TicketAction` that would file a ticket with no spec behind it (Home › *Create a
ticket*), through the same adapters as a spec's `spec-created` event (`planTicketCreate`); with
no action, `error` says what the tracker's config is missing. `create({root, providerId, action})`
→ `{ok, key?, url?, error?, authRequired?}` sends it — two handlers for the same reason `plan` and
`apply` are two. `tickets:create` refuses anything but a `create` capability whose `tool` is the
one this tracker maps to create, because the action comes back from the renderer; the key and URL
are read from the answer with `parseTicketRef`.
`call({root, providerId, tool, args})` is the escape hatch for one-off tool calls.
`listOpen({root, limit})` calls each enabled tracker's mapped `search` tool and returns the
not-done tickets **per provider**, so one unreachable tracker never hides the others. The status
filter is sent **to the server** (`searchArgs`: the tracker's four open statuses, Jira's
`statusCategory != Done`) and only repeated client-side — the cap is applied by the server, so an
unfiltered page was mostly finished tickets and the open ones past it never arrived.
`search({root, query, limit})` (`tickets:search`) is the same call with the tracker's own text
search (`query` / JQL `text ~` plus `key =` for key-shaped text) and **no status filter**: it is
how a picker finds a ticket the open list does not hold, in whatever state it is.
`link({root, specId, ticket, applied?})` attaches an existing ticket to a spec and marks
`spec-created` already applied — the ticket is what the spec came from, so proposing to create
another would be backwards. `applied` adds further event ids: *Run a plan › From a ticket* passes
`['plan-approved']`, because a plan read from the ticket must not be offered back to it. `listScopes({root, providerId})` reads the clients / projects a tracker scopes tickets
by, so the picker offers them instead of asking for an identifier typed from memory.
`authStatus(server)` → `{mode: 'none'|'manual'|'oauth', account?, expiresAt?}`.
`signIn({root, server, scope?})` runs the whole OAuth flow and **resolves only when the browser
redirect lands** — the pending promise is the completion signal, so there is nothing to subscribe
to. `signOut(server)` drops the stored record.
`seed({root, providerId, ticket, kind})` fetches the ticket through the `get` capability and
returns `{brief, requirements, plan}` — the markdown a spec starts from, with `plan` null unless
the ticket carries one. `detail({root, providerId, ticket})` → `{ok, detail: TicketDetail, error?}`
reads the same ticket for looking at, and writes nothing. Both go through `readTicket`, so both
find the plan wherever the tracker keeps it — on Jira that can cost a second `get` for the
ticket's *Plan* sub-task — and `detail` reports where as `planSource` / `planRef`.

### `settings`
`getModel`/`setModel`, `hasApiKey`/`setApiKey`/`clearApiKey`, `getBackend`/`setBackend`
(`'cli' | 'api'`), `getMaxConcurrency`/`setMaxConcurrency`, `getPermissions`/`setPermissions`
(`allowedTools`, `permissionMode`, `allowBash`).

### `cli`
`detect()` — locate and version-check the local `claude` binary.

### `models`
`list(workspacePath?)` → `ModelDiscovery`. Answers "what models can this machine reach?" by
merging the Anthropic **Models API** (`GET /v1/models`, only when an API key is stored) with the
model ids named in the user's local Claude Code config, falling back to a bundled catalog. Every
entry carries a `source` (`'api' | 'cli-config' | 'catalog'`) so the UI states how it knows.
See [`backends.md`](./backends.md) → Model discovery.

### `git`
`createBranch` also takes `baseBranch` — the branch the new one is cut from — and records it as
`SpecMeta.baseBranch` (or `repos[id].baseBranch`) unless the branch already existed.

**Multi-repo:** every handler's `cwd` / `workspacePath` is the **repository** git runs in. The
ones that record onto a spec — `checkout`, `createBranch`, `commitPush`, and `github.createPr` /
`mergePr` — also take optional `specRoot` (the workspace holding the spec) and `repoId`, and write
to `SpecMeta.repos[repoId]`. `checkpointInfo` / `checkpointRestore` are the exception: their `cwd`
is the workspace root and main fans out over the repositories.

`branchSummary({cwd, base?})` → `BranchSummary` reports what the current branch adds on top of its
base: the commits (`git log base..HEAD`) and the per-file line counts (`git diff --numstat
base...HEAD`, three dots — the changes *this branch introduced*, not what happened on the base
meanwhile). The base is `origin/HEAD` when the remote sets it, else a guess flagged as
`baseGuessed`. Backs the PR composer.
`branchDiff({cwd, base?})` → `BranchDiff` is the same range as **patch text** (`git diff
base...HEAD`) plus HEAD's hash, cut at ~240 KB with `truncated: true` so a review never claims to
have read code it was not shown. Backs the Ship code review.
`prCheckout({cwd, number, base})` → `PrCheckout` checks a pull request out **locally** for
Activity › Reviews: `git fetch origin +refs/pull/<n>/head +refs/heads/<base>` into private refs
(`refs/octo/pr/<n>/{head,base}` — never a branch the user sees), then the head goes **detached into
its own worktree** under `userData/reviews/<sha1(workspace)>/pr-<n>`, so the workspace's own
checkout is never touched. Returns the worktree `dir`, `head`, the merge-base as `base`, and
`files: PrFile[]` with local per-file patches (`merge-base..head`, `--no-renames`; status is git's
letter; patch omitted for binary files or past 400 KB). The networked steps are async with
`GIT_TERMINAL_PROMPT=0`, so a missing credential is an error rather than a hung prompt.
`prCheckoutPrune({cwd, keep})` removes the worktrees + refs of PRs not in `keep` (called with the
open-PR list on every load).
`fileDiff({cwd, path})` → `FileDiff` is ONE file's working-tree diff against HEAD (`git diff HEAD
-- <path>`, staged + unstaged together; an untracked file is diffed against `/dev/null`) — hunks
only, with `status` (`A`/`M`/`D`), `added`/`deleted`, `binary` and `truncated`. It feeds the diff
editor. `path` is repository-relative; an absolute path or one containing `..` is refused.
`revertHunk({cwd, path, hunk})` puts ONE hunk of a modified file back to HEAD (`git apply -R` on the
working tree; the index is untouched). `hunk` is the hunk text the diff editor is showing — it must
equal a hunk of the *current* diff or nothing is applied.
`checkpointInfo({cwd, runId})` → `CheckpointInfo` (`exists`, `at`, and `files`: the repository-
relative files runs wrote since that run started) and `checkpointRestore({cwd, runId})` →
`CheckpointRestore` (`restored` / `removed` / `skipped[{path, reason}]`). The checkpoint itself is
taken in `streamClaude`, not over IPC.
`search({cwd, query, caseSensitive?, regex?})` → `WorkspaceSearch` (`git grep -n -I --untracked`,
fixed-string unless `regex`; at most 500 matches, `truncated` says when it was cut). Needs a
repository — outside one it returns an error instead of walking ignored folders.
`listChanges(cwd)` rows also carry `added`/`deleted` (`git diff HEAD --numstat`; absent for
untracked and binary files) and `mtime` (open diff and file tabs re-read on it — an edit that
swaps one line for another leaves the counts unchanged), and the result carries `headAt` — HEAD's commit time, which the
renderer uses to decide whether a run is still the author of a change.
`status`, `listChanges`, `stage`, `unstage`, `stageAll`, `unstageAll`, `fetch`, `pull`,
`pullFastForward(cwd)` (`git pull --ff-only`, async: updates the branch or changes nothing — Home's
start gate), `push`,
`listBranches`, `checkout`, `createBranch`, `commitPush`. Backed by `electron/git.ts`. All return
`{ ok, error?, output, … }` result objects.

### `github`
`updatePrBody({cwd, number, body})` rewrites a PR's description — used to cross-link the PRs of a
multi-repo spec, after showing which ones.

`status()` → `GitHubAuthStatus` (`{installed, loggedIn, login?, error?}` — is the local `gh` CLI
there and signed in; there is no token to set, Octo calls `gh api`), `repoInfo(cwd)`,
`listBranches(cwd)` (remote branches — the valid PR base targets, used by the create-PR base
typeahead), `listPrs(args)`, `createPr(args)`, `mergePr(args)`, and the code-review trio:
`getPr({cwd, number})` (the PR + its `headSha`), `prFiles({cwd, number})` → `PrFile[]` (paged to
the end, each with GitHub's per-file patch — now only the fallback when `git.prCheckout` fails) and `prReview({cwd, number, body, commitId?,
comments})` — **always** `event: 'COMMENT'`, never approve/request-changes, and only called after
the renderer has shown the exact body + inline comments. Backed by `electron/github.ts`
(dependency-free REST client). PR/repo methods return `GitHubOpResult<T>`.

### `data`
`usage(root)` → `DataUsage` (spec folders on disk, incl. any left in a pre-rename
`.kraken/specs`, plus history-row counts for this workspace and for every workspace).
`reset(root, opts: DataResetOptions)` → `DataResetReport` — the **Danger zone** wipe behind
Settings: deletes spec folders on disk and/or history rows (`historyScope:
'workspace' | 'all'`, `clearHistory` in `db.ts`, one transaction + `VACUUM`). It never touches
settings, secrets, agents, skills, hooks or steering, refuses a path outside the specs
directory, and **throws while any run is active** so nothing writes a spec back mid-delete.

### `history`
`specWrites({workspacePath, specId})` → absolute paths the spec's runs wrote (Ship uses it to find
the repositories a spec touched).

`listRuns`, `getRun`, `listRunFiles`, `runFileCounts`, `listSpecFiles`, `listErrors`, `stats`,
`specRunStats`, `listSpecEvents`. Read-only queries over the SQLite mirror (`electron/db.ts`).
`specRunStats(root)` returns per-spec run aggregates (`runs`, `errors`, `cancelled`,
`total_duration_ms`, `last_run_at`) powering Activity › Analytics. See
[`data-model.md`](./data-model.md).
`runUsage(workspacePath, limit = 300)` → `RunUsageRow[]`: the most recent runs' measured usage
**without their text** (`LENGTH(system)` / `LENGTH(prompt)` instead of the columns) — Activity ›
Context reads hundreds at once, and `listRuns` would ship every prompt and response with them.
`fileAuthors(workspacePath)` → `FileAuthor[]`: for every file a run in this workspace wrote, the
run that wrote it **last** (`run_id`, `spec_id`, `task_id`, `agent`, `kind`, `source`, `last_at`).
File-level, last-writer-wins. Feeds the Changes view's *By task* grouping and the diff editor's
attribution strip.

### `claude`
`stream(payload: ClaudeStreamPayload)` — one shared declaration. `cwd` is where the run stands;
`workspaceRoot`, `repoId` and `addDirs` are set (via `runTarget`) only when that is one repository
of several.

`stream(payload)` (fire-and-forget `send` on `claude:stream`), `cancel(requestId)`,
`answer(requestId, askId, answers)` (`claude:answer` → `boolean`: answers the question an
`interactive` run is paused on; `false` when it no longer waits for it), and
`onEvent(handler)` (subscribes to `claude:event`). The `payload` carries messages, system,
model, cwd, plus routing/audit metadata (`agent`, `skill`, `routeReason`, `kind`, `taskId`,
`wave`, `dependsOn`, …). See [`backends.md`](./backends.md).

### `terminal`
Interactive PTY terminals (node-pty). `create(opts)` (`invoke` on `terminal:create`, returns
`TerminalCreateResult`) spawns a shell or the real `claude` CLI (`opts.profile`); `write(termId,
data)` and `resize(termId, cols, rows)` are fire-and-forget `send`s; `kill(termId)` stops it;
`onData(handler)` / `onExit(handler)` subscribe to `terminal:data` / `terminal:exit`. The
`termId` (the editor tab id) correlates every message — same role as `requestId` for `claude`.
This is the only free-form input path to a Claude process; a `claude:stream` run only ever takes
the answer to a question it asked (`claude.answer`).
See [`subsystems.md`](./subsystems.md) → Terminals.

### `voice`
Voice mode's main-process half. `status()` (`voice:status`) → `VoiceStatus`: whether the
whisper.cpp CLI was found, which model file resolves and whether it exists, the OS microphone
permission, and the stored `VoiceSettings`. `setSettings(patch)` (`voice:set-settings`) validates
and stores a partial `VoiceSettings`. `pickModel()` (`voice:pick-model`) opens a file dialog for a
`.bin` model and stores the choice. `micAccess()` (`voice:mic-access`) asks the OS for the
microphone (macOS `askForMediaAccess`). `transcribe(wav)` (`voice:transcribe`) takes one utterance
as a `Uint8Array` (16 kHz mono 16-bit WAV, ≤ 12 MB) and returns a `VoiceTranscript`
(`{ok, text, ms}` or `{ok:false, error}`) — one local process per call, nothing kept on disk.
`synthesize(text)` (`voice:synthesize`) says one reply with the local engine, in the voice stored as `VoiceSettings.localVoice` (read in the main process, never passed by the renderer), and returns a
`VoiceSpeech` (`{ok, wav, ms}` — a 24 kHz mono WAV — or `{ok:false, error}`); `warm()`
(`voice:warm`) loads that voice's model ahead of the first reply and returns whether it could.
There is no streaming channel: an utterance, and a reply, is one invoke.
See [`subsystems.md`](./subsystems.md) → Voice mode.

### `shell`
`openUrl(url)` (`invoke` on `shell:open-url`) — opens an http(s) URL in Google Chrome (falls back
to the OS default browser). Used by the terminal's web-links addon and the window-open handler so
URLs Claude emits land in Chrome.

### `win` — the Travel Display (wide second window)
`isWideRenderer()` is a **pure renderer check** (no IPC — reads `location.hash === '#wide'`), used
by the renderer entry to decide whether to render `WideApp` instead of `App`. `toggleWide()`
(`invoke` on `window:toggle-wide`) opens the travel window on a detected secondary display (or a
compact wide bar on the primary as a fallback) and closes it if already open. `isWideOpen()`
(`invoke` on `window:is-wide-open`) returns the current open state; `onWideState(handler)`
subscribes to `window:wide-state` (`{ open }`), broadcast to the **main** window whenever the
travel window opens/closes so the toggle stays in sync. `focusMain()` (`send` on
`window:focus-main`) pulls focus back to the main window. `setZoom(z)` is **not IPC** — it calls
`webFrame.setZoomFactor(z)` directly in the preload to crisply scale the current frame (used by the
travel window's zoom control). See [`subsystems.md`](./subsystems.md) → Travel Display.

### `fleet` — live-run mirror to the Travel Display
`push(snapshot)` (`send` on `fleet:push`) is called by the **main** window with a serialized
`FleetSnapshot` — `{ runs: ActiveRun[]; maxConcurrency }`, its orchestrator registry plus the wave
concurrency cap (the travel window draws a task-slot meter and cannot otherwise know the ceiling);
the main process caches it as `lastFleet` and forwards it to the travel window via `fleet:sync`. `onSync(handler)` (subscribes to
`fleet:sync`) is used by `WideApp` to mirror the registry, and `request()` (`send` on
`fleet:request`) asks the main process to echo `lastFleet` back to that sender — the travel window
calls it on mount so a display opened *between* registry changes still sees what is already
running. The travel window is read-only and issues cancellation through
the existing `claude:cancel` — there is no separate cancel channel. Separately, `emit()` mirrors
each `claude:event` to the travel window (when open) so its run detail can stream the live agent
log; the main window still receives the same events unchanged.

## Gotchas

- A handler with no matching preload method is unreachable from the renderer (and vice-versa) —
  the typecheck won't catch a missing channel string, only a missing TS method.
- The `requestId` is how the renderer correlates streamed events back to the run that started
  them — always thread it through.
- `electron/shared/types.ts` must remain importable by the DOM-typed web project, so no Node/DOM
  globals in it.
