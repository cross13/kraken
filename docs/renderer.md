# Renderer (`src/`)

React 19 + Tailwind + Zustand. The renderer talks to the backend **only** through
`window.octo.*` (see [`ipc-contract.md`](./ipc-contract.md)). There is no global state outside
the Zustand stores.

## The IDE shell

The window is laid out like an editor (Kiro / VS Code): an **activity bar**, a **side bar**, an
**editor area** with a tab strip, the **Assistant** on the right, a **runs panel** under the
editor, and a **status bar**. Designed in Claude Design (*"0ct0 — Refactor UX estilo IDE"*).

- **Activity bar** (`shell/ActivityBar.tsx`) — 68px wide, **every button carries its word under
  the icon**, in three captioned groups, because the groups do different things and identical
  icon-only buttons hid that. **Side bar**: the four side views (`explorer` · `search` · `changes`
  · `specs`; asking for the one on screen closes the side bar). **Pages**: the surface shown in
  the editor area — Home · **Spec** · Activity · Library · Learn. The Spec button exists only
  while `activeSpecId` is set and is the way back to the spec you had open. At the foot, **Runs**
  carries the live-run badge and opens the panel on its Runs tab. Labels come from `SIDE_LABEL` /
  `SURFACE_LABEL` in the `ui` store.
- **Side bar** (`shell/SideBar.tsx`) — in the layout flow and resizable (`sideWidth`), *not* a
  slide-over: the tree and a file are visible together.
  - **Explorer** (`sidebar/ExplorerView.tsx`, ⌘⇧E) — the file tree only (the specs list it used
    to repeat lives in the Specs side view, once); a changed file carries its git letter (A/M/D),
    a folder containing changes a dot.
    At its foot, **Outline** (`shell/MarkdownOutline.tsx`) lists the headings of the markdown file
    on screen; clicking one opens the file at that line, and the preview scrolls to the same
    heading.
  - **Search** (`shell/SearchView.tsx`, ⌘⇧F) — text search through `git.search` (`git grep`:
    tracked + untracked, `.gitignore` honoured, binaries skipped), debounced as you type, with
    match-case and regex toggles. Hits are grouped by file; one opens the file **at that line**
    (`openFile(path, line)` → `FileViewer`'s `line` prop scrolls to and marks it).
  - **Changes** (`shell/ChangesView.tsx`) — every file that differs from HEAD, with `+n −n`
    counts. **By task** (default; `lib/changeGroups.ts`) groups the files under the run that last
    wrote them — `T3` + the task's sentence from `tasks.md` + its agent, a spec's non-task run, the
    Assistant — with *Edited by hand* last; each group's **Run** opens that run. **By folder** is
    tree order. Attribution is **file-level and last-writer-wins**, and only counts a run newer
    than HEAD (see `useGit.authors`): it names the run that touched the file most recently, not
    the author of each line. Clicking a row opens its **diff tab**; the checkbox is the index (ticked =
    staged); a failed stage/unstage is reported in place. Committing is the shared **`CommitBox`**
    (see *Committing* under the spec flow). Branches, sync and PRs stay in the Repository overlay.
  - **Specs** (`shell/SpecsSideView.tsx`) — Home's board as a list: specs under their phase, a
    phase heading in the "waits on you" colour when a spec in it has no run going.
- **Editor area** — `shell/EditorTabs.tsx` over either the active surface or an **editor tab**.
  The pinned first tab *is* the surface (it cannot be closed): Home / Activity / Library / Learn,
  or the open spec as **one** tab. The spec's documents are no longer tabs here — the spec's own
  step row switches between them (see *The spec flow*). The rest are `file` tabs
  (`views/FileViewer`) and `diff` tabs (`views/DiffEditor`). The strip is hidden while no file or
  diff tab is open. ⌘W closes the tab on screen; middle-click closes any.
- **Panel** (`shell/BottomPanel.tsx`, ⌘⇧J) — **Runs** (`OrchestratorView`) · **Terminal**
  (`views/TerminalsPane`) · **History** (`HistoryView`) under the editor area, beside the file a
  run is editing. **This is the only place those three live**: they used to render a second time
  as Activity tabs, under different names, with two run counters leading to two places. Every
  "what is running" entry point — the title-bar pill, the activity bar's Runs button, the
  Assistant's history button, ⌘K, and `openActivity('runs' | 'history' | 'terminals')`, which the
  store redirects — opens this panel on the right tab. ⌘⇧J opens it on Runs. Its upper edge is a
  drag handle (`ResizeHandle side="top"`; `panelHeight`, persisted, capped at 70% of the window
  both when set and at render). It is **always mounted** and hidden with `display` while closed,
  because the terminals' PTYs live in it; Runs and History mount only while shown. A row under
  Runs › *Recent activity* opens that run, as a History row does.
- **Status bar** (`shell/StatusBar.tsx`) — the branch (**the one branch control in the app**; it
  opens the Repository overlay), the uncommitted count (→ Changes), a proper label for what the
  editor area shows (`Spec · <name>`, not a raw surface id), and the Panel toggle.
- the **Assistant** (chat) — right panel, ⌘J (`AssistantDrawer` → `ChatPanel`). Its `+` clears the
  thread, so with a conversation in it the click is confirmed in place.
- the **overlay** — right slide-over for detail views that are not files (`OverlayPanel`): agent /
  skill / run viewers, Open Questions, tickets, guides and the global **Repository** panel
  (`SourceControlView`). **A guide is not modal**: for `kind: 'guide'` the panel is 460px, docked
  right, with no scrim and no click-out-to-close, so the screen it explains stays usable beside
  it (and *Take me there* leaves it open). **A file is a tab, not an overlay**:
  `openOverlay({kind:'file'})` is redirected to `openFile` in the store, so every older call site
  moved at once.

Home, Activity, Library and Learn stay mounted (display-toggled) so terminals keep their PTYs and lists
keep scroll position; the Spec flow mounts per spec (`key={activeSpecId}`).

**Second entry point — the Travel Display.** `src/main.tsx` branches on `win.isWideRenderer()`
(`location.hash === '#wide'`): the main window renders `App`, but the optional wide second window
(opened by the main process onto a secondary display) renders `src/components/wide/WideApp.tsx`
instead — a read-only fleet monitor mirroring the `orchestrator` registry as a **colony**: one
Mochi (`wide/OctoMascot.tsx`) per run in flight, grouped into a zone per spec, leashed to
whatever it is waiting on, its face carrying its status and its speech bubble the tool it is
running; clicking one opens its full run detail beside the compressed colony. It is opened from
⌘K (*Open / Close Travel Display*) — the title bar no longer carries a toggle for it. See
[`subsystems.md`](./subsystems.md) → Travel Display.

```
App                      (the FRAME: title bar + activity bar + canvas; panels float on it)
├─ CommandBar          title bar: folder name · "Search or jump to… ⌘K" field (the palette) ·
│   └─ CommandPalette    "N running" pill (→ panel › Runs) · model (→ Settings) ·
│                        Guides · Assistant, the last two with a visible label.
├─ ActivityBar         brand tile · Side bar group · Pages group (with the conditional Spec
│                      button) · Runs, every button labelled.
├─ SideBar             the picked side view; resizable, in the layout flow.
├─ main                EditorTabs, then ONE of:
│   ├─ HomeView        the four jobs (home/JobLauncher: Create a ticket · Make a plan · Run a
│   │                  plan · Bugfix / Hotfix — one animated stage, one form) over the board:
│   │                  the Inbox pane (TicketInbox, one lane per tracker), three phase
│   │                  columns, the shipped shelf, Select (bulk delete); the page scrolls;
│   │                  Analytics deep-links to Activity › Analytics.
│   ├─ SpecFlow        one continuous guided flow per spec (step row → document → gate bar →
│   │                  inline tasks → Ship). See "The spec flow" below.
│   ├─ ActivitySurface Analytics (SpecsStudio — per-spec run analytics) · Context
│   │                  (ContextStudio — what every run carries) · Reviews
│   │                  (PrReviewStudio) · Graph (AgentGraphView).
│   ├─ LibrarySurface  left sub-nav → Agents / Skills / Hooks / Steering / Tickets /
│   │                  Appearance / Settings, then Routing under "Advanced".
│   ├─ LearnView       the interactive guide front + LearnReference.
│   └─ FileViewer | DiffEditor   the active editor tab (mounted only while on screen).
├─ BottomPanel         (⌘⇧J) Runs · Terminal · History under the editor area.
├─ AssistantDrawer     (⌘J, resizable via ResizeHandle; width persisted)
├─ StatusBar           branch (→ Repository) · uncommitted changes · what is on screen · Panel.
└─ OverlayPanel        (esc closes; a guide docks non-modally)
```

**The title bar holds five things**, each with words: the folder name as plain text, the search
field that opens ⌘K, the runs pill (only while something runs), the model pill (its tooltip says
it opens Settings) and **Guides** / **Assistant**. The theme cycle button, the Travel Display
toggle and the second branch control were removed; the first two are ⌘K commands (*Theme: …*,
one entry per palette) and the theme also has a picker in Library › Appearance.

**⌘K destinations are generated, not hand-listed.** `CommandPalette` builds its Activity, Panel
and Library entries from `ACTIVITY_VIEWS`, `PANEL_TABS` and `LIBRARY_SECTIONS` in the `ui` store —
the hand-kept list had drifted (Tickets and Graph were missing, one entry opened the wrong place).
Side-bar entries use `openSide`, so choosing the view already on screen does not close it. It also
has *Open another folder…*, *Spec — <name>* for the open spec, and lists the guides for the
current screen before anything is typed.

## Stores (`src/stores/`)

### `workspace.ts` — `useWorkspace`
The loaded project. Holds `root`, `tree` (file `DirEntry[]`), and the lists `specs`, `skills`,
`agents`, `steering`, `hooks`. Actions: `openWorkspace`, `pickWorkspace`, `restoreLast`,
`refreshAll`, `refreshSpecs`, `createSpec`, `deleteSpec`, `seedDefaults` (resolves with the merged `SeedReport`
of the four `*:create-default` handlers — seeding upgrades untouched defaults, and the Library
strip prints `seedSummary(report)` after every press). This is the entry point — most views read
from here and call `refreshAll()` after a mutation. **`refreshSpecs()` re-reads only the spec
list** — use it for a phase change (approve, *Move this spec to*, reopen, the drafting chains in
`specActions.ts`): `refreshAll` walks the file tree and re-reads every agent, skill, steering doc
and hook, which on a large repository costs seconds, and nothing the user just pressed should wait
on it. `createSpec`/`deleteSpec` await `refreshSpecs` and let `refreshAll` follow in the background.

It also holds the workspace's **repositories**: `repos` (`WorkspaceRepo[]`, one implicit entry in a
single-repo workspace), `repoTrees` (the tree of each repository that lives outside the folder),
`allAgents` / `allSkills` (everything installed, repository-owned items tagged `repo`) beside
`agents` / `skills` (the workspace-level resolution, `resolveForRepo(all, null)`), the actions
`addRepo` / `removeRepo` / `setRepoRole`, and the hooks `useIsMultiRepo()` / `useRepo(id)`.

### `chat.ts` — `useChat`
The Assistant session's single conversation: `messages`, `busy`, `currentRequestId`, `selectedAgent`,
`pendingPrompt` and `pendingContext`. Actions: `push`, `appendDelta(id, text, channel?)`, `finish(id)`,
`fail(id, error)`, `clear`, `setBusy(b, requestId?)`, `setSelectedAgent`, `setPendingPrompt`.
`pendingPrompt` is a **cross-component handoff**: the **Ask** action of Home's *Make a plan* job puts the text
here (and opens the Assistant); `ChatPanel` watches it and, once idle, sends it.
`setPendingPrompt(text, context?)` can carry **system context for that one send** — Learn hands
over the guides behind a question this way, so the transcript shows the question, not the guides.
`appendDelta` is **channel-aware**: it keeps a flat `content` string *and* builds
`segments: MessageSegment[]` — consecutive same-channel deltas merge, while `tool`/`tool_result`
chunks each become their own segment. `ChatPanel` renders assistant messages from `segments`
(see [`backends.md`](./backends.md) → Delta channels).

### `ui.ts` — `useUi`
The shell state. `surface: 'home' | 'spec' | 'activity' | 'library'` plus per-surface state:

- `surface` also takes `'learn'` and `'settings'` — the latter with `settingsSection` +
  `openSettings(section?)`; `openLibrary('settings')` redirects to it (see *Settings*).
- **Spec**: `activeSpecId` + `specStage` (`'define' | 'plan' | 'build'`, mapped from the
  spec's phase by `stageForPhase`);
  `openSpec(specId, stage?)` navigates (use `stageForPhase(phase)` to land on the right stage).
- **Activity**: `activityTab` — the type still lists `'runs' | 'history' | 'specs' | 'reviews' |
  'terminals' | 'graph'` so old call sites and guide `goto` ids compile, but only
  `ACTIVITY_VIEWS = ['specs', 'reviews', 'graph']` are surface tabs (`specs` is labelled
  *Analytics*). `openActivity('runs' | 'history' | 'terminals')` opens the **panel** on that tab
  instead; `openActivity()` lands on `specs`.
- **Library**: `librarySection` (`'agents' | 'skills' | 'hooks' | 'steering' | 'routing' |
  'tickets' | 'appearance' | 'settings'`), `openLibrary(section?)`. `LIBRARY_SECTIONS` is the
  ordered list the nav and ⌘K render from.
- **Labels**: `SURFACE_LABEL`, `SIDE_LABEL`, `PANEL_LABEL`, `ACTIVITY_LABEL`, `LIBRARY_LABEL` —
  `[en, es]` pairs (`Label`) resolved at render, so the activity bar, the status bar, the palette
  and the surfaces cannot name one place two ways.
- **Assistant**: `assistantOpen`/`toggleAssistant` (+ persisted `assistantWidth`).
- **Side bar**: `sideView` (`'explorer' | 'search' | 'changes' | 'specs'`), `sideOpen`, `sideWidth` — all
  persisted — with `showSide(view)` (toggles when the view is already on screen), `openSide(view)`
  (never toggles — ⌘⇧F and ⌘K use it) and `toggleExplorer()` (⌘⇧E, kept under its old name).
- **Editor tabs**: `tabs: EditorTab[]` (`{id, kind: 'file' | 'diff', path, line?, nonce?}` — a file path is
  absolute, a diff path repository-relative) and `activeTabId` (`null` = the surface is on
  screen). `openFile(path, line?)`, `openDiff(relPath)`, `closeTab`, `closeAllTabs`, `setActiveTab`.
  Every navigation to a surface (`setSurface`, `openSpec`, `openActivity`, `openLibrary`,
  `focusComposer`, `addTerminal`) clears `activeTabId`, so a surface is never hidden behind a tab.
- **Panel**: `panelOpen`, `panelTab` (`PANEL_TABS`: `'runs' | 'terminals' | 'history'`),
  `panelHeight` + `setPanelHeight`, `togglePanel` (opens on Runs), `openPanel(tab)`.
- `showSpecDoc` / `specDocNonce` are leftovers from when a spec's documents were editor tabs;
  nothing reads them any more.
- **Overlay**: `overlay: Overlay | null` with `openOverlay`/`closeOverlay` (`kind: 'file'` is
  redirected to an editor tab) — the discriminated
  union `{kind: 'file'|'agent'|'skill', path}` / `{kind: 'run', runId}` /
  `{kind: 'questions', specId}` / `{kind: 'hook', hookId?}` / `{kind: 'repo'}` /
  `{kind: 'guide', id}` / `{kind: 'ticket', ticket, provider?}`. (`hook` is still in the union but
  Library no longer opens it — hooks are edited in place.)
- **Language**: `guideLang` (`'en' | 'es'`, persisted as `localStorage['octo.guidesLang']`,
  defaults to the system language) + `setGuideLang`. It started as the guides' switch and is now
  **the interface language**: `lib/i18n.ts` reads it (see *Shared interaction helpers*).
- **Zen**: `zenOpen` + `setZen`/`toggleZen` — the full-window reading mode (`views/ZenReader`).
  It is *not* an overlay (it takes the whole viewport instead of sliding in beside a surface), so
  it lives on its own flag. It belongs to the document on screen: `setSurface` away from `spec`,
  `closeSpec` and `setSpecStage` all clear it, and `SpecFlow` clears it when `docKey` goes null.
- **Terminals**: `terminals: TerminalSession[]` + `activeTerminalId` with
  `addTerminal(profile)` / `closeTerminal` / `setActiveTerminal` — sessions are store-level so the
  PTY-hosting panes can stay mounted app-wide (the session id doubles as the PTY id).
- `composerNonce`/`focusComposer(draft?)` — ⌘K "New spec…" jumps to Home, selects the **Make a
  plan** job and focuses its requirement box; with a `draft` (Learn's *Use on Home*) it also fills
  it — `JobLauncher` takes it once via `takeComposerDraft()` so a later focus does not refill it.
- `autopilotFor` / `requestAutopilot(specId)` / `takeAutopilot(specId)` — Home's *Run a plan*
  asking Build to start **Run all** on arrival. `TaskRunner` takes the request once when it mounts
  for that spec in `build` with tasks, and starts autopilot only if something is left to run and
  nothing is running. Not persisted.

### `orchestrator.ts` — `useOrchestrator`
**The global registry of every in-flight run** — chat, spec drafting, audits, and wave tasks all
`startRun` / `finishRun` here, each tagged with a `RunKind` + human `title`. Decoupled from
`chat.busy`. Holds `runs: Record<requestId, ActiveRun>`, a recent-activity `log: FinishedRun[]`,
and `maxConcurrency` (1–8). Selectors: `runningCount()`, `taskRunningCount()` (task/refine/polish
only — so chat/spec runs don't throttle wave scheduling), `activeForTask(taskId)`.
It has exactly **one full rendering** — the panel's Runs tab — plus lightweight indicators (the
title-bar pill, the activity bar's Runs badge, in-situ task-row chips). `finishRun(id, status,
error?)` keeps the failure's message on the `FinishedRun`, which is what lets a failed task or a
failed draft be shown where the user is. **Concurrency is one store field** (`maxConcurrency`)
shown in three places: the panel's Runs tab, Build's *More* menu and Settings › Advanced.

### `models.ts` — `useModels`
Model routing collapsed to two knobs: the global default model (Settings, persisted in the main
process) and an optional **`planningModel`** for the thinking-heavy steps (requirements / plan /
tasks / audit). `modelFor(step)` returns the planning model for those steps when set, else
`undefined` (inherit the global default). Persisted to `localStorage`.

The *selectable* list is **discovered, not hardcoded**: `refresh(workspacePath)` calls
`models:list` and stores the result in `available` (sorted `api` → `cli-config` → `catalog`) plus
the raw `discovery` for the UI's provenance note. `SettingsView` re-runs it on workspace change
and after the API key changes, and renders a per-entry source chip. See
[`backends.md`](./backends.md) → Model discovery for why there's no CLI probe.

### `moduleConfig.ts` — `useModuleConfig`
Routing/skill config, persisted to `localStorage` and pushed into the pure agent router via
`setRouterConfig` on every change — so chat, task, and hook runs all pick it up with **no IPC
change**. The scoring weights (`workspaceBonus`, `specialistThreshold`, `localFirst`,
`domainSkillThreshold`) are **invisible defaults** now — they live in `DEFAULTS` with no UI. What
the UI exposes (Library › Routing › Advanced): per-action agent **pins** (`pinnedAgents`) and one
"auto-inject matching skills" toggle (sets `skillInjection` + `domainSkillInjection` together;
`disabledSkills` is managed from the Skills section). `ROUTABLE_ACTIONS` is the canonical list of
pinnable steps.

### `syntax.ts` — `useSyntax`
Configuration for **file-viewer syntax highlighting** (localStorage-persisted): the active color
`theme`, installed extra **languages**, and `lineNumbers` / `wrap` prefs. Surfaced by
Library › **Appearance** (`SyntaxStudio`). See **File viewer & syntax** below.

### `git.ts` — `useGit`
The working tree as the shell sees it: `isRepo`, `branch`, `files` (`git:list-changes`, with
`added`/`deleted` against HEAD), `hasOrigin`, `ahead` / `behind` / `upstream`, `ready`, `authors`
(`history:file-authors` — the run that last wrote each changed file, keyed by repository-relative
path, dropped when the run is older than HEAD's commit time so a file committed and then edited by
hand is not credited to a run) and `refresh()` (a refresh requested while one is in flight
re-reads once more instead of returning the older answer). One store so the activity-bar badge,
the Changes view, the Explorer's decorations, the commit box, Ship's stepper and the status bar
cannot disagree. `App` refreshes it on workspace open, every 6 s, on window focus and whenever a
run finishes.

**Several repositories:** the store reads every one into `repos: Record<repoId, RepoGit>` (+
`order`) and keeps an `activeRepoId`; the top-level fields above are *that* repository's, so every
existing consumer keeps working and follows `RepoSwitcher` (`components/RepoSwitcher.tsx`, drawn
only in a multi-repo workspace: Changes, Repository, Activity › Reviews). Helpers: `useGitRoot()`
(the active repository's folder), `gitTarget(repoId?)` → `{cwd, repoId, specRoot}` for a spec-aware
git call, `useFileChange(abs)` / `useDirChanged(abs)` (asked of whichever repository holds the
path — the Explorer, the file viewer, the tabs), `useChangeCount()` (all repositories — the
activity-bar badge and the status bar). A component given a `repoId` prop (`CommitBox`,
`PrComposer`, `CodeReviewPanel`, `DiffEditor`'s `repo`) reads that repository instead of the active
one; that is how Ship draws one set of steps per repository (`ShipMulti` over `ShipSteps`).

### `voice.ts` — `useVoice`
Voice mode's phase machine (`idle | listening | transcribing | thinking | waiting | speaking`), the
last sentence heard, the `VoiceIntent` waiting for a yes, Octo's last reply, a bilingual `problem`,
the cached `VoiceStatus`, the connected `tracker`, the ticket `choices` on screen, a log of the
session (an entry Claude answered carries its markdown `detail`) and `answerId`, the answer open on
screen (`showAnswer`, `planFromAnswer`).
Actions: `listen(mode)` (`hold` = Space, `auto` = ends itself on silence) / `finish` / `cancelListening`, `submit(text)` (spoken or typed — one path),
`editIntentText`, `pick(ticket)`, `fileTicket` / `planOnly` (a plan held with a tracker connected),
`cancelThinking`, `confirm`, `discard`, `reset`. (`ui.taskRequest` — `requestTask` / `takeTask` —
is the one-shot hand-off of *continue* / *run T3* to `TaskRunner`, beside `autopilotFor`.) Loudness is deliberately outside the store: `getVoiceLevel()`. Whether the mode
is open is `ui.voiceOpen` (`setVoice` / `toggleVoice`).

### `theme.ts` — `useTheme`
The active visual palette (`brasa` [default] | `brasa-dark` | `signal` | `abyss` |
`bioluminescent` | `daylight`); persists to `localStorage` and writes
`document.documentElement.dataset.theme`. Picked in **Library › Appearance** (six swatch cards,
`setTheme`) or from ⌘K (*Theme: …*); `cycleTheme` survives for the Travel Display. Because
the choice is persisted on every boot, a new default would never reach an existing install: the
IDE-shell refactor moves each install to `brasa` **once** (`localStorage['octo.theme.brasa']`).

## Layout & space (`styles.css` → "Layout primitives")

Octo is a desktop window that ranges from ~1100px to ultrawide, so **surfaces are expected to
use the width they're given**. Content picks one of three fluid containers by content type — never
a hardcoded `max-w-[720px] mx-auto`:

| Class | For | Behaviour |
| --- | --- | --- |
| `.k-wide` | Dashboards, lists, settings, tables | Fills up to `--k-wide-max` (1680px), fluid `--k-gutter` |
| `.k-read` | Long-form markdown | Bounded by **reading measure** (`--k-read-max`, 78ch), not pixels |
| `.k-full` | Code / source / diff views | Edge-to-edge, padding only |

Plus three helpers:

- **`.k-cards`** — auto-fitting grid (`repeat(auto-fill, minmax(min(100%, var(--k-card,320px)), 1fr))`).
  This is the main space win: columns are *added* as the window grows instead of one column
  stretching. Override the minimum per call site with `style={{ '--k-card': '340px' }}`.
- **`.k-split`** — primary + aside, collapsing to one column below 1180px (`--k-aside` sets the
  rail width). Used by the panel's Runs tab (running grid + activity log) and Ship (stepper + summary).
- **`.k-listpane`** — master pane in the Library studios, `clamp(240px, 22vw, 380px)` instead of a
  fixed 300px on every display.

`.k-scroll` marks the scroller. **Rules:** wide content (tables, code) scrolls inside its own
`overflow-x: auto` container so a surface never scrolls horizontally; long-form prose keeps a
reading measure because unbounded line length is a regression, not a win — but the *measure* is
what's bounded, not the surface. The spec document views are the worked example: **Edit** is
`.k-full` (markdown source is code — it uses the whole window), and the section-card *Preview* is
`.k-wide` + `.k-cards` at `--k-card: 540px`, so a wide display gets two or three section cards
side by side, each still at a comfortable measure, instead of one narrow column in a sea of
gutter.

When adding a surface, reach for these rather than inventing a width. Sidebar-era components
reused as surfaces must be re-laid-out, not wrapped in a fixed centred box — that mistake is what
`OrchestratorView` and `HistoryView` were fixed for.

## Theming (`styles.css` + `tailwind.config.cjs`)

The whole app re-skins by swapping one attribute. Every Tailwind colour token is defined as
`rgb(var(--x) / <alpha-value>)`, where `--x` is a **space-separated RGB channel triple**. The
channel values live in `styles.css` under the six `data-theme` blocks. The visual language is
**frame + floating panels** (Kiro-style): `--rail` is the near-black app FRAME (title bar, icon
rail, canvas), `--bg` (`ink-950`) is the interior of a floating panel, and panels are separated
from the frame by rounded corners + a hairline `ring-ink-50/[0.07]` rather than borders. The
legacy `ink-*` scale is remapped onto the surfaces (`--bg`→`ink-950`, `--panel`→`ink-900`,
`--card`→`ink-850`, `--elev`→`ink-800`, `--line`→`ink-700`, …); semantic tokens (`card`, `elev`,
`rail`, `panel`, `dim`, `faint`, `good`, `warn`, `danger`, `accent`/`accent-2`) sit alongside, and
`--accent-fg` is themeable. Surfaces stay neutral grey — the purple lives only in the accent.
Animations include `flow` (progress shimmer), `pulse-dot`, and `slide-in` (the overlay panel).
When adding a colour, add a channel var to **all four** theme blocks and a token in the Tailwind
config.

### Type

Three families, **bundled with the app** (`@fontsource-variable/*`, imported in `src/main.tsx`):
body **Hanken Grotesk**, display **Space Grotesk** (`font-display`, headings and figures only —
never body text), mono **JetBrains Mono**. They used to be `<link>`ed from Google Fonts, which
meant a packaged or offline Octo silently fell back to the system UI font; the CSP now allows no
remote origin at all.

The stacks live in `styles.css` as `--font-sans` / `--font-display` / `--font-mono`, and
`tailwind.config.cjs` maps `font-sans` / `font-display` / `font-mono` onto those variables — so a
raw CSS rule and a utility class cannot drift apart, and the "Variable" family name (what
Fontsource registers) is stated once.

### Contrast

The ink ladder must stay **monotonic and legible on every surface it lands on**
(`ink-50 → ink-100 → ink-200 → dim → ink-400 → faint → ink-600`): body ink well past 7:1,
secondary text (`faint`, which carries most hints and metadata) ≥ 4.5:1, and the dimmest
(`ink-600`, decoration and disabled) ≥ 3:1 — measured against `bg`, `panel`, `card` **and**
`elev`, since a token that passes on the panel can still fail on a raised card. Light themes fail
the opposite way from dark ones: Daylight's `faint`, `good` and `warn` were 3:1 greys, greens and
ambers on white and had to be darkened to the 700 weights. Re-check the ladder after touching any
channel — a "more muted" token that ends up *darker* than the one above it is a bug.

### Brasa — the IDE-shell palettes (default)

`brasa` (light) and `brasa-dark` come from the Claude Design system *"Brasa"*: **ink to act, paper
to work, orange for what waits on you.** They have ONE accent, so the two legacy roles map
differently than on Signal: `accent` (execute & progress) is **ink** — work that advances on its
own needs no hue — and `agent` (wait & decide) is the **orange**. Radius 8 on controls / 12 on
surfaces, no shadows, Inter top to bottom (`@fontsource-variable/inter`, bundled). `brasa-dark` is
the same system on charcoal; it is not part of the published Brasa system, it was derived here.

Two token groups exist for the shell and are defined for **every** theme:

- `--actbar*` — the activity bar's ground and ink. Brasa makes it the one charcoal surface on a
  paper app; every other theme falls back to `--rail`.
- `--diff-*` — the diff editor's colours: **GitHub's green and red**, as full colours rather than
  channels. They are a convention readers already know, so they follow only the theme's
  light/dark side, never its accent. Also used for the `+n −n` counts and the A/D status letters.

### Signal — the brand palette

`signal` comes from the Claude Design system *"Paleta y Tokens"* and is the theme the rebranding
targets. Its rules differ from the Kiro-style themes above and are load-bearing:

- **Two accents, one role each.** Green `#76B900` = *execute & progress* (primary buttons,
  progress bars, the running dot, checks). Violet `#9B6BFF` = *agent, wait & decide* (the "it's
  waiting on you" banner, agent chips, medium priority). **Never both on the same control**, and
  violet never on a button that executes work.
- **Green is fill-only.** It measures 2.41:1 on white, so as text it is forbidden — use
  `text-accent-text` (`#A6E62E`) on grey, `text-accent-num` (`#C4F06A`) for the running timer, and
  `--accent-fg` (`#0F1400`) as the only ink on a green fill.
- **Brand grey, never black.** `--rail` `#1A1A1A` → `--bg` `#1E1E1E` → `--panel` `#232323` →
  `--card` `#2A2A2A`, plus `--raised` `#262626` for the active task / "up next".
- **Contrast floor `#A8A8A8`** (`--faint`): no interface text goes darker; mono labels ≥ 11px.
  `--ink-600` (disabled, decoration) is `#848484` — the palette's `#6E6E6E` measured 2.5:1 on a
  raised card, which is invisible rather than quiet.
- **Radius 0, no shadows.** Hierarchy is a lighter grey plus a 1px accent border.
- **Fonts**: Space Grotesk is the **display** face only. It used to be set as the body font for the
  whole theme, which made every 11–13px label harder to read than it had to be; UI text is Hanken
  Grotesk like the other themes, JetBrains Mono for labels, metadata and timers.

Two token families exist for this: `accent-text` / `accent-num` alongside `accent`, and the whole
`agent` family (`agent`, `agent-2`, `agent-text`, `agent-tint`, `agent-fg`) plus `raised` and
`danger-text`. The legacy themes were built around a single accent, so there `agent-*` aliases the
accent — semantics only separate under Signal.

**Shape and elevation are themed too**, so a flat brand needs no per-component sweep:

- `borderRadius` maps to `--radius-*` — `rounded-lg` is 8px on Abyss, 0 on Signal. **`rounded-full`
  included** (`--radius-full`): 9999px on the legacy themes, 0 on Signal, which squares the ~40
  status dots, badges, pills and avatars in one move. The palette's own status marker is a 6px
  square, so this is the system, not a compromise.
- `boxShadow` maps to `--shadow-*`. Signal sets `panel` and `card` to `none` — hierarchy there is a
  lighter grey plus a 1px border — and turns `glow` into the one halo the palette allows, a 50%
  accent hairline.
- `styles.css` has no hardcoded radii left: the scrollbar thumb and the two Prism chips read
  `var(--radius-lg)` / `var(--radius)`.

**Motion is themed too.** `transition` reads `--dur` (150ms legacy, **120ms** on Signal) and
`duration-bar` reads `--dur-bar` (300ms / **250ms**) for progress fills; `animate-pulse-dot` runs at
1.8s. Reach for `transition` and `duration-bar` rather than a literal `duration-150`.

**Density.** Signal specifies a 4px scale with 26px padding on the active card, 14–15px on panels
and a 16px column gap. Those numbers describe the source design's task board, not Octo's surfaces,
so they were **not** retrofitted across existing components — a blind sweep would have been
guesswork dressed as a system. Treat them as the rule for **new** Signal-native surfaces, and as
the reference when a specific screen is reworked with the app in front of you.

**When adding a shadow or a radius, add the variable to all four theme blocks** — a literal px or
rgba value in a component is what this indirection exists to prevent.

**Which accent, and when.** Under Signal the two accents carry meaning, so pick by role, not by
looks:

| Use | Token |
| --- | --- |
| Primary button, progress bar, running dot, check, focus ring | `accent` (green) |
| Agent identity — its chip, avatar, banner, tool-call marker | `agent` / `agent-text` (violet) |
| Waiting on the user — open questions, "Awaiting approval", a blocked gate | `agent-text`, or `warn` |
| Success, a file added | `good` · **Caution** `warn` · **Error** `danger` / `danger-text` |
| Metadata that isn't either accent — the skill chip, a run kind, a modified file | `dim` on a neutral tint |

**There are no hardcoded Tailwind palette colours in `src/`** — no `amber-500`, `emerald-400`,
`sky-300`, `purple-300`. They were a third and fourth accent that never responded to the theme;
they now map onto `warn` / `good` / `dim` / `agent`. A `bg-<colour>-500` in a component is a bug.

One deliberate deferral: `text-accent` is still used at ~190 sites for both icons and small text.
Green measures 6.5:1 on `--panel`, so it is legible — but the system reserves `--accent-text`
(`#A6E62E`) for *text* and keeps `--accent` for fill. Telling icon from text at those call sites
needs eyes on the running app.

## Brand — one creature, not a logo and a mascot

**The brand mark *is* the colony's creature — Mochi.** There is a single drawing in the app,
`OctoMascot` (`components/wide/OctoMascot.tsx`), rendered at three levels of detail; the Travel
Display uses the big two, and the main window's mark is the small one. Mochi — a cyberpunk daifuku:
lavender body, dark neon visor, antenna with an LED, circuit traces, cyan-to-magenta rim — comes
from the sibling **`cross`** project (`cross/Sources/CrossKit/Mascot.swift`, drawn procedurally in
SwiftUI), redrawn here as SVG in the same 200 × 200 box so the two apps share one creature. It
replaced the chibi octopus samurai (and, before that, the visored `OctoLogo`).

| `detail` | Size | Where |
| --- | --- | --- |
| `full` | ≥ 64px | boot splash, `OctoLoader` md/lg, Quick Start, the stage briefing, the colony's open run |
| `simple` | 40–64px | the reef, the compressed colony, `OctoLoader` sm |
| `mark` | 14–26px | every mark in the main window (see `OctoMark` below) |

`mark` keeps body, antenna, visor and eyes, and drops the circuits, cheeks, mouth, shine, halo and
extras (Cross applies the same cut below 40pt). Strokes are thickened (rim 2.6 → 6, antenna 3.2 → 6)
so the silhouette survives the downscale, and `work` shows open eyes instead of the scanning bar —
the rail's mark is furniture.

**Mochi's body is literal, its light is the theme's.** The lavender skin, cyan-to-magenta rim, visor
glass and mouth ink are fixed hexes — that colourway *is* the character, the same reasoning that
lets a tracker's brand hue escape the theme. What the eyes, antenna LED, halo and floor shadow glow
with is the state's light, a theme token per state (`work` `--accent-num`, `think` `--agent-text`,
`sleep` `--agent`/0.8, `done` `--accent-text`, `fail` `--danger-text`), so the mark is green on
Signal, violet on Abyss, and so on. CSS variables only resolve through `style`, never through SVG
presentation attributes, which is why the light is always an inline style. Gradient, clip and blur
ids are suffixed with `useId()`, because many instances share one document.

- **`OctoMark`** (`components/OctoMark.tsx`) — the mark everywhere in the main window. Props:
  `state` (defaults to `work`, the brand's resting expression; pass `done`/`fail`/`think`/`sleep`
  where the mark stands for a **run** rather than for the app), `animated`, `glow`, `detail`
  (default `mark`), `seed`. It supplies the `k-mascot-<state>` wrapper the colony's CSS keys off
  and the `k-mascot-bob` squash; `animated={false}` adds **`.k-still`**, which freezes that one
  instance, eyes included — the rail's mark is furniture and should not breathe at you all day.
  Size it with a **width class only** (`w-[18px]`, `w-11`); the drawing is square
  (`MASCOT_ASPECT = 1`) and sets its own height.
- **`OctoLoader`** (`components/OctoLoader.tsx`) — the "reading code" loader: the animated mark
  over a scrolling code shimmer + three pulsing dots. Props: `size sm|md|lg`, `label`, `showCode`.
  `sm` is 44px and takes `simple`; `md`/`lg` get `full` (halo and extras). Used for blocking states (e.g.
  Ship's summary generation); tiny inline button spinners stay `Loader2`.
- **Keyframes** — the mark's motion is the colony's motion, so `octo-squash`, `octo-blink` and
  Mochi's own `mochi-scan` (the bar sweeping the visor), `mochi-look`, `mochi-led`, `mochi-flow`
  (current along the circuits) and `mochi-thought` all live in `styles.css` under "Travel Display:
  the colony", together with `.k-quiet` (mode-wide freeze — it keeps the scanning bar, so a live
  agent still reads as alive) and `.k-still` (per-instance freeze). Only `octo-code-scroll`,
  `octo-dot-pulse` and `octo-glow-pulse` are declared in the "Brand" block, alongside **`.octo-tile`** — the app-tile background behind the mark (nav rail,
  welcome hero).
- **Boot splash** — `index.html` ships a static `#boot-splash` overlay: the same creature in the
  `work` state at full detail, hand-inlined as plain HTML/CSS with an inline copy of the keyframes
  it needs, because it paints before the bundle (and therefore before `styles.css`) exists.
  `App.tsx` fades and removes it once `restoreLast()` settles (min ~900 ms so it doesn't flash).
  **Keep the two keyframe copies in sync.** Its colours are Signal's literals — the CSP forbids
  the inline script that would read the persisted theme — so a non-default theme costs one
  brand-coloured frame.
- **Design boards & site** — `design/` and `website/src/components/Octo.tsx` show the same Mochi.
  `design/mochi/mochi.py` renders it as static SVG with Signal's literals; `design/mochi/apply.py`
  swaps any octopus left in a board for it (state read from the markup, detail from the drawn
  width), and `design/mochi/repack.py` refreshes a published canvas bundle (`0ct0-marca.html`,
  `octo-home.html`, `travel-display-fleet.html`) from its `.dc.html` sources. The `*Octo` style
  studies and the brand/Travel Display directions keep the octopus on purpose — they are the
  exploration's history, on the canvas page *Pulpo (exploración)*.
- **App icon** — `resources/icon.svg` is Mochi at the `simple` level on a **green Signal tile**: at
  32px in a dock a dark tile with a thin rim disappears, so it uses the palette's primary-button
  treatment. The halo is dropped (it muddies the silhouette on green) and a `#0F1400` outline sits
  under Mochi's own rim so the lavender body separates from the tile at 16px; the eyes take
  Signal's work light, `#C4F06A`. `npm run icon` rasterizes it to `resources/icon.png` with Electron itself
  (`scripts/render-icon.mjs`, no external SVG tooling); electron-builder converts the PNG per
  platform (`buildResources: resources`), and `main.ts` sets the dev dock icon (macOS) and the
  win/linux window icon from the same PNG.
- Live-state touchpoints use the animated mark instead of a spinner: the Assistant "Working…" bar
  and streaming avatar (`ChatPanel`), the spec drafting panel (`DraftActivity`), "Task in progress"
  (`TaskRunner`), the Runs header (`OrchestratorView`) and the Travel Display header (`WideApp`).

## Home (`views/HomeView.tsx`)

The launchpad. Under the greeting (*What are we doing today?*) sits **`JobLauncher`**
(`components/home/JobLauncher.tsx`) and under that the board. The surface **scrolls** — the stage
and the board do not fit one window — and the board keeps a minimum height of its own.

### The four jobs (`components/home/`)

Everything that starts work starts here. Four tabs — **Create a ticket · Make a plan · Run a plan ·
Bugfix / Hotfix** — pick the job; below them one block shows that job alone: its **stage** on the
left and its **form** on the right, the form carrying **exactly one filled button**. The last job
is kept in `localStorage['octo.homeJob']` (default `plan`).

- **The branch picker** (`BranchPicker.tsx`) heads the form column for every job — *Work on
  [branch ▾]* — because each job starts writing on whatever is checked out, so the branch is
  chosen **before** the work starts. It reads and acts on the **active repository** (`gitTarget()`;
  in a multi-repo workspace the `RepoSwitcher` sits beside it): the popover lists
  `git:list-branches` (newest first, shared branches tagged) with a filter, picking one is a real
  `git:checkout` (uncommitted changes ride along when git allows; a refusal goes to Home's error
  strip and nothing moves), and a filter text that is a new, valid name offers *New branch X from
  current* (`git:create-branch`, no spec). It is not spec-aware — no `specId` is sent — and
  afterwards refreshes the `git` store, so the status bar, Changes and the Hotfix line follow. On
  a shared branch (`isSharedBranch`) it says Ship will ask for one of the spec's own.

- **The start gate** (`StartGate.tsx`) is the question between pressing a job's button and the job
  starting: **which base branch, and do we pull first?** Every form hands its start to the launcher
  through `askStart({label, run, branch?})` instead of running it; the gate takes the form's place
  (the form is hidden, not unmounted, so *Back* loses nothing; changing job drops the request). It
  embeds the same `BranchPicker` and two options — *Pull first* (default, remembered in
  `localStorage['octo.startPull']`) and *Start as it is*. The pull is `git:pull-fast-forward` on
  **every** repository of the workspace whose branch has an upstream, then a refresh of the git and
  workspace stores, then `run()`. A pull that fails starts nothing and offers *Start without
  pulling*. It warns when runs are in progress, and when the spec being run has another branch; Run
  a plan re-reads its spec after the answer, because specs are files and may not exist on the branch
  picked. Not asked: *Ask*, sending an already drafted ticket, *Open Build* with nothing left to run,
  and a workspace with no git repository. The **Plan** / **Quick plan** buttons of a
  ticket ask the same thing: `TicketDetailView` shows the gate in the slide-over, and an inbox row
  opens that slide-over directly on it (`{kind: 'ticket', start: 'plan' | 'quick'}`; *Back* then
  closes it). `needsStartGate()` is the one test for whether to ask. Because a pull can bring in a
  teammate's spec, `planSpecFromTicket` refuses a ticket that already has one.

- **The stage** (`JobScenes.tsx`) is a 560×320 drawing per job that tells the job **as the app
  really does it**, in the agent board's vocabulary (cards, a `Wire` between the two things that
  are joined, a spark along it while work moves): *ticket* — a sentence is typed, Claude drafts the
  ticket and its criteria, the literal call `tickets:create` is shown, and only then a row lands in
  the tracker; *plan* — ticket → `requirements.md` → `plan.md` with its diagram and tasks by wave,
  stopping at the approval bar under the still orange dot; *run* — three agents in the `--ctx-*`
  hues take a wave in parallel, each task's cells fill as its run goes, and the next wave starts
  from the tasks it waited for; *hotfix* — a branch is cut from `main`, the pulse walks Reproduce →
  Fix → Verify while the red line turns green, and the branch goes back. **The markup is the
  finished frame**: each timeline begins by setting its own nodes back, so the still version needs
  no second drawing. It is animated with **GSAP** (a renderer
  dependency) as one looping timeline built against the scene's own nodes inside a
  `gsap.context`, reverted on unmount — only the scene on screen has a timeline. It is coloured
  from the activity bar's tokens (`--actbar`, `--actbar-ink`, `--actbar-ink-strong`,
  `--actbar-mark`, plus `good` / `bad`), the one ground + ink pair every theme defines as a
  self-consistent set, so the stage needs no palette of its own. A `ResizeObserver` scales the
  drawing to the room it has and drops the stage altogether when the block is narrower than
  780px. Under `prefers-reduced-motion` (`prefersStill()`) no timeline is created: the scene
  renders its finished frame and the form's step-in tween is skipped too.
- **Create a ticket** (`TicketForm`) — a ticket with no spec behind it. The request goes through
  `draftTicket` (`lib/ticketDraft.ts`): one **read-only** run (`source: 'ticket-draft'`, `RunKind
  'spec'`, registered in the orchestrator) whose answer `parseTicketDraft` splits into
  `TITLE:` + body. Title, description and type (Task / Bug) are then editable, and the call is
  rebuilt from what is on screen through `tickets:plan-create` (debounced) — the form shows
  `action.summary`, the tool and the literal arguments, and **Create in …** sends *that* action
  through `tickets:create`. Afterwards the form offers **Make the plan for KEY**. With no tracker
  enabled it offers **Connect Jira or Tracker** (→ Library › Tickets) instead.
- **Make a plan** (`PlanForm`) — from a ticket or a written requirement; the switch between the
  two appears only when a tracker is enabled. *From a ticket* lists the open tickets that have no
  spec yet (filterable); **Make the plan for KEY** runs `makePlanFromTicket`, *Open without
  drafting* runs `planSpecFromTicket`. *Write a requirement* is what the old composer became: a
  text area whose filled button **Make the plan** (mod+`Enter` via `isMod`) runs `makePlan`, and
  whose text actions are the composer's old four —
  - **Create and draft** — `planSpec` then `draftSpecDoc` for the first document only; it stops at
    the approval gate like any draft.
  - **Quick plan** — `quickPlanSpec`, the no-gates chain: requirements → plan back to back,
    advancing between (advancing past the plan derives `tasks.md`), landing on Build. `noStops:
    true`, so the Plan step never pauses to ask.
  - **Create spec** — `planSpec` alone: created and opened with **no run started**; the text is
    kept as `SpecMeta.brief` and shown above the empty document (`EmptyDocCard`).
  - **Ask** — sends the text to the Assistant (`chat.pendingPrompt`); an explicit action, there
    is no trailing-`?` rule.

  `makePlan` / `makePlanFromTicket` are the same chain as Quick plan with `stopAtPlan`: both
  documents are drafted with no stops and it **stops at the plan's approval bar** — the plan is
  the deliverable, and approving it is what offers it to the ticket. Plain `Enter` adds a line.
  The kind (`feature` / `bugfix`) is a guess from `specKindFromText` (English + Spanish cues)
  shown as a two-option switch once there is text; `@` still picks the agent. There is no `/`
  here: a skill name typed into this box would become the spec's name and brief.
- **Run a plan** (`RunForm`) — the specs in `build` (a plan is runnable once approved), each with
  done/total tasks and its wave count read from `tasks.md`, the **Agents at once** control (the
  orchestrator's `maxConcurrency`, 1–4 here), and **Run …**, which calls
  `ui.requestAutopilot(specId)` and opens Build — `TaskRunner` takes the request and starts Run
  all. With every task already ticked the button is *Open Build* and requests nothing; with no
  approved plan the form points at *Make a plan*. With a tracker enabled a switch adds a second
  source, **From a ticket**: the open tickets with no spec, each probed once through
  `tickets:detail` (`usePlanProbes` — three at a time, cached per `provider|key|updated` for the
  session, only while this source is on screen) and labelled with what it carries: *n tasks ·
  n waves*, *plan not approved*, *no plan*. Tickets with a plan sort first; the line under the
  list says where the plan was read from (`TicketDetail.planSource`) and *Read the plan* opens
  the ticket overlay. The one filled button follows the probe: **Run KEY** → `runPlanFromTicket`
  (seed + link the spec, advance to Build, `requestAutopilot`; a plan with no `## Tasks` first
  gets one `draftSpecDoc({addTasks: true})` run, and the spec stops on Plan if that
  still yields none), **Review the plan of KEY** → `reviewPlanFromTicket` when the tracker says
  the plan is unapproved (lands on the plan's approval bar; nothing runs), **Make the plan for
  KEY** → `makePlanFromTicket` when there is none. A plan run from its ticket is linked with
  `plan-approved` already applied, so the ticket panel never offers to post it back.
- **Bugfix / Hotfix** (`HotfixForm`) — the short path, `startFix`: always a `bugfix` spec, drafted
  through the Quick plan chain with no stops, landing on Build. **Hotfix, on its own branch**
  first creates `hotfix/<slug>` (`hotfixBranchName`: ASCII, lowercase, ≤ 40 chars) from the
  branch picked in the **branch picker** (i.e. HEAD of the active repository) through
  `git:create-branch`, recording it on the spec with that branch as `baseBranch` so the PR and
  the review target it; the line under the button names the base and suggests `main` when the
  pick is something else. A branch git refuses is
  reported in Home's error strip and the drafting goes on.

A failure in any of them lands in the one error strip under the launcher (`onError`), and a
failed create keeps the text in its box. Long chains release the form as soon as they are
launched — the spec's own surface is where the run is followed.

- **A card says the real next step.** Home reads the current phase's document for every in-flight
  spec that is not in Build; an empty one reads *not drafted yet · Draft*, not *waiting for your
  approval · Review*.

Every string on Home goes through `useT` — it was the one Spanish-only screen in an English app.

### The board

Below the four jobs, Home is **one board**, laid out in the order work actually happens.

**Inbox / Entrada** (`views/TicketInbox.tsx`, the left pane) is the open work already sitting in
the trackers, **one lane per provider** plus a separate **"Already has a spec / Ya con spec"**
lane pairing each covered ticket with its spec. That third lane is the point: the pane used to
*filter* linked tickets out, which answers "did we already start PROJ-205?" by making the evidence
vanish. Lanes collapse; the covered one starts closed, because it is evidence rather than work.

Ticket loading lives in the exported **`useTicketGroups(root)`** hook, not in the component,
because Home decides the *layout* from the answer. It does two reads on purpose:
`tickets.listProviders` is a local config read and settles **whether there is an Inbox pane at
all** (no tracker → the board takes the full width); `tickets.listOpen` talks to every tracker
over MCP and only fills it. Deciding the layout from the slow one makes the board jump sideways
seconds after paint. The hook also returns `error`: a failed load is shown as the real error with
**Retry** (and per-tracker errors with Retry / Configure), not as "no open tickets".

The open list is a **capped page** (100 per tracker), so a picker's *Find a ticket…* field does
not only filter it: **`useTicketSearch(root, query, local)`** (same file) also asks the trackers
(`tickets.search`, debounced 300 ms, from two characters) and appends what they return *after* the
local matches, so the rows on screen do not move when the answer lands. Both of Home's pickers —
*Make a plan › From a ticket* and *Run a plan › From a ticket* — use it; a hit that already has a
spec is not offered again, and the note under the list says so (*WAL-35 already has a spec*).
The **Inbox** has the same field above its lanes: the hits are regrouped per tracker and go
through `buildLanes` unchanged, so a found ticket keeps its row, its **Plan** / **Quick plan**
buttons and — when a spec covers it — its place in *Already has a spec*. While a query is typed
every lane with a match is open, lanes with none are hidden, the header counts *n found*, and
Esc or the ✕ clears it. A search can return a closed ticket; its status chip says so.

**Every tracker wears its own mark** (`lib/trackerBrand.tsx`). Octo lists work from several
trackers side by side, and a label alone makes them a uniform grey list you have to *read* to tell
apart. `trackerBrand(provider)` returns an icon plus the service's hue, keyed on the MCP server's
name first (Linear and GitHub both arrive as `generic`, which is exactly where a label tells you
least) and on the preset second. `TrackerMark` renders it, in **Library › Tickets** tabs (with the
active tab's underline taking the same hue) and on the unconfigured-server rows, on the **Inbox**'s
lane headers and on every row of the *Already has a spec* lane — the one place two trackers interleave —
and in place of the generic link glyph on a board card's ticket chip and in `TicketPanel`.

These brand hues are **the one place colour escapes the theme.** Every other colour in the app is
`rgb(var(--x))` so the four palettes can swap it; a brand hue cannot be themed without ceasing to
identify the thing it names, for the same reason a favicon does not follow dark mode. They are
mid-tone so they hold on Signal's near-black and on Daylight's white, and only ever appear at icon
size beside a label that already says the name — so they carry recognition, never meaning. The
in-house `tracker` preset takes `color: null` (inherit, i.e. the theme accent): it belongs to this
app's world and should re-skin with it.

**A ticket card carries what the tracker actually sent.** Three lines: `key` · type · status,
then the title clamped to two, then one meta line of priority (dotted, coloured by
`priorityTone` — every tracker names urgency differently and an unrecognised word gets no colour
rather than a wrong one) · mission or epic · assignee · `age(updated)` · up to two labels. Each
part disappears when the tracker sent nothing for it, so the row never pads an empty field into
something that looks like an answer. This is downstream of `normalizeTicketList` learning to read
Jira's `fields` envelope — see `subsystems.md` → Tickets; before that a Jira card was its own
ticket number twice over.

**Starting from a ticket is two plain buttons.** A row click opens **`TicketDetailView`** in the
right slide-over (`Overlay` kind `ticket`, which carries the row so the panel opens filled in and
completes as the read lands) — reading costs nothing. Each row also carries, always visible,
**Plan** (`planSpecFromTicket`, gated) and **Quick plan** (`quickPlanSpecFromTicket`, hands-off),
the same two the detail panel ends with; when a spec already covers the ticket the panel links to
it instead, because a second spec is never the offer.

This replaced **arming**: clicking a row used to "arm" the ticket and light up two phase columns
as drop targets, with the plain buttons hidden behind a hover-only eye icon. The default way in
was the one nobody could see. The arming state, the drop targets and `ENTRY_POINTS` are gone;
a spec still cannot start in the middle — there is simply no button that would do it.

**Three phase columns** (`requirements` / `plan` / `build`) hold what is in flight. A column's
rule takes its colour **from its contents, not from the column** — green when something there is
running, violet when something waits on you, grey when empty — so the board says where you are
needed before a single card is read. `done` is not a column: shipped specs live on the
**shipped shelf** (*Entregado*) below, collapsed, because finished work is reference and was otherwise taking
a quarter of the board's width.

Every card is the same four lines in the same order — state dot + kind + linked ticket + age ·
the name · what it is (`brief`, clamped) · **what it needs from you** (`toneOf`: *N agents
working* / *ready to run* / *not drafted yet* / *waiting for your approval*, with the matching
CTA). Nothing is
re-learned between one card and the next.

**Deleting one spec is local to its card.** The card's `⋯` is always visible (dim, not
hover-only) and *Delete* confirms **inside that menu** with `ConfirmButton`, naming what goes with
it (`.octo/specs/<id>` plus the mirrored run history). Shelf items have the same `⋯` (Open /
Delete). **Select / Seleccionar** is the bulk mode only: cards and shelf items grow checkboxes and
a bar rises at the bottom that confirms the delete in place, naming what is selected; *Cancel*
leaves the board exactly as it was — mode off, nothing ticked. Deleting the spec the Spec surface
is holding calls `ui.closeSpec()`.

**Analytics / Analíticas** is a deep link to **Activity › Analytics** (`openActivity('specs')`),
not a mode: `SpecsStudio` answers a question about *runs* — where the effort went — and Home is
the board you start work from.

**An empty board is one line.** With no specs, Analytics and Select are hidden, the shelf is
hidden while nothing has shipped, and the three columns give way to one sentence pointing at the
four jobs (*Write the first one* → `focusComposer()`) plus **Connect a tracker** (→ Library ›
Tickets).

The library-upgrade notice and the one-time **install-defaults** strip
(`workspace.seedDefaults()`, dismissal in `localStorage`) are both **one-line strips**
(`NoticeStrip`) above the board: they announce, they do not occupy. The second shows while
`hasBundledLibrary(skills)` is false — it tests for Octo's own format skills, not for *any* agent,
because agents are also read from `~/.claude` and a Claude Code user always has some.

## The spec flow (`views/SpecFlow.tsx`)

One continuous guided surface per spec — the whole lifecycle on one screen, in **four rows and no
more**: header → toolbar (documents only) → the document or the stage → gate bar. It used to stack
five rows of navigation (editor doc tabs, a view toolbar, a breadcrumb + phase chips, stage
sub-tabs, Review's filters), two of which were the same three-way switch.

**Where Claude is working** (`lib/specActivity.ts`). One rule across the shell: **what moves is
Claude working; still orange waits on you.** `stepOfRun` reads the step a live run is on from what
every run already carries (`source` `spec:<file>` → that document's step, `open-questions` →
Clarify, task/refine/polish runs → Build, `summary:completion` / `review` → Ship), and
`useSpecActivity` / `useWorkingSpecs` summarize the orchestrator's live runs per spec. The signal
then appears in four places, all with words beside the motion and all still under
`prefers-reduced-motion` (`.k-work-*` in `styles.css`):

- **Activity bar** — the Spec button gets a light running down its left edge (`.k-work-rail`, in
  place of the selection mark — which is white, `--actbar-ink-strong`, so the bar's only orange is
  what waits on you), a dot orbiting its icon (`.k-work-orbit`) and the step's name under
  its label; **Runs** gets the rail and orbit while anything runs. When nothing runs on the open
  spec but something on it waits on you, the Spec button carries a still orange dot — `SpecFlow`
  publishes that (a task paused on a question, read off `ActiveRun.ask`, comes first and stops the
  motion it would otherwise show) as `ui.specWaiting` (*approve Requirements*, *N open questions*, *approve the
  Plan*, *approve the Tasks*) and clears it on unmount.
- **Step row** — a step with a live run shows three bouncing dots in place of its number and a
  sweep under it (`.k-work-under`); the step that waits on you, a still orange dot.
- **The "elsewhere" strip** — when the run is on a step other than the one on screen: *Claude is
  working on Plan — drafting · 0:42. You can keep working here.* with **See Plan**.
- **Specs side view** — the row of a spec with a live run has a shimmer crossing it
  (`.k-work-row`), the dots beside its name and a second line: *Plan · drafting · 0:42*.

**Header.** Spec name + kind on the left; on the right **one ordered step row** —
**Requirements · Clarify · Plan · Tasks · Build · Ship** (a bugfix keeps its own first label) — and the
`⋯` menu. A finished step shows ✓ and is clickable, the current one is filled, a step not reached
yet is disabled with a tooltip saying what unlocks it; Ship shows ✓ once `meta.prUrl` is set.
`Step` is **local to `SpecFlow`**, derived from `ui.specStage` plus its own `planTab` / `buildTab`
state — the store's `SpecStage` type is unchanged, so `openSpec(id, stage)` callers did not move.
`⋯` holds *Check spec against the code* (the `spec-doctor` audit; it opens the Assistant so the
result is seen), *Find open decisions*, **Move this spec to** (Requirements · Plan · Build · Shipped — `moveTo` → `specs:set-phase`, any direction, no run and no hook) and *Delete spec*; it sits in the header so
it is reachable on Clarify, Build and Ship, where there is no toolbar.

**Toolbar** — rendered only while a document is on screen (`docKey`): the view switch, **Read**,
save status and the briefing-aside toggle. The Claude actions are **not** in it: they are the
panel beside the document (below).

- **Views are `edit | review`** (`DocView`). *Source* and *Cards* are gone as modes: Source was a
  read-only Edit, and Cards and Zen were both "rendered reading". **Read** opens Zen (⌘⇧Z).
  The non-edit view is the Review implementation where one exists (`SpecReview` for the plan,
  `RequirementsReview` for requirements/bugfix); for a document with nothing to review yet (a
  requirements file with no `SHALL`) — and always for `tasks.md` — it is the section-card
  rendering, labelled **Preview**.
- **The default follows the content** (`defaultViewFor`): Review when the document has content,
  Edit when it is empty — and it is **re-resolved when this spec's draft run finishes**, so a
  document that opened empty in Edit is not left showing raw markdown after Claude writes it.
  ⌘E toggles Edit ↔ Review (⌘⇧E is the Explorer, hence no shift). **⌘↵ presses the gate
  bar's one filled button** (Generate tasks / Approve / Continue — never a draft) — from anywhere
  on the spec screen except a text field outside the document (the document's own editor counts;
  the panel's prompt box has its own ⌘↵), and never while Read is open (Zen has its own Approve).

**Claude in this step** (`views/ClaudePanel.tsx`) — a 300px column at the right of every document
step and of Clarify, replacing the old *Improve with Claude ▾* menu. **Every Claude action is a
separate, always-visible option**: one row each (title, one line on what it does, its own
button), each **one run** that neither approves anything nor starts another run after it. An
action that does not apply right now stays in its row, disabled, with the reason in place of its
description — a button that comes and goes is one the user cannot learn where to find. On a
document (`DocStage` builds the list):

- **Draft** while the document is empty/stub, **Regenerate** once it has content
  (`draftSpecDoc({fresh: true})` — rewrite from the sources; in `tasks.md` ticked tasks keep their
  tick).
- **Update from <source>** — `feedback` asking to change only what the source (the brief/ticket,
  the requirements, the plan's `## Tasks`) changed.
- **Self-review** (`improve: true`, the per-doc `IMPROVE_FOCUS` checklist).
- **Fix format (n)** — `fixInstructions(report)` as feedback; disabled when nothing is fixable.
- On the plan, **Generate tasks** (`addTasks`); on requirements and plan, **Find open decisions**.
- A **prompt box** (`STEP_PROMPT_ID`): *Draft with this prompt* (`instructions` — follows the user's
  text while writing the first draft) when the document is empty, *Optimize with this prompt*
  (`feedback` — change only what is asked) when it has content. ⌘↵ inside it sends.
- **If this step changes** — what editing it does to the later steps (they show as out of date;
  nothing is rewritten by itself).
- **Versions** — `specs:versions`: every `draftSpecDoc` run snapshots the document *before* it
  writes (`specs:snapshot`, labelled by `versionLabelFor`), and **Restore** (`specs:restore-version`)
  puts one back after saving the current text as a version. See
  [`data-model.md`](./data-model.md) → *Document versions*.
- **While a run writes this document** (and for 10 s after it ends) the panel's top is
  **`RunVisual`** (`views/RunVisual.tsx`): three pictures, each drawn from the run itself, never
  decoration. **Mochi** (`OctoMark detail="simple"`) in the colony's states — `work` scanning while
  it reads or writes, `think` while its newest output is thinking, `done` / `fail` / `sleep` after —
  beside the phase in words and the current tool call, with elapsed time and **Stop**. The
  **constellation**: one dot per file the run touched, in order (`useRunFeed` tool steps — hollow
  = read, square = search, filled = write, the document itself pinned bottom-right), joined by the
  path it took; the newest pops and rings (`.k-cn-new`) and the last leg runs like a fuse. A file
  keeps its place for the whole run (seeded by its name, nudged off its neighbours). The
  **minimap**: the document's sections as bars, re-read from disk (`specs:read`) each time a write
  step targets this file, dark where the run changed them against the text it started from, the
  last-touched one pulsing (`.k-mm-cur`). All motion stops under `prefers-reduced-motion`.
- The footer carries the skills every run here injects: the base ones, plus on the plan the
  **detected domain skills** as chips that can be clicked off. Those ride on *every* plan run
  started from this screen, the first Draft included.

**Empty document.** `EmptyDocCard` (`SpecDocument.tsx`) sits above the empty editor with the
user's brief (`meta.brief`) and **three separate options** — *Draft with Claude* (one run, from
the sources), *Draft with a prompt* (focuses the panel's prompt box) and *Write it yourself*
(focuses the editor). Nothing starts by itself. The first stage's draft passes `meta.brief` so
the text typed on Home grounds it.

**Out of date** (`electron/shared/docBasis.ts`). When a run writes `plan.md` or `tasks.md`
(`recordBasis` in `draftSpecDoc`, and main when it derives `tasks.md` at the Plan gate) the hash
of its source is stored in `SpecMeta.docBasis` — `planBasis(requirements)` for the plan,
`tasksBasis(plan)` (the task lines of its `## Tasks`, ticks and emphasis stripped) for the tasks.
`SpecFlow` compares it with the source as it is now: the plan is stale when the requirements
changed since; tasks are stale when the plan's task lines changed **and** `tasks.md` no longer
matches them (`tasksMatchPlan` — so a task added or cancelled from Build, which edits both, is not
flagged). A spec with no recorded basis is never flagged. A stale step gets a still orange dot in
the step row and a strip above the document with three equal options — **Regenerate**, **Update
only what changed**, **Keep as it is** (`specs:set-flow` with the current basis). Nothing is
rewritten by itself.

**Gate bar** — one row (the flow has **three gates**: Requirements, Plan and Tasks; Build is work,
not a decision). Left: what waits on the user, the reason when Approve is blocked, and the format
check as **one line** (`N format issues · show`). Then **← <previous step>** (on Plan and Tasks).
Right: exactly one filled button — **Approve <stage> → <next>** once drafted, **Continue →**
when the gate was already passed, none while the document is empty (the ways to write it are the
card's and the panel's options). **Approving only approves**: it never starts a run — it used to
draft the next document too, so one click did two things and the second could not be declined.
**Approve advances the phase AND navigates** (`specs.advance` + `setSpecStage`; the Plan gate
lands on **Tasks**, not Build) — it first writes any keystrokes the 400 ms autosave is still holding
(`writePending`, so what is approved and what the next draft reads is what is on screen), then
reads the spec and navigates **without awaiting the workspace refresh** (`refreshSpecs` runs
behind). The step it opens shows a **transition strip** — *<Step> approved · No run was started*
with **Undo approval** (`specs:set-phase` back exactly one gate, or `tasksApprovedAt` cleared) and
×. **The Tasks gate** is `tasksApprovedAt` (`specs:set-flow`): the Tasks step shows `tasks.md`
(Edit | Preview) and *Approve tasks → Build* while the spec is in `build`, nothing is ticked and it
is unset. It is advisory — Build is not locked on it, because Home's *Run a plan* and Quick plan go
straight to the board; a ticked task counts as approval. Reloads nobody waits on — a run finishing, the store's phase moving, a task ticking — go
through `reloadSoon` (coalesced, 120 ms), runs the orchestrator knows belong to *another* spec
are ignored, only the newest read is applied (`loadSeq`), and a read that changes nothing
re-renders nothing (`sameFiles`). The **Plan gate has a hard precondition**: approving it derives `tasks.md` from
the plan's `## Tasks` section, so a plan without one cannot be approved (`extractTasksSection` from
`electron/shared/planTasks.ts`) rather than dropping the user into an empty Build. That is the usual
state of a plan **written with another tool** and pasted in, so the bar's filled button becomes
**Generate tasks with Claude** (also a row of the Claude panel):
`draftSpecDoc({addTasks: true})` runs `addTasksPrompt` *instead of* the drafting prompt — add or
convert the one `## Tasks` section, change nothing else — and the user then reads and approves as
usual. Past the gate it is not offered: `tasks.md` is already Build's own copy. Whenever an orchestrator run with `source: 'spec:<file>'` is live for this spec,
**`DraftActivity`** shows it on the document itself — following a draft never requires the Runs
panel. On an empty (or stub) document it takes the document's place (`variant="stage"`): the
mascot, the phase in words (*Exploring your code* / *Writing plan.md* / *Running a command*, from
the newest tool call), the elapsed time, chips for the **agent**, the **model** (the run's own, or
the Settings default by its discovered label — never just "default") and each injected skill,
counters (files read · searches · writes · commands) and the last steps as they happen, newest at
full strength, with **Stop** and *Full transcript* (the Assistant). Over a document that already
has content (a revision) it is a one-line strip with the same phase, time, current step, agent and
model, and *Show steps* opens the feed. The feed is `useRunFeed(requestId)` (`lib/runFeed.ts`),
read back from the chat message the run streams into (`ChatMessage.runId`, set by `draftSpecDoc`)
rather than from `claude:event`, so a spec opened halfway through a draft started from Home still
shows it from the first step; `toolHeadline` / `proseLine` there are shared with the task board's
cards. A failed draft is a strip above the document (*See the run* / *Open Settings*).

**Clarify is a step, and it is skipped when there is nothing to ask.** Approving Requirements goes
to Clarify only when there are open questions; with none it goes to Plan — **without drafting it**:
the empty Plan offers its options (the card, the panel) like any empty document.
Clarify stays reachable from the step row once Requirements
is approved. The plan run itself still **clarifies before drafting** (Cursor's Plan Mode
behaviour): when a decision would materially change the plan and `## Resolved Decisions` does not
cover it, the run writes 1–4 questions into the requirement file's `## Open Questions` and stops
without writing `plan.md`. `SpecFlow` then moves to Clarify — **only** for this spec's `spec:plan`
run that ended with `plan.md` still empty and questions open (new ones, or ones it found still
unanswered) — under a dismissible strip: *Claude stopped before planning to ask N questions.*
**A finished run over a still-empty plan is never silent**: with no question to answer, the gate
bar's status line says the run wrote nothing and that the next draft will not stop. Either case
sets `planAsked`, as does a question finder that came back empty, and from then on the gate bar's
Draft passes `noStops` — the asking round is spent, so pressing Draft again cannot loop. It only
ever stops once, and Revise / Improve / Quick Plan (`noStops`) never stop at all.
`SpecFlow` also reloads when **the workspace store's phase for this spec changes**, not only when
a run finishes: `runPlanFromTicket` and Quick plan advance the spec themselves and then navigate,
and a flow still holding the old phase showed *Build is locked* over a spec already in Build.
`parseOpenQuestions` is tolerant for the same reason: a numbered or un-boxed item counts when it
is a question (`1. Which store?`), and `- [ ] None` / `N/A` / *Ninguna* is a filled-in empty
section, not a question that sends a simple spec to Clarify to answer the word "None". The plan's own shape (areas +
literal contracts + `## Critical Decisions`) is documented in
[`data-model.md`](./data-model.md#planmd-anatomy-cursor-style).

**Build** renders `TaskRunner` — the tasks as the **agent board** (`components/build/AgentBoard.tsx`,
the default) or as a **board sorted by state** (`components/build/TaskBoard.tsx`), beside the task
it is pointed at, with the **connected flow** of dependencies (`components/build/TaskFlow.tsx`) one
click away. A third view, the **lanes** (`components/build/TaskLanes.tsx`), shows the same tasks on a time
line. All of them sit on the activity bar's tokens (`--actbar*`) like Home's stage, take the same
props, and scroll inside their own container. Which one is up is `TaskRunner`'s `boardView`
(`'agents' | 'columns' | 'lanes'`), kept in `localStorage` as `octo.buildView`; each has buttons
for the others (**Agents** / **Lanes** / **By state**).

- **The lanes say when** — one lane per agent (same hues and icons as the agent board:
  `agentTones` / `agentIcon` / `Avatar` are exported from `AgentBoard.tsx`), one bar per **run** of
  a task. **Nothing is estimated:** a finished bar is a `runs` row (`history:list-runs` for the
  spec, `source` = `task:` / `refine:` / `rework:` + the task id, its real `started_at` /
  `ended_at`; `error` → failed, `cancelled` → dashed), a growing one is the live run's own
  `startedAt` from the view, ending at the green *now* line. Rows still marked `running` in the DB
  are skipped — they are either the live run or one the app was closed on. The list is re-read
  when any task changes state (and once more 1.5 s later, since the row closes after the event).
  Silences longer than 4 minutes are **folded** into a hatched 52px break labelled with what was
  skipped, so yesterday's wave does not squeeze today's into a sliver; no stretch is drawn narrower
  than 56px. Two tasks of one agent at the same time take two rows of its lane. A task with no run
  waits in its lane's **Not run yet** queue (dashed = locked); a finished task with no run on
  record is counted in a footnote. Under the lanes, one row per running or failed task carries the
  action (Stop / Answer / Retry), or *Next · Start task* when nothing runs. A click selects the
  task for the side panel, a double click opens its run. No IPC was added.

- **The agent board is three kinds of row joined by lines** — who works, on what, what came out.
  *Agents*: every agent a task has or will get (`agentOf`, built in `TaskRunner` from the run's own
  agent or the same `routeAgent` call the run will make), with done/total and a green dot while one
  of its tasks runs. *Tasks*: one row per wave; a card carries the state icon, the task, its agent
  in the agent's hue, one line (the run's last line / the error / the question / what it waits
  for), a 16-cell bar that is **the run's last lines** (a tool call brighter than text — never a
  made-up progress figure) and one action. *Written, not committed yet*: the folders this spec's
  task runs wrote, from the git store's `authors` (so it empties on commit; six at most).
  Hues are the four `--ctx-*` tokens in order of first appearance, with `spec-task-executor` in
  neutral ink; green stays "done/running", the mark colour and `bad` stay "waits on you".
- **The board is measured, and centred.** A `ResizeObserver` reads the room; the board is as many
  columns as its widest row needs (or as fit at 212px), every card the same width (≤ 340px), and
  the block is centred with a 34px margin kept free on each side. Rows are `flex` and centred too,
  so three agents sit over the middle of five tasks instead of against the left edge.
- **The lines are measured too.** A layout effect reads every `[data-ab]` box and one SVG behind the
  cards draws the edges: agent → task solid in the agent's hue, task → task dashed until the
  dependency is done, task → folder. Between neighbouring rows a line goes down-across-down in its
  own lane in the gap; past a row of cards it goes **round the block**, down the free margin on the
  side its target is nearer to — rows are centred, so no column gutter lines up from one row to the
  next, and a line that came out from under a card would read as that card's. **An agent's line is
  drawn at rest only where work is** (the wave in turn, and any task that runs, asks or failed);
  the others appear while a card they touch is pointed at — otherwise the board is a web. Cards are
  opaque (`.k-ab-card`). A **spark** (`.k-ab-spark`) exists only while that run is live and not
  paused on a question; under reduced motion there is none. Hover or focus sets the highlight:
  edges and cards not joined to it fade.

- **The board is four columns — Blocked · Ready · Running · Done** — and a task sits in the column
  for its state (`locked` / `ready`, `queued` and `failed` / `running` / `done`; `queued` is a ready
  task with every parallel slot taken, and a failed task leads *Ready* because it waits on you).
  *Ready* and *Running* hold **cards** (id, the task, one line, one action — **Start task** /
  **Retry** / **Stop**); *Blocked* and *Done* hold **chips** two abreast (id + task, what it waits
  for in the tooltip), so a plan of thirty tasks still fits. *Run wave N* sits in *Ready*'s header
  while the current wave has something to start.
- **A task is one element for its whole life, placed by arithmetic** (`layout()` returns `calc()`
  strings over column percentages), so a change of state is the card
  travelling to its new column on a CSS transition (`.k-board-item`). The agent's dot and the tick
  pop in (`.k-board-pop`), a failure shakes once (`.k-board-shake`), a running card's strip sweeps
  because a run reports no percentage; all of it holds still under `prefers-reduced-motion`.
- **Dependencies opens the connected flow in the board's place** (`graphOpen` in `TaskRunner`;
  *Back to the board* or Esc closes it): one column per wave, one block per task and one wire per
  dependency (`ParsedTask.dependencies`; a wire only runs forward, and a dependency inside the same
  wave bows through the gutter). It is the same live state, drawn `compact`: one line per block
  (id, task, state) so a plan of thirty tasks shows its wires without scrolling; selecting a block
  points the side panel at it, which is where its actions are. `TaskFlow` without `compact` still
  draws the full block (agent, the last three lines of the run, Start / Stop / Retry). The motion
  is Home's stage on GSAP: the dot lands and bursts, the tick pops, the wires leaving a finished
  task draw themselves green, a failed block shakes.
- **The board measures one thing — its own width** (a `ResizeObserver`, rounded to 20px): the two
  card columns split what the chips leave and an empty one steps aside for the other (`shares`),
  and a chip column goes one to three abreast, dropping the task's words when there is no room
  for them (`chipFit`).
- **The side panel (`TaskFocus`) reads one task in full**: the whole description, agent,
  dependencies, the run's lines so far, the error, and the actions a card has no room for —
  **Refine** (the feedback form lives here) and **Open the task** (`TaskInspector`). It follows the
  work (running → failed → next ready); clicking a card pins it, *Follow the running task* lets go.
  Double-clicking a card opens the inspector directly.
- **A task that asks is answered where it is.** `RunQuestionForm` shows the question its run is
  paused on — Claude's options (several when the question allows it) and a free-text box — in the
  side panel, the inspector and the Runs tab. The card leads *Running* with an orange border, the
  question and **Answer**; nothing on it moves, because it waits on you. A strip under the header
  names every paused task, and the panel goes to one before anything else. Half-written answers are
  kept per question, so looking at another task loses nothing.
- **The lines are read off the stream**, not stored: `TaskRunner` keeps the last 40 `tool` / `text`
  deltas per task (prose is rebuilt line by line from token fragments, flushed every 120 ms), so
  they are empty after a remount until the next line arrives. The transcript of record is the
  inspector's.

- **Header**: the progress line(`7/12 tasks · wave 2/4` + bar) — the raw file is the **Tasks** step now, not a switch here —
  and **Run all** (autopilot) as the only filled button. **More ▾** holds *Run next task*,
  *Improve tasks with Claude* and the *Parallel agents* stepper; *Run wave* is a quiet text button
  on each wave's column heading. Stop / Unblock appear while they apply.
- **A running block says how long it has been going** next to its state; `ActiveRun` carries
  `startedAt` but not the output, which is why the lines above come from the stream.
- **A failed task is a state, not an absence**: the card is derived from the orchestrator log
  (`FinishedRun.error`, latest run per task), so it survives a remount, shows the error's first
  line, and clears itself on a later success. Autopilot stopping on a failure leaves a line under
  the header naming the task. *Stop* on a running card cancels that run only and settles its slot
  in the wave, so the rest keeps going.
- A spec **reopened** with every box still ticked does not auto-advance again — only a completion
  seen in this mount does; the header's *All complete — open Ship* advances it explicitly.
- Clicking a block opens `TaskInspector`.

**Ship** (`views/ShipView.tsx`, still mounted as `<ShipView meta onReopen />`) is the last step of
the row, reached from it, from `TaskRunner`'s `onShip`, or automatically when the last task
completes and the spec auto-advances to `done`. It is **a numbered stepper in the order the user
acts** — it used to be laid out bottom-up, with *Create pull request* disabled above the commit
that enabled it and three accent-filled buttons at once:

1. **Branch** — create `feat/<specId>` when on main/master (a quiet *Ship from main instead* keeps
   that path open).
2. **Commit** — the shared `CommitBox`, message prefilled from the summary.
3. **Code review** *(optional)* — `review/CodeReviewPanel.tsx`; never blocks, and its action is
   secondary (see `subsystems.md` → Code review).
4. **Pull request** — `PrComposer`; once it exists the folded line shows `PR #n` with *Open on
   GitHub* and *Merge…* (`ConfirmButton` + `github.mergePr`).
5. **Tracker** — `TicketPanel`, only when the spec has a linked ticket or a tracker is configured.

Exactly **one step is current** — the first incomplete required one — and only it shows a filled
button; a finished step folds to one line with its result and reopens on click; later steps are
visible but quiet, each saying what it waits for. Step bodies stay mounted while folded, so a
draft message or a review in flight survives. Step state is derived, not stored: the `git` store,
`SpecMeta` (`lastCommitHash`, `prUrl` / `prNumber` / `prState`, `review`, `ticket`) and the
`ReviewStepState` that `CodeReviewPanel` reports through `onState`. The auto-generated recap
(`CompletionSummary` → `<spec>/summary.md`, with *Regenerate*) is a `.k-split` aside beside the
stepper; the completion headline prints once; *Reopen Build* is a quiet link. Before the spec is
`done` the step shows a note instead of auto-generating a summary.

### Changing a task that cannot be done (`reworkTask` in `TaskRunner`)

*Refine* re-runs a **finished** task with feedback. Its counterpart for a task that is not done —
it cannot be built as written, or it turned out to be wrong — is **Change the task** in the task
panel (`TaskFocus`, shown for a task that is neither done nor running). It takes a sentence and
starts one run (`source: 'rework:<id>'`, kind `refine`, the planner agent routed for `tasks`, the
planning model) that edits **documents only**: it rewords, splits or replaces the task line in
`tasks.md` keeping its id and its `AC-n` citations, mirrors the change in `plan.md`'s `## Tasks`,
and appends a `### Critical Decision — T3: …` saying what changed and why. It writes no code; the
task is then run as usual. In a multi-repo workspace it runs at the workspace root, so it can
retarget the task to another repository.

A multi-repo workspace adds one more thing to this panel: a task with no repository tag (or an
unknown one) shows one chip per repository, and picking one writes the tag (`setTaskRepo`).

### Cancelling and adding tasks by hand (`lib/tasks.ts` + `build/NewTaskForm.tsx`)

Build edits the task list without a Claude run. All three are pure text edits in `lib/tasks.ts`,
applied by `editTaskList` in `TaskRunner`, which **reads `tasks.md` from disk first** (a run may
have ticked a box since the screen loaded) and mirrors the same edit into the plan's `## Tasks`
through `inPlanTasks`, so the plan keeps naming the work that is there.

- **Cancel task** (task panel, for a task neither done nor running; confirmed in place) →
  `cancelTask` turns the box into `- [-] T3: …`. No other parser in the app accepts that box, so
  everywhere else the task is simply gone: it is not counted, nothing waits for it, and a spec
  whose remaining tasks are all ticked advances to `done` as usual. `parseTasks` returns these
  lines apart, in `doc.cancelled`, and Build lists them under the flow with **Restore**
  (`restoreTask`). A cancelled id is still a known id to the format check and is never reused.
- **New task** (toolbar) opens `NewTaskForm` in the side panel's place: description, wave (an
  existing one or a new one after the last), optional `@agent`, optional *waits for* ids, and —
  in a multi-repo workspace — the repository, required. It shows the literal line before writing
  it (`taskLine`), `addTask` appends it to the wave with the next free id (`nextTaskId`), and the
  task is selected, **not started**. Adding or restoring on a shipped spec sets its phase back to
  `build`.

### Ship's Branch step (`ShipSteps` + `lib/branches.ts`)

The step is *done* only on a branch of the spec's own. On a **shared** branch — `isSharedBranch`:
`main`, `master`, `develop`/`dev`, `trunk`, `staging`, `production`, `release/…` — it is the
current step and shows an **editable name** (default: the spec's recorded branch, else the one
another repository of the spec uses, else `feat/<id>`; `branchNameProblem` blocks what git would
refuse) beside **Create branch from <current>**. `git:create-branch` cuts it from HEAD, so
uncommitted work rides along, and records `baseBranch` (the branch it was cut from) on the spec's
state for that repository. `PrComposer` starts its base on that branch and `CodeReviewPanel`
diffs against it, so work cut from `develop` is reviewed against and proposed to `develop`.
*Ship from <branch> instead* stays as the explicit way out, and on a branch of your own the step
offers *Create another branch…*.

### Committing (`components/CommitBox.tsx`)

**One commit box, three mounts** — Changes, Ship and the Repository panel used to have three boxes
with three behaviours (one never pushed, one pushed whenever an origin existed, one said "Commit
all & push"), and all three silently staged everything when nothing was ticked. `CommitBox` has
the message field, a sentence saying **what will be committed** ("3 staged files" / "all 5 changed
files — nothing is staged"), an explicit **Push after commit** checkbox (only with an origin;
`localStorage['octo.commitPush']`, default on), ⌘⏎ via `isMod`, and inline errors. The button
names what will happen — **Commit** or **Commit and push** — and a commit that lands with a failed
push is reported as both. It reads the `git` store; `stageAll` is true only when nothing is staged.

`lib/specActions.ts` is the shared drafting layer (extracted from the old SpecEditor hooks):
`draftSpecDoc({meta, files, file, brief?, feedback?, improve?, noStops?})` returns a promise that
resolves when the run finishes, so `quickPlanSpec` can chain phases; `noStops` (implied by
`feedback` / `improve`, passed explicitly by Quick Plan) disarms the Plan step's
clarifying-question round — see below; `planSpec`, `polishSpec`,
`specNameFromText`, `specKindFromText`, `firstStageFile` round it out. All of it streams through
the same chat/orchestrator registration as before.

## Activity (`views/ActivitySurface.tsx`)

Four tabs, generated from `ACTIVITY_VIEWS`: **Analytics** (`SpecsStudio`: where the effort went —
counts by phase and kind, run totals, error rate and time spent from the `runs` table, plus a
per-spec detail with recent runs, the phase-advance timeline and a delete confirmed in place.
Mounted only while the tab is open, because it queries the history DB on mount and Activity stays
mounted for the whole session), **Context** (`ContextStudio` — see *Context viewer* below), **Reviews** (`review/PrReviewStudio.tsx`: open PRs on the
left-hand list; the selected PR — checked out into a local worktree — under two tabs, **Files
changed** (`review/DiffFiles.tsx`, GitHub-style diff with findings inline) and **Review** (summary,
findings, the confirm-then-post step); kept mounted so a review in flight survives a tab switch)
and **Graph** (`AgentGraphView`).

A spec's detail in Analytics opens with **Context used per task** (`views/ContextChart.tsx`): one
bar per task for the largest prompt its last run handed the model (`runs.context_tokens`), with the
share of that model's window in the label, a *nearly full* mark past 75%, and the spec's measured
tokens in / out, cache share and cost above it. The axis ends at the window once any task uses a
quarter of it; below that it zooms to the largest task and says so, because bars drawn against a
1M window would all be one pixel. A bar opens its run. Runs recorded before the usage columns
existed are simply absent.

### Context viewer (`views/ContextStudio.tsx` + `lib/contextBudget.ts`)

**Activity › Context** answers *what is loaded, and where can it be cut*. It has two sides that
never mix: an **estimate** read from disk (`context:inventory` — characters ÷ 3.5, always shown
with `≈`) and what the backend **measured** (`history:run-usage`). The design lives in the Claude
Design canvas *Octo — Context viewer*; the screen is that canvas in theme tokens.

- **The window** — the model's whole window to scale, with the 75% compaction line, and under it a
  *lens*: the loaded sliver opened to full width (a `clip-path` wedge joins the two). Segments are
  the fixed load by who carries it (Claude CLI · memory files · steering) plus the **agent** and
  **skills** of the step picked in the selector (Chat · Requirements · Plan · Task · Review),
  resolved with `explainRoute` / `routeAgent` — the router a real run uses.
- **Per step** — one row per step on a shared scale: fixed load, the step's agent + skills, a mark
  at the **median measured peak** of that step's runs (`stepOfRun` classifies by `runs.source`),
  and a hatched stretch between the two: what the run read with its tools.
- **Where to cut** — `advise()`: deterministic rules over numbers that are on the screen (a file
  loaded twice, a memory file past 4k, always-on or pinned steering, an agent body past 2k, MCP on
  for runs, runs past 75% of the window, a measured floor far above the inventory). No model is
  called. Each carries a ceiling saving and a link (`openFile` / `openLibrary`).
- **Sources** — every source with who loads it (**CLI** square tag / **Octo** rounded tag — shape,
  not colour), when, and its size. **Heaviest runs** — the largest measured peaks; opening one
  runs `splitSystemPrompt` over the run's stored `system` to show steering / skills / agent /
  instructions / prompt, and how much of the peak was everything else.

**One colour and one icon per kind of context** (`CTX` in the view, `CtxType` in the lib): Claude
CLI = ink + `Terminal`, memory = blue + `FileText`, steering = teal + `Compass`, agent = violet +
`Bot`, skills = pink + `Zap`, MCP = grey + `Plug`. The same pair marks that kind everywhere — a
segment of the window, its card, a stacked step bar, a suggestion's tile, a source row. The hues are
the `--ctx-*` tokens in `styles.css` (Tailwind `ctx-*`): like `--diff-*` they follow only the
theme's light/dark side, because a hue that names a category must not change with the palette. None
is orange — the accent (`agent`) stays for what waits on the user: the saving pill of an actionable
suggestion, the compaction line, a duplicate. `splitSystemPrompt` mirrors
`composeSteeringSystem` and `skillSystemBlock`: change either block's header and update it.

**Runs, History and Terminals are not here.** They live in the panel under the editor (see *The
IDE shell*). `OrchestratorView` — a status strip with Stop all (confirmed in place) and the
concurrency control, live runs as a `.k-cards` grid, the recent-activity log in a `.k-split` side
rail — and `HistoryView` — stat tiles plus a table of runs whose rows open the run viewer — are
the same components, mounted once.

The analytics view has **one name**: *Analytics* in the tab, its header, ⌘K and Home's button (it
was "Specs", "Spec Manager", "spec analytics" and "Analíticas"). The tab id stays `specs`.
Deleting a spec exists here and on Home; both clear `ui.activeSpecId` when the deleted spec is the
one the Spec surface is holding.

## Library (`views/LibrarySurface.tsx`)

The consolidated background-config surface: a left sub-nav (from `LIBRARY_SECTIONS`) mounting one
studio per section, with **Routing last under an "Advanced" caption** — a typical user never needs
it. Shared chrome (`ListSearch`, `ListGroupLabel`, the button classes) is in `ModuleShell.tsx`;
helpers in `lib/library.ts`.

**One install action.** A strip above Agents / Skills / Hooks / Steering carries **Install or
update Octo's defaults** (`workspace.seedDefaults()`) and always reports what it did
(`seedSummary`: created / upgraded / kept). The four per-studio "Seed defaults" buttons are gone:
each installed all four kinds while sitting in one studio, and only one of them said so.

**The studios share one shape** — list on the left, detail on the right, the same verbs in the
same place (New · Edit · Delete), the same in-place delete confirm. Steering was the model.

- **Agents** (`AgentsStudio`) / **Skills** (`SkillsStudio`) — create is an inline form (*Create* /
  *Create and edit*), not a modal. **Edit file** opens the `.md` / `SKILL.md` as an **editor tab**
  (`openFile`) — the old "Open file" showed a read-only overlay of the body already on the page.
  **Delete** (`agents:delete` / `skills:delete`, see `ipc-contract.md`) confirms with
  `ConfirmButton` naming the path; deleting an agent also clears its pins and the Assistant's
  selection, deleting a skill its `disabledSkills` entry. The pin grid left Agents: a line reads
  *Pinned to: … — change in Routing*. Skills are grouped Project / Global. `AgentViewer` /
  `SkillViewer` still exist for the overlay (opened from the stage briefing, Quick Start and
  `LibBadge`).
- **Hooks** (`HooksStudio` + `HookEditor`) — list left, the form right, **single click selects**
  (no double-click, no slide-over). Triggers show their labels instead of raw ids, a title is
  required, Save is dirty-aware, there is one *Generate with Claude* (the list refreshes and
  selects the new hook when the run settles), and *Run now* shows running / done / failed. A
  global hook has no Delete — `hooks:delete` removes project hooks only — and saving one writes a
  project copy, which the form says.
- **Steering** (`SteeringStudio`) — as before, with the inclusion modes in plain words.
- **Tickets** (`TicketsStudio`) — *Sign in* and *Connect & read tools* appear once, on the status
  line that says what the next step is. The empty state is actionable: the exact `claude mcp add`
  commands with a copy button, *Open a terminal* and *Check again*.
- **Appearance** (`SyntaxStudio`) — **App theme** first: six swatch cards from `THEME_SWATCH`
  (`stores/theme.ts`; literal rgb values copied from `styles.css`, because an inactive palette
  cannot be read from CSS variables), the current one marked. Then **Code syntax**: file-viewer
  colour themes + installable languages.
- **Settings is no longer a section of Library** — see *Settings* below. `SettingsView` still holds
  the controls, as six sections: **Connection** (backend, API
  key, CLI status; one line says the key field appears with the Anthropic API backend, and *Save
  and check* validates the key through `useModels.refresh` — the existing `models:list` call, no
  new network path — showing *Key accepted* or the error), **Models** (global model + **planning
  model**), **Repository** (project directory + GitHub status), **Advanced** (permissions, the
  **parallel agents** stepper — the same `maxConcurrency` as the Runs panel — and a link to
  Tickets where the read-only MCP list used to be), **Voice**, and a **Danger zone** (`DangerZone`) that
  wipes the specs on disk and the history DB — two toggles with live counts from `data:usage`, a
  this-project / every-project scope for the history, a typed `RESET` confirmation, and a hard
  block while any run is in flight. On success it calls `ui.closeSpec()`,
  `orchestrator.clearLog()` and `workspace.refreshAll()` so nothing in the UI points at deleted
  data.
- **Routing** (`RouterStudio`, under Advanced) — the **read-only "why was this agent chosen"
  explainer**: the routing playground (real `explainRoute` + ranked candidate scoring) plus a
  collapsed **Advanced** disclosure with the per-step agent pins and the single skill-injection
  toggle. *Reset routing settings* is confirmed in place and says what it resets (pins, the toggle
  and the disabled skills).

## Settings (`views/SettingsSurface.tsx`)

A surface of its own (`Surface 'settings'`, a button in the activity bar, `ui.openSettings(section?)`,
one ⌘K entry per section). It used to be Library's last section; `openLibrary('settings')` now
redirects here and `settings` is gone from `LIBRARY_SECTIONS` (the id stays in `LibrarySection`,
so callers and the guides' `goto: library:settings` did not have to move).

- **An index and one section.** `SETTINGS_SECTIONS` = Connection · Models · Repository · Advanced ·
  Voice · Danger zone (`ui.settingsSection`). The index on the left says what each section
  *decides*; under `lg` it becomes a scrolling row.
- **Each section is a how-to**, in this order: a lead paragraph (what the section is for and when
  you need it), **How to set it up** — numbered steps in the order you take them —, **The
  settings** (`<SettingsView variant="page" section={id} />`: that one group, with no heading of
  its own) and **Go further** (the full guide in the non-modal overlay, and the screens the
  section points at). The copy lives in `copy()` in the same file. **A step names a control by the
  words on it**, in both languages — rename a control in `SettingsView` / `VoiceSettings` and its
  step changes here in the same commit.
- `SettingsView` without `section` still renders everything (the `panel` variant).

## affectUI components (`src/components/ui/`)

The free, MIT-licensed components of [affectUI](https://github.com/flohoeller/affectui) (clean
style), copied **unmodified** with their licence (`LICENSE-affectui.txt`; rules in the folder's
`README.md`). Each is one `.tsx` that injects its own CSS through React 19's
`<style href precedence>` — which is why the renderer is on **React 19** and why the CSP's
`style-src 'unsafe-inline'` matters to them.

| File | Used by |
| --- | --- |
| `switch-clean` | every on/off setting: Settings (permissions, Danger zone), `VoiceSettings`, `HooksStudio`, `SyntaxStudio`, `RouterStudio` |
| `segmented-control-clean` | Activity's tab strip |
| `tips-panel-clean` | Settings › *Go further* |
| `kbd-clean` | shortcuts inside Settings' steps |
| `empty-state-clean` | the History tab with no runs |

- **Never edit a file there, and never restyle one from outside** (no Tailwind classes reaching
  into it). Content and props only.
- **They follow the six palettes through tokens.** `styles.css` → *affectUI design tokens* maps
  `--aui-ink`, `--aui-surface`, `--aui-primary`, `--aui-border`, `--aui-radius`… to Octo's own
  (`--ink-50`, `--card`, `--accent`, `--line`, `--radius-md`…) once, on `:root`; a theme changes
  them by changing its own tokens. Shades a component does not read from a token switch on a
  `.dark` class, which `stores/theme.ts` sets for every palette but Brasa and Daylight.
- **They sit on the page ground, not on `--actbar`.** Home's stage and Build's boards are dark in
  every theme; a component themed for paper would be wrong there, so those keep Octo's own parts.
- **Their own text is English** (the Tips panel's `n/m done` counter): a prop that is not there
  cannot be translated without editing the file.
- **Only free items.** The agent components (Agent Board, Agent Tree…) are affectUI Pro: paid, not
  in the repository, and not ours to reconstruct. `build/AgentBoard.tsx` is Octo's own component,
  written from the idea of such a board over Octo's data.
- Adding one: copy `components/<slug>-clean.tsx` from the repository, use it, add a row above.

## Agent routing — `src/lib/agentRouter.ts`

Content-aware selection of which installed agent runs a piece of work. **Precedence:** per-task
`@agent` → chat override → **user pin** → best-matching installed specialist (workspace-scope
bonus; task execution is local-first) → bundled default → generic. `routeAgent` returns a
`RouteReason`. The scoring weights come from `useModuleConfig` via `setRouterConfig` — they are
constants by default with no UI. `scoreAgents` / `explainRoute` expose the full decision and power
Library › Routing's playground and the task-row "why" popovers.

## Skill injection — not just labels

`SkillMeta.body` carries the full `SKILL.md` text. `skillSystemBlock` / `skillSystemBlocks`
build prompt blocks prepended to the system prompt. **Three skills, three jobs**, and a run can
carry all of them (de-duplicated by name):

| Selector | What it contributes | Where it is injected |
|---|---|---|
| `routeSkill(specKind)` | the stage-and-gate framing for the whole spec (`sdd-feature` / `sdd-bugfix`) | spec drafting, task runs |
| `routeFormatSkill(file)` | the literal document shape Octo's parsers expect (`spec-{requirements,bugfix,plan,tasks}-format`) | spec drafting, and task runs as `tasks` — a task edits `tasks.md` and `plan.md`'s Critical Decisions |
| `bestSkillByText(taskText)` | a confident domain match, if any | task runs only |
| `matchingSkills(text)` | **every** domain match above the threshold, ranked | every plan run started from the spec screen (chips at the foot of the Claude panel) |

`matchingSkills` exists because drafting a plan is a different question from running a task: a
feature can be a frontend *and* a database change at once, and the plan has to be right about
both, whereas `bestSkillByText` answers "which single skill fits". Same scoring and threshold, so
a skill that would win a task is exactly one that shows up here; the bundled SDD and format skills
are excluded, since listing them as a "detected match" would misrepresent why they are injected.

**The Claude panel's footer** (in `SpecFlow`, plan document) shows the
detected skills *before* the run, and every plan run from that screen — the first Draft included —
carries them — a plan written with a skill you did not expect is worse
than one written without it. Detection is substring-based and will occasionally offer a skill that
matched a word rather than the work (a "file table" scores as a database one), so each detected
chip can be clicked to drop it from that run. `draftSpecDoc` takes `domainSkills` as explicit
**names**, not a flag, for the same reason.

All three live in `agentRouter.ts` rather than at the call sites, so the one visible injection
toggle and the per-skill `disabledSkills` list from the Skills section apply uniformly.
`explainRoute` reports all three, and the Routing playground shows one chip each — a selector that
skipped `RouteExplanation` would make that playground lie. Chat `/skill` injects too. `src/lib/verifyLibrary.ts` resolves a chosen agent/skill back to
the installed file for the `LibBadge` chips (which open the overlay viewers).

## Pull requests (`views/PrComposer.tsx` + `lib/prBody.ts`)

`PrComposer` is **the one PR form** — Ship's *Pull request* step and Repository › *New PR* both
render it (`CreatePrDialog`, the repo panel's second form, is gone; `meta` may be `null` and
`buildPrBody` / `prTitle` work without a spec). `ShipView` always had branch → commit → PR. What it lacked was a description of what the branch
*contains*: the body was the completion summary, which is generated from `run_files` plus the spec
documents, **before** the commit exists — so a branch carrying earlier commits, hand edits, or work
from more than one spec got a PR body that described the spec instead of the diff.

`PrComposer` builds the body from `git.branchSummary` instead:

- **Deterministic scaffold, one AI paragraph.** `lib/prBody.ts` assembles the commit list, the
  file table with `+`/`−` counts, and the spec's acceptance criteria as an **unticked** checklist
  (unticked on purpose — Octo knows the tasks ran, not that the behavior is right). Only the
  opening overview costs a run, and `branchDigest` grounds it in the real commits and churn so
  "do not invent changes" is an instruction the model can follow.
- **Everything is editable before it is sent.** Touching the body stops it re-deriving.
- It warns when `origin/HEAD` is unset (the base is a guess, so the file list may be wrong) and
  when the working tree is dirty (those changes are *not* in the description). "No commits
  ahead" is a visible sentence, not a tooltip on a disabled button.
- **Base selection** (`BranchCombobox`) lives here and the diff follows the chosen base; an
  explicit `base` is sent to `createPr` only when the user picks one. A draft checkbox sits beside
  it. Optional props `bare`, `primary`, `refreshKey` let Ship's stepper decide the chrome and
  which button is filled.
- Needs an origin remote and `gh` signed in; without them the step says so.

**Repository** (`sidebar/SourceControlView.tsx`, the `repo` overlay opened from the status bar's
branch) leads with what only it does: sync (pull / push / fetch), branches (switch / create),
pull requests (list, *New PR* → `PrComposer` inline, merge confirmed in place) and the GitHub
sign-in status. Its working-tree section is the shared `CommitBox` plus a link to Changes — the
second change list with its own staging and commit flow was removed, so **staging lives only in
Changes**. One name everywhere: *Repository* (it was also "Source Control" and "repo panel").

## Text selection

`user-select: none` used to sit on `<body>`, which made the app feel native and also meant **no
error message, file path, run transcript or spec document could be copied** — in a tool whose whole
output is text. The default is now the web's, and `styles.css` puts `user-select: none` back on the
things you click rather than read: `nav`, `button`, `[role="button"]`, `.titlebar-drag`, `.k-chrome`.

Anywhere the app reports a failure worth reporting onward, prefer a **Copy** button over expecting
the user to select: `window.octo.shell.copy` uses Electron's clipboard, which works regardless of
secure-context rules.

## Quick Start (`views/QuickStart.tsx` + `lib/quickStart.ts`)

**The setup checklist, and nothing else.** A **full-window mode**, like Zen, rather than a
surface: the surfaces are singletons you live in, and this is one you finish and leave. Opened
from Home's install strip, from ⌘K, and **once, unasked, on a genuinely new install**
(`localStorage['octo.quickStartSeen']` — an onboarding screen that reappears is one people learn
to dismiss without reading). Open it with `openQuickStart()` (`stores/quickStartDock.ts`), not
`setQuickStart(true)` — see the dock below.

It used to carry five sections (checklist, loop cards, the guide index, eight tips, a skill
workshop) and overlapped Learn, which re-rendered the checklist. The loop cards, tips, guide index
and *Sharpen your own skills* moved to **Learn** (`views/LearnReference.tsx`); Quick Start keeps
the verified steps plus one line on what the loop is.

Because it covers the whole window, **its header strip *is* the title bar** — `titlebar-drag`,
52px, with a `w-16` spacer for the traffic lights and `titlebar-nodrag` on every button, exactly as
Zen does it. This is not decoration: `titleBarStyle: 'hiddenInset'` leaves the top of the window a
native drag region, so a close button merely floated over that area looks clickable and does
nothing — macOS swallows the click as a window drag. Escape is handled here on the **capture**
phase, so leaving does not also close whatever sits behind it.

- **Steps are verified, never asserted.** `buildSteps` reads the same state the rest of the app
  reads (the checklist state goes through `lib/useSetupSteps.ts`, which the guides share and which
  recomputes on a language change): the folder, the backend and whether it is actually usable (CLI
  detected, or an API key stored), **Octo's own library** (`hasBundledLibrary` — the format skills
  by name, not "any agent or skill", since those are also read from `~/.claude`), filled steering
  docs, specs, enabled trackers. A checklist that tells someone to open a folder they already have
  open is one they stop reading. Each unfinished step carries the action that finishes it.
- **Three steps are required; the meter counts only those.** Open a folder, connect Claude,
  install the defaults. Steering and a first spec are tagged *recommended*, a tracker *optional*
  (`Step.tag`), in a separate uncounted group — the old meter said "3 of 5" over six rows and
  required work that cannot be finished in one sitting.
- `steeringFilled` is the subtle one: the bundled steering docs are seeded as scaffolds, so it
  strips headings, italic prompts and empty `- **Label**:` bullets and asks whether anything is
  left — counting a scaffold as done would tick the highest-leverage step for a folder where
  nobody has written a word.
- **A step that sends you elsewhere leaves a way back.** Steps that navigate (Settings, Steering,
  Home, Tickets) do not close Quick Start: `useQuickStartDock.away` swaps the full-window view for
  a bottom-centre pill — *Back to Quick Start · n of 3* — with a close button. Nothing in that
  store is persisted. *Start one* opens Home's *Make a plan* requirement box (`focusComposer()`).
- Steps and `TIPS` are `{en, es}` pairs.

## Voice mode (`views/VoiceMode.tsx` + `components/voice/` + `lib/voice*.ts`)

A **full-window mode** like Quick Start and Zen, mounted in `App.tsx` on `ui.voiceOpen` (⌘⇧V, the
**Voice** `LabelButton` in `CommandBar`, a ⌘K command). Three flex columns that wrap: what is in
flight (`useRunFeed` per run) and the last commands · the orb, the reply as the headline, the
waveform, the buttons and a typed-command box · *What I am about to do*, the numbered *Open tickets
with no plan* list (`TicketChoices`, digits 1–9 pick) and *You can say*. Under the centre column
sits the `AnswerPanel` — Claude's last answer as markdown (`.k-voice-md` remaps the ink scale to
the `--actbar*` inks so `.md` reads on this ground in the light palettes too), with *Make a plan
from this* and *Copy*; the orb shrinks while one is open.

- It paints on `--actbar*` directly (the one dark ground in every palette), never on theme text
  classes, which are near-black in the light palettes.
- Keys are handled on the **capture phase** so nothing reaches the screen behind: hold Space =
  talk, Enter = confirm while `waiting`, Esc = stop listening → leave a field → discard → exit.
- Exactly one filled button at a time (*Talk* when idle, *Done* while listening, the confirm label
  while waiting); the only orange is the ring and the dot of a command that waits on you.
- `lib/voiceIntent.ts` (parser), `lib/voiceActions.ts` (carry out + the English reply lines),
  `lib/voiceCapture.ts` (microphone → WAV), `lib/voiceSpeak.ts` (the local Jarvis voice through
  Web Audio with a real level meter, or `speechSynthesis` en-GB — and the fallback between them),
  `lib/voiceConverse.ts` (the read-only Claude run that answers what is no command and may propose
  one as `COMMAND: …`).
- `voice/VoiceSettings.tsx` is the *Voice* group of Settings, before the Danger zone.

A new voice command is: a pattern + intent in `voiceIntent.ts`, a case in `runVoiceIntent`, a line
in the mode's *You can say* and in the `voice-mode` guide (both languages). If it starts a run or
writes, add it to `needsConfirm`; add its phrasing to `voiceConverse.ts`'s list too, or Claude
cannot propose it. See `subsystems.md` → Voice mode.

## Guides (`guides/` + `lib/guides.ts` + `views/GuideView.tsx`)

How-to content for *users*, as opposed to these docs. **One body of content, two readers:** the
same `guides/<lang>/<id>.md` files are bundled into the app and rendered by the public site's
`/guides` (`website/src/pages/Guides.tsx`, `Guide.tsx`), so the folder lives at the repo root
rather than in either project.

- **Format** — `guides/guides.ts`, dependency-free so `scripts/guides-check.mjs` imports it with
  Node's TS stripping. Flat front matter: `id`, `title`, `summary`, `track` (`start` = the ordered
  first-hour path, `howto`), `order`, `area`, `minutes`, `goto`, optional `check`. Each consumer
  globs the markdown (`import.meta.glob(…, { query: '?raw', eager: true })`) and hands it to
  `loadGuides`; `tsconfig.web.json` includes `guides/**/*.ts` for that reason.
- **`goto`** is the screen a guide is about, in a vocabulary that mirrors `Surface`/`SpecStage`/
  `ActivityTab`/`LibrarySection` (`'home'`, `'spec:plan'`, `'library:steering'`…). `lib/guides.ts`
  pins the two together with `GUIDE_GOTOS satisfies readonly Dest[]`, so renaming a screen breaks
  the type check instead of silently breaking *Take me there*. `goTo` navigates; a `spec:*` target
  with no spec open lands on Home.
- **`check`** is a Quick Start `StepId` (same `satisfies` guard). A guide carrying one shows
  *Done in this workspace* only when `buildSteps` says so — the same rule as the checklist.
- **Entry points** — **Guides** in `CommandBar` opens the guide for the screen on display
  (`currentGoto` → `guidesFor`: exact match, then any guide on the same surface, then the first
  start guide); ⌘K lists the guides for the current screen before anything is typed and every
  guide once you type; Learn's guide index. `GuideView` renders in the **non-modal** guide
  overlay (docked right, no scrim): *Take me there* navigates and leaves the guide open beside
  the screen it explains (`goTo` closes any *other* overlay), with *Next* at the end.
- **Rendering** goes through `<Markdown>`, so the trust-boundary overrides apply even though the
  text is ours. The site renders with the same rules (`website/src/lib/guides.ts`).
- **Languages** — `en` and `es`, same ids and same structural front matter. The interface is
  bilingual too (`lib/i18n.ts`), so a guide cites a label in its own language where the app
  translates it; domain words (Requirements, Plan, Build, Ship…) are the same in both. `npm run guides -- --check` fails on a guide missing in one language,
  mismatched front matter, an unknown `goto`/`check`, duplicate positions, or raw HTML. It cannot
  tell a stale translation from a current one — edit both files in the same change.

**A guide is documentation**: change the UI it describes, update the guide in the same change.

**Place names.** `guides/guides.ts` also exports `GOTO_PLACE` — what a reader is told a `goto`
is called (`activity:runs` → *Panel › Runs*; the ids kept their old spelling because
`lib/guides.ts` type-checks them against `ActivityTab`, and they land correctly through the
store's redirect) — and `STALE_PLACES`, names that no longer exist (*Activity › Runs*…).
`scripts/guides-check.mjs` prints the real place in its index and **warns** on a stale name in a
guide's prose; it is a warning, not a failure.

**Destinations.** A guide's `goto` is `home`, `spec:<stage>`, `activity:<tab>`, `library:<section>`
or `side:<explorer|changes>` — the last two open a side view (`goTo` only calls `showSide` when
the view is not already on screen, because it toggles). `currentGoto()` returns a `side:*` value
while an editor tab is on screen (file → `side:explorer`, diff → `side:changes`), so the `?`
offers *files-and-tabs* / *review-changes* there.

## Learn — the interactive guide (`views/LearnView.tsx` + `lib/learn.ts`)

The guides answer *how do I do X*; Learn answers the question before it — **what do you want to
work on?** — and is a surface (graduation cap in the `ActivityBar`, ⌘K *Learn*) rather than a mode,
because unlike Quick Start it is somewhere you come back to.

- **Intents** (`INTENTS` in `lib/learn.ts`, bilingual like the guides): build a feature, fix a
  bug, work from tickets, teach Claude the project, run tasks in parallel, review & ship,
  automate, show me around. Each is a **path of guide ids** (title, summary and `check` come from
  the guide — never restated), each step with the action that performs it (`goto`, composer,
  pick a folder, install the defaults, a shell terminal, the Travel Display); **examples** shaped the
  way Octo parses them (a brief that routes as a bugfix, a steering doc, an agent whose
  description will not hijack routing, a two-wave `tasks.md`, a hook JSON) that go to Home's
  composer or the clipboard; and **one Claude action** with a prompt that reads the repository
  (most are read-only; *Write my steering docs* edits `.octo/steering/`).
- **Free text** is matched locally (`matchIntents`, accents folded, both languages) — instant and
  free; Enter picks the best match. **Ask Claude** is the explicit second step: the question goes
  to the Assistant with `questionContext` (what Octo is, the guide index, the bodies of the matched
  intent's guides) as `pendingContext`.
- A one-line **setup status** — *Setup n of 3 — continue in Quick Start* (`useSetupSteps`) —
  links to Quick Start instead of repeating its checklist.
- **`LearnReference.tsx`** holds what left Quick Start: the three loop cards, the guide index
  (start path as numbered cards with the same verified checks, how-tos by area, the EN/ES
  toggle), the tips — deliberately specific to how *this app* behaves, rendered through
  `<Markdown>` because they name files and task lines — and **Sharpen your own skills**, which
  points Claude at the user's installed skills with `SKILL_REVIEW_SYSTEM` (Anthropic's
  skill-authoring rules plus the two constraints specific to Octo: the body is injected verbatim
  so length is a real cost, and the front-matter `description` is what routing scores against)
  and rewrites them in place. Octo's own bundled skills are excluded — the next library upgrade
  rewrites any default the user never edited.
- `intentSteps` drops a step whose guide id does not exist — `npm run guides` cannot see this file.

## Stage briefing (`views/StageBriefing.tsx`)

The aside beside each spec document: **who is about to write it, and how they go about it.**
Routing is decided long before a run starts, but the only place that showed it was Library ›
Routing — a different surface entirely. This runs the same `explainRoute` call the playground
makes and renders it where the decision lands.

- It passes the chat's `@agent` override, because `draftSpecDoc` does. A briefing that ignored it
  would be wrong exactly when it matters most.
- **The creature is the Travel Display's**, deliberately — one vocabulary for "what is this agent
  doing" across both windows. `work` while a draft is streaming, `think` while the document still
  carries unresolved `## Open Questions`, `sleep` otherwise. `.k-still` freezes it when idle.
- Sections: the routed agent (its own front-matter `description`, the `RouteReason` via the shared
  `REASON_LABEL`, scope, click to open the file), the skills that get injected with the role each
  one plays, and a per-document `HOW` map whose every line is a real mechanic — the clarify-once
  stop, the `## Tasks` derivation, the `@agent-name` pin.
- Rendered by `DocStage` beside `DocBody`, so it covers requirements/bugfix, plan and tasks alike.
  Toggled from the document toolbar (`specAsideOpen` in the `ui` store, persisted to
  `localStorage`), and hidden under 1180px — the same breakpoint `.k-split` uses to decide a window
  is wide enough for a primary column plus an aside. Width comes from `.k-listpane`.

## Which view a document opens on (`defaultViewFor` in `SpecFlow`)

Resolved the first time a document is shown and latched into the `views` map (keyed by
`SpecDocFile`, so each document remembers its own view):

| Document | Opens on | Why |
|---|---|---|
| empty | `edit` | specs no longer start from a template, so a new one has nothing to read — under the `EmptyDocCard` with the brief |
| has content | `review` | the question these documents exist to answer: is every criterion covered / can this be planned. Without `SHALL` criteria the same slot shows the section cards and is labelled *Preview* |
| `tasks.md` | `edit` | a list to execute, not a document to review — its reading view is the task board |

It has to be latched rather than derived: the default for an empty document is Edit, and a derived
one would stop being empty at the first keystroke and close the editor under the user's hands.
**One exception:** when this spec's draft run for the document finishes, the latch is re-resolved
— otherwise a document Claude just wrote stays in Edit as raw markdown.

## Format check (`lib/formatCheck.ts`)

Octo parses the spec documents rather than just displaying them, so a mis-formatted line is not
cosmetic: an emphasised task id is a task the runner never sees, a `## Tasks` section with no
parsable line makes Build land empty, an un-numbered criterion drops out of traceability.

`checkDocument(file, md, ctx)` composes the parsers the rest of the app already runs on that text
— `extractTasksSection`, `parseTasks`, `reviewRequirements`, `extractCriteria`, `parseSpecDoc` —
and returns findings split by `fixable`: violations with exactly one correct answer (un-numbered
`AC-n` / `US-n`, an emphasised task id, a missing `## Critical Decisions`, a bare path in the
affected-files table, duplicate task ids) versus the ones needing judgement (a criterion that
isn't EARS, untestable wording, an orphan story, a dependency on a task nobody defines).

`SpecFlow` shows it as **one line in the gate bar** (`N format issues · show`, expanding to the
list) — it used to be a second coloured strip with its own button. The Claude panel's *Fix
format (n)* feeds `fixInstructions(report)` — the concrete list — into a normal
`draftSpecDoc({ feedback })` revision. Finding messages stay English in both languages, because
that same text is what is sent to Claude.

This is deliberately not a hook. `file-save-in-app` fires from `writeSpecFile`, i.e. after the
400 ms editor autosave and **never** after a Claude draft (hook runs write through the CLI
precisely so they cannot retrigger file-save hooks), so a hook here would burn a run every few
seconds while someone types and stay silent when it matters. The bundled `spec-format-audit` hook
exists for people who want the automatic version, on `spec-advance` and disabled by default.

## File viewer & syntax highlighting (`views/FileViewer.tsx`)

Opens as an **editor tab** (from the Explorer, steering docs, LibBadge, a diff's *Open file*, …).
A **markdown** file has three modes — **Code · Split · Preview** (persisted as
`localStorage['octo.mdMode']`, default Split) — the preview going through `Markdown`, i.e. the
same trust-boundary renderer as every other document. A file that differs from HEAD gets a
**Changes** button that opens its diff tab, and is re-read when git reports it moved. On a light
palette the *default* syntax theme swaps to GitHub Light (an explicit choice is respected).
Resolves the
language via `detectLanguage` and highlights with `prism.ts` (lazy `ensureLanguage` for installed
extras; one-click **Install `<lang>`** banner otherwise). Toolbar: theme picker, line-numbers +
wrap, and a link to Library › Appearance. Colors are scoped as `--syn-*` vars on `.code-view`.

## Diff editor (`views/DiffEditor.tsx`)

One file against HEAD (`git.fileDiff`), drawn the way GitHub draws it: green added, red removed,
the changed span inside a paired line a shade stronger (common prefix/suffix — no diff library).
**Split** (HEAD | working tree) or **Unified**, persisted as `localStorage['octo.diffLayout']`;
*Change n of m* steps between runs of removals+additions. It re-reads whenever the file's entry in
`useGit.files` changes, so a task run editing the file updates the tab live. When a run is the
file's author, a strip under the toolbar names it (*Last written by T1 · @agent in spec*) with
**Open spec** and **View run**.

Two things live on the diff itself:

- **Revert hunk** — on each `@@` row of a *modified* file. It is confirmed in place (the row turns
  into *Put this hunk back to HEAD? Revert / Cancel*), then `git.revertHunk` reverse-applies that
  one hunk to the working tree. The renderer sends the hunk **text**, not an index: if the file
  moved since the diff was read the backend finds no matching hunk and applies nothing.
- **Review findings** — when a spec's `branch` is the current branch and it has a review, that
  `review.md` is parsed (`parseReview`) and the findings for this file are shown: under the line
  they cite when that line is in the diff, otherwise above it. They are labelled *from the last
  code review* because the review may predate the working tree. **Fix with Claude** hands one
  finding to the Assistant (`fixFindingPrompt` in `lib/codeReview.ts`, the same prompt Ship's and
  the PR studio's lists send) and opens it beside the diff. Row styling is the
`.diff-*` classes in `styles.css`. Not to be confused with `review/DiffFiles.tsx`, which renders a
whole PR's patches with review findings inline.

## Checkpoints (`components/CheckpointControl.tsx`)

Every run that can write (CLI backend, not `readOnly`) gets a **checkpoint** before it starts:
`gitCheckpointCreate` snapshots the working tree — tracked and untracked, `.gitignore` honoured —
into a commit under `refs/octo/checkpoints/<runId>`, built in a **temporary index** so the real
index, HEAD, the stash and the working tree never move. The newest 60 are kept.

`CheckpointControl` shows it under each Assistant answer (`ChatMessage.runId`) and in the run
viewer, with **Restore** confirmed in place and the file list spelled out. A restore is narrow on
purpose: it touches only the files runs wrote since that run started (`run_files`), so hand edits
elsewhere stay. A file in the snapshot is restored; one that is not was created by a run and is
deleted — unless it is git-ignored, where absence from the snapshot proves nothing, so it is left
and reported. It rolls back this run **and every later one** for those files.

## Markdown & mermaid (`components/Markdown.tsx` + `lib/markdown.ts`)

**Every markdown surface renders through `<Markdown source={…} className={…} />`** — spec
documents, the Assistant, run transcripts, agent/skill/steering viewers, the completion summary.
Don't reach for `renderMarkdown` + `dangerouslySetInnerHTML` directly; a call site that does misses
the mermaid pass.

`lib/markdown.ts` is `marked` with a custom renderer: fenced code goes through Prism, **except
```mermaid**, which becomes an inert `<div class="md-mermaid" data-mermaid="…">` holding the source
(with a `<pre>` inside as the fallback). `<Markdown>` then replaces those placeholders with SVG:

- **mermaid is imported dynamically** (`await import('mermaid')`) so its ~1.2 MB chunk only loads
  for documents that actually contain a diagram, and it is **bundled, never CDN-loaded** — the CSP
  in `index.html` is `script-src 'self'`.
- Diagram colours come from the active theme's CSS variables (`mermaidTheme()` maps `--bg`,
  `--card`, `--line`, `--ink-100`, `--accent` onto mermaid's `themeVariables`), and the effect
  depends on the theme so SVGs re-render when the palette changes.
- A diagram that fails to parse falls back to its source in a `<pre>` — a bad diagram never takes
  the document with it.

This is what makes the Cursor-style `plan.md` (a flowchart of the approach above the affected-files
table) readable inside the app rather than showing as coloured code.

### The renderer is a trust boundary

The output goes into `dangerouslySetInnerHTML`, and **not every markdown source in this app was
written by the user**: a ticket's description and comments come off a remote Jira / Linear / MCP
server, run transcripts are model output, and agent/skill/steering bodies are files that arrived
with a workspace. Since marked v5 there is no `sanitize` option and raw HTML in a document is
passed through verbatim, so `lib/markdown.ts` closes that itself:

- **`renderer.html` escapes its token.** marked routes *both* the block-level and the inline `html`
  token through that one method, so raw markup renders as the text it is.
- **`renderer.link` / `renderer.image` allowlist the scheme** — `https:`, `http:`, `mailto:`,
  `tel:`, fragments and relative paths, plus `data:image/<png|jpe?g|gif|webp|avif>;base64,` for
  images. marked's own `cleanUrl` only `encodeURI`s an href and does **not** reject `javascript:`.
  The href is tested with whitespace and control characters stripped (`java\nscript:` is the
  classic bypass), href and title are escaped, and links get `rel="noopener noreferrer"`. A
  rejected link still renders its text rather than disappearing.
- **`codespan` is left alone on purpose** — marked's tokenizer escapes that token's text before the
  renderer sees it, so re-escaping would double it.

Don't remove these overrides to "simplify the renderer", and don't add a call site that builds HTML
from document text some other way. The one remaining path from text to live markup is the mermaid
pass, which is why it runs with `securityLevel: 'strict'`. See
[`security-review.md`](./security-review.md) → H-1.

## Other `src/lib` helpers

- `tasks.ts` — parse `tasks.md` checklists, per-task `@agent`, waves/dependencies. Wave headings
  match H2–H4, because a derived `tasks.md` keeps the plan's `### Wave 1`.
- `specSections.ts` — parse a requirements/plan doc into section cards (consumed by `SpecDocument`).
- `specTrace.ts` — derive which part of the plan satisfies which acceptance criterion (see Review).
- `reqReview.ts` — the same question one step earlier: user stories, EARS form, untestable wording.
- `specActions.ts` — the shared drafting/plan/polish layer (see "The spec flow").
- `markdown.ts` / `prism.ts` / `fileLang.ts` / `syntaxThemes.ts` — rendering + highlighting.
  Two syntax palettes, deliberately: the **file viewer** (`.code-view`) uses the theme the user
  picks in Appearance (`--syn-*` from `themeToCssVars`), while **markdown code blocks and the spec
  editor** (`.md-code`, `.octo-editor`) are painted from the app's own theme tokens.
  Those were a hardcoded Material palette — a rainbow belonging to no theme, and light-on-light in
  Daylight; markdown source now marks *structure* (headings and bold as strong ink, emphasis dim,
  list markers and links/code in accent) in whatever palette is active.
- `graphModel.ts` — the agent-graph data layer (`indexRuns`/`verifyRun`, run-grouping taxonomy).
- `library.ts` — module-studio helpers (slug/paths, scaffolds, `buildAction`, `actionsRoutingTo`).
- `openQuestions.ts` — parse/mutate the `## Open Questions` section, including each question's
  **indented answer options**, plus the `## Resolved Decisions` fold.
- `specQuestions.ts` — the Clarify run: asks Claude which decisions must be settled before the
  plan and writes them back as questions **with options** (`parseGeneratedQuestions`).
- `cn.ts` — `clsx` class-name helper.

## Agent Graph

`AgentGraphView` (Activity › Graph) is a `@xyflow/react` flow chart of every run for the selected
spec, grouped by kind: wave columns for task execution plus one labeled swimlane per `RunGroup`
(spec/hook/audit/chat) with toggle chips. Clicking a node opens its `DetailDrawer`.

## Zen — the reading mode (`views/ZenReader.tsx` + `lib/zenDoc.ts`)

Edit and Review each answer a question *about* a document. **Zen answers none** (the toolbar's
**Read** button opens it): it is
the document, for a human who has to read it and decide. So it is a `fixed inset-0 z-[60]` layer
that takes the whole window — the spec flow stays mounted underneath and comes back exactly as it
was on **Esc** — and it drops every piece of chrome the reading does not need: the header's step
row, the toolbar, the gate bar.

Reached from the **Zen button** in the doc tools row, **⌘⇧Z** (not bound while the view is `edit`,
where the same chord is the textarea's redo) and ⌘K → *Read in Zen*. State is `ui.zenOpen`.

What is left, and why each piece earns it:

- **One column at a reading measure** — 17.5px on 1.72 leading, 752px (`Comfortable`) or 940px
  (`Wide`), toggled in the top strip and persisted to `localStorage` (`octo.zen.measure`). The
  ramp lives in `styles.css` → "Zen reading" as `.zen-prose .md …` rules, so it overrides the
  compact `.md` chat/preview ramp without touching it. Tables become hairlines + a mono header,
  code fences lose their border and go one step off the ground.
- **The gutter.** The one structural idea: every id the app knows — the section number, `AC-3`,
  `T1`, the user story a criterion answers — sits in an 84px margin to the **left** of the prose,
  never as a chip inside it. `lib/zenDoc.ts` is what makes that possible: it flattens each `##`
  section into **rows** (`{kind:'md'}` runs rendered by `<Markdown>`, so mermaid/tables/fences
  keep working, and `{kind:'ids'}` runs for consecutive `AC-1:` / `- [ ] T2 @agent: …` lines), so
  the id and its text are siblings in the layout. `.zen-row` / `.zen-gutter` / `.zen-col` carry
  the geometry. The spine hides at `xl` (1280px) but the gutter holds much longer — 84px + a
  28px gap stays affordable — and only folds *above* its block below 900px.
- **The second accent in the gutter means what it means everywhere in Octo:** this needs your
  decision. Sections whose title reads Open Questions / Critical Decisions carry it, and on
  `requirements.md` `ZenReader` feeds `parseZenDoc` a `markFor` built from `reviewRequirements` —
  the same source as the Review view — so a criterion shows the story it answers, or `vague` /
  `no story` in agent violet. Zen *reports* those; Review is where they are argued.
- **The spine** — an ambient contents list that follows the scroll (the active section is the last
  heading past the reading line) and jumps on click. Below `xl` it folds into one Contents control
  in the top strip. **Focus** (persisted, on by default) dims every section but the active one.
- **The gate at the end.** Approve is not permanent chrome: it sits after the last section, so you
  read the plan and *then* approve it. `SpecFlow` passes it only at the stage's own gate
  (`stageIdx === phaseIdx`, define/plan), with the same `blocked` reason the gate bar uses.

Zen covers the title bar too, so its top strip *is* the title bar: `titlebar-drag` with a 64px
left spacer for the macOS traffic lights, `titlebar-nodrag` on the controls.

## Review — the plan against the criteria (`views/SpecReview.tsx`)

The non-edit view of `plan.md`, and its default once drafted. An editor shows **one**
document, which is the wrong shape for the question a reviewer actually has: *is every criterion
handled, and by what?* Review puts the acceptance criteria on the left and the plan on the right,
and selecting a criterion pulls its part of the plan forward — matching sections keep an accent
ring and scroll into view, everything else drops to 40%, and the criterion opens the chain it
reaches: **section → task → file** (a file chip opens the file in the overlay viewer). Section
headers carry `AC-n` chips that select in the other direction. A **coverage strip** across the top
is the headline: a segment per criterion, `confirmed · inferred · uncovered`, and filters for the
last two.

`lib/specTrace.ts` derives the links, two ways, and the difference is surfaced rather than
flattened:

- **Explicit** — the plan (a section body, a table row, a task line) names `AC-3`. When a
  criterion is cited, only the cited links are used: an author who wrote the reference meant it.
- **Inferred** — shared distinctive vocabulary. The plan is split into **blocks** (paragraph, list
  item, table row) rather than scored whole — a long section, and the task list especially, shares
  words with every criterion and would win them all. Words are weighted by how rare they are in
  *this* plan (a word in a third of the blocks is worth 0.3, one used twice is worth 1.4), shared
  code-ish terms (`openQuestions.ts`, camelCase, backticked) are worth 3, and a crude stemmer makes
  "clicks"/"clicking"/"click" one word. The cut is **relative to the criterion's own best match**,
  never an absolute score, because absolute scores scale with how wordy the plan is.

Inference is a reading aid, never a verdict: an inferred criterion reads *inferred*, its footnote
says which half of the chain was authored (`citedIn`), and "no task covers this" is reported as a
gap to check. The drafting prompts close the loop from the other side — requirements number their
criteria `AC-1`, `AC-2`, … (`EARS` in `specActions.ts`, the templates in `main.ts`) and the plan
prompt asks for those ids on the rows and task lines that satisfy them, which turns inferred
coverage into confirmed.

### The requirements side (`views/RequirementsReview.tsx` + `lib/reqReview.ts`)

Same segment, one question earlier: **can this be planned?** Stories on the left, criteria on the
right **grouped under the story they answer** — the connection the document only implies becomes
the layout. Selecting a story narrows the list; selecting a criterion opens its checks:

- **form** — which EARS shape it is (`WHEN / THEN`, `WHILE / SHALL`, `IF / THEN`,
  `WHERE / SHALL`), or `not EARS`.
- **story** — the story it answers, and whether the line *names* it (`US-2`, exact) or we matched
  it by wording (`bestMatches`, exported from `specTrace.ts` — the same matcher as the plan trace).
- **vague** — the untestable words it leans on, quoted back (`VAGUE` in `reqReview.ts`, kept
  deliberately short: a list that flags honest prose gets ignored).
- **plan** — where it lands, from `buildTrace`, and only once a plan exists.

The readiness strip counts `n/m answer a story · k need a look`, and the left column also carries
the sections that bound the work (Out of Scope, Non-Functional) plus the open-question count with
a button into Clarify. Two findings have no equivalent in the raw markdown and are the reason the
view exists: **a story no criterion answers** (nothing will be built for it) and **a criterion no
story asks for** (scope from nowhere).

Findings read **violet**, not red — the palette's "needs your decision". Neither is broken;
both need the author.

**Bug specs have no user stories**, so the lens becomes the section a criterion came from
(Expected Behavior, Unchanged Behavior): same interaction, same checks, and "no story asks for
this" stops being a finding (`storyMode` in `ReqReview`).

## Clarify — the interactive question round (`views/QuestionsView.tsx`)

The step between the requirements and the plan, modelled on Cursor's plan mode: **ask before you
draft**. `QuestionsView` renders in two variants —

- **`variant="stage"`** — the **Clarify step** of the spec's step row. Approving the Requirements
  gate lands here **only when there are open questions**; with none it goes straight to Plan. One
  footer button says what it does — **Apply N decisions → Plan** (with **no questions at all**,
  *Continue → Plan*) — which writes the decisions and opens Plan **without drafting it**; the plan's
  draft is an option on that step, and it will not stop to ask again (`planAsked`). Beside it sits
  the Claude panel with *Find open decisions again* and an *Ask with a prompt* box, which passes
  the text to `surfaceQuestions(…, focus)`. *Find open decisions* appears once: in the empty state, or as *Find more* in
  the header when questions exist. The five-buttons-for-three-actions empty stop is gone.
- **`variant="overlay"`** — the slide-over (`kind: 'questions'`), reachable from the spec's `⋯`
  while Requirements is not approved yet (the Clarify step unlocks on approval).

Both render every question as a card with **pre-loaded options** as one-click chips (`1`–`9`
answer the first open question from the keyboard), plus *Other…* for free text and *Ask Claude*,
which — when options exist — must pick one of them and say why. **Find open decisions**
(`surfaceQuestions` in `lib/specQuestions.ts`) generates the questions; a plan run that came back
with questions instead of a plan moves the spec to the Clarify step, with a strip saying why.

`QuestionsView` manages the requirement file's `## Open Questions`
— stream a suggested answer, edit, resolve, reopen, delete; **Apply to requirements** folds the
Q&A into `## Resolved Decisions` (see [`data-model.md`](./data-model.md#open-questions-format)).
The Spec flow's `⋯` menu has **Find open decisions**, which runs the same generation pass from
either doc stage and then routes the user to whichever surface fits — the overlay while the spec is
still on Requirements, the Clarify step afterwards.

## Keeping open editors in sync with agent writes

Agents edit files on disk from many places — the Assistant, a hook, the orchestrator — not just a
view's own action. The fix pattern, used by `SpecFlow`: subscribe to `claude.onEvent` and reload
the file from disk on **any** run's `done`/`error`, guarded by a `dirtyRef` so an in-flight local
edit is never clobbered. Apply the same pattern to any new viewer that shows an agent-writable file.

## Conventions

- After a backend mutation, refresh the relevant store list (`refreshAll()` or a targeted reload)
  rather than mutating local state optimistically — disk is the source of truth.
- A viewer that displays an agent-writable file should reload it on Claude run completion.
- New detail views = a new `Overlay` kind (in `ui.ts`) + a case in `OverlayPanel`.
- New config surfaces = a new `LibrarySection` in `LIBRARY_SECTIONS` + `LIBRARY_LABEL` + a section
  in `LibrarySurface`; ⌘K picks it up from the array. Think twice before adding another surface.
- Run indicators outside the panel's Runs tab must stay *views* (a pill, a badge, a chip that deep-links),
  never a second list of runs.

## Shared interaction helpers

Small pieces every surface uses, so the same thing behaves the same everywhere:

- **`lib/shortcut.ts`** — `isMod(e)` is the one definition of the app shortcut modifier: ⌘ alone
  on macOS, Ctrl elsewhere and never while focus is inside a terminal pane. Global handlers used
  to test `metaKey || ctrlKey`, which made Ctrl-K / Ctrl-J / Ctrl-W / Ctrl-E fire inside a shell.
  `isEditable(target)` is the "is the user typing" test: Escape in a field blurs it before a second
  Escape closes the overlay, and ⌘⇧Z (Zen) never takes redo away from a text field. `SpecFlow`'s
  own shortcuts (⌘E, ⌘⇧Z) additionally require the spec to be what is on screen — the component
  stays mounted behind Home and behind editor tabs.
- **`components/ConfirmButton.tsx`** — the in-place confirmation for anything irreversible (merge a
  PR, delete a hook / spec / steering doc / agent / skill, remove a tracker, clear the API key,
  reset routing settings, Stop all, end a Claude terminal session, clear the conversation). Two
  flows keep their own in-place confirm because they need a cancel hook it does not have: Home's
  bulk-delete bar and the spec `⋯` menu's *Delete spec*. First click swaps the button for one sentence
  naming what is lost + the real action + Cancel (focused). There is no `window.confirm` left in
  `src/`; don't add one.
- **`lib/i18n.ts`** — the interface language is the same en/es switch the guides follow
  (`ui.guideLang`). Strings are written in place as a pair: `const t = useT()` →
  `t('Retry', 'Reintentar')` in components, `tr(en, es)` outside React. No key dictionary on
  purpose. Domain words stay untranslated in both languages (spec, Requirements, Plan, Build, Ship,
  PR, wave, agent, skill, hook, steering). Every surface is migrated; new strings must use it.
  Rules that are easy to break:
  - **Never translate what is sent to Claude or written to disk** — prompts, system text, spec
    files, commit messages, PR bodies, run titles persisted to history, `formatCheck` findings.
  - **A label table in a module is a pair, not a string.** `tr()` reads the language when called,
    so a top-level `const LABELS = {…}` built with it would freeze in the startup language. Tables
    are `{en, es}` / `[en, es]` pairs resolved at render (`GROUP_META` in `graphModel.ts`,
    `KIND_META`, the `ui` store's `*_LABEL` maps, `TIPS`) or getters (`REASON_LABEL`,
    `ROUTABLE_ACTIONS`, `THEME_SLOTS`).
  - **`lib/agentRouter.ts` must not import `i18n`.** `npm run routes` loads it under plain Node,
    and `i18n` pulls in the `ui` store.
  - The Assistant's welcome line is identified by `WELCOME_ID` (`stores/chat.ts`) and translated
    where it is rendered (`ChatPanel`); the stored content is only the English fallback.
    `lib/bridge.ts` exposes `staleBridge()` for the same reason — call it at render, not the
    `STALE_BRIDGE` constant.
  - The Travel Display reads the language at startup and does not follow a switch made in the
    main window until it is reopened. `SEVERITY_META` labels in `codeReview.ts` (Blocker / Major /
    Minor / Nit) stay English: they are also written into the GitHub review body.
- **`FileViewer`**: the button that opens the diff tab is labelled *Diff*, and a read error offers
  **Retry** instead of replacing the tab with a dead end.
- **Run errors are surfaced where the user is.** `orchestrator.finishRun(id, 'error', message)`
  keeps the message on the `FinishedRun`; the spec stage shows a failed draft as a strip above the
  document (with *See the run* / *Open Settings*) instead of leaving it in a closed Assistant, and
  the drafting panel (`DraftActivity`) has its own **Stop**.
