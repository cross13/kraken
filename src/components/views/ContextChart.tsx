import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useT } from '../../lib/i18n';
import { cn } from '../../lib/cn';
import type { RunRow } from '../../../electron/shared/types';

/** Used when the backend did not say how big the model's window is. */
const DEFAULT_WINDOW = 200_000;
/** Past this share of the window a run is close enough to compaction to say so. */
const TIGHT = 0.75;

export const fmtTokens = (n: number | null | undefined): string => {
  if (n == null) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
};

export const fmtCost = (usd: number | null | undefined): string =>
  usd == null ? '—' : usd < 0.01 ? '<$0.01' : `$${usd.toFixed(2)}`;

/** The next round number at or above `n`: 12 900 → 15 000, 61 000 → 75 000. */
function niceCeil(n: number): number {
  const mag = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10]) if (step * mag >= n) return step * mag;
  return 10 * mag;
}

/** `T2` before `T10`: task ids sort by their number, not as text. */
const taskOrder = (a: string, b: string) =>
  (parseInt(a.replace(/\D+/g, ''), 10) || 0) - (parseInt(b.replace(/\D+/g, ''), 10) || 0) ||
  a.localeCompare(b);

/**
 * How much of the model's context window each task used — one bar per task,
 * the largest prompt its last run handed the model, on a shared scale that
 * ends at the window. A task that fills its window is a task whose prompt (or
 * whose reading) should be cut; this is where that shows.
 *
 * One series, so one ink and no legend. The warning past 75% is an icon and
 * a word, never colour alone.
 */
export function ContextChart({ runs, onOpen }: { runs: RunRow[]; onOpen: (runId: string) => void }) {
  const t = useT();

  const rows = useMemo(() => {
    // `runs` arrives newest first: the first run seen for a task is its latest.
    const latest = new Map<string, RunRow>();
    for (const r of runs) {
      if (!r.task_id || r.context_tokens == null || r.context_tokens <= 0) continue;
      if (!latest.has(r.task_id)) latest.set(r.task_id, r);
    }
    return [...latest.entries()].sort(([a], [b]) => taskOrder(a, b)).map(([id, r]) => ({ id, r }));
  }, [runs]);

  const totals = useMemo(() => {
    const measured = runs.filter((r) => r.input_tokens != null || r.cost_usd != null);
    const sum = (f: (r: RunRow) => number | null) => measured.reduce((n, r) => n + (f(r) ?? 0), 0);
    return {
      runs: measured.length,
      input: sum((r) => (r.input_tokens ?? 0) + (r.cache_read_tokens ?? 0) + (r.cache_write_tokens ?? 0)),
      cached: sum((r) => r.cache_read_tokens),
      output: sum((r) => r.output_tokens),
      cost: sum((r) => r.cost_usd),
    };
  }, [runs]);

  if (rows.length === 0)
    return (
      <p className="m-0 text-[12.5px] text-faint leading-relaxed">
        {totals.runs === 0
          ? t(
              'Nothing measured yet. Usage is recorded from now on: run a task and its bar appears here.',
              'Todavía no hay nada medido. El uso se registra de ahora en más: corré una tarea y su barra aparece acá.'
            )
          : t('No task run has been measured for this spec yet.', 'Todavía no se midió ningún run de tarea de este spec.')}
      </p>
    );

  const window = Math.max(DEFAULT_WINDOW, ...rows.map(({ r }) => r.context_window ?? 0));
  const peak = Math.max(...rows.map(({ r }) => r.context_tokens ?? 0));
  // The axis ends at the window once any task uses a real share of it. Below
  // that — a 1M window and 11k tasks — bars drawn against the window would all
  // be one pixel, so the axis ends just past the largest task and the share of
  // the window stays in the label, where it is still exact.
  const toWindow = peak / window >= 0.25;
  const axis = toWindow ? window : niceCeil(peak * 1.15);
  const ticks = [0.25, 0.5, 0.75];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-dim">
        <span>
          <b className="font-semibold text-ink-50">{fmtTokens(totals.input)}</b>{' '}
          {t('tokens in', 'tokens de entrada')}
          {totals.input > 0 && (
            <span className="text-faint">
              {' '}
              · {Math.round((totals.cached / totals.input) * 100)}% {t('from cache', 'desde caché')}
            </span>
          )}
        </span>
        <span>
          <b className="font-semibold text-ink-50">{fmtTokens(totals.output)}</b> {t('tokens out', 'tokens de salida')}
        </span>
        <span>
          <b className="font-semibold text-ink-50">{fmtCost(totals.cost)}</b>{' '}
          {t(`over ${totals.runs} measured runs`, `en ${totals.runs} runs medidos`)}
        </span>
      </div>

      <div
        role="table"
        aria-label={t('Context used per task', 'Contexto usado por tarea')}
        className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-[3px]"
      >
        {rows.map(({ id, r }) => {
          const used = r.context_tokens ?? 0;
          const share = Math.min(1, used / window);
          const tight = share >= TIGHT;
          const detail = `${id} · ${used.toLocaleString()} / ${window.toLocaleString()} tokens (${Math.round(share * 100)}%) · ${r.num_turns ?? '—'} ${t('turns', 'turnos')} · ${fmtCost(r.cost_usd)}`;
          return (
            <button
              key={id}
              role="row"
              type="button"
              title={detail}
              onClick={() => onOpen(r.id)}
              className="group contents text-left"
            >
              <span role="cell" className="font-mono text-[11.5px] text-dim group-hover:text-ink-50 py-1">
                {id}
              </span>
              <span role="cell" className="relative h-[14px] rounded-[4px] bg-elev/60 group-hover:bg-elev">
                {ticks.map((x) => (
                  <i key={x} aria-hidden className="absolute top-0 bottom-0 w-px bg-ink-950/70" style={{ left: `${x * 100}%` }} />
                ))}
                <i
                  aria-hidden
                  className="absolute left-0 top-0 bottom-0 rounded-[4px] bg-ink-300 group-hover:bg-ink-50 transition-colors"
                  style={{ width: `${Math.max(Math.min(1, used / axis) * 100, 0.6)}%` }}
                />
              </span>
              <span
                role="cell"
                className={cn(
                  'flex items-center justify-end gap-1.5 text-[11.5px] tabular-nums whitespace-nowrap',
                  'text-dim group-hover:text-ink-50'
                )}
              >
                {tight && (
                  <span className="flex items-center gap-1 text-warn">
                    <AlertTriangle size={11} /> {t('nearly full', 'casi lleno')}
                  </span>
                )}
                {fmtTokens(used)} · {share < 0.01 ? '<1' : Math.round(share * 100)}%
              </span>
            </button>
          );
        })}
        <span />
        <span className="relative h-4 text-[10px] text-faint">
          <span className="absolute left-0">0</span>
          {ticks.map((x) => (
            <span key={x} className="absolute -translate-x-1/2" style={{ left: `${x * 100}%` }}>
              {fmtTokens(axis * x)}
            </span>
          ))}
          <span className="absolute right-0">{fmtTokens(axis)}</span>
        </span>
        <span />
      </div>
      <p className="m-0 mt-2 text-[11.5px] text-faint leading-snug">
        {t(
          'Each bar is the largest prompt the task’s last run handed the model; the percentage is its share of that model’s context window',
          'Cada barra es el prompt más grande que el último run de la tarea le pasó al modelo; el porcentaje es su parte de la ventana de contexto de ese modelo'
        )}{' '}
        ({fmtTokens(window)}).{' '}
        {toWindow
          ? t('The axis ends at the window.', 'El eje termina en la ventana.')
          : t(
              'The axis is zoomed to the largest task — nothing here is near the window.',
              'El eje está ampliado a la tarea más grande — nada acá se acerca a la ventana.'
            )}{' '}
        {t('Click a bar to open the run.', 'Hacé clic en una barra para abrir el run.')}
      </p>
    </div>
  );
}
