/**
 * The microphone, for the length of one utterance.
 *
 * Push-to-talk, not a hot mic: the stream is opened when the user starts
 * talking and its tracks are stopped the moment they finish, so the OS's
 * recording indicator is on only while Octo is actually listening.
 *
 * Samples are collected raw and encoded here as 16 kHz mono 16-bit WAV — the
 * one format whisper.cpp reads without ffmpeg — then handed to the main
 * process as bytes. A `ScriptProcessorNode` is used on purpose: an
 * `AudioWorklet` needs a module the CSP (`script-src 'self'`) has no blob for,
 * and a sentence of speech does not need the worklet's latency.
 */

export const VOICE_SAMPLE_RATE = 16_000;
/** A command is a sentence. Past this the capture ends itself. */
export const MAX_UTTERANCE_MS = 45_000;

export interface VoiceRecording {
  wav: Uint8Array;
  seconds: number;
  /** the loudest moment, 0–1: a recording that never left the floor is silence */
  peak: number;
}

/**
 * Hands-free endpointing, with OpenJarvis's numbers (`speech/voice_io.py`): the
 * utterance ends after 1.5 s of silence once something was said, and a capture
 * in which nobody speaks for 5 s gives up. A loudness threshold, not a model —
 * the same idea as theirs (RMS 500 of 32768 ≈ 0.015, ×6 on this scale).
 */
export const SILENCE_MS = 1500;
export const NO_SPEECH_MS = 5000;
const SPEECH_LEVEL = 0.09;

export interface AutoStop {
  /** speech, then silence: the utterance is over */
  onSilence: () => void;
  /** nobody spoke: there is no utterance */
  onNoSpeech: () => void;
}

export interface VoiceCapture {
  /** End the utterance and get the recording. */
  stop: () => Promise<VoiceRecording>;
  /** End it and throw the audio away. */
  cancel: () => void;
}

/** Average blocks of the source down to the target rate (a box filter: enough for speech). */
function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = end > start ? sum / (end - start) : 0;
  }
  return out;
}

export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const tag = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  tag(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  v.setUint32(16, 16, true); // PCM chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  tag(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/**
 * Open the microphone and start collecting. `onLevel` gets the loudness of
 * each block (0–1) — it is what the orb and the waveform move to.
 * Rejects when the microphone is refused or absent.
 */
export async function startVoiceCapture(
  onLevel: (level: number) => void,
  onLimit?: () => void,
  /** end the capture by itself; omitted while a key is held — releasing it is the end */
  auto?: AutoStop
): Promise<VoiceCapture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let peak = 0;
  let closed = false;
  const startedAt = performance.now();
  let lastLoudAt = 0;
  let ended = false;

  node.onaudioprocess = (e) => {
    const data = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    // RMS of speech sits around 0.05–0.2; scale it to something that fills 0–1.
    const level = Math.min(1, Math.sqrt(sum / data.length) * 6);
    if (level > peak) peak = level;
    onLevel(level);
    if (!auto || ended) return;
    const now = performance.now();
    if (level >= SPEECH_LEVEL) lastLoudAt = now;
    else if (lastLoudAt && now - lastLoudAt >= SILENCE_MS) {
      ended = true;
      auto.onSilence();
    } else if (!lastLoudAt && now - startedAt >= NO_SPEECH_MS) {
      ended = true;
      auto.onNoSpeech();
    }
  };
  source.connect(node);
  // The node only runs while connected to a destination; it writes silence.
  node.connect(ctx.destination);

  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(limit);
    node.onaudioprocess = null;
    source.disconnect();
    node.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
    onLevel(0);
  };
  const limit = setTimeout(() => onLimit?.(), MAX_UTTERANCE_MS);

  return {
    stop: async () => {
      const rate = ctx.sampleRate;
      close();
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(total);
      let o = 0;
      for (const c of chunks) {
        all.set(c, o);
        o += c.length;
      }
      const pcm = downsample(all, rate, VOICE_SAMPLE_RATE);
      return { wav: encodeWav(pcm, VOICE_SAMPLE_RATE), seconds: pcm.length / VOICE_SAMPLE_RATE, peak };
    },
    cancel: close,
  };
}
