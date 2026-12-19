import type { RunAnswers, RunQuestion, RunQuestionRequest } from './shared/types';

/**
 * Questions a live run asks the person who started it.
 *
 * Both backends feed the same queue: the CLI through its `can_use_tool` control
 * request, the API through a tool call. One question set is on screen at a time
 * — a run that asks twice in one message shows the second after the first is
 * answered — and the run stays paused, with its context, until then.
 */

export const ASK_TOOL = 'AskUserQuestion';

/** The same tool the CLI ships, declared for the API backend. */
export const ASK_TOOL_SPEC = {
  name: ASK_TOOL,
  description:
    'Ask the user one to four questions and wait for the answers. Use it only when you are blocked on a decision that is theirs to make and that the spec, the plan and the code do not settle. The user can always answer with free text instead of an option.',
  input_schema: {
    type: 'object' as const,
    properties: {
      questions: {
        type: 'array',
        minItems: 1,
        maxItems: 4,
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            header: { type: 'string', description: 'A label of at most 12 characters' },
            multiSelect: { type: 'boolean' },
            options: {
              type: 'array',
              minItems: 2,
              maxItems: 4,
              items: {
                type: 'object',
                properties: { label: { type: 'string' }, description: { type: 'string' } },
                required: ['label', 'description'],
              },
            },
          },
          required: ['question', 'header', 'options', 'multiSelect'],
        },
      },
    },
    required: ['questions'],
  },
};

/** Read the tool's input defensively: it is model output. */
export function parseQuestions(input: unknown): RunQuestion[] {
  const raw = (input as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return raw
    .map((q: Record<string, unknown> | null) => ({
      question: str(q?.question),
      header: str(q?.header),
      multiSelect: q?.multiSelect === true,
      options: (Array.isArray(q?.options) ? (q.options as Record<string, unknown>[]) : [])
        .map((o) => ({ label: str(o?.label), description: str(o?.description) }))
        .filter((o) => o.label),
    }))
    .filter((q) => q.question);
}

/** The question as the run log keeps it — a transcript must show what was asked. */
export function questionsMarkdown(questions: RunQuestion[]): string {
  return questions
    .map((q) =>
      [`❓ **${q.question}**`, ...q.options.map((o) => `- ${o.label}${o.description ? ` — ${o.description}` : ''}`)].join('\n')
    )
    .join('\n\n');
}

export class QuestionQueue {
  private queue: { ask: RunQuestionRequest; reply: (answers: RunAnswers) => void }[] = [];

  /** `show` gets the question set now waiting on the user, or null when none is. */
  constructor(private show: (ask: RunQuestionRequest | null) => void) {}

  add(ask: RunQuestionRequest, reply: (answers: RunAnswers) => void) {
    this.queue.push({ ask, reply });
    if (this.queue.length === 1) this.show(ask);
  }

  /** False when that question is not the one waiting — answered already, or gone. */
  answer(askId: string, answers: RunAnswers): boolean {
    if (this.queue[0]?.ask.id !== askId) return false;
    const { reply } = this.queue.shift()!;
    reply(answers);
    this.show(this.queue[0]?.ask ?? null);
    return true;
  }

  /** The run took a question back. */
  withdraw(askId: string) {
    const i = this.queue.findIndex((q) => q.ask.id === askId);
    if (i < 0) return;
    this.queue.splice(i, 1);
    if (i === 0) this.show(this.queue[0]?.ask ?? null);
  }
}
