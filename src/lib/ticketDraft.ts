import { useModels } from '../stores/models';
import { useOrchestrator } from '../stores/orchestrator';
import { specKindFromText, specNameFromText } from './specActions';
import type { SpecKind } from '../../electron/shared/types';

/** A ticket as Home's *Create a ticket* holds it before it is sent anywhere. */
export interface DraftedTicket {
  title: string;
  description: string;
  kind: SpecKind;
}

const SYSTEM = `You turn a request, as someone told it, into a ticket a team can pick up.

Answer in exactly this shape and nothing else:

TITLE: <one line, imperative, under 70 characters>

<two to four sentences: what is asked for and why, in the requester's terms>

## Acceptance criteria
- <a statement that can be checked as true or false>
- <three to six of them>

Rules: write in the language of the request. Do not invent scope, numbers, names or deadlines the request does not contain — where something needed is missing, add a final "## Open questions" list instead of guessing. Read the repository only if it is needed to name the screen or module involved. Do not edit any files.`;

/** `TITLE: …` first, the body after it. Forgiving: a model that skips the label still yields a ticket. */
export function parseTicketDraft(text: string, brief: string): DraftedTicket {
  const clean = text.trim();
  const m = clean.match(/^\s*(?:\*\*)?TITLE:(?:\*\*)?\s*(.+)$/im);
  const title = (m?.[1] ?? '').replace(/^["“]|["”]$/g, '').trim() || specNameFromText(brief);
  const description = (m ? clean.replace(m[0], '') : clean).trim() || brief.trim();
  return { title, description, kind: specKindFromText(`${title} ${brief}`) };
}

/**
 * One read-only run that writes the ticket. `onText` streams the answer so the
 * form fills while Claude writes; the promise settles with the parsed ticket.
 */
export function draftTicket(
  brief: string,
  root: string,
  onText?: (soFar: string) => void
): { requestId: string; done: Promise<DraftedTicket> } {
  const requestId = crypto.randomUUID();
  const done = new Promise<DraftedTicket>((resolve, reject) => {
    let acc = '';
    useOrchestrator.getState().startRun({
      requestId,
      agent: null,
      source: 'ticket-draft',
      kind: 'spec',
      title: `Ticket · ${specNameFromText(brief)}`,
      startedAt: Date.now(),
      status: 'running',
    });
    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      if (ev.type === 'delta' && ev.text && (ev.channel ?? 'text') === 'text') {
        acc += ev.text;
        onText?.(acc);
      }
      if (ev.type !== 'done' && ev.type !== 'error') return;
      off();
      if (ev.type === 'error' || !acc.trim()) {
        const message = ev.error ?? 'Claude returned nothing.';
        useOrchestrator.getState().finishRun(requestId, 'error', message);
        return reject(new Error(message));
      }
      useOrchestrator.getState().finishRun(requestId, 'done');
      resolve(parseTicketDraft(acc, brief));
    });
    window.octo.claude.stream({
      requestId,
      // a short one-shot write: the light model is enough for it
      model: useModels.getState().modelFor('light'),
      system: SYSTEM,
      messages: [{ role: 'user', content: `The request:\n\n${brief.trim()}` }],
      cwd: root,
      source: 'ticket-draft',
      kind: 'spec',
      readOnly: true,
    });
  });
  return { requestId, done };
}
