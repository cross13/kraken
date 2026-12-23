import { useEffect, useRef } from 'react';
import { getVoiceLevel } from '../../stores/voice';

/** What the orb can be doing. `thinking` is the transcriber at work. */
export type OrbState = 'idle' | 'listening' | 'thinking' | 'waiting' | 'speaking';

// The ring is Mochi's rim — the same cyan-to-magenta that edges the brand mark —
// and, like Mochi's body, it is a literal: it identifies the creature, so it
// does not follow the palette. Everything else here reads the theme.
const CYAN = '#3EF0FF';
const MAGENTA = '#FF3EA5';

const DOTS = 240;
const SPIKES = 96;

function token(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v ? `rgb(${v})` : fallback;
}

/**
 * The face of Voice mode: a sphere of dots inside a flow of radial spikes.
 *
 * Nothing on it is decoration. The **spikes are the sound** — the microphone's
 * loudness while listening, the rhythm of the reply while Octo speaks, a comet
 * sweeping the rim while it transcribes — and the **still orange ring** is the
 * one state that waits on the user. Monochrome while it works, orange when it
 * is your turn: the shell's own rule, drawn on a circle.
 *
 * A canvas rather than SVG or DOM: ~340 marks move every frame, and the level
 * is read straight from `getVoiceLevel()` so React never re-renders for it.
 * Under `prefers-reduced-motion` it draws one still frame per state.
 */
export function VoiceOrb({ state, size = 320 }: { state: OrbState; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const k = (size / 320) * dpr; // the drawing is authored in a 320 box
    const c = (size * dpr) / 2;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const heights = new Float32Array(SPIKES).fill(5);
    let lv = 0;
    let raf = 0;
    let frame = 0;
    let ink = '#f2f2f0';
    let dim = '#a2a4a8';
    let mark = '#ff5a1f';

    const draw = (tick: number, still: boolean) => {
      const st = stateRef.current;
      if (frame % 45 === 0) {
        ink = token(canvas, '--actbar-ink-strong', ink);
        dim = token(canvas, '--actbar-ink', dim);
        mark = token(canvas, '--actbar-mark', mark);
      }
      frame++;
      const loud = st === 'listening' || st === 'speaking';
      // A still frame shows the state at a representative loudness.
      const target = still ? (loud ? 0.7 : 0) : getVoiceLevel();
      lv = still ? target : lv + (target - lv) * 0.3;
      const quiet = st === 'idle' || st === 'waiting';
      const color = quiet ? dim : ink;

      g.clearRect(0, 0, canvas.width, canvas.height);

      // Mochi's rim: it swells with the sound.
      const rim = g.createLinearGradient(c - 92 * k, c, c + 92 * k, c);
      rim.addColorStop(0, CYAN);
      rim.addColorStop(1, MAGENTA);
      g.globalAlpha = quiet ? 0.4 : loud ? 0.55 + 0.45 * lv : 0.8;
      g.strokeStyle = rim;
      g.lineWidth = (1.5 + (loud ? 1.5 * lv : 0)) * k;
      g.beginPath();
      g.arc(c, c, (88 + (loud ? 4 * lv : 0)) * k, 0, Math.PI * 2);
      g.stroke();

      // The spikes: one per 3.75°, each easing toward where the sound puts it.
      g.strokeStyle = color;
      g.lineCap = 'round';
      g.lineWidth = 2 * k;
      for (let j = 0; j < SPIKES; j++) {
        const a = (j / SPIKES) * Math.PI * 2;
        let h = 5;
        if (st === 'listening') {
          const n = 0.5 + 0.5 * Math.sin(j * 1.7 + tick * 0.9 + Math.sin(j * 0.31 + tick * 0.13) * 3);
          h = 5 + 46 * lv * n * n;
        } else if (st === 'speaking') {
          h = 6 + 40 * lv * Math.abs(Math.sin(a * 4 + tick * 0.12));
        } else if (st === 'thinking') {
          const u = ((((a / (Math.PI * 2) - tick * 0.03) % 1) + 1) % 1);
          h = 5 + 40 * Math.pow(1 - u, 3);
        } else if (st === 'waiting') h = 7;
        heights[j] = still ? h : heights[j] + (h - heights[j]) * 0.35;
        const len = heights[j];
        const sx = Math.sin(a);
        const cy = -Math.cos(a);
        g.globalAlpha = quiet ? 0.55 : 0.45 + 0.55 * Math.min(1, len / 38);
        g.beginPath();
        g.moveTo(c + sx * 96 * k, c + cy * 96 * k);
        g.lineTo(c + sx * (96 + len) * k, c + cy * (96 + len) * k);
        g.stroke();
      }

      // The sphere: a Fibonacci lattice, nearer dots larger and brighter.
      const R = 78 * (1 + (loud ? 0.07 * lv : 0)) * k;
      g.fillStyle = color;
      for (let i = 0; i < DOTS; i++) {
        const y = 1 - (2 * (i + 0.5)) / DOTS;
        const r = Math.sqrt(1 - y * y);
        const a = i * 2.39996 + (st === 'thinking' ? tick * 0.05 : tick * 0.004);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const wave = st === 'speaking' ? 1 + 0.07 * lv * Math.sin(y * 10 + tick * 0.4) : 1;
        g.globalAlpha = 0.22 + (z + 1) * 0.3;
        g.beginPath();
        g.arc(c + x * R * wave, c + y * R * wave, ((1.8 + (z + 1) * 1.1) / 2) * k, 0, Math.PI * 2);
        g.fill();
      }

      // Your turn: still, and the only orange on the screen.
      if (st === 'waiting') {
        g.globalAlpha = 1;
        g.strokeStyle = mark;
        g.lineWidth = 2 * k;
        g.beginPath();
        g.arc(c, c, 116 * k, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    };

    let last = '';
    const loop = (now: number) => {
      if (reduce.matches) {
        // One frame per state, redrawn only when the state changes.
        if (stateRef.current !== last) {
          last = stateRef.current;
          draw(0, true);
        }
      } else {
        last = '';
        draw(now / 60, false);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return <canvas ref={ref} aria-hidden="true" style={{ width: size, height: size }} className="block" />;
}

/**
 * The last few seconds of loudness, newest on the right. The same number the
 * orb moves to, drawn as history — so a pause reads as a pause.
 */
export function VoiceWave({ active, bars = 56 }: { active: boolean; bars?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = bars * 7 - 4;
    const H = 56;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hist = new Float32Array(bars);
    let raf = 0;
    let lastPush = 0;
    let ink = '#f2f2f0';
    let frame = 0;

    const loop = (now: number) => {
      if (now - lastPush > 60) {
        lastPush = now;
        hist.copyWithin(0, 1);
        hist[bars - 1] = activeRef.current && !reduce.matches ? getVoiceLevel() : 0;
      }
      if (frame++ % 45 === 0) ink = token(canvas, '--actbar-ink-strong', ink);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = ink;
      for (let i = 0; i < bars; i++) {
        const v = hist[i];
        const h = (4 + 50 * v) * dpr;
        g.globalAlpha = 0.3 + 0.7 * v;
        g.beginPath();
        g.roundRect(i * 7 * dpr, (H * dpr - h) / 2, 3 * dpr, h, 1.5 * dpr);
        g.fill();
      }
      g.globalAlpha = 1;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bars]);

  return <canvas ref={ref} aria-hidden="true" style={{ width: bars * 7 - 4, height: 56 }} className="block max-w-full" />;
}
