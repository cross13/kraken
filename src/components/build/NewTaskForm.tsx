import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useT } from '../../lib/i18n';
import { isMod } from '../../lib/shortcut';
import { taskLine, type NewTask, type ParsedTasksDoc } from '../../lib/tasks';

/**
 * Add a task to the plan by hand, from Build.
 *
 * A text edit, not a Claude run: the form shows the exact line it will write
 * into `tasks.md` (and into the plan's `## Tasks`), so what gets added is what
 * was read. The new task takes the next free id and lands at the end of the
 * wave chosen — or in a new wave after the last, which waits for everything
 * before it like any other.
 */
export function NewTaskForm({
  doc,
  nextId,
  agents,
  repoChoices,
  onAdd,
  onClose,
}: {
  doc: ParsedTasksDoc;
  nextId: string;
  /** installed agent names, for the optional `@agent` */
  agents: string[];
  /** the workspace's repository ids when it is made of several — then one is required */
  repoChoices: string[];
  onAdd: (task: NewTask) => Promise<string | null>;
  onClose: () => void;
}) {
  const t = useT();
  const waves = doc.waves.length ? doc.waves.map((w) => w.num) : [];
  // The first wave that still has work is where "one more thing" usually belongs.
  const openWave = doc.tasks.find((x) => !x.done)?.waveNum ?? waves[waves.length - 1];
  const [description, setDescription] = useState('');
  const [wave, setWave] = useState<number | 'new'>(openWave ?? 'new');
  const [agent, setAgent] = useState('');
  const [repo, setRepo] = useState(repoChoices.length === 1 ? repoChoices[0] : '');
  const [deps, setDeps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);

  const needsRepo = repoChoices.length > 0 && !repo;
  const ready = description.trim().length > 0 && !needsRepo && !busy;
  const task: NewTask = {
    description,
    wave,
    agent: agent || undefined,
    repo: repo || undefined,
    dependsOn: deps,
  };

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    const problem = await onAdd(task);
    setBusy(false);
    if (problem) setError(problem);
  };

  const field = 'w-full h-8 px-2 rounded-md bg-bg text-[12.5px] text-ink-50 outline-none focus:ring-1 focus:ring-accent';
  const label = 'block text-[11px] uppercase tracking-wider text-faint mb-1';

  return (
    <aside
      aria-label={t('New task', 'Nueva tarea')}
      className="h-full overflow-y-auto rounded-xl bg-card p-3.5 space-y-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
        if (e.key === 'Enter' && isMod(e.nativeEvent)) void submit();
      }}
    >
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[13px] font-semibold text-ink-50">
          {t('New task', 'Nueva tarea')} <span className="font-mono font-normal text-dim">{nextId}</span>
        </h3>
        <button
          onClick={onClose}
          aria-label={t('Close', 'Cerrar')}
          className="h-6 w-6 grid place-items-center rounded text-faint hover:text-ink-50"
        >
          <X size={13} />
        </button>
      </div>

      <div>
        <label className={label} htmlFor="new-task-text">
          {t('What has to be done', 'Qué hay que hacer')}
        </label>
        <textarea
          id="new-task-text"
          ref={box}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder={t(
            'One outcome, concrete enough to check — cite the criterion it serves (AC-2) if there is one.',
            'Un resultado, lo bastante concreto para comprobarlo — citá el criterio al que sirve (AC-2) si lo hay.'
          )}
          className="w-full px-2 py-1.5 rounded-md bg-bg text-[12.5px] leading-snug text-ink-50 outline-none focus:ring-1 focus:ring-accent resize-y"
        />
      </div>

      <div>
        <label className={label} htmlFor="new-task-wave">
          Wave
        </label>
        <select
          id="new-task-wave"
          value={String(wave)}
          onChange={(e) => setWave(e.target.value === 'new' ? 'new' : Number(e.target.value))}
          className={field}
        >
          {waves.map((n) => (
            <option key={n} value={n}>
              Wave {n}
            </option>
          ))}
          <option value="new">{t('A new wave, after the last', 'Una wave nueva, después de la última')}</option>
        </select>
      </div>

      {repoChoices.length > 0 && (
        <div>
          <span className={label}>{t('Repository', 'Repositorio')}</span>
          <div role="radiogroup" aria-label={t('Repository', 'Repositorio')} className="flex flex-wrap gap-1.5">
            {repoChoices.map((id) => (
              <button
                key={id}
                role="radio"
                aria-checked={repo === id}
                onClick={() => setRepo(id)}
                className={
                  repo === id
                    ? 'h-7 px-2.5 rounded-md bg-ink-50 text-ink-950 font-mono text-[12px]'
                    : 'h-7 px-2.5 rounded-md bg-elev text-ink-100 hover:bg-line font-mono text-[12px]'
                }
              >
                {id}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className={label} htmlFor="new-task-agent">
          Agent
        </label>
        <select id="new-task-agent" value={agent} onChange={(e) => setAgent(e.target.value)} className={field}>
          <option value="">{t('Let routing pick', 'Que elija el routing')}</option>
          {agents.map((a) => (
            <option key={a} value={a}>
              @{a}
            </option>
          ))}
        </select>
      </div>

      {doc.tasks.length > 0 && (
        <div>
          <span className={label}>{t('Waits for', 'Espera a')}</span>
          <div className="flex flex-wrap gap-1">
            {doc.tasks.map((x) => {
              const on = deps.includes(x.id);
              return (
                <button
                  key={x.id}
                  aria-pressed={on}
                  title={x.description}
                  onClick={() => setDeps((d) => (on ? d.filter((i) => i !== x.id) : [...d, x.id]))}
                  className={
                    on
                      ? 'h-6 px-2 rounded bg-ink-50 text-ink-950 font-mono text-[11.5px]'
                      : 'h-6 px-2 rounded bg-elev text-dim hover:text-ink-50 font-mono text-[11.5px]'
                  }
                >
                  {x.id}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-faint">
            {t(
              'A task already waits for every wave before its own. Pick ids only for something more specific.',
              'Una tarea ya espera a todas las waves anteriores a la suya. Elegí ids solo para algo más específico.'
            )}
          </p>
        </div>
      )}

      <div>
        <span className={label}>{t('Will be written to tasks.md and the plan', 'Se va a escribir en tasks.md y en el plan')}</span>
        <pre className="m-0 px-2 py-1.5 rounded-md bg-bg font-mono text-[11.5px] leading-snug text-ink-200 whitespace-pre-wrap break-words">
          {taskLine(nextId, { ...task, description: description || '…' })}
        </pre>
      </div>

      {error && (
        <p role="alert" className="text-[12px] text-bad">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={() => void submit()}
          disabled={!ready}
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[12px] px-3.5 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 disabled:opacity-40 transition"
        >
          <Plus size={12} /> {t('Add task', 'Agregar tarea')}
        </button>
        <span className="text-[11.5px] text-faint">
          {needsRepo
            ? t('Pick the repository it works in.', 'Elegí el repositorio en el que trabaja.')
            : t('It is not started — run it when you want.', 'No se arranca — correla cuando quieras.')}
        </span>
      </div>
    </aside>
  );
}
