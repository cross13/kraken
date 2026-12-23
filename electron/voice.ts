import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { VoiceLanguage, VoiceTranscript } from './shared/types.js';

/**
 * Voice mode's ears: speech to text **on this machine**, through the user's
 * local whisper.cpp CLI.
 *
 * It follows the rule the rest of Octo follows for `claude` and `gh`: use the
 * tool already installed instead of shipping a copy or calling a service. That
 * is also the only shape the app's CSP allows (it reaches no origin but
 * Anthropic's), and it is what lets the screen say "your voice is transcribed
 * on this computer" and mean it — the recording never leaves the process tree.
 *
 * One utterance = one WAV = one short-lived process. The file lives in the
 * app's own data folder for the length of the call and is removed in `finally`.
 */

/** whisper.cpp's CLI, under the names Homebrew has given it over time. */
const ENGINE_BINARIES = ['whisper-cli', 'whisper-cpp'];

/** One minute of 16 kHz mono 16-bit audio is ~1.9 MB; nothing legitimate is near this. */
const MAX_WAV_BYTES = 12 * 1024 * 1024;
const TRANSCRIBE_TIMEOUT_MS = 90_000;

export function detectVoiceEngine(env: NodeJS.ProcessEnv): { found: boolean; binary?: string } {
  for (const bin of ENGINE_BINARIES) {
    try {
      // `--help` exits 0 on current builds and non-zero on some older ones;
      // either way a process that started is a binary that exists.
      const res = spawnSync(bin, ['--help'], { env, encoding: 'utf8', timeout: 5000 });
      if (!res.error) return { found: true, binary: bin };
    } catch {
      // try the next name
    }
  }
  return { found: false };
}

/** Smaller first: a dictated command is one sentence, and latency is the whole feel. */
// `small` first: measured on this app's own commands it is the smallest model
// that gets Spanish imperatives right ("Pará T3" came back as "para el centro"
// from `base`), and an utterance still takes well under a second.
const MODEL_PREFERENCE = ['small', 'base', 'medium', 'large', 'tiny'];

/**
 * Whisper's "initial prompt": the vocabulary it should expect. It is what turns
 * "para Tetris" into "Pará T3" and "armado un lambo" into "Armá un plan".
 *
 * **Only with a fixed language.** With `auto`, noise plus this prompt made the
 * model *recite the prompt* ("make a plan, stop T2, run all tasks") — an
 * invented command. With the language fixed, 28 noise recordings produced only
 * bracketed annotations, which `cleanTranscript` drops. So `auto` gets none.
 */
const VOCABULARY: Record<Exclude<VoiceLanguage, 'auto'>, string> = {
  es: 'Octo, spec, plan, hotfix, bugfix, build, Assistant, T1, T2, T3, ticket, tracker. Armá un plan, pará T3, corré todas las tareas, abrí el spec, arreglá el login, buen día, buscá el próximo ticket, hacé el plan, ejecutá el plan, continuá con la tarea, reintentá T2, el segundo, con ticket, solo el plan, confirmar, cancelar.',
  en: 'Octo, spec, plan, hotfix, bugfix, build, Assistant, T1, T2, T3, ticket, tracker. Make a plan, stop T3, run all tasks, open the spec, fix the login, good morning, find the next ticket, make the plan, run the plan, continue, retry T2, the second, ticket first, plan only, confirm, cancel.',
};

/**
 * The model to transcribe with: the configured file when it exists, else the
 * first usable `ggml-*.bin` in the folders people actually put them in.
 * Homebrew's `for-tests-*` stubs are skipped — they load and transcribe nothing.
 */
export function findVoiceModel(home: string, configured: string | null): { path: string | null; exists: boolean } {
  if (configured) return { path: configured, exists: existsSync(configured) };
  const dirs = [
    path.join(home, '.octo', 'voice'),
    path.join(home, '.cache', 'whisper'),
    path.join(home, '.cache', 'whisper.cpp'),
    '/opt/homebrew/share/whisper-cpp',
    '/usr/local/share/whisper-cpp',
  ];
  const found: string[] = [];
  for (const dir of dirs) {
    try {
      for (const f of readdirSync(dir)) {
        if (/^ggml-.*\.bin$/.test(f) && !f.startsWith('for-tests')) found.push(path.join(dir, f));
      }
    } catch {
      // folder not there
    }
  }
  if (found.length === 0) return { path: null, exists: false };
  const rank = (p: string) => {
    const i = MODEL_PREFERENCE.findIndex((m) => path.basename(p).includes(m));
    return i === -1 ? MODEL_PREFERENCE.length : i;
  };
  found.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return { path: found[0], exists: true };
}

/** RIFF/WAVE and nothing else — the renderer encodes it, but the bytes cross a boundary. */
function isWav(buf: Uint8Array): boolean {
  if (buf.byteLength < 44) return false;
  const tag = (o: number) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
  return tag(0) === 'RIFF' && tag(8) === 'WAVE';
}

/**
 * whisper prints non-speech as bracketed or parenthesised tokens
 * (`[BLANK_AUDIO]`, `(music)`), one segment per line. A command is the words.
 */
export function cleanTranscript(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function transcribeWav(opts: {
  binary: string;
  model: string;
  wav: Uint8Array;
  language: VoiceLanguage;
  env: NodeJS.ProcessEnv;
  /** a folder Octo owns; created if missing */
  tmpDir: string;
}): Promise<VoiceTranscript> {
  const { binary, model, wav, language, env, tmpDir } = opts;
  if (!(wav instanceof Uint8Array) || !isWav(wav)) return { ok: false, error: 'Not a WAV recording.' };
  if (wav.byteLength > MAX_WAV_BYTES) return { ok: false, error: 'The recording is too long.' };
  if (!existsSync(model)) return { ok: false, error: `Model file not found: ${model}` };

  await fs.mkdir(tmpDir, { recursive: true });
  const file = path.join(tmpDir, `utterance-${randomUUID()}.wav`);
  const started = Date.now();
  try {
    await fs.writeFile(file, wav, { mode: 0o600 });
    const text = await new Promise<string>((resolve, reject) => {
      // Arguments as an array, never a shell string: the model path is user-chosen.
      const args = ['-m', model, '-f', file, '-l', language, '-nt', '-np'];
      if (language !== 'auto') args.push('--prompt', VOCABULARY[language]);
      const child = spawn(binary, args, { env });
      let out = '';
      let err = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Transcription timed out.'));
      }, TRANSCRIBE_TIMEOUT_MS);
      child.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')));
      child.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')));
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(out);
        else reject(new Error(err.trim().split('\n').pop() || `The transcriber exited with code ${code}.`));
      });
    });
    return { ok: true, text: cleanTranscript(text), ms: Date.now() - started };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await fs.rm(file, { force: true }).catch(() => undefined);
  }
}
