import { useMemo } from 'react';
import { useChat } from '../stores/chat';
import type { MessageSegment } from '../../electron/shared/types';

/**
 * A live run, read back as a short list of steps a person can follow: the tools
 * it called ("Read src/lib/session.ts") and the lines of prose it wrote between
 * them. Shared by the task board's cards and the spec drafting panel, so both
 * describe a run in the same words.
 */

/**
 * A tool delta arrives as the markdown the main process builds
 * (`summarizeToolUse`: a bolded tool name plus a backticked path, or a fenced
 * block for Bash). A card has room for a phrase: "Edit src/lib/session.ts",
 * "Bash npm run typecheck".
 */
export function toolHeadline(raw: string): string {
  const s = raw.replace(/\p{Extended_Pictographic}/gu, ' ').trim();
  const fenced = s.match(/```[a-z]*\n([\s\S]*?)```/);
  const line = fenced
    ? `${s.match(/\*\*([^*]+)\*\*/)?.[1]?.trim() ?? 'Bash'} ${fenced[1].trim().split('\n')[0]}`
    : s.replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ');
  const t = line.trim();
  return t.length > 72 ? `${t.slice(0, 71)}…` : t;
}

/** A line of Claude's prose, without the markdown a preview has no room to render. */
export function proseLine(raw: string): string {
  const t = raw
    .replace(/^\s*(#{1,6}|[-*>]|\d+\.)\s+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

/** What kind of work a tool call is — the verb a person would use for it. */
export type StepVerb = 'read' | 'search' | 'write' | 'run' | 'web' | 'other';

export interface FeedStep {
  /** stable within one run: the segment index, then the line within it */
  key: string;
  kind: 'tool' | 'text' | 'thinking';
  /** tool steps: the tool's name ("Read"), and what it touched */
  tool?: string;
  target?: string;
  verb?: StepVerb;
  text: string;
}

const VERBS: Record<string, StepVerb> = {
  Read: 'read',
  NotebookRead: 'read',
  LS: 'read',
  Grep: 'search',
  Glob: 'search',
  Write: 'write',
  Edit: 'write',
  MultiEdit: 'write',
  Create: 'write',
  Update: 'write',
  NotebookEdit: 'write',
  Bash: 'run',
  WebFetch: 'web',
  WebSearch: 'web',
};

/** Absolute paths read badly in a narrow line: keep the last three segments. */
function shortPath(s: string): string {
  if (!s.startsWith('/')) return s;
  const parts = s.split('/').filter(Boolean);
  return parts.length > 3 ? `…/${parts.slice(-3).join('/')}` : s;
}

function toolStep(raw: string, key: string): FeedStep | null {
  const headline = toolHeadline(raw);
  if (!headline) return null;
  const [tool, ...rest] = headline.split(' ');
  const target = shortPath(rest.join(' ').trim());
  return {
    key,
    kind: 'tool',
    tool,
    target: target || undefined,
    verb: VERBS[tool] ?? 'other',
    text: target ? `${tool} ${target}` : tool,
  };
}

/** Turn a run's channel-tagged segments into steps, newest last. */
export function feedFromSegments(segments: MessageSegment[] | undefined, max = 40): FeedStep[] {
  if (!segments?.length) return [];
  const out: FeedStep[] = [];
  segments.forEach((seg, i) => {
    if (seg.kind === 'tool') {
      const step = toolStep(seg.text, `${i}`);
      if (step) out.push(step);
    } else if (seg.kind === 'text' || seg.kind === 'thinking') {
      seg.text.split('\n').forEach((line, j) => {
        const text = proseLine(line);
        if (text) out.push({ key: `${i}.${j}`, kind: seg.kind as 'text' | 'thinking', text });
      });
    }
  });
  return out.length > max ? out.slice(-max) : out;
}

export interface RunFeed {
  steps: FeedStep[];
  /** how many tool calls of each kind the run has made so far */
  counts: Record<StepVerb, number>;
  /** the newest tool step — what the run is doing *now* */
  current: FeedStep | null;
}

const ZERO: Record<StepVerb, number> = { read: 0, search: 0, write: 0, run: 0, web: 0, other: 0 };

/**
 * The feed of one live run, read from the chat message that run streams into
 * (`ChatMessage.runId`). Reading the store rather than subscribing to
 * `claude:event` means a panel mounted halfway through a run — the spec opened
 * after a draft was started from Home — still shows it from its first step.
 */
export function useRunFeed(requestId: string | null | undefined, max = 40): RunFeed {
  const segments = useChat((s) =>
    requestId ? s.messages.find((m) => m.runId === requestId)?.segments : undefined
  );
  return useMemo(() => {
    const counts = { ...ZERO };
    let current: FeedStep | null = null;
    segments?.forEach((seg, i) => {
      if (seg.kind !== 'tool') return;
      const step = toolStep(seg.text, `${i}`);
      if (!step) return;
      counts[step.verb ?? 'other'] += 1;
      current = step;
    });
    return { steps: feedFromSegments(segments, max), counts, current };
  }, [segments, max]);
}
