/** @type {import('tailwindcss').Config} */
// Semantic colour tokens. The actual values live in src/styles/index.css as CSS variables,
// one set for the dark theme (default) and one for the light theme, so components never
// hard-code a theme-specific colour.
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        app: token('app'),
        panel: token('panel'),
        raised: token('raised'),
        'raised-hover': token('raised-hover'),
        line: token('line'),
        'line-strong': token('line-strong'),
        fg: token('fg'),
        'fg-soft': token('fg-soft'),
        'fg-muted': token('fg-muted'),
        'fg-faint': token('fg-faint'),
        brand: token('brand'),
        accent: token('accent'),
        warm: token('warm'),
        good: token('good'),
        bad: token('bad'),
        engine: {
          900: '#07090e',
          850: '#0d1117',
          800: '#141a24',
          700: '#1e2636',
          600: '#2b364c',
          blue: '#0ea5e9',
          amber: '#f59e0b',
          fire: '#ef4444',
          spark: '#818cf8',
          metal: '#94a3b8'
        }
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace']
      }
    },
  },
  plugins: [],
}
