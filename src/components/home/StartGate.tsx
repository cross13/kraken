import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Loader2 } from 'lucide-react';
import { useGit } from '../../stores/git';
import { useIsMultiRepo, useWorkspace } from '../../stores/workspace';
import { useOrchestrator } from '../../stores/orchestrator';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';
import { BranchPicker } from './BranchPicker';

const PULL_KEY = 'octo.startPull';

/** Is there a branch to ask about? Git not read yet still asks. */
export function needsStartGate(): boolean {
  const g = useGit.getState();
  return !g.ready || g.order.some((id) => g.repos[id]?.isRepo);
}

/** One job asking to start: what its button said, and what to do once answered. */
export interface StartRequest {
  /** the label of the button that was pressed — the gate's own button repeats it */
  label: string;
  run: () => void;
  /** the branch this work already lives on, when it has one (a spec being run) */
  branch?: string;
}

/**
 * The question every job on Home, and every ticket's Plan / Quick plan, asks before it starts: **which branch does it
 * start from, and do we pull first?** It takes the form's place (the form stays
 * mounted behind it, so going back loses nothing). The pull is fast-forward
 * only — it brings the repository up to date or changes nothing — and the job
 * does not start on a pull that failed unless you say so.
 */
export function StartGate({
  request,
  onCancel,
  onStart,
  onError,
}: {
  request: StartRequest;
  onCancel: () => void;
  /** the answer is in and the repository is ready */
  onStart: () => void;
  onError: (m: string) => void;
}) {
  const t = useT();
  const multi = useIsMultiRepo();
  const repos = useGit((s) => s.repos);
  const order = useGit((s) => s.order);
  const branch = useGit((s) => s.branch);
  const refresh = useGit((s) => s.refresh);
  const live = useOrchestrator(
    (s) => Object.values(s.runs).filter((r) => r.status === 'queued' || r.status === 'running').length
  );

  const [pull, setPullState] = useState(() => localStorage.getItem(PULL_KEY) !== '0');
  const setPull = (v: boolean) => {
    localStorage.setItem(PULL_KEY, v ? '1' : '0');
    setPullState(v);
  };
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // A different branch is a different question: the old failure no longer applies.
  useEffect(() => setFailed(null), [branch]);

  const gitRepos = order.map((id) => repos[id]).filter((r) => r?.isRepo);
  const pullable = gitRepos.filter((r) => r.upstream);
  const local = gitRepos.filter((r) => !r.upstream);
  const willPull = pull && pullable.length > 0;

  const start = async (withPull: boolean) => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    if (withPull) {
      const errors: string[] = [];
      for (const r of pullable) {
        const res = await window.octo.git
          .pullFastForward(r.path)
          .catch((e) => ({ ok: false as const, error: String(e) }));
        if (!res.ok) errors.push(`${multi ? `${r.name}: ` : ''}${res.error ?? 'git pull failed.'}`);
      }
      // The files under the app just changed: specs, agents and git alike.
      await Promise.all([refresh(), useWorkspace.getState().refreshAll()]).catch(() => undefined);
      // Left while it was pulling: the answer was taken back.
      if (!alive.current) return;
      if (errors.length) {
        setFailed(errors.join('\n'));
        setBusy(false);
        return;
      }
    }
    onStart();
  };

  const option = (value: boolean, title: string, text: string, disabled = false) => {
    const on = (value ? willPull : !willPull) && !disabled;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        disabled={disabled || busy}
        onClick={() => setPull(value)}
        className={cn(
          'flex items-start gap-2.5 px-3 py-2.5 rounded-[10px] border text-left transition disabled:cursor-not-allowed',
          on ? 'border-accent bg-elev/60' : 'border-ink-800 hover:border-ink-600',
          disabled && 'opacity-50'
        )}
      >
        <span
          className={cn(
            'mt-[3px] w-3.5 h-3.5 rounded-full shrink-0',
            on ? 'border-[4.5px] border-accent' : 'border-[1.5px] border-ink-600'
          )}
        />
        <span className="min-w-0">
          <span className="block text-[13px] font-medium text-ink-50">{title}</span>
          <span className="block mt-0.5 text-[12px] leading-relaxed text-dim">{text}</span>
        </span>
      </button>
    );
  };

  const names = (list: typeof gitRepos) => list.map((r) => (multi ? `${r.name} (${r.branch ?? 'HEAD'})` : (r.branch ?? 'HEAD'))).join(', ');

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      <div>
        <h2 className="m-0 font-display text-[20px] font-semibold tracking-[-0.015em] text-ink-50">
          {t('Where does it start from?', '¿Desde dónde arranca?')}
        </h2>
        <p className="m-0 mt-1 text-[13px] leading-relaxed text-dim">
          {t(
            'The base branch and whether it is up to date, before anything is written.',
            'La rama base y si está al día, antes de que se escriba nada.'
          )}
        </p>
      </div>

      <fieldset disabled={busy} className="m-0 p-0 border-0 min-w-0">
        <BranchPicker label={t('Base branch', 'Rama base')} onError={onError} />
      </fieldset>

      {request.branch && branch && request.branch !== branch && (
        <p className="m-0 text-[12px] leading-relaxed text-warn">
          {t('This spec already has its own branch:', 'Este spec ya tiene su propia rama:')}{' '}
          <span className="font-mono">{request.branch}</span>.
        </p>
      )}

      <div role="radiogroup" aria-label={t('Update the repository', 'Actualizar el repositorio')} className="flex flex-col gap-1.5">
        {option(
          true,
          multi ? t('Pull every repository first', 'Hacer pull de todos los repositorios antes') : t('Pull first', 'Hacer pull antes'),
          pullable.length === 0
            ? t(
                'Nothing to pull from: this branch does not track a remote one.',
                'No hay de dónde hacer pull: esta rama no sigue a ninguna remota.'
              )
            : t(
                `Brings ${names(pullable)} up to date. Never merges or rebases.`,
                `Pone al día ${names(pullable)}. Nunca hace merge ni rebase.`
              ) +
                (local.length
                  ? ` ${t(`No remote branch: ${names(local)}.`, `Sin rama remota: ${names(local)}.`)}`
                  : ''),
          pullable.length === 0
        )}
        {option(
          false,
          t('Start as it is', 'Arrancar como está'),
          t('Uses what is on disk now.', 'Usa lo que hay en disco ahora.')
        )}
      </div>

      {live > 0 && (
        <p className="m-0 text-[12px] leading-relaxed text-warn">
          {t(
            `${live} run(s) in progress. Switching branch or pulling changes files under them.`,
            `${live} corrida(s) en curso. Cambiar de rama o hacer pull les cambia los archivos.`
          )}
        </p>
      )}

      {failed && (
        <div role="alert" className="rounded-[10px] border border-ink-800 px-3 py-2.5">
          <p className="m-0 text-[12.5px] font-medium text-bad">
            {t('The pull failed, so nothing was started.', 'Falló el pull, así que no arrancó nada.')}
          </p>
          <p className="m-0 mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-dim">
            {failed}
          </p>
        </div>
      )}

      <button
        type="button"
        autoFocus
        disabled={busy}
        onClick={() => void start(willPull)}
        className="mt-auto w-full min-h-11 px-3 py-2 rounded-xl bg-accent text-accent-fg text-[14px] font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : willPull ? <ArrowDownToLine size={15} /> : null}
        {busy && willPull
          ? t('Pulling…', 'Haciendo pull…')
          : willPull
            ? `Pull · ${request.label}`
            : request.label}
      </button>
      <div className="flex items-center justify-center gap-4">
        <button type="button" className="text-[12.5px] font-semibold text-dim hover:text-ink-50 transition" onClick={onCancel}>
          {t('Back', 'Volver')}
        </button>
        {failed && willPull && (
          <button
            type="button"
            className="text-[12.5px] font-semibold text-dim hover:text-ink-50 transition"
            onClick={() => void start(false)}
          >
            {t('Start without pulling', 'Arrancar sin hacer pull')}
          </button>
        )}
      </div>
    </div>
  );
}
