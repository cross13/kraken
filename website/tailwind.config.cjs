/** @type {import('tailwindcss').Config} */
// Brasa — the app's default palette, mirrored from the desktop app's
// `src/styles.css` (`:root[data-theme='brasa']`). Ink to act, paper to work,
// ONE orange accent for what waits on you. The class names match the app's
// (`accent` is ink, `agent` is the orange), so a component reads the same in
// both codebases.
//
// The one charcoal surface is the app's activity bar (`actbar*`): the site uses
// it for the product diagrams, exactly as the app uses it for its stage scenes.
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    borderRadius: {
      none: '0px',
      sm: '4px',
      DEFAULT: '6px',
      md: '8px',
      lg: '8px',
      xl: '12px',
      '2xl': '14px',
      '3xl': '20px',
      full: '9999px',
    },
    extend: {
      colors: {
        // surfaces — paper on a warm grey frame
        rail: '#F4F4F2',
        bg: '#FFFFFF',
        panel: '#FAFAF9',
        card: '#FFFFFF',
        raised: '#F0F0EE',
        elev: '#EFEFEC',
        line: '#E4E4E0',
        // text — #686C74 is the 5:1 floor; ink-600 is decoration only
        ink: {
          600: '#9A9DA3',
          500: '#686C74',
          400: '#62666E',
          300: '#5A5E66',
          200: '#44474D',
          100: '#26282C',
          50: '#141517',
        },
        // ink — the one filled button, and anything that acts
        accent: {
          DEFAULT: '#141517',
          hi: '#26282C',
          text: '#141517',
          num: '#141517',
          fg: '#FFFFFF',
        },
        // orange — what waits on you. Never decoration.
        agent: {
          DEFAULT: '#C2410C',
          hi: '#9A3412',
          text: '#9A3412',
          tint: '#FFEDE3',
          fg: '#FFFFFF',
          signal: '#FF5A1F', // bars and dots on charcoal only, never text
        },
        good: '#1A7F37',
        danger: { DEFAULT: '#A3121F', text: '#A3121F' },
        // the activity bar — the one charcoal surface on a paper app
        actbar: {
          DEFAULT: '#0E0E0F',
          raised: '#1A1A1B',
          line: '#2A2B2E',
          ink: '#C9CACC',
          strong: '#F2F2F0',
        },
      },
      fontFamily: {
        display: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 0 0 1px #E4E4E0, 0 12px 32px rgba(20, 21, 23, 0.08)',
        glow: '0 0 0 2px #141517',
        agent: '0 0 0 2px rgba(194, 65, 12, 0.5)',
      },
      transitionDuration: {
        DEFAULT: '120ms',
        bar: '250ms',
      },
      keyframes: {
        dash: { to: { strokeDashoffset: '-16' } },
        sweep: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(300%)' } },
        blink: { '0%,92%,100%': { opacity: '1' }, '95%': { opacity: '0.15' } },
        pulse2: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
      },
      animation: {
        sweep: 'sweep 2.4s cubic-bezier(0.4, 0, 0.2, 1) infinite',
        blink: 'blink 4.2s ease-in-out infinite',
        pulse2: 'pulse2 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
