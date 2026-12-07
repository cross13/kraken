import { useMemo, useState } from 'react';
import { ArrowRight, Check, HelpCircle, Sparkles, Users } from 'lucide-react';
import { useUi } from '../../stores/ui';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { highlightEars } from '../../lib/specSections';
import { reviewRequirements, type ReqCriterion } from '../../lib/reqReview';
import type { SpecMeta } from '../../../electron/shared/types';

/**
 * **Review**, for the requirements document.
 *
 * The plan's Review asks "is every criterion covered?". This one asks the
 * question a step earlier — *can this be planned?* — and it has three parts,
 * none of them visible reading the markdown top to bottom: every criterion
 * answers a **user story** (and every story has criteria), every criterion is
 * in EARS form, and no criterion rests on a word nobody can test.
 *
 * Criteria are grouped under the story they serve, so the connection the
 * document only implies becomes the layout. Findings read **violet** — the
 * palette's "needs your decision" — not red: a story without criteria isn't
 * broken, it needs the author.
 */
export function RequirementsReview({
  meta,
  requirementsMd,
  planMd,
  tasksMd,
}: {
  meta: SpecMeta;
  requirementsMd: string;
  planMd: string;
  tasksMd: string;
}) {
  const t = useT();
  const openOverlay = useUi((s) => s.openOverlay);
  const [story, setStory] = useState<string | null>(null);
  const [crit, setCrit] = useState<string | null>(null);
  const [needsOnly, setNeedsOnly] = useState(false);

  const review = useMemo(
    () => reviewRequirements(requirementsMd, planMd, tasksMd),
    [requirementsMd, planMd, tasksMd]
  );
  const { stories, criteria, flagged, scope, questions, hasPlan, storyMode } = review;

  const needsLook = (c: ReqCriterion) => flagged.includes(c.id);
  const critCount = (n: number) =>
    n === 1 ? t('1 criterion', '1 criterio') : t(`${n} criteria`, `${n} criterios`);
  const segmentTitle = (c: ReqCriterion) =>
    `${c.id} — ${
      !c.storyId
        ? t('no story asks for this', 'ninguna historia lo pide')
        : c.vague.length
          ? t(`untestable: ${c.vague.join(', ')}`, `no se puede probar: ${c.vague.join(', ')}`)
          : formLabel(c.form, t)
    }`;
  const visible = criteria.filter((c) => (needsOnly ? needsLook(c) : true));
  const tied = criteria.filter((c) => c.storyId).length;

  // A bug spec has no user stories, so the lens becomes the section a criterion
  // came from — Expected Behavior, Unchanged Behavior. Same question either way:
  // what does this criterion belong to?
  const lenses = storyMode
    ? stories.map((s) => ({
        id: s.id,
        headline: s.want,
        role: s.role,
        why: s.why,
        ids: s.criterionIds,
      }))
    : Array.from(new Set(criteria.map((c) => c.origin))).map((origin) => ({
        id: origin,
        headline: origin,
        role: null as string | null,
        why: '',
        ids: criteria.filter((c) => c.origin === origin).map((c) => c.id),
      }));
  const groupKey = (c: ReqCriterion) => (storyMode ? c.storyId : c.origin);

  const groups = lenses
    .filter((l) => !story || l.id === story)
    .map((l) => ({
      id: l.id,
      title: l.headline,
      orphan: storyMode && l.ids.length === 0,
      crits: visible.filter((c) => groupKey(c) === l.id),
    }))
    .filter((g) => !needsOnly || g.crits.length > 0 || g.orphan);
  const loose = storyMode ? visible.filter((c) => !c.storyId) : [];

  if (!criteria.length && !stories.length) {
    return (
      <div className="h-full grid place-items-center px-6">
        <div className="max-w-[46ch] text-center">
          <div className="w-11 h-11 mx-auto grid place-items-center rounded-2xl bg-elev text-faint mb-3">
            <Users size={19} />
          </div>
          <h3 className="font-display text-[15px] font-semibold text-ink-50 mb-1.5">
            {t('Nothing to review yet', 'Todavía no hay nada para revisar')}
          </h3>
          <p className="text-[12.5px] text-dim leading-relaxed">
            {t(
              'Review groups each acceptance criterion under the user story it answers, and checks that it can actually be tested. This document has neither yet — draft it first.',
              'Review agrupa cada criterio de aceptación bajo la historia de usuario que responde, y verifica que se pueda probar de verdad. Este documento todavía no tiene ninguna de las dos cosas — redactalo primero.'
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    // The pane is a size container: the two columns below stack on *its* width,
    // not the window's — with the side bar and the briefing aside open it is far
    // narrower than the viewport an `xl:` breakpoint would be measuring.
    <div className="h-full w-full min-w-0 flex flex-col min-h-0 overflow-x-hidden [container-type:inline-size]">
      {/* Readiness — the gate question, answered in one line (wraps when narrow) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5 bg-panel border-y border-line/60 shrink-0 min-w-0">
        <span className="text-[12px] text-dim shrink-0">{t('Ready to plan', 'Listo para planificar')}</span>
        <div className="flex gap-[3px] w-[260px] max-w-full min-w-0">
          {criteria.map((c) => (
            <button
              key={c.id}
              onClick={() => setCrit(crit === c.id ? null : c.id)}
              title={segmentTitle(c)}
              aria-label={segmentTitle(c)}
              className={cn(
                'h-1.5 flex-1 min-w-0 transition',
                c.id === crit && 'ring-1 ring-ink-50/40',
                needsLook(c) ? 'bg-agent hover:opacity-80' : 'bg-accent hover:opacity-80'
              )}
            />
          ))}
        </div>
        <span className="font-mono text-[11.5px] text-faint min-w-0 break-words">
          {storyMode
            ? t(
                `${tied}/${criteria.length} answer a story · ${flagged.length} need a look`,
                `${tied}/${criteria.length} responden a una historia · ${flagged.length} para revisar`
              )
            : t(
                `${criteria.length} criteria · ${flagged.length} need a look`,
                `${criteria.length} criterios · ${flagged.length} para revisar`
              )}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <Chip active={!needsOnly} onClick={() => setNeedsOnly(false)}>
            {t('All', 'Todos')} {criteria.length}
          </Chip>
          <Chip active={needsOnly} agent={flagged.length > 0} onClick={() => setNeedsOnly(true)}>
            {t('Needs a look', 'Para revisar')} {flagged.length}
          </Chip>
        </div>
        <span className="ml-auto text-[11.5px] text-faint min-w-0 break-words">
          {story
            ? storyMode
              ? t(
                  `Showing only what ${story} asks for — click it again for everything.`,
                  `Mostrando solo lo que pide ${story} — hacé clic de nuevo para ver todo.`
                )
              : t(
                  `Showing only ${story} — click it again for everything.`,
                  `Mostrando solo ${story} — hacé clic de nuevo para ver todo.`
                )
            : storyMode
              ? t(
                  'Click a story to see just its criteria, or a criterion to check it.',
                  'Hacé clic en una historia para ver solo sus criterios, o en un criterio para revisarlo.'
                )
              : t(
                  'Click a section to narrow the list, or a criterion to check it.',
                  'Hacé clic en una sección para acotar la lista, o en un criterio para revisarlo.'
                )}
        </span>
      </div>

      <div className="flex-1 min-h-0 min-w-0 flex flex-col [@container_(min-width:860px)]:flex-row">
        {/* Left — the stories, and the context that bounds them */}
        <aside className="min-w-0 shrink-0 flex flex-col min-h-0 border-b border-line/60 max-h-[40%] [@container_(min-width:860px)]:w-[clamp(300px,38%,430px)] [@container_(min-width:860px)]:max-h-none [@container_(min-width:860px)]:border-b-0 [@container_(min-width:860px)]:border-r">
          <div className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3.5 pb-2 shrink-0 min-w-0">
            <span className="font-mono text-[11px] text-accent-text shrink-0">
              {storyMode ? t('user stories', 'historias de usuario') : t('behavior', 'comportamiento')}
            </span>
            <span className="text-[11.5px] text-faint min-w-0 break-words">
              {storyMode
                ? t('who wants what, and why', 'quién quiere qué, y por qué')
                : t('what the criteria belong to', 'a qué pertenecen los criterios')}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-4 flex flex-col gap-2">
            {lenses.map((s) => {
              const on = s.id === story;
              const orphan = storyMode && s.ids.length === 0;
              return (
                <div
                  key={s.id}
                  onClick={() => {
                    setStory(on ? null : s.id);
                    setCrit(null);
                  }}
                  className={cn(
                    'p-3.5 min-w-0 shrink-0 cursor-pointer border-l-2 transition bg-card hover:bg-elev/60',
                    on ? 'border-accent bg-raised' : orphan ? 'border-agent/70' : 'border-transparent',
                    story && !on && 'opacity-60'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      title={
                        storyMode
                          ? t(
                              `${s.id} — user story: who wants what, and why. The number is its id.`,
                              `${s.id} — historia de usuario: quién quiere qué, y por qué. El número es su id.`
                            )
                          : undefined
                      }
                      className={cn(
                        'font-mono text-[11px] font-medium min-w-0 break-words',
                        on ? 'text-accent-text' : 'text-faint'
                      )}
                    >
                      {s.id}
                    </span>
                    <span
                      className={cn(
                        'ml-auto shrink-0 text-[10.5px] px-1.5 py-0.5',
                        orphan ? 'bg-agent/15 text-agent-text' : 'bg-ink-50/[0.06] text-faint'
                      )}
                    >
                      {orphan ? t('no criteria', 'sin criterios') : critCount(s.ids.length)}
                    </span>
                  </div>
                  <p
                    className={cn(
                      'mt-2 text-[13px] leading-relaxed break-words',
                      on ? 'text-ink-100' : 'text-dim'
                    )}
                  >
                    {s.role ? (
                      <>
                        As <b className="font-semibold text-ink-200">{s.role}</b>, I want{' '}
                        {s.headline}
                        {s.why && <>, so that {s.why}</>}.
                      </>
                    ) : (
                      <>
                        {critCount(s.ids.length)} {t('under', 'en')}{' '}
                        <b className="font-semibold text-ink-200">{s.headline}</b>.
                      </>
                    )}
                  </p>
                </div>
              );
            })}

            {scope.map((sec) => (
              <div
                key={sec.title}
                className="mt-1 p-3.5 min-w-0 shrink-0 bg-panel ring-1 ring-inset ring-ink-50/[0.05]"
              >
                <span className="font-mono text-[10px] text-faint">{sec.title.toLowerCase()}</span>
                <ul className="mt-2.5 flex flex-col gap-1.5">
                  {sec.items.slice(0, 5).map((it, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="mt-[7px] w-1 h-1 shrink-0 bg-ink-600" />
                      <span
                        className="flex-1 min-w-0 break-words text-[12.5px] leading-relaxed text-faint"
                        dangerouslySetInnerHTML={{ __html: highlightEars(it) }}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {questions.open > 0 && (
              <div className="p-3.5 min-w-0 shrink-0 bg-agent-tint ring-1 ring-inset ring-agent/30">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono text-[10px] text-agent-text">
                    {t('open questions', 'preguntas abiertas')}
                  </span>
                  <span className="ml-auto font-mono text-[10.5px] text-agent-text">
                    {t(
                      `${questions.open} open · ${questions.resolved} resolved`,
                      `${questions.open} abiertas · ${questions.resolved} resueltas`
                    )}
                  </span>
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-dim break-words">
                  {questions.open === 1
                    ? t(
                        'The plan will guess at this unless it is answered first.',
                        'El plan va a adivinar esto si no se responde antes.'
                      )
                    : t(
                        'The plan will guess at these unless they are answered first.',
                        'El plan va a adivinar estas si no se responden antes.'
                      )}
                </p>
                <button
                  onClick={() => openOverlay({ kind: 'questions', specId: meta.id })}
                  className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-agent text-agent-fg hover:opacity-90 transition"
                >
                  <HelpCircle size={12} />{' '}
                  {questions.open === 1 ? t('Answer it', 'Respondela') : t('Answer them', 'Respondelas')}{' '}
                  <ArrowRight size={11} />
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Right — the criteria, grouped by the story they serve */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <div className="flex flex-wrap items-baseline gap-x-2 px-5 pt-3.5 pb-2 shrink-0 min-w-0">
            <span className="font-mono text-[11px] text-accent-text shrink-0">
              {t('acceptance criteria', 'criterios de aceptación')}
            </span>
            <span className="text-[11.5px] text-faint min-w-0 break-words">
              {story
                ? t(`for ${story}`, `de ${story}`)
                : storyMode
                  ? t('grouped by the story they serve', 'agrupados por la historia a la que sirven')
                  : t('grouped by the behavior they define', 'agrupados por el comportamiento que definen')}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 pb-5 flex flex-col gap-5">
            {groups.map((g) => (
              <div key={g.id} className="min-w-0 shrink-0">
                <div className="flex items-center gap-2.5 pb-2 border-b border-line/70 min-w-0">
                  {/* In a bug spec the id IS the title (the section name) — say it once. */}
                  <span
                    className={cn(
                      'font-mono text-[11px] font-medium',
                      storyMode ? 'shrink-0' : 'min-w-0 truncate',
                      g.orphan ? 'text-agent-text' : 'text-faint'
                    )}
                  >
                    {g.id}
                  </span>
                  {g.title !== g.id && (
                    <span
                      title={g.title}
                      className={cn(
                        'text-[12.5px] min-w-0 truncate',
                        g.orphan ? 'text-agent-text' : 'text-dim'
                      )}
                    >
                      {g.title}
                    </span>
                  )}
                  <span className="ml-auto font-mono text-[10.5px] text-ink-600 shrink-0">
                    {g.crits.length ? critCount(g.crits.length) : t('none', 'ninguno')}
                  </span>
                </div>
                {g.crits.map((c) => (
                  <CriterionRow
                    key={c.id}
                    c={c}
                    open={crit === c.id}
                    hasPlan={hasPlan}
                    storyWant={g.title}
                    onToggle={() => setCrit(crit === c.id ? null : c.id)}
                  />
                ))}
                {g.orphan && (
                  <p className="py-3 text-[12.5px] text-agent-text leading-relaxed">
                    {t(
                      'No criterion answers this story — nothing in the plan will be built for it. Write one, or drop the story.',
                      'Ningún criterio responde a esta historia — el plan no va a construir nada para ella. Escribí uno, o sacá la historia.'
                    )}
                  </p>
                )}
              </div>
            ))}

            {loose.length > 0 && !story && (
              <div className="min-w-0 shrink-0">
                <div className="flex items-center gap-2.5 pb-2 border-b border-line/70 min-w-0">
                  <span className="font-mono text-[11px] font-medium text-agent-text">—</span>
                  <span className="text-[12.5px] text-agent-text min-w-0 break-words">
                    {t('not asked for by any story', 'no los pide ninguna historia')}
                  </span>
                  <span className="ml-auto font-mono text-[10.5px] text-ink-600 shrink-0">
                    {critCount(loose.length)}
                  </span>
                </div>
                {loose.map((c) => (
                  <CriterionRow
                    key={c.id}
                    c={c}
                    open={crit === c.id}
                    hasPlan={hasPlan}
                    storyWant={null}
                    onToggle={() => setCrit(crit === c.id ? null : c.id)}
                  />
                ))}
              </div>
            )}

            {!groups.length && !loose.length && (
              <p className="text-[12.5px] text-faint py-3">
                {storyMode
                  ? t(
                      'Every criterion answers a story and can be tested.',
                      'Todos los criterios responden a una historia y se pueden probar.'
                    )
                  : t('Every criterion can be tested.', 'Todos los criterios se pueden probar.')}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** The EARS keyword pairs are the document's own vocabulary; only the miss is prose. */
function formLabel(form: ReqCriterion['form'], t: Translate): string {
  return form === 'not EARS' ? t('not EARS', 'no es EARS') : form;
}

function Chip({
  active,
  agent,
  onClick,
  children,
}: {
  active: boolean;
  agent?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'text-[11.5px] px-2.5 py-1 rounded-md transition whitespace-nowrap',
        active
          ? agent
            ? 'bg-agent/18 text-agent-text'
            : 'bg-accent/15 text-accent-text'
          : 'bg-elev text-faint hover:text-ink-100'
      )}
    >
      {children}
    </button>
  );
}

function CriterionRow({
  c,
  open,
  hasPlan,
  storyWant,
  onToggle,
}: {
  c: ReqCriterion;
  open: boolean;
  hasPlan: boolean;
  storyWant: string | null;
  onToggle: () => void;
}) {
  const t = useT();
  const earsTip = t(
    'EARS: the WHEN/IF … THE SYSTEM SHALL … sentence form that makes a criterion testable.',
    'EARS: la forma de oración WHEN/IF … THE SYSTEM SHALL … que hace que un criterio se pueda probar.'
  );
  const flags: { key: string; label: string; title?: string }[] = [];
  if (!c.storyId) flags.push({ key: 'story', label: t('no story', 'sin historia') });
  if (c.form === 'not EARS')
    flags.push({ key: 'ears', label: formLabel(c.form, t), title: earsTip });
  if (c.vague.length) flags.push({ key: 'vague', label: t('vague', 'vago') });

  return (
    <div
      onClick={onToggle}
      className="py-3 min-w-0 border-b border-line/40 cursor-pointer hover:bg-elev/40 transition"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 min-w-0">
        <span
          title={t(
            `${c.id} — acceptance criterion: one testable statement the work must satisfy. The number is its id.`,
            `${c.id} — criterio de aceptación: una afirmación comprobable que el trabajo tiene que cumplir. El número es su id.`
          )}
          className={cn(
            'font-mono text-[11px] w-[38px] shrink-0',
            open ? 'text-accent-text' : 'text-faint'
          )}
        >
          {c.id}
        </span>
        <span
          className={cn(
            'flex-1 min-w-0 basis-[16ch] break-words text-[13.5px] leading-relaxed',
            open ? 'text-ink-100' : 'text-dim'
          )}
          dangerouslySetInnerHTML={{ __html: highlightEars(c.text) }}
        />
        <div className="flex flex-wrap gap-1.5 ml-auto">
          {flags.length ? (
            flags.map((f) => (
              <span
                key={f.key}
                title={f.title}
                className="font-mono text-[9.5px] px-1.5 py-0.5 whitespace-nowrap bg-agent/18 text-agent-text"
              >
                {f.label}
              </span>
            ))
          ) : (
            <span
              title={earsTip}
              className="font-mono text-[9.5px] px-1.5 py-0.5 whitespace-nowrap bg-ink-50/[0.06] text-ink-600"
            >
              {c.form}
            </span>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-2.5 ml-[50px] min-w-0 pl-3.5 py-3 pr-3 bg-panel border-l-2 border-accent flex flex-col gap-2">
          <Check2 label={t('form', 'forma')}>
            <span className="text-ink-200">
              {c.form === 'not EARS'
                ? t(
                    'not EARS — a criterion needs one trigger and one observable outcome',
                    'no es EARS — un criterio necesita un disparador y un resultado observable'
                  )
                : t(
                    `${c.form} — one trigger, one observable outcome`,
                    `${c.form} — un disparador, un resultado observable`
                  )}
            </span>
          </Check2>
          <Check2 label={t('story', 'historia')}>
            {c.storyId ? (
              <span className="text-ink-200">
                {c.storyId}
                {storyWant ? ` — ${storyWant}` : ''}
                {!c.storyCited && (
                  <span className="text-ink-600">
                    {' '}
                    · {t('matched by wording, not written down', 'inferida por las palabras, no está escrita')}
                  </span>
                )}
              </span>
            ) : (
              <span className="text-agent-text">
                {t(
                  'no user story asks for this — cut it, or write the story',
                  'ninguna historia de usuario lo pide — sacalo, o escribí la historia'
                )}
              </span>
            )}
          </Check2>
          {c.vague.length > 0 && (
            <Check2 label={t('vague', 'vago')}>
              <span className="text-agent-text">
                “{c.vague.join('”, “')}”{' '}
                {t(
                  'cannot be tested — name the number or the observable',
                  'no se puede probar — poné el número o lo observable'
                )}
              </span>
            </Check2>
          )}
          {hasPlan && (
            <Check2 label="plan">
              {c.planSections.length || c.planTasks.length ? (
                <span className="text-accent-text">
                  {[...c.planSections, ...c.planTasks].join(' · ')}
                </span>
              ) : (
                <span className="text-faint">
                  {t('nothing in the plan covers it yet', 'todavía nada en el plan lo cubre')}
                </span>
              )}
            </Check2>
          )}
          <p className="text-[10.5px] text-ink-600 flex items-start gap-1.5 leading-snug pt-0.5">
            {c.storyCited ? (
              <>
                <Check size={10} className="text-ok shrink-0 mt-[2px]" />
                <span>{t('the criterion names its story', 'el criterio nombra su historia')}</span>
              </>
            ) : (
              <>
                <Sparkles size={10} className="shrink-0 mt-[2px]" />
                <span>
                  {t(
                    `write ${c.storyId ?? 'US-n'} into the line to make the link exact`,
                    `escribí ${c.storyId ?? 'US-n'} en la línea para que el vínculo sea exacto`
                  )}
                </span>
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function Check2({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="font-mono text-[10px] text-ink-600 w-[52px] shrink-0 pt-[2px]">{label}</span>
      <span className="flex-1 min-w-0 break-words text-[11.5px] leading-relaxed">{children}</span>
    </div>
  );
}
