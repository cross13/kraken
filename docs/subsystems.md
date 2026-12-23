# Subsystems

Feature-specific subsystems that layer on top of the core. Each follows the same IPC pattern;
this doc explains the behavior and where the code lives.

## Agents & Skills

Octo reads agents and skills in **Claude Code's exact format and precedence** — don't invent a
parallel format.

- **Locations:** agents are flat markdown in `.claude/agents/*.md`; skills are a directory per
  skill at `.claude/skills/<name>/SKILL.md` — both in the workspace plus `~/.claude/` (global).
- **Symlinks count.** Skill managers (`npx skills add …`) install into `~/.agents/skills/<name>`
  and drop a **symlink** in `~/.claude/skills/`, and `readdir(withFileTypes)` reports a symlink as
  neither a directory nor a file. `listSkills` therefore accepts `isDirectory() || isSymbolicLink()`
  and lets the `SKILL.md` probe (which follows the link) decide. `listAgents` needs no equivalent:
  it filters on the `.md` suffix and `readFile` follows links on its own.
- **Precedence:** workspace overrides global on a name conflict.
- **The library's content lives in `electron/defaultLibrary.ts`**, separate from the seeding
  rules (`seedDefaults.ts`) and the IPC (`main.ts`). It is dependency-free on purpose: the
  `npm run hashes` script imports it directly with Node's TS stripping, no build and no Electron.
  `defaultLibraryEntries()` is the single list of `(relative key, exact body on disk)` — hooks
  included, serialized exactly as the seeder writes them.
- **Seeding is an upgrade, not just a first install** (`electron/seedDefaults.ts`).
  `seedDefaultAgents` / `seedDefaultSkills` / `seedDefaultSteering` / `seedDefaultHooks` (main)
  write the bundled library into `.claude/` and `.octo/` (*Install or update Octo's defaults* — one
  strip at the top of Library, plus Home's install strip and Quick Start's third step;
  `*:create-default` IPC), and each file goes through `seedDefaultFile`, which decides whether the
  copy on disk is **the user's or ours**:
  - missing → written (`created`);
  - identical to the current default → nothing;
  - **recognised as a default nobody edited** → rewritten with the new version (`upgraded`);
  - anything else → left exactly as it is (`kept`).

  "Recognised" has two sources: the **ledger** (`seededDefaults` in electron-store — the hash of
  what Octo last wrote to that absolute path) and **`SHIPPED_DEFAULT_HASHES`** (every body Octo
  has ever shipped). The second is not a legacy bootstrap: the ledger is keyed by absolute path
  *on one machine*, so a teammate who clones a repo with `.claude/` committed has no entry, and
  that constant is the only thing that can tell their copy from an edit. **Every body you ship
  must be listed** — `npm run hashes` prints the merged constant, `npm run hashes -- --check`
  fails when something current is missing. A file whose hash matches neither is the user's and is
  never touched; seeding cannot destroy work. Each handler returns a `SeedReport` (`created` /
  `upgraded` / `kept`); the `workspace` store merges the four and the Agents and Hooks studios
  print it next to the button (`seedSummary` in `lib/library.ts`).
- **Upgrades also arrive on their own.** `workspace:seed-upgrade` runs the four seeders with
  `{ upgradeOnly: true }` — which returns early instead of creating a missing file — and the
  renderer calls it from `useWorkspace.openWorkspace` right after `workspace:open`. It brings an
  existing library up to date without ever installing one into a tracked tree behind the user's
  back; *that* decision stays with the first-run card. A per-root `seededLibraryVersion` in
  electron-store, compared against `LIBRARY_VERSION`, makes the usual case one map lookup rather
  than ~24 file reads on every boot. When it does rewrite something, `HomeView` says so once.
- **Skills are injected, not just labelled** — `SkillMeta.body` (the `SKILL.md` text) is prepended
  to the system prompt. See [`renderer.md`](./renderer.md) → Skill injection.
- The bundled SDD skill is `sdd-feature` / `sdd-bugfix` (by spec kind). `spec-task-executor` is
  the bundled task agent; `spec-doctor` is routed by the **Audit** action for drift detection.
- **Four format skills carry the document contracts** — `spec-requirements-format`,
  `spec-bugfix-format`, `spec-plan-format`, `spec-tasks-format`. `routeFormatSkill(file)` picks
  one by document and injects it next to the governing SDD skill, so the rules Octo's parsers
  enforce reach the model that writes the document. See [`renderer.md`](./renderer.md) → Skill
  injection.
- **Four specialists give per-task routing something to choose from** — `frontend-expert`,
  `backend-expert`, `database-expert`, `docs-expert`. Their front-matter `description` is written
  under a hard constraint: task routing appends `IMPLEMENTER_SIGNALS` to *every* task's keyword
  set, so a description containing one of those substrings (`implement` inside "implementation",
  `app` inside "approved" or "mapping") clears the specialist threshold on **every** task and
  beats `spec-task-executor` outright. A specialist's description therefore uses only its own
  `CAPABILITY_TAGS` vocabulary and none of the implementer signals. `npm run routes` proves the
  whole table still resolves as intended; it is the only guard, since nothing here type-checks.
- **`spec-planner` replaced `spec-design-architect` + `spec-task-planner`** when the design and
  task documents merged into `plan.md`. The old two are **not re-seeded**, but they are kept in the
  router's preference list after `spec-planner`, so a workspace that seeded them before keeps
  working. Their hashes stay in `SHIPPED_DEFAULT_HASHES` so a retired default is still
  distinguishable from a user's own agent; nothing deletes them.

## Multi-repo workspaces (`electron/workspaceRepos.ts` + `electron/shared/repos.ts`)

A workspace is a folder made of **one or several repositories**, so one spec can build a feature
across all of them in a single run. The rule everything else follows: **a workspace with no
manifest behaves exactly as before** — the folder is its own repository under the implicit id
`'.'` (`IMPLICIT_REPO_ID`), `spec.json` has no `repos` key, no run gets `--add-dir`, tab ids do not
change. Multi-repo behaviour keys off `isMultiRepo(repos)` (any id other than `'.'`).

**The manifest** is `.octo/workspace.json` — `{ version: 1, repos: [{ id, path, role? }] }`. `path`
is relative when the repository is inside the folder, absolute when it is somewhere else. `id`
matches `^[a-z0-9][a-z0-9._-]*$` and is **never renamed**: it is written into task lines, into
`spec.json`, into tab ids and into ticket event ids. `listWorkspaceRepos(root)` resolves it into
`WorkspaceRepo[]` (`path`, `realPath`, `isGit`, `external`, `missing`); a repository whose folder
disappeared is reported `missing`, never dropped. `isGit` means *is the root of a repository*
(`gitIsRepoRoot`: `rev-parse --show-toplevel` equals the path) — a container that merely sits
inside some ancestor repository is not one.

`addWorkspaceRepo` refuses a folder that is not a repository root, a duplicate, a bad id, and a
**nested** repository its parent would record as an embedded gitlink: the child must be git-ignored
by, or a submodule of, the repository that contains it. When the workspace folder is itself a
repository, adding the first one beside it also lists the folder (`path: "."`) so its own code does
not fall out of the workspace. UI: Settings › Repository (`components/WorkspaceRepos.tsx`
— detect, add, role, remove confirmed in place).

**Two data-loss guards** came with this (`electron/git.ts`) and apply to every workspace:
`gitCreateBranch` no longer `git init`s a folder that contains repositories, and
`gitCheckpointRestore` only runs from a repository root, skips paths that belong to a nested
repository and asks `git ls-tree` before deleting — "could not look" is never treated as "absent".

**Runs.** `ClaudeStreamPayload` (declared once, in `shared/types.ts`) carries `cwd` (where the
subprocess stands), `workspaceRoot`, `repoId` and `addDirs`. `runRoot(payload) = workspaceRoot ??
cwd` is what history, steering and pins key on, so a task that runs inside `api/` still belongs to
the workspace. `lib/repos.ts` → `runTarget(root, repos, repoId)` is how the renderer fills them; the
caller only says where the run stands, and `streamClaude` works out the rest (`runDirs`): a run
inside a repository gets the workspace root and the sibling repositories as `--add-dir`, a run at
the root gets the external ones. In a multi-repo workspace `streamClaude` also prepends a
`<workspace-repositories>` block (`id — path — role`, and which one the run stands in) and adds the
run's repository's own `AGENTS.md` / `CLAUDE.md` to steering — skipped on the CLI backend when that
folder is the cwd, because the CLI reads it itself (it does **not** read an add-dir's). `fileMatch`
globs are tried against the absolute path, the repo-relative one and `<repoId>/<rel>`.
`runs` records `repo_id` and `cwd`. Chat sessions resume only when cwd **and** the add-dirs match.

**Tasks: one task, one repository.** `- [ ] T1 [api] @backend-expert: …` — the tag sits after the
id (also accepted after the agent), is parsed into `ParsedTask.repo` and **never reaches
`description`**, so it cannot move routing. In a multi-repo workspace a task with no tag or an
unknown one does not run: `formatCheck` reports `task-without-repo` / `unknown-repo` (blocking),
Run all refuses to start, and the task's panel offers one chip per repository that writes the tag
(`setTaskRepo`). There is no silent default. A task run starts in its repository
(`launchRun` → `runTarget`), is handed the spec's **absolute** path, and is told to edit only its
repository and the spec folder. The plan and tasks prompts gain the rule only when there are
several repositories (`multiRepoPlanRule` / `multiRepoTasksRule`); the `spec-plan-format` and
`spec-tasks-format` skills carry the same section.

**Agents, skills, hooks.** `listAgents` / `listSkills` also read each repository's `.claude/` and
tag those items with `repo`. `resolveForRepo(items, repoId)` resolves repo → workspace → global;
with `null` it drops repository items, which is what `useWorkspace.agents` / `.skills` hold. A task
routes over its repository's set (`agentsFor` / `skillsFor` in `TaskRunner`), Library lists them
under *Repository · <id>*. Octo's defaults are seeded at the workspace root only. `ask-claude`
hooks on `wave-complete` / `task-complete` / `spec-done` fire **once per repository the work
wrote to**, with that repository as cwd — so a default like "run `npm run typecheck`" stays right.

**Checkpoints** are per repository: a task snapshots its own, a writing run at the root snapshots
all of them (`CHECKPOINT_REPO_CAP = 8`). `git:checkpoint-info` / `-restore` take the workspace
root, and `checkpointPlan` maps each written file to the repository that holds it.

**Spec state** is per repository: `SpecMeta.repos[repoId]` (`SpecRepoState`: branch, commit, PR,
review). The top-level fields remain the implicit repository's. Read with `specRepoState(meta, id)`,
write with `specRepoPatch`; main's `patchSpecRepo` does it for `git:checkout`, `git:create-branch`,
`git:commit-push`, `github:create-pr` and `github:merge-pr`, which accept `specRoot` + `repoId`
beside the git cwd.

**The renderer** keeps git per repository (`useGit.repos`, `order`) with one **active repository**
whose state is mirrored on the store's top-level fields — the Changes list, the commit box, the
status bar's branch, the Repository panel and Activity › Reviews all follow it, and
`components/RepoSwitcher.tsx` changes it. Explorer marks changes per repository, badges the
folders that are repositories and adds a root for each external one; Search runs `git grep` in
every repository and prefixes hits with the id; a diff tab of a named repository is
`diff:<repoId>:<path>`.

**Ship** (`ShipView` → `ShipMulti`, `lib/shipRepos.ts`) repeats the Branch → Commit → Code review →
Pull request steps once per **touched** repository — the ones the tasks name, the ones the spec's
runs wrote to (`history:spec-writes`) and the ones it already has a branch in — under one summary
and one Tracker step. A repository with uncommitted changes the spec did not make is listed apart
and joins only when asked. Every repository gets the same branch name; state is per repository, so
a half-shipped spec resumes where it stopped and nothing is rolled back. Once two PRs exist,
*Link the pull requests* rewrites each description with a `Related pull requests` block
(`withRelatedPrs`, delimited by `<!-- octo:related-prs -->` so it is replaced, not stacked) through
`github:update-pr-body`. Code review is one read-only run per repository, saved as
`review-<repoId>.md`. The ticket gets one `branch-created:<repoId>:<branch>` and one
`pr-opened:<url>` per repository.

Not in this version: updating submodule pointers, `<repo>/.octo/steering`, importing the specs of
a repository that used to be its own workspace, a cross-repository contract review, a terminal's
starting folder (still the workspace root), and repo-qualified matching in `specTrace`.

## Tickets — trackers over MCP (`electron/mcpClient.ts` + `electron/tickets.ts`)

MCP servers are discovered from `<root>/.mcp.json`, from `projects[<root>].mcpServers` in
`~/.claude.json` (workspace tier — this is where `claude mcp add` inside a repo puts them, and
reading only the top level meant Octo could not see servers the user had been using in that very
directory), and from the two global files. A server declaring the legacy `sse` transport keeps that
declaration rather than being collapsed into `http`, so the UI can point at the modern endpoint
instead of surfacing a bare 404.

Octo used to *list* MCP servers and nothing more. It now has a small, dependency-free **MCP
client** — the same call `github.ts` makes, since a protocol this size is cheaper to own than to
depend on:

- **Transports**: `stdio` (spawn, newline-delimited JSON-RPC) and `http` (Streamable HTTP — POST
  the request, read back either a JSON body or an SSE stream). A connection is made per call and
  closed; Octo talks to a tracker a handful of times per spec, and a pool of long-lived children
  would be a lifecycle problem for no gain.
- **Sessions are re-established, not assumed.** `HttpSession.open()` does the handshake and keeps
  two things from it: the `Mcp-Session-Id`, and **the protocol version the server negotiated** —
  later requests must advertise what was agreed, not what was asked for, or a perfectly good
  session starts getting rejected. `request()` then retries **once** on a 404 carrying a session
  id, which the spec defines as "your session is gone, start a new one". That is not an edge case:
  sessions expire, and a remote server behind several nodes can route a follow-up to one that never
  saw the handshake — which is exactly what Atlassian's edge does.
- **Auth**: two paths, resolved by `mcpCredential`. `mcpTokensEncrypted` holds a manually entered
  **`Authorization` header value** — a bare token is sent as `Bearer`, one that names its own scheme
  is sent as-is, which is what makes Atlassian's `Basic base64(email:token)` work through the same
  field. `mcpOAuthEncrypted` holds OAuth records, deliberately in a *separate* slot: the token slot
  is handed straight to the header, so JSON in it would be sent as a bearer token. A 401 throws a
  typed `McpAuthRequired`, and every ticket IPC returns `authRequired` so the UI offers *Sign in*
  rather than pattern-matching on error text.
- **OAuth 2.1** (`electron/mcpAuth.ts`): RFC 8414 discovery → dynamic client registration as a
  *public* client (`token_endpoint_auth_method: 'none'` — a desktop app cannot keep a secret; PKCE
  is what protects the exchange) → authorization code with PKCE S256 → refresh. The redirect is an
  **ephemeral loopback port** (`listen(0, '127.0.0.1')`), created per attempt and closed in
  `finally`: RFC 8252 §7.3 requires servers to accept any port precisely so a native app can take
  one from the OS, and a fixed port is a local code-injection surface. Registration sends **both**
  `127.0.0.1` and `localhost` redirect URIs — the RFC prefers the literal, but there are reports of
  Atlassian's allowlist rejecting it. `scope` is omitted by default: this server publishes no
  `scopes_supported`, and a wrong scope fails inside the browser where Octo cannot see it.
  `tickets:sign-in` **stays pending until the redirect lands**, so the renderer just awaits it —
  no push channel. Refresh happens only within 60s of expiry, because `ticketConnection` runs in a
  loop from `tickets:list-open`.

On top of it, `tickets.ts` translates a moment in a spec's life into tool calls. Two rules shape
it:

1. **Every write is a `TicketAction` first** — `{tool, args, summary}`. `tickets:plan` builds them,
   the UI renders the literal call, and only `tickets:apply` sends it. Writing into a board the
   team shares has to be inspectable *before* it happens.
2. **`structuredContent` is optional, so the text block is parsed too.** `mcpCallTool` returns
   `structured` as the server's `structuredContent` *or* the JSON its text block is carrying —
   Atlassian answers the second way. Every normaliser here prefers structured data and falls back
   to scraping prose, so without that step the JSON was being scraped as if it were English and
   yielded nothing: a call that plainly succeeded reported "no sites". When a normaliser still
   comes up empty, the raw answer is handed to the UI rather than swallowed, because "the account
   has none" and "Octo cannot read this shape" need different fixes.
3. **Jira is a preset, and its tool names are pinned** (`electron/shared/jira.ts`). Discovery is
   actively unsafe there: the `['transition']` heuristic matches both `transitionJiraIssue` (a
   write) and `getTransitionsForJiraIssue` (a read), `['get','issue']` matches three tools, and the
   matcher takes the first in `tools/list` order — a server-side reordering would repoint a write
   capability at a read tool with nothing to notice it. Everything is **Markdown**: the Rovo server
   converts to and from ADF at its own boundary. Nothing writes the issue description, because
   `editJiraIssue` silently drops the media nodes Markdown cannot represent and would destroy
   attachments. The approved plan is proposed as a **sub-task of the ticket** instead —
   `createJiraIssue` with `parent: <key>`, `issueTypeName` from `defaults.subtaskType` (default
   `Sub-task`), summary `Plan · <spec name>` and the plan plus its acceptance criteria as the
   description — so it sits in the issue's own child list and can be assigned and closed.
   `defaults.planAs: 'comment'` restores the older behaviour (the plan posted as a comment) for a
   project whose scheme has no sub-task type; the `projectKey` falls back to the ticket key's
   prefix. The `tracker` preset is unchanged: `set-plan`. Jira transitions are addressed by **id**,
   so `planTicketSync` resolves them with a read-only `getTransitionsForJiraIssue` **while building
   the preview** — the panel shows the id that will be sent, which is the whole point.
4. **Adapters are per-tracker, mappings are discovered.** `discoverToolMap` matches capabilities
   (`create`, `set-plan`, `approve-plan`, `link-branch`, `link-pr`, `transition`, …) to tool names
   by heuristic against the server's own `tools/list`, and Library › Tickets lets the user correct
   it. The `tracker` preset is written against that server's real schema; everything else goes
   through `generic`. Octo cannot invent an API it has never seen.

**What is pending is derived from spec state, not from events firing** (`src/lib/ticketSync.ts`).
`pendingEvents(meta, files)` reads the phase, `meta.branch`, `meta.prUrl` and
`meta.ticket.applied[]`. Nothing is lost because the app was closed at the wrong moment, reopening
a phase cannot double-post, and a spec linked halfway through catches up all at once.
`SpecMeta.ticket` holds the link; `applied[]` is what makes every write idempotent.

**A ticket with no spec behind it.** Home's *Create a ticket* job writes one before any spec
exists: `draftTicket` (`src/lib/ticketDraft.ts`) is one read-only run that turns the request into a
title, a description and acceptance criteria; the user edits them; `planTicketCreate(cfg, draft)`
wraps the draft in a throwaway `SpecMeta` and asks the same per-preset adapters for their
`spec-created` action, so a ticket filed from Home and one filed from a spec are shaped
identically. Rule 1 holds: `tickets:plan-create` returns the action, the form shows the literal
call, and `tickets:create` sends only that — after checking that it is a `create` action aimed at
the tool this tracker maps to create. When the tracker cannot create (no mapped tool, no Jira
site/project, no tracker client) the answer is the reason, not an empty list. The created ticket
can go straight into `makePlanFromTicket`, which seeds and links a spec exactly like an inbox row.

**Starting from a ticket instead of a blank prompt.** `TicketInbox` is Home's **Inbox** pane —
the board's left column. It lists what is open across the enabled trackers as **one lane per
provider**, plus a separate *Already has a spec* lane pairing each covered ticket with the spec that
covers it (they used to be filtered out, which answered "did we already start this?" by hiding the
answer). Each row carries two always-visible buttons — the only two ways a spec can start:
**Plan** runs `planSpecFromTicket`, **Quick plan** runs `quickPlanSpecFromTicket` — the same
seeding followed by the hands-off drafting chain. (Home's *Make a plan* job is a third way in from
the same tickets: `makePlanFromTicket` seeds and links identically, drafts both documents and
stops at the plan's approval bar.) (Rows used to be *armed* and dropped on a
column; that was removed — the default way in was the one nobody could see.) A row click opens
the ticket's detail. Both read the **ticket itself** through the `get`
capability — not just the row that was clicked — and `ticketSeed` shapes it into the documents:
`requirements.md` (or `bugfix.md`) gets the description and the ticket's own validation criteria
numbered `AC-n`, and `plan.md` is written too **when the ticket already carries a plan**. The text
is *copied*, never paraphrased: whoever wrote the ticket wrote the requirement, and running it
through a model would only lose detail. The link is written at creation and `spec-created` marked
applied.

**Reading a ticket costs nothing.** Until `tickets:detail` existed, the only thing you could do
with a ticket was start a spec from it — so the only way to find out whether it was the
work you thought it was, big enough to split, or already carrying a plan, was to create a spec and
look at what came out. That leaves litter on disk for a question that should be free. The handler
calls the `get` capability and returns a **`TicketDetail`**: the row re-read from the fuller
response, the description, a plan the ticket already carries and whether it is signed off, the
criteria, the comments, the history, reporter/created, and estimate/logged minutes. Every field is
optional, because the two servers answer with different halves of it — Jira sends comments and no
plan, the tracker sends a plan, its criteria and its history and no comments. `raw` is always kept:
for a tracker whose shape nothing recognises, the server's own prose is the difference between a
panel that looks broken and one that shows the ticket in the tracker's own words. Nothing here
writes. `ticketReadArgs` is separate from `ticketRefArgs` because `getJiraIssue` declares `fields`
and `getTransitionsForJiraIssue` does not — and `comment` has to be named in `fields` or Jira's
comments never come back at all.

**A plan is read from wherever the tracker keeps it** (`readTicket` in `main.ts`, shared by
`tickets:detail` and `tickets:seed`). The tracker models a plan as a field, so `planOf` finds it
in the one response. Jira has no such field: an approved plan is where `plan-approved` put it —
a **sub-task** named `Plan · <spec>` (the default) or a comment opening with *Plan approved in
Octo.* — so `ticketReadArgs` also asks for `subtasks`, `planSubtaskRef` picks the child whose
summary starts with *Plan*, and that issue is read with a second call (`planFromSubtask`).
Failing a sub-task, `planInTicket` takes the newest comment Octo posted, then any comment or the
description itself **only when it holds a usable `## Tasks` list** (`extractTasksSection`) —
prose that mentions a plan is not one. `unwrapPostedPlan` strips Octo's opening line and splits
the `**Acceptance criteria**` block back into criteria. Jira returns rich text as ADF, and
`adfText` flattens away exactly the `##` and `- [ ]` a plan is made of, so plan, description and
comment bodies go through **`adfMarkdown`** instead. The result rides on `TicketDetail` as
`plan` + `planSource` (`ticket` / `subtask` / `comment` / `description`) + `planRef`. This is
what Home's *Run a plan › From a ticket* executes: `runPlanFromTicket` copies that plan into
`plan.md`, advances to Build and requests Run all, and links the ticket with `plan-approved`
already applied — a plan read from the ticket is not news to it.

**Two readers that were quietly wrong**, both found by probing the live servers:

- **`plan` is a state sentence, not a plan.** The tracker's `plan` field says `"plan aprobado"` /
  `"plan sin aprobar"`; the document lives at `plan_document.plan`. Reading it by name wrote a
  `plan.md` whose entire body was the words *plan sin aprobar*. `planOf` takes the sub-document
  first and believes a bare `plan` string only when it looks like a document at all — more than one
  line. A one-line plan is not a plan.
- **Criteria were never imported.** `criteriaOf` looked for an array called `criteria`; the tracker
  uses that name for a *tally* (`"0 de 9 verificados"`) and keeps the list at
  `plan_document.criteria` as `{position, statement, state, state_label}`. It now searches the plan
  sub-document too and reads `statement`, so a spec seeded from a tracker ticket arrives with its
  real `AC-n` list — ten of them on the ticket this was found with, previously all dropped in
  silence.

Imported criteria are almost never in EARS form, and are deliberately left as they were. The
format check's `criteria-without-shall` finding is what closes that loop — a bullet under an
acceptance-criteria heading that does not say `SHALL` is invisible to `extractCriteria`, so it
never reaches Review and is never traced to a task. That was silent data loss for hand-written
documents too; now *Fix with Claude* rewrites them.

**Reading a ticket takes reading the tracker's own envelope.** Because `tools/call` responses vary
per tracker, `normalizeTicketList` is deliberately forgiving — it finds the first array anywhere in
the structured content, then the field names trackers agree on, and falls back to scanning prose for
`KEY-123 — title` lines. Three shapes have to be unwrapped before those names match anything:

- **`fields`.** Jira answers `{id, key, self, fields: {summary, status, priority, issuetype,
  assignee, updated, labels, parent}}`, so every name lives one level down. `rowScopes` reads a row
  and its `fields` as one flat namespace. Without it a Jira row matched nothing but `key`, and the
  Inbox card was a bare ticket number.
- **ADF.** Jira never stores rich text as a string; a description is `{type: 'doc', content: […]}`,
  which every `typeof v === 'string'` test skips. `adfText` flattens it, including the `mention`,
  `emoji` and `inlineCard` nodes that keep their whole rendering in `attrs` and have no children.
  This is why a Jira spec's brief and its seeded `requirements.md` now carry the ticket's words.
- **`fields` as a *request*.** `searchJiraIssuesUsingJql` declares an optional `fields`, and left
  out it defaults to a generous set (summary, description, status, issuetype, priority, labels,
  components, assignee, reporter, created, updated, resolution, project). `searchArgs` names
  `JIRA_LIST_FIELDS` anyway: it drops the five nobody reads and adds **`parent`**, which the
  default omits and which is the only field that can name a ticket's epic. Verified against the
  live server's `tools/list`, not assumed — an earlier version of this note claimed the endpoint
  returns bare ids without it (true of the raw REST endpoint, not of this tool) and carried a
  retry-without-`fields` fallback that the schema made unnecessary.

Past `key` and `title`, `TicketSummary` carries `status` + `statusLabel`, `priority`, `type`,
`assignee`, `group` (mission/sprint/epic/parent), `labels`, `updated` and `url`. Every one is
optional and simply absent when the tracker sent nothing — the card renders what it actually got,
because padding a line with `—` makes an empty field look like an answer. `status` stays the API's
own word (`in_progress`, `done`) so `isDoneStatus` keeps working on a tracker that localises its
labels; `statusLabel` is what that tracker's UI writes (`Hecha`). The tracker's `plan` field
(`"plan sin aprobar"`) is folded in as a label — it is prose about the ticket, but it answers *can
this start?*, which is the question the Inbox exists to answer. `browseUrl` builds a `…/browse/KEY`
link from the provider's configured site when the server sends none: Jira rows carry only `self`,
an API endpoint, and that URL is what ends up in the seeded doc's *From TICKET-1* line — previously
a literal `#`. "Not done" is filtered client-side by `isDoneStatus`, because no two trackers agree
on the status enum.

**A provider is checked before it is called.** `missingConfig` turns "this cannot work yet" into a
sentence naming what to set — an unmapped `search` tool, or a `tracker` with no client. The
tracker scopes tasks per client, and an early `searchArgs` sent `mission: "active"` *without* one,
which the server cannot resolve; the list came back as the server's own complaint about an
argument the user had never seen. The `scopes` capability (`list_clients`, `list_projects`, …)
exists so the client is picked from a list rather than typed from memory.

A failed connection produces a **copyable report** — the endpoint that answered, the declared
transport, the auth mode, whether a session had been established, the JSON-RPC method, and the
server's own words. `sessionEstablished: false` on an `initialize` is the tell for a wrong URL,
which reads nothing like the "missing session" the server reports. Copy goes through Electron's
clipboard (`shell:copy`), not the DOM's.

UI: **Library › Tickets** (`TicketsStudio`) is **one tab per tracker**, with a status dot on each.
Inside a tab, two things carry the design. A **single status line** answers the only question
anyone has — can this list my tickets, and if not what is missing — with the button that fixes it
right there; it is derived, not stored, from auth mode, whether the tool list has been read, and
whether a scope is set. The rest is **three numbered steps in dependency order** (Connect → Scope →
Sync), because you cannot pick a project before signing in and presenting those as equals is what
made the previous flat panel unusable. The eleven-row tool mapping is real but advanced, so it
collapses, `TicketInbox` as Home's Inbox pane, and `TicketPanel`, which renders compact in the spec flow's briefing
aside and full inside Ship. All three render nothing at all when no tracker is configured. The
fourth is **`TicketDetailView`**, the read-first slide-over (`Overlay` kind `ticket`) — reached
from a click on any Inbox row and from the ticket key in `TicketPanel`.

## Hooks — event-driven agent hooks

Fire Claude runs automatically on app-level events.

- **Config:** JSON files in `.octo/hooks/*.json` (+ global `~/.octo/hooks/`), shape =
  `HookConfig`. Action types: `'ask-claude' | 'run-command'`.
- **Triggers** (`HookTrigger`): spec-advance, spec-done, file-save-in-app, task-complete,
  wave-complete, manual.
- **Engine:** `maybeFireHooks(trigger, ctx)` is called at trigger points — `advanceSpec` →
  spec-advance/spec-done; `writeSpecFile` → file-save-in-app; the TaskRunner → task-complete /
  wave-complete; plus manual. `fireHook` reuses `streamClaude` (so hook runs appear in History)
  via `getMainSender()`.
- **Loop guard:** hook runs write through the **CLI, not the `fs:write` IPC**, so they can't
  retrigger file-save hooks; plus a per-hook **cooldown** (`hookCooldown`).
- **A hook after task work is told what that work wrote.** For `wave-complete` / `task-complete`
  with no `fileHints` from the caller, `fireHook` fills them from `taskFilesSinceHook` (`db.ts`: the
  files this spec's task/refine runs wrote since that hook last ran for it), and
  `composeHookSystem` adds *keep to these files*. Without the list a review hook had no way to know
  what the wave touched and read its way around the repository.
- **Defaults:** `seedDefaultHooks` ships `code-validate-improve` (wave-complete) and
  `docs-changelog` (spec-done).
- **NL authoring:** `hooks.generateFromNl(root, description)` asks Claude to draft a hook config.
- **UI:** Library › Hooks — `HooksStudio` (the list) with `HookEditor` as the form beside it;
  single click selects, *Run now* reports running / done / failed, delete is confirmed in place. Run log in the `hook_runs` table; live
  events on the `hook:event` channel (`hooks.onEvent`).

## Steering — project context injection

- **Source:** markdown in `.octo/steering/*.md` (+ global), **plus** root `AGENTS.md` /
  `CLAUDE.md` as implicit `always` context — except that on the CLI backend `CLAUDE.md` is left
  out of the injection, because the CLI already loads it from the run's cwd (see `backends.md`).
- **Inclusion modes** (`SteeringInclusion`): `always | fileMatch | manual | auto`.
- **`composeSteeringSystem`** resolves which files apply and is prepended to `payload.system`
  **inside `streamClaude`** — so every run (chat, task, hook) gets steering uniformly. A doc whose
  name is in `manualRefs` (i.e. **pinned**) is force-included regardless of its mode.
- **Pins** — the user can pin any doc to force-include it in every run. Pins are persisted per
  workspace via `electron-store` (`steeringPins`) and merged into `manualRefs` inside
  `streamClaude`, so **no per-call-site change** is needed for pins to apply everywhere.
- **CRUD + preview IPC:** `steering:list`, `steering:create-default`, `steering:write`
  (create/update a frontmatter `.md`, handles rename via `prevPath`), `steering:delete` (guarded to
  `.octo/steering` only — root `CLAUDE.md`/`AGENTS.md` are read-only), `steering:preview`
  (returns the exact injected block for given file hints + pins), `steering:get-pins` /
  `steering:set-pins`. `SteeringFile.editable` flags whether a doc can be edited/deleted.
- **UI:** the full-page **`SteeringStudio`** (`views/SteeringStudio.tsx`) — Library tab (list +
  editor: name, description, inclusion mode, fileMatch glob, scope, body, pin) and an Injection
  Preview tab. Mounted at Library › Steering (also reachable via ⌘K).

## Context inventory (`electron/contextInventory.ts` + `electron/shared/context.ts`)

A run's window is filled by two parties, and Octo only writes one of them. The **Claude CLI** reads
its memory on its own from the run's cwd — Octo never sees that text — so the only way to know it
is there is to look at the same paths. `buildContextInventory` does, and lists each source as a
`ContextSource` (`group`, `load: always | conditional | off`, `loader: cli | octo`, a
`ContextReason`, estimated `tokens`):

| Source | Loader | Notes |
| --- | --- | --- |
| CLI base (`CLI_BASE_TOKENS`, ≈10k) | cli | System prompt + the schemas of the allowed tools. A rule of thumb, flagged `approximate`; CLI backend only |
| `~/.claude/CLAUDE.md`, `~/.claude/rules/**` | cli | User memory |
| `CLAUDE.md` / `CLAUDE.local.md` in every parent folder | cli | The CLI walks up from the cwd |
| `<root>/CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`, `.claude/rules/**` | cli | A rule with `paths:` front matter is `conditional` |
| `@path` imports of any of those | cli | Followed to depth 5, each file once; code spans skipped; only paths that exist |
| `~/.claude/projects/<slug>/memory/MEMORY.md` | cli | Auto memory, first 200 lines |
| Steering docs | octo | The same decisions as `composeSteeringSystem`: always / pinned → `always`; fileMatch / manual → `conditional`; `auto` → `always` for its one menu line |
| MCP servers (`.mcp.json`, `~/.claude.json`) | cli | `off` unless `runMcp`; `unmeasured` — a schema's size is unknown without starting the server |

A file that reaches the prompt by two paths (an `@AGENTS.md` import *and* the implicit `AGENTS.md`
steering) is listed twice, the second with `duplicateOf`. On the API backend the CLI rows are
absent and the root `CLAUDE.md` appears as steering, which is what really happens there.

The inventory **reads files only**. It is exposed as `context:inventory` and drawn by Activity ›
Context (`docs/renderer.md` → Context viewer), which adds the agents and skills per step and the
measured side from `history:run-usage`.

## Multi-agent orchestration

**A task run is briefed, not handed the documents.** `lib/taskContext.ts` → `taskBrief` builds what
`buildExecutorSystem` / `buildRefineSystem` say about the spec: the task's own line, the criteria it
cites (looked up by id in requirements.md), the tasks it depends on with their state, the lines of
plan.md that name it, and **line-numbered outlines** of plan.md and requirements.md — with the
instruction to `Read` one section or `Grep` an id rather than a document top to bottom. Pasting the
three documents cost ≈14k tokens per task on a real spec (56.7k characters → 4k with the brief).

- **Stores/UI:** `src/stores/orchestrator.ts` + `views/TaskRunner.tsx` (the scheduler) + `build/AgentBoard.tsx`
  (the agent board Build opens on: agents → tasks → written folders, joined by lines) + `build/TaskBoard.tsx`
  (the board by state, behind its *By state* button; `build/TaskLanes.tsx` is the per-agent time line behind *Lanes*; `build/TaskFlow.tsx` is the connected flow behind its *Dependencies* button) + `OrchestratorView` (the Runs tab of the panel under the editor).
- Tasks in a wave run as **parallel concurrent Claude subprocesses** (one `requestId` each),
  capped by `maxConcurrency` — one store field, shown in the panel's Runs tab, Build's *More* menu
  and Settings › Advanced.
- The `orchestrator` store is the global run registry; `taskRunningCount()` (task/refine/polish
  only) governs wave scheduling so chat/spec runs don't throttle it.
- **Per-task agents:** `- [ ] T1 @agent-name: …` (parsed in `tasks.ts`; precedence in
  `agentRouter.ts`).
- **The plan stays alive:** the executor and refine system prompts (`buildExecutorSystem` /
  `buildRefineSystem` in `TaskRunner.tsx`) require a run that deviated from `plan.md` to append
  `### Critical Decision — T3: <title>` (what / why / what it affects) under the plan's
  `## Critical Decisions` section — never touching its `## Tasks` section, which `tasks.md` was
  derived from. `spec-doctor` audits those entries against the rest of the plan.
- `runWave` / `pump` schedule with **failure isolation**. **Autopilot** ("Run all") runs all
  waves autonomously, waiting for blocking hooks between waves and advancing to `done` at the end.
  It **stops when a task's run ends cleanly but leaves its box unticked** in `tasks.md` — the
  drain loop re-reads the file each round, so without that stop it started the same task again
  and again (one billable run each) for as long as the run kept ending the same way. The strip
  names the tasks; a failed run and an unticked one are different stops with different words.
  It can be **asked for from Home**: *Run a plan* calls `ui.requestAutopilot(specId)` and opens
  Build; `TaskRunner` takes the request once (`takeAutopilot`) when it mounts for that spec in
  `build` with tasks, and starts only if something is left to run and nothing is running — so a
  later visit to Build starts nothing.
- When the last task completes the spec **auto-advances to `done`** and the flow lands on the
  **Ship** step (auto-generated summary beside a numbered Branch → Commit → Code review → Pull
  request → Tracker stepper). `specs:set-phase` puts a spec in any phase by hand (the `⋯` menu's *Move this spec to*, *Reopen Build*) — back or forward, creating the document a skipped gate would have, firing no hook; a reopened spec
  with every box still ticked does not auto-advance again. The **Check spec against the code**
  action routes to `spec-doctor`.
- **A failure is visible where it happened.** `finishRun(id, 'error', message)` keeps the message
  on the `FinishedRun`; a failed task card shows it with **Retry**, autopilot names the task that
  stopped it, and each running card has its own **Stop** (which settles that slot so the rest of
  the wave keeps going — `claude:cancel` does not reliably emit a terminal event).
- **A task can ask, and waits for the answer.** Runs started by `TaskRunner` are `interactive`
  ([`backends.md`](./backends.md) → Questions) and their prompts (`WHEN_BLOCKED`) tell Claude to use
  AskUserQuestion when a decision is the user's. `App.tsx` keeps the question on `ActiveRun.ask`, so
  every place that draws the run can answer it. A paused task keeps its parallel slot, the rest of
  the wave goes on, and autopilot waits for it like for any running task.
- The title bar and the activity bar's Runs button show a live running count; the panel's Runs tab
  shows live agents with elapsed time + per-run / stop-all cancel and the activity log.

## Git & GitHub

- **`electron/git.ts`** — per-workspace git helpers (status, branches, checkout, create-branch,
  commit/push, pull/fetch, stage/unstage) surfaced through `git:*` IPC. All return
  `{ ok, error?, output, … }` result objects.
- **`electron/github.ts`** — a GitHub REST client over the user's **local GitHub CLI**: every call
  is `gh api <path>` (`runGh`, async spawn with the expanded PATH handed over by `setGhEnv`, prompts
  and the update notifier disabled), so auth is whatever `gh auth login` set up and Octo stores no
  GitHub token. Errors come back from gh's stdout JSON `message` or its `HTTP nnn` stderr line; a
  missing binary is reported as such. Exposed through `github:*` IPC: repo resolution from the
  `origin` remote, `github:status` (installed / signed in / login, via `gh api user`), remote-branch listing (the valid PR base targets), and PR
  list/create/merge, plus PR read/files/review for code review (see *Code review* above). Returns
  `GitHubOpResult<T>`.
- **UI:** the **Repository** overlay (`SourceControlView`, opened from the status bar's branch)
  and the spec's Ship step drive both. Committing is one shared `CommitBox` (explicit *Push after
  commit*), creating a PR one shared `PrComposer` — see `renderer.md`. Both are
  **spec-aware** — they read the active spec for branch/commit/PR defaults and write
  branch/commit/PR state back into `SpecMeta` (`branch`, `lastCommitHash`, `prNumber`, …). The
  current branch shows in the `StatusBar`, which opens the Repository overlay. `PrComposer`'s
  base-branch field is a searchable typeahead (`BranchCombobox`) backed by
  `github.listBranches(cwd)`; an explicit base is sent only when the user picks one. Its
  **Write overview** drafts the PR's opening paragraph from the branch's real commits and churn
  (the old dialog's spec-based *Generate with Claude* is gone with the dialog).

## Code review (`src/lib/codeReview.ts` + `src/components/review/`)

**The prompt carries a bounded patch, not the whole diff.** `PATCH_BUDGET` (100k characters) is
spent smallest file first; a file that does not fit is handed over as its changed line ranges
(`hunkRanges`) for the reviewer to `Read` with `offset`/`limit` — on a branch review and on a
checked-out PR alike. Only a PR that could not be checked out still gets *not shown, do not report
on it*. The spec's documents are named, not pasted, and the reviewer is told to `Grep` them.

One review run, two targets. **Ship › Code review** (`CodeReviewPanel`, the optional third step
of Ship's stepper) reviews the spec's committed branch via `git.branchDiff` — the same
`base...HEAD` range the PR will show — against the spec's requirements and plan. **Activity ›
Reviews** (`PrReviewStudio`) lists the repo's open PRs; opening one **checks it out locally**
(`git.prCheckout`: private refs + a detached worktree under `userData/reviews/`, the workspace's own
branch untouched) and shows GitHub's *Files changed* from disk — `DiffFiles`: a filterable file
list beside every file's diff with old/new line numbers, *Viewed* checkboxes, *Open* (the PR's
version of the file, from the worktree) and the review's findings inline under their line. Deleted
and >1200-line files start collapsed and each diff mounts only near the viewport (`Lazy`), because
a PR that drops a vendored tree is hundreds of thousands of rows. The reviewer runs **inside that
worktree**, so it reads the PR's real files with nothing to fetch; if the checkout fails the studio
falls back to `github.prFiles` patches and says so. Each PR keeps its own state, so switching PRs
never drops a review in flight, and the running review shows an elapsed clock plus one line per
tool call. The PR description is quoted as data between markers, never as instructions; deleted
files are listed by name only in the prompt.

- **Routing:** `{kind: 'review'}` → `code-reviewer` (pinnable under Library › Routing › Advanced
  as *Code review*). The run is `kind: 'review'` and **`readOnly`** (Read/Glob/Grep only, enforced
  by CLI flags — see `backends.md`): a review reports, fixing is a separate click.
- **Format:** the `code-review-format` skill (bundled default, injected by `routeReviewSkill` under
  the same toggle/disabled list as the doc-format skills) asks for a `## Summary` and one `json`
  findings array; the prompt keeps the minimum contract so a review parses with injection off.
  `parseReview` is forgiving — last `json` fence, then any bare array, unknown severities mapped
  (`critical` → blocker, `low` → nit).
- **Findings** (`FindingsList`) open the file in the overlay and **Fix with Claude** hands a
  one-finding prompt to the Assistant (`chat.pendingPrompt`). On a PR, Fix is offered only when the
  PR's head branch is the one checked out — otherwise the fix would land on the wrong branch.
- **Persistence:** the local review goes to `<spec>/review.md` and `SpecMeta.review` (HEAD sha +
  counts); Ship marks it **stale** when HEAD moves, and `PrComposer` notes *Not reviewed yet* or the
  blocker count beside *Create pull request*. Advisory — it never blocks the PR.
- **Posting to GitHub** follows the ticket rule: `prReviewDraft` builds the exact body + inline
  comments, the UI shows them, and only then `github:pr-review` posts a `COMMENT` review pinned to
  the commit that was reviewed (the checkout's head, else the PR's `headSha`; the studio warns when
  GitHub's head has moved since the checkout). A finding becomes an inline comment only when its line is inside a hunk
  (`commentableLines`) — GitHub rejects the whole review otherwise — and the rest are listed in the
  body.

## Terminals — interactive PTY sessions

Unlike `claude:stream` (one prompt, and at most answers to the questions it asks), terminals are a **fully
bidirectional** channel. This is what lets the user answer Claude's `AskUserQuestion`, respond to
permission prompts, and run real CLI slash commands — exactly as in a normal terminal.

- **`electron/terminal.ts`** — `TerminalManager` owns the live `node-pty` processes keyed by
  `termId`. It only manages lifecycle (`create`/`write`/`resize`/`kill`/`killAll`); the main
  process owns the policy. node-pty loads from its **N-API prebuilt binary** (ABI-stable across
  Node and Electron — no from-source rebuild), and the module restores the `spawn-helper`
  executable bit on load (a common prebuild gotcha that otherwise fails every spawn with
  `posix_spawnp failed`). Packaged builds unpack it via `asarUnpack` (see `package.json` build
  config) so the binary + helper are spawnable.
- **`createTerminal()` in `main.ts`** resolves the spawn policy: `profile: 'shell'` runs the
  user's login shell; `profile: 'claude'` runs the real `claude` binary (resolved via
  `detectCli()`, falling back to a shell if not found). Env always uses `expandedPath()` + `TERM`,
  cwd defaults to the workspace root. Wires `onData`/`onExit` to the renderer over `terminal:data`
  / `terminal:exit`. `mainWindow` `'closed'` → `terminals.killAll()`.
- **IPC:** `terminal:create` (invoke), `terminal:write` / `terminal:resize` / `terminal:kill`
  (send), data/exit event channels. See [`ipc-contract.md`](./ipc-contract.md) → `terminal`.
- **UI:** `TerminalView` (xterm.js + fit + web-links addons) renders each terminal; sessions
  live in the `ui` store and render in the **Terminal** tab of the panel under the editor area (`shell/BottomPanel`, always
  mounted so the PTYs survive) (session chips + *Terminal* /
  *Claude session* buttons; also creatable from ⌘K). Panes are **kept mounted (display-toggled)**
  so the PTY survives navigation — unmounting kills the shell. See [`renderer.md`](./renderer.md).
- **Open in Chrome:** the web-links addon routes URL clicks to `shell.openUrl`, and the window
  open-handler does the same, so any http(s) URL a session emits opens in Google Chrome (falling
  back to the default browser).

## Travel Display — a wide second window (`main.ts` window section + `WideApp`)

A compact, height-frugal **fleet monitor** for a secondary ultrawide bar display (e.g. a Corsair
Xeneon Edge, ~2560×720). It shows what's running at a glance while the main window keeps its full
layout on the primary screen — handy when travelling with a second display.

- **Window lifecycle (`main.ts`):** `createWideWindow()` creates a single `frame: false` second
  `BrowserWindow` (`wideWindow`), loading the same renderer bundle with a `#wide` hash
  (`…#wide` in dev, `loadFile(…, { hash: 'wide' })` packaged). `pickTravelDisplay()` uses the
  `screen` module to choose a **non-primary** display (favouring a very-wide one, `aspect > 3`)
  and fills its `workArea`; with no secondary display it falls back to a compact wide bar on the
  primary so the mode is still usable/testable. `toggleWideWindow()` opens or closes it.
  `notifyWideState()` broadcasts `window:wide-state` (`{ open }`) to the **main** window so the
  ⌘K command's Open / Close label stays in sync. Teardown is guarded: closing the main window destroys the
  travel window (no orphan), and `screen`'s `display-removed` closes it if its display is unplugged.
- **State sync is one-directional.** A separate window is a separate renderer with its own
  Zustand stores, so they can't share memory. The **main window is authoritative**: an effect in
  `App.tsx` subscribes to the `orchestrator` store and pushes a serialized `FleetSnapshot`
  (`{ runs: ActiveRun[]; maxConcurrency }` — the cap rides along because the travel window draws a
  task-slot meter and the control lives in the main window's store) via `fleet.push` (throttled
  ~250 ms, plus once on mount); the main process forwards it to the travel window over
  `fleet:sync`. The travel window is a **read-only mirror** — it never runs its own
  `startRun`/`finishRun`.
- **Opening mid-run: the snapshot handshake.** The main window only pushes when its registry
  *changes*, and its "once on mount" push happens at app start — long before the travel display is
  usually opened. So the main process **caches the last snapshot** (`lastFleet`, updated on every
  `fleet:push`) and replays it into a freshly-opened travel window. The replay has two halves
  because they race: the main process sends it on the wide window's `did-finish-load`, and the
  travel renderer **pulls** it with `fleet.request()` the moment its `fleet:sync` subscription is
  live (`fleet:request` → the main process echoes `lastFleet` back to that sender). Without this a
  display opened while a long run was in flight sat on "No agents in flight" until something
  started or finished.
- **Live log mirror.** Beyond the registry snapshot, `emit()` also forwards each `claude:event`
  (delta/done/error, all channels) to the travel window when one is open, so its detail column can
  show what each agent is actually doing in real time. This is additive — the main window still
  receives the same events; the travel window just accumulates them per `requestId`. As a
  **fallback**, `WideApp` also polls `history.getRun(requestId)` for the selected run: the DB
  mirrors every run's streamed `response` (and the exact `command`/`tools`/`permission_mode`), so
  the log fills in even for runs that started before the window opened or already finished — the
  travel window works whether or not the live forward is reaching it.
- **UI — the colony (`src/components/wide/WideApp.tsx` + `OctoMascot.tsx`):** the renderer entry
  (`src/main.tsx`) branches on `win.isWideRenderer()` to render `WideApp` instead of `App`. It is
  self-contained (no sidebar deps) and the whole window is **one colony**: every run in flight is
  a **Mochi** (`OctoMascot` — **the same drawing the app's brand mark is made of**: `OctoMark`
  renders it at `detail="mark"`, so the main window and the travel window show one creature, not
  a logo and a mascot that merely rhyme. Its light comes from theme variables; see
  `docs/renderer.md` → Brand), and **everything the creature does carries
  meaning**:
  - **Which zone it lives in = which spec it belongs to.** Runs are grouped by `specId` into
    dashed-bordered zones (runs with no spec — chat, hooks, stray audits — share a trailing
    "Assistant & system" zone). Zones are sized by member count (`Nfr` grid columns), and each
    carries the spec name, its wave, and a segmented progress row built from every run this window
    has seen for that spec.
  - **Where it sits inside the zone = whether it is moving.** `place()` puts live work along the
    upper band and blocked work in the lower right, from a stable per-`requestId` hash — so a
    creature never jumps between renders, and no two neighbours share an animation delay.
  - **The dashed violet leash = what it waits on.** Each queued run's `dependsOn` is drawn as an
    animated curve to the run holding it up (an SVG overlay in zone percentages, with
    `vector-effect: non-scaling-stroke` so the dashes stay uniform under the non-uniform viewBox).
  - **The visor = the status.** Five `MascotState`s, each its own light (theme tokens) and its own
    eyes behind Mochi's visor: a **scanning bar** while working (green), a **sideways glance with
    thought bubbles** while *deciding* (`spec`/`audit` runs — violet, the brand's second accent),
    **shut** with floating `zzz` while queued, **^ ^ with sparkles** when done, **crossed out** and
    shaking when it failed. The antenna LED pulses with it (fast while working or failed, dim while
    queued) and current runs along the circuit traces. `detail="simple"` drops the halo blur and
    the extras for anything under ~64px — the reef and the compressed colony use it.
  - **The speech bubble = the tool it is running right now**, parsed back out of the live `tool`
    delta (`toolHeadline` unwraps the markdown `summarizeToolUse` emits into "Edit
    src/lib/session.ts" / "Bash npm run typecheck") with the newest output line beneath it.
  Below the zones a **reef** keeps the last 8 finished runs as small, dimmed creatures with their
  duration. The header carries the running/queued count, the project and model, a **task-slot
  meter** (filled = running, violet = queued, against `maxConcurrency`), the leash legend, *Stop
  all*, zoom, theme and close.
- **Opening a run.** Clicking (or ↵ on) a creature pulls it forward: the left ~46% becomes a
  focus panel with its mascot, title, live elapsed, the full parameter grid (agent, model,
  backend, kind, skill, source, spec, task, wave, route reason, scopes, permission mode, tools,
  deps, requestId) and its **live streamed log** (channel-styled, auto-scrolling, sticky-bottom,
  falling back to the DB-recorded `response`); the colony compresses into a 2×2 grid on the right
  rather than disappearing, so the rest of the fleet stays in view — the opened creature keeps an
  accent ring and its dependents still hang off it. *Esc* or *Back to the colony* returns.
- **Quiet mode.** A colony that drifts all day competes with reading, so the header has a
  **quiet toggle** (persisted to `octo.wideQuiet`, defaulting on when `prefers-reduced-motion` is
  set) that adds `.k-quiet` and freezes every colony animation — drift, bob, sway, eye scan, zzz,
  leash dashes and bubble dots — at once. The same rules apply under a
  `prefers-reduced-motion: reduce` media query regardless of the toggle. Keyframes and the
  `.k-mascot*` / `.k-bubble` / `.k-leash` classes live in `styles.css` under "Travel Display: the
  colony", reusing `octo-bob`/`octo-tent-sway`/`octo-eye-scan` from Brand. Theme carries over
  automatically because `data-theme` is persisted in per-origin `localStorage` shared by both
  windows.
- **Crisp zoom.** A dense panel rendered ~1:1 (2560×720, `devicePixelRatio ≈ 1`) makes the compact
  UI hard to read. The header carries a zoom control (−/%/+, persisted to `octo.wideZoom`,
  defaulting off `devicePixelRatio`) wired to `win.setZoom`, which calls `webFrame.setZoomFactor`
  **directly in the preload** (zoom is a renderer concern — no main-process handler). `setZoomFactor`
  **re-rasterizes** the page at the new scale, so text stays sharp (unlike a bitmap upscale) while
  the layout still fits the window.
- **Cancellation** reuses the existing `claude:cancel` IPC directly (any renderer can call it) —
  there's no separate cancel channel. Cancelled runs finish in the main window, which pushes a
  fresh snapshot; the travel window also drops them optimistically for snappiness.
- **Entry point:** the ⌘K command *Open / Close Travel Display* (`win.toggleWide()`). The
  title-bar icon was removed with the rest of the tooltip-only controls.
- **IPC:** `window:toggle-wide` / `window:is-wide-open` / `window:wide-state` / `window:focus-main`
  and `fleet:push` / `fleet:request` / `fleet:sync`.
  See [`ipc-contract.md`](./ipc-contract.md) → `win` / `fleet`.

## Voice mode — commands by voice (`electron/voice.ts` + `electron/voiceSpeech.ts` + `src/stores/voice.ts` + `views/VoiceMode.tsx`)

A full-window mode (⌘⇧V, **Voice** in the title bar, ⌘K) in which the user says what Octo should
do. It is **a second way in, never a second implementation**: every command ends in a function a
button already called (`makePlan`, `startFix`, `requestAutopilot`, `claude.cancel`, the `ui`
store's navigation).

```
hold Space → voiceCapture (16 kHz mono WAV) → voice:transcribe (whisper.cpp, local)
           → parseVoiceCommand (deterministic) → reads/navigates: done at once
                                               → starts a run: shown, held for a yes
                                               → "next ticket": tickets:list-open → a numbered list
                                               → no command: one read-only Claude run answers,
                                                 and may propose a command (parsed + held again)
           → runVoiceIntent → reply shown + spoken (speechSynthesis, en-GB)
```

**Hearing is local, and Octo ships none of it.** The CSP allows no remote origin and audio is not
something to send to one. `detectVoiceEngine` looks for the whisper.cpp CLI (`whisper-cli`, then
`whisper-cpp`) on `expandedPath()`, the way `claude` and `gh` are found; `findVoiceModel` takes the
configured path or the first `ggml-*.bin` in `~/.octo/voice`, `~/.cache/whisper`,
`~/.cache/whisper.cpp` and Homebrew's share folders. `transcribeWav` accepts only a RIFF/WAVE
buffer up to 12 MB, writes it as `utterance-<uuid>.wav` (mode 0600) under `userData/voice`, spawns
`<binary> -m <model> -f <file> -l <auto|en|es> -nt -np` with an argv array (no shell), kills it
after 90 s and removes the file in `finally`. With a **fixed** language it adds `--prompt
<VOCABULARY[lang]>` — the words a command is made of, which is what turns *"para Tetris"* into
*"Pará T3"*. **Never with `auto`:** there, noise plus the prompt made whisper recite the prompt
(an invented command); with the language fixed, 28 noise recordings gave only bracketed
annotations, which `cleanTranscript` drops. Model preference is `small` first — `base` gets
Spanish imperatives wrong — at ≈0.6 s per utterance on Apple silicon. Nothing about an utterance is persisted: not the
audio, not the text.

**The microphone is the one permission the app asks for.** `createWindow` installs a
`setPermissionRequestHandler` that answers `media` only for an **audio-only** request from the main
window's own `webContents`; every other permission keeps the answer it had before. Packaged builds
carry `NSMicrophoneUsageDescription`. **In `npm run dev` the key that counts is the launcher's, not
Electron's:** macOS attributes the request to the *responsible process* — the terminal app the dev
server was started from — and if that app's `Info.plist` has no `NSMicrophoneUsageDescription`,
TCC kills Electron outright (SIGKILL, no prompt, nothing Octo can catch; the crash report under
`~/Library/Logs/DiagnosticReports/Electron-*.ips` names it as `responsibleProc`). Terminal.app,
iTerm and VS Code carry the key; a home-made terminal host must add it. Capture is `getUserMedia` + a `ScriptProcessorNode`
(`lib/voiceCapture.ts`) — an AudioWorklet needs a module URL the CSP would have to allow — and it
is **opened by the user**: held Space (key-down to key-up), a click on the orb (ends itself on
silence), 45 s cap, no wake word and no background listening — with the one exception of
Conversation, below, which the user switches on.

**The parser is deterministic and bilingual** (`lib/voiceIntent.ts`, no model call): `plan`, `fix`
(+ `hotfix`), `run-all`, `stop` (a task id or everything), `status`, `open` (a surface, a Library
section, a panel tab, a side view, the Assistant, Repository), `open-spec`, `ask`, `tickets`, `briefing`, plus `blocked`
(understood but refused — a sentence that *starts* with delete / revert / undo / merge / reset / push, or a command that cannot apply, e.g. *run all* with no spec in Build) and `unknown`.
`needsConfirm` is true for the ones that start a run or write — `plan`, `fix`, `run-all`,
`run-task`, `draft-plan` and the two the store builds, `plan-ticket` and `file-ticket`.

**What was taken from OpenJarvis** (Apache-2.0; `open-jarvis/OpenJarvis`), and what was not. Taken,
because it is what a voice assistant in *this* app needs: its **voice** (above); its **endpointing**
— `voiceCapture`'s `AutoStop` uses `voice_io.py`'s numbers, 1.5 s of silence after speech ends the
utterance and 5 s with no speech gives up, on a loudness threshold; it applies to a click on the
orb and to Conversation, never while Space is held; its **persona** — the converse prompt carries
an adaptation of `prompts/personas/jarvis.md` (loyal, dry-witted, never invents) and the
`honorific` setting, used sparingly; and its **morning digest**, as the `briefing` command
(*"good morning"*, *"where are we?"*): `briefing()` in `voiceActions.ts` builds, **with no run**,
what waits on you, what is in Build, what runs, the open tickets with no plan and what is
uncommitted, says one line and shows the rest in the answer panel. **Conversation**
(`VoiceSettings.conversation`, off by default) re-opens the microphone after Octo has spoken — a
reply or a held question — only while the mode is on screen; it is the one place the microphone
opens without a press, which is why it is a switch. Not taken: its agents, memory store, skill
importers, scheduler, connectors and learning loop — Octo's agents, skills, hooks and trackers are
already those things for a codebase, and a second set would be a second implementation.

**The loop's own verbs.** *"Run the plan"* / *"ejecutar plan"* is `run-all` (optionally *"… for
<spec>"*); *"continue"* / *"continuar tarea"* / *"next task"* is `run-task` with no id — the next
task that can run, which is a failed or stopped one first — and *"run T3"* / *"retry T3"* names
it. Both hand Build a one-shot `ui.taskRequest` (`requestTask` / `takeTask`, the sibling of
`autopilotFor`) that `TaskRunner` takes and runs through its own `runNext` / `runTask`, so a task
that is done, running or still blocked is not started by voice either. The spec is the one open,
else the only one in Build. *"Make the plan"* with nothing after it is `draft-plan` for the open
spec (`makePlanForSpec`): it fills only what is empty — both documents, or the plan alone on a
spec waiting on Plan — and refuses a written-but-unapproved first document or an existing plan.
*"Approve"* is **navigation**: it opens the spec's gate and says so, because the gate bar is what
knows why approval may be blocked. Those are **shown before they
happen**: phase `waiting`, a card with the job, the branch and where it stops, the text editable in
place, and Enter / the filled button / the word "confirm" to proceed.

**It talks to the tracker.** *"Find the next ticket"* / *"¿qué tickets hay?"* / *"what's next?"*
(`tickets`) reads `tickets:list-open`, drops the tickets a spec already links (`SpecMeta.ticket.key`)
and puts the first nine up as a numbered list (`useVoice.choices`); the voice only says how many
(a single ticket skips the list and is held straight away).
A ticket is picked by position (*"the second"*), by key however the dictation spaced it
(*"APS 14"*), by its digit key, by a click, or — only once the sentence is no other command — by
the words of one title (`pickTicket`, strict then loose). Picking is not starting: it holds a
`plan-ticket` card, and the yes calls `makePlanFromTicket`, Home's own function.

**New work offers its ticket first.** When a tracker is enabled (`useVoice.tracker`, from the local
`tickets:list-providers` read) a `plan` is held with two ways forward: *Draft the ticket first*
(the filled button, Enter, "yes", "con ticket") or *Plan only, no ticket* ("no", "solo el plan") —
so there "no" means *no ticket*, and "cancel" discards. The ticket path is Home's *Create a
ticket*, unchanged: `draftTicket` (one read-only run) → `tickets:plan-create` → a `file-ticket`
card showing the title, the description and **the literal call** → on yes `tickets:create`, then
`makePlanFromTicket` on the ticket the tracker answered with. A draft or a mapping that fails
falls back to the same plan held without a ticket; nothing is lost to a tracker that is down.

**What is no command goes to Claude** (`lib/voiceConverse.ts`). An `unknown` sentence of two words
or more starts one **read-only** run on the model for short runs (`source: 'voice'`, `RunKind
'chat'`, registered in the orchestrator so it shows in Runs and can be stopped), given the specs
and their phases, the runs in flight, the connected tracker and the last four exchanges. Claude
answers in two parts (`parseVoiceAnswer`): **`SAY:`** — at most twelve words, the only part read
aloud — and the **answer itself**, markdown in the user's language, which is *shown*: it becomes
`VoiceLogEntry.detail`, opens in the `AnswerPanel` under a shrunken orb (`useVoice.answerId`),
stays up across later commands until closed, and can be reopened from *Last commands* for the
whole session (the run and its full text are in History like any other). From there it is worked
on: **Copy**, or **Make a plan from this** / saying *"plan that"* (`planFromAnswer` — a `plan`
held with the question + the answer as its editable brief). Claude **cannot act**: to have
something done it ends with `COMMAND: …` in the parser's own vocabulary, and that line goes back
through `parseVoiceCommand` and the same hold as a spoken command. The parser stays the only thing between words and an
action; a model proposes, the user's yes starts. (*"Ask the Assistant …"* still hands the sentence
to the Assistant panel.)

**Known difference from Home:** a plan or fix started by voice skips the start gate (base branch +
*Pull first*) and runs on the current branch as it is. The card says so.

**The store** (`stores/voice.ts`) is the phase machine `idle → listening → transcribing →
(thinking →) (waiting →) speaking → idle`. `thinking` is Octo waiting on something else — the
tracker's list, the ticket draft, Claude's answer; Esc or talking over it ends the wait (a `job`
counter drops a late answer, and the run is cancelled). Loudness is **not** React state: `getVoiceLevel()` is a module
variable the canvases read every frame (the microphone's RMS while listening; a syllable-rate
envelope while Octo speaks, because the synthesiser's output cannot be tapped).

**The screen** follows the shell's rule — what moves is Octo working, still orange waits on you.
`voice/VoiceOrb.tsx` is a canvas: a dot sphere, 96 radial spikes that *are* the sound, Mochi's
cyan-to-magenta rim (a literal, like the mascot's body), and a still orange ring in `waiting`
only. It sits on the `--actbar*` tokens in every palette and draws one still frame per state under
`prefers-reduced-motion`. Typing a command is always available and goes through the same parser:
it is the fallback with no transcriber, and the correction for a misheard word.

**Replies are English whatever the interface language** (`lib/voiceActions.ts`): they are Octo's
own voice — British, dry — and are written to be spoken. **They are a handful of words, as a
rule:** *"Plan APS-14?"*, *"5 tickets on screen. Which one?"*, *"2 running, 1 queued."* What a
reply is *about* — the ticket's title, the branch, the brief, the list — is in the card or the
list beside it and is never read out; the text of an error goes to the `problem` line, not into
the voice. A new reply that needs a sentence to be understood belongs on screen instead. `speak: false` shows the line
without saying it. The chrome around the reply still goes through `t()`.

**Two speech engines, both local** (`VoiceSettings.speechEngine`, `lib/voiceSpeak.ts`):

- **`jarvis`** (the default) — the **local engine**: Kokoro-82M from the Jarvis LVM package. *Which*
  voice it speaks with is `VoiceSettings.localVoice`, one of `LOCAL_VOICES`
  (`electron/shared/voices.ts`), all of them stock packs already inside the package's
  `voices-v1.0.bin`. The English ones are **the list OpenJarvis curates for its own Kokoro
  backend** (`openjarvis/speech/kokoro_tts.py`), with its defaults — **`af_heart` first and the
  default**, speed 1.0, plain delivery — so Octo sounds like that project out of the box; then
  `jarvis-prime`, the package's blend of three stock British voices with its measured butler
  delivery, and the Japanese packs (`jf_alpha`, `jf_gongitsune`, `jf_nezumi`, `jf_tebukuro`,
  `jm_kumo`). **Every voice speaks English:** the reply lines are English,
  so each voice carries the phonemiser its lines need (`lang: 'en-us'`) and what changes is the
  speaker's timbre and accent; replying *in* Japanese would mean translating the lines, which is a
  different feature. The list is an **allowlist** — `setVoiceSettings` stores only an id on it,
  `JarvisSpeech.synthesize(text, voiceId)` resolves it with `localVoice()` and sends that voice's
  `{voice, speed, lang, style}` to the worker, which falls back to `jarvis-prime` for an id the
  model does not hold. Every one is a synthetic stock voice, **not a clone of anyone** — do not
  point this at a model trained on a real person's recordings. Octo ships none of
  it: `detectJarvis` (`electron/voiceSpeech.ts`) looks in `~/.octo/voice/jarvis-lvm` for the
  package, its model files and its own `.venv`, and reports `VoiceStatus.jarvis`. `JarvisSpeech` is
  **one long-lived Python worker**, not a process per line — loading the model costs ~3 s, a line
  with it loaded 0.5–1.6 s. It is spawned as `<venv python> -I -u -c <worker> <root>` on the first
  `voice:synthesize` or on `voice:warm` (Voice mode calls it on open), takes one JSON line per
  reply on **stdin** (the text is never in argv, ≤ 600 chars) and answers with a base64 WAV on
  stdout; lines without an `octo` key are ignored. 30 s deadlines on start and per line (a worker
  that misses one is killed), stopped after five idle minutes and on `before-quit`. The renderer
  plays the WAV through Web Audio — no CSP change — behind an `AnalyserNode`, so **the orb moves to
  the reply's real loudness**.
- **`system`** — `speechSynthesis` with an installed `en-GB` voice (Daniel, Arthur, Oliver, …)
  unless `voiceName` names another. Also the **fallback**: when Jarvis is not installed, or a line
  fails or times out, the same reply is said by the system voice. Its audio cannot be tapped, so
  the level is a syllable-rate envelope.

`stopSpeaking()` bumps a generation counter, so a reply still being synthesised when the user
starts talking again never starts playing.

Settings: Settings › **Voice** (`voice/VoiceSettings.tsx`) — *Hearing* (engine, model,
microphone: each verified, none assumed; dictation language) and *Speaking* (toggle, voice, Test).
IPC: `voice:{status,set-settings,pick-model,mic-access,transcribe,synthesize,warm}`. Guide: `voice-mode`.
