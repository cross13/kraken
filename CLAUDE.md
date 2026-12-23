# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Octo is an Electron desktop app for running the Spec-Driven Development (SDD) loop:
requirements → plan → build (tasks + execution). It drives Claude through one of two
interchangeable backends — the user's **local Claude CLI** (default) or the **Anthropic
API SDK** — selected at runtime in Settings. Specs are plain markdown on disk; agents and
skills are read from the standard Claude Code locations (`.claude/agents`, `.claude/skills`,
plus `~/.claude/`), so the user's existing Claude Code setup loads automatically.

## Documentation — ALWAYS keep it updated

Developer docs live in **`docs/`** (`docs/README.md` is the index). They are the reference for
updating an existing module or creating a new one. **This is a hard rule, not a suggestion:**

> Whenever you change architecture, the IPC contract, the data model, a subsystem's behavior, or
> add/remove a module, **update the matching `docs/*.md` file in the same change** — before
> declaring the work done. Treat the docs as part of the definition of "done", exactly like
> `npm run typecheck`. An out-of-date doc is a bug.

Which doc maps to what (full table in `docs/adding-a-feature.md` → "Update the docs"):
`architecture.md` (layers/flow), `ipc-contract.md` (handlers/namespaces),
`data-model.md` (persisted shapes), `backends.md` (Claude invocation),
`renderer.md` (stores/components/routing/skills), `subsystems.md` (hooks/steering/orchestration/
git/agents-skills). New subsystem → add a section to `subsystems.md` and a row to `docs/README.md`.
Keep this `CLAUDE.md` in sync too when the high-level picture changes.

## Commands

```bash
npm run dev          # electron-vite dev server + Electron with HMR (renderer on port 5847, strict)
npm run build        # production build into out/
npm run start        # preview the production build
npm run typecheck    # runs BOTH typecheck:node and typecheck:web — use this before declaring done
npm run routes       # per-task agent routing table; `-- --check` fails on a wrong pick
npm run hashes       # SHIPPED_DEFAULT_HASHES for the current bundled bodies; `-- --check` in CI
npm run guides       # the user guides index; `-- --check` fails on a missing translation / bad goto
npm run package:mac  # build + electron-builder --mac --dir
```

**Driving the app from a script?** Set `OCTO_USER_DATA=<dir>` first. `main.ts` hard-sets
`userData`, so Chromium's `--user-data-dir` does NOT isolate a run: without the variable a driver
reads and writes the real history DB, settings and last-workspace.

There is **no test runner and no linter** configured. `npm run typecheck` is the only
automated gate for the code; always run it after edits. Three invariants it cannot see have their
own scripts, and all should pass before declaring done: **`npm run routes -- --check`** (a stray
word in an agent's `description` silently hijacks every task run),
**`npm run hashes -- --check`** (an unlisted default body never reaches a cloned workspace), and
**`npm run guides -- --check`** (a guide missing in one language or pointing at a renamed screen).

Two separate TypeScript projects compile independently:
- `tsconfig.node.json` → `electron/**` (main + preload + shared), Node types only.
- `tsconfig.web.json` → `src/**` plus `electron/preload.ts`, `electron/shared/**` and `guides/**/*.ts`, DOM types.
- Path alias `@/*` → `src/*` (renderer only).

## Architecture

Three Electron layers; data crosses between them **only** through the typed IPC bridge.

### Main process — `electron/main.ts` (~1300 lines, the core)
Owns all filesystem, spec, agent/skill, settings, git, history, and Claude-streaming logic.
Everything is registered in `registerIpc()`. Key responsibilities living here:
- **Spec lifecycle** — `createSpec`/`readSpec`/`writeSpecFile`/`advanceSpec` plus the
  markdown `*Template` functions. A spec is a directory under `.octo/specs/<id>/`
  containing `spec.json` (phase + metadata) and the phase markdown files. `advanceSpec`
  walks the fixed order `requirements → plan → build → done` and lazily creates the next
  phase's file if missing. **Documents start empty** — a `<placeholder>` skeleton reads as
  content, hides whether anything has been authored, and is the first thing a draft has to
  delete; the shape lives in the drafting prompts and the `spec-*-format` skills instead. Only
  `tasksTemplate` survives, as the fallback when a spec is advanced without a usable `## Tasks`.
- **Backend dispatch** — `streamClaude` records a run row, then forks to `streamViaCli`
  or `streamViaApi` based on the `backend` setting. Both emit identical `claude:event`
  IPC messages (`delta` / `done` / `error`) via the shared `emit()`, which also mirrors
  output into SQLite.
- **CLI integration** — `streamViaCli` flattens system + message history into one prompt
  and spawns `claude -p --output-format stream-json --verbose --permission-mode ... --allowedTools ...`
  plus `--tools` (the same list), `--disable-slash-commands` and — unless the `runMcp` setting is
  on — `--strict-mcp-config`: a run loads only what it can use (≈10k fixed tokens instead of ≈30k).
  The CLI reads `CLAUDE.md` itself, so steering does not inject it on this backend. Each run's
  tokens, cost and peak context are recorded on its `runs` row (`updateRunUsage`) and drawn in
  Activity › Analytics (*Context used per task*). Chat turns of one thread continue one CLI
  session (`--resume`, keyed by `payload.conversation`) instead of re-sending the history. **Prompts
  point, they do not paste:** a task run gets `taskBrief` (its criteria, its plan lines, outlines
  with line numbers) rather than the three documents, a review gets a bounded patch plus line
  ranges, a wave hook gets the files its wave wrote. Short one-shot runs (summary, PR description,
  ticket draft, open questions) use the *model for short runs* (`haiku` by default).
  The subprocess `cwd` is the workspace so Claude sees the user's code and `CLAUDE.md`.
  `expandedPath()` augments PATH (`~/.claude/local/`, `/opt/homebrew/bin`, etc.) because
  Electron's inherited PATH is too narrow to find the binary. Active children are tracked
  in `activeStreams` for cancellation.
- **API integration** — `streamViaApi` uses `@anthropic-ai/sdk` `messages.stream()`.
- **Secrets** — the API key is encrypted with Electron `safeStorage` (OS keychain) and
  persisted via `electron-store`; never stored in plaintext.
- **Default library** — the content lives in **`electron/defaultLibrary.ts`** (dependency-free,
  so `npm run hashes` can import it with Node's TS stripping); `seedDefaultAgents`/`Skills`/
  `Steering`/`Hooks` write it into `.claude/` and `.octo/` (*Install or update Octo's defaults* in the UI). It ships
  12 agents, 7 skills, 3 steering scaffolds and 3 hooks. Seeding is an **upgrade**, not just a
  first install: `seedDefaultFile` (`electron/seedDefaults.ts`) rewrites a default the user never
  edited — recognised via the `seededDefaults` hash ledger plus the bundled
  `SHIPPED_DEFAULT_HASHES` — and leaves any edited file untouched, returning a `SeedReport`
  (`created`/`upgraded`/`kept`). **The hash constant is not optional bookkeeping:** the ledger is
  keyed by absolute path on one machine, so for a cloned repo that constant is the only thing that
  can tell a default from an edit. Run `npm run hashes` after changing any body;
  `npm run hashes -- --check` fails when one is missing. `workspace:seed-upgrade` runs the same
  seeders with `upgradeOnly` on workspace open — it updates an existing library but never installs
  one unasked — guarded by `LIBRARY_VERSION` / `seededLibraryVersion` so the usual open costs
  nothing.

### Preload — `electron/preload.ts`
Context-isolated bridge. Exposes a single typed object on `window.octo` (namespaced:
`workspace`, `specs`, `data`, `skills`, `agents`, `context`, `fs`, `settings`, `cli`, `git`,
`history`, `claude`, `voice`).
`OctoApi` (its `typeof`) is the contract the renderer types against. **When you add or
change an IPC handler in `main.ts`, you must update the matching method here**, or the
renderer can't reach it. Streaming is fire-and-forget: `claude.stream(payload)` sends, and
results arrive through `claude.onEvent(handler)`.

### Renderer — `src/` (React 19 + Tailwind + Zustand)
- **State** lives in Zustand stores (`src/stores/`): `workspace` (root path, specs,
  agents, skills), `chat` (message list, streaming state, selected agent, `pendingPrompt`
  handoff), `ui` (surface + side view + editor tabs + overlay + terminals), `git` (branch + the
  files that differ from HEAD — one source for every badge and decoration), `orchestrator` (global run
  registry), `models` (planning model + **discovered** model list), `moduleConfig` (routing
  pins/skill toggles), `syntax`, and `theme` (active palette). Components subscribe to these —
  there is no other global state.
- **Models are discovered, not hardcoded.** `models:list` merges the Anthropic Models API (only
  when an API key is stored; called over raw `fetch` because the pinned SDK predates
  `client.models`) with the ids named in the local Claude Code config, falling back to a bundled
  catalog. Each entry carries a `ModelOrigin` (`api` / `cli-config` / `catalog`) and Settings
  shows it, so the UI never implies availability it hasn't verified. There is deliberately **no
  per-model CLI probe** — the CLI only validates `--model` by starting a real billable run. See
  `docs/backends.md` → Model discovery.
- **Space is a design constraint.** Surfaces use the window instead of parking content in a fixed
  centred column. Three fluid containers in `styles.css` — `.k-wide` (dashboards/lists/settings,
  ≤ `--k-wide-max`), `.k-read` (long-form markdown, bounded by 78ch reading measure), `.k-full`
  (code/diff, edge-to-edge) — plus `.k-cards` (auto-fitting card grid), `.k-split`
  (primary + collapsing aside), and `.k-listpane` (viewport-scaled master pane). **Never add a new
  `max-w-[NNNpx] mx-auto`;** pick a container. Wide content scrolls inside its own container so a
  surface never scrolls horizontally. See `docs/renderer.md` → Layout & space.
- **Theming** is variable-driven: every Tailwind colour is `rgb(var(--x) / <alpha-value>)`,
  with six palettes (Brasa [default] and Brasa dark — the IDE-shell palettes: ink to act, paper to
  work, ONE orange accent for what waits on you, so `accent` is ink and `agent` is the orange —
  plus Signal, Abyss, Bioluminescent, Daylight) selected by `<html data-theme>`
  (see `docs/renderer.md` → Theming). Two token groups are defined for every theme: `--actbar*`
  (the activity bar's ground) and `--diff-*` (GitHub's green/red, full colours, never the accent); a third, `--ctx-*`, gives each kind of
  context in Activity › Context its own hue and follows only the light/dark side. `--accent-fg` is themeable; fonts are Hanken Grotesk (body) /
  Space Grotesk (`font-display`, headings only) / JetBrains Mono — the Brasa palettes swap the
  first two for Inter —, all **bundled** via
  `@fontsource-variable/*` (no CDN — the CSP allows no remote origin) with the stacks defined once
  as `--font-sans` / `--font-display` / `--font-mono`. Markdown code and the spec editor take their
  syntax colours from the theme tokens; only the file viewer uses the selectable `--syn-*` palette. The visual language is **frame + floating
  panels** (Kiro-style): `--rail` is the near-black app frame, surfaces float on it as rounded
  panels with a hairline ring; greys are neutral and the purple lives only in the accent.
- **The brand mark *is* the mascot.** There is one drawing in the app — **Mochi**, the cyberpunk
  daifuku shared with the sibling `cross` project (`cross/Sources/CrossKit/Mascot.swift`, ported to
  SVG in `wide/OctoMascot.tsx`) — at three levels of detail: `full` (≥64px), `simple` (40–64px) and
  `mark` (14–26px). **`components/OctoMark.tsx`** wraps the `mark` level and is the mark
  everywhere in the main window (nav rail, Assistant, spec flow, task runner, runs header, Home's
  hero, `OctoLoader`, the boot splash); it defaults to the colony's `work` face and takes
  `state` where it stands for a **run** rather than for the app, `animated={false}` (→ `.k-still`)
  where it should hold completely still. There is no separate logo component — the old `OctoLogo`
  was removed. Size it with a **width class only**. The app icon (`resources/icon.svg`, rasterised
  by `npm run icon`) is now the **same creature**, inverted onto a green Signal tile — at 32px in a
  dock a dark tile with a thin rim disappears, so the icon is the palette's primary-button
  treatment. Its rounded corner is the one exception to Signal's radius 0: that silhouette is
  imposed by macOS, not chosen. **`0ct0` is the wordmark** while `octo` stays the identifier everywhere
  in code and on disk — `.octo/`, `window.octo`, `dev.octo.app` — so the relaunch moves no files.
  The sheet is in `design/brand/`. See `docs/renderer.md` → Brand.
- **Layout** is the **IDE shell** (`App.tsx`, components in `src/components/shell/`):
  `CommandBar` (the folder name, a "Search or jump to… ⌘K" field for the `CommandPalette`, the one
  live-runs pill, the model pill, **Guides** and **Assistant** — every control carries words) →
  `ActivityBar` → `SideBar` → the **editor area** → `StatusBar`. The activity bar is 68px with a
  **label under every icon**, in three captioned groups: *Side bar* picks the **side view**
  (`Explorer` ⌘⇧E · `Search` ⌘⇧F, over `git grep` · `Changes` · `Specs`), *Pages* picks the
  **surface** in the editor area — one of **Home · Spec · Activity · Library · Learn · Settings**, the Spec
  button shown only while a spec is open (the way back to it) — and **Runs** at the foot opens the
  panel. The editor area is `EditorTabs` over either that surface (its pinned first tab) or an
  **editor tab**: a `file` (`FileViewer`; markdown gets **Code · Split · Preview**) or a `diff`
  (`DiffEditor`: one file against HEAD via `git:file-diff`, split or unified, GitHub's green and
  red; **Revert hunk** confirmed in place and sent as hunk *text* so a stale diff reverts nothing;
  the branch's last code-review findings shown under the lines they cite, each with **Fix with
  Claude**). **A file is a tab, not an overlay** — `openOverlay({kind:'file'})` is redirected to
  `openFile` in the store. `Changes` lists what differs from HEAD (click → diff tab, checkbox =
  staged, commit in place), grouped **by task**: each file sits under the run that last wrote it
  (`history:file-authors` over the existing `run_files` log — file-level, last-writer-wins, only
  runs newer than HEAD), with *Edited by hand* last; the diff tab names that run too.
  A spec is **one** pinned tab — its documents are not tabs; the spec's own step row switches
  between them. Every writing run takes a **checkpoint** first
  (`refs/octo/checkpoints/<runId>`, built in a temporary index so nothing visible moves);
  `CheckpointControl` restores it from the Assistant or the run viewer, touching only the files
  runs wrote since.
  Plus the **Assistant** chat panel (⌘J, `AssistantDrawer`), the **panel** under the editor
  (⌘⇧J, `BottomPanel`: Runs · Terminal · History — always mounted, it holds the PTYs; drag its
  upper edge to resize; **the only place those three live** — `openActivity('runs' | 'history' |
  'terminals')` is redirected to it), and a right slide-over **`OverlayPanel`** for detail views
  that are not files (agent/skill/run viewers, Open Questions, tickets, guides, the **Repository**
  panel). A **guide is non-modal**: docked right with no scrim, so the screen it explains stays
  usable. The status bar holds the one branch control (→ Repository). Theme and Travel Display
  left the title bar: both are ⌘K commands, and the theme has a picker in Library › Appearance.
  ⌘K's Activity / Panel / Library destinations are generated from arrays in the `ui` store
  (`ACTIVITY_VIEWS`, `PANEL_TABS`, `LIBRARY_SECTIONS`), not hand-listed.
  Surfaces are singletons and there is no focus mode. **Quick Start**
  (`views/QuickStart.tsx`, ⌘K or Home's install strip, auto-opened once on a new install) is a
  full-window mode like Zen and **the setup checklist only**: steps verified against real state,
  three required (folder, Claude, Octo's defaults — the meter counts only those) and the rest
  tagged recommended/optional. A step that navigates docks Quick Start to a *Back to Quick Start*
  pill (`stores/quickStartDock.ts`; open it with `openQuickStart()`). The loop cards, tips, guide
  index and *Sharpen your own skills* live in Learn (`LearnReference.tsx`). **Home** (`HomeView`) is
  **four jobs over a board**. `JobLauncher` (`components/home/`) is the one place work starts:
  four tabs — **Create a ticket · Make a plan · Run a plan · Bugfix / Hotfix** — over one block
  headed by the **branch picker** (`BranchPicker`: *Work on [branch ▾]* — checks out or creates a
  branch in the active repository before any job starts); pressing any button that starts a job
  first opens the **start gate** (`StartGate`) in the form's place — base branch + *Pull first*
  (`git:pull-fast-forward`, every repository with an upstream; a failed pull starts nothing; a ticket's **Plan** / **Quick plan** ask it in the slide-over) —,
  showing that job alone, its **stage** (`JobScenes.tsx`: a GSAP timeline per job on the
  `--actbar*` tokens, telling the job as the app really does it in the agent board's vocabulary —
  cards, a line between what is joined, a spark while work moves along it —, none at all under reduced motion, dropped when the block is too narrow) and
  its **form** with exactly one filled button; the last job is kept in `octo.homeJob`. *Create a
  ticket* drafts one with a read-only run (`lib/ticketDraft.ts`), lets you edit it, shows the
  literal call (`tickets:plan-create`) and only then sends it (`tickets:create`). *Make a plan*
  starts from a ticket with no spec yet or from a written requirement — the old composer's text
  area: **Make the plan** (the filled button, mod+Enter; `makePlan` / `makePlanFromTicket`) drafts
  the first document and the plan with no stops and **stops at the plan's approval bar**, and the
  text actions under it are **Create and draft** (first document only, gated), **Quick plan**
  (both docs, no stops, to Build), **Create spec** (**no run started**, the text kept as
  `SpecMeta.brief`) and **Ask** (to the Assistant — an explicit action, there is no trailing-`?`
  rule); `focusComposer(draft)` lands on that box. *Run a plan* lists the specs in `build` with
  their task counts and the agents-at-once control, and **Run …** hands Build a one-shot
  `ui.autopilotFor` request that `TaskRunner` takes to start Run all; its second source, **From a
  ticket**, lists the open tickets with no spec and what plan each carries (read via
  `tickets:detail` — the tracker task's plan, or in Jira the ticket's *Plan* sub-task / posted
  comment), and **Run KEY** (`runPlanFromTicket`) copies that plan into a linked spec and runs it
  without drafting it again — an unapproved tracker plan lands on the plan's approval bar instead. *Bugfix / Hotfix*
  (`startFix`) is the short path: always a bugfix spec, both documents with no stops, landing on
  Build; **Hotfix** first cuts `hotfix/<slug>` from the branch picked above the form (recorded as `baseBranch`), and a branch git refuses
  is reported while the drafting goes on. The surface scrolls; under the jobs sits the board:
  the **Inbox** (`TicketInbox` — the open tickets,
  **one lane per tracker** plus an *Already has a spec* lane pairing each covered ticket with its
  spec) beside **three phase columns** (Requirements · Plan · Build), with shipped work on a
  collapsed **shelf** — `done` is not a column. A column's rule is coloured by its *contents*
  (green = running, violet = waits on you), so the board says where you are needed before a card
  is read, and a card whose document is still empty says *not drafted yet · Draft*, not *waiting
  for your approval*. **A ticket row carries two plain buttons** — **Plan**
  (`planSpecFromTicket`, gated) and **Quick plan** (`quickPlanSpecFromTicket`, hands-off) — and a
  row click opens its detail; there is no arming and no drop target. Deleting one spec is
  confirmed **inside its card's `⋯` menu** (naming `.octo/specs/<id>` + the mirrored run
  history); **Select** is the bulk mode only, its bar confirming in place — never
  `window.confirm`. *Analytics* deep-links to **Activity › Analytics** — the board starts and
  deletes work, the run history is a question about *runs* and lives with them. The
  library-upgrade and install-defaults notices are one-line strips; the second keys off
  `hasBundledLibrary` (Octo's format skills by name, not "any agent"). **Spec** (`SpecFlow`) is
  one continuous guided flow in four rows: a **header** with the spec name and one ordered **step
  row — Requirements · Clarify · Plan · Tasks · Build · Ship** (done = ✓ and clickable, current filled,
  unreached dimmed with the reason — it still opens, onto a screen offering *Move the spec to … now*) plus the `⋯` menu, whose **Move this spec to** puts the spec in any phase by hand (back reopens, forward skips the gates; no document rewritten, no run, no hook — `specs:set-phase`); Ship opens from Build onward; a **toolbar** only while a document is on
  screen — **Edit | Review**, **Read**, the aside toggle; the document beside **Claude in this
  step**; and the **gate bar**. Review is the default once a document has content (re-resolved when its
  draft finishes), Edit when it is empty; ⌘E toggles, double-click edits. Review on plan.md puts
  the acceptance criteria beside the plan, selecting one lights the sections, tasks and files
  that satisfy it — `SpecReview` + `lib/specTrace.ts`, which reads `AC-n` citations and falls back
  to block-level vocabulary matching; on requirements.md/bugfix.md the criteria grouped under the
  user story they answer, with EARS-form and untestable-wording checks and the stories nothing
  covers — `RequirementsReview` + `lib/reqReview.ts`. **Read** is **Zen** (⌘⇧Z, `ZenReader` +
  `lib/zenDoc.ts`), the full-window reading mode: the flow's chrome gone, one column at a reading
  measure, an ambient contents spine that follows the scroll, a Focus dim, and **every id in an
  84px left gutter** (`AC-3`, `T1`, the story a criterion answers) instead of as a chip inside the
  sentence — with the gate's Approve at the *end* of the document rather than in permanent chrome.
  Beside the document sits the **stage briefing** aside (`StageBriefing`, toggled from the
  toolbar, `ui.specAsideOpen`): the mascot in the colony's own states (`work` drafting / `think`
  with questions open / `sleep` idle), the agent the router *will* pick for this step with the
  reason it picked it, the skills that get injected and what each contributes, and the real
  mechanics of the step — the same `explainRoute` the Routing playground runs, shown where the
  decision actually lands. The **gate bar** is one row: what waits on you, the reason Approve is
  blocked, the format check as one line, *← previous step*, and exactly one filled button
  (*Approve* / *Continue*, never a draft); **approving only approves** — it advances the phase
  **and navigates** but never starts a run, and the step it opens says so in a strip with **Undo
  approval**. **Claude in this step** (`views/ClaudePanel.tsx`, a column beside every document and
  Clarify) holds **every Claude action as a separate, always-visible option** — Draft/Regenerate,
  Update from <source>, Self-review, Fix format, (plan) Generate tasks, Find open decisions — each
  one run that approves nothing and chains nothing, disabled with its reason rather than hidden;
  a prompt box (*Draft with this prompt* / *Optimize with this prompt*); what changing the step
  does downstream; and **Versions** (every run snapshots the doc first into
  `.octo/specs/<id>/versions/<file>/`, `specs:{snapshot,versions,restore-version}`). Its footer
  carries the detected domain skills, which ride on **every** plan run from this screen. An empty
  document offers three separate options (Draft with Claude / with a prompt / by hand). A later
  document whose source changed since it was written (`SpecMeta.docBasis`,
  `electron/shared/docBasis.ts`) is **out of date**: a still orange dot in the step row and three
  equal options — Regenerate / Update only what changed / Keep — nothing rewritten by itself.
  **Where Claude is working** is one rule across the shell (`lib/specActivity.ts`, `.k-work-*`):
  what moves is Claude working, still orange waits on you — a light down the activity bar's Spec /
  Runs button with an orbit round the icon, three dots + a sweep on the step being worked, a
  *Claude is working on Plan* strip when it is another step than the one on screen, a shimmer on
  the spec's row in the Specs side view; `ui.specWaiting` (set by `SpecFlow`) puts the still dot
  on the Spec button. While a run writes the document on screen, the top of the Claude panel is
  `RunVisual`: Mochi saying what it does now, a constellation of the files it touched in order,
  and a minimap of the document's sections re-read on each write.
  Approving **Plan** opens **Tasks** (`tasks.md` as a document, gate *Approve tasks → Build* =
  `SpecMeta.tasksApprovedAt` via `specs:set-flow`, advisory) and derives `tasks.md` from the plan's `## Tasks` section, and refuses when there isn't one — a plan
  written with another tool gets **Generate tasks with Claude** in Approve's place
  (`draftSpecDoc({addTasks})`: adds that section, changes nothing else). The
  plan itself follows the Cursor Plan Mode shape (diagram → affected files → changes **by area**
  with literal contracts → waves) and **clarifies before drafting**: approving Requirements lands
  on the **Clarify** step (`QuestionsView variant="stage"`) **only when there are open
  questions** — with none it goes to Plan, **undrafted**. On Clarify every question is a card with **pre-loaded options** as
  one-click chips (1–9 from the keyboard), *Other…* for free text and *Ask Claude* to pick one;
  *Apply N decisions → Plan* writes `## Resolved Decisions` and opens Plan without drafting. A Plan run
  that hits an unsettled decision writes its questions into `## Open Questions` and stops instead
  of guessing (once only; Revise/Improve/Quick Plan pass `noStops`), which moves the spec to
  Clarify under a strip saying why. **Build** opens on the **agent board**
  (`components/build/AgentBoard.tsx`): agents on top, the tasks one row per wave, the folders
  their runs wrote at the foot, joined by lines drawn from the measured cards — solid in the
  agent's hue (`--ctx-*`) for *takes this task*, dashed for *waits for*, a spark only while that
  run is live; hovering a card fades what it is not joined to, and what waits on you is the one
  framed card with a button. **Lanes** swaps it for the **time line** (`components/build/TaskLanes.tsx`: a lane per agent, a bar per run of a task from its real start to its real end — read from the `runs` table, never estimated —, running ones growing into *now*, long silences folded into a marked break, tasks not run yet queued on the right). **By state** swaps it for the **board sorted by state**
  (`components/build/TaskBoard.tsx`, same props, the choice kept in `octo.buildView`): four columns — Blocked · Ready ·
  Running · Done — on the `--actbar*` tokens, each task one element placed by arithmetic, so a
  change of state is its card travelling to the next column (a failed task leads *Ready*: it waits
  on you). **Dependencies** opens the **connected flow** in the board's place
  (`components/build/TaskFlow.tsx`: one column per wave, one block per task, one wire per
  dependency, moving with Home's stage vocabulary on real state changes); *Back to the board* or
  Esc closes it. **Run all** = autopilot is the one filled
  button, *More ▾* holds Run next / Improve tasks / parallel agents; the raw file is the Tasks step. A card shows the **last line of what its run is doing** and one
  action (Start task / **Stop** / **Retry** / **Answer**). **A task can ask**: its run pauses on
  Claude's AskUserQuestion (`payload.interactive` → `question` event → `ActiveRun.ask` →
  `claude.answer`) and `RunQuestionForm` takes an option or free text in the side panel, the
  inspector or the Runs tab, on both backends. The side panel (`TaskFocus`) follows the running
  task and reads it in full, with Refine and the inspector. **Ship** (`ShipView`) is the
  last step and the automatic payoff: the spec auto-advances to `done` when the last task
  completes, `CompletionSummary` auto-generates into `summary.md` (an aside), and a **numbered
  stepper in the order you act** — Branch → Commit → Code review (optional) → Pull request →
  Tracker — shows one current step with the one filled button, finished steps folded to their
  result. **Branch** asks for a branch of the spec's own whenever you stand on a shared one
  (`main`, `develop`, `release/…` — `lib/branches.ts`): the name is editable, it is cut from where
  you are with your uncommitted work, and that base is recorded as `baseBranch` so the PR and the
  code review target it. **Activity** (`ActivitySurface`) is **Analytics** = `SpecsStudio`, the per-spec run
  analytics · **Context** = `ContextStudio`, what every run carries before its prompt (the CLI's own
  load + Octo's steering/agent/skills, sized from disk by `context:inventory`) against what the
  runs measured, with deterministic advice on where to cut · **Reviews** = `PrReviewStudio` ·
  **Graph**; live runs, history and terminals are in
  the panel. **Library** (`LibrarySurface`) consolidates config: Agents · Skills · Hooks ·
  Steering · Tickets · Appearance (`SyntaxStudio`: the **app theme** picker, then code syntax),
  then Routing (`RouterStudio`, a read-only routing explainer +
  pins) under an *Advanced* caption. One strip at the top installs or updates Octo's defaults and
  reports what it did; the studios share one shape (list · detail · New / Edit / Delete), agents
  and skills are edited as editor tabs and deleted through `agents:delete` / `skills:delete`.
  **Settings** (`views/SettingsSurface.tsx`) is a page of its own — its own button in the activity
  bar, `ui.openSettings(section)`, ⌘K — with an index of six sections (`SETTINGS_SECTIONS`:
  Connection — the API key is checked on save — · Models incl. the **planning model** · Repository ·
  Advanced incl. parallel agents · Voice · **Danger zone**, the `data:reset` wipe of specs on disk +
  the history DB, which never touches settings, secrets, agents, skills, hooks or steering) and
  **one section on screen, written as a how-to**: what the section decides, numbered steps that
  name the controls by the words on them, the controls (`SettingsView section=…`), then *Go
  further*. `openLibrary('settings')` and the guides' `library:settings` still land there.
- **`src/components/ui/` is affectUI** — the free, MIT components of that library (clean style),
  copied **unmodified** (`switch`, `segmented-control`, `kbd`, `tips-panel`, `empty-state`; licence
  beside them). Never edit one or restyle it from outside: colour, font and radius come from the
  `--aui-*` tokens, mapped once in `styles.css` to Octo's theme tokens so all six palettes carry
  through, and `stores/theme.ts` sets the `dark` class their built-in dark shades key on. They need
  **React 19** (each injects its CSS through `<style href precedence>`). Pro items are paid: their
  source is not ours to reconstruct — `AgentBoard` is Octo's own component.
  Module config lives in the `moduleConfig` store and is pushed into the router via
  `setRouterConfig`; the old routing-weight knobs are invisible defaults.
- **The interface is bilingual and irreversible actions confirm in place.** `lib/i18n.ts`:
  `const t = useT()` → `t('Retry', 'Reintentar')` (`tr(en, es)` outside React), following
  `ui.guideLang`; domain words stay untranslated, and nothing sent to Claude or written to disk
  is ever translated. `components/ConfirmButton.tsx` replaces `window.confirm` everywhere (there
  is none left in `src/`); `components/CommitBox.tsx` is the one commit UI and `PrComposer` the
  one PR form; shortcuts test `isMod(e)` from `lib/shortcut.ts`, never `metaKey || ctrlKey`. See
  `docs/renderer.md` → Shared interaction helpers.
- **Agent routing** (`src/lib/agentRouter.ts`) is content-aware. Precedence: per-task
  `@agent` > chat `@agent` override > best-matching **installed** agent for the action.
  "Best match" tries the bundled default by name, then scores every agent in `.claude/agents`
  (workspace + global) by how well its name/description fits the work — so a frontend task
  picks your frontend agent over the generic `spec-task-executor` (a strong specialist match,
  score ≥ 2, wins for task execution). Scoring adds broad implementation signals
  (`IMPLEMENTER_SIGNALS`) plus a **workspace-scope bonus**, and task execution is **local-first**:
  if nothing matches it still picks the first project-local agent rather than going generic.
  Generic is reached only when the project has no installed agents at all. `routeAgent` returns
  a `RouteReason` for transparency. Per-step agent **pins** (reason `'pinned'`) and one
  skill-injection toggle live under Library › Routing › Advanced; the scoring weights are
  invisible defaults in `moduleConfig.ts`. `explainRoute` / `scoreAgents` expose the full
  decision (chosen agent + injected skills + ranked candidates) that drives the Routing
  playground. The bundled bench a task can land on is `frontend-expert` / `backend-expert` /
  `database-expert` / `docs-expert`, and **their front-matter `description` is load-bearing**:
  scoring reads only `name + description`, and `IMPLEMENTER_SIGNALS` is appended to *every* task's
  keywords, so one stray substring (`implement` inside "implementation", `app` inside "approved")
  makes an agent clear the threshold on every task and beat `spec-task-executor` outright. A
  specialist's description uses only its own `CAPABILITY_TAGS` vocabulary. **`npm run routes` is
  the guard** — nothing here type-checks, and this repo has no test runner.
- **Skills are injected, not just labelled.** `SkillMeta.body` carries the full `SKILL.md`
  text; `skillSystemBlock`/`skillSystemBlocks` build prompt blocks that are prepended to the
  system prompt. Three selectors, all in `agentRouter.ts` so the injection toggle and
  `disabledSkills` apply in one place: `routeSkill` picks the SDD skill (`sdd-feature`/
  `sdd-bugfix`, by spec kind — three stages, two gates) that frames the stage and its gates;
  **`routeFormatSkill` picks the document-format skill** (`spec-requirements-format`,
  `spec-bugfix-format`, `spec-plan-format`, `spec-tasks-format`) that carries the literal shape
  Octo's parsers demand — injected into every spec-drafting run and, as `tasks`, into task runs,
  which edit `tasks.md` and `plan.md`'s Critical Decisions; and `bestSkillByText` adds a confident
  domain match on task runs. Chat `/skill` injects that skill's body too. **The format skills are
  the source of truth for document shape** — the drafting prompts in `specActions.ts` keep only
  the minimum contract (injection can be switched off) and the bundled agents carry judgement, not
  format. The Running-Tasks **Library verification** panel resolves the chosen agent/skill back to
  the installed file (root `.claude/` vs global) so you can confirm what's actually in use.
- **Guides are shared content** (`guides/<en|es>/*.md`, format in `guides/guides.ts`): the same
  how-tos render in the app — **Guides** in the title bar opens the one for the screen on display,
  ⌘K searches them, Learn lists them, all in the non-modal `{kind:'guide'}` overlay with *Take me
  there* and Quick Start's verified checks — and on the public site at `/guides` + `/es/guides`
  (so the site's Docker build context is the repo root). A guide is documentation: change the
  screen, update the guide (both languages). See `docs/renderer.md` → Guides. **Learn**
  (`LearnView` + `lib/learn.ts`) is the interactive front: it asks *what do you want to work on?*,
  matches free text to an intent locally, and lays out a path of guides with the action for each
  step, ready-to-use examples (to Home's *Make a plan* box via `focusComposer(draft)` or the clipboard) and
  one Claude action; *Ask Claude* sends the question with the guides as `pendingContext`.
- **Markdown is a trust boundary, not just a formatter.** `lib/markdown.ts` feeds
  `dangerouslySetInnerHTML`, and its sources include text the app did not author — a tracker
  ticket's description and comments, run transcripts, agent/skill bodies from an opened workspace.
  marked passes raw HTML through and does not reject `javascript:` hrefs, so the renderer overrides
  `html` (escape), `link` and `image` (scheme allowlist + escaped attributes). Don't remove those
  overrides, and don't build HTML from document text anywhere else. See `docs/renderer.md` → The
  renderer is a trust boundary, and `docs/security-review.md`.
- **`lib/formatCheck.ts`** turns those same parsers into a deterministic check, rendered as a strip
  above the gate bar, splitting findings into mechanical (one correct answer → *Fix with Claude*)
  and needing judgement. It is not a hook on purpose: `file-save-in-app` fires on the 400 ms editor
  autosave and never after a Claude draft. See `docs/renderer.md` → Format check.

### Persistence — `electron/db.ts` (better-sqlite3)
App-level history DB at `app.getPath('userData')/octo.db`. Tables: `specs`, `spec_events`
(phase-advance audit trail), `runs` (every Claude invocation with prompt/response/status/
duration), `errors`, `hook_runs` (hook-triggered run log). This is global telemetry, separate
from the per-workspace spec markdown — specs on disk are the source of truth; the DB is a
queryable mirror + run log.

### Tickets — trackers over MCP (`electron/mcpClient.ts` + `electron/tickets.ts`)
A small dependency-free **MCP client** (stdio + Streamable HTTP; credentials in `safeStorage`, as
either a manual `Authorization` value or an OAuth record — separate store slots, because the token
slot goes straight into the header) plus **OAuth 2.1** in `electron/mcpAuth.ts` (RFC 8414 discovery,
dynamic registration as a public client, PKCE S256, **ephemeral** loopback redirect created per
attempt, refresh within 60s of expiry). `tickets:sign-in` stays pending until the redirect lands, so
there is no push channel. Presets: `tracker`, `jira` (**pinned** tool names in
`electron/shared/jira.ts` — heuristic discovery would repoint a write capability at a read tool),
and `generic`
plus a translation layer from "a moment in a spec's life" to tool calls — in Jira an approved
plan becomes a **sub-task** of its ticket (`defaults.planAs: 'comment'` restores the comment),
never an edit of the description. Two rules: **every write
is a `TicketAction` (`{tool, args, summary}`) shown before it is sent** — `tickets:plan` builds,
`tickets:apply` sends — and **mappings are discovered, not hardcoded**: `discoverToolMap` matches
Octo's capabilities against the server's own `tools/list`, correctable in Library › Tickets. The
`tracker` preset is written against that server's real schema; anything else uses `generic`.
What's pending is derived from **spec state**, not from events firing (`lib/ticketSync.ts` reads
phase + `meta.branch` + `meta.prUrl` + `meta.ticket.applied[]`), so nothing is lost to a closed
app and no write happens twice. **A ticket is the usual way in**: Home's *Create a ticket* files
one with no spec behind it
(`planTicketCreate` — the same adapters as `spec-created`, previewed then sent), its *Make a plan*
starts from one, and `TicketInbox` lists what is open across the
trackers beside the board, and a row's **Plan** button runs `planSpecFromTicket` — the ticket
becomes the spec's `brief` and the link is written at creation, so nothing has to be reconciled
later. `normalizeTicketList` is deliberately forgiving about response shape — it unwraps Jira's
`fields` envelope and flattens **ADF** rich text (`adfText`), without which a Jira row matches
nothing but `key` and its description never reaches the spec's brief — and fills `TicketSummary`'s
optional `status`/`statusLabel`/`priority`/`type`/`assignee`/`group`/`labels`/`updated`/`url` so a
card shows what the tracker actually sent and nothing more; "not done" is filtered
client-side because no two trackers agree on the status enum. Each tracker wears its own mark and
hue (`lib/trackerBrand.tsx`, **the one place colour escapes the theme** — a brand hue cannot be
themed without ceasing to identify the thing it names). **Reading a ticket costs nothing**: `tickets:detail` reads one through the `get` capability into a
`TicketDetail` (description, the plan it already carries + approval state, criteria, comments,
history) and `TicketDetailView` shows it in the right slide-over, so deciding whether a ticket is
the work you think it is no longer requires creating a spec to find out. UI: `TicketsStudio`
(Library › Tickets) + `TicketInbox` (Home) + `TicketPanel` (compact in the spec briefing aside,
full in Ship). See `docs/subsystems.md` → Tickets.

### Multi-repo workspaces (`electron/workspaceRepos.ts` + `electron/shared/repos.ts`)
A workspace is **one or several repositories**. No manifest ⇒ the folder is the one repository
(implicit id `'.'`) and nothing below applies — **that path must not change**. With
`.octo/workspace.json` (`{version, repos:[{id, path, role?}]}`; ids are immutable) the folder is a
container: `.octo/` (specs, hooks, steering) covers every repository, **each task names one**
(`- [ ] T1 [api] @agent: …`, parsed into `ParsedTask.repo`, never part of `description`; an
untagged task does not run and the format check blocks it), and its run starts **inside that
repository** with the workspace root and the siblings as `--add-dir`. `runRoot(payload) =
workspaceRoot ?? cwd` is what history and steering key on — **a run's `cwd` is no longer always
the workspace**. Git/GitHub handlers take the repository as cwd plus optional `specRoot` +
`repoId`, and per-repository spec state lives in `SpecMeta.repos[repoId]` (`specRepoState` /
`specRepoPatch`; the top-level fields stay the implicit repository's). The renderer's git store
holds every repository with one *active* one mirrored on its old fields (`RepoSwitcher`,
`useGitRoot`, `gitTarget`). Agents and skills of a repository apply to that repository's tasks
(`resolveForRepo`: repo → workspace → global); checkpoints, wave hooks and code reviews
(`review-<repoId>.md`) are per repository. **Ship** repeats its steps per *touched* repository —
same branch name, one commit and one PR each, then *Link the pull requests* cross-references them
(`github:update-pr-body`) — under one summary and one Tracker step. Repositories are managed in
Settings › Repository (`WorkspaceRepos`). Two guards apply everywhere: `gitCreateBranch`
never `git init`s a folder that contains repositories, and a checkpoint restore never deletes on a
root mismatch. See `docs/subsystems.md` → Multi-repo workspaces.

### Hooks — event-driven agent hooks (`electron/main.ts` hooks section)
JSON files in `.octo/hooks/*.json` (+ global `~/.octo/hooks/`), shape = `HookConfig`.
A Octo-native engine fires Claude runs on app-level events — `maybeFireHooks(trigger, ctx)`
is called at trigger points (`advanceSpec` → spec-advance/spec-done; `writeSpecFile` →
file-save-in-app; TaskRunner → task-complete/wave-complete; manual). `fireHook` reuses
`streamClaude` (so hook runs appear in History) via `getMainSender()`. **Loop-guard:** hook
runs write through the CLI, not the `fs:write` IPC, so they can't retrigger file-save hooks;
plus a per-hook cooldown (`hookCooldown`). `seedDefaultHooks` ships `code-validate-improve`
(wave-complete) and `docs-changelog` (spec-done). Hooks UI: Library › Hooks (`HooksStudio`, the list, with `HookEditor` as the form beside it).

### Steering — project context injection (`electron/main.ts` steering section)
Markdown in `.octo/steering/*.md` (+ global, + root AGENTS.md/CLAUDE.md as implicit
`always`). `composeSteeringSystem` resolves inclusion modes (always / fileMatch / manual /
auto) and is prepended to `payload.system` **inside `streamClaude`**, so every run (chat,
task, hook) gets steering uniformly. Docs can be **pinned** (persisted per workspace in
`electron-store` as `steeringPins`, merged into `manualRefs` inside `streamClaude`) to
force-include them in every run regardless of mode. The primary UI is the full-page
**`SteeringStudio`** (`views/SteeringStudio.tsx`, mounted at Library › Steering) — full CRUD,
inclusion-mode + fileMatch + scope editing, pinning, and a live injection preview; backed by
`steering:{list,write,delete,preview,get-pins,set-pins}` IPC.

### Multi-agent orchestration (`src/stores/orchestrator.ts` + `TaskRunner.tsx` + Activity)
Tasks in a wave run as parallel concurrent Claude subprocesses (one `requestId` each), capped
by `maxConcurrency` (one store field, shown in the panel's Runs tab, Build's *More* menu and
Settings › Advanced). The `orchestrator`
store is the **global registry of every in-flight run** — chat, spec drafting, audits, and wave
tasks all `startRun`/`finishRun` here (each tagged with a `RunKind` + human `title`), decoupled
from the chat store's single `busy`. It keeps a recent-activity `log` (finished runs) and exposes
`taskRunningCount()` (task/refine/polish only) so chat/spec runs don't throttle wave scheduling.
The **panel's Runs tab** (`OrchestratorView`) shows live agents with elapsed time + per-run/stop-all
cancel, the concurrency control, and the activity log; the title bar and the activity bar's Runs
button show a live running count. `finishRun(id, 'error', message)` keeps the failure's message on
the `FinishedRun`, so a failed task is a visible state (error + Retry) rather than an absence, and
each running task has its own Stop. Per-task agent specialization via `- [ ] T1 @agent-name: ...` (parsed in
`tasks.ts`, precedence in `agentRouter.ts`: per-task > chat override > action default).
`runWave`/`pump` schedule with failure isolation; **Autopilot** ("Run all", Build's
primary CTA) runs all waves autonomously, waiting for blocking hooks between waves. A task that
cannot be done as written is changed with **Change the task** (`reworkTask`): one documents-only
run rewrites its line in `tasks.md` / `plan.md` and records a Critical Decision — *Refine* stays the
re-run of a finished task. The list is also edited by hand with no run: **New task** (`NewTaskForm`,
`addTask`) appends a line to a wave, **Cancel task** marks one `- [-] T3` (`cancelTask` — every
other parser skips that box, so the task stops counting and blocking) and **Restore** brings it
back; each edit is mirrored into the plan's `## Tasks` (`inPlanTasks`). A task run
that deviates from the plan appends `### Critical Decision — T3: …` to `plan.md`'s
`## Critical Decisions`, so the plan never drifts from the code. When the last
task completes the spec **auto-advances to `done` and the Ship step opens** (auto-generated
summary + the branch/commit/review/PR stepper). `specs:set-phase` allows reopening a phase (*Reopen
Build* — a reopened spec with every box ticked does not auto-advance again); *Check spec against
the code* routes to `spec-doctor` for drift detection.

### Layout & resizing (`App.tsx` + `ResizeHandle` + `ui` store)
The Assistant drawer is drag-resizable via `ResizeHandle` (`assistantWidth`, clamped + persisted
to `localStorage`), and so is the side bar (`sideWidth`). Navigation state is `ui.surface` plus
per-surface fields (`activeSpecId` + `specStage`, `activityTab`, `librarySection`), the side bar
(`sideView` + `sideOpen`), the editor tabs (`tabs` + `activeTabId`, `null` = the surface is on
screen) and the `overlay` slide-over — all surfaced in the `ActivityBar` and the `CommandPalette`.

### Git & GitHub — `electron/git.ts`, `electron/github.ts`
Per-workspace git helpers (status, list-changes with line counts, search, revert-hunk, **file-diff** — one file against
HEAD, the diff editor's source —, current-branch, create-branch, commit-push, push-current)
surfaced through `git:*` IPC. `github.ts` is a GitHub REST client over the user's **local `gh` CLI** — every call is
`gh api …`, so auth is `gh auth login` and **Octo stores no GitHub token** — exposed through
`github:*` IPC: repo resolution from the `origin` remote, `github:status` (gh installed / signed
in as whom), and PR list/create/merge/read/files/review. Both are driven from the
spec's **Ship step** (`ShipView`: a numbered Branch → Commit → Code review → Pull request →
Tracker stepper, prefilled from the auto-generated summary) and from the global **Repository**
panel (`SourceControlView`, opened as an overlay from the status bar's branch / ⌘K: sync,
branches, PRs, sign-in status). Committing is one shared `CommitBox` (Changes, Ship, Repository)
with an explicit *Push after commit*; creating a PR is one shared `PrComposer`. Both are spec-aware (`ui.activeSpecId`
resolves "the spec you're working on") and write branch/commit/PR state back into `SpecMeta`.

### Code review (`src/lib/codeReview.ts` + `src/components/review/`)
One read-only review run (`{kind:'review'}` → `code-reviewer`, `RunKind 'review'`, findings in the
`code-review-format` skill's JSON shape, parsed by `parseReview`) over two targets: **Ship › Code
review** (`CodeReviewPanel`) reviews the spec branch's `git:branch-diff` and writes `review.md` +
`SpecMeta.review` (HEAD sha → *stale* after a new commit; advisory, never blocks the PR), and
**Activity › Reviews** (`PrReviewStudio`) reviews any open PR **checked out locally** —
`git:pr-checkout` fetches it into private refs and a detached worktree under `userData/reviews/`
(the workspace's branch is never touched), `DiffFiles` shows GitHub's *Files changed* from disk with
findings inline, and the reviewer runs inside the worktree (`github:pr-files` is only the
fallback). Review runs are `readOnly` (Read/Glob/Grep, enforced by CLI flags). Posting back
is the ticket rule again — the exact body + inline comments are shown first, and
`github:pr-review` only ever sends a `COMMENT`. See `docs/subsystems.md` → Code review.

### Terminals — interactive PTY sessions (`electron/terminal.ts` + `TerminalView`/`TerminalsView`)
Where a `claude:stream` run takes one prompt (and, when `interactive`, answers to what it asks),
terminals are a **fully bidirectional** channel. A `TerminalManager` owns `node-pty`
processes keyed by `termId`; `createTerminal` in `main.ts` resolves the spawn policy
(`profile: 'shell'` = login shell; `profile: 'claude'` = the real `claude` CLI via `detectCli()`),
always with `expandedPath()` + workspace cwd. This gives **AskUserQuestion answers, permission
prompts, and real CLI slash commands** natively, "as in the cli". IPC: `terminal:create` (invoke)
+ `terminal:write`/`terminal:resize`/`terminal:kill` (send) + `terminal:data`/`terminal:exit`
events. The renderer uses **xterm.js** (`TerminalView`, panes kept mounted in the **Terminal** tab of the panel under the editor so
the PTY survives navigation) with the web-links addon routing URL clicks to `shell:openUrl`, which **opens URLs Claude
emits in Google Chrome** (default-browser fallback). node-pty ships an N-API prebuilt binary (no
from-source rebuild; `asarUnpack`-ed for packaging). UI: the **Terminal** tab of the panel (`TerminalsPane`).

### Travel Display — a wide second window (`main.ts` window section + `src/components/wide/WideApp.tsx`)
An optional **compact fleet monitor** for a secondary ultrawide bar display (e.g. a Corsair Xeneon
Edge, ~2560×720), toggled from ⌘K (*Open / Close Travel
Display*). `createWideWindow()` opens a single `frame:false` second `BrowserWindow` (`wideWindow`),
placed via the `screen` module on a non-primary display (`pickTravelDisplay()`; compact-bar
fallback on the primary), loading the same bundle with a `#wide` hash so `src/main.tsx` renders
`WideApp` instead of `App`. The window is **one colony**: every run in flight is a **Mochi**
(`wide/OctoMascot.tsx` — the same drawing the app's brand mark is made of; its body keeps Mochi's
own lavender/cyan/magenta, and the light behind its visor comes from theme variables) — and
everything the creature does means something: the **zone** it lives in is its spec,
its **position** is whether it's moving (live work up top, blocked work sleeping lower-right), the
dashed violet **leash** is what it waits on (`dependsOn`), **the light behind its visor is the
status** (a scanning bar while working / violet sideways glance with thought bubbles while
deciding / shut with `zzz` while queued / ^ ^ with sparkles when done / crossed out when failed),
and its **speech bubble** is the tool it's running right now (parsed back out of the live `tool`
delta). `detail="simple"` drops the halo and extras below ~64px. A **reef** below keeps the last finished runs; the
header has the task-slot meter and a **quiet toggle** (`.k-quiet`, default-on under
`prefers-reduced-motion`) that freezes every colony animation. Clicking a creature opens its full
run detail on the left with the colony compressed beside it (*Esc* to go back).
State is **one-directional**: the main window is authoritative and pushes a serialized
`FleetSnapshot` (`{runs, maxConcurrency}` from the `orchestrator` store) via `fleet:push` →
forwarded over `fleet:sync`; the travel window is a **read-only mirror** that cancels through the existing
`claude:cancel`. Because the main window only pushes on *change*, the main process caches the last
snapshot and replays it into a freshly-opened travel window (on `did-finish-load`, and on the
renderer's own `fleet:request` pull — the two race). IPC:
`window:{toggle-wide,is-wide-open,wide-state,focus-main}` + `fleet:{push,request,sync}`. Teardown
is guarded (closing the main window or unplugging the display closes it).
See `docs/subsystems.md` → Travel Display.

### Voice mode — commands by voice (`electron/voice.ts` + `electron/voiceSpeech.ts` + `src/stores/voice.ts` + `views/VoiceMode.tsx`)
A full-window mode (⌘⇧V, **Voice** in the title bar, ⌘K): hold Space, say the job, release. It is
**a second way in, never a second implementation** — every command ends in a function a button
already called. The utterance is captured as a 16 kHz WAV (`lib/voiceCapture.ts`, opened by
the user, no background listening), transcribed **on this machine** by the user's own whisper.cpp CLI
(`voice:transcribe`; detected like `claude`/`gh`, Octo ships neither binary nor model, nothing is
persisted) and matched by a **deterministic bilingual parser** (`lib/voiceIntent.ts`). What only
reads or navigates is done at once (`status`, `stop`, `open`, `open-spec`, `ask`); what starts a
run (`plan`, `fix`/`hotfix`, `run-all` = "run the plan", `run-task` = "continue" / "retry T3"
through the one-shot `ui.taskRequest`, `draft-plan` = "make the plan" of the open spec) is **shown and held** — phase `waiting`, the orb's still
orange ring, an editable card — until Enter / the button / "confirm". Destructive actions are not
voice commands. **It talks to the tracker and to Claude:** *"find the next ticket"* lists the open
tickets with no spec as a numbered list (`tickets:list-open`) and a pick is held as a plan for
that ticket (`makePlanFromTicket`); a plan for new work, with a tracker connected, offers to draft
and file its ticket first (Home's `draftTicket` → `tickets:plan-create` → the literal call shown →
`tickets:create`, then the plan); and a sentence that is no command goes to one **read-only**
Claude run (`lib/voiceConverse.ts`) that **says** a line of at most twelve words (`SAY:`) and
**shows** the answer itself as markdown in an `AnswerPanel` that stays up, reopens from the
session's log and turns into a plan (*Make a plan from this* / "plan that"); it may only *propose*
a command (`COMMAND: …`, re-parsed and held like a spoken one). **Spoken replies are a handful of
words everywhere** — what they are about is in the card or list on screen, never read out. A voice-started plan skips Home's
start gate (current branch, no pull) and the card says so. **Replies are English with a British
voice whatever the interface language** (`lib/voiceActions.ts` + `lib/voiceSpeak.ts`): the local
local Kokoro engine when the user has installed the Jarvis LVM package in `~/.octo/voice/jarvis-lvm`
— its voice is `VoiceSettings.localVoice`, an allowlist in `electron/shared/voices.ts`: the list
OpenJarvis curates for Kokoro (`af_heart` by default, as there), the `jarvis-prime` butler blend
and the Japanese packs, all synthetic, all speaking the English lines, never a clone of a real
person. Also after OpenJarvis: a click on the orb ends itself on silence (1.5 s / 5 s), the
`briefing` command ("good morning" — state the app already has, no run), its persona + an
optional `honorific` in the converse prompt, and **Conversation** (off by default: re-listen after
a reply — the only time the microphone opens without a press); one
long-lived Python worker in `electron/voiceSpeech.ts`, `voice:synthesize` / `voice:warm`, played
through Web Audio so the orb gets the reply's real loudness), otherwise — and whenever that fails —
the system `speechSynthesis`; typing a command is always available through the same parser. The orb
(`voice/VoiceOrb.tsx`) is a canvas on the `--actbar*` tokens whose spikes are the sound, read from
`getVoiceLevel()` — loudness is never React state. The main window's permission handler grants
`media` to audio-only requests only. Settings: Settings › Voice (`electron-store` key
`voice`). See `docs/subsystems.md` → Voice mode.

## Conventions worth knowing

- **The IPC boundary is the contract.** A new feature touching the backend means: handler
  in `main.ts` `registerIpc()` → method in `preload.ts` → store/component in `src/`. Shared
  types go in `electron/shared/types.ts` (imported by both sides — keep it dependency-free).
- Both backends must stay behaviorally interchangeable: anything user-visible should flow
  through the common `claude:event` stream, not be special-cased per backend.
- Spec phase order and the `.octo/specs/<id>/{spec.json,*.md}` on-disk shape are load-bearing;
  changing them affects `createSpec`, `advanceSpec`, `readSpec`, and `listSpecs` together.
- Agents/skills follow Claude Code's exact format and precedence (workspace overrides global
  on name conflict) — don't invent a parallel format.
- **Docs are part of "done".** Any change to architecture, the IPC contract, the data model, or a
  subsystem must update the matching `docs/*.md` in the same change (see the Documentation rule
  above and `docs/README.md`).
