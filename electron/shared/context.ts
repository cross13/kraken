// The context viewer's vocabulary: what a run's prompt is made of before the
// model reads a word of the task, who puts each piece there, and how big it is.
//
// Dependency-free on purpose — the main process builds the inventory
// (`electron/contextInventory.ts`), the renderer reads it (Activity › Context)
// and splits recorded system prompts with the same helpers.

/**
 * Characters per token, as a rule of thumb for markdown and code. Nothing here
 * calls a tokenizer: every figure derived from it is an estimate and the UI
 * marks it `≈`. The measured numbers (the `runs` table) come from the backend.
 */
export const CHARS_PER_TOKEN = 3.5;

export const estimateTokens = (text: string | number | null | undefined): number => {
  const chars = typeof text === 'number' ? text : (text ?? '').length;
  return chars <= 0 ? 0 : Math.ceil(chars / CHARS_PER_TOKEN);
};

/**
 * What the CLI itself puts in a run's prompt as Octo launches it (`--tools`
 * limited to the allowed list, `--disable-slash-commands`, strict MCP): its
 * system prompt plus the schemas of those tools. Observed, not computed — see
 * `docs/backends.md`; the viewer shows the lightest measured run beside it.
 */
export const CLI_BASE_TOKENS = 10_000;

export type ContextGroup = 'base' | 'memory' | 'steering' | 'mcp';

/**
 * `always` — in the prompt of every run. `conditional` — only when something
 * about the run asks for it (a matching path, a `#name`). `off` — exists, but
 * the current settings keep it out.
 */
export type ContextLoad = 'always' | 'conditional' | 'off';

/** Why a source is (or is not) in a run — the renderer turns it into a sentence. */
export type ContextReason =
  | 'cli-base'
  | 'project-memory'
  | 'parent-memory'
  | 'user-memory'
  | 'local-memory'
  | 'rule'
  | 'rule-scoped'
  | 'import'
  | 'auto-memory'
  | 'steering-root'
  | 'steering-always'
  | 'steering-pinned'
  | 'steering-filematch'
  | 'steering-manual'
  | 'steering-auto'
  | 'mcp-on'
  | 'mcp-off';

export interface ContextSource {
  id: string;
  group: ContextGroup;
  /** Short name: a file name, a steering doc's name. */
  label: string;
  /** Absolute path, when the source is a file. */
  path?: string;
  scope?: 'workspace' | 'global';
  chars: number;
  /** Estimated tokens that enter the prompt (for `steering-auto`, its one menu line). */
  tokens: number;
  load: ContextLoad;
  /** Who puts it in the prompt: the Claude CLI on its own, or Octo's injection. */
  loader: 'cli' | 'octo';
  reason: ContextReason;
  /** A glob, the file that imports it, the tool list — whatever `reason` refers to. */
  detail?: string;
  /** `tokens` is a rule of thumb rather than a file's size. */
  approximate?: boolean;
  /** Its size cannot be known without starting it (MCP tool schemas). */
  unmeasured?: boolean;
  /** `id` of an earlier source that already loads this same file. */
  duplicateOf?: string;
}

export interface ContextMcpServer {
  name: string;
  /** Where it is configured: the repo's `.mcp.json`, or `~/.claude.json` (user / this project). */
  scope: 'project' | 'user' | 'local';
}

export interface ContextInventory {
  root: string;
  backend: 'cli' | 'api';
  /** The `runMcp` setting: do one-shot runs load the user's MCP servers. */
  runMcp: boolean;
  /** The tools a writing run is launched with. */
  tools: string[];
  sources: ContextSource[];
  mcpServers: ContextMcpServer[];
}

/** One run's measured usage, without its text — the Context view's history query. */
export interface RunUsageRow {
  id: string;
  spec_id: string | null;
  kind: string | null;
  source: string;
  agent: string | null;
  skill: string | null;
  task_id: string | null;
  status: string;
  model: string | null;
  resolved_model: string | null;
  started_at: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  context_tokens: number | null;
  context_window: number | null;
  cost_usd: number | null;
  num_turns: number | null;
  /** Length of the recorded system prompt (steering + skills + agent + instructions). */
  system_chars: number | null;
  prompt_chars: number | null;
}

// ---------------------------------------------------------------------------
// Splitting a recorded system prompt back into what it was assembled from
// ---------------------------------------------------------------------------

export type PromptPartKind = 'steering' | 'steering-menu' | 'skill' | 'agent' | 'instructions';

export interface PromptPart {
  kind: PromptPartKind;
  /** The steering doc, skill or agent this part is. */
  name?: string;
  chars: number;
  tokens: number;
}

const SEP = '\n\n---\n\n';

/**
 * Take a run's stored `system` apart. It mirrors the two places that build it:
 * `composeSteeringSystem` in `main.ts` (`<project-steering>` holding
 * `# Steering: <name>` sections) and `skillSystemBlock` in `agentRouter.ts`
 * (`# Active skill: <name>`). The bodies of the installed agent and skills are
 * passed in because a block's end is not marked — a body may contain the
 * separator itself — so the last skill block is measured against the body that
 * was injected, and the agent is found by its text.
 */
export function splitSystemPrompt(
  system: string | null | undefined,
  known: { agent?: { name: string; body: string } | null; skills?: { name: string; body?: string }[] } = {}
): PromptPart[] {
  const parts: PromptPart[] = [];
  let rest = system ?? '';
  if (!rest) return parts;
  const add = (kind: PromptPartKind, text: string, name?: string) => {
    if (!text) return;
    parts.push({ kind, name, chars: text.length, tokens: estimateTokens(text) });
  };

  const steer = rest.match(/^<project-steering>\n([\s\S]*?)\n<\/project-steering>(?:\n\n---\n\n)?/);
  if (steer) {
    rest = rest.slice(steer[0].length);
    const inner = steer[1];
    const heads = [...inner.matchAll(/(?:^|\n\n---\n\n)# (Steering: ([^\n]+)|Available steering[^\n]*)\n/g)];
    if (heads.length === 0) add('steering', inner);
    heads.forEach((h, i) => {
      const from = h.index ?? 0;
      const to = i + 1 < heads.length ? (heads[i + 1].index ?? inner.length) : inner.length;
      const text = inner.slice(from, to);
      if (h[2]) add('steering', text, h[2].trim());
      else add('steering-menu', text);
    });
  }

  // Skill blocks. Headers are found anywhere a block can start; each block runs
  // to the next header, and the last one to the end of its installed body.
  const heads = [...rest.matchAll(/(?:^|\n\n)# Active skill: ([^\n]+)\n?/g)];
  const cut: [number, number][] = [];
  heads.forEach((h, i) => {
    const from = (h.index ?? 0) + (h[0].startsWith('\n\n') ? 2 : 0);
    const name = h[1].split(' — ')[0].trim();
    let to: number;
    if (i + 1 < heads.length) {
      to = heads[i + 1].index ?? rest.length;
    } else {
      const body = (known.skills?.find((s) => s.name === name)?.body ?? '').trim();
      const headerEnd = (h.index ?? 0) + h[0].length;
      const at = body ? rest.indexOf(body, headerEnd - 1) : -1;
      if (at >= 0 && at - headerEnd <= 2) to = at + body.length;
      else {
        const sep = rest.indexOf(SEP, headerEnd);
        to = sep >= 0 ? sep : rest.length;
      }
    }
    add('skill', rest.slice(from, to), name);
    cut.push([from, to]);
  });
  for (const [from, to] of cut.reverse()) rest = rest.slice(0, from) + rest.slice(to);

  const agentBody = (known.agent?.body ?? '').trim();
  if (agentBody && rest.includes(agentBody)) {
    add('agent', agentBody, known.agent!.name);
    rest = rest.replace(agentBody, '');
  }

  // What is left is Octo's own instructions for the step, minus the separators.
  const left = rest.split(SEP).join('').trim();
  add('instructions', left);
  return parts;
}
