import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { cn } from '../../lib/cn';
import { tr } from '../../lib/i18n';

/**
 * The four stories on Home's stage — one per job, drawn at 560×320 and scaled
 * by the stage. Only the scene on screen has a running timeline.
 *
 * Each scene is the job **as the app really does it**, in the vocabulary of
 * Build's agent board: cards, a line between the two things that are joined,
 * and a spark that travels the line while work moves along it.
 *
 * - *ticket* — a sentence is typed, Claude drafts the ticket, the literal call
 *   is shown, and only then a new row lands in the tracker.
 * - *plan* — a ticket becomes requirements, then a plan with its tasks, and
 *   stops at the approval bar: the still orange dot is "waits on you".
 * - *run* — agents take the tasks of a wave in parallel; the next wave starts
 *   from the tasks it waited for.
 * - *hotfix* — a branch is cut, the bug is reproduced, fixed and verified, and
 *   the branch goes back.
 *
 * Colour comes from the activity bar's tokens (`--actbar*`): the one ground +
 * ink pair every theme defines as a self-consistent set. `--actbar-mark` is the
 * signal, `--good` and `--danger` say done and broken, and the agents wear the
 * `--ctx-*` hues, as on the agent board.
 *
 * The markup **is the finished frame**: every timeline starts by setting its
 * own nodes back, so with reduced motion (no timeline at all) the drawing still
 * says what the job is.
 */
export type JobId = 'ticket' | 'plan' | 'run' | 'hotfix';

const INK = 'rgb(var(--actbar-ink))';
const MARK = 'rgb(var(--actbar-mark))';
const GOOD = 'rgb(var(--good))';
const HUE = ['rgb(var(--ctx-agent))', 'rgb(var(--ctx-memory))', 'rgb(var(--ctx-steering))'];
const TINT = ['rgb(var(--ctx-agent) / 0.18)', 'rgb(var(--ctx-memory) / 0.18)', 'rgb(var(--ctx-steering) / 0.18)'];

const card = 'k-ab-card absolute rounded-[10px] border border-[rgb(var(--actbar-ink)/0.22)]';
const strong = 'text-[rgb(var(--actbar-ink-strong))]';
const ink = 'text-[rgb(var(--actbar-ink))]';
const bar = 'absolute h-[5px] rounded-full bg-[rgb(var(--actbar-ink)/0.32)] origin-left';
const chip = 'absolute h-[20px] px-1.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 whitespace-nowrap';
const mono = 'font-mono text-[10.5px]';

const at = (left: number, top: number, width?: number, height?: number): React.CSSProperties => ({
  left,
  top,
  ...(width !== undefined ? { width } : {}),
  ...(height !== undefined ? { height } : {}),
});

function Tick({ className, style, size = 14 }: { className?: string; style?: React.CSSProperties; size?: number }) {
  return (
    <span
      className={cn('absolute rounded-full bg-good grid place-items-center', className)}
      style={{ width: size, height: size, ...style }}
    >
      <svg width={size - 6} height={size - 6} viewBox="0 0 8 8" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M1.5 4.2 3.3 6 6.5 2" />
      </svg>
    </span>
  );
}

/** A connector, and the spark that travels it. Both share `d`; the spark is `.${name}-s`. */
function Wire({ name, d, color = INK, dashed }: { name: string; d: string; color?: string; dashed?: boolean }) {
  return (
    <>
      <path
        className={`${name}-w`}
        d={d}
        pathLength={1}
        fill="none"
        stroke={color}
        strokeOpacity={0.55}
        strokeWidth={1.5}
        strokeDasharray={dashed ? '0.035 0.045' : undefined}
      />
      <path
        className={`${name}-s`}
        d={d}
        pathLength={1}
        fill="none"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray="0.16 1"
        strokeDashoffset={0.16}
        opacity={0}
      />
    </>
  );
}

function Port({ x, y, color = INK }: { x: number; y: number; color?: string }) {
  return <circle cx={x} cy={y} r={3.5} fill="rgb(var(--actbar))" stroke={color} strokeWidth={1.5} />;
}

const Canvas = ({ children }: { children: React.ReactNode }) => (
  <svg className="absolute inset-0 overflow-visible" width={560} height={320} viewBox="0 0 560 320" aria-hidden>
    {children}
  </svg>
);

/* ------------------------------------------------------------------ ticket */

function TicketScene({ tracker }: { tracker: string }) {
  return (
    <>
      <Canvas>
        <Wire name="a-go" d="M270 214 H300 V179 H330" color={MARK} />
        <Port x={270} y={214} color={MARK} />
        <Port x={330} y={179} color={MARK} />
      </Canvas>

      {/* What you typed */}
      <div className={card} style={at(16, 16, 254, 46)}>
        <span className={cn('absolute text-[10px] uppercase tracking-wider font-semibold', ink)} style={at(12, 7)}>
          {tr('You', 'Vos')}
        </span>
        <span className={cn('a-type absolute text-[12px] font-medium whitespace-nowrap', strong)} style={at(12, 22)}>
          {tr('Export the orders list as CSV', 'Exportar la lista de órdenes a CSV')}
        </span>
      </div>

      {/* Claude drafts it */}
      <span className={cn(chip, 'a-think opacity-0 bg-[rgb(var(--actbar-ink-strong)/0.1)]', strong)} style={at(16, 72)}>
        <i className="a-spin w-2 h-2 rounded-full border-[1.5px] border-[rgb(var(--actbar-ink-strong))] border-t-transparent" />
        {tr('Claude drafts the ticket', 'Claude redacta el ticket')}
      </span>

      <div className={cn(card, 'a-card')} style={at(16, 102, 254, 204)}>
        <span className={cn(chip, 'bg-[rgb(var(--actbar-ink-strong)/0.1)]', strong)} style={at(12, 12)}>
          {tr('Draft', 'Borrador')}
        </span>
        <span className={cn(bar, 'a-l !h-[7px] !bg-[rgb(var(--actbar-ink-strong)/0.85)]')} style={at(12, 44, 168)} />
        <span className={cn(bar, 'a-l')} style={at(12, 62, 224)} />
        <span className={cn(bar, 'a-l')} style={at(12, 74, 196)} />
        <span className={cn('absolute text-[10px] uppercase tracking-wider font-semibold', ink)} style={at(12, 96)}>
          {tr('Acceptance criteria', 'Criterios de aceptación')}
        </span>
        {[118, 142, 166].map((top, i) => (
          <span key={top}>
            <Tick className="a-c" style={at(12, top)} />
            <span className={cn(bar, 'a-l')} style={at(34, top + 5, [176, 150, 190][i])} />
          </span>
        ))}
      </div>

      {/* The tracker */}
      <div className={card} style={at(330, 16, 214, 290)}>
        <span className={cn('absolute text-[12px] font-semibold truncate', strong)} style={at(14, 12, 186)}>
          {tracker}
        </span>
        <span className={cn('absolute text-[10px] uppercase tracking-wider font-semibold', ink)} style={at(14, 34)}>
          {tr('Open', 'Abiertos')}
        </span>
        {[56, 90, 124].map((top, i) => (
          <span
            key={top}
            className="a-row absolute h-[28px] rounded-md bg-[rgb(var(--actbar-ink-strong)/0.06)] flex items-center gap-2 px-2"
            style={at(12, top, 190)}
          >
            <span className={cn(mono, ink)}>#{125 + i}</span>
            <span className="h-[5px] rounded-full bg-[rgb(var(--actbar-ink)/0.32)]" style={{ width: [96, 74, 110][i] }} />
          </span>
        ))}
        <span
          className="a-new absolute h-[32px] rounded-md border border-[rgb(var(--actbar-mark))] bg-[rgb(var(--actbar-mark)/0.12)] flex items-center gap-2 px-2"
          style={at(12, 163, 190)}
        >
          <span className={cn(mono, 'font-semibold', strong)}>#128</span>
          <span className="h-[5px] w-[92px] rounded-full bg-[rgb(var(--actbar-ink-strong)/0.75)]" />
          <span className={cn('ml-auto text-[10px] font-semibold', strong)}>{tr('new', 'nuevo')}</span>
        </span>
      </div>
      {/* The call, shown before it is sent */}
      <span className={cn(chip, mono, 'a-call opacity-0 bg-[rgb(var(--actbar))] border border-[rgb(var(--actbar-mark)/0.7)]', strong)} style={at(254, 226)}>
        tickets:create
      </span>
    </>
  );
}

/* -------------------------------------------------------------------- plan */

const PLAN_STEPS = ['Requirements', 'Plan', 'Tasks', 'Build'];

function PlanScene() {
  return (
    <>
      <Canvas>
        <Wire name="b-a" d="M95 92 V128" color={HUE[1]} />
        <Wire name="b-b" d="M174 170 H192 V60 H210" color={HUE[0]} />
        <Port x={95} y={92} color={HUE[1]} />
        <Port x={95} y={128} color={HUE[1]} />
        <Port x={174} y={170} color={HUE[0]} />
        <Port x={210} y={60} color={HUE[0]} />
      </Canvas>

      <div className={cn(card, 'b-tk')} style={at(16, 16, 158, 76)}>
        <span className={cn(chip, 'bg-[rgb(var(--actbar-ink-strong)/0.1)]', strong)} style={at(10, 10)}>
          Ticket <span className={cn(mono, ink)}>#128</span>
        </span>
        <span className={cn(bar, '!h-[7px] !bg-[rgb(var(--actbar-ink-strong)/0.85)]')} style={at(10, 42, 120)} />
        <span className={bar} style={at(10, 58, 96)} />
      </div>

      <div className={cn(card, 'b-req')} style={at(16, 128, 158, 84)}>
        <span className={cn('absolute', mono, 'font-semibold', strong)} style={at(10, 10)}>requirements.md</span>
        {[34, 48, 62].map((top, i) => (
          <span key={top} className={cn(bar, 'b-rl')} style={at(10, top, [132, 108, 122][i])} />
        ))}
      </div>

      <div className={cn(card, 'b-plan')} style={at(210, 16, 206, 290)}>
        <span className={cn('absolute', mono, 'font-semibold', strong)} style={at(12, 12)}>plan.md</span>
        {/* the diagram */}
        {[12, 76, 140].map((left, i) => (
          <span
            key={left}
            className={cn(
              'b-box absolute h-[24px] w-[52px] rounded-md grid place-items-center border',
              i === 0
                ? 'bg-[rgb(var(--actbar-ink-strong))] border-transparent'
                : 'border-[rgb(var(--actbar-ink)/0.4)] bg-[rgb(var(--actbar-ink-strong)/0.06)]'
            )}
            style={at(left, 38)}
          >
            <span className={cn('h-[5px] w-6 rounded-full', i === 0 ? 'bg-[rgb(var(--actbar))]' : 'bg-[rgb(var(--actbar-ink)/0.55)]')} />
          </span>
        ))}
        <span className={cn(bar, 'b-j !h-[2px]')} style={at(64, 49, 12)} />
        <span className={cn(bar, 'b-j !h-[2px]')} style={at(128, 49, 12)} />
        {[78, 92, 106].map((top, i) => (
          <span key={top} className={cn(bar, 'b-t')} style={at(12, top, [176, 144, 160][i])} />
        ))}
        {/* its tasks, by wave */}
        {(
          [
            ['Wave 1', 132, [['T1', 12], ['T2', 76]]],
            ['Wave 2', 186, [['T3', 12], ['T4', 76], ['T5', 140]]],
          ] as const
        ).map(([label, top, tasks]) => (
          <span key={label}>
            <span className={cn('b-w absolute text-[10px] uppercase tracking-wider font-semibold', ink)} style={at(12, top)}>
              {label}
            </span>
            {tasks.map(([id, left]) => (
              <span
                key={id}
                className={cn('b-w absolute h-[22px] w-[54px] rounded-md px-1.5 flex items-center gap-1.5 bg-[rgb(var(--actbar-ink-strong)/0.08)]', mono, 'font-semibold', strong)}
                style={at(left, top + 18)}
              >
                {id}
                <span className="h-[5px] flex-1 rounded-full bg-[rgb(var(--actbar-ink)/0.4)]" />
              </span>
            ))}
          </span>
        ))}
        {/* the approval bar: it stops here */}
        <span
          className="b-gate absolute h-[34px] rounded-md border border-[rgb(var(--actbar-mark)/0.7)] bg-[rgb(var(--actbar-mark)/0.1)] flex items-center gap-2 px-2"
          style={at(10, 246, 186)}
        >
          <span className="w-2 h-2 rounded-full bg-[rgb(var(--actbar-mark))]" />
          <span className={cn('text-[10.5px] font-semibold', strong)}>{tr('Waits on you', 'Te espera')}</span>
          <span className="ml-auto h-[22px] px-2 rounded-md bg-[rgb(var(--actbar-ink-strong))] text-[rgb(var(--actbar))] text-[10.5px] font-semibold flex items-center">
            {tr('Approve', 'Aprobar')}
          </span>
        </span>
      </div>

      {/* the step row */}
      {PLAN_STEPS.map((label, i) => (
        <span
          key={label}
          className={cn(
            'b-step absolute h-[26px] rounded-full px-2.5 flex items-center gap-1.5 text-[11px] font-semibold border',
            i === 1
              ? 'bg-[rgb(var(--actbar-ink-strong))] text-[rgb(var(--actbar))] border-transparent'
              : cn('border-[rgb(var(--actbar-ink)/0.3)]', i === 0 ? strong : ink)
          )}
          style={{ ...at(432, 22 + i * 38), opacity: i > 1 ? 0.5 : 1 }}
        >
          {i === 0 && <Tick className="!static" size={12} />}
          {label}
        </span>
      ))}
    </>
  );
}

/* --------------------------------------------------------------------- run */

const RUN_AGENTS: [number, string][] = [
  [20, 'backend'],
  [200, 'frontend'],
  [380, 'docs'],
];
// [left, top, id, agent]
const RUN_TASKS: [number, number, string, number][] = [
  [20, 92, 'T1', 0],
  [200, 92, 'T2', 1],
  [20, 190, 'T3', 0],
  [200, 190, 'T4', 1],
  [380, 190, 'T5', 2],
];
const CELLS = 8;

function RunScene() {
  return (
    <>
      <Canvas>
        <Wire name="c-w0" d="M100 50 V92" color={HUE[0]} />
        <Wire name="c-w1" d="M280 50 V92" color={HUE[1]} />
        <Wire name="c-w2" d="M100 150 V190" color={HUE[0]} dashed />
        <Wire name="c-w3" d="M280 150 V190" color={HUE[1]} dashed />
        <Wire name="c-w4" d="M460 50 V190" color={HUE[2]} />
        <Wire name="c-w5" d="M318 150 V170 H422 V190" color={INK} dashed />
        {[
          [100, 50, 0], [100, 92, 0], [280, 50, 1], [280, 92, 1], [100, 150, 0], [100, 190, 0],
          [280, 150, 1], [280, 190, 1], [460, 50, 2], [460, 190, 2],
        ].map(([x, y, h], i) => (
          <Port key={i} x={x} y={y} color={HUE[h]} />
        ))}
        <Port x={318} y={150} />
        <Port x={422} y={190} />
      </Canvas>

      {RUN_AGENTS.map(([left, name], i) => (
        <div key={name} className={card} style={at(left, 14, 160, 36)}>
          <span
            className="absolute w-[20px] h-[20px] rounded-full grid place-items-center"
            style={{ ...at(8, 7), background: TINT[i] }}
          >
            <i className="w-2 h-2 rounded-full" style={{ background: HUE[i] }} />
          </span>
          <span className={cn('absolute text-[11.5px] font-semibold', strong)} style={at(36, 9)}>{name}-expert</span>
          <span className={`c-live${i} absolute w-2 h-2 rounded-full bg-good`} style={at(142, 14)} />
        </div>
      ))}

      {[
        [74, 'Wave 1'],
        [172, 'Wave 2'],
      ].map(([top, label]) => (
        <span key={label} className={cn('absolute text-[10px] uppercase tracking-wider font-semibold bg-[rgb(var(--actbar))] pr-1.5', ink)} style={at(20, Number(top))}>
          {label}
        </span>
      ))}

      {RUN_TASKS.map(([left, top, id, agent]) => (
        <div key={id} className={cn(card, `c-t c-${id}`)} style={at(left, top, 160, 58)}>
          <span className={cn('absolute', mono, 'font-semibold', strong)} style={at(10, 9)}>{id}</span>
          <span className={bar} style={at(34, 13, 84)} />
          <Tick className="c-ok" style={at(136, 8)} />
          <span className="absolute flex gap-[3px]" style={at(10, 34, 140, 10)}>
            {Array.from({ length: CELLS }, (_, i) => (
              <span key={i} className="flex-1 rounded-[2px] overflow-hidden bg-[rgb(var(--actbar-ink-strong)/0.1)]">
                <i className="c-cell block h-full" style={{ background: HUE[agent] }} />
              </span>
            ))}
          </span>
        </div>
      ))}

      <div className="absolute h-[6px] rounded-full overflow-hidden bg-[rgb(var(--actbar-ink)/0.2)]" style={at(20, 286, 470)}>
        <span className="c-bar block h-full bg-good origin-left" />
      </div>
      <span className={cn('c-count absolute tabular-nums text-right', mono, 'font-semibold', strong)} style={at(498, 280, 46)}>
        5/5
      </span>
    </>
  );
}

/* ------------------------------------------------------------------ hotfix */

const FIX_NODES: [number, [string, string]][] = [
  [150, ['Reproduce', 'Reproducir']],
  [280, ['Fix', 'Arreglar']],
  [410, ['Verify', 'Verificar']],
];

function HotfixScene() {
  return (
    <>
      <Canvas>
        {/* main, and the branch cut from it and brought back */}
        <path d="M24 40 H536" fill="none" stroke={INK} strokeOpacity={0.55} strokeWidth={2} />
        <path className="d-out" pathLength={1} d="M80 40 C100 40 100 96 120 96 H440" fill="none" stroke={MARK} strokeWidth={2} strokeLinecap="round" />
        <path className="d-back" pathLength={1} d="M440 96 C462 96 462 40 484 40" fill="none" stroke={GOOD} strokeWidth={2} strokeLinecap="round" />
        {[40, 80].map((x) => (
          <circle key={x} cx={x} cy={40} r={5} fill="rgb(var(--actbar))" stroke={INK} strokeWidth={2} />
        ))}
        <circle className="d-merge" cx={484} cy={40} r={6} fill={GOOD} />
      </Canvas>

      <span className={cn(chip, mono, 'bg-[rgb(var(--actbar-ink-strong)/0.1)]', strong)} style={at(24, 8)}>main</span>
      <span className={cn(chip, mono, 'd-name bg-[rgb(var(--actbar-mark)/0.16)] border border-[rgb(var(--actbar-mark)/0.6)]', strong)} style={at(196, 50)}>
        hotfix/order-total
      </span>
      <span className={cn(chip, 'd-merged bg-good/20', strong)} style={at(462, 8)}>{tr('merged', 'mergeado')}</span>

      <span className="d-pulse absolute w-2.5 h-2.5 rounded-full bg-[rgb(var(--actbar-mark))] shadow-[0_0_0_5px_rgb(var(--actbar-mark)/0.22)]" style={at(145, 91)} />
      {FIX_NODES.map(([x, label], i) => (
        <span key={x}>
          <span
            className="d-n absolute w-[30px] h-[30px] rounded-full border-2 border-[rgb(var(--actbar-ink)/0.5)] bg-[rgb(var(--actbar))]"
            style={at(x - 15, 81)}
          >
            <i className={cn('d-f absolute inset-1 rounded-full', i === 2 ? 'bg-good' : 'bg-[rgb(var(--actbar-mark))]')} />
          </span>
          <span className={cn('absolute -translate-x-1/2 text-[11.5px] font-semibold whitespace-nowrap', strong)} style={at(x, 118)}>
            {tr(...label)}
          </span>
        </span>
      ))}

      <div className={card} style={at(40, 152, 480, 152)}>
        <span className={cn('absolute', mono, 'font-semibold', strong)} style={at(14, 12)}>cart/total.ts</span>
        <span className={cn(chip, 'd-fail opacity-0 bg-bad/20', strong)} style={at(364, 9)}>
          <i className="w-1.5 h-1.5 rounded-full bg-bad" /> {tr('1 test failing', '1 test falla')}
        </span>
        <span className={cn(chip, 'd-pass bg-good/20', strong)} style={at(364, 9)}>
          <i className="w-1.5 h-1.5 rounded-full bg-good" /> {tr('tests pass', 'tests pasan')}
        </span>
        <span className={cn('absolute', mono, ink)} style={at(14, 44)}>
          {tr('for (const item of cart.items) {', 'for (const item of cart.items) {')}
        </span>
        <span className={cn('d-bad absolute h-[26px] rounded-md px-2.5 flex items-center bg-bad/20', mono, strong)} style={at(14, 64, 452)}>
          - total += item.price
        </span>
        <span className={cn('d-good absolute h-[26px] rounded-md px-2.5 flex items-center bg-good/20', mono, strong)} style={at(14, 94, 452)}>
          + total += item.price * item.quantity
        </span>
        <span className={cn('absolute', mono, ink)} style={at(14, 126)}>{'}'}</span>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- timelines */

const pop = { duration: 0.34, ease: 'back.out(2.6)' };

/** Each job's story as a looping timeline, built against the scene's own nodes. */
function build(job: JobId, el: HTMLElement): gsap.core.Timeline {
  const q = gsap.utils.selector(el);
  const tl = gsap.timeline({ repeat: -1, repeatDelay: 1 });
  /** A line draws itself. */
  const draw = (name: string, at?: string | number, duration = 0.4) =>
    tl.fromTo(q(`.${name}-w`), { opacity: 0 }, { opacity: 1, duration, ease: 'power2.out' }, at);
  /** A spark runs the line once. */
  const spark = (name: string, at?: string | number, duration = 0.6) =>
    tl
      .set(q(`.${name}-s`), { opacity: 1, strokeDashoffset: 0.16 }, at)
      .to(q(`.${name}-s`), { strokeDashoffset: -1, duration, ease: 'power1.inOut' }, '>')
      .set(q(`.${name}-s`), { opacity: 0 }, '>');

  if (job === 'ticket') {
    // A sentence, a draft with its criteria, the call on screen — then the tracker has one more row.
    gsap.to(q('.a-spin'), { rotation: 360, duration: 0.8, ease: 'none', repeat: -1 });
    tl.set(q('.a-type'), { clipPath: 'inset(0 100% 0 0)' })
      .set(q('.a-think'), { opacity: 0, y: -4 })
      .set(q('.a-card'), { opacity: 0, y: 10 })
      .set(q('.a-l'), { scaleX: 0 })
      .set(q('.a-c'), { scale: 0 })
      .set(q('.a-call'), { opacity: 0, scale: 0.8 })
      .set(q('.a-go-w'), { opacity: 0 })
      .set(q('.a-new'), { opacity: 0, scale: 0.9, y: -8 })
      .to(q('.a-type'), { clipPath: 'inset(0 0% 0 0)', duration: 0.9, ease: 'steps(22)' })
      .to(q('.a-think'), { opacity: 1, y: 0, duration: 0.25 }, '+=0.1')
      .to(q('.a-card'), { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, '+=0.35')
      .to(q('.a-l'), { scaleX: 1, duration: 0.32, ease: 'power2.out', stagger: 0.1 })
      .to(q('.a-c'), { scale: 1, stagger: 0.14, ...pop }, '-=0.35')
      .to(q('.a-think'), { opacity: 0, duration: 0.2 })
      .to(q('.a-call'), { opacity: 1, scale: 1, ...pop }, '<');
    draw('a-go', '<');
    spark('a-go', '+=0.45', 0.55);
    tl.to(q('.a-call'), { opacity: 0, duration: 0.2 }, '<')
      .to(q('.a-new'), { opacity: 1, scale: 1, y: 0, duration: 0.45, ease: 'back.out(2.2)' }, '>-0.1')
      .to(q('.a-row'), { x: 3, duration: 0.1, yoyo: true, repeat: 1, stagger: 0.04 }, '<')
      .to({}, { duration: 1.6 });
  } else if (job === 'plan') {
    // Ticket → requirements → plan with its tasks — and it stops for your approval.
    tl.set([q('.b-req'), q('.b-plan')], { opacity: 0, y: 10 })
      .set([q('.b-rl'), q('.b-t'), q('.b-j')], { scaleX: 0 })
      .set([q('.b-box'), q('.b-w')], { opacity: 0, scale: 0.7 })
      .set(q('.b-gate'), { opacity: 0, y: 8 })
      .set([q('.b-a-w'), q('.b-b-w')], { opacity: 0 })
      .set(q('.b-step'), { opacity: (i: number) => (i === 0 ? 1 : 0.45), scale: 1 })
      .fromTo(q('.b-tk'), { scale: 0.96 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' });
    draw('b-a');
    spark('b-a', '>', 0.35);
    tl.to(q('.b-req'), { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, '<0.1')
      .to(q('.b-rl'), { scaleX: 1, duration: 0.28, stagger: 0.09, ease: 'power2.out' });
    draw('b-b');
    spark('b-b', '>', 0.5);
    tl.to(q('.b-plan'), { opacity: 1, y: 0, duration: 0.4, ease: 'power3.out' }, '<0.15')
      .to(q('.b-step')[1], { opacity: 1, scale: 1.06, duration: 0.2, yoyo: true, repeat: 1 }, '<')
      .set(q('.b-step')[1], { opacity: 1 })
      .to(q('.b-box'), { opacity: 1, scale: 1, stagger: 0.1, ...pop })
      .to(q('.b-j'), { scaleX: 1, duration: 0.18, stagger: 0.08 }, '-=0.25')
      .to(q('.b-t'), { scaleX: 1, duration: 0.26, stagger: 0.08, ease: 'power2.out' })
      .to(q('.b-w'), { opacity: 1, scale: 1, stagger: 0.07, ...pop })
      .to(q('.b-gate'), { opacity: 1, y: 0, duration: 0.4, ease: 'back.out(2)' }, '+=0.15')
      .to({}, { duration: 1.8 });
  } else if (job === 'run') {
    // Agents take a wave in parallel; the next wave starts from the tasks it waited for.
    const cells = (id: string) => q(`.c-${id} .c-cell`);
    const task = (id: string, at: string, d: number) =>
      tl
        .to(cells(id), { opacity: 0.92, duration: 0.08, stagger: d / CELLS }, at)
        .to(q(`.c-${id} .c-ok`), { scale: 1, ...pop }, '>')
        .to(q(`.c-${id}`), { borderColor: GOOD, duration: 0.2 }, '<');
    tl.set(q('.c-cell'), { opacity: 0 })
      .set(q('.c-ok'), { scale: 0 })
      .set(q('.c-t'), { clearProps: 'borderColor' })
      .set([q('.c-live0'), q('.c-live1'), q('.c-live2')], { opacity: 0.2 })
      .set(q('.c-bar'), { scaleX: 0 })
      .set(q('.c-count'), { opacity: 0.35 })
      .addLabel('w1', 0.3);
    tl.to([q('.c-live0'), q('.c-live1')], { opacity: 1, duration: 0.2 }, 'w1');
    spark('c-w0', 'w1', 0.4);
    spark('c-w1', 'w1', 0.4);
    task('T1', 'w1+=0.3', 0.8);
    task('T2', 'w1+=0.3', 1.05);
    tl.to(q('.c-bar'), { scaleX: 0.4, duration: 0.5 }, 'w1+=1.1').addLabel('w2', 'w1+=1.8');
    tl.to(q('.c-live2'), { opacity: 1, duration: 0.2 }, 'w2');
    spark('c-w2', 'w2', 0.4);
    spark('c-w3', 'w2', 0.4);
    spark('c-w5', 'w2', 0.5);
    spark('c-w4', 'w2+=0.1', 0.5);
    task('T3', 'w2+=0.35', 0.7);
    task('T4', 'w2+=0.35', 0.95);
    task('T5', 'w2+=0.6', 0.85);
    tl.to(q('.c-bar'), { scaleX: 1, duration: 0.7 }, 'w2+=1')
      .to(q('.c-count'), { opacity: 1, duration: 0.2 }, 'w2+=1.6')
      .to([q('.c-live0'), q('.c-live1'), q('.c-live2')], { opacity: 0.2, duration: 0.3 }, 'w2+=1.7')
      .to({}, { duration: 1.4 });
  } else {
    // A branch is cut, the pulse walks reproduce → fix → verify, red turns green, and it goes back.
    const node = q('.d-f');
    const ring = q('.d-n');
    tl.set([q('.d-out'), q('.d-back')], { strokeDasharray: 1, strokeDashoffset: 1 })
      .set([q('.d-name'), q('.d-merged')], { opacity: 0, y: -4 })
      .set(q('.d-merge'), { scale: 0, transformOrigin: '484px 40px' })
      .set(node, { scale: 0 })
      .set(q('.d-pulse'), { x: 0, opacity: 0 })
      .set([q('.d-bad'), q('.d-good')], { opacity: 0, x: -10 })
      .set(q('.d-fail'), { opacity: 0 })
      .set(q('.d-pass'), { opacity: 0, scale: 0.8 })
      .set(ring, { x: 0, scale: 1 })
      .to(q('.d-out'), { strokeDashoffset: 0, duration: 0.7, ease: 'power2.inOut' })
      .to(q('.d-name'), { opacity: 1, y: 0, duration: 0.25 }, '-=0.3')
      .to(q('.d-fail'), { opacity: 1, duration: 0.2 })
      .to(q('.d-bad'), { opacity: 1, x: 0, duration: 0.3, ease: 'power2.out' }, '<')
      .to(ring[0], { x: 3, duration: 0.05, repeat: 7, yoyo: true, ease: 'none' }, '<')
      .to(node[0], { scale: 1, ...pop })
      .set(q('.d-pulse'), { opacity: 1 })
      .to(q('.d-pulse'), { x: 130, duration: 0.4, ease: 'power4.inOut' })
      .to(node[1], { scale: 1, ...pop })
      .to(q('.d-good'), { opacity: 1, x: 0, duration: 0.35, ease: 'power2.out' }, '<')
      .to(q('.d-pulse'), { x: 260, duration: 0.4, ease: 'power4.inOut' }, '+=0.2')
      .set(q('.d-pulse'), { opacity: 0 })
      .to(node[2], { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.45)' })
      .to(q('.d-fail'), { opacity: 0, duration: 0.15 }, '<')
      .to(q('.d-pass'), { opacity: 1, scale: 1, ...pop }, '<0.1')
      .to(q('.d-back'), { strokeDashoffset: 0, duration: 0.45, ease: 'power2.inOut' }, '+=0.15')
      .to(q('.d-merge'), { scale: 1, ...pop })
      .to(q('.d-merged'), { opacity: 1, y: 0, duration: 0.25 }, '<')
      .to({}, { duration: 1.6 });
  }
  return tl;
}

/** Whether the stage should hold still: the OS setting, or the app's own quiet mode. */
export function prefersStill(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * The scene for `job`, playing. With reduced motion it renders its finished
 * frame and never starts a timeline — the drawing still says what the job is.
 */
export function JobScene({ job, tracker }: { job: JobId; tracker: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersStill()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(el, { opacity: 0, scale: 0.94, y: 14 }, { opacity: 1, scale: 1, y: 0, duration: 0.5, ease: 'power3.out' });
      build(job, el);
    }, el);
    return () => ctx.revert();
  }, [job]);

  return (
    <div ref={ref} key={job} className="relative w-[560px] h-[320px] shrink-0 select-none" aria-hidden>
      {job === 'ticket' && <TicketScene tracker={tracker} />}
      {job === 'plan' && <PlanScene />}
      {job === 'run' && <RunScene />}
      {job === 'hotfix' && <HotfixScene />}
    </div>
  );
}
