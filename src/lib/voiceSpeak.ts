/**
 * Octo's voice. Two engines, both on this machine:
 *
 * - **`jarvis`** — the local Jarvis LVM voice (Kokoro, `jarvis-prime`), when
 *   the user has installed it: the main process synthesises a WAV
 *   (`voice:synthesize`) and it is played here through Web Audio. Because the
 *   samples pass through an analyser, the orb moves to the *real* loudness of
 *   the reply.
 * - **`system`** — the operating system's synthesiser, through
 *   `speechSynthesis`. Always there, and the fallback whenever the first is
 *   missing or fails; its audio cannot be tapped, so the caller is told when it
 *   starts and draws an envelope instead.
 *
 * Nothing is downloaded and nothing leaves the machine — the same constraint
 * the transcriber works under.
 *
 * The voice is British English by default, and Octo's spoken lines are written
 * in English whatever the interface language is: it is a character with one
 * way of speaking, not a string table. A user who wants another voice picks it
 * in Settings › Voice.
 */

import type { VoiceSpeechEngine } from '../../electron/shared/types';

/** Names the platforms ship for en-GB, in the order worth trying. */
const PREFERRED = ['Daniel', 'Arthur', 'Oliver', 'Malcolm', 'Google UK English Male', 'George', 'Ryan'];

export function listVoices(): SpeechSynthesisVoice[] {
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

/** Voices load asynchronously on some platforms; resolve once there is a list (or give up). */
export function voicesReady(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const now = listVoices();
  if (now.length > 0 || !('speechSynthesis' in window)) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.speechSynthesis.removeEventListener('voiceschanged', done);
      resolve(listVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    window.speechSynthesis.addEventListener('voiceschanged', done);
  });
}

export function pickVoice(voiceName: string | null): SpeechSynthesisVoice | null {
  const all = listVoices();
  if (voiceName) {
    const exact = all.find((v) => v.name === voiceName);
    if (exact) return exact;
  }
  const british = all.filter((v) => /^en[-_]GB/i.test(v.lang));
  for (const name of PREFERRED) {
    const hit = british.find((v) => v.name.includes(name));
    if (hit) return hit;
  }
  return british[0] ?? all.find((v) => /^en/i.test(v.lang)) ?? null;
}

export interface SpeakOptions {
  /** the system synthesiser's voice; null = the first British English one */
  voiceName: string | null;
  /** `jarvis` only speaks when `jarvisReady`; otherwise the system voice does */
  engine?: VoiceSpeechEngine;
  jarvisReady?: boolean;
  /** 0–1, every frame, while a Jarvis reply plays */
  onLevel?: (level: number) => void;
  /** the system synthesiser started: its loudness cannot be measured */
  onSystemStart?: () => void;
}

// Every `speak` and every `stopSpeaking` moves this on. A reply still being
// synthesised when the user starts talking again must not start playing.
let generation = 0;
let audio: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;

function speakWithSystem(text: string, opts: SpeakOptions): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    try {
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(opts.voiceName);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = 'en-GB';
      u.rate = 0.98;
      u.pitch = 0.92;
      u.onstart = () => opts.onSystemStart?.();
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      resolve();
    }
  });
}

/** Play one synthesised WAV. Resolves `false` when it could not be played at all. */
async function playWav(wav: Uint8Array, mine: number, onLevel?: (level: number) => void): Promise<boolean> {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') await audio.resume();
    // decodeAudioData detaches what it is given: hand it a copy of exactly these bytes.
    const bytes = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
    const buffer = await audio.decodeAudioData(bytes);
    if (mine !== generation) return true; // stopped while decoding: said nothing, on purpose
    const ctx = audio;
    const source = ctx.createBufferSource();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.buffer = buffer;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const samples = new Float32Array(analyser.fftSize);
    let raf = 0;
    const meter = () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
      // Speech sits around 0.05–0.2 RMS; scale it to the orb's 0–1.
      onLevel?.(Math.min(1, Math.sqrt(sum / samples.length) * 5.5));
      raf = requestAnimationFrame(meter);
    };
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
      playing = source;
      source.start();
      if (onLevel) raf = requestAnimationFrame(meter);
    });
    cancelAnimationFrame(raf);
    onLevel?.(0);
    if (playing === source) playing = null;
    source.disconnect();
    analyser.disconnect();
    return true;
  } catch {
    return false;
  }
}

/**
 * Say one line. Resolves when it has been said, or at once when speech is
 * unavailable — a reply is always also on screen, so silence loses nothing.
 */
export async function speak(text: string, opts: SpeakOptions = { voiceName: null }): Promise<void> {
  if (!text.trim()) return;
  stopSpeaking();
  const mine = generation;
  if (opts.engine === 'jarvis' && opts.jarvisReady) {
    const res = await window.octo.voice.synthesize(text).catch(() => null);
    if (mine !== generation) return;
    if (res?.ok && (await playWav(res.wav, mine, opts.onLevel))) return;
    if (mine !== generation) return;
    // Not installed after all, or it failed: the reply is still said.
  }
  await speakWithSystem(text, opts);
}

export function stopSpeaking(): void {
  generation++;
  try {
    playing?.stop();
  } catch {
    // already ended
  }
  playing = null;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // nothing was speaking
  }
}
