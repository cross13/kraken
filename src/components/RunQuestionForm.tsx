import { useState } from 'react';
import { create } from 'zustand';
import { Check, HelpCircle, Loader2, Send } from 'lucide-react';
import type { RunQuestion, RunQuestionRequest } from '../../electron/shared/types';
import { cn } from '../lib/cn';
import { isMod } from '../lib/shortcut';
import { useT } from '../lib/i18n';

/**
 * The question a live run is paused on, and the way to answer it: Claude's own
 * options as choices, and free text for everything they do not cover. Shown
 * wherever that run is — the task's panel, its inspector, the Runs tab — and
 * answering in one place answers it everywhere.
 */

interface Draft {
  picked: string[];
  text: string;
}
const EMPTY: Draft = { picked: [], text: '' };

/** Half-written answers, by question set. Several tasks can ask at once, and looking at another one must not lose what was typed here. */
const useDrafts = create<{ drafts: Record<string, Record<number, Draft>> }>(() => ({ drafts: {} }));

function setDraft(askId: string, index: number, draft: Draft) {
  useDrafts.setState((s) => ({
    drafts: { ...s.drafts, [askId]: { ...s.drafts[askId], [index]: draft } },
  }));
}

function dropDrafts(askId: string) {
  useDrafts.setState((s) => {
    const { [askId]: _drop, ...rest } = s.drafts;
    return { drafts: rest };
  });
}

const answerOf = (d: Draft) => [...d.picked, d.text.trim()].filter(Boolean).join(', ');

export function RunQuestionForm({ requestId, ask }: { requestId: string; ask: RunQuestionRequest }) {
  const t = useT();
  const drafts = useDrafts((s) => s.drafts[ask.id]);
  const [sending, setSending] = useState(false);
  const [lost, setLost] = useState(false);
  const ready = ask.questions.every((_, i) => answerOf(drafts?.[i] ?? EMPTY));

  const send = async () => {
    if (!ready || sending) return;
    setSending(true);
    setLost(false);
    const answers = Object.fromEntries(
      ask.questions.map((q, i) => [q.question, answerOf(drafts?.[i] ?? EMPTY)])
    );
    const ok = await window.octo.claude.answer(requestId, ask.id, answers).catch(() => false);
    setSending(false);
    if (ok) dropDrafts(ask.id);
    else setLost(true);
  };

  return (
    <section
      aria-label={t('Claude is asking', 'Claude pregunta')}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && isMod(e.nativeEvent)) {
          e.preventDefault();
          void send();
        }
      }}
      className="shrink-0 rounded-lg bg-agent-tint/60 ring-1 ring-agent/25 p-3 space-y-3.5"
    >
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-50">
        <HelpCircle size={13} className="shrink-0 text-agent-text" />
        {t('Claude needs your answer to continue', 'Claude necesita tu respuesta para seguir')}
      </div>
      {ask.questions.map((q, i) => (
        <Question key={i} q={q} draft={drafts?.[i] ?? EMPTY} onChange={(d) => setDraft(ask.id, i, d)} />
      ))}
      {lost && (
        <p role="alert" className="m-0 text-[12px] leading-snug text-bad">
          {t(
            'This run is no longer waiting for that answer. If it stopped, start the task again.',
            'Esta corrida ya no espera esa respuesta. Si se detuvo, arrancá la tarea de nuevo.'
          )}
        </p>
      )}
      <button
        onClick={() => void send()}
        disabled={!ready || sending}
        title={t('Send the answer and let the run continue (⌘/Ctrl Enter)', 'Enviar la respuesta y dejar que la corrida siga (⌘/Ctrl Enter)')}
        className="w-full h-8 flex items-center justify-center gap-1.5 rounded-lg bg-accent text-accent-fg text-[12px] font-semibold hover:opacity-90 transition disabled:opacity-40"
      >
        {sending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
        {t('Answer and continue', 'Responder y seguir')}
      </button>
    </section>
  );
}

function Question({ q, draft, onChange }: { q: RunQuestion; draft: Draft; onChange: (d: Draft) => void }) {
  const t = useT();
  // One answer: an option or your own words, whichever came last. Several: both add up.
  const pick = (label: string) => {
    const on = draft.picked.includes(label);
    if (q.multiSelect)
      onChange({ ...draft, picked: on ? draft.picked.filter((p) => p !== label) : [...draft.picked, label] });
    else onChange({ picked: on ? [] : [label], text: '' });
  };
  return (
    <div className="space-y-1.5">
      <p className="m-0 text-[13px] font-semibold leading-snug text-ink-50 break-words">{q.question}</p>
      {q.multiSelect && (
        <p className="m-0 text-[11.5px] text-faint">{t('You can pick more than one.', 'Podés elegir más de una.')}</p>
      )}
      <div role="group" aria-label={q.header || q.question} className="space-y-1.5">
        {q.options.map((o) => {
          const on = draft.picked.includes(o.label);
          return (
            <button
              key={o.label}
              onClick={() => pick(o.label)}
              aria-pressed={on}
              className={cn(
                'w-full flex items-start gap-2 rounded-md px-2.5 py-2 text-left transition ring-1 ring-inset',
                on ? 'bg-card ring-agent' : 'bg-elev ring-transparent hover:bg-line'
              )}
            >
              <span className="flex-1 min-w-0 break-words">
                <span className="block text-[12.5px] font-medium text-ink-50">{o.label}</span>
                {o.description && (
                  <span className="block mt-0.5 text-[11.5px] leading-snug text-dim">{o.description}</span>
                )}
              </span>
              {on && <Check size={13} className="mt-0.5 shrink-0 text-agent-text" />}
            </button>
          );
        })}
      </div>
      <textarea
        value={draft.text}
        onChange={(e) => onChange({ picked: q.multiSelect ? draft.picked : [], text: e.target.value })}
        rows={2}
        aria-label={t('Your own answer', 'Tu propia respuesta')}
        placeholder={t('Or write your own answer…', 'O escribí tu propia respuesta…')}
        className="w-full text-[12px] px-2.5 py-1.5 rounded-md bg-bg focus:ring-1 focus:ring-accent outline-none resize-y"
      />
    </div>
  );
}
