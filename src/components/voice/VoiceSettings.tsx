import { useEffect, useState } from 'react';
import { Check, CircleAlert, Ear, RefreshCw, Volume2 } from 'lucide-react';
import type {
  VoiceLanguage,
  VoiceSettings as Settings,
  VoiceSpeechEngine,
  VoiceStatus,
} from '../../../electron/shared/types';
import { LOCAL_VOICES, localVoice } from '../../../electron/shared/voices';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { pickVoice, speak, voicesReady } from '../../lib/voiceSpeak';
import { speakOptions, useVoice } from '../../stores/voice';
import { Switch } from '../ui/switch-clean';

const SUB = 'flex items-center gap-1.5 mb-2 text-[11px] uppercase tracking-wider text-ink-300 font-semibold';
const BTN = 'h-7 px-2.5 rounded-md bg-ink-800 text-[11.5px] text-ink-100 hover:bg-ink-700 disabled:opacity-40 transition';
const SELECT = 'h-7 max-w-[220px] rounded-md bg-ink-800 px-2 text-[11.5px] text-ink-100 outline-none focus:ring-1 focus:ring-accent';

/**
 * Settings › Voice. Two halves, because Voice mode has two organs
 * that fail independently: **hearing** (a local whisper.cpp CLI + a model file
 * + the OS's microphone permission — each verified, none assumed) and
 * **speaking** (the system synthesiser, which needs nothing installed).
 */
export function VoiceSettings({ box }: { box: string }) {
  const t = useT();
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [checking, setChecking] = useState(false);
  const [testing, setTesting] = useState(false);

  const refresh = async () => {
    setChecking(true);
    try {
      // Through the store, so an open Voice mode sees the same answer.
      setStatus(await useVoice.getState().refreshStatus());
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void refresh();
    void voicesReady().then(setVoices);
  }, []);

  const save = async (patch: Partial<Settings>) => {
    await window.octo.voice.setSettings(patch);
    await refresh();
  };

  if (!status) return null;
  const s = status.settings;
  const jarvisOn = s.speechEngine === 'jarvis' && status.jarvis.found;
  const test = () => {
    setTesting(true);
    void speak('At your service. Shall I proceed with the plan?', { ...speakOptions(status), onLevel: undefined, onSystemStart: undefined }).finally(
      () => setTesting(false)
    );
  };
  const british = voices.filter((v) => /^en[-_]GB/i.test(v.lang));
  const others = voices.filter((v) => !/^en[-_]GB/i.test(v.lang));
  const current = pickVoice(s.voiceName);
  const micWords: Record<VoiceStatus['mic'], string> = {
    granted: t('allowed', 'permitido'),
    denied: t('refused: allow Octo in System Settings › Privacy › Microphone', 'rechazado: permitile a Octo en Ajustes del Sistema › Privacidad › Micrófono'),
    restricted: t('restricted by this computer’s policy', 'restringido por la política de esta computadora'),
    'not-determined': t('not asked yet', 'todavía no se pidió'),
    unknown: t('asked the first time you talk', 'se pide la primera vez que hablás'),
  };

  const line = (ok: boolean, title: string, detail: React.ReactNode, action?: React.ReactNode) => (
    <div className="flex items-start gap-2">
      <span className={cn('mt-0.5 shrink-0', ok ? 'text-good' : 'text-warn')}>
        {ok ? <Check size={13} /> : <CircleAlert size={13} />}
      </span>
      <div className="flex-1 min-w-0">
        <div className="text-xs font-medium text-ink-50">{title}</div>
        <div className="text-[10.5px] text-ink-400 leading-snug break-words">{detail}</div>
      </div>
      {action}
    </div>
  );

  return (
    <>
      <section>
        <h3 className={SUB}>
          <Ear size={12} />
          {t('Hearing', 'Escuchar')}
        </h3>
        <div className={cn(box, 'p-3 space-y-3')}>
          {line(
            status.engine.found,
            'whisper.cpp',
            status.engine.found ? (
              <>
                {t('Found', 'Encontrado')}: <code className="font-mono">{status.engine.binary}</code>
              </>
            ) : (
              <>
                {t('Not installed. Octo transcribes on this computer and ships no transcriber', 'No está instalado. Octo transcribe en esta computadora y no trae un transcriptor')}:{' '}
                <code className="font-mono">brew install whisper-cpp</code>
              </>
            )
          )}
          {line(
            status.model.exists,
            t('Model file', 'Archivo de modelo'),
            status.model.path ? (
              <>
                <code className="font-mono">{status.model.path}</code>
                {!status.model.exists && ` — ${t('this file is not there', 'ese archivo no está')}`}
                {status.model.exists && !s.modelPath && ` — ${t('found by itself', 'encontrado solo')}`}
              </>
            ) : (
              t(
                'None found. Download a ggml model (ggml-small.bin is the one to start with) from the whisper.cpp project and choose it.',
                'No se encontró ninguno. Bajá un modelo ggml (ggml-small.bin es el indicado para empezar) del proyecto whisper.cpp y elegilo.'
              )
            ),
            <div className="flex shrink-0 gap-1.5">
              <button className={BTN} onClick={() => void window.octo.voice.pickModel().then(() => refresh())}>
                {t('Choose…', 'Elegir…')}
              </button>
              {s.modelPath && (
                <button className={BTN} onClick={() => void save({ modelPath: null })}>
                  {t('Forget', 'Olvidar')}
                </button>
              )}
            </div>
          )}
          {line(
            status.mic === 'granted' || status.mic === 'unknown',
            t('Microphone', 'Micrófono'),
            micWords[status.mic],
            status.mic === 'not-determined' ? (
              <button className={cn(BTN, 'shrink-0')} onClick={() => void window.octo.voice.micAccess().then(() => refresh())}>
                {t('Ask now', 'Pedir ahora')}
              </button>
            ) : undefined
          )}
          <div className="flex items-center gap-2 border-t border-ink-800 pt-3">
            <label htmlFor="voice-language" className="flex-1 text-[10.5px] text-ink-400 leading-snug">
              {t(
                'Language you dictate in. Choose one: short commands come out right far more often than with Detect.',
                'Idioma en el que dictás. Elegí uno: los comandos cortos salen bien mucho más seguido que con Detectar.'
              )}
            </label>
            <select
              id="voice-language"
              className={SELECT}
              value={s.language}
              onChange={(e) => void save({ language: e.target.value as VoiceLanguage })}
            >
              <option value="auto">{t('Detect', 'Detectar')}</option>
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
            <button className={BTN} onClick={() => void refresh()} disabled={checking} aria-label={t('Check again', 'Revisar de nuevo')}>
              <RefreshCw size={12} className={checking ? 'animate-spin' : undefined} />
            </button>
          </div>
        </div>
      </section>

      <section>
        <h3 className={SUB}>
          <Volume2 size={12} />
          {t('Speaking', 'Hablar')}
        </h3>
        <div className={cn(box, 'p-3 space-y-3')}>
          <div>
            <Switch
              placement="end"
              size="sm"
              label={t('Read replies aloud', 'Leer las respuestas en voz alta')}
              description={t(
                  'Octo answers in English, in a few words, whatever language the interface is in. Off, the reply is only shown.',
                  'Octo responde en inglés, en pocas palabras, sea cual sea el idioma de la interfaz. Apagado, la respuesta solo se muestra.'
                )}
              checked={s.speak}
              onChange={(e) => void save({ speak: e.target.checked })}
            />
          </div>
          <div className="border-t border-ink-800 pt-3">
            <Switch
              placement="end"
              size="sm"
              label={t('Conversation', 'Conversación')}
              description={t(
                  'After Octo answers, it listens again by itself and stops when you stop talking, or after 5 seconds of silence. Off, the microphone opens only when you press.',
                  'Después de que Octo responde, vuelve a escuchar solo y corta cuando dejás de hablar, o a los 5 segundos de silencio. Apagado, el micrófono se abre solo cuando apretás.'
                )}
              checked={s.conversation}
              onChange={(e) => void save({ conversation: e.target.checked })}
            />
          </div>
          <div className="flex items-center gap-2 border-t border-ink-800 pt-3">
            <label htmlFor="voice-honorific" className="flex-1 text-[10.5px] text-ink-400 leading-snug">
              {t(
                'How Octo addresses you now and then ("sir", "boss"). Empty, it does not.',
                'Cómo te trata Octo cada tanto («sir», «boss»). Vacío, no lo hace.'
              )}
            </label>
            <input
              id="voice-honorific"
              key={s.honorific}
              defaultValue={s.honorific}
              maxLength={24}
              onBlur={(e) => e.target.value.trim() !== s.honorific && void save({ honorific: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              placeholder="sir"
              className={cn(SELECT, 'w-28')}
            />
          </div>
          <div className="flex items-center gap-2 border-t border-ink-800 pt-3">
            <label htmlFor="voice-engine" className="flex-1 text-[10.5px] text-ink-400 leading-snug">
              {t('Who speaks.', 'Quién habla.')}{' '}
              {jarvisOn
                ? t(
                    'The local voice is synthesised on this computer (Kokoro). The first reply waits a few seconds while it loads.',
                    'La voz local se sintetiza en esta computadora (Kokoro). La primera respuesta espera unos segundos mientras carga.'
                  )
                : s.speechEngine === 'jarvis'
                  ? t('The local voice is not installed, so the system voice speaks.', 'La voz local no está instalada, así que habla la voz del sistema.')
                  : t('The voice that comes with this computer.', 'La voz que trae esta computadora.')}
            </label>
            <select
              id="voice-engine"
              className={SELECT}
              value={s.speechEngine}
              onChange={(e) => void save({ speechEngine: e.target.value as VoiceSpeechEngine })}
            >
              <option value="jarvis">
                {t('Local voice', 'Voz local')}
                {status.jarvis.found ? '' : ` (${t('not installed', 'no instalada')})`}
              </option>
              <option value="system">{t('System voice', 'Voz del sistema')}</option>
            </select>
            {jarvisOn && (
              <button className={BTN} onClick={test} disabled={testing}>
                {testing ? t('Speaking…', 'Hablando…') : t('Test', 'Probar')}
              </button>
            )}
          </div>
          {jarvisOn && (
            <div className="flex items-center gap-2">
              <label htmlFor="voice-local" className="flex-1 text-[10.5px] text-ink-400 leading-snug">
                {t(
                  'Which voice. Heart is the one OpenJarvis speaks with. The replies stay in English with any of them.',
                  'Qué voz. Heart es con la que habla OpenJarvis. Las respuestas siguen en inglés con cualquiera.'
                )}
              </label>
              <select
                id="voice-local"
                className={SELECT}
                value={localVoice(s.localVoice).id}
                onChange={(e) => void save({ localVoice: e.target.value })}
              >
                {LOCAL_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} · {t(v.note[0], v.note[1])}
                  </option>
                ))}
              </select>
            </div>
          )}
          {s.speechEngine === 'jarvis' && !status.jarvis.found && (
            <p className="text-[10.5px] text-ink-400 leading-snug break-words">
              {t(
                'To install it, put the Jarvis LVM package with its own virtualenv (.venv) in',
                'Para instalarlo, poné el paquete Jarvis LVM con su propio virtualenv (.venv) en'
              )}{' '}
              <code className="font-mono">{status.jarvis.root}</code>. {t('The guide has the steps.', 'La guía tiene los pasos.')}
            </p>
          )}
          {!jarvisOn && (
            <div className="flex items-center gap-2">
              <label htmlFor="voice-name" className="flex-1 text-[10.5px] text-ink-400 leading-snug">
                {t('System voice. These are the ones installed on this computer.', 'Voz del sistema. Son las que están instaladas en esta computadora.')}
              </label>
              <select
                id="voice-name"
                className={SELECT}
                value={s.voiceName ?? ''}
                onChange={(e) => void save({ voiceName: e.target.value || null })}
              >
                <option value="">
                  {t('British English', 'Inglés británico')}
                  {current && !s.voiceName ? ` (${current.name})` : ''}
                </option>
                {british.length > 0 && (
                  <optgroup label="English (UK)">
                    {british.map((v) => (
                      <option key={v.voiceURI} value={v.name}>
                        {v.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {others.length > 0 && (
                  <optgroup label={t('Other voices', 'Otras voces')}>
                    {others.map((v) => (
                      <option key={v.voiceURI} value={v.name}>
                        {v.name} · {v.lang}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button className={BTN} onClick={test} disabled={testing}>
                {t('Test', 'Probar')}
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
