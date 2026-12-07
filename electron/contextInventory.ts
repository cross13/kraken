// What a run carries before its prompt: the inventory behind Activity › Context.
//
// Two parties fill a run's context. The **Claude CLI** reads its memory files on
// its own, from the run's cwd (the project's and the user's `CLAUDE.md`,
// `.claude/rules`, `@imports`, auto memory) — Octo never sees that text, so the
// only way to know it is there is to look at the same paths. **Octo** injects
// steering. This module lists both with their sizes; it reads files and nothing
// else, so opening the view never starts a run or an MCP server.

import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import matter from 'gray-matter';
import type { SteeringFile } from './shared/types.js';
import {
  CLI_BASE_TOKENS,
  estimateTokens,
  type ContextInventory,
  type ContextMcpServer,
  type ContextSource,
} from './shared/context.js';

export interface InventoryInput {
  root: string;
  home: string;
  backend: 'cli' | 'api';
  runMcp: boolean;
  tools: string[];
  /** `listSteering(root)` — the same list a run's injection is composed from. */
  steering: SteeringFile[];
  /** Steering docs pinned into every run for this workspace. */
  pins: string[];
}

/** Auto memory loads the index's first lines, not the whole file. */
const AUTO_MEMORY_LINES = 200;
const MAX_IMPORT_DEPTH = 5;

async function readText(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

/**
 * The `@path` imports of a memory file. Code fences and inline code are
 * skipped, as the CLI skips them; only paths that exist count, which also
 * drops `@mentions` and package names (`@types/node`).
 */
function importsOf(text: string, fromFile: string, home: string): string[] {
  const prose = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const out = new Set<string>();
  for (const m of prose.matchAll(/(?:^|\s)@((?:~\/|\.{1,2}\/|\/)?[\w.-]+(?:\/[\w.-]+)*)/g)) {
    const raw = m[1].replace(/[.,;:]+$/, '');
    const abs = raw.startsWith('~/')
      ? path.join(home, raw.slice(2))
      : path.isAbsolute(raw)
        ? raw
        : path.resolve(path.dirname(fromFile), raw);
    try {
      if (existsSync(abs) && abs !== fromFile) out.add(abs);
    } catch {
      // unreadable path: not an import
    }
  }
  return [...out];
}

async function listMarkdown(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = async (d: string, depth: number) => {
    let entries;
    try {
      entries = await fs.readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) await walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith('.md')) out.push(p);
    }
  };
  await walk(dir, 0);
  return out.sort();
}

async function mcpServers(root: string, home: string): Promise<ContextMcpServer[]> {
  const out: ContextMcpServer[] = [];
  const seen = new Set<string>();
  const add = (names: unknown, scope: ContextMcpServer['scope']) => {
    if (!names || typeof names !== 'object') return;
    for (const name of Object.keys(names as object)) {
      if (seen.has(name)) continue;
      seen.add(name);
      out.push({ name, scope });
    }
  };
  const json = async (file: string): Promise<Record<string, unknown> | null> => {
    const raw = await readText(file);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  };
  add((await json(path.join(root, '.mcp.json')))?.mcpServers, 'project');
  const user = await json(path.join(home, '.claude.json'));
  if (user) {
    const projects = user.projects as Record<string, { mcpServers?: unknown }> | undefined;
    add(projects?.[root]?.mcpServers, 'local');
    add(user.mcpServers, 'user');
  }
  return out;
}

export async function buildContextInventory(input: InventoryInput): Promise<ContextInventory> {
  const { root, home, backend, runMcp, tools, steering, pins } = input;
  const sources: ContextSource[] = [];
  // Absolute path → the first always-loaded source that carries it, so a file
  // reaching the prompt twice is reported once as itself and once as a duplicate.
  const loaded = new Map<string, string>();

  const push = (s: ContextSource) => {
    if (s.path && s.load === 'always') {
      const first = loaded.get(s.path);
      if (first) s.duplicateOf = first;
      else loaded.set(s.path, s.id);
    }
    sources.push(s);
  };

  if (backend === 'cli') {
    sources.push({
      id: 'base:cli',
      group: 'base',
      label: 'Claude CLI',
      chars: 0,
      tokens: CLI_BASE_TOKENS,
      load: 'always',
      loader: 'cli',
      reason: 'cli-base',
      detail: tools.join(', '),
      approximate: true,
    });

    // A memory file and everything it imports, depth-first, each file once.
    const visited = new Set<string>();
    const memory = async (
      file: string,
      reason: ContextSource['reason'],
      scope: 'workspace' | 'global',
      opts: { importedBy?: string; depth?: number; maxLines?: number } = {}
    ) => {
      if (visited.has(file)) return;
      const raw = await readText(file);
      if (raw === null) return;
      visited.add(file);
      const text = opts.maxLines ? raw.split('\n').slice(0, opts.maxLines).join('\n') : raw;
      let load: ContextSource['load'] = 'always';
      let detail = opts.importedBy;
      let why = reason;
      if (reason === 'rule') {
        // A rule with `paths:` front matter only loads beside matching files.
        try {
          const paths = matter(raw).data.paths as unknown;
          if (paths) {
            load = 'conditional';
            why = 'rule-scoped';
            detail = Array.isArray(paths) ? paths.join(', ') : String(paths);
          }
        } catch {
          // unreadable front matter: treat as an unscoped rule
        }
      }
      push({
        id: `memory:${file}`,
        group: 'memory',
        label: path.basename(file),
        path: file,
        scope,
        chars: text.length,
        tokens: estimateTokens(text),
        load,
        loader: 'cli',
        reason: why,
        detail,
      });
      const depth = opts.depth ?? 0;
      if (depth >= MAX_IMPORT_DEPTH || load !== 'always') return;
      for (const imp of importsOf(text, file, home)) {
        await memory(imp, 'import', scope, { importedBy: path.basename(file), depth: depth + 1 });
      }
    };

    await memory(path.join(home, '.claude', 'CLAUDE.md'), 'user-memory', 'global');
    for (const f of await listMarkdown(path.join(home, '.claude', 'rules'))) {
      await memory(f, 'rule', 'global');
    }
    // The CLI walks up from the cwd: a CLAUDE.md in a parent folder rides too.
    const parents: string[] = [];
    for (let dir = path.dirname(root); dir !== path.dirname(dir); dir = path.dirname(dir)) {
      parents.unshift(dir);
    }
    for (const dir of parents) {
      await memory(path.join(dir, 'CLAUDE.md'), 'parent-memory', 'global');
      await memory(path.join(dir, 'CLAUDE.local.md'), 'parent-memory', 'global');
    }
    await memory(path.join(root, 'CLAUDE.md'), 'project-memory', 'workspace');
    await memory(path.join(root, '.claude', 'CLAUDE.md'), 'project-memory', 'workspace');
    await memory(path.join(root, 'CLAUDE.local.md'), 'local-memory', 'workspace');
    for (const f of await listMarkdown(path.join(root, '.claude', 'rules'))) {
      await memory(f, 'rule', 'workspace');
    }
    const slug = root.replace(/[^a-zA-Z0-9]/g, '-');
    await memory(
      path.join(home, '.claude', 'projects', slug, 'memory', 'MEMORY.md'),
      'auto-memory',
      'global',
      { maxLines: AUTO_MEMORY_LINES }
    );
  }

  // Steering — the same decisions `composeSteeringSystem` makes, in the same order.
  const rootClaudeMd = path.join(root, 'CLAUDE.md');
  for (const s of steering) {
    // On the CLI backend the root CLAUDE.md is the CLI's to read; it is listed above.
    if (backend === 'cli' && s.path === rootClaudeMd) continue;
    const implicit = s.editable === false;
    const pinned = pins.includes(s.name);
    const body = s.body.trim();
    const block = `# Steering: ${s.name}\n\n${body}`;
    const base = {
      id: `steering:${s.path}`,
      group: 'steering' as const,
      label: s.name,
      path: s.path,
      scope: s.scope,
      loader: 'octo' as const,
    };
    if (pinned || s.inclusion === 'always') {
      push({
        ...base,
        chars: block.length,
        tokens: estimateTokens(block),
        load: 'always',
        reason: implicit ? 'steering-root' : pinned && s.inclusion !== 'always' ? 'steering-pinned' : 'steering-always',
      });
    } else if (s.inclusion === 'fileMatch') {
      push({
        ...base,
        chars: block.length,
        tokens: estimateTokens(block),
        load: 'conditional',
        reason: 'steering-filematch',
        detail: s.fileMatch,
      });
    } else if (s.inclusion === 'manual') {
      push({
        ...base,
        chars: block.length,
        tokens: estimateTokens(block),
        load: 'conditional',
        reason: 'steering-manual',
      });
    } else {
      // `auto`: only its line of the menu is in the prompt, never the body.
      const line = `- #${s.name}: ${s.description ?? ''}`;
      push({
        ...base,
        chars: line.length,
        tokens: estimateTokens(line),
        load: 'always',
        reason: 'steering-auto',
      });
    }
  }

  const servers = backend === 'cli' ? await mcpServers(root, home) : [];
  if (servers.length > 0) {
    sources.push({
      id: 'mcp:servers',
      group: 'mcp',
      label: 'MCP',
      chars: 0,
      tokens: 0,
      load: runMcp ? 'always' : 'off',
      loader: 'cli',
      reason: runMcp ? 'mcp-on' : 'mcp-off',
      detail: servers.map((s) => s.name).join(', '),
      unmeasured: true,
    });
  }

  return { root, backend, runMcp, tools, sources, mcpServers: servers };
}
