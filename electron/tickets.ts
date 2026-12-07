// Keeping a spec and its tracker ticket in step.
//
// Octo does not model tickets — the tracker does. What lives here is the
// translation: for a given moment in a spec's life ("plan approved", "PR
// opened"), which tool on which MCP server gets called, with what arguments.
//
// Two rules shape the design:
//
// 1. **Every write is a `TicketAction` first.** Nothing calls a tool directly;
//    an adapter builds `{tool, args, summary}`, the renderer shows exactly that
//    for confirmation, and only then is it sent. A sync that writes into a
//    board shared with your team has to be inspectable before it happens, not
//    explicable afterwards.
// 2. **Adapters are per-tracker, mappings are discovered.** The `tracker`
//    adapter is written against that server's real tool schema. Anything else
//    goes through `generic`, which matches capabilities to tool names by
//    heuristic and lets the user correct it — Octo cannot invent an API it has
//    never seen.

import { JIRA_TOOLS } from './shared/jira.js';
import { extractTasksSection } from './shared/planTasks.js';
import type {
  SpecKind,
  McpToolMeta,
  TicketSummary,
  SpecMeta,
  TicketAction,
  TicketCapability,
  TicketCriterion,
  TicketDetail,
  TicketProviderConfig,
} from './shared/types.js';

// ---------- discovering which tool serves which capability ----------

/**
 * Name fragments that suggest a tool implements a capability. Ordered: an
 * earlier pattern wins, so `create_task` beats `add_task_to_mission` for
 * `create`.
 */
const CAPABILITY_HINTS: Record<TicketCapability, string[][]> = {
  create: [['create', 'task'], ['create', 'issue'], ['create', 'ticket'], ['create']],
  search: [['list', 'task'], ['search', 'issue'], ['list', 'issue'], ['search']],
  scopes: [['list', 'client'], ['list', 'project'], ['list', 'team'], ['list', 'workspace']],
  get: [['get', 'task'], ['get', 'issue'], ['get', 'ticket']],
  comment: [['comment']],
  transition: [['move', 'task'], ['transition'], ['update', 'status'], ['set', 'status']],
  'set-plan': [['set', 'plan'], ['update', 'plan']],
  'approve-plan': [['approve', 'plan']],
  'check-criteria': [['check', 'criteria'], ['criteria']],
  'link-branch': [['link', 'branch']],
  'link-pr': [['link', 'pull'], ['link', 'pr']],
};

/** Best-effort capability → tool mapping from what a server advertises. */
export function discoverToolMap(tools: McpToolMeta[]): Partial<Record<TicketCapability, string>> {
  const names = tools.map((t) => t.name);
  const out: Partial<Record<TicketCapability, string>> = {};
  for (const [cap, patterns] of Object.entries(CAPABILITY_HINTS) as [
    TicketCapability,
    string[][],
  ][]) {
    for (const parts of patterns) {
      const hit = names.find((n) => {
        const low = n.toLowerCase();
        return parts.every((p) => low.includes(p));
      });
      if (hit) {
        out[cap] = hit;
        break;
      }
    }
  }
  return out;
}

// ---------- the events a spec can raise ----------

export type TicketEvent =
  | { kind: 'spec-created' }
  | { kind: 'plan-approved'; plan: string; criteria: string[] }
  | { kind: 'phase-advanced'; phase: string }
  | { kind: 'branch-created'; branch: string; repo?: string }
  | { kind: 'pr-opened'; url: string; number?: number; repo?: string }
  | { kind: 'spec-done'; summary?: string };

/** A stable id per event, so the same advance never fires twice. */
export function eventId(ev: TicketEvent): string {
  switch (ev.kind) {
    case 'phase-advanced':
      return `phase-advanced:${ev.phase}`;
    case 'branch-created':
      return ev.repo ? `branch-created:${ev.repo}:${ev.branch}` : `branch-created:${ev.branch}`;
    case 'pr-opened':
      return `pr-opened:${ev.url}`;
    default:
      return ev.kind;
  }
}

// ---------- adapters ----------

/**
 * Which tool serves a capability. A mapping the user set always wins; Jira falls
 * back to its pinned names so a provider works before anyone presses *Connect*,
 * which is the difference between "not configured yet" and "silently does
 * nothing".
 */
function tool(cfg: TicketProviderConfig, cap: TicketCapability): string | null {
  return cfg.tools?.[cap] ?? (cfg.preset === 'jira' ? (JIRA_TOOLS[cap] ?? null) : null);
}

/**
 * The tracker's own model, which lines up with SDD almost exactly: a task
 * carries a markdown plan plus numbered validation criteria, approving that
 * plan is what unblocks implementation, and branches and PRs link to the task.
 */
function trackerActions(
  cfg: TicketProviderConfig,
  meta: SpecMeta,
  ev: TicketEvent
): TicketAction[] {
  const key = meta.ticket?.key;
  const client = cfg.defaults?.client;

  switch (ev.kind) {
    case 'spec-created': {
      const t = tool(cfg, 'create');
      if (!t || !client) return [];
      return [
        {
          capability: 'create',
          tool: t,
          args: {
            client,
            title: meta.name,
            ...(meta.brief ? { description: meta.brief } : {}),
          },
          summary: `Create a task "${meta.name}" for ${client}`,
        },
      ];
    }
    case 'plan-approved': {
      if (!key) return [];
      const out: TicketAction[] = [];
      const setPlan = tool(cfg, 'set-plan');
      if (setPlan)
        out.push({
          capability: 'set-plan',
          tool: setPlan,
          args: { task: key, plan: ev.plan, ...(ev.criteria.length ? { criteria: ev.criteria } : {}) },
          summary: `Write the plan and ${ev.criteria.length} criteria onto ${key}`,
        });
      const approve = tool(cfg, 'approve-plan');
      if (approve)
        out.push({
          capability: 'approve-plan',
          tool: approve,
          args: { task: key, note: 'Approved in Octo.' },
          summary: `Approve the plan on ${key}`,
        });
      return out;
    }
    case 'branch-created': {
      const t = tool(cfg, 'link-branch');
      if (!t || !key) return [];
      return [
        {
          capability: 'link-branch',
          tool: t,
          args: { task: key, branch: ev.branch },
          summary: `Link branch ${ev.branch}${ev.repo ? ` (${ev.repo})` : ''} to ${key}`,
        },
      ];
    }
    case 'pr-opened': {
      const t = tool(cfg, 'link-pr');
      if (!t || !key) return [];
      return [
        {
          capability: 'link-pr',
          tool: t,
          args: { task: key, pull_request: ev.url },
          summary: `Link the pull request${ev.repo ? ` of ${ev.repo}` : ''} to ${key} and move it to review`,
        },
      ];
    }
    case 'phase-advanced': {
      // The tracker derives review state from the linked PR, so an intermediate
      // phase is a note, not a status change — moving it here would fight it.
      const t = tool(cfg, 'comment') ?? tool(cfg, 'transition');
      if (!t || !key || !tool(cfg, 'comment')) return [];
      return [
        {
          capability: 'comment',
          tool: t,
          args: { task: key, body: `Octo: ${ev.phase} approved.` },
          summary: `Note on ${key}: ${ev.phase} approved`,
        },
      ];
    }
    case 'spec-done': {
      const t = tool(cfg, 'transition');
      if (!t || !key) return [];
      return [
        {
          capability: 'transition',
          tool: t,
          args: { task: key, status: 'in_review', note: ev.summary ?? 'All tasks complete (Octo).' },
          summary: `Move ${key} to in_review`,
        },
      ];
    }
  }
}

/**
 * Anything Octo has not been taught. It uses the discovered tool names and the
 * argument names most trackers agree on; the confirmation step is what makes
 * this safe, because the user sees the exact call before it goes out.
 */
function genericActions(
  cfg: TicketProviderConfig,
  meta: SpecMeta,
  ev: TicketEvent
): TicketAction[] {
  const key = meta.ticket?.key;
  switch (ev.kind) {
    case 'spec-created': {
      const t = tool(cfg, 'create');
      if (!t) return [];
      return [
        {
          capability: 'create',
          tool: t,
          args: { ...(cfg.defaults ?? {}), title: meta.name, summary: meta.name, description: meta.brief ?? '' },
          summary: `Create an issue "${meta.name}"`,
        },
      ];
    }
    case 'plan-approved':
    case 'phase-advanced':
    case 'spec-done': {
      const t = tool(cfg, 'comment');
      if (!t || !key) return [];
      const body =
        ev.kind === 'plan-approved'
          ? `Octo: plan approved.\n\n${ev.plan}`
          : ev.kind === 'spec-done'
            ? `Octo: all tasks complete.${ev.summary ? `\n\n${ev.summary}` : ''}`
            : `Octo: ${ev.phase} approved.`;
      return [
        {
          capability: 'comment',
          tool: t,
          args: { ...(cfg.defaults ?? {}), issue: key, key, body },
          summary: `Comment on ${key}`,
        },
      ];
    }
    case 'branch-created':
    case 'pr-opened': {
      const t = tool(cfg, ev.kind === 'pr-opened' ? 'link-pr' : 'link-branch') ?? tool(cfg, 'comment');
      if (!t || !key) return [];
      const what = ev.kind === 'pr-opened' ? `pull request ${ev.url}` : `branch ${ev.branch}`;
      return [
        {
          capability: ev.kind === 'pr-opened' ? 'link-pr' : 'link-branch',
          tool: t,
          args: { ...(cfg.defaults ?? {}), issue: key, key, body: `Octo linked ${what}.` },
          summary: `Record ${what} on ${key}`,
        },
      ];
    }
  }
}

/**
 * Jira, through the Atlassian Rovo MCP server.
 *
 * Two things shape this adapter. **Everything is Markdown** — the server
 * converts to and from Atlassian Document Format at its own boundary, so
 * comment bodies are plain strings with `contentFormat: 'markdown'`. And
 * **nothing writes the description**: `editJiraIssue` silently drops the media
 * nodes Markdown cannot represent, which would destroy attachments on an issue
 * someone else filed. The approved plan goes in as a comment instead.
 */
function jiraActions(
  cfg: TicketProviderConfig,
  meta: SpecMeta,
  ev: TicketEvent,
  hints?: TicketHints
): TicketAction[] {
  const key = meta.ticket?.key;
  const cloudId = cfg.defaults?.cloudId;
  if (!cloudId) return [];

  const comment = (body: string, summary: string): TicketAction[] => {
    const t = tool(cfg, 'comment');
    if (!t || !key) return [];
    return [
      {
        capability: 'comment',
        tool: t,
        args: { cloudId, issueIdOrKey: key, commentBody: body, contentFormat: 'markdown' },
        summary,
      },
    ];
  };

  switch (ev.kind) {
    case 'spec-created': {
      const t = tool(cfg, 'create');
      const projectKey = cfg.defaults?.projectKey;
      if (!t || !projectKey) return [];
      return [
        {
          capability: 'create',
          tool: t,
          args: {
            cloudId,
            projectKey,
            issueTypeName: cfg.defaults?.issueType ?? (meta.kind === 'bugfix' ? 'Bug' : 'Task'),
            summary: meta.name,
            ...(meta.brief ? { description: meta.brief } : {}),
          },
          summary: `Create a ${meta.kind === 'bugfix' ? 'Bug' : 'Task'} "${meta.name}" in ${projectKey}`,
        },
      ];
    }
    case 'plan-approved': {
      const body =
        ev.plan +
        (ev.criteria.length
          ? `\n\n**Acceptance criteria**\n${ev.criteria.map((c) => `- ${c}`).join('\n')}`
          : '');
      // The plan hangs off its ticket as a sub-task: it shows up in the issue's
      // own child list, can be assigned and closed, and never touches the
      // description someone else wrote. `planAs: comment` restores the old
      // behaviour for a project whose scheme has no sub-task type.
      const create = tool(cfg, 'create');
      if (cfg.defaults?.planAs !== 'comment' && create && key) {
        const projectKey = cfg.defaults?.projectKey ?? key.replace(/-\d+$/, '');
        const type = cfg.defaults?.subtaskType ?? 'Sub-task';
        return [
          {
            capability: 'create',
            tool: create,
            args: {
              cloudId,
              projectKey,
              issueTypeName: type,
              parent: key,
              summary: `Plan · ${meta.name}`,
              description: body,
            },
            summary: `Add the plan and ${ev.criteria.length} criteria to ${key} as a ${type}`,
          },
        ];
      }
      return comment(
        `**Plan approved in Octo.**\n\n${body}`,
        `Post the plan and ${ev.criteria.length} criteria to ${key} as a comment`
      );
    }
    case 'phase-advanced':
      return comment(`Octo: **${ev.phase}** approved.`, `Note on ${key}: ${ev.phase} approved`);
    case 'branch-created':
      return comment(`Octo linked branch \`${ev.branch}\`.`, `Record branch ${ev.branch} on ${key}`);
    case 'pr-opened':
      return comment(`Octo opened a pull request: ${ev.url}`, `Record the pull request on ${key}`);
    case 'spec-done': {
      const t = tool(cfg, 'transition');
      if (!t || !key) return [];
      // Jira transitions are addressed by id, and the ids differ per project
      // workflow. `planTicketSync` resolves them before this runs, so the
      // confirmation panel shows the id that will actually be sent.
      const wanted = cfg.defaults?.doneStatus ?? 'In Review';
      const match = (hints?.transitions ?? []).find(
        (tr) => tr.name.toLowerCase() === wanted.toLowerCase()
      );
      if (!match) return [];
      return [
        {
          capability: 'transition',
          tool: t,
          args: { cloudId, issueIdOrKey: key, transition: { id: match.id } },
          summary: `Move ${key} to "${match.name}"`,
        },
      ];
    }
  }
}

/**
 * What this provider would do about this event — possibly nothing, when the
 * server has no tool for it or the spec has no ticket yet.
 */
/**
 * Data an adapter needs but cannot fetch: resolved by the orchestrator, which
 * already owns the connection, so the adapters stay pure and stub-testable and
 * the confirmation panel keeps showing exactly what will be sent.
 */
export interface TicketHints {
  transitions?: { id: string; name: string }[];
}

export function planTicketActions(
  cfg: TicketProviderConfig,
  meta: SpecMeta,
  ev: TicketEvent,
  hints?: TicketHints
): TicketAction[] {
  if (!cfg.enabled) return [];
  // A spec that already carries a ticket must never propose creating another —
  // re-running creation is the one mistake here that leaves litter in a board
  // shared with the team, and it cannot be undone from Octo.
  if (ev.kind === 'spec-created' && meta.ticket?.key) return [];
  // Everything else needs a ticket to act on; only creation makes one.
  if (ev.kind !== 'spec-created' && !meta.ticket?.key) return [];
  // An exhaustive switch, not a ternary: widening the preset union without
  // handling the new case has to be a type error. A silent fall-through to
  // `genericActions` would post `{issue, key, body}` at `createJiraIssue` and
  // come back as a schema rejection with no clue why.
  switch (cfg.preset) {
    case 'tracker':
      return trackerActions(cfg, meta, ev);
    case 'jira':
      return jiraActions(cfg, meta, ev, hints);
    case 'generic':
      return genericActions(cfg, meta, ev);
  }
}

/** A ticket written in Octo before any spec exists — Home's *Create a ticket*. */
export interface TicketDraft {
  title: string;
  description: string;
  kind: SpecKind;
}

/**
 * The one call that would file `draft` in this tracker, or why there is none.
 *
 * It goes through the same adapters as a spec's `spec-created` event, so a
 * ticket filed from Home and one filed from a spec are shaped identically —
 * and, like every other write, it is built here to be shown before it is sent.
 */
export function planTicketCreate(
  cfg: TicketProviderConfig,
  draft: TicketDraft
): { action?: TicketAction; error?: string } {
  if (!cfg.enabled) return { error: 'That tracker is switched off.' };
  const stamp = new Date().toISOString();
  const meta: SpecMeta = {
    id: '',
    name: draft.title,
    kind: draft.kind,
    phase: 'requirements',
    path: '',
    createdAt: stamp,
    updatedAt: stamp,
    brief: draft.description,
  };
  const [action] = planTicketActions(cfg, meta, { kind: 'spec-created' });
  if (action) return { action };
  if (!tool(cfg, 'create'))
    return { error: 'No tool for creating a ticket is mapped — set it in Library › Tickets.' };
  return {
    error:
      cfg.preset === 'jira'
        ? 'Jira needs a site and a project key before it can create an issue — set them in Library › Tickets.'
        : 'This tracker needs a client selected before it can create a task — set it in Library › Tickets.',
  };
}

/**
 * Whether this event has already been applied to this spec's ticket. The sync
 * engine records `eventId` after a successful call, so re-approving a phase or
 * reopening a spec does not comment twice.
 */
export function alreadyApplied(meta: SpecMeta, ev: TicketEvent): boolean {
  return (meta.ticket?.applied ?? []).includes(eventId(ev));
}

/**
 * Pull a ticket key and URL out of whatever a create call answered with.
 * Structured content is checked first because it is the contract; the text is a
 * fallback for servers that only answer in prose.
 */
export function parseTicketRef(
  structured: unknown,
  text: string
): { key: string | null; url: string | null } {
  const s = (structured ?? {}) as Record<string, unknown>;
  const nested = (s.task ?? s.issue ?? s.data ?? {}) as Record<string, unknown>;
  const pick = (...names: string[]) => {
    for (const n of names) {
      for (const src of [s, nested]) {
        const v = src[n];
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
    }
    return null;
  };
  const key = pick('key', 'identifier', 'id', 'task', 'issueKey');
  const url = pick('url', 'link', 'html_url', 'permalink');
  if (key) return { key, url };

  // e.g. "Created OCTO-42: …" — an uppercase project prefix and a number.
  const m = text.match(/\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b/);
  return { key: m ? m[1] : null, url: url ?? (text.match(/https?:\/\/\S+/)?.[0] ?? null) };
}

// ---------- listing what is open ----------

/** Statuses that mean "no longer worth starting a spec from". */
const DONE_STATUS = /^(done|closed|complete|completed|resolved|shipped|cancell?ed|archived|wont.?fix|duplicate)$/i;

export function isDoneStatus(status: string | undefined): boolean {
  return Boolean(status && DONE_STATUS.test(status.trim().replace(/[\s_-]+/g, '')));
}

function firstArray(value: unknown, depth = 0): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object' || depth > 2) return null;
  for (const key of ['tasks', 'issues', 'items', 'results', 'data', 'records', 'values']) {
    const v = (value as Record<string, unknown>)[key];
    const found = firstArray(v, depth + 1);
    if (found) return found;
  }
  for (const v of Object.values(value as Record<string, unknown>)) {
    const found = firstArray(v, depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * Atlassian Document Format → plain text.
 *
 * Jira stores every piece of rich text as a node tree — a description comes
 * back as `{type: 'doc', content: [...]}`, never as a string — so every
 * `typeof v === 'string'` test below skips straight past it. Flattening it here
 * is what puts a Jira ticket's actual words on the card and into the spec's
 * brief, instead of the blank line they landed on before.
 */
const ADF_BLOCKS = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'rule',
  'panel',
  'tableRow',
  'mediaSingle',
  'mediaGroup',
]);

function adfText(node: unknown, depth = 0): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map((n) => adfText(n, depth)).join('');
  if (!node || typeof node !== 'object' || depth > 12) return '';
  const n = node as Record<string, unknown>;
  const attrs = (n.attrs ?? {}) as Record<string, unknown>;
  switch (n.type) {
    case 'text':
      return typeof n.text === 'string' ? n.text : '';
    case 'hardBreak':
      return '\n';
    // A mention, an emoji and a link card carry their whole rendering in
    // `attrs` and have no children, so recursing into them yields nothing —
    // which is how "@someone" vanishes from the middle of a sentence.
    case 'mention':
    case 'emoji':
      return typeof attrs.text === 'string' ? attrs.text : '';
    case 'inlineCard':
      return typeof attrs.url === 'string' ? attrs.url : '';
  }
  const inner = adfText(n.content, depth + 1);
  return ADF_BLOCKS.has(String(n.type)) ? `${inner}\n` : inner;
}

/** An ADF document node, as opposed to any other object sitting in a field. */
function isAdf(v: unknown): boolean {
  return Boolean(v) && typeof v === 'object' && (v as Record<string, unknown>).type === 'doc';
}

/**
 * Atlassian Document Format → markdown, for text whose *structure* is the point.
 *
 * `adfText` is right for a card and a brief, and wrong for a plan: it drops the
 * `##` off a heading and the checkbox off a task line, and those are exactly
 * what `extractTasksSection` reads to decide whether a plan can be run. A plan
 * Octo posted as markdown comes back from Jira as a node tree, so reading it
 * back means rebuilding the markdown it was written in.
 */
function adfMarkdown(node: unknown, depth = 0): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map((n) => adfMarkdown(n, depth)).join('');
  if (!node || typeof node !== 'object' || depth > 16) return '';
  const n = node as Record<string, unknown>;
  const attrs = (n.attrs ?? {}) as Record<string, unknown>;
  const kids = Array.isArray(n.content) ? (n.content as unknown[]) : [];
  const inline = () => kids.map((k) => adfMarkdown(k, depth + 1)).join('');
  const blocks = () =>
    kids
      .map((k) => adfMarkdown(k, depth + 1).replace(/\n+$/, ''))
      .filter(Boolean)
      .join('\n\n');
  /** One list item: its first line after the marker, the rest indented under it. */
  const item = (marker: string, k: unknown) => {
    const body = adfMarkdown(k, depth + 1).replace(/\n+$/, '');
    const [first = '', ...rest] = body.split('\n');
    return [`${marker}${first}`, ...rest.map((l) => (l ? `  ${l}` : l))].join('\n');
  };

  switch (n.type) {
    case 'doc':
      return `${blocks()}\n`;
    case 'text': {
      let text = typeof n.text === 'string' ? n.text : '';
      const marks = Array.isArray(n.marks) ? (n.marks as Record<string, unknown>[]) : [];
      const has = (type: string) => marks.some((m) => m?.type === type);
      if (has('code')) return `\`${text}\``;
      if (has('strong')) text = `**${text}**`;
      if (has('em')) text = `_${text}_`;
      const link = marks.find((m) => m?.type === 'link');
      const href = (link?.attrs as Record<string, unknown> | undefined)?.href;
      return typeof href === 'string' && href !== text ? `[${text}](${href})` : text;
    }
    case 'hardBreak':
      return '\n';
    case 'mention':
    case 'emoji':
      return typeof attrs.text === 'string' ? attrs.text : '';
    case 'inlineCard':
      return typeof attrs.url === 'string' ? attrs.url : '';
    case 'paragraph':
      return `${inline()}\n`;
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(attrs.level) || 1));
      return `${'#'.repeat(level)} ${inline()}\n`;
    }
    case 'rule':
      return '---\n';
    case 'codeBlock': {
      const lang = typeof attrs.language === 'string' ? attrs.language : '';
      return `\`\`\`${lang}\n${kids.map((k) => adfText(k)).join('')}\n\`\`\`\n`;
    }
    case 'blockquote':
    case 'panel':
      return `${blocks()
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n')}\n`;
    case 'bulletList':
      return `${kids.map((k) => item('- ', k)).join('\n')}\n`;
    case 'orderedList': {
      const start = Number(attrs.order) || 1;
      return `${kids.map((k, i) => item(`${start + i}. `, k)).join('\n')}\n`;
    }
    // Jira's own checkbox list. Markdown `- [ ] T1: …` may be stored as this
    // or as a bullet whose text starts with `[ ]`; both come out the same.
    case 'taskList':
      return `${kids
        .map((k) => {
          const state = ((k as Record<string, unknown>)?.attrs as Record<string, unknown> | undefined)?.state;
          return item(state === 'DONE' ? '- [x] ' : '- [ ] ', k);
        })
        .join('\n')}\n`;
    case 'taskItem':
      return `${inline()}\n`;
    case 'listItem':
      return `${kids.map((k) => adfMarkdown(k, depth + 1).replace(/\n+$/, '')).join('\n')}\n`;
    case 'table': {
      const rows = kids.map((row) => {
        const cells = Array.isArray((row as Record<string, unknown>)?.content)
          ? ((row as Record<string, unknown>).content as unknown[])
          : [];
        return `| ${cells
          .map((c) => adfMarkdown(c, depth + 1).trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|'))
          .join(' | ')} |`;
      });
      if (rows.length) {
        const width = rows[0].split(' | ').length;
        rows.splice(1, 0, `|${' --- |'.repeat(width)}`);
      }
      return `${rows.join('\n')}\n`;
    }
    case 'tableHeader':
    case 'tableCell':
      return blocks();
  }
  return kids.length ? blocks() : '';
}

/** `str` for long text: a string as it is, an ADF document as markdown. */
function md(scopes: Record<string, unknown>[], ...names: string[]): string | undefined {
  for (const s of scopes) {
    for (const n of names) {
      const v = s[n];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (isAdf(v)) {
        const out = adfMarkdown(v).trim();
        if (out) return out;
      }
    }
  }
  return undefined;
}

function str(row: Record<string, unknown>, ...names: string[]): string | undefined {
  for (const n of names) {
    const v = row[n];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
    // `status: { name: 'In progress' }` is common enough to be worth unwrapping.
    if (v && typeof v === 'object') {
      if (isAdf(v)) {
        const flat = adfText(v).trim();
        if (flat) return flat;
        continue;
      }
      const o = v as Record<string, unknown>;
      // `displayName` is how Jira names a person (v3 dropped `name` from the
      // user object), and `fields.summary` is how it names a parent issue.
      const sub = (o.fields ?? {}) as Record<string, unknown>;
      const inner = o.name ?? o.value ?? o.displayName ?? o.label ?? sub.summary ?? sub.name;
      if (typeof inner === 'string' && inner.trim()) return inner.trim();
    }
  }
  return undefined;
}

/**
 * Where to look for a field on one listing row.
 *
 * Jira is the odd one out: `searchJiraIssuesUsingJql` answers with
 * `{id, key, self, fields: {summary, status, priority, issuetype, assignee, …}}`,
 * so every name looked up here lives one level down. Reading a row and its
 * `fields` as a single flat namespace is what gives a Jira card a title — the
 * envelope on its own matches nothing but `key`, which is precisely the
 * bare-number card this exists to fix.
 */
function rowScopes(row: Record<string, unknown>): Record<string, unknown>[] {
  const f = row.fields;
  return f && typeof f === 'object' && !Array.isArray(f)
    ? [row, f as Record<string, unknown>]
    : [row];
}

/** `str`, across every scope a row has. */
function pick(scopes: Record<string, unknown>[], ...names: string[]): string | undefined {
  for (const s of scopes) {
    const hit = str(s, ...names);
    if (hit) return hit;
  }
  return undefined;
}

/** The first non-empty array of nameable things — Jira labels, tracker tags. */
function pickList(scopes: Record<string, unknown>[], ...names: string[]): string[] {
  for (const s of scopes) {
    for (const n of names) {
      const v = s[n];
      if (!Array.isArray(v)) continue;
      const out = v.map((x) => str({ x }, 'x') ?? '').filter(Boolean);
      if (out.length) return out;
    }
  }
  return [];
}

/**
 * A link to the ticket, when the tracker sent none.
 *
 * Jira rows carry `self` — an API endpoint, not a page a person can open — and
 * the MCP server sends no browse URL at all, so the only place one can come
 * from is the site the provider is configured against. Worth building: this is
 * the `url` that ends up in the spec's *From TICKET-1* line, which until now
 * was a literal `#`.
 */
function browseUrl(site: string | undefined, key: string): string | undefined {
  if (!site || !/^https?:\/\//i.test(site)) return undefined;
  return `${site.replace(/\/+$/, '')}/browse/${key}`;
}

/**
 * Read a ticket list out of whatever a search tool answered with.
 *
 * Deliberately forgiving: Octo cannot know the response shape of a tracker it
 * has never seen, so it looks for the first array anywhere in the structured
 * content and then for the field names trackers agree on. When there is no
 * structured content at all it falls back to scanning the prose for
 * `KEY-123 — title` lines, which is what a text-only server tends to produce.
 *
 * Everything past `key` and `title` is read on the same terms: asked for under
 * every name a tracker might use, and simply left off the card when nothing
 * answers. Both servers Octo is written against volunteer far more than a key —
 * Jira sends `fields.{summary,status,priority,issuetype,assignee,updated}` and
 * the tracker sends `{title,status,status_label,priority,mission,plan}` — and a
 * ticket you have to open elsewhere to identify is not one you can triage here.
 *
 * `site` is the provider's configured Atlassian host, used only to build a
 * browse URL for a server that sends none.
 */
export function normalizeTicketList(
  structured: unknown,
  text: string,
  provider: { id: string; label: string; site?: string }
): TicketSummary[] {
  const rows = firstArray(structured);
  if (rows?.length) {
    return rows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r): TicketSummary | null => {
        const at = rowScopes(r);
        const key = pick(at, 'key', 'identifier', 'id', 'task', 'issueKey', 'number');
        if (!key) return null;
        const status = pick(at, 'status', 'state', 'workflowState');
        const label = pick(at, 'status_label', 'statusLabel', 'statusName');
        // The tracker's `plan` is a sentence about the ticket rather than a
        // label on it — but "plan sin aprobar" answers *can this start?*, which
        // is the whole question the inbox is there to answer, so it gets a chip.
        const plan = pick(at, 'plan', 'planState', 'plan_state');
        const chips = [...pickList(at, 'labels', 'tags', 'components'), ...(plan ? [plan] : [])];
        return {
          key,
          title: pick(at, 'title', 'summary', 'name', 'subject') ?? '',
          status,
          statusLabel: label && label !== status ? label : undefined,
          priority: pick(at, 'priority', 'severity'),
          type: pick(at, 'issuetype', 'issueType', 'type', 'kind'),
          assignee: pick(at, 'assignee', 'owner', 'assigned_to', 'assignedTo'),
          group: pick(at, 'mission', 'sprint', 'epic', 'parent', 'milestone', 'cycle'),
          labels: chips.length ? chips : undefined,
          updated: pick(at, 'updated', 'updatedAt', 'updated_at', 'lastModified', 'modified'),
          url: pick(at, 'url', 'link', 'html_url', 'permalink') ?? browseUrl(provider.site, key),
          description: pick(at, 'description', 'body', 'details'),
          provider: provider.id,
          providerLabel: provider.label,
        };
      })
      .filter((t): t is TicketSummary => Boolean(t));
  }

  const out: TicketSummary[] = [];
  const seen = new Set<string>();
  for (const line of text.split('\n')) {
    const m = line.match(/\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b\s*[—:|-]?\s*(.*)$/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    out.push({
      key: m[1],
      title: m[2].trim().slice(0, 160),
      url: browseUrl(provider.site, m[1]),
      provider: provider.id,
      providerLabel: provider.label,
    });
  }
  return out;
}

/**
 * The clients / projects a ticket can belong to. Discovering these is what
 * keeps the user from having to go and look up an identifier in another app and
 * type it in exactly — the failure that produced an unexplained empty list.
 */
export function normalizeScopes(structured: unknown, text: string): { key: string; label: string }[] {
  const rows = firstArray(structured);
  if (rows?.length) {
    return rows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r) => {
        const key = str(r, 'key', 'slug', 'identifier', 'id', 'code');
        const label = str(r, 'name', 'label', 'title', 'display_name') ?? key ?? '';
        return key ? { key, label } : null;
      })
      .filter((x): x is { key: string; label: string } => Boolean(x));
  }
  // `- aps — Aparte SRL`, or `- https://acme.atlassian.net: Acme`.
  //
  // The separator has to be surrounded by space, or followed by it. An earlier
  // version accepted a bare colon and so split `https://…` at its scheme,
  // yielding the key `https` and a label starting `//`.
  const out: { key: string; label: string }[] = [];
  for (const line of text.split('\n')) {
    const m =
      line.match(/^\s*[-*]?\s*(\S+)\s+[—–|-]\s+(.+)$/) ??
      line.match(/^\s*[-*]?\s*(\S+?):\s+(.+)$/);
    if (m) out.push({ key: m[1], label: m[2].trim().slice(0, 80) });
  }
  return out;
}

/**
 * The transitions a Jira issue can take right now, as `{id, name}`.
 *
 * Tolerant in the same way `normalizeTicketList` is, and for the same reason —
 * the response shape of a server nobody here has authenticated against is a
 * guess until it is observed.
 */
export function normalizeTransitions(
  structured: unknown,
  text: string
): { id: string; name: string }[] {
  const rows = firstArray(structured);
  if (rows?.length) {
    return rows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r) => {
        const id = str(r, 'id', 'transitionId');
        const name = str(r, 'name', 'label') ?? str(r, 'to') ?? id ?? '';
        return id ? { id, name } : null;
      })
      .filter((x): x is { id: string; name: string } => Boolean(x));
  }
  // `21 — In Review` / `21: In Review`
  const out: { id: string; name: string }[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*[-*]?\s*(\d{1,6})\s*[—:|-]\s*(.+)$/);
    if (m) out.push({ id: m[1], name: m[2].trim() });
  }
  return out;
}

/**
 * The Jira fields a card renders, named explicitly.
 *
 * `searchJiraIssuesUsingJql` declares an optional `fields` and, left out,
 * defaults to a generous set — summary, description, status, issuetype,
 * priority, labels, components, assignee, reporter, created, updated,
 * resolution, project. Naming them anyway does two things that default cannot:
 * it drops the five nobody here reads (reporter, created, resolution, project
 * and the issue's own `expand` baggage), and it adds `parent`, which the
 * default omits and which is the only thing that can tell you which epic a
 * ticket belongs to. Deterministic, and smaller than doing nothing.
 *
 * `description` stays in: it is the card's hover text, and it costs the same
 * here as it did in the default.
 */
export const JIRA_LIST_FIELDS = [
  'summary',
  'status',
  'priority',
  'issuetype',
  'assignee',
  'updated',
  'labels',
  'components',
  'parent',
  'description',
];

/** The tracker's own not-done statuses — see `searchArgs`. */
const TRACKER_OPEN_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review'];

/** `"` and `\` are the two characters that end or escape a JQL string. */
function jqlString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&')}"`;
}

/**
 * The arguments a search call gets, which is the one place presets differ much.
 *
 * Two modes. Without `query` this is *what is open*: the status filter has to
 * go to the server, because the cap is applied there — the tracker orders by
 * priority, so an unfiltered page of 30 was 27 finished tickets and the open
 * ones past it never arrived to be filtered here. With `query` it is *find this
 * ticket*: the tracker's own search, and no status filter, because someone who
 * types `WAL-35` wants WAL-35 whatever state it is in.
 */
export function searchArgs(cfg: TicketProviderConfig, limit: number, query?: string): Record<string, unknown> {
  const q = query?.trim();
  if (cfg.preset === 'jira') {
    // `statusCategory != Done` is the only status filter that holds across
    // projects — every workflow names its statuses differently, but they all
    // roll up to the same three categories.
    const project = cfg.defaults?.projectKey;
    // `key = "…"` with something that is not a key is a JQL *error*, not an
    // empty result, so the clause is only added for text shaped like one.
    const key = q && /^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(q) ? q.toUpperCase() : null;
    const match = !q
      ? 'statusCategory != Done'
      : key
        ? `(key = ${jqlString(key)} OR text ~ ${jqlString(q)})`
        : `text ~ ${jqlString(q)}`;
    const jql = [project ? `project = "${project}"` : '', match, 'ORDER BY updated DESC']
      .filter(Boolean)
      .join(' AND ')
      .replace(' AND ORDER BY', ' ORDER BY');
    return { cloudId: cfg.defaults?.cloudId, jql, maxResults: limit, fields: JIRA_LIST_FIELDS };
  }
  if (cfg.preset === 'tracker') {
    // Only the client and a cap. An earlier version also sent `mission: "active"`,
    // which is incoherent without a client — the server cannot resolve *whose*
    // active mission — and narrowed the list to one mission even when it could.
    const scope = cfg.defaults?.client ? { client: cfg.defaults.client } : {};
    return q ? { ...scope, query: q, limit } : { ...scope, status: TRACKER_OPEN_STATUSES, limit };
  }
  return { ...(cfg.defaults ?? {}), limit, ...(q ? { query: q } : {}) };
}

/**
 * How this tracker addresses one ticket. The tracker calls the argument `task`;
 * most others call it `issue` or `key`, and sending all three is harmless —
 * servers ignore what they do not declare.
 */
export function ticketRefArgs(cfg: TicketProviderConfig, key: string): Record<string, unknown> {
  if (cfg.preset === 'jira') return { cloudId: cfg.defaults?.cloudId, issueIdOrKey: key };
  return cfg.preset === 'tracker' ? { task: key } : { issue: key, key, id: key };
}

/**
 * Reading one ticket *in full* — for the detail view and for seeding a spec.
 *
 * Separate from `ticketRefArgs` on purpose: that one also addresses
 * `getTransitionsForJiraIssue`, which declares none of these parameters and
 * would reject the call outright. `getJiraIssue` does declare them, and asking
 * for `comment` is the only way its comments come back at all.
 */
export function ticketReadArgs(cfg: TicketProviderConfig, key: string): Record<string, unknown> {
  const ref = ticketRefArgs(cfg, key);
  if (cfg.preset !== 'jira') return ref;
  // `subtasks` is where an approved plan hangs — see `planSubtaskRef`.
  return { ...ref, fields: [...JIRA_LIST_FIELDS, 'reporter', 'created', 'comment', 'subtasks'] };
}

/**
 * Fold a ticket's detail into the text a spec starts from.
 *
 * Preference order matters: a tracker that answers with structured fields gives
 * a cleaner brief than its own prose rendering, but prose is better than
 * nothing, and some servers only speak prose.
 */
/** Drop a leading line that just repeats the key and title we already printed. */
function stripRepeatedHead(text: string, key: string): string {
  const [first, ...rest] = text.split('\n');
  return first.includes(key) && rest.length ? rest.join('\n').trim() : text;
}

/**
 * Where a *detail* response keeps the ticket itself. Trackers wrap it
 * (`{task: …}`), Jira splits it (`{key, fields: {…}}`), and some answer with the
 * object flat. Wrappers come first so a wrapped field beats an envelope one.
 */
function detailScopes(structured: unknown): Record<string, unknown>[] {
  const s = (structured ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown>[] = [];
  for (const candidate of [s.task, s.issue, s.data, s]) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const w = candidate as Record<string, unknown>;
    out.push(w);
    if (w.fields && typeof w.fields === 'object' && !Array.isArray(w.fields)) {
      out.push(w.fields as Record<string, unknown>);
    }
  }
  return out;
}

export function ticketBrief(
  ticket: { key: string; title: string; description?: string },
  detail?: { text?: string; structured?: unknown } | null
): string {
  const head = `${ticket.key}: ${ticket.title}`.trim();
  const at = detailScopes(detail?.structured);
  const parts = [head];
  const body = pick(at, 'description', 'body', 'details', 'summary_text', 'content');
  const plan = planOf(at);
  const criteria = (() => {
    const list = criteriaOf(...at);
    return list.length ? list.map((c) => `- ${c.text}`).join('\n') : null;
  })();

  // Richest first. The row's `description` is the *listing's* summary — it is
  // the last resort, not a peer of what the ticket itself says, and an earlier
  // version let it win over the server's own prose rendering.
  const prose = detail?.text?.trim();
  if (body) parts.push(body);
  else if (prose) parts.push(stripRepeatedHead(prose, ticket.key));
  else if (ticket.description?.trim()) parts.push(ticket.description.trim());

  if (plan) parts.push(`## From the ticket's plan\n\n${plan}`);
  if (criteria) parts.push(`## Validation criteria on the ticket\n\n${criteria}`);

  return parts.join('\n\n');
}

/**
 * Read one ticket in full, for the detail panel.
 *
 * Everything here is optional on purpose. Both servers Octo is written against
 * answer with a different half of this shape — Jira sends comments and no plan,
 * the tracker sends a plan, its criteria and its history and no comments — and
 * a third tracker will send some other half. The panel renders what came back
 * and says nothing about what did not, which is the same rule the card follows.
 *
 * `raw` is always kept: for a tracker whose shape nothing here recognises, the
 * server's own prose is the difference between a panel that looks broken and
 * one that shows you the ticket in the tracker's own words.
 */
export function ticketDetail(
  ticket: TicketSummary,
  detail: { text?: string; structured?: unknown } | null,
  site?: string,
  /** a plan read from somewhere other than this response — its sub-task */
  elsewhere?: FoundPlan | null
): TicketDetail {
  const at = detailScopes(detail?.structured);
  const found = elsewhere ?? planInTicket(detail);
  const raw = detail?.text?.trim() ?? '';

  // The detail response is richer than the row it came from, so anything it
  // states wins — a row read from a listing can be a page old.
  const merged: TicketSummary = {
    ...ticket,
    title: pick(at, 'title', 'summary', 'name', 'subject') ?? ticket.title,
    status: pick(at, 'status', 'state', 'workflowState') ?? ticket.status,
    statusLabel: pick(at, 'status_label', 'statusLabel') ?? ticket.statusLabel,
    priority: pick(at, 'priority', 'severity') ?? ticket.priority,
    type: pick(at, 'issuetype', 'issueType', 'type', 'kind') ?? ticket.type,
    assignee: pick(at, 'assignee', 'owner', 'assigned_to', 'assignedTo') ?? ticket.assignee,
    group: pick(at, 'mission', 'sprint', 'epic', 'parent', 'milestone', 'cycle') ?? ticket.group,
    updated: pick(at, 'updated', 'updatedAt', 'updated_at', 'lastModified') ?? ticket.updated,
    url: ticket.url ?? pick(at, 'url', 'link', 'html_url', 'permalink') ?? browseUrl(site, ticket.key),
  };

  const body =
    md(at, 'description', 'body', 'details', 'content') ?? ticket.description?.trim() ?? '';

  return {
    ticket: merged,
    body,
    plan: found?.text,
    planSource: found?.source,
    planRef: found?.ref,
    planApproved: boolOf(at, 'plan_approved', 'planApproved', 'approved'),
    planApprovedBy: pick(withPlanScopes(at), 'approved_by', 'approvedBy'),
    criteria: ticketCriteria(at, found),
    comments: commentsOf(at),
    history: historyOf(at),
    reporter: pick(at, 'reporter', 'creator', 'created_by', 'author'),
    created: pick(at, 'created', 'createdAt', 'created_at'),
    estimateMinutes: numOf(at, 'estimate_minutes', 'estimateMinutes'),
    loggedMinutes: numOf(at, 'logged_minutes', 'loggedMinutes'),
    raw,
  };
}

function boolOf(scopes: Record<string, unknown>[], ...names: string[]): boolean | undefined {
  for (const s of withPlanScopes(scopes)) {
    for (const n of names) if (typeof s[n] === 'boolean') return s[n] as boolean;
  }
  return undefined;
}

function numOf(scopes: Record<string, unknown>[], ...names: string[]): number | undefined {
  for (const s of scopes) {
    for (const n of names) if (typeof s[n] === 'number') return s[n] as number;
  }
  return undefined;
}

/**
 * Comments, wherever this tracker keeps them. Jira nests them twice —
 * `fields.comment.comments` — and only when the read asked for the `comment`
 * field in the first place; see `ticketReadArgs`.
 */
function commentsOf(scopes: Record<string, unknown>[]): TicketDetail['comments'] {
  const arrays: unknown[] = [];
  for (const s of scopes) {
    for (const n of ['comments', 'comment']) {
      const v = s[n];
      if (Array.isArray(v)) arrays.push(v);
      else if (v && typeof v === 'object' && Array.isArray((v as Record<string, unknown>).comments)) {
        arrays.push((v as Record<string, unknown>).comments);
      }
    }
  }
  for (const rows of arrays) {
    const out = (rows as unknown[])
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r) => ({
        author: str(r, 'author', 'updateAuthor', 'actor', 'user', 'by'),
        when: str(r, 'created', 'occurred_at', 'createdAt', 'when', 'updated'),
        body: md([r], 'body', 'text', 'content', 'comment') ?? '',
      }))
      .filter((c) => c.body);
    if (out.length) return out;
  }
  return [];
}

/** What has happened on the ticket. The tracker's `history`; nobody else's. */
function historyOf(scopes: Record<string, unknown>[]): TicketDetail['history'] {
  for (const s of scopes) {
    const v = s.history ?? s.events ?? s.activity;
    if (!Array.isArray(v) || !v.length) continue;
    const out = v
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r) => ({
        when: str(r, 'occurred_at', 'created', 'at', 'when', 'timestamp'),
        actor: str(r, 'actor', 'author', 'user', 'by'),
        what: str(r, 'summary', 'action', 'what', 'event', 'type') ?? '',
      }))
      .filter((h) => h.what);
    if (out.length) return out;
  }
  return [];
}

/** What a ticket contributes to a spec's documents. */
export interface TicketSeed {
  /** The full text, kept on `SpecMeta.brief` so drafting stays grounded in it. */
  brief: string;
  /** requirements.md or bugfix.md, pre-filled from the ticket. */
  requirements: string;
  /** plan.md, only when the ticket already carries a plan. */
  plan: string | null;
}

/**
 * Turn a ticket into the documents a spec starts from.
 *
 * The ticket's text is **copied in**, not summarised: whoever wrote it wrote
 * the requirement, and retyping it through a model would only lose detail.
 * What Octo adds is the shape its own parsers read — the headings, and `AC-n`
 * ids on the criteria the ticket already lists.
 *
 * Those criteria are almost never in EARS form, and they are deliberately left
 * as they were rather than reworded here. The format check flags them, and
 * *Fix with Claude* rewrites them — which is honest about where the sentence
 * came from, and keeps a machine from quietly changing what someone asked for.
 */
export function ticketSeed(
  ticket: { key: string; title: string; description?: string; url?: string },
  detail: { text?: string; structured?: unknown } | null,
  kind: 'feature' | 'bugfix',
  /** a plan read from somewhere other than this response — its sub-task */
  elsewhere?: FoundPlan | null
): TicketSeed {
  const brief = ticketBrief(ticket, detail);
  const at = detailScopes(detail?.structured);
  const found = elsewhere ?? planInTicket(detail);
  const criteria = ticketCriteria(at, found);
  const body =
    pick(at, 'description', 'body', 'details', 'content') ??
    ticket.description?.trim() ??
    detail?.text?.trim() ??
    '';

  const origin = `> From [${ticket.key}](${ticket.url ?? '#'}) — copied from the ticket. Draft or edit to make it Octo's shape.`;

  const doc: string[] = [`# ${kind === 'feature' ? 'Requirements' : 'Bugfix Analysis'} — ${ticket.title || ticket.key}`, '', origin, ''];

  if (kind === 'feature') {
    doc.push('## Introduction', '', body || '_The ticket carried no description._', '');
    if (criteria.length) {
      doc.push('## Acceptance Criteria (EARS notation)', '');
      criteria.forEach((c, i) => doc.push(`- AC-${i + 1}: ${c.text}`));
      doc.push('');
    }
  } else {
    doc.push('## Reproduction', '', body || '_The ticket carried no description._', '');
    if (criteria.length) {
      doc.push('## Expected Behavior', '');
      criteria.forEach((c, i) => doc.push(`- AC-${i + 1}: ${c.text}`));
      doc.push('');
    }
  }

  const planBody = found?.text;
  const plan = planBody
    ? [`# Plan — ${ticket.title || ticket.key}`, '', origin, '', planBody, ''].join('\n')
    : null;

  return { brief, requirements: doc.join('\n'), plan };
}

/**
 * Sub-objects a detail response keeps a plan and its criteria in, rather than
 * beside the ticket's own fields. `plan_document` is the tracker's.
 */
const PLAN_HOLDERS = ['plan_document', 'planDocument', 'plan'];

/** Every scope, plus the plan sub-document hanging off any of them. */
function withPlanScopes(scopes: Record<string, unknown>[]): Record<string, unknown>[] {
  const out = [...scopes];
  for (const s of scopes) {
    for (const name of PLAN_HOLDERS) {
      const v = s[name];
      if (v && typeof v === 'object' && !Array.isArray(v)) out.push(v as Record<string, unknown>);
    }
  }
  return out;
}

/**
 * The plan the ticket already carries, as a document — or nothing.
 *
 * The distinction is load-bearing and was got wrong: the tracker's `plan` field
 * is a *state sentence* (`"plan aprobado"`, `"plan sin aprobar"`), and the plan
 * itself lives at `plan_document.plan`. Reading the field by name wrote
 * `plan.md` with the words "plan sin aprobar" in it. So the sub-document wins,
 * and a bare `plan` string is only believed when it looks like a document at
 * all — more than one line. A one-line plan is not a plan.
 */
export function planOf(scopes: Record<string, unknown>[]): string | null {
  for (const s of scopes) {
    for (const name of PLAN_HOLDERS) {
      const holder = s[name];
      if (holder && typeof holder === 'object' && !Array.isArray(holder)) {
        const inner = (holder as Record<string, unknown>).plan ?? (holder as Record<string, unknown>).body;
        if (typeof inner === 'string' && inner.trim()) return inner.trim();
      }
    }
  }
  for (const s of scopes) {
    const v = s.plan;
    if (typeof v === 'string' && v.includes('\n') && v.trim()) return v.trim();
  }
  return null;
}

/**
 * The ticket's own validation criteria.
 *
 * Looked for in the plan sub-document as well as beside the ticket, because the
 * tracker puts the list at `plan_document.criteria` and uses the top-level
 * `criteria` for a *tally* (`"0 de 9 verificados"`). The array test is what
 * keeps that tally out; before the sub-document was searched it also meant no
 * criteria were ever imported at all.
 */
export function criteriaOf(...sources: Record<string, unknown>[]): TicketCriterion[] {
  for (const src of withPlanScopes(sources)) {
    const v = src.criteria ?? src.acceptanceCriteria ?? src.acceptance_criteria;
    if (!Array.isArray(v) || !v.length) continue;
    const out = v
      .map((c): TicketCriterion => {
        if (typeof c === 'string') return { text: c.trim() };
        const o = (c ?? {}) as Record<string, unknown>;
        return {
          text: String(o.statement ?? o.text ?? o.title ?? o.description ?? '').trim(),
          state: typeof o.state === 'string' ? o.state : undefined,
          stateLabel: typeof o.state_label === 'string' ? o.state_label : undefined,
        };
      })
      .filter((c) => c.text);
    if (out.length) return out;
  }
  return [];
}

/** Where on the ticket its plan was read from. */
export interface FoundPlan {
  text: string;
  source: 'ticket' | 'subtask' | 'comment' | 'description';
  /** the sub-task's own key, when that is where it lives */
  ref?: string;
  /** the criteria that were posted under the plan, split back off it */
  criteria?: string[];
}

/** The line Octo opens a posted plan with — see `jiraActions` / `genericActions`. */
const POSTED_PLAN = /^\s*(\*\*Plan approved in Octo\.\*\*|Octo: plan approved\.)\s*/i;
/** The block `plan-approved` appends under the plan on Jira. */
const POSTED_CRITERIA = /\n+\*\*Acceptance criteria\*\*\s*\n((?:\s*[-*] .*(?:\n|$))+)\s*$/i;

/** Undo what posting did to the plan: Octo's opening line, the criteria block. */
function unwrapPostedPlan(text: string): { text: string; criteria?: string[] } {
  let body = text.replace(POSTED_PLAN, '').trim();
  const m = body.match(POSTED_CRITERIA);
  if (!m) return { text: body };
  body = body.slice(0, m.index).trim();
  const criteria = m[1]
    .split('\n')
    .map((l) => l.replace(/^\s*[-*]\s+/, '').trim())
    .filter(Boolean);
  return { text: body, criteria };
}

/**
 * The plan a ticket carries **in its own read response**, wherever this tracker
 * keeps one — or nothing.
 *
 * Three places, in the order they can be trusted. The tracker models a plan as
 * a field (`planOf`). A tracker with no such field has it where Octo put it on
 * approval: a comment that opens with Octo's own line. Failing both, a comment
 * or the description itself counts only when it holds a `## Tasks` list Build
 * could run — "we should plan this" in a description is not a plan.
 *
 * Jira's default home for a plan is neither: it is a **sub-task**, a second
 * issue, which this response only names. `planSubtaskRef` finds it and
 * `planFromSubtask` reads it, with the call in between made by whoever owns the
 * connection.
 */
export function planInTicket(
  detail: { text?: string; structured?: unknown } | null | undefined
): FoundPlan | null {
  const at = detailScopes(detail?.structured);
  const own = planOf(at);
  if (own) return { text: own, source: 'ticket' };

  // Newest last in every tracker seen so far, so the latest posted plan wins.
  const comments = commentsOf(at).map((c) => c.body);
  const posted = [...comments].reverse().find((c) => POSTED_PLAN.test(c));
  if (posted) return { ...unwrapPostedPlan(posted), source: 'comment' };
  const runnable = [...comments].reverse().find((c) => extractTasksSection(c) !== null);
  if (runnable) return { ...unwrapPostedPlan(runnable), source: 'comment' };

  const body = md(at, 'description', 'body', 'details', 'content');
  if (body && extractTasksSection(body) !== null) {
    return { ...unwrapPostedPlan(body), source: 'description' };
  }
  return null;
}

/**
 * The key of the sub-task that holds this ticket's plan, when it has one.
 *
 * Octo names it `Plan · <spec name>`; a person filing one by hand writes
 * "Plan", "Plan técnico", "Implementation plan". Anything else under the ticket
 * is ordinary child work and is left alone. The newest wins.
 */
export function planSubtaskRef(
  detail: { structured?: unknown } | null | undefined
): string | null {
  for (const s of detailScopes(detail?.structured)) {
    const rows = s.subtasks ?? s.subTasks ?? s.children;
    if (!Array.isArray(rows)) continue;
    const hits = rows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .filter((r) => /^\s*(implementation\s+)?plan\b/i.test(pick(rowScopes(r), 'summary', 'title', 'name') ?? ''))
      .map((r) => str(r, 'key', 'identifier', 'id'))
      .filter((k): k is string => Boolean(k));
    if (hits.length) return hits[hits.length - 1];
  }
  return null;
}

/** The plan out of that sub-task's own read: its description, as markdown. */
export function planFromSubtask(
  detail: { text?: string; structured?: unknown } | null | undefined,
  ref: string
): FoundPlan | null {
  const body = md(detailScopes(detail?.structured), 'description', 'body', 'details', 'content');
  if (!body) return null;
  return { ...unwrapPostedPlan(body), source: 'subtask', ref };
}

/** The ticket's criteria; failing those, the ones posted under its plan. */
function ticketCriteria(
  scopes: Record<string, unknown>[],
  found: FoundPlan | null | undefined
): TicketCriterion[] {
  const own = criteriaOf(...scopes);
  if (own.length) return own;
  // Posted as `AC-3 text`; the seed numbers them again, so the id comes off.
  return (found?.criteria ?? []).map((text) => ({ text: text.replace(/^AC-\d+[:.]?\s+/i, '') }));
}

/**
 * Whether the provider is missing something it cannot work without, as a
 * sentence. Checked before a call so the user gets "set the client" instead of
 * the tracker's own complaint about an argument they never saw.
 */
export function missingConfig(cfg: TicketProviderConfig): string | null {
  if (!cfg.tools?.search && cfg.preset !== 'jira')
    return 'No search tool is mapped — press “Connect & read tools”.';
  if (cfg.preset === 'tracker' && !cfg.defaults?.client) {
    return 'No client is selected. The tracker scopes tasks per client, so it cannot list anything without one.';
  }
  if (cfg.preset === 'jira' && !cfg.defaults?.cloudId) {
    return 'No Atlassian site is selected. `cloudId` is a required argument on almost every Jira tool.';
  }
  return null;
}
