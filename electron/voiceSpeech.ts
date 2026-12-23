import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { VoiceSpeech } from './shared/types.js';
import { localVoice } from './shared/voices.js';

/**
 * Voice mode's mouth, second option: the **Jarvis LVM** voice — Kokoro-82M with
 * the `jarvis-prime` style vector — synthesised on this machine.
 *
 * Same rule as the ears (`voice.ts`): Octo ships none of it. The user installs
 * the package into `~/.octo/voice/jarvis-lvm` with its own virtualenv, Octo
 * finds it there, and the system synthesiser stays the fallback for everyone
 * who has not. It is a British butler *style* built from three stock Kokoro
 * voices, not a clone of anyone: nothing here should ever point at a model
 * trained on a real person's recordings.
 *
 * **One long-lived worker, not a process per line.** Loading the model costs
 * ~3 s; a line with it loaded costs 0.5–1.6 s. So the first request (or
 * `warm()`, called when Voice mode opens) starts a Python worker that keeps the
 * model in memory, takes one JSON line per reply on stdin and answers with the
 * WAV on stdout. It is killed after five idle minutes and on quit.
 *
 * The text travels on stdin, never in argv, and the worker's only argument is
 * the package folder.
 */

/** The package's own blend: the one file checked for, and the worker's fallback voice. */
const PRESET = 'jarvis-prime';
/** Replies are one or two sentences; this is a ceiling, not a target. */
const MAX_TEXT = 600;
const START_TIMEOUT_MS = 30_000;
const LINE_TIMEOUT_MS = 30_000;
const IDLE_MS = 5 * 60_000;

export interface JarvisInstall {
  found: boolean;
  /** where it is looked for, found or not — shown in Settings */
  root: string;
  python?: string;
}

/** Every file a line of speech needs. Checked, not assumed — a half-copied folder is "not found". */
export function detectJarvis(home: string): JarvisInstall {
  const root = path.join(home, '.octo', 'voice', 'jarvis-lvm');
  const python =
    process.platform === 'win32'
      ? path.join(root, '.venv', 'Scripts', 'python.exe')
      : path.join(root, '.venv', 'bin', 'python');
  const needed = [
    python,
    path.join(root, 'jarvis_lvm', 'engine.py'),
    path.join(root, 'models', 'kokoro-v1.0.int8.onnx'),
    path.join(root, 'voices', 'voices-v1.0.bin'),
    path.join(root, 'voices', `${PRESET}.npy`),
  ];
  return needed.every((p) => existsSync(p)) ? { found: true, root, python } : { found: false, root };
}

// The worker. `-I` keeps the user's PYTHON* variables and user site-packages
// out of it, so the package folder is put on the path by hand. Every line it
// prints for Octo carries an "octo" key; anything else on stdout (a library
// that prints) is ignored instead of breaking the protocol.
const WORKER = `
import sys, json, base64
root = sys.argv[1]
sys.path.insert(0, root)
from jarvis_lvm import JarvisLVM
model = JarvisLVM(root)
def send(obj):
    sys.stdout.write(json.dumps(obj) + "\\n")
    sys.stdout.flush()
try:
    # The first inference is the slow one (~1.3 s against ~0.5 s): spend it here.
    model.synthesize("Ready.", voice="${PRESET}", speed=1.0, style="off")
except Exception:
    pass
send({"octo": "ready"})
for line in sys.stdin:
    try:
        req = json.loads(line)
    except Exception:
        continue
    try:
        voice = req.get("voice")
        if voice not in model.voices:
            voice = "${PRESET}"
        res = model.synthesize(
            str(req.get("text", "")),
            voice=voice,
            speed=float(req.get("speed", 1.0)),
            lang=str(req.get("lang", "en-us")),
            style=str(req.get("style", "off")),
        )
        send({"octo": "wav", "id": req.get("id"), "wav": base64.b64encode(res.wav).decode("ascii")})
    except Exception as exc:
        send({"octo": "error", "id": req.get("id"), "error": str(exc)[:300]})
`;

type Pending = { resolve: (r: VoiceSpeech) => void; timer: NodeJS.Timeout; started: number };

export class JarvisSpeech {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<string, Pending>();
  private idle: NodeJS.Timeout | null = null;
  private buffer = '';

  constructor(
    private readonly home: () => string,
    private readonly env: () => NodeJS.ProcessEnv
  ) {}

  /** Load the model now, so the first reply does not pay for it. Never throws. */
  async warm(): Promise<boolean> {
    try {
      await this.start();
      return true;
    } catch {
      return false;
    }
  }

  /** `voiceId` is looked up in `LOCAL_VOICES`: an id that is not on the list speaks as the default. */
  async synthesize(text: string, voiceId?: string | null): Promise<VoiceSpeech> {
    const voice = localVoice(voiceId);
    const line = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '';
    if (!line) return { ok: false, error: 'Nothing to say.' };
    try {
      await this.start();
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    const child = this.child;
    if (!child) return { ok: false, error: 'The voice stopped.' };
    this.touch();
    const id = randomUUID();
    return new Promise<VoiceSpeech>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: 'The voice took too long.' });
        // A worker that missed a deadline is not trusted with the next line.
        this.stop();
      }, LINE_TIMEOUT_MS);
      this.pending.set(id, { resolve, timer, started: Date.now() });
      child.stdin.write(
        `${JSON.stringify({ id, text: line, voice: voice.id, speed: voice.speed, lang: voice.lang, style: voice.style })}\n`
      );
    });
  }

  stop(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    const child = this.child;
    this.child = null;
    this.ready = null;
    this.buffer = '';
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, error: 'The voice stopped.' });
    }
    this.pending.clear();
    if (child && child.exitCode === null) child.kill();
  }

  private touch(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    const install = detectJarvis(this.home());
    if (!install.found || !install.python) return Promise.reject(new Error('The Jarvis voice is not installed.'));
    const python = install.python;

    this.ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      let err = '';
      const child = spawn(python, ['-I', '-u', '-c', WORKER, install.root], { cwd: install.root, env: this.env() });
      this.child = child;
      const fail = (message: string) => {
        if (this.child === child) this.stop();
        else if (child.exitCode === null) child.kill();
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(message));
        }
      };
      const timer = setTimeout(() => fail('The voice did not start in time.'), START_TIMEOUT_MS);

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        this.buffer += chunk;
        let nl: number;
        while ((nl = this.buffer.indexOf('\n')) !== -1) {
          const raw = this.buffer.slice(0, nl);
          this.buffer = this.buffer.slice(nl + 1);
          if (!raw.startsWith('{')) continue;
          let msg: { octo?: string; id?: string; wav?: string; error?: string };
          try {
            msg = JSON.parse(raw);
          } catch {
            continue;
          }
          if (msg.octo === 'ready' && !settled) {
            settled = true;
            clearTimeout(timer);
            this.touch();
            resolve();
            continue;
          }
          const p = msg.id ? this.pending.get(msg.id) : undefined;
          if (!p || !msg.id) continue;
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          if (msg.octo === 'wav' && typeof msg.wav === 'string') {
            p.resolve({ ok: true, wav: new Uint8Array(Buffer.from(msg.wav, 'base64')), ms: Date.now() - p.started });
          } else p.resolve({ ok: false, error: msg.error || 'The voice failed.' });
        }
      });
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => {
        err = (err + chunk).slice(-600);
      });
      child.on('error', (e) => fail(e.message));
      child.on('exit', () => fail(err.trim().split('\n').pop() || 'The voice stopped.'));
    });
    // A failed start must not be remembered as the worker.
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }
}
