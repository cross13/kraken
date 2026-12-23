import { create } from 'zustand';
import type { TicketSummary, VoiceStatus } from '../../electron/shared/types';
import { draftTicket } from '../lib/ticketDraft';
import { startVoiceCapture, type VoiceCapture } from '../lib/voiceCapture';
import { briefing, confirmQuestion, runVoiceIntent, ticketsReport } from '../lib/voiceActions';
import { converse } from '../lib/voiceConverse';
import {
  confirmWord,
  needsConfirm,
  parseVoiceCommand,
  pickTicket,
  planFromThatWord,
  planOnlyWord,
  ticketFirstWord,
  tidyUtterance,
  type VoiceIntent,
  type VoiceTracker,
} from '../lib/voiceIntent';
import { speak, stopSpeaking, type SpeakOptions } from '../lib/voiceSpeak';
import { useGit } from './git';
import { useOrchestrator } from './orchestrator';
import { useUi, type Label } from './ui';
import { useWorkspace } from './workspace';

/**
 * Voice mode's state machine.
 *
 *   idle → listening → transcribing → (thinking →) (waiting →) speaking → idle
 *
 * `thinking` is Octo waiting on something else: the tracker's list of tickets,
 * the read-only run that drafts a ticket, or Claude answering a sentence the
 * parser did not recognise. It can always be interrupted — Esc, or talking.
 *
 * `waiting` is the only state that waits on the user, and the only one the
 * screen paints orange: a command that starts work was understood and is shown
 * before it runs. Everything else moves by itself.
 *
 * **Loudness is not React state.** The orb and the waveform redraw every
 * frame; putting a level in the store would re-render the whole mode thirty
 * times a second. It lives in a module variable the canvases read directly.
 */

export type VoicePhase = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'waiting' | 'speaking';

/** How many tickets the list holds: one per digit key, and as many as can be told apart by ear. */
export const MAX_TICKET_CHOICES = 9;

export interface VoiceLogEntry {
  id: string;
  /** what was said or typed */
  heard: string;
  /** what Octo answered — the short line that was spoken */
  reply: string;
  /**
   * Claude's answer itself, as markdown, when the sentence was a question put
   * to it. The spoken line is its gist; this is what is read and worked from.
   */
  detail?: string;
  at: number;
}

// ---- loudness, outside React -------------------------------------------------

let level = 0;
let speechTimer: ReturnType<typeof setInterval> | null = null;

/** 0–1: the microphone while listening, a spoken-rhythm envelope while Octo talks. */
export function getVoiceLevel(): number {
  return level;
}

function setLevel(v: number): void {
  level = Math.max(0, Math.min(1, v));
}

/**
 * The synthesiser's audio cannot be tapped, so while Octo speaks the level is
 * a syllable-rate envelope: honest about *that* it is talking, not a meter.
 */
function startSpeechEnvelope(): void {
  stopSpeechEnvelope();
  const t0 = performance.now();
  speechTimer = setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    setLevel(0.2 + 0.8 * Math.abs(Math.sin(t * 9.1)) * Math.abs(Math.sin(t * 2.3 + 1)));
  }, 50);
}

function stopSpeechEnvelope(): void {
  if (speechTimer) clearInterval(speechTimer);
  speechTimer = null;
  setLevel(0);
}

/**
 * How a line is said, from what Settings holds and what is installed. The
 * Jarvis voice reports its real loudness; the system voice gets the envelope.
 */
export function speakOptions(status: VoiceStatus | null): SpeakOptions {
  return {
    voiceName: status?.settings.voiceName ?? null,
    engine: status?.settings.speechEngine ?? 'system',
    jarvisReady: !!status?.jarvis.found,
    onLevel: setLevel,
    onSystemStart: startSpeechEnvelope,
  };
}

// ---- the store ---------------------------------------------------------------

interface VoiceStore {
  phase: VoicePhase;
  /** the last thing heard or typed */
  heard: string;
  /** the command understood, while it waits for a yes */
  intent: VoiceIntent | null;
  /** Octo's last line */
  reply: string | null;
  /** something that went wrong on the way to a command — interface text, as a pair */
  problem: Label | null;
  status: VoiceStatus | null;
  /** the connected tracker a new ticket would be filed in — null when there is none */
  tracker: VoiceTracker | null;
  /** the open tickets with no spec yet, once asked for: say or click one to plan it */
  choices: TicketSummary[];
  log: VoiceLogEntry[];
  /** the log entry whose answer is open on screen — it stays until closed or replaced */
  answerId: string | null;
  listenStartedAt: number | null;

  /** Open one of Claude's answers from the log, or close the one on screen. */
  showAnswer: (id: string | null) => void;
  /** Hold a plan whose brief is that answer (and the question it answers). */
  planFromAnswer: (id?: string) => void;
  refreshStatus: () => Promise<VoiceStatus>;
  /**
   * Open the microphone. Refuses (with a `problem`) when Voice mode cannot hear.
   * `hold` = a key is down and releasing it ends the utterance; `auto` = it ends
   * itself when the talking stops (a click on the orb, or Conversation).
   */
  listen: (mode?: 'hold' | 'auto') => Promise<void>;
  /** End the utterance and act on it. */
  finish: () => Promise<void>;
  /** End the utterance and throw it away. */
  cancelListening: () => void;
  /** Act on a sentence — transcribed or typed. */
  submit: (text: string) => void;
  /** Edit the text of the command that is waiting, before saying yes. */
  editIntentText: (text: string) => void;
  /** Take a ticket off the list: it becomes a plan that waits for a yes. */
  pick: (ticket: TicketSummary) => void;
  /** A plan waits and a tracker is connected: draft the ticket first, and show it. */
  fileTicket: () => Promise<void>;
  /** The same plan, with no ticket. */
  planOnly: () => void;
  /** Stop waiting on the tracker or on Claude. */
  cancelThinking: () => void;
  confirm: () => void;
  discard: () => void;
  /** Leaving the mode: stop listening, forget what was pending. */
  reset: () => void;
}

let capture: VoiceCapture | null = null;

// What `thinking` waits on. `job` makes a late answer harmless: whoever started
// the wait keeps its number and drops the result if the number has moved on.
let job = 0;
let thinkingRun: string | null = null;

function stopThinking(): void {
  job++;
  if (!thinkingRun) return;
  void window.octo.claude.cancel(thinkingRun);
  useOrchestrator.getState().finishRun(thinkingRun, 'cancelled');
  thinkingRun = null;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const HEARD_NOTHING: Label = ['I did not hear anything. Hold the key while you speak.', 'No escuché nada. Mantené la tecla mientras hablás.'];

export const useVoice = create<VoiceStore>((set, get) => {
  /** Say a line: on screen at once, aloud if the user wants it, then back to idle. */
  const say = async (reply: string, heard: string, detail?: string) => {
    const id = crypto.randomUUID();
    set((s) => ({
      phase: 'speaking',
      reply,
      intent: null,
      problem: null,
      log: [{ id, heard, reply, detail: detail || undefined, at: Date.now() }, ...s.log].slice(0, 40),
      // An answer worth reading opens itself; a plain reply leaves the last one up.
      answerId: detail ? id : s.answerId,
    }));
    const settings = get().status?.settings;
    if (settings?.speak !== false) {
      await speak(reply, speakOptions(get().status));
      stopSpeechEnvelope();
    } else {
      // Unspoken: hold the line long enough to be read as an answer.
      await new Promise((r) => setTimeout(r, 900));
    }
    // A new utterance may have started while this one was being said.
    if (get().phase === 'speaking' && get().reply === reply) {
      set({ phase: 'idle' });
      relisten();
    }
  };

  /**
   * Conversation: Octo has said its line, so the floor is the user's. Only while
   * the mode is on screen and only when they turned it on — and it ends itself:
   * five seconds with nobody speaking closes the microphone without a word.
   */
  const relisten = () => {
    const status = get().status;
    if (!status?.settings.conversation || !useUi.getState().voiceOpen) return;
    if (!status.engine.found || !status.model.exists) return;
    if (get().phase !== 'idle' && get().phase !== 'waiting') return;
    void get().listen('auto');
  };

  const perform = (intent: VoiceIntent, heard: string) => {
    const outcome = runVoiceIntent(intent, (late) => set({ reply: late }));
    if (outcome.close) useUi.getState().setVoice(false);
    // The list of tickets stays up through a status question; anything that
    // moves on to other work takes it down.
    if (intent.kind !== 'status' && intent.kind !== 'stop' && intent.kind !== 'blocked') set({ choices: [] });
    void say(outcome.reply, heard);
  };

  /** Show a command that starts work, ask the question aloud, and wait. */
  const hold = (intent: VoiceIntent) => {
    const question = confirmQuestion(intent);
    set({ intent, phase: 'waiting', reply: question, problem: null });
    const asked = () => {
      stopSpeechEnvelope();
      // Still the same question, still unanswered: listen for the yes.
      if (get().intent === intent && get().phase === 'waiting') relisten();
    };
    if (get().status?.settings.speak !== false) void speak(question, speakOptions(get().status)).then(asked);
    else asked();
  };

  /** The open tickets no spec covers yet, or null when no tracker could say. */
  const openTickets = async (root: string): Promise<{ tickets: TicketSummary[] | null; connected: boolean; failed?: string }> => {
    const groups = await window.octo.tickets.listOpen({ root, limit: 100 });
    if (groups.length === 0) return { tickets: null, connected: false };
    const taken = new Set(useWorkspace.getState().specs.map((s) => s.ticket?.key).filter(Boolean));
    const open = groups.flatMap((g) => g.tickets).filter((tk) => !taken.has(tk.key));
    const failed = groups.find((g) => g.error);
    if (open.length === 0 && failed) return { tickets: null, connected: true, failed: `${failed.provider.label}: ${failed.error}` };
    return { tickets: open, connected: true };
  };

  /** "Good morning": where things stand, in a line and — in full — on screen. */
  const brief = async (heard: string) => {
    const root = useWorkspace.getState().root;
    const honorific = get().status?.settings.honorific ?? '';
    if (!root) return void say(`Good day${honorific ? `, ${honorific}` : ''}. Open a folder first.`, heard);
    const mine = ++job;
    set({ phase: 'thinking', reply: null, intent: null, problem: null });
    // The tracker is the only part that is asked for; a tracker that is down
    // leaves a briefing without tickets, not no briefing.
    const res = get().tracker ? await openTickets(root).catch(() => null) : null;
    if (mine !== job) return;
    const b = briefing(res?.tickets ?? null, honorific);
    if (res?.tickets?.length) set({ choices: res.tickets.slice(0, MAX_TICKET_CHOICES) });
    void say(b.say, heard, b.detail);
  };

  const parse = (text: string) =>
    parseVoiceCommand(text, {
      specs: useWorkspace.getState().specs,
      activeSpecId: useUi.getState().activeSpecId,
      runs: Object.values(useOrchestrator.getState().runs),
    });

  /** Ask the trackers what is open and has no spec yet, and put it up as a list. */
  const loadTickets = async (heard: string) => {
    const ws = useWorkspace.getState();
    if (!ws.root) return void say('Open a folder first.', heard);
    const mine = ++job;
    set({ phase: 'thinking', reply: 'Checking the tracker.', intent: null, problem: null });
    let res: Awaited<ReturnType<typeof openTickets>>;
    try {
      res = await openTickets(ws.root);
    } catch (e) {
      if (mine !== job) return;
      void say('The tracker did not answer.', heard);
      set({ problem: [`Tracker: ${message(e)}`, `Tracker: ${message(e)}`] });
      return;
    }
    if (mine !== job) return;
    if (!res.connected) return void say('No tracker is connected.', heard);
    if (!res.tickets) {
      void say('The tracker did not answer.', heard);
      if (res.failed) set({ problem: [res.failed, res.failed] });
      return;
    }
    const open = res.tickets;
    const choices = open.slice(0, MAX_TICKET_CHOICES);
    set({ choices });
    // One ticket is not a choice: put its plan up for the yes.
    if (choices.length === 1) return hold({ kind: 'plan-ticket', ticket: choices[0] });
    void say(ticketsReport(choices.length, open.length), heard);
  };

  /**
   * A sentence the parser did not recognise goes to Claude, read-only. Claude
   * answers aloud and may propose a command; that command is parsed and held
   * exactly like a spoken one, so nothing starts on a model's say-so.
   */
  const think = async (heard: string) => {
    const root = useWorkspace.getState().root;
    if (heard.split(/\s+/).length < 2) return void say('I did not catch that.', heard);
    if (!root) return void say('Open a folder first.', heard);
    const mine = ++job;
    set({ phase: 'thinking', reply: null, intent: null, problem: null });
    const run = converse(heard, {
      root,
      branch: useGit.getState().branch,
      specs: useWorkspace.getState().specs,
      tracker: get().tracker?.label ?? null,
      turns: get()
        .log.slice(0, 4)
        .reverse()
        .map((l) => ({ heard: l.heard, reply: l.reply, detail: l.detail })),
      honorific: get().status?.settings.honorific ?? '',
    });
    thinkingRun = run.requestId;
    try {
      const answer = await run.done;
      if (mine !== job) return;
      thinkingRun = null;
      const proposed = answer.command ? parse(answer.command) : null;
      if (proposed && proposed.kind !== 'unknown' && proposed.kind !== 'ask') {
        // What it found stays readable beside the command it proposes.
        if (answer.detail) {
          const id = crypto.randomUUID();
          set((s) => ({
            log: [{ id, heard, reply: answer.say, detail: answer.detail, at: Date.now() }, ...s.log].slice(0, 40),
            answerId: id,
          }));
        }
        return dispatch(proposed, heard);
      }
      void say(answer.say || 'No answer to that.', heard, answer.detail);
    } catch (e) {
      if (mine !== job) return;
      thinkingRun = null;
      void say('Claude did not answer.', heard);
      set({ problem: [`Claude: ${message(e)}`, `Claude: ${message(e)}`] });
    }
  };

  /** Hold it, fetch it, think about it or do it — by what the command is. */
  const dispatch = (intent: VoiceIntent, heard: string) => {
    if (intent.kind === 'plan' && !intent.tracker && get().tracker) intent = { ...intent, tracker: get().tracker! };
    if (needsConfirm(intent)) return hold(intent);
    if (intent.kind === 'tickets') return void loadTickets(heard);
    if (intent.kind === 'briefing') return void brief(heard);
    if (intent.kind === 'unknown') return void think(heard);
    perform(intent, heard);
  };

  return {
    phase: 'idle',
    heard: '',
    intent: null,
    reply: null,
    problem: null,
    status: null,
    tracker: null,
    choices: [],
    log: [],
    answerId: null,
    listenStartedAt: null,

    showAnswer: (id) => set({ answerId: id }),

    planFromAnswer: (id) => {
      const entry = get().log.find((l) => l.id === (id ?? get().answerId));
      if (!entry?.detail) return;
      if (get().phase === 'thinking') stopThinking();
      stopSpeaking();
      // The question says what was wanted, the answer what was found: together
      // they are the brief. It is editable in the card before the yes.
      dispatch({ kind: 'plan', text: `${entry.heard}\n\n${entry.detail}` }, entry.heard);
    },

    refreshStatus: async () => {
      const status = await window.octo.voice.status();
      set({ status });
      // A local config read: which tracker a new ticket would go to, if any.
      const root = useWorkspace.getState().root;
      if (root)
        void window.octo.tickets
          .listProviders(root)
          .then((list) => {
            const first = list.find((p) => p.enabled);
            set({ tracker: first ? { id: first.id, label: first.label } : null });
          })
          .catch(() => set({ tracker: null }));
      else set({ tracker: null });
      return status;
    },

    listen: async (mode = 'hold') => {
      if (get().phase === 'listening' || get().phase === 'transcribing') return;
      // Talking over a wait ends the wait.
      if (get().phase === 'thinking') {
        stopThinking();
        set({ phase: get().intent ? 'waiting' : 'idle' });
      }
      stopSpeaking();
      stopSpeechEnvelope();
      const status = get().status ?? (await get().refreshStatus());
      if (!status.engine.found || !status.model.exists) {
        set({
          problem: [
            'Voice mode cannot hear yet: the transcriber is not set up. You can still type a command below.',
            'El modo voz todavía no puede escuchar: falta configurar el transcriptor. Igual podés escribir un comando abajo.',
          ],
        });
        return;
      }
      try {
        if (status.mic === 'not-determined') await window.octo.voice.micAccess();
        capture = await startVoiceCapture(
          setLevel,
          () => void get().finish(),
          mode === 'auto' ? { onSilence: () => void get().finish(), onNoSpeech: () => get().cancelListening() } : undefined
        );
        set({ phase: 'listening', problem: null, listenStartedAt: Date.now() });
      } catch {
        capture = null;
        void get().refreshStatus();
        set({
          phase: get().intent ? 'waiting' : 'idle',
          problem: [
            'The microphone is not available. Allow Octo to use it in your system settings.',
            'El micrófono no está disponible. Permitile a Octo usarlo en los ajustes del sistema.',
          ],
        });
      }
    },

    finish: async () => {
      if (get().phase !== 'listening' || !capture) return;
      const c = capture;
      capture = null;
      set({ phase: 'transcribing', listenStartedAt: null });
      const rec = await c.stop();
      const back = () => (get().intent ? 'waiting' : 'idle');
      if (rec.seconds < 0.25 || rec.peak < 0.03) {
        set({ phase: back(), problem: HEARD_NOTHING });
        return;
      }
      const res = await window.octo.voice.transcribe(rec.wav).catch((e) => ({ ok: false as const, error: String(e) }));
      // Left the mode, or started over, while it was transcribing.
      if (get().phase !== 'transcribing') return;
      if (!res.ok) {
        set({ phase: back(), problem: [`Transcription failed: ${res.error}`, `Falló la transcripción: ${res.error}`] });
        return;
      }
      if (!res.text) {
        set({ phase: back(), problem: HEARD_NOTHING });
        return;
      }
      set({ phase: back() });
      get().submit(res.text);
    },

    cancelListening: () => {
      capture?.cancel();
      capture = null;
      if (get().phase === 'listening') set({ phase: get().intent ? 'waiting' : 'idle', listenStartedAt: null });
    },

    submit: (text) => {
      const heard = tidyUtterance(text);
      if (!heard) return;
      if (get().phase === 'thinking') stopThinking();
      const pending = get().intent;
      // Something waits for a yes: this sentence is first of all the answer.
      if (pending) {
        const word = confirmWord(heard);
        if (pending.kind === 'plan' && pending.tracker) {
          // Two ways forward here, so "no" means "no ticket", not "forget it".
          if (planOnlyWord(heard)) return get().planOnly();
          if (word === 'yes' || ticketFirstWord(heard)) return void get().fileTicket();
        } else if (word === 'yes') return get().confirm();
        if (word === 'no') return get().discard();
      }
      // An answer is on screen: "plan that" is about it.
      if (get().answerId && planFromThatWord(heard)) {
        set({ heard, problem: null });
        return get().planFromAnswer();
      }
      // A list of tickets is up: a position or a key picks from it.
      const choices = get().choices;
      const exact = pickTicket(heard, choices, true);
      if (exact) {
        set({ heard, problem: null });
        return get().pick(exact);
      }
      const intent = parse(heard);
      set({ heard, problem: null });
      // …and so do the words of one title, once the sentence is no other command.
      const byTitle = intent.kind === 'unknown' ? pickTicket(heard, choices, false) : null;
      if (byTitle) return get().pick(byTitle);
      dispatch(intent, heard);
    },

    editIntentText: (text) => {
      const intent = get().intent;
      if (!intent) return;
      if (intent.kind === 'plan' || intent.kind === 'fix') set({ intent: { ...intent, text } });
    },

    pick: (ticket) => {
      if (get().phase === 'thinking') stopThinking();
      stopSpeaking();
      hold({ kind: 'plan-ticket', ticket });
    },

    fileTicket: async () => {
      const plan = get().intent;
      const root = useWorkspace.getState().root;
      if (!plan || plan.kind !== 'plan' || !plan.tracker || !plan.text.trim() || !root) return;
      const tracker = plan.tracker;
      const text = plan.text.trim();
      stopSpeaking();
      const mine = ++job;
      set({ phase: 'thinking', reply: 'Drafting the ticket.', intent: null, problem: null });
      // Whatever goes wrong, the plan itself is still on offer.
      const fallBack = (why: string) => {
        if (mine !== job) return;
        thinkingRun = null;
        const reply = 'No ticket. Draft the plan anyway?';
        set({ intent: { kind: 'plan', text }, phase: 'waiting', reply, problem: [why, why] });
        if (get().status?.settings.speak !== false) void speak(reply, speakOptions(get().status)).then(stopSpeechEnvelope);
      };
      try {
        const run = draftTicket(text, root);
        thinkingRun = run.requestId;
        const draft = await run.done;
        if (mine !== job) return;
        thinkingRun = null;
        const res = await window.octo.tickets.planCreate({ root, providerId: tracker.id, draft });
        if (mine !== job) return;
        if (!res.action) return fallBack(`${tracker.label} cannot take it: ${res.error ?? 'no create tool is mapped'}.`);
        hold({ kind: 'file-ticket', text, title: draft.title, description: draft.description, tracker, action: res.action });
      } catch (e) {
        fallBack(`The ticket could not be drafted: ${message(e)}.`);
      }
    },

    planOnly: () => {
      const intent = get().intent;
      if (!intent || intent.kind !== 'plan' || !intent.text.trim()) return;
      stopSpeaking();
      perform({ kind: 'plan', text: intent.text.trim() }, get().heard);
    },

    cancelThinking: () => {
      if (get().phase !== 'thinking') return;
      stopThinking();
      set({ phase: 'idle', reply: 'Stopped.' });
    },

    confirm: () => {
      const intent = get().intent;
      if (!intent || get().phase !== 'waiting') return;
      if ((intent.kind === 'plan' || intent.kind === 'fix') && !intent.text.trim()) return;
      // With a tracker connected the filled button of a plan is the ticket.
      if (intent.kind === 'plan' && intent.tracker) return void get().fileTicket();
      stopSpeaking();
      perform(intent, get().heard);
    },

    discard: () => {
      if (!get().intent) return;
      stopSpeaking();
      set({ intent: null, phase: 'idle', reply: 'Discarded.', problem: null });
    },

    reset: () => {
      capture?.cancel();
      capture = null;
      // A reply being said is left to finish: "Opening Settings." is the
      // sentence that closes the mode, and cutting it off would say nothing.
      if (get().intent) stopSpeaking();
      stopThinking();
      set({ phase: 'idle', intent: null, problem: null, listenStartedAt: null, choices: [] });
    },
  };
});
