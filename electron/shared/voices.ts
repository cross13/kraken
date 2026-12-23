/**
 * The voices the local speech engine can speak with.
 *
 * All of them are in the one Kokoro model the user installs
 * (`~/.octo/voice/jarvis-lvm`): the stock voice packs in `voices-v1.0.bin` plus
 * the package's own `jarvis-prime` blend. Octo ships none of it and downloads
 * nothing — this list only names what is already in that file.
 *
 * **Every voice speaks English.** Octo's replies are English lines; a
 * Japanese voice pack gives them a Japanese speaker's timbre and accent, with
 * English pronunciation (`lang`). Replying *in* Japanese would be a different
 * feature — the lines themselves would have to be translated.
 *
 * Every one of these is a synthetic stock voice, not a recording or a clone of
 * a real person. Keep it that way.
 *
 * Dependency-free: imported by the main process and the renderer.
 */
export interface LocalVoice {
  /** the voice id the engine takes — an allowlist: nothing else is ever sent to the worker */
  id: string;
  label: string;
  /** what it sounds like, as [en, es] */
  note: [string, string];
  /** phonemiser for the (English) reply lines */
  lang: 'en-us' | 'en-gb';
  speed: number;
  /** `jarvis` = the package's measured butler delivery (pauses, slowed last clause); `off` = plain */
  style: 'jarvis' | 'off';
}

const en = (id: string, label: string, note: [string, string], lang: 'en-us' | 'en-gb' = 'en-us'): LocalVoice => ({
  id,
  label,
  note,
  lang,
  speed: 1,
  style: 'off',
});

/**
 * The English voices are the list OpenJarvis curates for its own Kokoro backend
 * (`openjarvis/speech/kokoro_tts.py`, Apache-2.0), in its order and with its
 * defaults — `af_heart` first, speed 1.0, plain delivery — so Octo sounds like
 * that project out of the box. The Japanese packs and the Jarvis LVM blend stay
 * as choices.
 */
export const LOCAL_VOICES: LocalVoice[] = [
  en('af_heart', 'Heart', ['American, female — the OpenJarvis voice', 'estadounidense, femenina: la voz de OpenJarvis']),
  en('af_bella', 'Bella', ['American, female', 'estadounidense, femenina']),
  en('af_nicole', 'Nicole', ['American, female, hushed', 'estadounidense, femenina, susurrada']),
  en('af_sarah', 'Sarah', ['American, female', 'estadounidense, femenina']),
  en('af_sky', 'Sky', ['American, female', 'estadounidense, femenina']),
  en('am_adam', 'Adam', ['American, male', 'estadounidense, masculina']),
  en('am_michael', 'Michael', ['American, male', 'estadounidense, masculina']),
  en('bf_emma', 'Emma', ['British, female', 'británica, femenina'], 'en-gb'),
  en('bf_isabella', 'Isabella', ['British, female', 'británica, femenina'], 'en-gb'),
  en('bm_george', 'George', ['British, male', 'británica, masculina'], 'en-gb'),
  en('bm_lewis', 'Lewis', ['British, male', 'británica, masculina'], 'en-gb'),
  { id: 'jarvis-prime', label: 'Jarvis', note: ['British butler, male, measured', 'mayordomo británico, masculina, pausada'], lang: 'en-gb', speed: 0.95, style: 'jarvis' },
  en('jf_alpha', 'Alpha', ['Japanese, female', 'japonesa, femenina']),
  en('jf_gongitsune', 'Gongitsune', ['Japanese, female, soft', 'japonesa, femenina, suave']),
  en('jf_nezumi', 'Nezumi', ['Japanese, female, light', 'japonesa, femenina, aguda']),
  en('jf_tebukuro', 'Tebukuro', ['Japanese, female, warm', 'japonesa, femenina, cálida']),
  en('jm_kumo', 'Kumo', ['Japanese, male', 'japonesa, masculina']),
];

export const DEFAULT_LOCAL_VOICE = 'af_heart';

/** The voice for an id, or the default for anything not on the list. */
export function localVoice(id: string | null | undefined): LocalVoice {
  return LOCAL_VOICES.find((v) => v.id === id) ?? LOCAL_VOICES.find((v) => v.id === DEFAULT_LOCAL_VOICE)!;
}
