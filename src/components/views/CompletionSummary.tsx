import { useModels } from '../../stores/models';
import { useEffect, useState, useCallback, useRef } from 'react';
import { FilePlus2, FilePen, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useOrchestrator } from '../../stores/orchestrator';
import { Markdown } from '../Markdown';
import { OctoLoader } from '../OctoLoader';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import type { SpecMeta, SpecFileChange } from '../../../electron/shared/types';

/**
 * The aside beside Ship's steps: a brief, AI-generated description of the
 * completed work — persisted to `<spec>/summary.md`, and what the commit
 * message and the PR body start from — over the files changed across the
 * spec's runs (captured in run_files). It carries no headline of its own; the
 * screen it sits in says once that the tasks are complete.
 */
export function CompletionSummary({
  meta,
  specRel,
  auto = false,
  onSummary,
}: {
  meta: SpecMeta;
  specRel: string;
  /** generate the summary automatically on arrival when none exists yet */
  auto?: boolean;
  /** reports the current summary text (loaded or generated) to the parent */
  onSummary?: (text: string) => void;
}) {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const startRun = useOrchestrator((s) => s.startRun);
  const finishRun = useOrchestrator((s) => s.finishRun);

  const [files, setFiles] = useState<SpecFileChange[]>([]);
  const [summary, setSummaryRaw] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const autoFiredRef = useRef(false);

  const setSummary = (text: string) => {
    setSummaryRaw(text);
    onSummary?.(text);
  };

  const summaryPath = `${meta.path}/summary.md`;

  const loadFiles = useCallback(() => {
    window.octo.history
      .listSpecFiles({ workspacePath: root ?? null, specId: meta.id })
      .then(setFiles)
      .catch(() => setFiles([]));
  }, [root, meta.id]);

  useEffect(() => {
    loadFiles();
    let alive = true;
    window.octo.fs
      .read(summaryPath)
      .then((t) => {
        if (!alive) return;
        setSummary(t ?? '');
        setLoaded(true);
      })
      .catch(() => {
        if (!alive) return;
        setSummary('');
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [loadFiles, summaryPath]);

  // The automatic payoff: arriving on Ship with no saved summary generates one
  // immediately — no opt-in click.
  useEffect(() => {
    if (!auto || !loaded || autoFiredRef.current) return;
    if (summary.trim() || summarizing) return;
    autoFiredRef.current = true;
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, loaded]);

  const generate = () => {
    if (!root || summarizing) return;
    setSummarizing(true);
    setSummary('');
    const requestId = crypto.randomUUID();
    let acc = '';

    startRun({
      requestId,
      agent: null,
      source: 'summary:completion',
      kind: 'spec',
      title: `Summarize changes · ${meta.name}`,
      specId: meta.id,
      startedAt: Date.now(),
      status: 'running',
    });

    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      // Only the answer is the summary: tool calls and thinking arrive on the
      // same stream and used to be written into summary.md with it.
      if (ev.type === 'delta' && ev.text && (ev.channel ?? 'text') === 'text') {
        acc += ev.text;
        setSummary(acc);
      }
      if (ev.type === 'done') {
        off();
        finishRun(requestId, 'done');
        setSummarizing(false);
        if (acc.trim()) void window.octo.fs.write(summaryPath, acc);
      }
      if (ev.type === 'error') {
        off();
        finishRun(requestId, 'error');
        setSummarizing(false);
      }
    });

    const fileList = files.length
      ? files.map((f) => `- ${f.path} (${f.ops ?? 'edit'})`).join('\n')
      : '(no file changes were recorded — inspect `git diff` instead)';
    const reqLabel = meta.kind === 'feature' ? 'requirements.md' : 'bugfix.md';
    const system = `You write concise completion summaries (like a PR description) for a finished spec. Output GitHub-flavored markdown only — no preamble — and do not edit any files.`;
    const userText = `All tasks for the spec "${meta.name}" are complete. Write a short, human-readable recap of what was built.

Use this structure:
- **Overview** — 1–2 sentences on what changed and why.
- **Changes** — a few bullets grouping the work by area.
- **Files** — for each changed file below, one line: \`path\` — what changed and why.

To ground it, read \`${specRel}/${reqLabel}\` and \`${specRel}/plan.md\`, and inspect the changed files (and \`git diff\` if available). Be concise and factual — do not invent changes.

Files changed in this spec (${files.length}):
${fileList}`;

    window.octo.claude.stream({
      requestId,
      // a short one-shot write: the light model is enough for it
      model: useModels.getState().modelFor('light'),
      system,
      messages: [{ role: 'user', content: userText }],
      cwd: root,
      source: 'summary:completion',
      specId: meta.id,
      kind: 'spec',
    });
  };

  return (
    <section aria-label={t('Summary', 'Resumen')} className="rounded-xl bg-card p-4 space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">
          {t('Summary', 'Resumen')}
        </h3>
        <span className="text-[11px] text-faint">summary.md</span>
        <button
          type="button"
          onClick={generate}
          disabled={summarizing}
          title={t(
            'Claude writes a brief description of the completed work',
            'Claude escribe una descripción breve del trabajo terminado'
          )}
          className="ml-auto text-[11.5px] flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-elev text-ink-100 hover:bg-line transition disabled:opacity-50"
        >
          {summarizing ? (
            <Loader2 size={11} className="animate-spin" />
          ) : summary ? (
            <RefreshCw size={11} />
          ) : (
            <Sparkles size={11} />
          )}
          {summary ? t('Regenerate', 'Regenerar') : t('Generate summary', 'Generar resumen')}
        </button>
      </div>

      {summary ? (
        <Markdown
          source={summary}
          className={cn(
            'text-[12px] leading-relaxed max-h-[46vh] overflow-y-auto pr-1',
            summarizing && 'opacity-80'
          )}
        />
      ) : summarizing ? (
        <OctoLoader size="sm" label={t('Generating summary…', 'Generando el resumen…')} className="py-4" />
      ) : (
        <p className="text-[11.5px] text-dim leading-relaxed">
          {t(
            'No summary yet. Generate one for a brief description of everything that changed — the commit message and the PR start from it.',
            'Todavía no hay resumen. Generá uno para tener una descripción breve de todo lo que cambió — el mensaje del commit y el PR parten de ahí.'
          )}
        </p>
      )}

      <div>
        <h4 className="text-[10px] uppercase tracking-wider text-ink-500 font-semibold mb-1.5">
          {files.length === 1
            ? t('1 file written by this spec', '1 archivo escrito por este spec')
            : t(
                `${files.length} files written by this spec`,
                `${files.length} archivos escritos por este spec`
              )}
        </h4>
        {files.length === 0 ? (
          <p className="text-[11px] text-ink-500 leading-relaxed">
            {t(
              "No file changes were recorded for this spec (CLI runs capture Write/Edit; API runs don't). A summary can still be generated from the spec and git diff.",
              'No se registraron cambios de archivos para este spec (los runs por CLI capturan Write/Edit; los de API no). Igual se puede generar un resumen a partir del spec y de git diff.'
            )}
          </p>
        ) : (
          <div className="space-y-0.5 max-h-48 overflow-y-auto pr-1">
            {files.map((f) => {
              const created = (f.ops ?? '').includes('write');
              const tasks = (f.task_ids ?? '')
                .split(',')
                .map((id) => id.trim())
                .filter(Boolean);
              return (
                <div
                  key={f.path}
                  className="flex items-center gap-2 text-[11px] text-ink-200 rounded px-1.5 py-1 hover:bg-ink-800/40"
                  title={f.path}
                >
                  {created ? (
                    <FilePlus2 size={12} className="text-good shrink-0" />
                  ) : (
                    <FilePen size={12} className="text-dim shrink-0" />
                  )}
                  <span className="font-mono truncate">{f.path}</span>
                  <span className="ml-auto flex items-center gap-1 shrink-0">
                    {tasks.map((id) => (
                      <span
                        key={id}
                        className="text-[9px] font-mono px-1 py-0.5 rounded bg-ink-800 text-ink-400"
                      >
                        {id}
                      </span>
                    ))}
                    {f.count > 1 && <span className="text-[9px] text-ink-500">×{f.count}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
