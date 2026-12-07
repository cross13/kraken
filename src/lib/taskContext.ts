import type { ParsedTask } from './tasks';
import { parseTasks } from './tasks';

/**
 * What a task run is told about its spec — **the parts that are about this
 * task, plus a map of the rest**, instead of the three documents in full.
 *
 * Pasting requirements.md, plan.md and tasks.md into every task's prompt cost
 * about two thirds of that prompt (≈14k tokens on a real spec), once per task,
 * for text the task mostly did not need. The run has Read and Grep: it gets the
 * lines that name it, and line-numbered outlines so the rest is one targeted
 * read away rather than a file to swallow whole.
 */

const CAP = 6_000;
const clip = (s: string, cap = CAP) => (s.length > cap ? `${s.slice(0, cap)}\n… (cut — read the file for the rest)` : s);

/** `AC-3`, `US-2` … every id of that shape a text cites, in order, once each. */
function citedIds(text: string): string[] {
  return [...new Set(text.match(/\b(?:AC|US|REQ|BUG)-\d+\b/g) ?? [])];
}

/** The line that defines `id` plus its indented continuation lines. */
function blockFor(lines: string[], id: string): string | null {
  const start = lines.findIndex((l) => new RegExp(`^\\s*(?:[-*]\\s+|#+\\s+|\\d+\\.\\s+)?(?:\\*\\*)?${id}\\b`).test(l));
  if (start < 0) return null;
  const out = [lines[start]];
  for (let i = start + 1; i < lines.length && out.length < 12; i += 1) {
    const l = lines[i];
    if (!l.trim() || /^\s*(?:[-*]\s+|#+\s+)/.test(l) && !/^\s{2,}/.test(l)) break;
    out.push(l);
  }
  return out.join('\n');
}

/** Headings with their line numbers — what `Read` needs to jump to a section. */
export function docOutline(md: string): string {
  const out: string[] = [];
  let fenced = false;
  md.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!fenced && /^#{1,4}\s+\S/.test(line)) out.push(`L${i + 1}  ${line.trim()}`);
  });
  return out.length ? out.join('\n') : '(no headings)';
}

/** Every paragraph or list item of the plan that names this task, outside `## Tasks`. */
function planMentions(planMd: string, taskId: string): string {
  const lines = planMd.split('\n');
  const idRe = new RegExp(`\\b${taskId}\\b`);
  const hits: string[] = [];
  let section = '';
  let inTasks = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      if (h[1].length <= 2) inTasks = /^tasks\b/i.test(h[2].trim());
      section = h[2].trim();
      continue;
    }
    if (inTasks || !idRe.test(line)) continue;
    hits.push(`L${i + 1} (${section || 'top'}): ${line.trim()}`);
  }
  return hits.join('\n');
}

export function taskBrief(opts: {
  task: ParsedTask;
  specRel: string;
  reqLabel: string;
  requirementsMd: string;
  planMd: string;
  tasksMd: string;
}): string {
  const { task, specRel, reqLabel, requirementsMd, planMd, tasksMd } = opts;
  const reqLines = requirementsMd.split('\n');
  const all = parseTasks(tasksMd).tasks;

  const criteria = citedIds(`${task.raw} ${task.description}`)
    .map((id) => blockFor(reqLines, id))
    .filter((b): b is string => Boolean(b));

  const deps = task.dependencies
    .map((id) => all.find((t) => t.id === id))
    .filter((t): t is ParsedTask => Boolean(t))
    .map((t) => `- [${t.done ? 'x' : ' '}] ${t.id}: ${t.description}`);

  const mentions = planMentions(planMd, task.id);

  const parts = [
    `## What this task rests on`,
    `### The task, as written in tasks.md\n${task.raw.trim()}`,
    criteria.length
      ? `### The criteria it cites (from ${reqLabel})\n${clip(criteria.join('\n'))}`
      : `### Criteria\nThis task cites no criterion id. Find the ones it serves with Grep in \`${specRel}/${reqLabel}\` before editing.`,
    deps.length ? `### Tasks it depends on\n${deps.join('\n')}` : '',
    mentions ? `### Where plan.md names ${task.id}\n${clip(mentions)}` : '',
    `## Reading the rest — only what you need
The documents are **not** pasted here. Use the outlines below to \`Read\` one section with \`offset\`/\`limit\`, and \`Grep\` for an id (\`AC-3\`, \`${task.id}\`) or a file name instead of reading a document top to bottom. Read the plan section that covers the files you are about to change; skip the ones that do not.`,
    `### Outline of ${specRel}/plan.md\n${clip(docOutline(planMd), 3_000)}`,
    `### Outline of ${specRel}/${reqLabel}\n${clip(docOutline(requirementsMd), 2_000)}`,
  ];
  return parts.filter(Boolean).join('\n\n');
}
