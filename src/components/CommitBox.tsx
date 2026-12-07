import { useEffect, useId, useState } from 'react';
import { AlertCircle, Check, GitCommitHorizontal, Loader2 } from 'lucide-react';
import { useWorkspace } from '../stores/workspace';
import { useGit, gitTarget, type ChangedFile } from '../stores/git';

const NO_FILES: ChangedFile[] = [];
import { useT } from '../lib/i18n';
import { isMod } from '../lib/shortcut';
import { cn } from '../lib/cn';

const PUSH_KEY = 'octo.commitPush';

function loadPush(): boolean {
  try {
    return localStorage.getItem(PUSH_KEY) !== '0';
  } catch {
    return true;
  }
}

export interface CommitResult {
  commitHash?: string;
  pushed: boolean;
  nothingToCommit: boolean;
}

/**
 * The one commit box — Changes, the Repository panel and Ship all render this.
 *
 * There used to be three, and they disagreed: one committed locally, one pushed
 * whenever a remote existed, one said "& push" on its label, and all three
 * staged everything without saying so when nothing was ticked. Here the two
 * decisions are on screen before the click: **what** goes in (a sentence, read
 * from the index) and **whether it is pushed** (a checkbox whose last value is
 * remembered). The button says the action that will actually happen.
 *
 * It reads the working tree from the `git` store, so it can never disagree with
 * the Changes list beside it about what is staged.
 */
export function CommitBox({
  specId,
  defaultMessage = '',
  primary = true,
  onCommitted,
  className,
  repoId,
}: {
  /** the spec this commit belongs to — its hash is written back into the spec */
  specId?: string;
  /** prefilled message; followed until the user types their own */
  defaultMessage?: string;
  /** false where another control is the screen's one filled button */
  primary?: boolean;
  onCommitted?: (res: CommitResult) => void;
  className?: string;
  /** commit to this repository of the workspace instead of the active one */
  repoId?: string;
}) {
  const t = useT();
  const id = useId();
  const wsRoot = useWorkspace((s) => s.root);
  // The repository this box commits to: the one named, else the active one —
  // which is the whole workspace when it is a single repository.
  const repoKey = useGit((s) => repoId ?? s.activeRepoId);
  const root = useGit((s) => s.repos[repoKey]?.path) ?? wsRoot;
  const files = useGit((s) => s.repos[repoKey]?.files ?? NO_FILES);
  const branch = useGit((s) => s.repos[repoKey]?.branch ?? null);
  const hasOrigin = useGit((s) => s.repos[repoKey]?.hasOrigin ?? false);
  const refresh = useGit((s) => s.refresh);

  const [message, setMessage] = useState(defaultMessage);
  const [edited, setEdited] = useState(false);
  const [push, setPushState] = useState(loadPush);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!edited) setMessage(defaultMessage);
  }, [defaultMessage, edited]);

  useEffect(() => {
    void refresh();
  }, [refresh, root]);

  const setPush = (v: boolean) => {
    setPushState(v);
    try {
      localStorage.setItem(PUSH_KEY, v ? '1' : '0');
    } catch {
      // ignore (e.g. storage disabled)
    }
  };

  const total = files.length;
  const staged = files.filter((f) => f.staged).length;
  const willPush = hasOrigin && push;
  const canCommit = !!root && !!message.trim() && !busy && total > 0;

  const what =
    total === 0
      ? t('Nothing to commit — the working tree is clean.', 'Nada para commitear — el árbol de trabajo está limpio.')
      : staged > 0
        ? staged === 1
          ? t('1 staged file', '1 archivo en stage')
          : t(`${staged} staged files`, `${staged} archivos en stage`)
        : total === 1
          ? t('the 1 changed file — nothing is staged', 'el único archivo cambiado — no hay nada en stage')
          : t(
              `all ${total} changed files — nothing is staged`,
              `los ${total} archivos cambiados — no hay nada en stage`
            );

  const commit = async () => {
    if (!canCommit || !root) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await window.octo.git.commitPush({
        workspacePath: root,
        specId,
        ...(({ specRoot, repoId: rid }) => ({ specRoot, repoId: rid }))(gitTarget(repoKey)),
        message: message.trim(),
        push: willPush,
        // Something ticked → commit the index as it stands. Nothing → everything.
        stageAll: staged === 0,
      });
      const hash = res.commitHash ? res.commitHash.slice(0, 7) : '';
      if (res.ok) {
        setEdited(false);
        setMessage(defaultMessage);
        setNote({
          ok: true,
          text: res.nothingToCommit
            ? t('Nothing to commit — the tree is clean.', 'Nada para commitear — el árbol está limpio.')
            : res.pushed
              ? t(`Committed ${hash} and pushed.`, `Commit ${hash} hecho y pusheado.`)
              : t(`Committed ${hash} — not pushed.`, `Commit ${hash} hecho — sin push.`),
        });
        onCommitted?.({
          commitHash: res.commitHash,
          pushed: !!res.pushed,
          nothingToCommit: !!res.nothingToCommit,
        });
      } else if (res.commitHash) {
        // The commit landed and the push did not: say both, or the user
        // retries a commit that already exists.
        setNote({
          ok: false,
          text: t(
            `Committed ${hash}, but the push failed: ${res.error ?? 'unknown error'}`,
            `Commit ${hash} hecho, pero falló el push: ${res.error ?? 'error desconocido'}`
          ),
        });
        onCommitted?.({ commitHash: res.commitHash, pushed: false, nothingToCommit: false });
      } else {
        setNote({ ok: false, text: res.error ?? t('The commit failed.', 'Falló el commit.') });
      }
    } catch (e) {
      setNote({ ok: false, text: String(e) });
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={`${id}-msg`} className="text-[11.5px] font-medium text-faint">
        {t('Commit message', 'Mensaje del commit')}
        {branch ? <span className="font-mono"> · {branch}</span> : null}
      </label>
      <textarea
        id={`${id}-msg`}
        value={message}
        onChange={(e) => {
          setMessage(e.target.value);
          setEdited(true);
        }}
        onKeyDown={(e) => {
          if (isMod(e.nativeEvent) && e.key === 'Enter') {
            e.preventDefault();
            void commit();
          }
        }}
        disabled={busy}
        rows={2}
        placeholder={t('What does this change do?', '¿Qué hace este cambio?')}
        className="w-full resize-y rounded-md bg-ink-950 ring-1 ring-ink-700 focus:ring-accent px-2.5 py-2 text-[12.5px] text-ink-50 placeholder:text-ink-600 outline-none"
      />

      <p className="text-[11.5px] text-dim leading-snug">
        {total > 0 && <span className="text-faint">{t('Will commit: ', 'Va a commitear: ')}</span>}
        {what}
      </p>

      {hasOrigin ? (
        <label className="flex items-center gap-2 text-[12px] text-ink-200">
          <input
            type="checkbox"
            checked={push}
            onChange={(e) => setPush(e.target.checked)}
            disabled={busy}
            className="shrink-0"
          />
          {t('Push after commit', 'Hacer push después del commit')}
        </label>
      ) : (
        <p className="text-[11.5px] text-faint leading-snug">
          {t(
            'No origin remote — the commit stays on this machine.',
            'No hay remote origin — el commit queda en esta máquina.'
          )}
        </p>
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void commit()}
          disabled={!canCommit}
          title={t('Commit (⌘⏎)', 'Commitear (⌘⏎)')}
          className={cn(
            'inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 h-7 rounded-md transition disabled:opacity-40 disabled:cursor-not-allowed',
            primary
              ? 'bg-accent text-accent-fg hover:opacity-90'
              : 'bg-elev text-ink-100 hover:bg-line'
          )}
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <GitCommitHorizontal size={12} />}
          {busy
            ? t('Committing…', 'Commiteando…')
            : willPush
              ? t('Commit and push', 'Commit y push')
              : t('Commit', 'Commit')}
        </button>
        <span className="text-[11px] text-faint">⌘⏎</span>
      </div>

      {note && (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={cn(
            'flex items-start gap-1.5 text-[11.5px] leading-snug',
            note.ok ? 'text-ok' : 'text-danger-text'
          )}
        >
          {note.ok ? (
            <Check size={12} className="shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={12} className="shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 break-words">{note.text}</span>
        </p>
      )}
    </div>
  );
}
