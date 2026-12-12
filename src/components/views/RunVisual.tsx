import { useEffect, useMemo, useRef, useState } from 'react';
import { Square } from 'lucide-react';
import { OctoMark } from '../OctoMark';
import type { MascotState } from '../wide/OctoMascot';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { useRunFeed, type FeedStep, type StepVerb } from '../../lib/runFeed';
import { clock, phaseOf, useTick } from './DraftActivity';
import type { SpecDocFile } from '../../lib/agentRouter';

/** How long the finished state stays in the panel before it folds away. */
const DONE_HOLD_MS = 10_000;

/**
 * **What Claude is doing in this step, drawn** — the top of the Claude panel
 * while a run writes this document, and for a few seconds after it ends.
 *
 * Three pictures, each from something real in the run (nothing here is
 * decoration, so nothing moves unless the run did something):
 *
 * - **Mochi** says what it is doing *now*: the visor scans while it reads or
 *   writes, it glances sideways while it thinks, ^ ^ when it is done; the line
 *   beside it is the current tool call.
 * - **The constellation** is where it has been: one dot per file it touched,
 *   in the order it touched them — hollow for a read, square for a search,
 *   filled for a write — joined by the path it took. The newest one pops.
 * - **The minimap** is how far the document has come: its sections as bars,
 *   re-read from disk each time the run writes this file, dark where the run
 *   changed them and pulsing where it wrote last.
 *
 * Everything reads the run's chat message (`useRunFeed`), so a panel opened
 * halfway through a draft started from Home still has the whole path.
 */
export function RunVisual({
  root,
  specId,
  file,
  fileName,
  requestId,
  startedAt,
  finished,
  baseline,
  onStop,
}: {
  root: string;
  specId: string;
  file: SpecDocFile;
  fileName: string;
  requestId: string;
  startedAt?: number;
  /** set once the run has ended */
  finished?: { status: 'done' | 'error' | 'cancelled'; endedAt: number } | null;
  /** the document as it was when the run started */
  baseline: string;
  onStop?: () => void;
}) {
  const t = useT();
  const feed = useRunFeed(requestId, 400);
  const now = useTick(1000);

  // ---- The document as the run leaves it: re-read on every write to it ----
  const writes = useMemo(
    () => feed.steps.filter((s) => s.kind === 'tool' && s.verb === 'write' && s.target?.endsWith(fileName)).length,
    [feed.steps, fileName]
  );
  const [doc, setDoc] = useState<{ text: string; prev: string } | null>(null);
  useEffect(() => {
    if (!writes && !finished) return;
    if (finished && Date.now() - finished.endedAt > DONE_HOLD_MS) return;
    let live = true;
    window.octo.specs
      .read(root, specId)
      .then((res) => {
        if (!live) return;
        const text = res?.files?.[file] ?? '';
        setDoc((d) => (d && d.text === text ? d : { text, prev: d?.text ?? baseline }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [writes, finished, root, specId, file, baseline]);

  if (finished && now - finished.endedAt > DONE_HOLD_MS) return null;

  const thinking = !feed.current || feed.steps[feed.steps.length - 1]?.kind === 'thinking';
  const state: MascotState = finished
    ? finished.status === 'done'
      ? 'done'
      : finished.status === 'error'
        ? 'fail'
        : 'sleep'
    : thinking
      ? 'think'
      : 'work';
  const phase = finished
    ? finished.status === 'done'
      ? t(`${fileName} is written`, `${fileName} quedó escrito`)
      : finished.status === 'error'
        ? t('The run failed', 'La corrida falló')
        : t('Stopped', 'Detenido')
    : phaseOf(t, feed.current, fileName, feed.steps.length > 0);
  const line = finished
    ? finished.status === 'done'
      ? t('Read it and approve it when it is right.', 'Leelo y aprobalo cuando esté bien.')
      : t('What it wrote so far stays; Versions has the one before.', 'Lo que escribió queda; Versiones tiene la anterior.')
    : feed.current?.text ?? t('Reading what it was given…', 'Leyendo lo que le pasaron…');
  const elapsed = clock((finished?.endedAt ?? now) - (startedAt ?? now));

  return (
    <div className="mx-3 mb-2 rounded-xl bg-bg ring-1 ring-inset ring-ink-50/[0.06] overflow-hidden" aria-live="polite">
      <div className="flex items-center gap-2.5 px-3 pt-2.5 pb-2">
        <OctoMark state={state} detail="simple" animated className="w-11" />
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-semibold text-ink-50 truncate">{phase}</div>
          <div className="text-[11px] text-faint font-mono truncate" title={line}>
            {line}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-[10.5px] font-mono text-faint tabular-nums">{elapsed}</span>
          {!finished && onStop && (
            <button
              type="button"
              onClick={onStop}
              title={t('Stop this run', 'Detener esta corrida')}
              className="flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded bg-elev text-ink-200 hover:bg-line"
            >
              <Square size={8} className="fill-current" /> {t('Stop', 'Detener')}
            </button>
          )}
        </div>
      </div>
      <Constellation steps={feed.steps} counts={feed.counts} fileName={fileName} done={!!finished} />
      <Minimap baseline={baseline} doc={doc} wrote={writes > 0} done={!!finished} />
    </div>
  );
}

// ---------------------------------------------------------------- constellation

const BOX_W = 276;
const BOX_H = 104;
const PAD = 12;
const MAX_NODES = 18;

interface CNode {
  key: string;
  verb: StepVerb;
  x: number;
  y: number;
  label: string;
}

/** A stable pseudo-random number in [0, 1) from a string — the same file lands in the same place. */
function hash01(s: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

function baseName(p: string): string {
  const s = p.replace(/[`"']/g, '').split(/[\s:]/)[0];
  return s.split('/').filter(Boolean).pop() ?? s;
}

/**
 * Lay out the files the run touched, in the order it touched them. A file keeps
 * its place for the whole run (seeded by its name, nudged off its neighbours),
 * and the document being written sits in the bottom-right corner, where the
 * path ends up.
 */
function layout(steps: FeedStep[], fileName: string): { nodes: CNode[]; path: string[] } {
  const order: { key: string; verb: StepVerb }[] = [];
  const path: string[] = [];
  for (const s of steps) {
    if (s.kind !== 'tool' || !s.target) continue;
    const verb = s.verb ?? 'other';
    if (verb === 'run' || verb === 'web' || verb === 'other') continue;
    const key = verb === 'search' ? `?${s.target}` : baseName(s.target);
    if (!key) continue;
    if (!order.some((o) => o.key === key)) order.push({ key, verb });
    else if (verb === 'write') order.find((o) => o.key === key)!.verb = 'write';
    if (path[path.length - 1] !== key) path.push(key);
  }
  const kept = order.slice(-MAX_NODES);
  const nodes: CNode[] = [];
  for (const o of kept) {
    const isDoc = o.key === fileName;
    let x = BOX_W - PAD - 10;
    let y = BOX_H - PAD - 6;
    if (!isDoc) {
      for (let attempt = 0; attempt < 24; attempt++) {
        x = PAD + hash01(o.key, attempt * 2) * (BOX_W - 2 * PAD - 24);
        y = PAD + hash01(o.key, attempt * 2 + 1) * (BOX_H - 2 * PAD - 8);
        if (nodes.every((n) => Math.hypot(n.x - x, n.y - y) > 26)) break;
      }
    }
    const label = o.verb === 'search' ? o.key.slice(1).replace(/^"|"$/g, '') : o.key;
    nodes.push({ key: o.key, verb: o.verb, x, y, label });
  }
  const keptKeys = new Set(nodes.map((n) => n.key));
  return { nodes, path: path.filter((k) => keptKeys.has(k)) };
}

function Constellation({
  steps,
  counts,
  fileName,
  done,
}: {
  steps: FeedStep[];
  counts: Record<StepVerb, number>;
  fileName: string;
  done: boolean;
}) {
  const t = useT();
  const { nodes, path } = useMemo(() => layout(steps, fileName), [steps, fileName]);
  const at = new Map(nodes.map((n) => [n.key, n]));
  const pts = path.map((k) => at.get(k)!).map((n) => `${n.x},${n.y}`);
  const latest = done ? null : path[path.length - 1];
  const head = !done && pts.length >= 2 ? pts.slice(-2).join(' ') : '';
  const latestNode = latest ? at.get(latest) : undefined;
  const summary = [
    t(`read ${counts.read}`, `leyó ${counts.read}`),
    t(`searched ${counts.search}`, `buscó ${counts.search}`),
    t(`wrote ${counts.write}`, `escribió ${counts.write}`),
  ].join(' · ');

  return (
    <div className="px-3">
      <div
        className="relative rounded-lg bg-ink-950/60 ring-1 ring-inset ring-ink-50/[0.05] overflow-hidden"
        style={{ height: BOX_H }}
      >
        {nodes.length === 0 ? (
          <div className="absolute inset-0 grid place-items-center text-[11px] text-faint">
            {done ? t('It touched no file.', 'No tocó ningún archivo.') : t('No file touched yet.', 'Todavía no tocó ningún archivo.')}
          </div>
        ) : (
          <>
            <svg
              className="absolute inset-0 w-full h-full"
              viewBox={`0 0 ${BOX_W} ${BOX_H}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polyline points={pts.join(' ')} fill="none" className="stroke-line" strokeWidth={1.2} strokeLinejoin="round" />
              {head && (
                <polyline
                  points={head}
                  fill="none"
                  className="k-cn-head stroke-ink-200"
                  strokeWidth={1.4}
                  strokeDasharray="3 5"
                />
              )}
            </svg>
            {nodes.map((n) => {
              const size = n.key === fileName ? 13 : n.verb === 'write' ? 10 : 8;
              return (
                <span
                  key={n.key}
                  title={n.label}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2 transition-colors',
                    n.verb === 'search' ? 'rounded-[2px]' : 'rounded-full',
                    n.verb === 'write'
                      ? 'bg-ink-50'
                      : n.verb === 'search'
                        ? 'bg-bg ring-[1.5px] ring-inset ring-ink-400'
                        : 'bg-bg ring-[1.5px] ring-inset ring-ink-100',
                    n.key === latest && 'k-cn-new'
                  )}
                  style={{
                    left: `${(n.x / BOX_W) * 100}%`,
                    top: `${(n.y / BOX_H) * 100}%`,
                    width: size,
                    height: size,
                  }}
                />
              );
            })}
            {latestNode && (
              <span
                className="absolute -translate-x-1/2 text-[9.5px] font-mono text-ink-100 whitespace-nowrap pointer-events-none"
                style={{
                  left: `${Math.min(80, Math.max(20, (latestNode.x / BOX_W) * 100))}%`,
                  top: `calc(${(latestNode.y / BOX_H) * 100}% + 8px)`,
                }}
              >
                {latestNode.label.length > 28 ? `${latestNode.label.slice(0, 27)}…` : latestNode.label}
              </span>
            )}
          </>
        )}
      </div>
      <div className="pt-1 text-[10.5px] font-mono text-faint">{summary}</div>
    </div>
  );
}

// ---------------------------------------------------------------- minimap

interface Section {
  title: string;
  lines: number;
  body: string;
}

function sectionsOf(md: string): Section[] {
  const out: Section[] = [];
  let cur: Section | null = null;
  for (const raw of md.split('\n')) {
    const h = raw.match(/^#{1,3}\s+(.+?)\s*$/);
    if (h) {
      cur = { title: h[1].replace(/[*_`]/g, ''), lines: 0, body: '' };
      out.push(cur);
      continue;
    }
    if (!cur) {
      if (!raw.trim()) continue;
      cur = { title: '—', lines: 0, body: '' };
      out.push(cur);
    }
    if (raw.trim()) cur.lines += 1;
    cur.body += `${raw}\n`;
  }
  return out;
}

const MAX_BARS = 8;

function Minimap({
  baseline,
  doc,
  wrote,
  done,
}: {
  baseline: string;
  doc: { text: string; prev: string } | null;
  wrote: boolean;
  done: boolean;
}) {
  const t = useT();
  const before = useMemo(() => new Map(sectionsOf(baseline).map((s) => [s.title, s.body])), [baseline]);
  const now = useMemo(() => sectionsOf(doc?.text ?? baseline), [doc?.text, baseline]);
  const prev = useMemo(() => new Map(sectionsOf(doc?.prev ?? baseline).map((s) => [s.title, s.body])), [doc?.prev, baseline]);

  // The section the last write touched: the last one whose text moved since the previous read.
  const lastTouched = doc && !done ? [...now].reverse().find((s) => prev.get(s.title) !== s.body)?.title : undefined;
  const rows = now.slice(0, MAX_BARS);
  const max = Math.max(6, ...rows.map((s) => s.lines));
  const changed = now.filter((s) => before.get(s.title) !== s.body).length;

  return (
    <div className="px-3 pt-2 pb-3">
      {rows.length === 0 ? (
        <div className="flex flex-col gap-1.5" aria-hidden="true">
          {[70, 45, 85, 55].map((w) => (
            <div key={w} className="h-1 rounded-full bg-ink-50/[0.06]" style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((s) => {
            const touched = before.get(s.title) !== s.body;
            const current = s.title === lastTouched;
            return (
              <li key={s.title} className="flex items-center gap-2">
                <span
                  className={cn(
                    'w-[104px] shrink-0 truncate text-[10.5px] font-mono',
                    current ? 'text-ink-50 font-semibold' : touched ? 'text-ink-200' : 'text-ink-600'
                  )}
                  title={s.title}
                >
                  {s.title}
                </span>
                <span className="flex-1 h-1 rounded-full bg-ink-50/[0.06] overflow-hidden">
                  <span
                    className={cn(
                      'block h-full rounded-full transition-[width] duration-500',
                      current ? 'bg-ink-50 k-mm-cur' : touched ? 'bg-ink-300' : 'bg-ink-600/60'
                    )}
                    style={{ width: `${Math.max(8, Math.round((Math.min(s.lines, max) / max) * 100))}%` }}
                  />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="pt-1.5 text-[10.5px] font-mono text-faint">
        {!wrote && !done
          ? t('Nothing written yet — it is still reading.', 'Todavía no escribió — sigue leyendo.')
          : t(
              `${changed} of ${now.length} sections changed`,
              `${changed} de ${now.length} secciones cambiaron`
            )}
      </div>
    </div>
  );
}
