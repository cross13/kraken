import { create } from 'zustand';

// `signal` is the brand palette (Claude Design · "Paleta y Tokens"): green =
// execute & progress, violet = agent & wait, radius 0. The other three are the
// palettes from the original design (Octo Welcome.dc.html). The active theme
// is written to `<html data-theme>`, which swaps the CSS variables defined in
// styles.css — re-skinning the entire app at once.
//
// `brasa` / `brasa-dark` are the IDE-shell palettes (Claude Design · "Brasa"):
// paper + ink with one orange accent for what waits on you, and its charcoal
// counterpart. They are the default since the IDE-shell refactor.
export type Theme = 'brasa' | 'brasa-dark' | 'signal' | 'abyss' | 'bioluminescent' | 'daylight';

export const THEME_ORDER: Theme[] = [
  'brasa',
  'brasa-dark',
  'signal',
  'abyss',
  'bioluminescent',
  'daylight',
];

export const THEME_LABEL: Record<Theme, string> = {
  brasa: 'Brasa',
  'brasa-dark': 'Brasa dark',
  signal: 'Signal',
  abyss: 'Abyss',
  bioluminescent: 'Bioluminescent',
  daylight: 'Daylight',
};

/**
 * A few colours of each palette, for the picker in Library › Appearance — the
 * one place a palette has to be shown while another is active, so it cannot
 * come from the live CSS variables. Mirrors the values in styles.css.
 */
export const THEME_SWATCH: Record<
  Theme,
  { frame: string; panel: string; ink: string; accent: string; mark: string }
> = {
  brasa: {
    frame: 'rgb(244 244 242)',
    panel: 'rgb(255 255 255)',
    ink: 'rgb(20 21 23)',
    accent: 'rgb(20 21 23)',
    mark: 'rgb(194 65 12)',
  },
  'brasa-dark': {
    frame: 'rgb(14 14 15)',
    panel: 'rgb(38 39 41)',
    ink: 'rgb(242 242 240)',
    accent: 'rgb(242 242 240)',
    mark: 'rgb(255 138 92)',
  },
  signal: {
    frame: 'rgb(26 26 26)',
    panel: 'rgb(42 42 42)',
    ink: 'rgb(250 250 250)',
    accent: 'rgb(118 185 0)',
    mark: 'rgb(155 107 255)',
  },
  abyss: {
    frame: 'rgb(10 10 13)',
    panel: 'rgb(32 32 40)',
    ink: 'rgb(250 250 253)',
    accent: 'rgb(139 122 249)',
    mark: 'rgb(62 222 168)',
  },
  bioluminescent: {
    frame: 'rgb(3 11 9)',
    panel: 'rgb(18 41 32)',
    ink: 'rgb(242 255 249)',
    accent: 'rgb(38 219 205)',
    mark: 'rgb(52 211 153)',
  },
  daylight: {
    frame: 'rgb(233 231 227)',
    panel: 'rgb(255 255 255)',
    ink: 'rgb(17 15 24)',
    accent: 'rgb(109 75 240)',
    mark: 'rgb(21 128 61)',
  },
};

const STORAGE_KEY = 'octo.theme';

// `apply()` persists on every boot, so every existing install has a stored
// theme and would never see a new default. The IDE-shell refactor moves each
// install to Brasa exactly once; a choice made after that sticks.
const MIGRATED_KEY = 'octo.theme.brasa';

function load(): Theme {
  try {
    if (!localStorage.getItem(MIGRATED_KEY)) {
      localStorage.setItem(MIGRATED_KEY, '1');
      return 'brasa';
    }
    const v = localStorage.getItem(STORAGE_KEY) as Theme | null;
    if (v && THEME_ORDER.includes(v)) return v;
  } catch {
    // ignore (storage disabled)
  }
  return 'brasa';
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  // The affectUI components (components/ui) key their built-in dark shades on this class.
  document.documentElement.classList.toggle('dark', theme !== 'brasa' && theme !== 'daylight');
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

interface ThemeStore {
  theme: Theme;
  setTheme: (t: Theme) => void;
  cycleTheme: () => void;
}

export const useTheme = create<ThemeStore>((set, get) => {
  const initial = load();
  // Apply immediately so first paint matches the persisted choice.
  apply(initial);
  return {
    theme: initial,
    setTheme: (t) => {
      apply(t);
      set({ theme: t });
    },
    cycleTheme: () => {
      const next = THEME_ORDER[(THEME_ORDER.indexOf(get().theme) + 1) % THEME_ORDER.length];
      apply(next);
      set({ theme: next });
    },
  };
});
