// Fingerprints of the document a later spec document was written from.
// Shared by main (recording the basis when the Plan gate derives tasks.md) and
// the renderer (recording it after a draft, and comparing it to tell a step is
// out of date). Dependency-free, like the rest of shared/.

import { extractTasksSection } from './planTasks.js';

/** FNV-1a, 32-bit, as hex. A change detector, not a security primitive. */
export function contentHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Line endings and trailing space are not a change anyone made. */
function normalize(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim();
}

/** The basis of plan.md: the requirements (or bug analysis) as a whole. */
export function planBasis(requirementsMd: string): string {
  return contentHash(normalize(requirementsMd));
}

/**
 * A task line with its checkbox state and emphasis stripped, so ticking,
 * cancelling or bolding a task is not a change of *what* the task is.
 */
function taskKey(line: string): string | null {
  const m = /^\s*-\s*\[[ xX-]\]\s*[*_]*\s*(T\d+.*)$/.exec(line);
  return m ? m[1].replace(/[*_]/g, '').trim() : null;
}

/** The task lines of a markdown document, normalized. */
export function taskKeys(md: string): string[] {
  return md
    .split('\n')
    .map(taskKey)
    .filter((k): k is string => k !== null);
}

/** The basis of tasks.md: the task lines of the plan's `## Tasks` section. */
export function tasksBasis(planMd: string): string {
  const section = extractTasksSection(planMd);
  return contentHash(section === null ? '' : taskKeys(section).join('\n'));
}

/**
 * True when tasks.md already lists exactly the plan's tasks — whatever the
 * basis says. Adding or cancelling a task from Build edits both documents at
 * once; that is not the plan moving on without the task list.
 */
export function tasksMatchPlan(planMd: string, tasksMd: string): boolean {
  const section = extractTasksSection(planMd);
  if (section === null) return false;
  const a = taskKeys(section);
  const b = taskKeys(tasksMd);
  return a.length === b.length && a.every((k, i) => k === b[i]);
}
