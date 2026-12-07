import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { cn } from '../../lib/cn';
import { tr } from '../../lib/i18n';

/**
 * The four stories on Home's stage — one per job, drawn at 560×320 and scaled
 * by the stage. Only the scene on screen has a running timeline.
 *
 * Colour comes from the activity bar's tokens (`--actbar*`): they are the one
 * ground + ink pair every theme defines as a self-consistent dark-or-light
 * set, so the stage reads the same in all six without a palette of its own.
 * `--actbar-mark` is the signal, `--good` and `--danger` say done and broken.
 */
export type JobId = 'ticket' | 'plan' | 'run' | 'hotfix';

const paper = 'absolute rounded-xl bg-[rgb(var(--actbar-ink-strong))] shadow-[0_18px_40px_-18px_rgb(0_0_0/0.7)]';
const sunk = 'absolute rounded-xl border border-[rgb(var(--actbar-ink)/0.2)] bg-[rgb(var(--actbar-ink-strong)/0.05)]';
const line = 'absolute h-1.5 rounded-full bg-[rgb(var(--actbar)/0.16)] origin-left';
const head = 'absolute h-2 rounded-full bg-[rgb(var(--actbar))] origin-left';
const chip = 'absolute h-[22px] px-2 rounded-md text-[11px] font-semibold flex items-center whitespace-nowrap';
const chipPaper = `${chip} bg-[rgb(var(--actbar)/0.08)] text-[rgb(var(--actbar))]`;
const chipMark = `${chip} bg-[rgb(var(--actbar-mark))] text-white`;
const dot = 'absolute w-2.5 h-2.5 rounded-full bg-[rgb(var(--actbar-mark))] shadow-[0_0_0_5px_rgb(var(--actbar-mark)/0.22)]';

function Tick({ className, style }: { className: string; style: React.CSSProperties }) {
  return (
    <span className={cn('absolute w-3.5 h-3.5 rounded-full bg-good grid place-items-center', className)} style={style}>
      <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M1.5 4.2 3.3 6 6.5 2" />
      </svg>
    </span>
  );
}

const at = (left: number, top: number, width?: number, height?: number): React.CSSProperties => ({
  left,
  top,
  ...(width !== undefined ? { width } : {}),
  ...(height !== undefined ? { height } : {}),
});

function TicketScene({ tracker }: { tracker: string }) {
  return (
    <>
      <div className={cn(paper, 'a-card')} style={at(20, 26, 270, 268)}>
        <span className={chipPaper} style={at(16, 14)}>{tr('Draft', 'Borrador')}</span>
        <span className={cn(head, 'a-l')} style={at(16, 50, 190)} />
        <span className={cn(line, 'a-l')} style={at(16, 70, 232)} />
        <span className={cn(line, 'a-l')} style={at(16, 84, 214)} />
        <span className={cn(line, 'a-l')} style={at(16, 98, 150)} />
        {[148, 176, 204].map((top, i) => (
          <span key={top}>
            <Tick className="a-c" style={at(16, top)} />
            <span className={cn(line, 'a-l')} style={at(40, top + 4, [190, 168, 200][i])} />
          </span>
        ))}
      </div>
      <span className={cn(dot, 'a-dot')} style={at(286, 150)} />
      <div className={sunk} style={at(350, 26, 190, 268)} />
      <span className="absolute text-[11px] font-semibold text-[rgb(var(--actbar-ink-strong))] truncate" style={at(366, 42, 160)}>
        {tracker}
      </span>
      {[70, 98, 126].map((top) => (
        <span key={top} className={cn(chip, 'a-row bg-[rgb(var(--actbar-ink-strong)/0.08)]')} style={at(364, top, 162)}>
          <span className="h-1.5 w-20 rounded-full bg-[rgb(var(--actbar-ink)/0.35)]" />
        </span>
      ))}
      <span className={cn(chipMark, 'a-new !h-[30px]')} style={at(364, 154, 162)}>
        <span className="h-1.5 w-24 rounded-full bg-white/80" />
      </span>
    </>
  );
}

function PlanScene() {
  return (
    <>
      <div className={cn(paper, 'b-tk')} style={at(16, 96, 196, 120)}>
        <span className={chipPaper} style={at(14, 12)}>Ticket</span>
        <span className={head} style={at(14, 48, 150)} />
        <span className={line} style={at(14, 66, 166)} />
        <span className={line} style={at(14, 80, 120)} />
      </div>
      <span className={cn(chipMark, 'b-sub')} style={at(30, 226)}>↳ plan</span>
      <svg className="absolute inset-0 overflow-visible" viewBox="0 0 560 320" aria-hidden>
        <path className="b-wire" pathLength={1} d="M212 156 H290" fill="none" stroke="rgb(var(--actbar-mark))" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div className={cn(paper, 'b-plan')} style={at(290, 20, 254, 280)}>
        <span className="absolute font-mono text-[11px] font-semibold text-[rgb(var(--actbar))]" style={at(16, 14)}>plan.md</span>
        {[16, 96, 176].map((left, i) => (
          <span
            key={left}
            className={cn(chip, 'b-box justify-center', i === 0 ? 'bg-[rgb(var(--actbar))]' : 'bg-[rgb(var(--actbar)/0.08)]')}
            style={at(left, 42, 62)}
          >
            <span className={cn('h-1.5 w-7 rounded-full', i === 0 ? 'bg-[rgb(var(--actbar-ink-strong))]' : 'bg-[rgb(var(--actbar)/0.5)]')} />
          </span>
        ))}
        <span className={cn(line, 'b-j !h-0.5')} style={at(78, 51, 18)} />
        <span className={cn(line, 'b-j !h-0.5')} style={at(158, 51, 18)} />
        <span className={cn(line, 'b-t')} style={at(16, 84, 200)} />
        <span className={cn(line, 'b-t')} style={at(16, 98, 160)} />
        {(
          [
            [16, 146, 'T1', 46], [108, 146, 'T2', 52], [16, 176, 'T3', 34], [88, 176, 'T4', 58], [16, 206, 'T5', 30],
          ] as const
        ).map(([left, top, id, w]) => (
          <span key={id} className={cn(chipPaper, 'b-w gap-1.5')} style={at(left, top)}>
            {id}
            <span className="h-1.5 rounded-full bg-[rgb(var(--actbar)/0.3)]" style={{ width: w }} />
          </span>
        ))}
        <span className={cn(chip, 'b-ok bg-good/15 text-good gap-1.5')} style={at(16, 242)}>
          <span className="w-1.5 h-1.5 rounded-full bg-good" />
          <span className="h-1.5 w-24 rounded-full bg-good/50" />
        </span>
      </div>
    </>
  );
}

const RUN_TASKS: [number, number, number, string][] = [
  [70, 34, 220, 'T1'], [300, 34, 220, 'T2'],
  [70, 114, 140, 'T3'], [220, 114, 140, 'T4'], [370, 114, 150, 'T5'],
  [70, 194, 450, 'T6'],
];

function RunScene() {
  return (
    <>
      {[44, 124, 204].map((top, i) => (
        <span key={top} className="absolute w-[54px] text-right text-[11px] font-semibold text-[rgb(var(--actbar-ink))]" style={at(0, top)}>
          Wave {i + 1}
        </span>
      ))}
      {RUN_TASKS.map(([left, top, width, id]) => (
        <span key={id}>
          <span
            className="c-t absolute h-[34px] rounded-[9px] overflow-hidden border border-[rgb(var(--actbar-ink)/0.25)] bg-[rgb(var(--actbar-ink-strong)/0.05)] flex items-center gap-2 px-2.5 text-[11.5px] font-semibold text-[rgb(var(--actbar-ink-strong))]"
            style={at(left, top, width)}
          >
            <i className="absolute inset-0 bg-good/45 origin-left" />
            <span className="relative">{id}</span>
            <span className="relative h-1.5 rounded-full bg-[rgb(var(--actbar-ink)/0.4)]" style={{ width: Math.min(width - 90, 120) }} />
          </span>
          <Tick className="c-ok" style={at(left + width - 22, top + 10)} />
        </span>
      ))}
      <span className={cn(dot, 'c-a1')} style={at(76, 22)} />
      <span className={cn(dot, 'c-a2')} style={at(306, 22)} />
      <div className="absolute h-1.5 rounded-full overflow-hidden bg-[rgb(var(--actbar-ink)/0.2)]" style={at(70, 262, 450)}>
        <span className="c-bar block h-full bg-good origin-left" />
      </div>
    </>
  );
}

function HotfixScene() {
  return (
    <>
      {(
        [[56, 'Requirements'], [166, 'Clarify'], [236, 'Plan'], [296, 'Build'], [358, 'Ship']] as const
      ).map(([left, label]) => (
        <span
          key={label}
          className="d-cut absolute h-6 px-2.5 rounded-full border border-[rgb(var(--actbar-ink)/0.3)] text-[11.5px] text-[rgb(var(--actbar-ink))] flex items-center"
          style={at(left, 22)}
        >
          {label}
        </span>
      ))}
      <span className="d-strike absolute h-0.5 bg-[rgb(var(--actbar-ink))] origin-left" style={at(48, 33, 366)} />
      <span className="absolute h-0.5 bg-[rgb(var(--actbar-ink)/0.25)]" style={at(117, 130, 326)} />
      <span className={cn(dot, 'd-pulse')} style={at(112, 126)} />
      {[90, 253, 416].map((left, i) => (
        <span
          key={left}
          className="d-n absolute w-[54px] h-[54px] rounded-full border-2 border-[rgb(var(--actbar-ink)/0.5)] bg-[rgb(var(--actbar))]"
          style={at(left, 104)}
        >
          <i className={cn('d-f absolute inset-1.5 rounded-full', i === 2 ? 'bg-good' : 'bg-[rgb(var(--actbar-mark))]')} />
        </span>
      ))}
      {(
        [[117, tr('Reproduce', 'Reproducir')], [280, tr('Fix', 'Arreglar')], [443, tr('Verify', 'Verificar')]] as const
      ).map(([left, label]) => (
        <span
          key={label}
          className="absolute -translate-x-1/2 text-[13px] font-semibold text-[rgb(var(--actbar-ink-strong))] whitespace-nowrap"
          style={at(left, 168)}
        >
          {label}
        </span>
      ))}
      <span className="d-bad absolute h-[34px] rounded-[9px] px-3 flex items-center font-mono text-[12.5px] bg-bad/20 text-[rgb(var(--actbar-ink-strong))]" style={at(70, 216, 420)}>
        - total = {tr('price', 'precio')}
      </span>
      <span className="d-good absolute h-[34px] rounded-[9px] px-3 flex items-center font-mono text-[12.5px] bg-good/20 text-[rgb(var(--actbar-ink-strong))]" style={at(70, 256, 420)}>
        + total = {tr('price × quantity', 'precio × cantidad')}
      </span>
    </>
  );
}

const pop = { duration: 0.34, ease: 'back.out(2.6)' };

/** Each job's story as a looping timeline, built against the scene's own nodes. */
function build(job: JobId, el: HTMLElement): gsap.core.Timeline {
  const q = gsap.utils.selector(el);
  const tl = gsap.timeline({ repeat: -1, repeatDelay: 1 });
  if (job === 'ticket') {
    // The ticket writes itself, earns its checks, and lands in the tracker.
    tl.set(q('.a-l'), { scaleX: 0 })
      .set(q('.a-c'), { scale: 0 })
      .set(q('.a-dot'), { opacity: 0, x: 0, y: 0, scale: 1 })
      .set(q('.a-new'), { opacity: 0, scale: 0.6, y: -10 })
      .set(q('.a-card'), { y: 0, rotation: 0 })
      .to(q('.a-l'), { scaleX: 1, duration: 0.38, ease: 'power2.out', stagger: 0.13 })
      .to(q('.a-c'), { scale: 1, stagger: 0.16, ...pop }, '-=0.5')
      .to(q('.a-card'), { y: -6, rotation: -1.2, duration: 0.28, ease: 'power2.out' })
      .to(q('.a-dot'), { opacity: 1, duration: 0.08 }, '<')
      .to(q('.a-dot'), { x: 78, y: 12, duration: 0.55, ease: 'power3.inOut' })
      .to(q('.a-dot'), { scale: 2.6, opacity: 0, duration: 0.25, ease: 'power1.out' })
      .to(q('.a-new'), { opacity: 1, scale: 1, y: 0, duration: 0.5, ease: 'back.out(2.2)' }, '<')
      .to(q('.a-card'), { y: 0, rotation: 0, duration: 0.4, ease: 'power2.inOut' }, '<')
      .to(q('.a-row'), { x: 3, duration: 0.12, yoyo: true, repeat: 1, stagger: 0.04 }, '<')
      .to({}, { duration: 1.3 });
  } else if (job === 'plan') {
    // The ticket grows a plan piece by piece, and gets it back as its own.
    tl.set(q('.b-wire'), { strokeDasharray: 1, strokeDashoffset: 1 })
      .set(q('.b-plan'), { opacity: 0, x: 26, scale: 0.96 })
      .set([q('.b-box'), q('.b-w'), q('.b-ok'), q('.b-sub')], { opacity: 0, scale: 0.6 })
      .set([q('.b-j'), q('.b-t')], { scaleX: 0 })
      .set(q('.b-sub'), { y: -14 })
      .fromTo(q('.b-tk'), { scale: 0.96 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' })
      .to(q('.b-wire'), { strokeDashoffset: 0, duration: 0.45, ease: 'power2.inOut' })
      .to(q('.b-plan'), { opacity: 1, x: 0, scale: 1, duration: 0.45, ease: 'power3.out' }, '-=0.15')
      .to(q('.b-box'), { opacity: 1, scale: 1, stagger: 0.12, ...pop })
      .to(q('.b-j'), { scaleX: 1, duration: 0.2, stagger: 0.1 }, '-=0.3')
      .to(q('.b-t'), { scaleX: 1, duration: 0.3, stagger: 0.1, ease: 'power2.out' })
      .to(q('.b-w'), { opacity: 1, scale: 1, stagger: 0.1, ...pop })
      .to(q('.b-ok'), { opacity: 1, scale: 1, ...pop }, '+=0.1')
      .to(q('.b-sub'), { opacity: 1, scale: 1, y: 0, duration: 0.5, ease: 'back.out(2.4)' }, '+=0.15')
      .to({}, { duration: 1.5 });
  } else if (job === 'run') {
    // Two agents work each wave in parallel; a task ticks as it lands.
    const fill = q('.c-t i');
    const ok = q('.c-ok');
    const box = q('.c-t');
    const a1 = q('.c-a1');
    const a2 = q('.c-a2');
    const run = (i: number, when: string, d: number) =>
      tl
        .to(fill[i], { scaleX: 1, duration: d, ease: 'power1.inOut' }, when)
        .to(ok[i], { scale: 1, ...pop }, '>-0.05')
        .to(box[i], { borderColor: 'rgb(var(--good))', duration: 0.2 }, '<');
    const go = (who: Element[], x: number, y: number, when: string) =>
      tl.to(who, { x, y, duration: 0.35, ease: 'power3.inOut' }, when);
    tl.set(fill, { scaleX: 0 })
      .set(ok, { scale: 0 })
      .set(box, { clearProps: 'borderColor' })
      .set([a1, a2], { x: 0, y: 0, opacity: 1 })
      .set(q('.c-bar'), { scaleX: 0 });
    tl.addLabel('w1', 0.2);
    run(0, 'w1', 0.9);
    run(1, 'w1', 1.1);
    tl.to(q('.c-bar'), { scaleX: 0.33, duration: 0.5 }, 'w1+=0.8');
    tl.addLabel('w2', 'w1+=1.5');
    go(a1, 0, 80, 'w2');
    go(a2, -80, 80, 'w2');
    run(2, 'w2+=0.3', 0.7);
    run(3, 'w2+=0.3', 0.9);
    go(a1, 300, 80, 'w2+=1.3');
    run(4, 'w2+=1.6', 0.7);
    tl.to(q('.c-bar'), { scaleX: 0.83, duration: 0.6 }, 'w2+=1.4');
    tl.addLabel('w3', 'w2+=2.6');
    go(a1, 0, 160, 'w3');
    go(a2, 150, 160, 'w3');
    run(5, 'w3+=0.3', 1);
    tl.to(q('.c-bar'), { scaleX: 1, duration: 0.5 }, 'w3+=0.9');
    tl.to([a1, a2], { opacity: 0, duration: 0.3 }, 'w3+=1.5').to({}, { duration: 1.2 });
  } else {
    // The long path is struck out; the pulse jumps three nodes, red turns green.
    const node = q('.d-f');
    const ring = q('.d-n');
    tl.set(q('.d-strike'), { scaleX: 0 })
      .set(q('.d-cut'), { opacity: 1 })
      .set(node, { scale: 0 })
      .set(q('.d-pulse'), { x: 0, opacity: 0 })
      .set([q('.d-bad'), q('.d-good')], { opacity: 0, x: -10 })
      .set(ring, { x: 0, scale: 1 })
      .to(q('.d-strike'), { scaleX: 1, duration: 0.5, ease: 'power3.inOut' })
      .to(q('.d-cut'), { opacity: 0.55, duration: 0.3 }, '<0.2')
      .to(q('.d-bad'), { opacity: 1, x: 0, duration: 0.3, ease: 'power2.out' })
      .to(ring[0], { x: 3, duration: 0.05, repeat: 7, yoyo: true, ease: 'none' }, '<')
      .to(node[0], { scale: 1, ...pop })
      .set(q('.d-pulse'), { opacity: 1 })
      .to(q('.d-pulse'), { x: 163, duration: 0.4, ease: 'power4.inOut' })
      .to(node[1], { scale: 1, ...pop })
      .to(q('.d-good'), { opacity: 1, x: 0, duration: 0.35, ease: 'power2.out' }, '<')
      .to(q('.d-pulse'), { x: 326, duration: 0.4, ease: 'power4.inOut' }, '+=0.15')
      .set(q('.d-pulse'), { opacity: 0 })
      .to(node[2], { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.45)' })
      .to(ring[2], { scale: 1.12, duration: 0.18, yoyo: true, repeat: 1, ease: 'power1.out' }, '<')
      .to({}, { duration: 1.4 });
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
