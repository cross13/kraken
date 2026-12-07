import { useMemo } from 'react';
import { CheckCircle2, Circle, CheckSquare, Square, FileText } from 'lucide-react';
import { parseSpecDoc, highlightEars, type SpecSection } from '../../lib/specSections';
import { Markdown } from '../Markdown';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';

/**
 * What stands above the editor of a document nothing has been written in yet.
 *
 * Specs start empty, so this card carries the first impression: it shows the
 * material a draft would be written from (the brief typed on Home, or the
 * ticket) and names the one button that spends a run — instead of leaving the
 * screen at a bare "Start writing…".
 */
export function EmptyDocCard({
  source,
  draftLabel,
  from,
}: {
  /** what a draft would be grounded in, when the spec carries it */
  source?: { label: string; text: string } | null;
  /** the gate bar's primary button, named so the two can be matched by eye */
  draftLabel: string;
  /** what the draft is written from when there is no `source` to show */
  from?: string;
}) {
  const t = useT();
  return (
    <div className="shrink-0 px-6 pt-4">
      <div className="rounded-xl bg-card ring-1 ring-inset ring-ink-50/[0.06] p-4 flex items-start gap-3">
        <div className="w-8 h-8 grid place-items-center rounded-lg bg-accent/12 text-accent shrink-0">
          <FileText size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold text-ink-50 mb-0.5">
            {t('Ready to draft', 'Listo para redactar')}
          </h3>
          <p className="text-[12.5px] text-dim leading-relaxed">
            {t('This document is empty.', 'Este documento está vacío.')}{' '}
            <b className="text-ink-100">{draftLabel}</b>{' '}
            {source
              ? t(
                  'at the bottom starts one Claude run that writes it from the text below. Or just type it yourself underneath.',
                  'abajo inicia una corrida de Claude que lo escribe a partir del texto de acá abajo. O escribilo vos directamente debajo.'
                )
              : `${t('at the bottom starts one Claude run that writes it', 'abajo inicia una corrida de Claude que lo escribe')}${
                  from ? ` ${from}` : ''
                }. ${t('Or just type it yourself underneath.', 'O escribilo vos directamente debajo.')}`}
          </p>
          {source && (
            <div className="mt-2.5">
              <div className="text-[10px] uppercase tracking-[0.07em] text-ink-500 font-semibold mb-1">
                {source.label}
              </div>
              <pre className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-dim font-sans max-h-[22vh] overflow-y-auto">
                {source.text}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The rendered reading view of a spec document — the markdown as structured
 * section cards (one per H2), with EARS acceptance criteria and checkbox lists
 * shown as clean checklists. It is what the non-Edit mode shows for a document
 * that has no criteria to review yet.
 *
 * The cards flow into a **auto-fitting grid** rather than one narrow column:
 * the window is wide, and a spec is a set of sections to scan, not a novel to
 * read top to bottom. Each card keeps its own comfortable measure, and wide
 * displays get two or three of them side by side instead of empty gutters.
 */
export function SpecDocument({ md, onEdit }: { md: string; onEdit?: () => void }) {
  const doc = useMemo(() => parseSpecDoc(md), [md]);
  const t = useT();

  return (
    <div
      className="h-full overflow-y-auto"
      onDoubleClick={onEdit}
      title={onEdit ? t('Double-click to edit  (⌘E)', 'Doble clic para editar  (⌘E)') : undefined}
    >
      <div className="k-wide py-8">
        {doc.title && (
          <h1 className="font-display text-[30px] font-bold text-ink-50 leading-tight mb-5">
            {doc.title}
          </h1>
        )}
        <div className="k-cards items-start" style={{ ['--k-card' as string]: '540px' }}>
          {doc.sections.map((s, i) => (
            <SectionCard key={s.id} section={s} index={i + 1} />
          ))}
        </div>
      </div>
    </div>
  );
}

function SectionCard({ section, index }: { section: SpecSection; index: number }) {
  const t = useT();
  return (
    <section className="rounded-2xl bg-card p-6 md:p-7">
      <div className="flex items-center gap-3 mb-4">
        <span className="font-mono text-[12px] text-faint tabular-nums">
          {String(index).padStart(2, '0')}
        </span>
        <h2 className="font-display text-[18px] font-semibold text-ink-50 flex-1 min-w-0">
          {section.title}
        </h2>
        {section.isCriteria && (
          <span
            title={t(
              'EARS — the sentence form “WHEN/IF … THE SYSTEM SHALL …” that makes a criterion testable.',
              'EARS — la forma de oración “WHEN/IF … THE SYSTEM SHALL …” que hace verificable un criterio.'
            )}
            className="font-mono text-[10px] tracking-wider px-2 py-1 rounded-md bg-accent/12 text-accent shrink-0"
          >
            EARS
          </span>
        )}
      </div>

      {section.isList ? (
        <ul className="space-y-2">
          {section.items.map((it, i) => (
            <li
              key={i}
              className="flex items-start gap-3 rounded-xl bg-elev/50 px-4 py-3"
            >
              <Marker checked={it.checked} criteria={section.isCriteria} />
              <span
                className={cn(
                  'flex-1 text-[14px] leading-relaxed',
                  it.checked ? 'text-dim line-through decoration-ink-600' : 'text-ink-100'
                )}
                dangerouslySetInnerHTML={{ __html: highlightEars(it.text) }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Markdown source={section.body} className="text-[14px] leading-relaxed" />
      )}
    </section>
  );
}

function Marker({ checked, criteria }: { checked?: boolean; criteria: boolean }) {
  if (checked === true)
    return <CheckSquare size={17} className="mt-0.5 shrink-0 text-ok" />;
  if (checked === false)
    return <Square size={17} className="mt-0.5 shrink-0 text-faint" />;
  if (criteria)
    return <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-accent" />;
  return <Circle size={7} className="mt-2 shrink-0 fill-faint text-faint" />;
}
