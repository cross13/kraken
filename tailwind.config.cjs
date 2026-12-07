/** @type {import('tailwindcss').Config} */

// Every colour is backed by a CSS variable holding space-separated RGB channels
// (e.g. `--bg: 8 8 12`) so Tailwind's `/opacity` modifiers keep working
// (`rgb(var(--bg) / <alpha-value>)`) AND the whole app re-themes by swapping the
// variables on `<html data-theme>`. The channel values live in src/styles.css.
const v = (name) => `rgb(var(${name}) / <alpha-value>)`;

module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Neutral scale — remapped onto the design's themed surfaces. Existing
        // components reference these names; they now follow the active theme.
        ink: {
          50: v('--ink-50'),
          100: v('--ink-100'),
          200: v('--ink-200'),
          300: v('--dim'),
          400: v('--ink-400'),
          500: v('--faint'),
          600: v('--ink-600'),
          700: v('--line'),
          800: v('--elev'),
          850: v('--card'),
          900: v('--panel'),
          950: v('--bg'),
        },
        accent: {
          DEFAULT: v('--accent'),
          2: v('--accent2'),
          fg: v('--accent-fg'),
          muted: 'rgb(var(--accent) / 0.16)',
          // Green fails contrast as small text — use `text-accent-text` there.
          text: v('--accent-text'),
          num: v('--accent-num'),
        },
        // Second accent: agent output, waiting, "needs your decision".
        agent: {
          DEFAULT: v('--agent'),
          2: v('--agent2'),
          fg: v('--agent-fg'),
          text: v('--agent-text'),
          tint: v('--agent-tint'),
        },
        // Semantic design tokens (new) — also themed.
        card: v('--card'),
        raised: v('--raised'),
        elev: v('--elev'),
        rail: v('--rail'),
        panel: v('--panel'),
        dim: v('--dim'),
        faint: v('--faint'),
        // Context types (Activity › Context) — see `--ctx-*` in styles.css.
        ctx: {
          memory: v('--ctx-memory'),
          'memory-text': v('--ctx-memory-text'),
          steering: v('--ctx-steering'),
          'steering-text': v('--ctx-steering-text'),
          agent: v('--ctx-agent'),
          'agent-text': v('--ctx-agent-text'),
          skills: v('--ctx-skills'),
          'skills-text': v('--ctx-skills-text'),
        },
        good: v('--good'),
        ok: v('--good'),
        warn: v('--warn'),
        danger: {
          DEFAULT: v('--danger'),
          text: v('--danger-text'),
        },
        bad: v('--danger'),
      },
      // Themed motion: `transition` is 150ms on the legacy themes and 120ms on
      // Signal, and `duration-bar` is the progress-fill timing.
      transitionDuration: {
        DEFAULT: 'var(--dur)',
        bar: 'var(--dur-bar)',
      },
      // Themed shape scale — `rounded-lg` is 8px on Abyss and 0 on Signal.
      // `full` stays literal so dots, avatars and circular pills survive.
      borderRadius: {
        none: '0',
        sm: 'var(--radius-sm)',
        DEFAULT: 'var(--radius)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
        '3xl': 'var(--radius-3xl)',
        full: 'var(--radius-full)',
      },
      // One source of truth for the three families: the stacks live in
      // styles.css as `--font-*` (bundled @fontsource-variable packages first),
      // so CSS rules and Tailwind classes can never drift apart.
      fontFamily: {
        sans: ['var(--font-sans)'],
        display: ['var(--font-display)'],
        mono: ['var(--font-mono)'],
      },
      // Themed elevation — Signal switches shadows off entirely and turns the
      // glow into the accent hairline its palette allows.
      boxShadow: {
        panel: 'var(--shadow-panel)',
        glow: 'var(--shadow-glow)',
        card: 'var(--shadow-card)',
      },
      animation: {
        'pulse-slow': 'pulse 2.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-in': 'fadeIn 200ms ease-out',
        rise: 'rise 0.18s ease both',
        ping2: 'ping2 1.8s ease-out infinite',
        float: 'float 3.5s ease-in-out infinite',
        bar: 'bar 1.4s ease-in-out infinite',
        blink: 'blink 1.6s ease-in-out infinite',
        // Mission Control: shimmering progress fill + a steady status pulse.
        flow: 'flow 1.2s linear infinite',
        'pulse-dot': 'pulseDot 1.8s ease-in-out infinite',
        'slide-in': 'slideIn 0.22s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(32px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        ping2: {
          '0%': { transform: 'scale(1)', opacity: '0.6' },
          '80%,100%': { transform: 'scale(2.6)', opacity: '0' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-3px)' },
        },
        bar: {
          '0%': { transform: 'scaleX(0.15)' },
          '50%': { transform: 'scaleX(1)' },
          '100%': { transform: 'scaleX(0.15)' },
        },
        blink: {
          '0%,100%': { opacity: '0.9' },
          '50%': { opacity: '0.4' },
        },
        flow: {
          to: { backgroundPosition: '-200% 0' },
        },
        pulseDot: {
          '0%,100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
      },
    },
  },
  plugins: [],
};
