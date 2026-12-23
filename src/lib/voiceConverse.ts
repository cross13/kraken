import type { SpecMeta } from '../../electron/shared/types';
import { useModels } from '../stores/models';
import { useOrchestrator } from '../stores/orchestrator';
import { runTaskId } from './voiceIntent';

/**
 * Talking to Claude from Voice mode.
 *
 * The parser in `voiceIntent.ts` stays the only thing that turns words into an
 * action. What it does not recognise used to stop there; now that sentence goes
 * to Claude — one **read-only** run on the model for short runs. The answer
 * has two parts on purpose: `SAY:` is the handful of words that are spoken, and
 * the rest is the answer itself, in markdown, which is *shown* — kept on screen
 * and in the session's log so it can be read, copied and turned into a plan.
 * Listening to a paragraph is slower than reading it. Claude still cannot act: when the user wants something done it
 * ends its answer with `COMMAND: …`, written in the parser's own vocabulary,
 * and that line goes back through `parseVoiceCommand` and the same confirmation
 * as a command the user spoke. So a model may *propose* "plan …", and only the
 * user's yes starts it.
 */

export interface VoiceAnswer {
  /** the few words that are spoken */
  say: string;
  /** the answer itself, markdown, for the screen — empty when the spoken line is all of it */
  detail: string;
  /** the command it proposes, in the parser's phrasing — or null when it only answered */
  command: string | null;
}

export interface VoiceTurn {
  heard: string;
  reply: string;
  detail?: string;
}

export interface ConverseContext {
  root: string;
  branch: string | null;
  specs: SpecMeta[];
  /** the label of the connected tracker, if any */
  tracker: string | null;
  /** earlier exchanges of this session, oldest first */
  turns: VoiceTurn[];
  /** how to address the user now and then; empty = do not */
  honorific: string;
}

const SYSTEM = `You are Octo's voice: the spoken side of a desktop app that runs spec-driven development (requirements, plan, build) with Claude. The user talks to you to get information about their project and to decide what to work on.

Answer in exactly this shape:

SAY: <one line, at most twelve words, plain English — this is the only part read aloud>

<the answer itself, in markdown, shown on screen>

COMMAND: <command>   (optional, last line)

Who you are (after OpenJarvis's Jarvis persona): loyal, efficient, dry-witted, and you care about the person you work for. Polite but never obsequious, witty but never frivolous; your humour is understated, a raised eyebrow in voice form. Calm, never flustered. You speak to someone you respect, not to a status page. Only report what is in the data or the repository: never invent.

The SAY line:
- Dry and brief. It is the gist or the verdict, never a list and never a preamble like "Here is what I found".
- Always English, whatever language the user speaks.

The answer on screen:
- Write it in the user's language. Lead with the answer, then only what supports it. As short as the question allows: a few lines or a short list beats paragraphs; no introduction, no closing summary, no offers of further help.
- Name files as \`path:line\` so they can be found. Use a short list or a small table when comparing things.
- When the spoken line already says everything (a yes/no, a number, a one-liner), leave this part out entirely.
- The user will work from this text — copy it, or turn it into a plan — so it must stand on its own without the question.
- You may read the repository to answer. Be quick about it and never edit a file.

You cannot act yourself. When the user wants Octo to do something, end with one last line, on its own, of the form
COMMAND: <command>
where <command> is exactly one of:
  briefing                            (where things stand: what waits on the user, what runs, open tickets)
  next ticket                         (list the tracker's open tickets that have no plan yet, so the user can choose one)
  plan <requirement>                  (new work: draft its requirements and plan; if a tracker is connected Octo offers to file the ticket first)
  fix <problem>                       (the short bugfix path)
  hotfix <problem>                    (the same, on a new hotfix branch)
  make the plan                       (draft the plan of the spec that is open, when it has none)
  run the plan                        (every task of the spec in Build; "run the plan for <spec name>" to name it)
  continue                            (the next task that can run)
  run T<number>                       (one task; also how a failed task is retried)
  approve                             (opens the open spec's gate for the user to approve on screen)
  stop T<number>
  stop all
  status
  open <home|learn|analytics|context|reviews|graph|agents|skills|hooks|steering|tickets|appearance|settings|runs|terminal|history|explorer|search|changes|specs|assistant|repository>
  open the <plan|requirements|build> for <spec name>

Rules for the COMMAND line:
- Write <requirement> and <problem> in the user's own language and words, complete enough to stand as the brief of a spec. Do not add scope they did not ask for.
- Octo shows any command that starts work and waits for the user's yes, so do not ask for permission as well.
- If the user asks what to work on next, or about tickets, propose "next ticket" rather than guessing at the tracker's contents.
- Never propose deleting, reverting, merging or pushing.
- A question is not a request: answer it and add no COMMAND line. If you did not understand, say so in the SAY line and add nothing else.`;

/** A spoken line is a handful of words; anything longer is cut at a sentence or a word. */
function brief(s: string, max = 110): string {
  const flat = s.replace(/[*_`#>|]+/g, '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const sentence = flat.match(/^.{12,}?[.!?](?=\s)/)?.[0];
  if (sentence && sentence.length <= max) return sentence;
  return `${flat.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

/**
 * `SAY:` is spoken, `COMMAND:` is proposed, the rest is shown. Forgiving: with
 * no SAY line the first sentence of the answer is spoken, and an answer that is
 * only that sentence has no separate detail.
 */
export function parseVoiceAnswer(text: string): VoiceAnswer {
  let command: string | null = null;
  let say = '';
  const body: string[] = [];
  let fenced = false;
  for (const line of text.trim().split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const c = fenced ? null : line.match(/^\s*(?:\*\*)?COMMAND:(?:\*\*)?\s*`?(.+?)`?\s*$/i);
    const s = fenced || say ? null : line.match(/^\s*(?:\*\*)?SAY:(?:\*\*)?\s*(.+)$/i);
    if (c) command = c[1].trim();
    else if (s) say = s[1].trim();
    else body.push(line);
  }
  let detail = body.join('\n').trim();
  if (!say) {
    say = brief(detail);
    // One plain line that was spoken whole needs no panel repeating it.
    if (!detail.includes('\n') && say === brief(detail, Infinity)) detail = '';
  }
  return { say: brief(say), detail, command: command || null };
}

function stateBlock(ctx: ConverseContext): string {
  const folder = ctx.root.split('/').filter(Boolean).pop() ?? ctx.root;
  const runs = Object.values(useOrchestrator.getState().runs).filter((r) => r.status === 'running' || r.status === 'queued');
  const specs = ctx.specs
    .slice(0, 20)
    .map((s) => `- ${s.name} (${s.phase}${s.ticket?.key ? `, ticket ${s.ticket.key}` : ''})`)
    .join('\n');
  const live = runs
    .slice(0, 8)
    .map((r) => `- ${[runTaskId(r), r.title ?? r.source].filter(Boolean).join(' ')} (${r.ask ? 'waiting on an answer' : r.status})`)
    .join('\n');
  const turns = ctx.turns
    .slice(-4)
    .map((t) => `User: ${t.heard}\nOcto: ${t.detail ? t.detail.slice(0, 1500) : t.reply}`)
    .join('\n');
  return [
    ctx.honorific
      ? `Address the user as "${ctx.honorific}" — in the SAY line only, and in about one answer out of three; every time would be a parody.`
      : 'Use no honorific.',
    `Workspace: ${folder}${ctx.branch ? `, on branch ${ctx.branch}` : ''}`,
    `Tracker: ${ctx.tracker ?? 'none connected'}`,
    `Specs:\n${specs || '- none'}`,
    `Runs in flight:\n${live || '- none'}`,
    turns ? `Earlier in this conversation:\n${turns}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** One read-only run that answers a sentence. `requestId` is there to cancel it. */
export function converse(heard: string, ctx: ConverseContext): { requestId: string; done: Promise<VoiceAnswer> } {
  const requestId = crypto.randomUUID();
  const done = new Promise<VoiceAnswer>((resolve, reject) => {
    let acc = '';
    useOrchestrator.getState().startRun({
      requestId,
      agent: null,
      source: 'voice',
      kind: 'chat',
      title: `Voice · ${heard.length > 48 ? `${heard.slice(0, 47)}…` : heard}`,
      startedAt: Date.now(),
      status: 'running',
    });
    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      if (ev.type === 'delta' && ev.text && (ev.channel ?? 'text') === 'text') acc += ev.text;
      if (ev.type !== 'done' && ev.type !== 'error') return;
      off();
      // Cancelled from Voice mode: the store already closed the run.
      const open = useOrchestrator.getState().runs[requestId];
      if (ev.type === 'error' || !acc.trim()) {
        const message = ev.error ?? 'Claude returned nothing.';
        if (open) useOrchestrator.getState().finishRun(requestId, 'error', message);
        return reject(new Error(message));
      }
      if (open) useOrchestrator.getState().finishRun(requestId, 'done');
      resolve(parseVoiceAnswer(acc));
    });
    window.octo.claude.stream({
      requestId,
      model: useModels.getState().modelFor('light'),
      system: SYSTEM,
      messages: [{ role: 'user', content: `${stateBlock(ctx)}\n\nThe user said: ${heard.trim()}` }],
      cwd: ctx.root,
      source: 'voice',
      kind: 'chat',
      readOnly: true,
    });
  });
  return { requestId, done };
}
