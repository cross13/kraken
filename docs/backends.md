# Claude Backends

Octo drives Claude through **two interchangeable backends**, chosen at runtime in
Settings (`settings.getBackend()` → `'cli' | 'api'`):

- **Local Claude CLI** (default) — spawns the user's `claude` binary. Free if they already pay
  for Claude Pro/Max, and their existing agents/skills/auth load automatically.
- **Anthropic API SDK** — `@anthropic-ai/sdk`, using an `sk-ant-…` key encrypted via OS keychain.

**Golden rule:** the two backends must stay **behaviorally interchangeable**. Anything
user-visible flows through the common `claude:event` stream — never special-case one backend in
a way the other can't match.

## Dispatch: `streamClaude`

All runs go through `streamClaude` in `electron/main.ts`. It:

1. **Records a run row** in SQLite (`beginRun` in `db.ts`) tagged with source/kind/agent/etc.
2. **Composes the system prompt** — prepends resolved **steering** (`composeSteeringSystem`) and
   any injected **skill** blocks to `payload.system`, so every run (chat, task, hook) gets project
   context + skill instructions uniformly. See [`subsystems.md`](./subsystems.md).
3. **Forks** to `streamViaCli` or `streamViaApi` based on the `backend` setting.
4. Both paths emit identical IPC via the shared **`emit()`**, which also **mirrors output into
   SQLite** (`appendRunResponse`, `finishRun`, `recordRunFile`).

Active child processes are tracked in **`activeStreams`** (keyed by `requestId`) for cancellation
(`claude:cancel`).

> **Not a backend: interactive terminals.** A `streamClaude` run takes one prompt and works to its
> end; the one thing it can be told on the way is the answer to a question it asked (below, only
> for `interactive` runs). Permission prompts, follow-up turns and CLI slash commands belong to the
> separate **Terminals** subsystem (`electron/terminal.ts`, a node-pty PTY running the real
> `claude` CLI). See [`subsystems.md`](./subsystems.md) → Terminals.

## Questions: `interactive` runs

`ClaudeStreamPayload.interactive` lets a run **stop and ask the user** instead of ending on a
question nobody can answer. Set it only for a run whose screen shows the question — today every run
`TaskRunner` starts (task, refine, rework); one nobody can answer would wait forever. There is no
timeout: the run stays paused, with everything it has read, until it is answered or stopped.

- **Queue** — `electron/runQuestions.ts` (`QuestionQueue`), one per run, kept on its `activeStreams`
  entry. It shows one question set at a time: Claude can ask twice in one message, and the CLI
  sends both requests at once.
- **CLI** — spawned with `--input-format stream-json --permission-prompt-tool stdio` and
  `AskUserQuestion` added to `--tools` (never to `--allowedTools`: approving it *is* answering it).
  The prompt goes in through stdin. The question arrives as a `control_request` /
  `can_use_tool` line and is answered with a `control_response` whose `updatedInput` carries
  `answers`. Any other tool that asks for permission is denied, which is what plain `-p` does.
  Stdin is closed on the `result` event, or the CLI would never exit.
- **API** — the same tool is declared on the request (`ASK_TOOL_SPEC`); a `tool_use` stop waits on
  the same queue and the conversation continues with the `tool_result`. Usage adds up over the
  requests.
- **Renderer** — a `question` event carries `ask` (`RunQuestionRequest`), and `ask: null` once the
  run moves on. `claude.answer(requestId, askId, answers)` resolves `false` when that question is
  no longer the one waiting.

## `streamViaCli`

- Flattens system + message history into a **single prompt**.
- Spawns:
  ```
  claude -p --output-format stream-json --verbose --permission-mode <mode> --allowedTools <…> \
         --tools <the same list> --disable-slash-commands [--strict-mcp-config]
  ```
- The subprocess **`cwd` is the workspace**, so Claude sees the user's code and `CLAUDE.md`.
  In a multi-repo workspace a task's `cwd` is **its repository** and every other folder it may
  touch is passed as `--add-dir <abs>` (the workspace root, where the spec lives, and the sibling
  repositories). The CLI loads the cwd's `CLAUDE.md` but not an add-dir's, so steering injects the
  latter. History and steering key on `runRoot(payload) = workspaceRoot ?? cwd`, never on the cwd,
  and a chat session is resumed only when cwd and add-dirs are both unchanged.
- **`expandedPath()`** augments `PATH` (`~/.claude/local/`, `/opt/homebrew/bin`, etc.) because
  Electron's inherited PATH is too narrow to find the binary.
- Parses the `stream-json` lines and turns them into `delta` / `done` / `error` events, plus
  file-touch records for the `run_files` table.
- **The CLI's `result` event ends the run**, not the process closing its pipes. A tool can leave a
  grandchild holding stdout open (a backgrounded command, a git/ssh helper), and waiting for
  `'close'` alone left such runs `running` forever. A `finish()` guard emits exactly one terminal
  event; `'exit'` (with a 1.5 s grace for the tail of stdout) and `'close'` are the fallback when no
  `result` arrives, and a CLI still alive 5 s after its `result` is sent SIGTERM.
- **`readOnly` runs** (`ClaudePayload.readOnly`, set by every code review) get `--allowedTools
  Read,Glob,Grep`, `--disallowedTools Write,Edit,MultiEdit,NotebookEdit,Bash` and permission mode
  `default` regardless of Settings — `acceptEdits` would auto-approve an edit the allow-list never
  named.
- `emit()` skips `sender.send` when the window is gone (it throws on a destroyed `webContents`)
  but still mirrors into SQLite and finishes the run row.

### A run is launched with only what it can use

Left to its defaults the CLI loads every MCP server, every built-in tool and every installed skill
into the prompt of every run. Measured on a machine with 13 MCP servers and 47 skills, a run that
answers one word cost about **30k input tokens and 4.2 s**; with the three flags below, about
**10k and 2.1 s**.

- `--tools <list>` — the built-in tools that exist at all, the same list as `--allowedTools`
  (`Read,Glob,Grep` on a `readOnly` run). A run therefore has no subagents and no todo list.
- `--disable-slash-commands` — the CLI's own skills. Safe because Octo injects the skills a run
  needs as text in the prompt (see `renderer.md` → skills).
- `--strict-mcp-config` — no MCP servers, unless the **`runMcp`** setting is on
  (Library › Settings › Advanced, *Load my MCP servers in runs*; off by default).

**`CLAUDE.md` is not injected on this backend.** The CLI reads the workspace's `CLAUDE.md` from the
run's cwd by itself, so `composeSteeringSystem` skips it when `cliLoadsClaudeMd` is set
(`streamClaude` and `steering:preview` both pass it for the CLI backend). `AGENTS.md`, which the
CLI does not read, is still injected, and so is `CLAUDE.md` on the API backend.

### Usage

`forwardCliEvent` records what a run consumed through `updateRunUsage` (`electron/db.ts`): every
main-thread `assistant` message's `usage` raises `context_tokens` (input + both cache halves — the
prompt that message was answered from; subagent messages are skipped, their window is their own),
and the closing `result` event gives the totals, `total_cost_usd`, `num_turns` and the model's
`contextWindow`. `streamViaApi` fills the same columns from `message_start` / `message_delta`.
Activity › Analytics draws them (`ContextChart`).

## `streamViaApi`

- Uses `@anthropic-ai/sdk` `messages.stream()` with the configured model and the composed system.
- Emits the same `delta` / `done` / `error` events through `emit()`.

## The event protocol

Renderer side is fire-and-forget + subscription:

```ts
window.octo.claude.stream(payload)            // ipcRenderer.send('claude:stream', …)
const off = window.octo.claude.onEvent(ev => { // subscribes to 'claude:event'
  // ev = { requestId, type: 'delta'|'done'|'error'|'question', text?, error?, channel?, ask? }
})
window.octo.claude.cancel(requestId)          // stops the tracked child / stream
window.octo.claude.answer(requestId, askId, answers) // unpauses an interactive run
```

The renderer correlates events back to the originating run by **`requestId`** and updates the
`chat` / `orchestrator` stores accordingly.

### Delta channels (rich rendering)

Each `delta` carries a **`channel`** (`StreamChannel` = `text | thinking | tool | tool_result`,
default `text`) so the UI can render Claude's output distinctly instead of as one flat blob:

- `text` — assistant prose (markdown).
- `thinking` — extended-thinking blocks (assistant `thinking` blocks / `thinking_delta`).
- `tool` — a tool/command call; the text is the human-readable `summarizeToolUse` markdown
  (a fenced bash block for `Bash`, a `path` for `Edit`/`Write`).
- `tool_result` — a truncated preview of a tool's result (CLI `user` events).

`emit(…, channel)` sets it; `forwardCliEvent` (CLI) and `streamViaApi` (API) classify blocks
into channels. The **text stays human-readable** — the channel is only a styling hint, so the
SQLite run log (`appendRunResponse`) stays readable too (non-`text` channels are set off with
blank lines). The chat store groups consecutive same-channel deltas into `MessageSegment`s
(`{ kind, text }`), and `ChatPanel` renders each: prose as markdown, thinking/result as
collapsible blocks, tool as a "Command" card. See [`renderer.md`](./renderer.md).

### The `stream` payload

Beyond `messages` / `system` / `model` / `maxTokens` / `cwd`, the payload carries
routing/audit metadata that ends up on the run row and the agent graph: `source`, `specId`,
`agent`, `fileHints`, `manualRefs`, `skill`, `skillScope`, `routeReason`, `agentScope`, `kind`,
`taskId`, `wave`, `dependsOn`. Populate these when starting a run so History/Orchestrator/Graph
stay accurate. See the exact shape in `electron/preload.ts` → `claude.stream`.

`conversation` is a chat thread's id (`chat.threadId`, new on *clear*). On the CLI backend, turns
that share it **continue one CLI session**: `streamViaCli` keeps `chatSessions` (thread → session
id, cwd, system hash, model, turn count) and, when the next turn is exactly one exchange longer
with the same system prompt, folder and model, sends only the new message with `--resume <id>`
instead of re-flattening the whole history. Anything else — a new skill or `pendingContext` in the
system prompt, an errored turn, an app restart — starts a fresh session with the full history, so
resuming is an optimisation that can only fall back to the old behaviour.

## Permissions & model

- `settings.getPermissions()` → `{ allowedTools, permissionMode, allowBash, runMcp }` feeds the CLI flags
  and constrains the API tool set.
- Model resolution is surfaced for transparency via `ModelSource`
  (`explicit | settings-default | cli-default | api-default`) and `resolved_model` on the run row.

### Models per step

`models.modelFor(step)` returns the model a run passes as `payload.model`, or `undefined` to
inherit the global default. Two overrides exist: the **planning model** (requirements / plan /
tasks / audit) and the **model for short runs** (`'light'`, stored in `octo.lightModel`), used by
the runs that write one short thing and stop — the completion summary, the PR description, a ticket
draft, the open-questions list. It defaults to the CLI alias `haiku`; `LIGHT_INHERIT` switches it
off. `streamViaApi` ignores a bare alias (anything not starting with `claude-`) and uses the
default model, because only the CLI resolves aliases.

## Model discovery (`models:list`)

The Settings model menu is **discovered, not hardcoded**. `discoverModels()` in `main.ts` merges
three sources into `ModelInfo[]`, each entry tagged with the `ModelOrigin` that produced it:

| `source` | Where it comes from | Trust |
| --- | --- | --- |
| `'api'` | `GET /v1/models` with the stored key | Authoritative for the user's account; carries real `max_input_tokens` / `max_tokens` |
| `'cli-config'` | `model` in `~/.claude/settings.json`, `<workspace>/.claude/settings.json`, `settings.local.json`, or `$ANTHROPIC_MODEL` | The id the installed CLI is configured to use — includes aliases (`opus[1m]`) no catalog contains |
| `'catalog'` | `MODEL_CATALOG` in `main.ts` | A known-good id. Availability **not** verified — the UI says so |

Two implementation notes that are load-bearing:

- **The Models API is called over raw `fetch`, not the SDK.** The pinned `@anthropic-ai/sdk`
  (`^0.32.1`) predates the `client.models` resource. `fetchApiModels()` does the paginated
  `after_id` walk itself, keeping discovery independent of the SDK version — the same
  dependency-free approach as `github.ts`.
- **There is deliberately no per-model probe on the CLI backend.** The CLI only validates
  `--model` by *starting a real run*: an invalid id fails fast (~2s, free), but a valid one issues
  a live billable request (measured ~$0.03 and ~5s each, dominated by system-prompt cache
  creation). Probing a catalog would silently spend the user's credits to populate a dropdown, so
  CLI-only setups get config + catalog with an honest "not verified" badge instead.

Discovery re-runs on workspace change and after the API key is saved or cleared. Keep
`MODEL_CATALOG` in sync with the current Claude lineup when models ship or retire.
