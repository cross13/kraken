import { useUi } from '../stores/ui';

/**
 * The interface language — one switch for the whole app.
 *
 * It is the same `guideLang` the guides already follow (en / es, persisted), so
 * a screen and the guide that explains it never disagree. Strings are written
 * **in place, as a pair**: `t('Retry', 'Reintentar')`. There is deliberately no
 * key dictionary — a key file drifts from the screens it names, and a pair
 * cannot go missing in one language without the type checker saying so.
 *
 * Domain words stay untranslated in both languages because they are also file
 * names and identifiers the user sees on disk: spec, Requirements, Plan, Build,
 * Ship, PR, wave, agent, skill, hook, steering.
 */
export type Translate = (en: string, es: string) => string;

/** In a component: re-renders when the language changes. */
export function useT(): Translate {
  const lang = useUi((s) => s.guideLang);
  return (en, es) => (lang === 'es' ? es : en);
}

/** Outside React (stores, lib functions): reads the language at call time. */
export const tr: Translate = (en, es) => (useUi.getState().guideLang === 'es' ? es : en);
