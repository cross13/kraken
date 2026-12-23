import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, Lock, Mic, MicOff, X } from 'lucide-react';
import type { ActiveRun, TicketSummary } from '../../../electron/shared/types';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { useRunFeed } from '../../lib/runFeed';
import { isEditable } from '../../lib/shortcut';
import { hotfixBranchName } from '../../lib/specActions';
import { runTaskId, type VoiceIntent } from '../../lib/voiceIntent';
import { useGit } from '../../stores/git';
import { useOrchestrator } from '../../stores/orchestrator';
import { useUi } from '../../stores/ui';
import { useVoice, type VoiceLogEntry, type VoicePhase } from '../../stores/voice';
import { useWorkspace } from '../../stores/workspace';
import { Markdown } from '../Markdown';
import { VoiceOrb, VoiceWave, type OrbState } from '../voice/VoiceOrb';

// This screen is always on the activity bar's ground — the app's one dark
// surface in every palette — so it reads those tokens directly. A theme text
// class (`text-ink-50`) is near-black in the light palettes and would vanish.
const INK = 'text-[rgb(var(--actbar-ink-strong))]';
const BODY = 'text-[rgb(var(--actbar-ink))]';
const WELL = 'rounded-xl border border-[rgb(var(--actbar-ink)/0.16)] bg-[rgb(var(--actbar-ink-strong)/0.04)]';
const FILLED =
  'inline-flex items-center gap-2 h-10 px-4 rounded-lg text-[14px] font-semibold bg-[rgb(var(--actbar-ink-strong))] text-[rgb(var(--actbar))] hover:opacity-90 active:scale-[.97] transition disabled:opacity-40 disabled:cursor-not-allowed';
const QUIET =
  'inline-flex items-center gap-2 h-10 px-4 rounded-lg text-[14px] font-medium bg-[rgb(var(--actbar-ink-strong)/0.08)] text-[rgb(var(--actbar-ink-strong))] hover:bg-[rgb(var(--actbar-ink-strong)/0.14)] active:scale-[.97] transition';
const KBD = 'font-mono text-[11px] px-1.5 py-0.5 rounded bg-[rgb(var(--actbar-ink-strong)/0.12)]';
const KBD_ON_FILL = 'font-mono text-[11px] px-1.5 py-0.5 rounded bg-[rgb(var(--actbar)/0.14)]';
const FIELD =
  'w-full rounded-lg border border-[rgb(var(--actbar-ink)/0.22)] bg-transparent px-3 py-2 text-[14px] leading-relaxed text-[rgb(var(--actbar-ink-strong))] placeholder:text-[rgb(var(--actbar-ink)/0.6)] outline-none focus:border-[rgb(var(--actbar-ink-strong))]';

const ORB: Record<VoicePhase, OrbState> = {
  idle: 'idle',
  listening: 'listening',
  transcribing: 'thinking',
  thinking: 'thinking',
  waiting: 'waiting',
  speaking: 'speaking',
};

/**
 * Voice mode — say what Octo should do.
 *
 * A full-window mode, like Zen and Quick Start: it drives the surfaces rather
 * than being one. Hold Space, speak, release; the sentence is transcribed on
 * this machine, matched to a command, and either done at once (it only reads
 * or navigates) or **shown and held** until you say yes (it starts a run).
 * A sentence that is no command goes to Claude, read-only, which answers aloud
 * and may propose a command — held like any other. *Next ticket* puts the
 * tracker's open tickets up as a numbered list to pick from, and a plan for
 * new work offers to file its ticket first when a tracker is connected.
 *
 * The screen has one rule for colour, the shell's: white moves while Octo
 * works, a still orange waits on you. So the orb is monochrome while it
 * listens, transcribes and speaks, and the only orange is the ring and the dot
 * of a command waiting for confirmation.
 *
 * Typing is always available and goes through the same parser — it is the
 * fallback when no transcriber is installed, and the correction when a word
 * was misheard.
 */
export function VoiceMode({ onClose }: { onClose: () => void }) {
  const t = useT();
  const phase = useVoice((s) => s.phase);
  const intent = useVoice((s) => s.intent);
  const reply = useVoice((s) => s.reply);
  const heard = useVoice((s) => s.heard);
  const problem = useVoice((s) => s.problem);
  const status = useVoice((s) => s.status);
  const log = useVoice((s) => s.log);
  const choices = useVoice((s) => s.choices);
  const answerId = useVoice((s) => s.answerId);
  const answer = log.find((l) => l.id === answerId && l.detail) ?? null;
  const listenStartedAt = useVoice((s) => s.listenStartedAt);
  const root = useWorkspace((s) => s.root);
  const branch = useGit((s) => s.branch);
  const runs = useOrchestrator((s) => s.runs);
  const maxConcurrency = useOrchestrator((s) => s.maxConcurrency);
  const [typed, setTyped] = useState('');
  const [, setClock] = useState(0);
  const typedRef = useRef<HTMLInputElement>(null);

  const ready = !!status && status.engine.found && status.model.exists;
  const live = Object.values(runs).filter((r) => r.status === 'running' || r.status === 'queued');
  const running = live.filter((r) => r.status === 'running').length;

  useEffect(() => {
    void useVoice
      .getState()
      .refreshStatus()
      .then((s) => {
        // Load the Jarvis voice's model now: the first reply should not pay ~3 s for it.
        if (s.settings.speak && s.settings.speechEngine === 'jarvis' && s.jarvis.found) void window.octo.voice.warm();
      });
    return () => useVoice.getState().reset();
  }, []);

  // The listening timer.
  useEffect(() => {
    if (phase !== 'listening') return;
    const id = setInterval(() => setClock((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [phase]);

  // Captured, like Quick Start's Escape: this mode sits above everything, so
  // its keys must never also reach the screen behind it.
  useEffect(() => {
    const voice = () => useVoice.getState();
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (voice().phase === 'listening') voice().cancelListening();
        else if (voice().phase === 'thinking') voice().cancelThinking();
        else if (isEditable(e.target)) (e.target as HTMLElement).blur();
        else if (voice().intent) voice().discard();
        else onClose();
        return;
      }
      if (isEditable(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void voice().listen('hold');
      } else if (e.key === 'Enter' && voice().phase === 'waiting') {
        e.preventDefault();
        e.stopPropagation();
        voice().confirm();
      } else if (/^[1-9]$/.test(e.key) && voice().phase !== 'listening' && voice().choices[Number(e.key) - 1]) {
        // The list of tickets is numbered: its digit picks one, like saying it.
        e.preventDefault();
        e.stopPropagation();
        voice().pick(voice().choices[Number(e.key) - 1]);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isEditable(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      void voice().finish();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [onClose]);

  const pressOrb = () => {
    const v = useVoice.getState();
    if (v.phase === 'listening') void v.finish();
    // A click has no release to end on: the utterance ends when the talking stops.
    else void v.listen('auto');
  };

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typed.trim()) return;
    useVoice.getState().submit(typed);
    setTyped('');
  };

  const openSettings = () => {
    useUi.getState().openSettings('voice');
    onClose();
  };

  const seconds = listenStartedAt ? Math.floor((Date.now() - listenStartedAt) / 1000) : 0;
  const stateLabel: Record<VoicePhase, string> = {
    idle: t('Idle', 'En reposo'),
    listening: t('Listening', 'Escuchando'),
    transcribing: t('Transcribing', 'Transcribiendo'),
    thinking: t('Working on it', 'Trabajando en eso'),
    waiting: t('Waiting for your confirmation', 'Esperando tu confirmación'),
    speaking: t('Octo replies', 'Octo responde'),
  };
  // Octo's own lines are English (its voice); the prompts around them follow the interface.
  const headline =
    phase === 'listening'
      ? t('Go on…', 'Te escucho…')
      : phase === 'transcribing'
        ? t('One moment…', 'Un momento…')
        : phase === 'thinking'
          ? (reply ?? 'Let me think…')
          : (reply ?? `At your service${status?.settings.honorific ? `, ${status.settings.honorific}` : ''}.`);
  const folder = root ? root.split('/').filter(Boolean).pop() : null;

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-[rgb(var(--actbar))] font-sans"
      role="dialog"
      aria-modal="true"
      aria-label={t('Voice mode', 'Modo voz')}
    >
      {/* The whole window is covered, so this strip is the title bar. */}
      <header className="titlebar-drag flex flex-wrap items-center gap-x-4 gap-y-1 min-h-[52px] px-4 shrink-0 border-b border-[rgb(var(--actbar-ink)/0.16)]">
        <div className="w-16 shrink-0" />
        <div className={cn('flex items-center gap-2 text-[14px] font-semibold', INK)}>
          <Mic size={16} aria-hidden="true" />
          {t('Voice mode', 'Modo voz')}
        </div>
        {folder && (
          <div className={cn('flex items-center gap-2 font-mono text-[12.5px]', BODY)}>
            <span>{folder}</span>
            {branch && (
              <>
                <span aria-hidden="true">/</span>
                <span>{branch}</span>
              </>
            )}
          </div>
        )}
        <div className="flex-1" />
        <div className={cn('flex items-center gap-2 text-[12.5px]', BODY)}>
          {ready ? <Lock size={14} aria-hidden="true" /> : <MicOff size={14} aria-hidden="true" />}
          {ready
            ? t('Your voice is transcribed on this computer', 'Tu voz se transcribe en esta computadora')
            : t('Typing only: no transcriber set up', 'Solo texto: falta configurar el transcriptor')}
        </div>
        <button type="button" onClick={onClose} className={cn(QUIET, 'titlebar-nodrag h-8 px-3 text-[13px]')}>
          <X size={14} aria-hidden="true" />
          {t('Exit', 'Salir')}
          <kbd className={KBD}>Esc</kbd>
        </button>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto">
        <div className="flex flex-wrap items-start gap-8 px-6 py-7">
          {/* What is in flight, so a command can be about it */}
          <aside className="flex-[1_1_260px] min-w-0 flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={cn('text-[14px] font-semibold', INK)}>{t('In flight', 'En vuelo')}</h2>
              <span className={cn('text-[12.5px] tabular-nums', BODY)}>
                {t(`${running} of ${maxConcurrency} agents`, `${running} de ${maxConcurrency} agents`)}
              </span>
            </div>
            {live.length === 0 ? (
              <p className={cn('text-[13px] leading-relaxed', BODY)}>{t('Nothing is running.', 'No hay nada corriendo.')}</p>
            ) : (
              live.slice(0, 5).map((r) => <RunRow key={r.requestId} run={r} t={t} />)
            )}
            {log.length > 0 && (
              <>
                <h2 className={cn('mt-3 text-[14px] font-semibold', INK)}>{t('Last commands', 'Últimos comandos')}</h2>
                <ul className="flex flex-col gap-2.5">
                  {log.slice(0, 8).map((l) => (
                    <li key={l.id}>
                      <div className={cn('text-[14px] leading-snug', INK)}>«{l.heard}»</div>
                      <div className={cn('text-[12.5px] leading-snug', BODY)}>{l.reply}</div>
                      {l.detail && (
                        <button
                          type="button"
                          onClick={() => useVoice.getState().showAnswer(l.id === answerId ? null : l.id)}
                          aria-pressed={l.id === answerId}
                          className={cn('mt-1 text-[12.5px] font-medium underline underline-offset-2 hover:opacity-80', INK)}
                        >
                          {l.id === answerId ? t('Answer on screen', 'Respuesta en pantalla') : t('Read the answer', 'Leer la respuesta')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>

          {/* The orb, what it heard and what it says */}
          <section className="flex-[2_1_440px] min-w-0 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={pressOrb}
              disabled={phase === 'transcribing'}
              aria-label={phase === 'listening' ? t('Finish speaking', 'Terminar de hablar') : t('Talk', 'Hablar')}
              className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--actbar-ink-strong))] disabled:cursor-wait"
            >
              {/* With an answer to read, the orb gives the room to it. */}
              <VoiceOrb state={ORB[phase]} size={answer ? 168 : 320} />
            </button>

            <div className={cn('flex items-center gap-2.5 text-[14px] font-semibold', INK)} role="status">
              {phase === 'waiting' && (
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[rgb(var(--actbar-mark))]" />
              )}
              {stateLabel[phase]}
              {phase === 'listening' && (
                <span className={cn('font-mono text-[12.5px] font-medium tabular-nums', BODY)}>
                  0:{String(seconds).padStart(2, '0')}
                </span>
              )}
            </div>

            <h1
              aria-live="polite"
              className={cn('max-w-[620px] min-h-[72px] text-center text-[26px] leading-[1.3] font-semibold tracking-[-0.02em]', INK)}
            >
              {headline}
            </h1>
            {heard && phase !== 'listening' && (
              <p className={cn('max-w-[560px] text-center text-[14px] leading-relaxed', BODY)}>
                {t('You said', 'Dijiste')}: «{heard}»
              </p>
            )}

            <VoiceWave active={phase === 'listening' || phase === 'speaking'} />

            <div className="flex flex-wrap justify-center gap-2.5 min-h-10">
              {phase === 'listening' && (
                <>
                  <button type="button" className={FILLED} onClick={() => void useVoice.getState().finish()}>
                    {t('Done', 'Listo')}
                  </button>
                  <button type="button" className={QUIET} onClick={() => useVoice.getState().cancelListening()}>
                    {t('Cancel', 'Cancelar')}
                  </button>
                </>
              )}
              {phase === 'thinking' && (
                <button type="button" className={QUIET} onClick={() => useVoice.getState().cancelThinking()}>
                  {t('Stop', 'Detener')}
                  <kbd className={KBD}>Esc</kbd>
                </button>
              )}
              {phase === 'waiting' && intent && (
                <>
                  <button type="button" className={FILLED} onClick={() => useVoice.getState().confirm()}>
                    {confirmLabel(intent, t)}
                    <kbd className={KBD_ON_FILL}>↵</kbd>
                  </button>
                  {intent.kind === 'plan' && intent.tracker && (
                    <button type="button" className={QUIET} onClick={() => useVoice.getState().planOnly()}>
                      {t('Plan only, no ticket', 'Solo el plan, sin ticket')}
                    </button>
                  )}
                  <button type="button" className={QUIET} onClick={() => useVoice.getState().discard()}>
                    {t('Discard', 'Descartar')}
                    <kbd className={KBD}>Esc</kbd>
                  </button>
                </>
              )}
              {(phase === 'idle' || phase === 'speaking') && ready && (
                <button type="button" className={phase === 'idle' ? FILLED : QUIET} onClick={pressOrb}>
                  <Mic size={15} aria-hidden="true" />
                  {t('Talk', 'Hablar')}
                  <kbd className={phase === 'idle' ? KBD_ON_FILL : KBD}>{t('Space', 'Espacio')}</kbd>
                </button>
              )}
            </div>

            {problem && (
              <p role="alert" className={cn('max-w-[560px] text-center text-[13px] leading-relaxed', INK)}>
                {t(problem[0], problem[1])}
              </p>
            )}

            {phase !== 'listening' && (
              <form onSubmit={send} className="flex w-full max-w-[560px] items-center gap-2">
                <label htmlFor="voice-typed" className="sr-only">
                  {t('Type a command', 'Escribí un comando')}
                </label>
                <input
                  id="voice-typed"
                  ref={typedRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={t('…or type a command', '…o escribí un comando')}
                  className={FIELD}
                  autoComplete="off"
                />
                <button type="submit" disabled={!typed.trim()} className={cn(QUIET, 'shrink-0')} aria-label={t('Send', 'Enviar')}>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </form>
            )}

            {answer && <AnswerPanel entry={answer} t={t} />}
          </section>

          {/* What was understood — shown before anything runs */}
          <aside className="flex-[1_1_280px] min-w-0 flex flex-col gap-3">
            {status && !ready && <SetupCard status={status} onOpen={openSettings} t={t} />}
            {intent && (
              <>
                <h2 className={cn('text-[14px] font-semibold', INK)}>{t('What I am about to do', 'Lo que voy a hacer')}</h2>
                <IntentCard intent={intent} branch={branch} agents={maxConcurrency} t={t} />
              </>
            )}
            {choices.length > 0 && (
              <>
                <h2 className={cn('text-[14px] font-semibold', intent && 'mt-3', INK)}>
                  {t('Open tickets with no plan', 'Tickets abiertos sin plan')}
                </h2>
                <TicketChoices tickets={choices} picked={intent?.kind === 'plan-ticket' ? intent.ticket.key : null} t={t} />
              </>
            )}
            <h2 className={cn('text-[14px] font-semibold', (intent || choices.length > 0) && 'mt-3', INK)}>{t('You can say', 'Podés decir')}</h2>
            <ul className="flex flex-col gap-3">
              {examples(t).map((x) => (
                <li key={x.say}>
                  <div className={cn('text-[14px] leading-snug', INK)}>«{x.say}»</div>
                  <div className={cn('text-[12.5px] leading-snug', BODY)}>{x.does}</div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </main>

      <footer className={cn('flex flex-wrap items-center gap-x-7 gap-y-1.5 px-6 py-3 shrink-0 border-t border-[rgb(var(--actbar-ink)/0.16)] text-[12.5px]', BODY)}>
        <span>
          <kbd className={KBD}>{t('Space', 'Espacio')}</kbd> {t('hold to talk', 'mantené para hablar')}
        </span>
        <span>{t('or click the orb: it stops when you stop talking', 'o clic en el orbe: corta cuando dejás de hablar')}</span>
        <span>{t('say “confirm” or “cancel” while a command waits', 'decí «confirmar» o «cancelar» mientras un comando espera')}</span>
        <span>{t('anything else is put to Claude, read-only', 'lo demás se le pregunta a Claude, solo lectura')}</span>
        <span className="flex-1" />
        <span>{t('Deleting, reverting and merging are not voice commands', 'Borrar, revertir y mergear no son comandos de voz')}</span>
      </footer>
    </div>
  );
}

function confirmLabel(intent: VoiceIntent, t: Translate): string {
  if (intent.kind === 'plan')
    return intent.tracker ? t('Draft the ticket first', 'Redactar primero el ticket') : t('Draft the plan', 'Redactar el plan');
  if (intent.kind === 'plan-ticket') return t(`Plan ${intent.ticket.key}`, `Planear ${intent.ticket.key}`);
  if (intent.kind === 'file-ticket') return t('File it and draft the plan', 'Crearlo y redactar el plan');
  if (intent.kind === 'fix') return intent.hotfix ? t('Start the hotfix', 'Empezar el hotfix') : t('Start the fix', 'Empezar el fix');
  if (intent.kind === 'run-all') return t('Run all tasks', 'Correr todas las tareas');
  if (intent.kind === 'run-task')
    return intent.taskId ? t(`Run ${intent.taskId}`, `Correr ${intent.taskId}`) : t('Run the next task', 'Correr la siguiente tarea');
  if (intent.kind === 'draft-plan') return t('Draft the plan', 'Redactar el plan');
  return t('Proceed', 'Proceder');
}

/**
 * An answer to be read and worked from — Claude's, or the briefing. The voice
 * said its gist; this is the answer itself — it stays up across later commands until closed,
 * and every answer of the session can be reopened from *Last commands*.
 */
function AnswerPanel({ entry, t }: { entry: VoiceLogEntry; t: Translate }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [entry.id]);
  const copy = () => {
    void navigator.clipboard.writeText(entry.detail ?? '').then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };
  return (
    <article className={cn(WELL, 'w-full max-w-[760px] p-5 flex flex-col gap-3 text-left')} aria-label={t('Answer', 'Respuesta')}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className={cn('text-[14px] font-semibold', INK)}>{t('Answer', 'Respuesta')}</h2>
          <p className={cn('text-[12.5px] leading-snug', BODY)}>«{entry.heard}»</p>
        </div>
        <button
          type="button"
          onClick={() => useVoice.getState().showAnswer(null)}
          className={cn(QUIET, 'h-8 px-2.5 shrink-0')}
          aria-label={t('Close the answer', 'Cerrar la respuesta')}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </header>
      <Markdown source={entry.detail ?? ''} className="k-voice-md text-[14px] min-w-0 overflow-x-auto" />
      <footer className="flex flex-wrap items-center gap-2.5 border-t border-[rgb(var(--actbar-ink)/0.16)] pt-3">
        <button type="button" className={cn(QUIET, 'h-9 text-[13px]')} onClick={() => useVoice.getState().planFromAnswer(entry.id)}>
          {t('Make a plan from this', 'Hacer un plan con esto')}
        </button>
        <button type="button" className={cn(QUIET, 'h-9 text-[13px]')} onClick={copy}>
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          {copied ? t('Copied', 'Copiado') : t('Copy', 'Copiar')}
        </button>
        <span className={cn('text-[12.5px] leading-snug', BODY)}>
          {t('or say “plan that”. It asks before drafting.', 'o decí «armá un plan con eso». Pregunta antes de redactar.')}
        </span>
      </footer>
    </article>
  );
}

/** One run in flight: its task, its title and the last thing it did. */
function RunRow({ run, t }: { run: ActiveRun; t: Translate }) {
  const feed = useRunFeed(run.requestId, 1);
  const queued = run.status === 'queued';
  const id = runTaskId(run);
  return (
    <div className={cn(WELL, 'px-3.5 py-3 flex flex-col gap-1.5')}>
      <div className="flex items-baseline gap-2">
        {id && <span className={cn('font-mono text-[12.5px] font-medium', INK)}>{id}</span>}
        <span className={cn('min-w-0 flex-1 text-[14px] leading-snug font-medium', INK)}>{run.title ?? run.source}</span>
      </div>
      {feed.current && <div className={cn('font-mono text-[12px] leading-snug break-words', BODY)}>{feed.current.text}</div>}
      <div className={cn('flex items-center gap-2 text-[12.5px]', run.ask ? INK : BODY)}>
        {run.ask ? (
          <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full bg-[rgb(var(--actbar-mark))]" />
        ) : queued ? (
          <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full border border-[rgb(var(--actbar-ink))]" />
        ) : (
          <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full bg-[rgb(var(--actbar-ink-strong))] animate-pulse-dot" />
        )}
        {run.ask ? t('Waiting on your answer', 'Espera tu respuesta') : queued ? t('Queued', 'En cola') : t('Running', 'Corriendo')}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <div className={cn('w-[84px] shrink-0 text-[12.5px]', BODY)}>{label}</div>
      <div className={cn('min-w-0 flex-1 text-[14px] leading-snug', INK)}>{children}</div>
    </div>
  );
}

/** The literal action, before it is taken. Its text can be corrected in place. */
function IntentCard({
  intent,
  branch,
  agents,
  t,
}: {
  intent: VoiceIntent;
  branch: string | null;
  agents: number;
  t: Translate;
}) {
  const edit = (label: string) =>
    (intent.kind === 'plan' || intent.kind === 'fix') && (
      <div className="flex flex-col gap-1.5">
        <label htmlFor="voice-intent-text" className={cn('text-[12.5px]', BODY)}>
          {label}
        </label>
        <textarea
          id="voice-intent-text"
          value={intent.text}
          onChange={(e) => useVoice.getState().editIntentText(e.target.value)}
          rows={3}
          className={cn(FIELD, 'resize-y')}
        />
        <p className={cn('text-[12px] leading-snug', BODY)}>
          {t(
            'Fix anything misheard here: this text is saved as the brief of the spec.',
            'Corregí acá lo que se haya entendido mal: este texto se guarda como brief del spec.'
          )}
        </p>
      </div>
    );
  const onBranch = branch ?? t('no repository', 'sin repositorio');
  return (
    <div className={cn(WELL, 'p-4 flex flex-col gap-3')}>
      {intent.kind === 'plan' && (
        <>
          <Row label={t('Job', 'Trabajo')}>Make a plan</Row>
          {edit(t('Requirement', 'Requisito'))}
          <Row label={t('Branch', 'Rama')}>
            <span className="font-mono text-[13px]">{onBranch}</span>
            <span className={BODY}> · {t('as it is, no pull', 'como está, sin pull')}</span>
          </Row>
          <Row label={t('Stops at', 'Frena en')}>{t("the plan's approval", 'la aprobación del plan')}</Row>
          {intent.tracker && (
            <Row label="Ticket">
              {t(
                `${intent.tracker.label} is connected. Claude can draft the ticket first; you see it before it is filed.`,
                `${intent.tracker.label} está conectado. Claude puede redactar primero el ticket; lo ves antes de que se cree.`
              )}
            </Row>
          )}
        </>
      )}
      {intent.kind === 'plan-ticket' && (
        <>
          <Row label={t('Job', 'Trabajo')}>Make a plan</Row>
          <Row label="Ticket">
            <span className="font-mono text-[13px]">{intent.ticket.key}</span>
            <span className={BODY}> · {intent.ticket.providerLabel}</span>
          </Row>
          <Row label={t('Title', 'Título')}>{intent.ticket.title}</Row>
          <Row label={t('Branch', 'Rama')}>
            <span className="font-mono text-[13px]">{onBranch}</span>
            <span className={BODY}> · {t('as it is, no pull', 'como está, sin pull')}</span>
          </Row>
          <Row label={t('Stops at', 'Frena en')}>{t("the plan's approval", 'la aprobación del plan')}</Row>
        </>
      )}
      {intent.kind === 'file-ticket' && (
        <>
          <Row label={t('Job', 'Trabajo')}>{t('Create a ticket, then make its plan', 'Crear un ticket y después su plan')}</Row>
          <Row label={t('Title', 'Título')}>{intent.title}</Row>
          <div className={cn('max-h-[220px] overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-relaxed', BODY)}>
            {intent.description}
          </div>
          <Row label={t('The call', 'La llamada')}>
            <span className="font-mono text-[12.5px] break-all">{intent.action.tool}</span>
            <span className={BODY}> · {intent.tracker.label}</span>
            <div className={cn('mt-1 text-[12.5px] leading-snug', BODY)}>{intent.action.summary}</div>
          </Row>
          <Row label={t('Then', 'Después')}>
            {t("requirements and the plan, stopping at the plan's approval", 'requirements y el plan, frenando en la aprobación del plan')}
          </Row>
          <p className={cn('text-[12px] leading-snug', BODY)}>
            {t(
              'To change the text, discard this and create the ticket from Home, where it can be edited before it is sent.',
              'Para cambiar el texto, descartá esto y creá el ticket desde Home, donde se puede editar antes de mandarlo.'
            )}
          </p>
        </>
      )}
      {intent.kind === 'fix' && (
        <>
          <Row label={t('Job', 'Trabajo')}>{intent.hotfix ? 'Hotfix' : 'Bugfix'}</Row>
          {edit(t('Problem', 'Problema'))}
          <Row label={t('Branch', 'Rama')}>
            <span className="font-mono text-[13px]">{intent.hotfix ? hotfixBranchName(intent.text) : onBranch}</span>
            {intent.hotfix && <span className={BODY}> · {t(`new, from ${onBranch}`, `nueva, desde ${onBranch}`)}</span>}
          </Row>
          <Row label={t('Lands on', 'Termina en')}>Build</Row>
        </>
      )}
      {intent.kind === 'run-task' && (
        <>
          <Row label={t('Job', 'Trabajo')}>{t('Run one task', 'Correr una tarea')}</Row>
          <Row label="Spec">{intent.specName}</Row>
          <Row label={t('Task', 'Tarea')}>
            {intent.taskId ? (
              <span className="font-mono text-[13px]">{intent.taskId}</span>
            ) : (
              t('the next one that can run — a failed or stopped task first', 'la próxima que puede correr: primero una que falló o se frenó')
            )}
          </Row>
          <p className={cn('text-[12px] leading-snug', BODY)}>
            {t(
              'A task that is done, already running or still blocked is not started. Build shows which.',
              'Una tarea terminada, que ya corre o que sigue bloqueada no se inicia. Build muestra cuál.'
            )}
          </p>
        </>
      )}
      {intent.kind === 'draft-plan' && (
        <>
          <Row label={t('Job', 'Trabajo')}>Make a plan</Row>
          <Row label="Spec">{intent.specName}</Row>
          <Row label={t('Writes', 'Escribe')}>
            {t('only what is empty: the first document and the plan, or the plan alone', 'solo lo que está vacío: el primer documento y el plan, o el plan solo')}
          </Row>
          <Row label={t('Stops at', 'Frena en')}>{t("the plan's approval", 'la aprobación del plan')}</Row>
        </>
      )}
      {intent.kind === 'run-all' && (
        <>
          <Row label={t('Job', 'Trabajo')}>Run all</Row>
          <Row label="Spec">{intent.specName}</Row>
          <Row label={t('At once', 'A la vez')}>{t(`${agents} agents`, `${agents} agents`)}</Row>
        </>
      )}
      <p className={cn('border-t border-[rgb(var(--actbar-ink)/0.16)] pt-3 text-[12.5px] leading-snug', BODY)}>
        {t('Nothing runs until you confirm.', 'Nada corre hasta que lo confirmes.')}
      </p>
    </div>
  );
}

/**
 * The tracker's open tickets with no spec, numbered: say the number or the key,
 * press the digit, or click. Picking one only puts its plan up for a yes.
 */
function TicketChoices({ tickets, picked, t }: { tickets: TicketSummary[]; picked: string | null; t: Translate }) {
  return (
    <ol className="flex flex-col gap-2">
      {tickets.map((tk, i) => (
        <li key={`${tk.provider}:${tk.key}`}>
          <button
            type="button"
            onClick={() => useVoice.getState().pick(tk)}
            aria-pressed={picked === tk.key}
            className={cn(
              WELL,
              'w-full px-3 py-2.5 flex items-start gap-3 text-left transition hover:bg-[rgb(var(--actbar-ink-strong)/0.1)] outline-none focus-visible:border-[rgb(var(--actbar-ink-strong))]',
              picked === tk.key && 'border-[rgb(var(--actbar-ink-strong))]'
            )}
          >
            <kbd className={cn(KBD, 'mt-0.5 shrink-0', INK)}>{i + 1}</kbd>
            <span className="min-w-0 flex-1 flex flex-col gap-0.5">
              <span className={cn('text-[14px] leading-snug font-medium', INK)}>{tk.title}</span>
              <span className={cn('text-[12.5px] leading-snug', BODY)}>
                <span className="font-mono">{tk.key}</span>
                {[tk.providerLabel, tk.priority, tk.statusLabel ?? tk.status].filter(Boolean).map((x) => ` · ${x}`)}
              </span>
            </span>
          </button>
        </li>
      ))}
      <li className={cn('text-[12.5px] leading-snug', BODY)}>
        {t(
          'Say “the second” or its key, or press its number. It asks before drafting.',
          'Decí «el segundo» o su clave, o apretá su número. Pregunta antes de redactar.'
        )}
      </li>
    </ol>
  );
}

/** Why it cannot hear, and the two things that fix it. Verified, not assumed. */
function SetupCard({
  status,
  onOpen,
  t,
}: {
  status: NonNullable<ReturnType<typeof useVoice.getState>['status']>;
  onOpen: () => void;
  t: Translate;
}) {
  return (
    <div className={cn(WELL, 'p-4 flex flex-col gap-2.5')}>
      <h2 className={cn('text-[14px] font-semibold', INK)}>{t('To talk to Octo', 'Para hablarle a Octo')}</h2>
      <p className={cn('text-[13px] leading-relaxed', BODY)}>
        {t(
          'Octo transcribes with whisper.cpp on your computer. It ships neither the program nor a model.',
          'Octo transcribe con whisper.cpp en tu computadora. No trae ni el programa ni un modelo.'
        )}
      </p>
      <ol className={cn('flex flex-col gap-1.5 text-[13px] leading-snug', INK)}>
        <li>
          {status.engine.found ? '✓ ' : '1. '}
          {t('Install it', 'Instalalo')}: <code className="font-mono text-[12.5px]">brew install whisper-cpp</code>
        </li>
        <li>
          {status.model.exists ? '✓ ' : '2. '}
          {t('Choose a model file in Settings', 'Elegí un archivo de modelo en Ajustes')}
        </li>
      </ol>
      <button type="button" onClick={onOpen} className={cn(QUIET, 'self-start h-9 text-[13px]')}>
        {t('Open Voice settings', 'Abrir los ajustes de voz')}
      </button>
      <p className={cn('text-[12.5px] leading-snug', BODY)}>
        {t('Until then, type commands in the box.', 'Mientras tanto, escribí los comandos en el cuadro.')}
      </p>
    </div>
  );
}

function examples(t: Translate): { say: string; does: string }[] {
  const asks = t('asks first', 'pide confirmación');
  const now = t('at once', 'al instante');
  return [
    { say: t('Good morning', 'Buen día'), does: `${t('Where things stand, on screen', 'Cómo está todo, en pantalla')} · ${now}` },
    { say: t('Find the next ticket', 'Buscá el próximo ticket'), does: `${t('Lists the open tickets to pick one', 'Lista los tickets abiertos para elegir uno')} · ${now}` },
    { say: t('Make a plan to export invoices to CSV', 'Armá un plan para exportar las facturas a CSV'), does: `Make a plan · ${t('offers the ticket first', 'ofrece antes el ticket')}` },
    { say: t('Hotfix the login times out', 'Hotfix el login se cuelga'), does: `Bugfix / Hotfix · ${asks}` },
    { say: t('Run the plan', 'Ejecutá el plan'), does: `Run all · ${asks}` },
    { say: t('Continue', 'Continuá con la tarea'), does: `${t('Runs the next task', 'Corre la siguiente tarea')} · ${asks}` },
    { say: t('Retry T3', 'Reintentá T3'), does: `${t('Runs that task', 'Corre esa tarea')} · ${asks}` },
    { say: t('Make the plan', 'Hacé el plan'), does: `${t('The plan of the open spec', 'El plan del spec abierto')} · ${asks}` },
    { say: t('Stop T3', 'Pará T3'), does: `${t('Stops that run', 'Detiene esa corrida')} · ${now}` },
    { say: t("What's running?", '¿Qué está corriendo?'), does: `${t('Tells you aloud', 'Te lo dice en voz alta')} · ${now}` },
    { say: t('Open the plan for invoices', 'Abrí el plan de facturas'), does: `${t('Opens that spec', 'Abre ese spec')} · ${now}` },
    { say: t('Ask the Assistant why the build failed', 'Preguntale al Assistant por qué falló el build'), does: `Assistant · ${now}` },
    { say: t('How does the export handle currencies?', '¿Cómo maneja las monedas el export?'), does: t('Claude says the gist and shows the answer', 'Claude dice lo esencial y muestra la respuesta') },
    { say: t('Plan that', 'Armá un plan con eso'), does: `${t('A plan from the answer on screen', 'Un plan con la respuesta en pantalla')} · ${asks}` },
  ];
}
