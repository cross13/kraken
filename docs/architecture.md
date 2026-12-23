# Architecture

Octo is an Electron desktop app for the Spec-Driven Development (SDD) loop:
**requirements → plan → build (tasks + execution)**. It drives Claude through one of two
interchangeable backends — the user's local Claude CLI (default) or the Anthropic API
SDK — selected at runtime in Settings.

## The three layers

Electron splits into three processes/contexts. **Data crosses between them only through the
typed IPC bridge.** Never reach across a layer any other way.

```
┌─────────────────────────────────────────────────────────────────┐
│  Renderer (src/)  —  React 19 + Tailwind + Zustand                │
│  UI, client state. Talks to the backend ONLY via window.octo.*  │
└──────────────────────────────┬────────────────────────────────────┘
                               │  window.octo.<ns>.<method>()
┌──────────────────────────────┴────────────────────────────────────┐
│  Preload (electron/preload.ts)  —  context-isolated bridge          │
│  Exposes one typed object `window.octo`. OctoApi = its typeof.  │
│  invoke() for request/response, send()+on() for streaming.          │
└──────────────────────────────┬────────────────────────────────────┘
                               │  ipcRenderer.invoke / send  ↔  ipcMain.handle / on
┌──────────────────────────────┴────────────────────────────────────┐
│  Main (electron/main.ts, ~2300 lines)  —  the core                  │
│  All filesystem, spec, agent/skill, settings, git, history, hooks,  │
│  steering, orchestration, and Claude-streaming logic.               │
│  Helpers split out: db.ts, git.ts, github.ts. Types: shared/types.ts│
└─────────────────────────────────────────────────────────────────────┘
```

### Main process — `electron/main.ts`

Owns everything privileged. Handlers are registered in **`registerIpc()`** via
`ipcMain.handle('<namespace>:<action>', …)`. Key responsibilities:

- **Spec lifecycle** — `createSpec` / `readSpec` / `writeSpecFile` / `advanceSpec`, plus the
  markdown `*Template` functions. A spec is a directory under `.octo/specs/<id>/` holding
  `spec.json` (phase + metadata) and the phase markdown files. Two documents are authored
  (`requirements.md`/`bugfix.md` and `plan.md`) behind two gates; `tasks.md` is **derived** from
  the plan's `## Tasks` section when the Plan gate is approved.
- **Backend dispatch** — `streamClaude` records a run row, prepends steering, then forks to
  `streamViaCli` or `streamViaApi` based on the `backend` setting. Both emit identical
  `claude:event` messages. See [`backends.md`](./backends.md).
- **Secrets** — the API key and tracker credentials are encrypted with Electron `safeStorage`
  (OS keychain) and persisted via `electron-store`. Never stored in plaintext. GitHub holds no
  secret here: it goes through the user's local `gh` CLI.
- **Subsystems** — hooks, steering, agents/skills seeding. See [`subsystems.md`](./subsystems.md).
- **Windows** — the primary window (`createWindow`, 1440×900) plus an optional **Travel
  Display** (`createWideWindow`): a second, frameless window placed on a detected secondary
  display (`screen` module) that mirrors the live run registry. It loads the same renderer
  bundle with a `#wide` hash; state is one-directional (`fleet:push` → `fleet:sync`). See
  [`subsystems.md`](./subsystems.md) → Travel Display.

> **Note:** `electron/main.ts` currently contains a stray NUL byte, so plain `grep`/`rg`
> treat it as binary. Use `grep -a` (or read it with the editor/Read tool) when searching it.

### Preload — `electron/preload.ts`

Context-isolated bridge. Exposes a single typed object on `window.octo`, namespaced:
`workspace`, `specs`, `skills`, `agents`, `steering`, `hooks`, `fs`, `mcp`, `settings`,
`cli`, `git`, `github`, `history`, `claude`, `terminal`, `shell`, `win`, `fleet`. The exported
`OctoApi` type (`typeof api`) is the contract the renderer types against.

**Rule:** when you add or change an IPC handler in `main.ts`, you must add/update the matching
method here, or the renderer can't reach it. See [`ipc-contract.md`](./ipc-contract.md).

### Renderer — `src/`

React 19 + Tailwind + Zustand. Stores (`src/stores/`): `workspace`, `chat`, `ui`, the
`orchestrator` registry of in-flight runs, plus `models`/`moduleConfig`/`syntax`/`theme`.
**IDE shell**: `CommandBar` → `ActivityBar` → `SideBar` (Explorer · Search · Changes · Specs) → the
editor area (`EditorTabs` over a surface — Home · Spec · Activity · Library · Learn · Settings — or a file /
diff tab) with the panel under it (Runs · Terminal · History — the only place those live), the Assistant (⌘J) on the right, a `StatusBar`, and a
slide-over `OverlayPanel` for detail views that are not files. See [`renderer.md`](./renderer.md).

> **A workspace can be several repositories.** The renderer still passes the workspace root on
> every call, but git, GitHub and task runs take the *repository* they act in — see
> [`subsystems.md`](./subsystems.md) → Multi-repo workspaces.

## Two TypeScript projects

They compile independently — `npm run typecheck` runs both:

- `tsconfig.node.json` → `electron/**` (main + preload + shared), Node types only.
- `tsconfig.web.json` → `src/**` plus `electron/preload.ts` and `electron/shared/**`, DOM types.
- Path alias `@/*` → `src/*` (renderer only).

`electron/shared/types.ts` is compiled by **both**, so it must stay dependency-free (no Node,
no DOM, no third-party imports).

## End-to-end data flow (a chat/stream example)

1. Renderer calls `window.octo.claude.stream(payload)` (fire-and-forget `ipcRenderer.send`).
2. Preload forwards on channel `claude:stream`.
3. Main's handler → `streamClaude` → records a run (`db.ts`), composes steering + system,
   forks to `streamViaCli` / `streamViaApi`.
4. The backend emits `claude:event` messages (`delta` / `done` / `error`, and `question` when an
   interactive run pauses to ask the user — answered with `claude.answer`) via the shared
   `emit()`, which also mirrors output into SQLite.
5. Renderer's `claude.onEvent(handler)` (registered once) receives them and updates the
   `chat` / `orchestrator` stores by `requestId`.

Request/response calls (everything else) use `invoke()` and return a Promise directly.
